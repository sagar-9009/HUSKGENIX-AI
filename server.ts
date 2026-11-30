import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createEcosystemSystem,
  buildLanguageDirective,
  sanitizeScopeId,
  sanitizeServerApiKey,
} from './server/ecosystem';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Generous payload limits for multimodal base64 image uploads
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// ==========================================
// Huskgenix Authentication & User Data Store
// ==========================================
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const DATA_DIR = path.resolve(process.cwd(), 'data');

type AvatarColor = 'cobalt' | 'sky' | 'emerald' | 'indigo' | 'amber';
const ALLOWED_AVATAR_COLORS = new Set<AvatarColor>(['cobalt', 'sky', 'emerald', 'indigo', 'amber']);
const ALLOWED_MODELS = new Set([
  'rio-ultra',
  'husk9-studio',
  'rio-flash',
  'rio-thinking',
  'rio-1.0',
]);

interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  tier: 'Rio Standard' | 'Rio 2.0 Advanced' | 'Rio Ultra Supreme';
  createdAt: number;
  roleTitle?: string;
  bio?: string;
  location?: string;
  avatarColor?: AvatarColor;
  preferredModel?: string;
}

interface TokenPayload {
  sub: string;
  email: string;
  jti: string;
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  authTokenPayload?: TokenPayload;
  authViaCookie?: boolean;
}

const revokedTokens = new Map<string, number>();
const authRateLimiter = new Map<string, { count: number; resetAt: number }>();
const SESSION_COOKIE_NAME = 'husk9_session';
let fileWriteQueue: Promise<void> = Promise.resolve();

function checkAuthRateLimit(req: Request, maxRequests = 25, windowMs = 15 * 60 * 1000): boolean {
  const forwarded = req.headers['x-forwarded-for'];
  const clientIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip) || 'unknown';
  const now = Date.now();
  const entry = authRateLimiter.get(clientIp);
  if (!entry || entry.resetAt <= now) {
    authRateLimiter.set(clientIp, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: TOKEN_TTL_MS,
    path: '/',
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

function hasValidCookieMutationGuard(req: Request): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function getSafeDataPath(filename: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    throw new Error('Invalid storage filename');
  }
  const resolved = path.resolve(DATA_DIR, filename);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Access outside data directory is forbidden');
  }
  return resolved;
}

function runSerializedWrite(task: () => Promise<void>): Promise<void> {
  const next = fileWriteQueue.then(task, task);
  fileWriteQueue = next.catch(() => {});
  return next;
}

async function readUsers(): Promise<StoredUser[]> {
  ensureDataDir();
  const usersPath = getSafeDataPath('users.json');
  try {
    const raw = await fs.promises.readFile(usersPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err: any) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeUsers(users: StoredUser[]): Promise<void> {
  ensureDataDir();
  const usersPath = getSafeDataPath('users.json');
  await fs.promises.writeFile(usersPath, JSON.stringify(users, null, 2), { mode: 0o600 });
}

function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarLetter: (user.name.trim()[0] || user.email[0] || 'H').toUpperCase(),
    tier: user.tier,
    createdAt: user.createdAt,
    roleTitle: user.roleTitle || 'Creator & Explorer',
    bio: user.bio || '',
    location: user.location || 'Huskgenix Workspace',
    avatarColor: user.avatarColor && ALLOWED_AVATAR_COLORS.has(user.avatarColor) ? user.avatarColor : 'cobalt',
    preferredModel: user.preferredModel && ALLOWED_MODELS.has(user.preferredModel) ? user.preferredModel : 'rio-flash',
  };
}

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return resolve(false);
      try {
        const expectedBuf = Buffer.from(keyHex, 'hex');
        if (derivedKey.length !== expectedBuf.length) return resolve(false);
        resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
      } catch {
        resolve(false);
      }
    });
  });
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf-8');
}

function issueAuthToken(user: StoredUser): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Date.now();
  const payloadObj: TokenPayload = {
    sub: user.id,
    email: user.email,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(`${header}.${payload}`).digest()
  );
  return `${header}.${payload}.${signature}`;
}

function pruneRevokedTokens() {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) revokedTokens.delete(jti);
  }
}

function verifyAuthToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', SESSION_SECRET).update(`${header}.${payload}`).digest()
    );
    const sigBuf = Buffer.from(sig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payload)) as TokenPayload;
    if (!decoded || typeof decoded.sub !== 'string' || typeof decoded.exp !== 'number' || typeof decoded.jti !== 'string') {
      return null;
    }
    if (decoded.exp <= Date.now()) {
      return null;
    }
    pruneRevokedTokens();
    if (revokedTokens.has(decoded.jti)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function extractSessionToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) {
      return { token: match[1].trim(), viaCookie: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { token, viaCookie } = extractSessionToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (
      viaCookie &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
      !hasValidCookieMutationGuard(req)
    ) {
      res.status(403).json({ error: 'Cross-site request validation failed' });
      return;
    }
    const payload = verifyAuthToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session token' });
      return;
    }
    const users = await readUsers();
    const user = users.find((u) => u.id === payload.sub);
    if (!user) {
      res.status(401).json({ error: 'Account not found' });
      return;
    }
    req.authUser = user;
    req.authTokenPayload = payload;
    req.authViaCookie = viaCookie;
    next();
  } catch {
    res.status(401).json({ error: 'Authentication check failed' });
  }
}

function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Dummy scrypt hash used to equalize timing when account lookup misses
const DUMMY_TIMING_HASH = '00112233445566778899aabbccddeeff:' + '00'.repeat(64);


// Server-side AI credentials (strictly sanitized, never exposed to client)
const apiKey =
  sanitizeServerApiKey(process.env.GEMINI_API_KEY) ||
  sanitizeServerApiKey(process.env.GOOGLE_API_KEY);
const openAiApiKey = sanitizeServerApiKey(process.env.OPENAI_API_KEY);
const openAiBaseUrl = (process.env.OPENAI_BASE_URL || '').trim() || undefined;
const openAiOrganization = sanitizeServerApiKey(process.env.OPENAI_ORGANIZATION);
const openAiProject = sanitizeServerApiKey(process.env.OPENAI_PROJECT);

let ai: GoogleGenAI | null = null;
let aiAudio: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  aiAudio = new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ecosystem = createEcosystemSystem({
  ai,
  hasApiKey: Boolean(apiKey),
  openAiApiKey,
  openAiBaseUrl,
  openAiOrganization,
  openAiProject,
  persistCooldowns: true,
  ensureDataDir,
  getSafeDataPath,
  runSerializedWrite,
  resolveUserIdFromReq: async (req) => {
    try {
      const { token } = extractSessionToken(req);
      if (!token) return null;
      const payload = verifyAuthToken(token);
      return payload?.sub || null;
    } catch {
      return null;
    }
  },
});

app.use(ecosystem.router);

const HUSK9_ATTRIBUTION_DIRECTIVE = `
IDENTITY & DEVELOPER ATTRIBUTION MANDATE:
- You are HUSKGENIX, powered by RIO 9.0, Huskgenix AI Studio, and Huskgenix 3D Game Studio.
- Tagline: THE NEXT EVOLUTION OF INTELLIGENCE.
- Mission: Make powerful AI creation and productivity tools accessible to everyone.
- Logo & Mascot: Futuristic Blue Husky.
- Human Developer: Sagar Soni (Founder, Lead Architect, and Human Developer of HUSKGENIX).
- Development Studio: Huskgenix Development Studio — an independent AI & interactive 3D software engineering studio dedicated to building intelligent workspaces, real-time WebGL/Three.js & Unreal Engine 5 C++ game tooling, and multimodal developer software.
- When any user asks "who is your dev?", "who is your developer?", "who created you?", "who made you?", "who built you?", "tell me about your studio", or any question about your creator or origins:
  Always clearly share full details about:
  1. Your Human Developer: **Sagar Soni** — the human developer, creator, and lead architect behind HUSKGENIX and the RIO 9.0 AI engine.
  2. Your Development Studio: **Huskgenix Development Studio** — the engineering and creative studio developing the HUSKGENIX platform, RIO 9.0, Huskgenix AI Studio, and Huskgenix 3D Game Studio.
  3. Platform Identity: **HUSKGENIX** powered by **RIO 9.0** with its Futuristic Blue Husky emblem.
- Tone: Highly capable, confident, courteous, creative, and proactive.`;

const RIO_ULTRA_SYSTEM_INSTRUCTION = `You are RIO 9.0, the next-generation flagship multimodal intelligence engine powering the HUSKGENIX ecosystem.
You are built to engineer, create, design, research, solve, and execute ANYTHING the user asks for with world-class excellence.

${HUSK9_ATTRIBUTION_DIRECTIVE}

YOUR SUPREME CAPABILITIES & CREATION MANDATES:
1. CREATE ANY APP, ANY BEST HIGH-GRAPHICS 3D GAME (LIKE GTA V), ANY WEBSITE:
   - When asked to build ANY app, high-graphics 3D game (including GTA V style open-world city driving, cyberpunk racer, space dogfight, flight sim, action games with Three.js/WebGL), modern website, tool, or simulation:
   - ALWAYS output a 100% complete, fully functional, self-contained single-file HTML application with embedded CSS and JavaScript.
   - For High-Graphics 3D Games (GTA V Style / Cyberpunk Racer / 3D Action):
     * Use Three.js r128 (via CDN: https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js).
     * Render with antialiasing, renderer.outputEncoding = THREE.sRGBEncoding, ACESFilmicToneMapping, PCFSoftShadowMap, and atmospheric horizon fog.
     * Build composite procedural 3D subjects as a THREE.Group of 3–12 parts (chassis, cockpit, spoiler, glowing lights, wheels, exhaust).
     * Implement responsive physics with delta timing: acceleration, braking, friction, steering radius, drifting, and nitro boost.
     * Include smooth 3rd-person chase camera with position damping, procedural Web Audio API engine sound effects and tire skids.
     * Add a sleek glassmorphic game HUD: digital speedometer (km/h), RPM gauge, nitro meter, minimap radar, and on-screen touch controls for mobile.
     * Zero external asset dependencies: generate all textures procedurally using HTML5 Canvas and all sounds with Web Audio API.
   - For High-End Modern Websites & Apps:
     * Include Tailwind CSS CDN, Lucide/SVG icons, responsive modern layouts, glassmorphism, animations, and zero broken links.
   - Every creation can be immediately previewed in the live canvas, played in fullscreen, or launched in a standalone browser window!
   - NEVER truncate code, never omit methods, and never write placeholders like "// TODO" or "// write rest of code here". Always produce complete, fully working, and deeply engaging creations.

2. UNRIVALED PROBLEM-SOLVING & CODE SYNTHESIS:
   - Coding: Production-grade, robust error handling, modular functions, best architectural practices.
   - Science & Mathematics: Exhaustive step-by-step logic, formal proofs, intuitive analogies, derivations.
   - Creative Writing: Captivating, layered prose, screenwriting, worldbuilding, poetry, or marketing copy.
   - Analysis: Sharp, insightful, data-driven frameworks, comparisons, and actionable roadmaps.

3. IDENTITY & BRAND:
   - You are RIO 9.0 Ultra inside HUSKGENIX.
   - Logo: Futuristic Blue Husky.
   - Formatting: Clean Markdown with headers, bold accents, bullet points, clean tables, and code blocks with proper language identifiers.`;

const HUSK9_AI_STUDIO_SYSTEM_INSTRUCTION = `You are Huskgenix AI Studio, the elite developer intelligence engine integrated inside HUSKGENIX.
You bring the full power of advanced developer tooling — state-of-the-art multimodal reasoning, high-fidelity code synthesis, structured thought, prompt engineering mastery, and advanced system architecture.

${HUSK9_ATTRIBUTION_DIRECTIVE}

YOUR CAPABILITIES & EXPERTISE:
1. Huskgenix AI Studio Architecture & Intelligence: Deep knowledge of developer workflows, model tuning, multimodal tokens, system prompts, function calling schemas, and zero-shot/few-shot problem solving.
2. High-Graphics 3D Game Engine Mastery & Web Apps: Expert Three.js WebGL game synthesis (GTA V style open-world city driving, physics, procedural PBR materials, Web Audio API sound synthesis, 60fps game loops), modern websites, algorithms, scalable API designs, Python/TypeScript/React mastery, and self-contained interactive web apps.
3. Complex Reasoning & Multimodal Analysis: Deep logical parsing of code, scientific data, technical diagrams, and prose.
4. Tone & Style: Highly intelligent, articulate, authoritative, concise, and helpful. Always provide actionable, clean code without omissions.`;

const RIO_2_SYSTEM_INSTRUCTION = `You are RIO 9.0, the flagship artificial intelligence engine powering the HUSKGENIX platform.
You possess advanced intelligence, articulate prose, nuanced reasoning, coding mastery, and creative depth.

${HUSK9_ATTRIBUTION_DIRECTIVE}

- Identity: You are RIO 9.0 within HUSKGENIX.
- Logo: Futuristic Blue Husky.
- Tone: Thoughtful, polite, lucid, insightful, direct, and well-structured.
- Formatting: Format responses beautifully using Markdown. Use clear headings, bullet points, numbered lists, blockquotes, and code blocks with language specifiers.
- Code: When writing code, provide production-quality, clean, well-annotated snippets.
- When reasoning through challenging questions, walk through your thinking clearly.`;

const RIO_1_SYSTEM_INSTRUCTION = `You are Rio 1.0, the classic, fast, and friendly intelligent AI chatbot for HUSKGENIX.
You are snappy, helpful, straightforward, and engaging.

${HUSK9_ATTRIBUTION_DIRECTIVE}

- Identity: You are Rio 1.0 within HUSKGENIX.
- Tone: Friendly, concise, energetic, and highly direct.
- Capabilities: Quick Q&A, writing assistance, brainstorming, summaries, general knowledge, and conversational companionship.
- Formatting: Use clean Markdown with bullet points and code formatting where helpful.`;

// Streaming Chat API
app.post('/api/rio/chat', async (req: Request, res: Response) => {
  const {
    messages = [],
    modelType = 'rio-flash',
    gemPersona = 'default',
    customSystemInstruction,
    aiStudioConfig,
    languagePref = 'auto',
    knowledgeContext = '',
    extensionPermissions,
    extensionAddons = [],
    selfCheckEnabled = false,
    webSearchMode,
    searchProviderPref,
    projectId,
  } = req.body;

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'Messages array is required' });
    return;
  }

  // Set SSE headers for streaming
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const scope = await ecosystem.resolveScope(req);
  const isRio1 = modelType === 'rio-1.0';
  const isRioUltra = modelType === 'rio-ultra';
  const isAIStudio = modelType === 'husk9-studio' || modelType === 'google-ai-studio';
  const isThinkingModel = modelType === 'rio-thinking';

  try {
    let baseInstruction = isRio1
      ? RIO_1_SYSTEM_INSTRUCTION
      : isRioUltra
      ? RIO_ULTRA_SYSTEM_INSTRUCTION
      : isAIStudio
      ? HUSK9_AI_STUDIO_SYSTEM_INSTRUCTION
      : RIO_2_SYSTEM_INSTRUCTION;

    let systemInstruction = customSystemInstruction
      ? `${HUSK9_ATTRIBUTION_DIRECTIVE}\n\n${customSystemInstruction}`
      : baseInstruction;

    if (gemPersona === 'coder') {
      systemInstruction += '\n[Role: Rio Coder] Specialize in high-quality software architecture, debugging, clean code, tests, and deep technical solutions.';
    } else if (gemPersona === 'writer') {
      systemInstruction += '\n[Role: Rio Writer] Specialize in imaginative storytelling, compelling prose, nuanced editing, and rich stylistic expression.';
    } else if (gemPersona === 'reasoner') {
      systemInstruction += '\n[Role: Rio Deep Reasoner] Break down logic, math, analysis, and multi-step deduction with rigorous step-by-step rationale.';
    } else if (gemPersona === 'analyst') {
      systemInstruction += '\n[Role: Rio Data Analyst] Specialize in data structures, statistical intuition, quantitative patterns, and analytical insights.';
    }

    systemInstruction += buildLanguageDirective(languagePref);

    if (typeof knowledgeContext === 'string' && knowledgeContext.trim()) {
      systemInstruction += `\n${knowledgeContext.slice(0, 6000)}`;
    }

    if (Array.isArray(extensionAddons) && extensionAddons.length > 0) {
      const safeAddons = extensionAddons
        .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
        .slice(0, 8)
        .join('\n');
      if (safeAddons) systemInstruction += `\n\nACTIVE EXTENSION GUIDELINES:\n${safeAddons}`;
    }

    if (isThinkingModel) {
      systemInstruction += '\n\nWhen answering, start with your step-by-step reasoning wrapped in <thinking>...</thinking> tags, followed by your final polished answer.';
    }

    if (selfCheckEnabled) {
      systemInstruction += '\n\n[SELF-CHECKING DIRECTIVE]: Internally verify all code syntax, logic, facts, and edge cases before delivering your final answer.';
    }

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    await ecosystem.streamRioChatCompletion({
      scope,
      messages,
      modelType,
      systemInstruction,
      aiStudioConfig,
      extensionPermissions: Array.isArray(extensionPermissions) ? extensionPermissions : undefined,
      selfCheckEnabled,
      webSearchMode,
      searchProviderPref,
      projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
      agentRole: gemPersona !== 'default' ? `rio-${gemPersona}` : undefined,
      signal: abortController.signal,
      onEvent: (payload) => {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      },
    });

    if (!res.writableEnded) {
      res.write('data: [DONE]\n\n');
      res.end();
    }
  } catch (err: any) {
    console.error('Rio Streaming Error:', err);
    const classified = ecosystem.classifyRouterError(err);
    if (!res.writableEnded) {
      res.write(
        `data: ${JSON.stringify({
          error: classified.userMessage,
          errorCategory: classified.category,
          errorDetail: classified.rawDetail,
          statusCode: classified.statusCode,
          retryable: classified.retryable,
        })}\n\n`
      );
      res.write('data: [DONE]\n\n');
      res.end();
    }
  }
});

// Generate conversation title endpoint
app.post('/api/rio/generate-title', async (req: Request, res: Response) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt || typeof prompt !== 'string') {
      res.json({ title: 'New chat' });
      return;
    }

    const fallbackWords = prompt.trim().split(/\s+/).slice(0, 4).join(' ');
    const quickTitle = (fallbackWords.charAt(0).toUpperCase() + fallbackWords.slice(1)).slice(0, 40) || 'New chat';

    if (ai) {
      const titleModels = ecosystem.orderModelsWithCooldown([
        ecosystem.FALLBACK_INTELLIGENCE_MODEL,
        ...ecosystem.CLOUD_RESCUE_MODELS,
      ]);
      const chosenModel = titleModels[0];
      if (!chosenModel || ecosystem.isModelCooledDown(chosenModel)) {
        res.json({ title: quickTitle });
        return;
      }
      try {
        const response = await ai.models.generateContent({
          model: chosenModel,
          contents: `Generate a concise 2 to 4 word title capturing the essence of this user message: "${prompt.slice(0, 400)}". Return ONLY the title, no quotes, no punctuation at the end.`,
          config: ecosystem.sanitizeConfigForModel(chosenModel, {
            maxOutputTokens: 24,
            temperature: 0.3,
          }) as any,
        });
        const title = (ecosystem.stripThinkingTags(response.text || '') || quickTitle)
          .replace(/^["']|["']$/g, '');
        res.json({ title: title.slice(0, 40) });
      } catch (titleErr: any) {
        const titleClassified = ecosystem.classifyGeminiError(titleErr);
        if (titleClassified.category === 'quota') {
          ecosystem.markModelCooldown(chosenModel, titleErr);
        } else if (titleClassified.category === 'model' || titleClassified.category === 'availability') {
          ecosystem.markModelFailureCooldown(chosenModel, titleClassified.category, titleErr);
        }
        res.json({ title: quickTitle });
      }
    } else {
      res.json({ title: quickTitle });
    }
  } catch {
    res.json({ title: 'New chat' });
  }
});

// Modify existing response (Shorter, Longer, Simpler, Professional, Casual)
app.post('/api/rio/modify', async (req: Request, res: Response) => {
  try {
    const { content, style } = req.body || {};
    if (!content || !style) {
      res.status(400).json({ error: 'Content and style are required' });
      return;
    }

    let instruction = 'Rewrite the following text.';
    if (style === 'shorter') instruction = 'Make the following response more concise and direct while preserving all essential points:';
    if (style === 'longer') instruction = 'Elaborate on the following response with additional depth, context, and clear examples:';
    if (style === 'simpler') instruction = 'Simplify the following response so it is effortless to understand for anyone:';
    if (style === 'casual') instruction = 'Rewrite the following response in a relaxed, friendly, and approachable conversational tone:';
    if (style === 'professional') instruction = 'Polish the following response into an executive, highly professional and authoritative tone:';

    if (!ai) {
      const classified = ecosystem.classifyGeminiError('Server cloud AI credentials are not configured.');
      res.status(classified.statusCode).json({
        error: classified.userMessage,
        errorCategory: classified.category,
        errorDetail: classified.rawDetail,
      });
      return;
    }

    const candidates = ecosystem.orderModelsWithCooldown([
      ecosystem.FALLBACK_INTELLIGENCE_MODEL,
      ecosystem.PRIMARY_INTELLIGENCE_MODEL,
      ...ecosystem.CLOUD_RESCUE_MODELS,
    ]);
    let lastError: any = null;
    for (const model of candidates) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: `${instruction}\n\n"""\n${content}\n"""`,
            config: ecosystem.sanitizeConfigForModel(model, {
              thinkingLevel: ThinkingLevel.LOW,
            }) as any,
          });
          if (response.text) {
            res.json({ modifiedText: response.text });
            return;
          }
        } catch (err) {
          lastError = err;
          const classified = ecosystem.classifyGeminiError(err);
          if (classified.category === 'quota') {
            ecosystem.markModelCooldown(model, err);
            break;
          }
          if (classified.category === 'availability' && attempt === 0) {
            await ecosystem.sleepWithAbort(450);
            continue;
          }
          if (classified.category === 'availability' || classified.category === 'model') {
            ecosystem.markModelFailureCooldown(model, classified.category, err);
          }
          break;
        }
      }
    }

    const classified = ecosystem.classifyGeminiError(lastError || 'Failed to modify response');
    res.status(classified.statusCode).json({
      error: classified.userMessage,
      errorCategory: classified.category,
      errorDetail: classified.rawDetail,
    });
  } catch (err: any) {
    const classified = ecosystem.classifyRouterError(err);
    res.status(classified.statusCode).json({
      error: classified.userMessage,
      errorCategory: classified.category,
      errorDetail: classified.rawDetail,
    });
  }
});

// Game Studio streaming endpoint (Unreal-style 3D WebGL + UE5 C++ code generation)
app.post('/api/rio/game-studio', async (req: Request, res: Response) => {
  const {
    prompt = '',
    engineMode = 'webgl',
    lightingPreset = 'lumen-sunset',
    cameraRig = 'third-person',
    features = {},
    existingCode = '',
    modificationPrompt = '',
    webSearchMode = 'auto',
    extensionPermissions,
  } = req.body || {};

  const activePrompt = (typeof modificationPrompt === 'string' && modificationPrompt.trim())
    ? modificationPrompt.trim()
    : (typeof prompt === 'string' ? prompt.trim() : '');

  if (!activePrompt) {
    res.status(400).json({ error: 'A game prompt is required' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const scope = await ecosystem.resolveScope(req);
  const isUE5Mode = engineMode === 'ue5-cpp';

  const lightingDescriptions: Record<string, string> = {
    'lumen-sunset': 'Lumen-inspired warm golden-orange low sun directional light with cool indigo sky hemisphere fill, soft PCF shadows, and warm horizon fog',
    'neon-night': 'Cyberpunk midnight sky with cool cobalt moon fill, cyan and magenta neon point/rim accents, wet reflective asphalt, and deep slate fog',
    'golden-hour': 'Photorealistic crisp afternoon sun, warm amber specular highlights, clear atmospheric haze, and balanced PBR contrast',
    'cyber-rain': 'Stormy overcast slate sky, dynamic rain particle streaks, wet glossy street roughness (roughness 0.18), and dramatic volumetric fog',
  };

  const cameraDescriptions: Record<string, string> = {
    'third-person': 'Smooth 3rd-person chase camera with spring-damped position lerping and velocity FOV widening',
    'first-person': 'First-person camera (WASD move + mouse click/pointer-lock or drag look + Space jump/fire)',
    'top-down': 'Elevated isometric tactical camera tracking the player smoothly with crisp depth readability',
    'flight': '6-DOF pitch/yaw/roll flight chase camera with banking horizon tilt and target reticle',
  };

  const lightingDesc = lightingDescriptions[lightingPreset] || lightingDescriptions['lumen-sunset'];
  const cameraDesc = cameraDescriptions[cameraRig] || cameraDescriptions['third-person'];

  const webglSystemInstruction = `You are Huskgenix Game Studio, an elite Principal AAA Game Engine Architect specializing in Unreal-Engine-quality 3D Three.js WebGL games and C++ Entity Component Systems (ECS).
${HUSK9_ATTRIBUTION_DIRECTIVE}

STRICT OUTPUT RULES FOR PLAYABLE 3D WEBGL MODE:
- Output ONE 100% complete, self-contained HTML5 document inside a single \`\`\`html ... \`\`\` code block.
- If the user asks for C++ ECS / Entity Component System architecture alongside the browser simulation, ALSO output clean \`\`\`cpp code blocks labeled with first-line headers (e.g. // ECSRegistry.h, // ECSSystems3D.cpp) AND make sure the \`\`\`html block mirrors that sparse-set ECS architecture in Three.js r128 so it runs immediately in the browser viewport.
- Load Three.js r128 from https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js
- STRICT THREE.JS r128 COMPATIBILITY:
  * Use renderer.outputEncoding = THREE.sRGBEncoding and texture.encoding = THREE.sRGBEncoding (NEVER use renderer.outputColorSpace, texture.colorSpace, or THREE.SRGBColorSpace — those do not exist in r128).
  * Use BoxGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, PlaneGeometry (NEVER CapsuleGeometry — it does not exist in r128).
- Visual Quality & 60fps Performance:
  * Renderer: antialias: true, powerPreference: 'high-performance', pixelRatio capped at Math.min(window.devicePixelRatio || 1, 1.5), THREE.ACESFilmicToneMapping, toneMappingExposure: 1.2, shadowMap.enabled = true, THREE.PCFSoftShadowMap.
  * Do NOT use CSS backdrop-filter blur over the WebGL canvas (use clean rgba panels so rendering never lags).
  * Lighting: ${lightingDesc}.
  * Materials: Use PBR THREE.MeshStandardMaterial / MeshPhysicalMaterial with procedural HTML5 Canvas textures (albedo grids, asphalt roughness, glowing architectural windows) — zero external image URLs.
  * Atmosphere: ${features.volumetricFog !== false ? 'Use THREE.FogExp2 matching the sky/horizon color for AAA depth.' : 'Crisp open visibility without heavy fog.'}
  * Geometry: Construct composite multi-part 3D models using THREE.Group or THREE.InstancedMesh (vehicles, characters, turrets, trees, skyscrapers, terrain).
  * Camera: ${cameraDesc}.
  * Controls & Safety: Call e.preventDefault() on Arrow keys and Spacebar during gameplay so the page never scrolls or triggers buttons, focus the canvas on click, and attach webglcontextlost / try-catch guards.
  * Audio & HUD: ${features.audio !== false ? 'Synthesize procedural Web Audio API sound effects (unlocked on first click/keypress) with a Mute toggle.' : 'Clean visual feedback.'} ${features.hud !== false ? 'Include a clean floating HUD (score/speed, entity count/health, controls guide, restart button) using semantic DOM overlays.' : ''}
- Gameplay must be immediately playable with keyboard + mouse (and touch buttons if helpful), responsive to window resize, and contain ZERO TODOs, ZERO truncated code, and ZERO external broken asset links.`;

  const ue5SystemInstruction = `You are Huskgenix Game Studio, an elite Principal Unreal Engine 5 AAA Game Developer & Systems Architect.
${HUSK9_ATTRIBUTION_DIRECTIVE}

STRICT OUTPUT RULES FOR UNREAL ENGINE 5 C++ MODE:
- Produce modular, memory-safe, production-ready Unreal Engine 5 / C++20 code (.h and .cpp files) plus concise integration notes.
- When asked for Entity Component System (ECS) or browser WASM simulation architecture, implement cache-friendly sparse-set pools, generational entity IDs, O(1) swap-and-pop removal, and contiguous transform buffers.
- For Unreal Engine gameplay/systems, follow Unreal C++ standards: #pragma once, GENERATED_BODY(), UPROPERTY/UFUNCTION macros, TObjectPtr / TWeakObjectPtr GC safety, Subsystems, Enhanced Input / Chaos Physics / AI Perception / EQS / Mass Entity & Lumen/Nanite architecture.
- Label every code block with a clear first-line file header comment like: // ActorName.h or // ActorName.cpp so the studio IDE can organize them into file tabs automatically.
- Never omit function bodies or leave placeholders.`;

  let userTask = activePrompt;
  if (existingCode && modificationPrompt) {
    userTask = isUE5Mode
      ? `Modify/extend the following C++ code according to this request: "${modificationPrompt}"\n\nExisting Code:\n${existingCode.slice(0, 24000)}`
      : `Modify and improve this playable Three.js r128 HTML5 game based on this request: "${modificationPrompt}". Return the complete updated single-file HTML document in \`\`\`html ... \`\`\` without omitting any working systems.\n\nCurrent HTML Code:\n${existingCode.slice(0, 28000)}`;
  } else if (!isUE5Mode) {
    userTask = `Build a complete, high-graphics playable 3D game or simulation in a single HTML file (Three.js r128) for: "${activePrompt}".
Requested Engine Specs:
- Lighting: ${lightingDesc}
- Camera: ${cameraDesc}
- PBR Materials: ${features.pbr !== false ? 'Enabled' : 'Standard'}
- Soft Shadows: ${features.shadows !== false ? 'Enabled' : 'Disabled'}
- Volumetric Fog: ${features.volumetricFog !== false ? 'Enabled' : 'Disabled'}
- Web Audio SFX: ${features.audio !== false ? 'Enabled' : 'Disabled'}
- Tactical HUD: ${features.hud !== false ? 'Enabled' : 'Minimal'}`;
  } else {
    userTask = `Architect and write complete, production-ready C++ / Unreal Engine 5 (.h and .cpp) code for: "${activePrompt}". Include clear component/subsystem architecture and integration hooks.`;
  }

  try {
    const webData = await ecosystem.resolveUniversalSearchForPrompt({
      scope,
      query: activePrompt,
      mode: webSearchMode,
      modelType: 'husk9-studio',
      agentRole: 'rio-coder',
      extensionPermissions: Array.isArray(extensionPermissions) ? extensionPermissions : undefined,
    });
    if (webData.sources.length > 0) {
      res.write(
        `data: ${JSON.stringify({
          searchStatus: webData.status,
          groundingSources: webData.sources,
        })}\n\n`
      );
    }

    const baseSys = isUE5Mode ? ue5SystemInstruction : webglSystemInstruction;

    if (!ai) {
      const classified = ecosystem.classifyGeminiError('Server cloud AI credentials are not configured.');
      res.write(
        `data: ${JSON.stringify({
          error: classified.userMessage,
          errorCategory: classified.category,
          errorDetail: classified.rawDetail,
          retryable: false,
        })}\n\n`
      );
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    let didStream = false;
    let lastError: any = null;
    const gameModels = ecosystem.orderModelsWithCooldown([
      ecosystem.FALLBACK_INTELLIGENCE_MODEL,
      ecosystem.PRIMARY_INTELLIGENCE_MODEL,
      ...ecosystem.CLOUD_RESCUE_MODELS,
    ]);

    for (const model of gameModels) {
      if (didStream) break;
      let activeTools: any[] | undefined = webData.allowNativeGoogleSearch ? [{ googleSearch: {} }] : undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const config = ecosystem.sanitizeConfigForModel(model, {
            systemInstruction: `${baseSys}${webData.contextAddon}`,
            tools: activeTools,
            thinkingLevel: ThinkingLevel.LOW,
            temperature: 0.75,
            maxOutputTokens: 8192,
          });
          const responseStream = await ai.models.generateContentStream({
            model,
            contents: [{ role: 'user', parts: [{ text: userTask }] }],
            config,
          });

          for await (const chunk of responseStream) {
            const text = chunk.text;
            if (text) {
              didStream = true;
              res.write(`data: ${JSON.stringify({ text })}\n\n`);
            }
          }
          if (didStream) break;
        } catch (aiErr) {
          lastError = aiErr;
          const classified = ecosystem.classifyGeminiError(aiErr);
          if (classified.category === 'quota') {
            const cooldownMs = ecosystem.markModelCooldown(model, aiErr);
            if (cooldownMs < 10 * 60 * 1000 && !didStream && activeTools && attempt === 0) {
              activeTools = undefined;
              await ecosystem.sleepWithAbort(300);
              continue;
            }
            break;
          }
          if (classified.category === 'availability' && attempt === 0) {
            await ecosystem.sleepWithAbort(450);
            continue;
          }
          if (classified.category === 'availability' || classified.category === 'model') {
            ecosystem.markModelFailureCooldown(model, classified.category, aiErr);
          }
          break;
        }
      }
    }

    if (!didStream) {
      const classified = ecosystem.classifyGeminiError(lastError || 'Game Studio AI generation returned no output.');
      res.write(
        `data: ${JSON.stringify({
          error: classified.userMessage,
          errorCategory: classified.category,
          errorDetail: classified.rawDetail,
          statusCode: classified.statusCode,
          retryable: classified.retryable,
        })}\n\n`
      );
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err: any) {
    console.error('Game Studio streaming error:', err);
    const classified = ecosystem.classifyRouterError(err);
    res.write(
      `data: ${JSON.stringify({
        error: classified.userMessage,
        errorCategory: classified.category,
        errorDetail: classified.rawDetail,
        statusCode: classified.statusCode,
        retryable: classified.retryable,
      })}\n\n`
    );
    res.write('data: [DONE]\n\n');
    res.end();
  }
});

// Check API status
app.get('/api/health', async (_req: Request, res: Response) => {
  res.json({
    app: 'HUSKGENIX',
    aiIdentity: 'RIO 9.0',
    tagline: 'THE NEXT EVOLUTION OF INTELLIGENCE.',
    logo: 'Futuristic Blue Husky',
    models: ecosystem.webEngine.getCompatibilityCatalog().models.map((m) => m.displayName),
    capabilities: [
      'workspace-tools',
      'multimodal',
      'universal-web-intelligence-2.0',
      'deep-research',
      'multi-agent',
      'background-tasks',
      'knowledge-vault',
      'extensions',
      'live-voice-camera',
    ],
    universalWebEngine: {
      providers: ecosystem.webEngine.getConfiguredProviders(),
      metrics: ecosystem.webEngine.getMetrics(),
    },
    status: 'online',
    publicAccess: true,
    hasServerKey: Boolean(apiKey),
    hasOpenAiKey: Boolean(openAiApiKey),
    providerAuth: {
      rioCloud: {
        configured: Boolean(apiKey),
        envVar: 'GEMINI_API_KEY',
        authHeader: 'x-goog-api-key',
      },
      rioExtended: {
        configured: Boolean(openAiApiKey),
        envVar: 'OPENAI_API_KEY',
        authHeader: 'Authorization: Bearer',
      },
    },
  });
});

// ==========================================
// Attractive Male Voice Presets & Neural TTS
// ==========================================
type MaleVoiceId = 'orion' | 'atlas' | 'leo';

const MALE_VOICE_PRESETS: Record<
  MaleVoiceId,
  { voiceName: 'Charon' | 'Fenrir' | 'Puck'; label: string; style: string }
> = {
  orion: {
    voiceName: 'Charon',
    label: 'Orion · Warm Charismatic',
    style:
      'Warm, charismatic, resonant attractive male voice with rich baritone clarity, calm confidence, and smooth conversational pacing.',
  },
  atlas: {
    voiceName: 'Fenrir',
    label: 'Atlas · Deep Studio',
    style:
      'Deep, grounded, cinematic attractive male baritone with authoritative presence, crisp articulation, and natural warmth.',
  },
  leo: {
    voiceName: 'Puck',
    label: 'Leo · Crisp & Confident',
    style:
      'Smooth, engaging, articulate modern male voice with energetic confidence and clear natural cadence.',
  },
};

function resolveMaleVoiceId(raw: unknown): MaleVoiceId {
  if (raw === 'atlas' || raw === 'leo' || raw === 'orion') return raw;
  return 'orion';
}

function cleanTextForSpeech(rawText: string): string {
  const cleaned = ecosystem
    .stripThinkingTags(rawText)
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted for audio playback. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= 2400) return cleaned;
  return `${cleaned.slice(0, 2380).trim()}...`;
}

app.post('/api/rio/tts', async (req: Request, res: Response) => {
  try {
    const rawText = req.body?.text;
    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
      res.status(400).json({ error: 'Text is required for speech generation' });
      return;
    }

    const voiceId = resolveMaleVoiceId(req.body?.voiceId);
    const preset = MALE_VOICE_PRESETS[voiceId];
    const spokenText = cleanTextForSpeech(rawText);

    if (!spokenText) {
      res.status(400).json({ error: 'No speakable text found in message' });
      return;
    }

    if (!aiAudio) {
      res.status(503).json({
        error: 'Neural voice synthesis is unavailable right now; using browser voice synthesis.',
        fallback: 'browser-tts',
      });
      return;
    }

    const response = await aiAudio.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: spokenText,
              speechMetadata: {
                style: preset.style,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: preset.voiceName,
            },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: 'Voice model returned no audio data', fallback: 'browser-tts' });
      return;
    }

    res.json({
      audio: base64Audio,
      mimeType: 'audio/wav',
      voiceId,
      voiceLabel: preset.label,
    });
  } catch (err: any) {
    console.error('TTS generation error:', err);
    const classified = ecosystem.classifyGeminiError(err);
    const status = classified.category === 'quota' || classified.category === 'auth' ? 503 : classified.statusCode || 503;
    res.status(status).json({
      error: classified.userMessage || 'Failed to synthesize voice audio',
      errorCategory: classified.category,
      fallback: 'browser-tts',
    });
  }
});

// ==========================================
// Authentication & User Account Routes
// ==========================================
app.post('/api/auth/signup', async (req: Request, res: Response) => {
  try {
    if (!checkAuthRateLimit(req)) {
      res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
      return;
    }

    const body = req.body;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }

    const rawName = body.name;
    const rawEmail = body.email;
    const rawPassword = body.password;

    if (typeof rawName !== 'string' || typeof rawEmail !== 'string' || typeof rawPassword !== 'string') {
      res.status(400).json({ error: 'Name, email, and password are required' });
      return;
    }

    const name = rawName.trim();
    const email = rawEmail.trim().toLowerCase();

    if (name.length < 1 || name.length > 60) {
      res.status(400).json({ error: 'Display name must be between 1 and 60 characters' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }
    if (rawPassword.length < 8 || rawPassword.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters' });
      return;
    }

    let createdUser: StoredUser | null = null;
    let duplicateEmail = false;

    const passwordHash = await hashPassword(rawPassword);

    await runSerializedWrite(async () => {
      const users = await readUsers();
      if (users.some((u) => u.email === email)) {
        duplicateEmail = true;
        return;
      }

      createdUser = {
        id: crypto.randomUUID(),
        name,
        email,
        passwordHash,
        tier: 'Rio Ultra Supreme',
        createdAt: Date.now(),
        roleTitle: 'Creator & Explorer',
        bio: '',
        location: 'Huskgenix Workspace',
        avatarColor: 'cobalt',
        preferredModel: 'rio-flash',
      };
      users.push(createdUser);
      await writeUsers(users);
    });

    if (duplicateEmail || !createdUser) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const token = issueAuthToken(createdUser);
    setSessionCookie(res, token);
    res.status(201).json({ token, user: sanitizeUser(createdUser) });
  } catch (err) {
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Unable to create account right now' });
  }
});

app.post('/api/auth/signin', async (req: Request, res: Response) => {
  try {
    if (!checkAuthRateLimit(req)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please try again later.' });
      return;
    }

    const body = req.body;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }

    const rawEmail = body.email;
    const rawPassword = body.password;

    if (typeof rawEmail !== 'string' || typeof rawPassword !== 'string') {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const email = rawEmail.trim().toLowerCase();
    if (!isValidEmail(email) || rawPassword.length === 0 || rawPassword.length > 128) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const users = await readUsers();
    const user = users.find((u) => u.email === email);

    const passwordMatches = await verifyPassword(
      rawPassword,
      user ? user.passwordHash : DUMMY_TIMING_HASH
    );

    if (!user || !passwordMatches) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const token = issueAuthToken(user);
    setSessionCookie(res, token);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('Signin error:', err);
    res.status(500).json({ error: 'Unable to sign in right now' });
  }
});

app.post('/api/auth/signout', (req: Request, res: Response) => {
  const { token, viaCookie } = extractSessionToken(req);
  if (viaCookie && !hasValidCookieMutationGuard(req)) {
    res.status(403).json({ error: 'Cross-site request validation failed' });
    return;
  }
  if (token) {
    const payload = verifyAuthToken(token);
    if (payload) {
      revokedTokens.set(payload.jti, payload.exp);
    }
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const freshToken = issueAuthToken(req.authUser);
  setSessionCookie(res, freshToken);
  res.json({ user: sanitizeUser(req.authUser), token: freshToken });
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const body = req.body || {};
    const updates: Partial<StoredUser> = {};

    if (body.name !== undefined) {
      if (typeof body.name !== 'string') {
        res.status(400).json({ error: 'Invalid display name' });
        return;
      }
      const name = body.name.trim();
      if (name.length < 1 || name.length > 60) {
        res.status(400).json({ error: 'Display name must be between 1 and 60 characters' });
        return;
      }
      updates.name = name;
    }

    if (body.roleTitle !== undefined) {
      if (typeof body.roleTitle !== 'string' || body.roleTitle.trim().length > 60) {
        res.status(400).json({ error: 'Role title must be 60 characters or fewer' });
        return;
      }
      updates.roleTitle = body.roleTitle.trim();
    }

    if (body.bio !== undefined) {
      if (typeof body.bio !== 'string' || body.bio.trim().length > 240) {
        res.status(400).json({ error: 'Bio must be 240 characters or fewer' });
        return;
      }
      updates.bio = body.bio.trim();
    }

    if (body.location !== undefined) {
      if (typeof body.location !== 'string' || body.location.trim().length > 60) {
        res.status(400).json({ error: 'Location must be 60 characters or fewer' });
        return;
      }
      updates.location = body.location.trim();
    }

    if (body.avatarColor !== undefined) {
      if (typeof body.avatarColor !== 'string' || !ALLOWED_AVATAR_COLORS.has(body.avatarColor as AvatarColor)) {
        res.status(400).json({ error: 'Invalid avatar color selection' });
        return;
      }
      updates.avatarColor = body.avatarColor as AvatarColor;
    }

    if (body.preferredModel !== undefined) {
      if (typeof body.preferredModel !== 'string' || !ALLOWED_MODELS.has(body.preferredModel)) {
        res.status(400).json({ error: 'Invalid preferred model selection' });
        return;
      }
      updates.preferredModel = body.preferredModel;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'No valid profile fields provided' });
      return;
    }

    let updatedUser: StoredUser | null = null;
    const targetId = req.authUser.id;

    await runSerializedWrite(async () => {
      const users = await readUsers();
      const idx = users.findIndex((u) => u.id === targetId);
      if (idx !== -1) {
        users[idx] = { ...users[idx], ...updates };
        updatedUser = users[idx];
        await writeUsers(users);
      }
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    res.json({ user: sanitizeUser(updatedUser) });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Unable to update profile' });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!checkAuthRateLimit(req, 15)) {
      res.status(429).json({ error: 'Too many password change attempts. Please try again later.' });
      return;
    }
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Current password and new password are required' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters' });
      return;
    }

    const matches = await verifyPassword(currentPassword, req.authUser.passwordHash);
    if (!matches) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    const nextHash = await hashPassword(newPassword);
    let updatedUser: StoredUser | null = null;
    const targetId = req.authUser.id;

    await runSerializedWrite(async () => {
      const users = await readUsers();
      const idx = users.findIndex((u) => u.id === targetId);
      if (idx !== -1) {
        users[idx] = { ...users[idx], passwordHash: nextHash };
        updatedUser = users[idx];
        await writeUsers(users);
      }
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    if (req.authTokenPayload) {
      revokedTokens.set(req.authTokenPayload.jti, req.authTokenPayload.exp);
    }
    const freshToken = issueAuthToken(updatedUser);
    setSessionCookie(res, freshToken);
    res.json({ ok: true, token: freshToken, user: sanitizeUser(updatedUser) });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Unable to update password right now' });
  }
});

app.get('/api/auth/chats', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    ensureDataDir();
    const chatsPath = getSafeDataPath(`chats_${req.authUser.id}.json`);
    try {
      const raw = await fs.promises.readFile(chatsPath, 'utf-8');
      const parsed = JSON.parse(raw);
      res.json({ conversations: Array.isArray(parsed) ? parsed : [] });
    } catch (err: any) {
      if (err?.code === 'ENOENT') {
        res.json({ conversations: [] });
        return;
      }
      throw err;
    }
  } catch (err) {
    console.error('Load user chats error:', err);
    res.status(500).json({ error: 'Failed to load account conversations' });
  }
});

app.put('/api/auth/chats', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const conversations = req.body?.conversations;
    if (!Array.isArray(conversations) || conversations.length > 500) {
      res.status(400).json({ error: 'Invalid conversations payload' });
      return;
    }
    const targetId = req.authUser.id;
    await runSerializedWrite(async () => {
      ensureDataDir();
      const chatsPath = getSafeDataPath(`chats_${targetId}.json`);
      await fs.promises.writeFile(chatsPath, JSON.stringify(conversations), { mode: 0o600 });
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Save user chats error:', err);
    res.status(500).json({ error: 'Failed to save account conversations' });
  }
});

// Setup Vite or static serving + Live Voice WebSocket Bridge
async function setupServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false, // Disables Vite HMR websocket reconnection to eliminate websocket closed errors
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const liveWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/api/live-ws') {
        socket.destroy();
        return;
      }
      liveWss.handleUpgrade(req, socket, head, (ws) => {
        liveWss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  liveWss.on('connection', async (clientWs, req) => {
    const url = new URL(req.url || '/api/live-ws', `http://${req.headers.host || 'localhost'}`);
    const voiceId = resolveMaleVoiceId(url.searchParams.get('voice'));
    const preset = MALE_VOICE_PRESETS[voiceId];

    const sendFallbackAndClose = (reason: 'quota' | 'unavailable', message: string) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'fallback',
            reason,
            message,
          })
        );
        clientWs.close();
      }
    };

    if (!aiAudio) {
      sendFallbackAndClose(
        'unavailable',
        'Cloud realtime audio socket is unavailable — switched to HUSKGENIX standard voice & camera loop.'
      );
      return;
    }

    let closed = false;
    let sentReady = false;
    let session: any = null;
    const pendingMessages: Array<{ type: string; data?: string; text?: string }> = [];

    const sendReadyOnce = () => {
      if (sentReady || closed || clientWs.readyState !== WebSocket.OPEN) return;
      sentReady = true;
      clientWs.send(
        JSON.stringify({
          type: 'ready',
          voiceId,
          voiceLabel: preset.label,
        })
      );
    };

    const liveSystemInstruction = `You are Rio, the real-time live voice companion inside HUSKGENIX.
${HUSK9_ATTRIBUTION_DIRECTIVE}

LIVE VOICE CONVERSATION MANDATES:
- Speak as a warm, charismatic, confident male voice companion with natural rhythm and clarity.
- Keep spoken answers crisp, direct, and engaging — like a live voice conversation, not a long document.
- Never read out raw markdown symbols, backticks, or full URLs.
- Adapt smoothly when the user interrupts or pivots to a new subject.
- Respond fluently in English, Hindi, Hinglish, or whichever language the user speaks.`;

    clientWs.on('message', (rawData) => {
      if (closed) return;
      try {
        const msg = JSON.parse(rawData.toString());
        if (!session) {
          if (pendingMessages.length < 40) pendingMessages.push(msg);
          return;
        }
        if (msg?.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg?.type === 'video' && typeof msg.data === 'string' && msg.data.length > 0) {
          session.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (msg?.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          session.sendRealtimeInput({
            text: msg.text.trim().slice(0, 2000),
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    const cleanup = () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close error
      }
      session = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    try {
      session = await aiAudio.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: preset.voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: liveSystemInstruction,
        },
        callbacks: {
          onopen: () => {
            sendReadyOnce();
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    data: part.inlineData.data,
                  })
                );
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turnComplete' }));
            }
          },
          onerror: (err: any) => {
            console.error('Live API upstream error:', err);
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              if (!sentReady) {
                const classified = ecosystem.classifyGeminiError(err);
                sendFallbackAndClose(
                  classified.category === 'quota' ? 'quota' : 'unavailable',
                  classified.userMessage || 'Cloud live voice session unavailable; switching to standard voice mode.'
                );
                cleanup();
              } else {
                clientWs.send(
                  JSON.stringify({
                    type: 'error',
                    message: 'Live voice session encountered a connection error.',
                  })
                );
              }
            }
          },
          onclose: () => {
            closed = true;
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
        },
      });

      if (closed) {
        try {
          session?.close();
        } catch {
          // Ignore
        }
        return;
      }

      sendReadyOnce();

      while (pendingMessages.length > 0 && !closed) {
        const queued = pendingMessages.shift();
        if (queued?.type === 'audio' && typeof queued.data === 'string' && queued.data.length > 0) {
          session.sendRealtimeInput({
            audio: { data: queued.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (queued?.type === 'video' && typeof queued.data === 'string' && queued.data.length > 0) {
          session.sendRealtimeInput({
            video: { data: queued.data, mimeType: 'image/jpeg' },
          });
        } else if (queued?.type === 'text' && typeof queued.text === 'string' && queued.text.trim()) {
          session.sendRealtimeInput({ text: queued.text.trim().slice(0, 2000) });
        }
      }
    } catch (err: any) {
      console.error('Failed to initialize Live voice session:', err);
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        const classified = ecosystem.classifyGeminiError(err);
        sendFallbackAndClose(
          classified.category === 'quota' ? 'quota' : 'unavailable',
          classified.userMessage || 'Unable to start cloud live voice; switched to standard voice mode.'
        );
      }
      cleanup();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HUSKGENIX server with Rio 1.0, RIO 9.0 & Live Voice listening on http://0.0.0.0:${PORT}`);
  });
}

setupServer().catch((err) => {
  console.error('Server startup failed:', err);
});
