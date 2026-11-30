import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  createUniversalWebEngine,
  normalizeSearchMode,
  normalizeProviderPref,
  extractSiteName,
  type WebSearchMode,
  type SearchProviderPref,
  type WebSourceResult,
  type WebSearchStatusPayload,
} from './webEngine';
export function stripThinkingTags(text: string): string {
  if (typeof text !== 'string' || !text) return '';
  let cleaned = text
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '');
  cleaned = cleaned.replace(/^\s*<(?:thinking|think)>[\s\S]*?(?=(\{|\[|```|$))/i, '');
  return cleaned.trim();
}
import {
  createIndependentToolsRouter,
  validateAndExecuteProjectFiles,
} from './independentTools';
import {
  extractPlannedFilesFromPlan,
  verifyProjectStaticIntegrity,
  buildServerVerificationReport,
  formatHonestBuildReportMarkdown,
} from '../src/utils/projectVerification';
import { createAutonomousEngineSystem } from './autonomousEngine';
import type { ProjectBuildStatus, ProjectVerificationReport } from '../src/types';

export interface EcosystemDeps {
  ai: GoogleGenAI | null;
  hasApiKey: boolean;
  openAiApiKey?: string;
  openAiBaseUrl?: string;
  openAiOrganization?: string;
  openAiProject?: string;
  customFetch?: typeof fetch;
  skipDnsLookupForTest?: boolean;
  ensureDataDir: () => void;
  getSafeDataPath: (filename: string) => string;
  runSerializedWrite: (task: () => Promise<void>) => Promise<void>;
  resolveUserIdFromReq: (req: Request) => Promise<string | null>;
  persistCooldowns?: boolean;
}

export interface AgentStepPayload {
  agentId:
    | 'rio-planner'
    | 'rio-researcher'
    | 'rio-coder'
    | 'rio-designer'
    | 'rio-writer'
    | 'rio-analyst'
    | 'rio-9-verifier';
  agentName: string;
  role: string;
  status: 'running' | 'completed' | 'skipped';
  output: string;
  durationMs?: number;
}

export interface PersistedUsageStats {
  totalRequests: number;
  totalErrors: number;
  fallbackCount: number;
  researchCount: number;
  multiAgentCount: number;
  backgroundTaskCount: number;
  estimatedTokens: number;
  lastLatencyMs: number;
  avgLatencyMs: number;
  modelHits: Record<string, number>;
  lastErrorMessage?: string;
  updatedAt: number;
}

export interface PersistedTask {
  id: string;
  title: string;
  prompt: string;
  type: 'research' | 'multi-agent' | 'code' | 'writing';
  languagePref?: 'auto' | 'en' | 'hi' | 'hinglish';
  webSearchMode?: WebSearchMode;
  projectId?: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  stageLabel: string;
  result?: string;
  groundingSources?: WebSourceResult[];
  searchStatus?: WebSearchStatusPayload;
  agentSteps?: AgentStepPayload[];
  error?: string;
  modelUsed?: string;
  createdAt: number;
  updatedAt: number;
}

export const PRIMARY_INTELLIGENCE_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_INTELLIGENCE_MODEL = 'gemini-3.1-flash-lite';
export const CLOUD_RESCUE_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'] as const;

const PLACEHOLDER_API_KEY_RE =
  /^(?:MY_[A-Z0-9_]+|YOUR_[A-Z0-9_]+|REPLACE_ME|CHANGEME|TEST_KEY|PLACEHOLDER|<[^>]+>)$/i;

export function sanitizeServerApiKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned || PLACEHOLDER_API_KEY_RE.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

export function redactSensitiveTokens(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{8,}\b/g, 'sk-[REDACTED]')
    .replace(/\bAIza[A-Za-z0-9_-]{8,}\b/g, 'AIza[REDACTED]')
    .replace(/(Bearer\s+)[^\s"',;]+/gi, '$1[REDACTED]')
    .replace(/([?&](?:key|api_key|apikey|token)=)[^&\s"',;]+/gi, '$1[REDACTED]')
    .replace(/(x-goog-api-key\s*[:=]\s*)[^\s"',;]+/gi, '$1[REDACTED]');
}

export function buildLanguageDirective(languagePref?: string): string {
  switch (languagePref) {
    case 'hi':
      return '\n[LANGUAGE DIRECTIVE]: Respond clearly in natural Hindi (हिन्दी in Devanagari script), preserving accurate English technical identifiers/code keywords inside backticks or code blocks.';
    case 'hinglish':
      return '\n[LANGUAGE DIRECTIVE]: Respond in clear, friendly conversational Hinglish (Romanized Hindi + crisp English technical terms), matching the user tone naturally.';
    case 'en':
      return '\n[LANGUAGE DIRECTIVE]: Respond in clear, articulate English.';
    default:
      return '\n[MULTILINGUAL INTELLIGENCE]: Automatically detect and reply fluently in the user language (English, Hindi / हिन्दी, Hinglish, or other languages seamlessly).';
  }
}

export function sanitizeScopeId(raw: unknown): string {
  if (typeof raw !== 'string') return 'guest_default';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 4 ? cleaned : 'guest_default';
}

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type ClassifiedErrorCategory =
  | 'auth'
  | 'quota'
  | 'network'
  | 'model'
  | 'availability'
  | 'server';

export interface ClassifiedGeminiError {
  category: ClassifiedErrorCategory;
  statusCode: number;
  userMessage: string;
  rawDetail: string;
  retryable: boolean;
}

export function classifyGeminiError(err: any): ClassifiedGeminiError {
  const rawUnsafe =
    typeof err === 'string'
      ? err
      : err?.message || err?.error?.message || String(err || 'Unknown AI provider error');
  const rawMessage = redactSensitiveTokens(rawUnsafe);
  const statusNum = Number(err?.status || err?.code || err?.error?.code || 0);
  const lower = rawMessage.toLowerCase();

  if (
    statusNum === 401 ||
    statusNum === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('api key should be set') ||
    lower.includes('permission_denied') ||
    lower.includes('insufficient authentication scopes') ||
    lower.includes('unauthenticated') ||
    lower.includes('not configured')
  ) {
    return {
      category: 'auth',
      statusCode: statusNum === 401 ? 401 : 403,
      userMessage:
        'AI Authentication Error: Server AI credentials are missing, invalid, or lack permission. Please configure valid credentials and retry.',
      rawDetail: rawMessage.slice(0, 400),
      retryable: false,
    };
  }

  if (
    statusNum === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      category: 'quota',
      statusCode: 429,
      userMessage:
        'Temporary Capacity Notice: AI inference engines are experiencing peak request volume. Multi-model failover was attempted — please retry in a moment.',
      rawDetail: rawMessage.slice(0, 400),
      retryable: true,
    };
  }

  if (
    statusNum === 404 ||
    (lower.includes('not_found') && lower.includes('model')) ||
    lower.includes('is not found for api version') ||
    lower.includes('model not found')
  ) {
    return {
      category: 'model',
      statusCode: 404,
      userMessage:
        'Model Availability Notice: The requested AI model identifier is unavailable or unsupported on this endpoint.',
      rawDetail: rawMessage.slice(0, 400),
      retryable: false,
    };
  }

  if (
    statusNum === 503 ||
    statusNum === 504 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('deadline_exceeded')
  ) {
    return {
      category: 'availability',
      statusCode: 503,
      userMessage:
        'Temporary High Demand (503): The RIO cloud engine is temporarily overloaded. Automatic retries were attempted—please retry in a few seconds or switch models.',
      rawDetail: rawMessage.slice(0, 400),
      retryable: true,
    };
  }

  if (
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      category: 'network',
      statusCode: 502,
      userMessage:
        'Network Connection Error: Could not reach the HUSKGENIX cloud inference service. Please check connectivity and retry.',
      rawDetail: rawMessage.slice(0, 400),
      retryable: true,
    };
  }

  return {
    category: 'server',
    statusCode: statusNum >= 400 && statusNum < 600 ? statusNum : 500,
    userMessage: `AI Generation Failed: ${rawMessage.slice(0, 220)}`,
    rawDetail: rawMessage.slice(0, 400),
    retryable: statusNum >= 500,
  };
}

export function classifyOpenAiError(
  statusNum: number,
  rawBody: string,
  modelId: string
): ClassifiedGeminiError {
  let extractedMessage = rawBody || `HTTP ${statusNum}`;
  let errorCode = '';
  try {
    const parsed = JSON.parse(rawBody);
    if (typeof parsed?.error?.message === 'string') {
      extractedMessage = parsed.error.message;
    }
    if (typeof parsed?.error?.code === 'string') {
      errorCode = parsed.error.code;
    } else if (typeof parsed?.error?.type === 'string') {
      errorCode = parsed.error.type;
    }
  } catch {
    // raw text fallback
  }

  const safeDetail = redactSensitiveTokens(extractedMessage).slice(0, 400);
  const lower = `${safeDetail} ${errorCode}`.toLowerCase();

  if (
    statusNum === 401 ||
    lower.includes('invalid_api_key') ||
    lower.includes('incorrect api key') ||
    lower.includes('invalid authentication')
  ) {
    return {
      category: 'auth',
      statusCode: 401,
      userMessage:
        'AI Authentication Error (RIO Extended): OPENAI_API_KEY was rejected by OpenAI (HTTP 401). Verify your server-side OPENAI_API_KEY secret and retry.',
      rawDetail: `HTTP ${statusNum}${errorCode ? ` (${errorCode})` : ''}: ${safeDetail}`,
      retryable: false,
    };
  }

  if (
    statusNum === 403 ||
    lower.includes('insufficient_permissions') ||
    lower.includes('unsupported_country_region_territory') ||
    lower.includes('organization')
  ) {
    return {
      category: 'auth',
      statusCode: 403,
      userMessage:
        'AI Authentication Error (RIO Extended): The configured OPENAI_API_KEY lacks permission or project access for this endpoint (HTTP 403).',
      rawDetail: `HTTP ${statusNum}${errorCode ? ` (${errorCode})` : ''}: ${safeDetail}`,
      retryable: false,
    };
  }

  if (statusNum === 404 || lower.includes('model_not_found')) {
    return {
      category: 'model',
      statusCode: 404,
      userMessage: `Model Availability Notice (RIO Extended): OpenAI model "${modelId}" is unavailable for the configured credentials (HTTP 404).`,
      rawDetail: `HTTP ${statusNum}${errorCode ? ` (${errorCode})` : ''}: ${safeDetail}`,
      retryable: false,
    };
  }

  if (statusNum === 429 || lower.includes('rate_limit') || lower.includes('insufficient_quota')) {
    return {
      category: 'quota',
      statusCode: 429,
      userMessage:
        'AI Quota / Rate Limit (RIO Extended): OpenAI rate limit or billing quota reached (HTTP 429). Please check OpenAI billing/quota or switch models.',
      rawDetail: `HTTP ${statusNum}${errorCode ? ` (${errorCode})` : ''}: ${safeDetail}`,
      retryable: true,
    };
  }

  if (statusNum >= 500) {
    return {
      category: 'availability',
      statusCode: statusNum,
      userMessage: `Temporary Availability Notice (RIO Extended): OpenAI service returned HTTP ${statusNum}. Please retry in a moment.`,
      rawDetail: `HTTP ${statusNum}: ${safeDetail}`,
      retryable: true,
    };
  }

  return {
    category: 'server',
    statusCode: statusNum >= 400 ? statusNum : 500,
    userMessage: `RIO Extended Request Failed (HTTP ${statusNum || 500}): ${safeDetail.slice(0, 220)}`,
    rawDetail: `HTTP ${statusNum}: ${safeDetail}`,
    retryable: false,
  };
}

export function classifyRouterError(err: any): ClassifiedGeminiError {
  return classifyGeminiError(err);
}

export async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new Error('Task aborted');
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Task aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function normalizeConversationContents(
  messages: any[],
  fewShotExamples?: any[]
): Array<{ role: 'user' | 'model'; parts: any[] }> {
  const validMessages = (Array.isArray(messages) ? messages : []).filter((m: any) => {
    if (!m || m.isError) return false;
    const hasText = typeof m.text === 'string' && m.text.trim().length > 0;
    const hasImages = Array.isArray(m.images) && m.images.length > 0;
    return hasText || hasImages;
  });

  const rawTurns: Array<{ role: 'user' | 'model'; parts: any[] }> = validMessages.map((m: any) => {
    const parts: any[] = [];

    if (Array.isArray(m.images)) {
      for (const att of m.images) {
        if (att?.textContent && typeof att.textContent === 'string') {
          parts.push({
            text: `\n[Attached File: ${att.name || 'document'} (${att.mimeType || 'text/plain'})]\n\`\`\`\n${att.textContent.slice(0, 24000)}\n\`\`\``,
          });
        } else if (att?.data && typeof att.data === 'string') {
          const rawBase64 = att.data.replace(/^data:[^;]+;base64,/, '');
          if (rawBase64) {
            parts.push({
              inlineData: {
                mimeType: att.mimeType || 'image/jpeg',
                data: rawBase64,
              },
            });
          }
        }
      }
    }

    if (typeof m.text === 'string' && m.text.trim().length > 0) {
      parts.push({ text: m.text });
    }

    return {
      role: m.role === 'model' || m.role === 'rio' ? 'model' : 'user',
      parts: parts.length > 0 ? parts : [{ text: ' ' }],
    };
  });

  const fewShots: Array<{ role: 'user' | 'model'; parts: any[] }> = [];
  if (Array.isArray(fewShotExamples)) {
    for (const ex of fewShotExamples) {
      if (ex?.input && ex.input.trim() && ex?.output && ex.output.trim()) {
        fewShots.push({ role: 'user', parts: [{ text: ex.input.trim() }] });
        fewShots.push({ role: 'model', parts: [{ text: ex.output.trim() }] });
      }
    }
  }

  const combined = [...fewShots, ...rawTurns];
  const merged: Array<{ role: 'user' | 'model'; parts: any[] }> = [];
  for (const turn of combined) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts.push(...turn.parts);
    } else {
      merged.push({ role: turn.role, parts: [...turn.parts] });
    }
  }

  // Keep recent 24 turns so long sessions stay crisp and avoid token-prefill lag
  const windowed = merged.length > 24 ? merged.slice(-24) : merged;

  // Ensure Gemini conversations begin with a user turn when possible
  while (windowed.length > 1 && windowed[0].role === 'model') {
    windowed.shift();
  }

  return windowed;
}

function defaultUsageStats(): PersistedUsageStats {
  return {
    totalRequests: 0,
    totalErrors: 0,
    fallbackCount: 0,
    researchCount: 0,
    multiAgentCount: 0,
    backgroundTaskCount: 0,
    estimatedTokens: 0,
    lastLatencyMs: 0,
    avgLatencyMs: 0,
    modelHits: {},
    updatedAt: Date.now(),
  };
}

function defaultWorkspaceState() {
  return {
    knowledgeVault: [
      {
        id: 'know-husk9-mission',
        title: 'HUSKGENIX & RIO 9.0 Ecosystem Vision',
        content:
          'Product identity: HUSKGENIX. AI identity: RIO 9.0. Mission: Make powerful AI creation and productivity tools accessible to everyone.',
        tags: ['huskgenix', 'rio-9', 'mission'],
        source: 'System Handbook',
        updatedAt: Date.now(),
      },
    ],
    projects: [],
    extensions: [],
    memoryEnabled: true,
    selfCheckEnabled: true,
    languagePref: 'auto',
    webSearchMode: 'auto' as WebSearchMode,
    searchProviderPref: 'auto' as SearchProviderPref,
    activeProjectId: '',
    updatedAt: Date.now(),
  };
}

export function createEcosystemSystem(deps: EcosystemDeps) {
  const { ai, ensureDataDir, getSafeDataPath, runSerializedWrite, resolveUserIdFromReq } = deps;
  const router = express.Router();
  const activeTaskControllers = new Map<string, AbortController>();
  const resolvedOpenAiKey = sanitizeServerApiKey(deps.openAiApiKey ?? process.env.OPENAI_API_KEY);
  const webEngine = createUniversalWebEngine({
    ensureDataDir,
    getSafeDataPath,
    runSerializedWrite,
    hasGeminiKey: Boolean(ai),
    hasOpenAiKey: Boolean(resolvedOpenAiKey),
    customFetch: deps.customFetch,
    skipDnsLookupForTest: deps.skipDnsLookupForTest,
  });

  // Instance-scoped capacity cooldown tracker (optionally persisted across server restarts)
  const COOLDOWN_CACHE_FILENAME = 'model_cooldowns.json';
  const FAILURE_COOLDOWN_STEPS_MS = [5 * 60 * 1000, 30 * 60 * 1000, 2 * 60 * 60 * 1000];
  const MODEL_NOT_FOUND_COOLDOWN_MS = 6 * 60 * 60 * 1000;
  const modelCooldowns = new Map<string, number>();
  const modelFailureStreaks = new Map<string, number>();

  if (deps.persistCooldowns) {
    try {
      ensureDataDir();
      const raw = fs.readFileSync(getSafeDataPath(COOLDOWN_CACHE_FILENAME), 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const now = Date.now();
        for (const [modelName, until] of Object.entries(parsed)) {
          if (typeof until === 'number' && Number.isFinite(until) && until > now) {
            modelCooldowns.set(modelName, until);
          }
        }
      }
    } catch {
      // Ignore missing or unreadable cooldown cache on startup
    }
  }

  function persistCooldownSnapshot() {
    if (!deps.persistCooldowns) return;
    const now = Date.now();
    const snapshot: Record<string, number> = {};
    for (const [modelName, until] of modelCooldowns.entries()) {
      if (until > now + 10_000) {
        snapshot[modelName] = until;
      }
    }
    void writeJsonFile(COOLDOWN_CACHE_FILENAME, snapshot).catch(() => {});
  }

  function isModelCooledDown(model: string): boolean {
    const until = modelCooldowns.get(model);
    if (!until) return false;
    if (Date.now() >= until) {
      modelCooldowns.delete(model);
      return false;
    }
    return true;
  }

  function resolveCooldownDurationMs(durationOrErr?: number | any): number {
    if (typeof durationOrErr === 'number' && Number.isFinite(durationOrErr) && durationOrErr > 0) {
      return durationOrErr;
    }
    const raw =
      typeof durationOrErr === 'string'
        ? durationOrErr
        : durationOrErr?.message || durationOrErr?.error?.message || String(durationOrErr || '');
    const lower = raw.toLowerCase();
    const isDailyQuota =
      lower.includes('perday') ||
      lower.includes('requests per day') ||
      lower.includes('free_tier_requests');

    let parsedDelayMs = 0;
    const retryMatch = raw.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
    if (retryMatch && (retryMatch[1] || retryMatch[2] || retryMatch[3])) {
      const hours = Number(retryMatch[1] || 0);
      const mins = Number(retryMatch[2] || 0);
      const secs = Number(retryMatch[3] || 0);
      parsedDelayMs = Math.round((hours * 3600 + mins * 60 + secs) * 1000);
    } else {
      const jsonDelay = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
      if (jsonDelay) parsedDelayMs = Number(jsonDelay[1]) * 1000;
    }

    if (isDailyQuota || parsedDelayMs > 5 * 60 * 1000) {
      const bounded = Math.max(parsedDelayMs || 60 * 60 * 1000, 60 * 60 * 1000);
      return Math.min(bounded, 12 * 60 * 60 * 1000);
    }
    if (parsedDelayMs > 0) {
      return Math.min(Math.max(parsedDelayMs, 45_000), 10 * 60 * 1000);
    }
    return 90_000;
  }

  function markModelCooldown(model: string, durationOrErr: number | any = 90_000): number {
    const ms = resolveCooldownDurationMs(durationOrErr);
    modelCooldowns.set(model, Date.now() + ms);
    if (ms >= 60_000) {
      persistCooldownSnapshot();
    }
    return ms;
  }

  function clearModelFailureStreak(model: string) {
    modelFailureStreaks.delete(model);
  }

  function markModelFailureCooldown(
    model: string,
    category: ClassifiedErrorCategory,
    err?: any
  ): number {
    if (category === 'model') {
      return markModelCooldown(model, MODEL_NOT_FOUND_COOLDOWN_MS);
    }
    if (category === 'quota') {
      return markModelCooldown(model, err);
    }
    const streak = modelFailureStreaks.get(model) || 0;
    modelFailureStreaks.set(model, streak + 1);
    const ms =
      FAILURE_COOLDOWN_STEPS_MS[Math.min(streak, FAILURE_COOLDOWN_STEPS_MS.length - 1)];
    return markModelCooldown(model, ms);
  }

  function orderModelsWithCooldown(baseList: string[]): string[] {
    const deduped = Array.from(new Set(baseList));
    const healthy = deduped.filter((m) => !isModelCooledDown(m));
    const cooled = deduped.filter((m) => isModelCooledDown(m));
    return [...healthy, ...cooled];
  }

  async function resolveScope(req: Request): Promise<string> {
    const userId = await resolveUserIdFromReq(req);
    if (userId) return sanitizeScopeId(`user_${userId}`);
    const headerWs = req.headers['x-husk9-workspace-id'];
    if (typeof headerWs === 'string') return sanitizeScopeId(`ws_${headerWs}`);
    return 'guest_default';
  }

  const independentTools = createIndependentToolsRouter({
    ensureDataDir,
    getSafeDataPath,
    resolveScope,
    webEngine,
  });

  router.use(independentTools.router);

  async function readJsonFile<T>(filename: string, fallback: T): Promise<T> {
    ensureDataDir();
    const filePath = getSafeDataPath(filename);
    try {
      const raw = await fs.promises.readFile(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    } catch (err: any) {
      if (err?.code === 'ENOENT') return fallback;
      throw err;
    }
  }

  async function writeJsonFile(filename: string, data: unknown): Promise<void> {
    await runSerializedWrite(async () => {
      ensureDataDir();
      const filePath = getSafeDataPath(filename);
      await fs.promises.writeFile(filePath, JSON.stringify(data, null, 2), { mode: 0o600 });
    });
  }

  async function recordTelemetry(
    scope: string,
    patch: {
      modelUsed?: string;
      latencyMs?: number;
      estimatedChars?: number;
      fallbackUsed?: boolean;
      errorMessage?: string;
      kind?: 'chat' | 'research' | 'multi-agent' | 'task';
    }
  ) {
    try {
      const filename = `usage_${scope}.json`;
      const stats = await readJsonFile<PersistedUsageStats>(filename, defaultUsageStats());
      stats.totalRequests += 1;
      if (patch.kind === 'research') stats.researchCount += 1;
      if (patch.kind === 'multi-agent') stats.multiAgentCount += 1;
      if (patch.kind === 'task') stats.backgroundTaskCount += 1;
      if (patch.fallbackUsed) stats.fallbackCount += 1;
      if (patch.errorMessage) {
        stats.totalErrors += 1;
        stats.lastErrorMessage = patch.errorMessage.slice(0, 220);
      }
      if (patch.modelUsed) {
        stats.modelHits[patch.modelUsed] = (stats.modelHits[patch.modelUsed] || 0) + 1;
      }
      if (typeof patch.latencyMs === 'number' && patch.latencyMs >= 0) {
        stats.lastLatencyMs = Math.round(patch.latencyMs);
        stats.avgLatencyMs =
          stats.totalRequests <= 1
            ? Math.round(patch.latencyMs)
            : Math.round((stats.avgLatencyMs * (stats.totalRequests - 1) + patch.latencyMs) / stats.totalRequests);
      }
      if (typeof patch.estimatedChars === 'number' && patch.estimatedChars > 0) {
        stats.estimatedTokens += Math.round(patch.estimatedChars / 4);
      }
      stats.updatedAt = Date.now();
      await writeJsonFile(filename, stats);
    } catch {
      // Telemetry failures must never break primary workflows
    }
  }

  /**
   * Build safe Gemini config per model capability:
   * - gemini-4-hydrogen: supports thinkingConfig.thinkingLevel, tools, responseMimeType, systemInstruction; NEVER sampling params or thinkingBudget.
   * - gemini-3.1-flash-lite: supports temperature, topP, maxOutputTokens, tools, responseMimeType, systemInstruction.
   */
  function sanitizeConfigForModel(
    model: string,
    opts: {
      systemInstruction?: string;
      tools?: any[];
      responseMimeType?: string;
      stopSequences?: string[];
      safetySettings?: any[];
      thinkingLevel?: ThinkingLevel;
      temperature?: number;
      topP?: number;
      maxOutputTokens?: number;
    }
  ) {
    const config: any = {};
    if (opts.systemInstruction) config.systemInstruction = opts.systemInstruction;
    if (opts.tools && opts.tools.length > 0) config.tools = opts.tools;
    if (opts.responseMimeType === 'application/json') config.responseMimeType = 'application/json';
    if (opts.stopSequences && opts.stopSequences.length > 0) config.stopSequences = opts.stopSequences;
    if (opts.safetySettings && opts.safetySettings.length > 0) config.safetySettings = opts.safetySettings;

    if (model === PRIMARY_INTELLIGENCE_MODEL) {
      config.thinkingConfig = {
        thinkingLevel: opts.thinkingLevel ?? ThinkingLevel.LOW,
      };
    } else {
      if (typeof opts.temperature === 'number') {
        config.temperature = Math.max(0, Math.min(2, opts.temperature));
      }
      if (typeof opts.topP === 'number') {
        config.topP = Math.max(0, Math.min(1, opts.topP));
      }
      if (typeof opts.maxOutputTokens === 'number') {
        config.maxOutputTokens = Math.max(1, opts.maxOutputTokens);
      }
    }
    return config;
  }

  async function generateTextWithFallback(params: {
    contents: any;
    systemInstruction?: string;
    tools?: any[];
    thinkingLevel?: ThinkingLevel;
    preferFast?: boolean;
    temperature?: number;
    responseMimeType?: string;
    signal?: AbortSignal;
  }): Promise<{
    text: string;
    modelUsed: string;
    fallbackUsed: boolean;
    groundingSources: Array<{ title?: string; uri?: string }>;
    searchQueries: string[];
    latencyMs: number;
  }> {
    const start = Date.now();
    if (!ai) {
      throw new Error('AI Authentication Error: Server cloud AI credentials are not configured.');
    }

    const baseCandidates = params.preferFast
      ? [FALLBACK_INTELLIGENCE_MODEL, PRIMARY_INTELLIGENCE_MODEL, ...CLOUD_RESCUE_MODELS]
      : [PRIMARY_INTELLIGENCE_MODEL, FALLBACK_INTELLIGENCE_MODEL, ...CLOUD_RESCUE_MODELS];
    const candidates = orderModelsWithCooldown(baseCandidates);

    const raceTextTimeout = async <T>(
      promise: Promise<T>,
      label: string,
      timeoutMs: number
    ): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          promise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              const err: any = new Error(`Model ${label} timed out generating response`);
              err.status = 504;
              reject(err);
            }, timeoutMs);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    let lastError: any = null;
    for (let i = 0; i < candidates.length; i++) {
      const model = candidates[i];
      const hasMoreFallbacks = i < candidates.length - 1;
      const maxAttempts = model === PRIMARY_INTELLIGENCE_MODEL && hasMoreFallbacks ? 1 : 2;
      let activeTools = params.tools;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (params.signal?.aborted) throw new Error('Task aborted');
        const attemptStart = Date.now();
        try {
          const config = sanitizeConfigForModel(model, {
            systemInstruction: params.systemInstruction,
            tools: activeTools,
            thinkingLevel: params.thinkingLevel ?? ThinkingLevel.LOW,
            temperature: params.temperature,
            responseMimeType: params.responseMimeType,
          });
          const genPromise = ai.models.generateContent({
            model,
            contents: params.contents,
            config,
          });
          const timeoutMs = Array.isArray(activeTools) && activeTools.length > 0 ? 10500 : 7500;
          const response = hasMoreFallbacks
            ? await raceTextTimeout(genPromise, model, timeoutMs)
            : await genPromise;

          const textOut = (response.text || '').trim();
          if (!textOut) {
            if (hasMoreFallbacks) markModelFailureCooldown(model, 'availability');
            throw new Error(`Model ${model} returned an empty response.`);
          }

          clearModelFailureStreak(model);
          const groundingChunks = (response as any).candidates?.[0]?.groundingMetadata?.groundingChunks || [];
          const searchQueries = (response as any).candidates?.[0]?.groundingMetadata?.webSearchQueries || [];
          const groundingSources = groundingChunks
            .map((c: any) => ({
              title: c.web?.title || 'Verified Source',
              uri: c.web?.uri || '',
            }))
            .filter((s: any) => Boolean(s.uri));

          return {
            text: textOut,
            modelUsed: model,
            fallbackUsed: i > 0,
            groundingSources,
            searchQueries,
            latencyMs: Date.now() - start,
          };
        } catch (err: any) {
          lastError = err;
          const classified = classifyGeminiError(err);
          if (classified.category === 'auth') {
            throw err;
          }
          if (Number(err?.status) === 504) {
            if (hasMoreFallbacks) markModelFailureCooldown(model, 'availability', err);
            break;
          }
          if (classified.category === 'quota') {
            const cooldownMs = markModelCooldown(model, err);
            const hasSearchTools = Array.isArray(activeTools) && activeTools.some((t) => t?.googleSearch || t?.urlContext);
            if (cooldownMs < 10 * 60 * 1000 && hasSearchTools && attempt < maxAttempts - 1) {
              activeTools = activeTools!.filter((t) => !t?.googleSearch && !t?.urlContext);
              await sleepWithAbort(150, params.signal);
              continue;
            }
            break;
          }
          if (
            (classified.category === 'availability' || classified.category === 'network') &&
            attempt < maxAttempts - 1 &&
            !(hasMoreFallbacks && Date.now() - attemptStart > 1200)
          ) {
            await sleepWithAbort(250 * (attempt + 1), params.signal);
            continue;
          }
          if (
            hasMoreFallbacks &&
            (classified.category === 'availability' ||
              classified.category === 'network' ||
              classified.category === 'model')
          ) {
            markModelFailureCooldown(model, classified.category, err);
          }
          break;
        }
      }
    }

    throw lastError || new Error('All configured models failed to generate a response.');
  }

  async function generateTextViaRouter(params: {
    scope: string;
    contents: any;
    systemInstruction?: string;
    tools?: any[];
    thinkingLevel?: ThinkingLevel;
    preferFast?: boolean;
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
    signal?: AbortSignal;
  }): Promise<{
    text: string;
    modelUsed: string;
    fallbackUsed: boolean;
    routedProvider: string;
    groundingSources: Array<{ title?: string; uri?: string }>;
    searchQueries: string[];
    latencyMs: number;
  }> {
    const cloudRes = await generateTextWithFallback({
      contents: params.contents,
      systemInstruction: params.systemInstruction,
      tools: params.tools,
      thinkingLevel: params.thinkingLevel,
      preferFast: params.preferFast,
      temperature: params.temperature,
      responseMimeType: params.responseMimeType,
      signal: params.signal,
    });
    return {
      ...cloudRes,
      routedProvider: 'rio-cloud',
    };
  }

  // ==========================================
  // Workspace State, Backup & Usage Routes
  // ==========================================
  router.get('/api/workspace/state', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const state = await readJsonFile(`workspace_${scope}.json`, defaultWorkspaceState());
      res.json({ scope, state });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load workspace state' });
    }
  });

  router.put('/api/workspace/state', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const incoming = req.body?.state;
      if (!incoming || typeof incoming !== 'object') {
        res.status(400).json({ error: 'Valid workspace state object is required' });
        return;
      }

      const sanitizedExtensions = Array.isArray(incoming.extensions)
        ? incoming.extensions.slice(0, 100).map((ext: any) => {
            const safeUrl =
              typeof ext.endpointUrl === 'string' && isSafePublicHttpsUrl(ext.endpointUrl)
                ? ext.endpointUrl
                : undefined;
            return {
              id: String(ext.id || crypto.randomUUID()).slice(0, 64),
              name: String(ext.name || 'Custom Extension').slice(0, 80),
              description: String(ext.description || '').slice(0, 300),
              category: ['intelligence', 'developer', 'creative', 'integration', 'custom'].includes(ext.category)
                ? ext.category
                : 'custom',
              version: String(ext.version || '1.0.0').slice(0, 20),
              author: String(ext.author || 'User').slice(0, 60),
              installed: Boolean(ext.installed),
              enabled: Boolean(ext.enabled),
              permissions: Array.isArray(ext.permissions)
                ? ext.permissions.filter((p: string) =>
                    ['web_search', 'url_read', 'code_exec', 'knowledge_read', 'project_write'].includes(p)
                  )
                : [],
              systemPromptAddon:
                typeof ext.systemPromptAddon === 'string' ? ext.systemPromptAddon.slice(0, 1200) : undefined,
              endpointUrl: safeUrl,
            };
          })
        : [];

      const sanitizedState = {
        knowledgeVault: Array.isArray(incoming.knowledgeVault) ? incoming.knowledgeVault.slice(0, 200) : [],
        projects: Array.isArray(incoming.projects) ? incoming.projects.slice(0, 80) : [],
        extensions: sanitizedExtensions,
        memories: Array.isArray(incoming.memories) ? incoming.memories.slice(0, 200) : undefined,
        memoryEnabled: incoming.memoryEnabled !== false,
        selfCheckEnabled: incoming.selfCheckEnabled !== false,
        languagePref: ['auto', 'en', 'hi', 'hinglish'].includes(incoming.languagePref)
          ? incoming.languagePref
          : 'auto',
        webSearchMode: normalizeSearchMode(incoming.webSearchMode, 'auto'),
        searchProviderPref: normalizeProviderPref(incoming.searchProviderPref, 'auto'),
        activeProjectId:
          typeof incoming.activeProjectId === 'string'
            ? incoming.activeProjectId.slice(0, 80)
            : '',
        updatedAt: Date.now(),
      };

      await writeJsonFile(`workspace_${scope}.json`, sanitizedState);
      res.json({ ok: true, state: sanitizedState });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save workspace state' });
    }
  });

  router.get('/api/workspace/usage', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const usage = await readJsonFile<PersistedUsageStats>(`usage_${scope}.json`, defaultUsageStats());
      res.json({ scope, usage });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load usage telemetry' });
    }
  });

  router.get('/api/workspace/backup', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const state = await readJsonFile(`workspace_${scope}.json`, defaultWorkspaceState());
      const tasks = await readJsonFile<PersistedTask[]>(`tasks_${scope}.json`, []);
      const usage = await readJsonFile<PersistedUsageStats>(`usage_${scope}.json`, defaultUsageStats());
      res.json({
        backupVersion: 'husk9-rio-9.0-v1',
        exportedAt: Date.now(),
        scope,
        state,
        tasks,
        usage,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to generate backup' });
    }
  });

  router.post('/api/workspace/restore', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const backup = req.body;
      if (!backup || typeof backup !== 'object' || !backup.state || typeof backup.state !== 'object') {
        res.status(400).json({ error: 'Invalid backup archive payload' });
        return;
      }
      await writeJsonFile(`workspace_${scope}.json`, {
        ...defaultWorkspaceState(),
        ...backup.state,
        updatedAt: Date.now(),
      });
      if (Array.isArray(backup.tasks)) {
        await writeJsonFile(`tasks_${scope}.json`, backup.tasks.slice(0, 100));
      }
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to restore backup' });
    }
  });

  // ==========================================
  // HUSKGENIX Universal Web Engine Routes
  // ==========================================
  router.get('/api/web/status', (_req: Request, res: Response) => {
    res.json({
      defaultProvider: normalizeProviderPref(process.env.HUSK9_SEARCH_PROVIDER, 'auto'),
      providers: webEngine.getConfiguredProviders(),
      metrics: webEngine.getMetrics(),
      compatibility: webEngine.getCompatibilityCatalog(),
    });
  });

  router.post('/api/web/search', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const {
        query = '',
        mode = 'force',
        providerPref = 'auto',
        projectId = '',
        extensionPermissions,
      } = req.body || {};

      if (typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Search query is required' });
        return;
      }

      const effectiveMode = normalizeSearchMode(mode, 'force');
      const decision = webEngine.decideWebSearch({
        query,
        mode: effectiveMode,
        extensionPermissions: Array.isArray(extensionPermissions) ? extensionPermissions : undefined,
        enforcePermissions: Array.isArray(extensionPermissions),
      });

      if (!decision.executeSearch) {
        res.status(decision.permissionBlocked ? 403 : 200).json({
          ok: false,
          query: decision.cleanQuery,
          providerUsed: 'none',
          cacheHit: false,
          latencyMs: 0,
          results: [],
          extractedPages: 0,
          reason: decision.reason,
          permissionBlocked: decision.permissionBlocked,
          error: decision.permissionBlocked ? decision.reason : undefined,
        });
        return;
      }

      const permSet = new Set(Array.isArray(extensionPermissions) ? extensionPermissions : []);
      const result = await webEngine.executeSearch({
        scope,
        query: decision.cleanQuery,
        mode: effectiveMode,
        providerPref: normalizeProviderPref(providerPref, 'auto'),
        projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim().slice(0, 80) : undefined,
        extractTopPages: !Array.isArray(extensionPermissions) || permSet.has('url_read'),
        targetUrls: decision.targetUrls,
      });

      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Universal web search failed' });
    }
  });

  router.get('/api/web/history', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : undefined;
      const store = await webEngine.readWebStore(scope);
      res.json({
        history: projectId ? store.history.filter((h) => h.projectId === projectId) : store.history,
        savedSources: projectId
          ? store.savedSources.filter((s) => s.projectId === projectId)
          : store.savedSources,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load web search history' });
    }
  });

  router.delete('/api/web/history', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.trim()
          ? req.query.projectId.trim()
          : undefined;
      await webEngine.clearHistory(scope, projectId);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to clear web search history' });
    }
  });

  router.post('/api/web/saved-sources', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const { title, uri, siteName, snippet, publishedDate, projectId, query } = req.body || {};
      if (typeof uri !== 'string' || !uri.trim()) {
        res.status(400).json({ error: 'Valid public URL is required' });
        return;
      }
      const saved = await webEngine.saveSource(scope, {
        title: typeof title === 'string' ? title : extractSiteName(uri),
        uri,
        siteName: typeof siteName === 'string' ? siteName : undefined,
        snippet: typeof snippet === 'string' ? snippet : undefined,
        publishedDate: typeof publishedDate === 'string' ? publishedDate : undefined,
        projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim().slice(0, 80) : undefined,
        query: typeof query === 'string' ? query : undefined,
      });
      if (!saved) {
        res.status(400).json({ error: 'Source URL is invalid or points to a restricted host' });
        return;
      }
      res.status(201).json({ source: saved });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to save source' });
    }
  });

  router.delete('/api/web/saved-sources/:id', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      await webEngine.deleteSavedSource(scope, req.params.id);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to delete saved source' });
    }
  });

  function mergeSources(
    existing: WebSourceResult[],
    incoming: Array<{ title?: string; uri?: string; siteName?: string; snippet?: string; publishedDate?: string; provider?: string }>
  ): WebSourceResult[] {
    const out = [...existing];
    const seen = new Set(out.map((s) => (s.uri || '').trim().toLowerCase()));
    for (const s of incoming) {
      const uri = (s.uri || '').trim();
      if (!uri) continue;
      const key = uri.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          title: s.title || extractSiteName(uri),
          uri,
          siteName: s.siteName || extractSiteName(uri),
          snippet: s.snippet,
          publishedDate: s.publishedDate,
          provider: s.provider,
        });
      }
    }
    return out;
  }

  async function resolveUniversalSearchForPrompt(opts: {
    scope: string;
    query: string;
    mode?: WebSearchMode;
    providerPref?: SearchProviderPref;
    modelType?: string;
    agentRole?: string;
    projectId?: string;
    extensionPermissions?: string[];
    signal?: AbortSignal;
  }): Promise<{
    status: WebSearchStatusPayload;
    contextAddon: string;
    sources: WebSourceResult[];
    queries: string[];
    allowNativeGoogleSearch: boolean;
  }> {
    const hasPermArray = Array.isArray(opts.extensionPermissions);
    const permSet = new Set(hasPermArray ? opts.extensionPermissions : []);
    const decision = webEngine.decideWebSearch({
      query: opts.query,
      mode: opts.mode,
      agentRole: opts.agentRole,
      extensionPermissions: opts.extensionPermissions,
      enforcePermissions: hasPermArray,
    });

    if (!decision.executeSearch) {
      return {
        status: {
          mode: decision.mode,
          executed: false,
          reason: decision.reason,
          permissionBlocked: decision.permissionBlocked,
        },
        contextAddon: '',
        sources: [],
        queries: [],
        allowNativeGoogleSearch: false,
      };
    }

    const shouldExtractPages =
      (decision.mode === 'force' ||
        decision.targetUrls.length > 0 ||
        opts.agentRole === 'rio-researcher') &&
      (!hasPermArray || permSet.has('url_read'));

    // Cap non-forced 'auto' web searches to 1400ms so slow external hosts never block chat streaming
    let autoSearchSignal = opts.signal;
    let autoTimeoutTimer: ReturnType<typeof setTimeout> | undefined;
    let autoAbortController: AbortController | undefined;
    if (decision.mode !== 'force' && decision.targetUrls.length === 0) {
      autoAbortController = new AbortController();
      if (opts.signal) {
        if (opts.signal.aborted) autoAbortController.abort();
        else opts.signal.addEventListener('abort', () => autoAbortController?.abort(), { once: true });
      }
      autoTimeoutTimer = setTimeout(() => autoAbortController?.abort(), 1400);
      autoSearchSignal = autoAbortController.signal;
    }

    let searchRes;
    try {
      searchRes = await webEngine.executeSearch({
        scope: opts.scope,
        query: decision.cleanQuery || 'latest overview',
        mode: decision.mode,
        providerPref: opts.providerPref,
        modelType: opts.modelType,
        agentId: opts.agentRole,
        projectId: opts.projectId,
        extractTopPages: shouldExtractPages,
        targetUrls: decision.targetUrls,
        signal: autoSearchSignal,
      });
    } finally {
      if (autoTimeoutTimer) clearTimeout(autoTimeoutTimer);
    }

    const contextAddon = searchRes.ok
      ? webEngine.buildSearchContextBlock(searchRes.query, searchRes.results, searchRes.providerUsed)
      : '';

    return {
      status: {
        mode: decision.mode,
        executed: true,
        reason: decision.reason,
        providerUsed: searchRes.providerUsed,
        cacheHit: searchRes.cacheHit,
        queries: searchRes.query ? [searchRes.query] : [],
        extractedPages: searchRes.extractedPages,
        error: searchRes.error,
      },
      contextAddon,
      sources: searchRes.results,
      queries: searchRes.query ? [searchRes.query] : [],
      allowNativeGoogleSearch: true,
    };
  }

  // ==========================================
  // Deep Research with Citations (SSE)
  // ==========================================
  router.post('/api/rio/research', async (req: Request, res: Response) => {
    const scope = await resolveScope(req);
    const {
      query = '',
      languagePref = 'auto',
      knowledgeContext = '',
      memoryContext = '',
      webSearchMode = 'force',
      searchProviderPref = 'auto',
      projectId = '',
      extensionPermissions,
    } = req.body || {};

    if (typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Research query is required' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const start = Date.now();
    try {
      res.write(
        `data: ${JSON.stringify({
          stage: 'Querying HUSKGENIX Universal Web Engine and synthesizing cited findings...',
        })}\n\n`
      );

      const effectiveMode = normalizeSearchMode(webSearchMode, 'force');
      const webData = await resolveUniversalSearchForPrompt({
        scope,
        query: query.trim(),
        mode: effectiveMode,
        providerPref: normalizeProviderPref(searchProviderPref, 'auto'),
        modelType: 'rio-ultra',
        agentRole: 'rio-researcher',
        projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
        extensionPermissions: Array.isArray(extensionPermissions) ? extensionPermissions : undefined,
      });

      res.write(
        `data: ${JSON.stringify({
          searchStatus: webData.status,
          groundingSources: webData.sources,
          searchQueries: webData.queries,
        })}\n\n`
      );

      const sysInst = `You are RIO 9.0 Deep Researcher inside HUSKGENIX.
Conduct thorough multi-source research with clear citations, structured headings, key takeaways, technical evidence, and zero speculation.
If facts cannot be verified from sources, mark them clearly as unconfirmed.
${buildLanguageDirective(languagePref)}
${memoryContext || ''}
${knowledgeContext || ''}
${webData.contextAddon}`;

      const result = await generateTextViaRouter({
        scope,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Conduct a deep, citation-backed research report on:\n\n"${query.trim()}"\n\nInclude:\n1. Executive Summary\n2. Key Verified Findings (with source citations)\n3. Comparative Technical / Strategic Analysis\n4. Actionable Recommendations`,
              },
            ],
          },
        ],
        systemInstruction: sysInst,
        tools: webData.allowNativeGoogleSearch
          ? /https?:\/\/\S+/i.test(query)
            ? [{ googleSearch: {} }, { urlContext: {} }]
            : [{ googleSearch: {} }]
          : undefined,
        thinkingLevel: ThinkingLevel.LOW,
      });

      const reportText = result.text;
      const mergedSources = mergeSources(
        webData.sources,
        result.groundingSources.map((s) => ({ ...s, provider: 'gemini-native' }))
      );
      const mergedQueries = Array.from(new Set([...webData.queries, ...result.searchQueries]));
      const modelUsed = result.modelUsed;
      const fallbackUsed = result.fallbackUsed;

      if (mergedSources.length > 0 || mergedQueries.length > 0) {
        res.write(
          `data: ${JSON.stringify({
            groundingSources: mergedSources,
            searchQueries: mergedQueries,
          })}\n\n`
        );
      }

      res.write(
        `data: ${JSON.stringify({
          text: reportText,
          routedModel: modelUsed,
          routedProvider: result.routedProvider,
          fallbackUsed,
          verifiedSummary: `Deep Research verified across ${mergedSources.length} web source(s) via ${modelUsed} (${result.routedProvider}).`,
        })}\n\n`
      );

      await recordTelemetry(scope, {
        modelUsed,
        latencyMs: Date.now() - start,
        estimatedChars: query.length + reportText.length,
        fallbackUsed,
        kind: 'research',
      });

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (err: any) {
      const classified = classifyRouterError(err);
      await recordTelemetry(scope, {
        errorMessage: classified.rawDetail,
        latencyMs: Date.now() - start,
        kind: 'research',
      });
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

  // ==========================================
  // Multi-Agent Intelligence Collaboration (SSE)
  // ==========================================
  async function executeMultiAgentWorkflow(
    prompt: string,
    opts: {
      scope?: string;
      languagePref?: string;
      knowledgeContext?: string;
      memoryContext?: string;
      enableWebSearch?: boolean;
      webSearchMode?: WebSearchMode;
      searchProviderPref?: SearchProviderPref;
      projectId?: string;
      extensionPermissions?: string[];
      onStep?: (step: AgentStepPayload) => void;
      signal?: AbortSignal;
    }
  ): Promise<{
    steps: AgentStepPayload[];
    finalReport: string;
    groundingSources: WebSourceResult[];
    searchQueries: string[];
    searchStatus?: WebSearchStatusPayload;
    modelUsed: string;
    routedProvider: string;
    fallbackUsed: boolean;
  }> {
    const scope = opts.scope || 'guest_default';
    const effectiveMode: WebSearchMode =
      opts.enableWebSearch === false ? 'off' : normalizeSearchMode(opts.webSearchMode, 'auto');
    const providerPref = normalizeProviderPref(opts.searchProviderPref, 'auto');

    const steps: AgentStepPayload[] = [];
    let collectedSources: WebSourceResult[] = [];
    const collectedQueries: string[] = [];
    let latestSearchStatus: WebSearchStatusPayload | undefined;
    const langDir = buildLanguageDirective(opts.languagePref);
    let lastModel = PRIMARY_INTELLIGENCE_MODEL;
    let anyFallback = false;

    const pushStep = (step: AgentStepPayload) => {
      const idx = steps.findIndex((s) => s.agentId === step.agentId);
      if (idx >= 0) steps[idx] = step;
      else steps.push(step);
      opts.onStep?.(step);
    };

    // Determine specialist squad dynamically from task intent
    const lower = prompt.toLowerCase();
    const needsCoder =
      /\b(code|app|api|bug|typescript|react|python|build|game|3d|css|html|database|schema|server|function|script)\b/.test(
        lower
      );
    const needsDesigner =
      /\b(ui|ux|design|interface|theme|layout|brand|visual|animation|landing|responsive|mobile)\b/.test(lower);
    const needsWriter =
      /\b(write|article|blog|pitch|story|script|email|copy|essay|hindi|presentation|doc|readme)\b/.test(lower);
    const needsAnalyst =
      /\b(analyze|metrics|data|compare|roi|strategy|audit|benchmark|cost|market|security|risk)\b/.test(lower);

    const specialists: Array<{
      id: AgentStepPayload['agentId'];
      name: string;
      role: string;
      instruction: string;
    }> = [
      {
        id: 'rio-researcher',
        name: 'Rio Researcher',
        role: 'Facts, Patterns & Technical Context',
        instruction:
          'You are Rio Researcher. Provide concise verified facts, technical constraints, best-practice patterns, and key references.',
      },
    ];

    if (needsCoder) {
      specialists.push({
        id: 'rio-coder',
        name: 'Rio Coder',
        role: 'Architecture & Production Code',
        instruction:
          'You are Rio Coder. Produce clean, complete, secure implementation code or concrete API/architecture specs without placeholders.',
      });
    }
    if (needsDesigner) {
      specialists.push({
        id: 'rio-designer',
        name: 'Rio Designer',
        role: 'UX Flow, Hierarchy & Visual System',
        instruction:
          'You are Rio Designer. Specify responsive layout structure, interaction ergonomics, accessible contrast, and clean visual hierarchy.',
      });
    }
    if (needsAnalyst || (!needsCoder && !needsDesigner && !needsWriter)) {
      specialists.push({
        id: 'rio-analyst',
        name: 'Rio Analyst',
        role: 'Trade-offs, Metrics & Risk Audit',
        instruction:
          'You are Rio Analyst. Evaluate quantitative trade-offs, edge cases, failure modes, and measurable KPIs.',
      });
    }
    if (needsWriter) {
      specialists.push({
        id: 'rio-writer',
        name: 'Rio Writer',
        role: 'Narrative Clarity & Multilingual Prose',
        instruction:
          'You are Rio Writer. Craft clear, engaging structured prose adapted cleanly to the user language.',
      });
    }

    const activeSpecialists = specialists.slice(0, 3);

    // 1. Rio Planner (connected to Universal Web Engine)
    const planStart = Date.now();
    pushStep({
      agentId: 'rio-planner',
      agentName: 'Rio Planner',
      role: 'Task Decomposition & Agent Routing',
      status: 'running',
      output: 'Decomposing objective into multi-agent execution plan...',
    });

    const plannerWeb = await resolveUniversalSearchForPrompt({
      scope,
      query: prompt,
      mode: effectiveMode,
      providerPref,
      agentRole: 'rio-planner',
      projectId: opts.projectId,
      extensionPermissions: opts.extensionPermissions,
      signal: opts.signal,
    });
    if (plannerWeb.sources.length > 0) {
      collectedSources = mergeSources(collectedSources, plannerWeb.sources);
    }
    for (const q of plannerWeb.queries) {
      if (!collectedQueries.includes(q)) collectedQueries.push(q);
    }
    latestSearchStatus = plannerWeb.status;

    const planRes = await generateTextViaRouter({
      scope,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Create a concise 3-4 step execution plan assigning sub-tasks for this prompt:\n"${prompt}"\nSelected team: ${activeSpecialists.map((s) => s.name).join(', ')}. Keep under 160 words.`,
            },
          ],
        },
      ],
      systemInstruction: `You are Rio Planner inside HUSKGENIX.${langDir}${opts.memoryContext || ''}${plannerWeb.contextAddon}`,
      tools: plannerWeb.allowNativeGoogleSearch ? [{ googleSearch: {} }] : undefined,
      preferFast: true,
      temperature: 0.4,
      signal: opts.signal,
    });
    const planOutput = planRes.text;
    lastModel = planRes.modelUsed;
    anyFallback = anyFallback || planRes.fallbackUsed;
    if (planRes.groundingSources.length > 0) {
      collectedSources = mergeSources(
        collectedSources,
        planRes.groundingSources.map((s) => ({ ...s, provider: 'gemini-native' }))
      );
    }

    pushStep({
      agentId: 'rio-planner',
      agentName: 'Rio Planner',
      role: 'Task Decomposition & Agent Routing',
      status: 'completed',
      output: planOutput,
      durationMs: Date.now() - planStart,
    });

    // 2. Specialist Agents (executed concurrently in parallel for rapid multi-agent synthesis)
    for (const spec of activeSpecialists) {
      pushStep({
        agentId: spec.id,
        agentName: spec.name,
        role: spec.role,
        status: 'running',
        output: `${spec.name} is working on sub-task...`,
      });
    }

    const specialistOutcomes = await Promise.all(
      activeSpecialists.map(async (spec) => {
        if (opts.signal?.aborted) throw new Error('Task aborted');
        const specStart = Date.now();

        // Reuse planner's Universal Web Engine sources when already retrieved to avoid redundant search waits
        const specWeb =
          plannerWeb.status.executed && plannerWeb.sources.length > 0
            ? {
                ...plannerWeb,
                allowNativeGoogleSearch: effectiveMode === 'force',
              }
            : await resolveUniversalSearchForPrompt({
                scope,
                query: prompt,
                mode: effectiveMode,
                providerPref,
                agentRole: spec.id,
                projectId: opts.projectId,
                extensionPermissions: opts.extensionPermissions,
                signal: opts.signal,
              });

        const specRes = await generateTextViaRouter({
          scope,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `User Objective: "${prompt}"\nPlanner Blueprint:\n${planOutput}\n\nProvide your focused contribution as ${spec.name} (${spec.role}). Keep concrete and thorough without repeating others.`,
                },
              ],
            },
          ],
          systemInstruction: `${spec.instruction}${langDir}${opts.knowledgeContext || ''}${specWeb.contextAddon}`,
          tools:
            specWeb.allowNativeGoogleSearch && (effectiveMode === 'force' || specWeb.sources.length === 0)
              ? [{ googleSearch: {} }]
              : undefined,
          preferFast: true,
          thinkingLevel: ThinkingLevel.LOW,
          signal: opts.signal,
        });

        pushStep({
          agentId: spec.id,
          agentName: spec.name,
          role: spec.role,
          status: 'completed',
          output: specRes.text,
          durationMs: Date.now() - specStart,
        });

        return { spec, specWeb, specRes };
      })
    );

    for (const { specWeb, specRes } of specialistOutcomes) {
      lastModel = specRes.modelUsed;
      anyFallback = anyFallback || specRes.fallbackUsed;
      if (specWeb.sources.length > 0) {
        collectedSources = mergeSources(collectedSources, specWeb.sources);
      }
      for (const q of specWeb.queries) {
        if (!collectedQueries.includes(q)) collectedQueries.push(q);
      }
      if (specWeb.status.executed) {
        latestSearchStatus = specWeb.status;
      }
      if (specRes.groundingSources.length > 0) {
        collectedSources = mergeSources(
          collectedSources,
          specRes.groundingSources.map((s) => ({ ...s, provider: 'rio-live-grounding' }))
        );
      }
    }

    // 3. RIO 9.0 Self-Checking & Final Synthesis
    const verStart = Date.now();
    pushStep({
      agentId: 'rio-9-verifier',
      agentName: 'RIO 9.0 Supervisor',
      role: 'Self-Check, Fact Verification & Synthesis',
      status: 'running',
      output: 'Auditing specialist outputs and retrieved web citations for consistency...',
    });

    const specialistDigest = steps
      .map((s) => `### ${s.agentName} (${s.role})\n${s.output}`)
      .join('\n\n');

    const verifierCitationContext =
      collectedSources.length > 0
        ? `\n\n[VERIFIED CITATIONS COLLECTED BY SQUAD]\n${collectedSources
            .map((s, i) => `[${i + 1}] ${s.title} (${s.uri})`)
            .join('\n')}\nOnly cite links present above; never fabricate URLs.`
        : '';

    const finalRes = await generateTextViaRouter({
      scope,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Original User Request:\n"${prompt}"\n\nCollaborating Agent Outputs:\n${specialistDigest}\n\nInstructions:\n1. Cross-check all technical claims, logic, citations, and code snippets for gaps or errors.\n2. Produce ONE cohesive, executive-grade unified response for the user.\n3. End with a short "**RIO 9.0 Verification Check**" note confirming what was verified.`,
            },
          ],
        },
      ],
      systemInstruction: `You are RIO 9.0, Chief Intelligence Orchestrator of HUSKGENIX.${langDir}${opts.memoryContext || ''}${opts.knowledgeContext || ''}${verifierCitationContext}`,
      thinkingLevel: ThinkingLevel.LOW,
      signal: opts.signal,
    });
    const finalReport = finalRes.text;
    lastModel = finalRes.modelUsed;
    anyFallback = anyFallback || finalRes.fallbackUsed;

    pushStep({
      agentId: 'rio-9-verifier',
      agentName: 'RIO 9.0 Supervisor',
      role: 'Self-Check, Fact Verification & Synthesis',
      status: 'completed',
      output: `Verified consistency, edge-case coverage, and ${collectedSources.length} retrieved citation(s) via ${finalRes.routedProvider}.`,
      durationMs: Date.now() - verStart,
    });

    return {
      steps,
      finalReport,
      groundingSources: collectedSources,
      searchQueries: collectedQueries,
      searchStatus: latestSearchStatus,
      modelUsed: lastModel,
      routedProvider: finalRes.routedProvider,
      fallbackUsed: anyFallback,
    };
  }

  router.post('/api/rio/multi-agent', async (req: Request, res: Response) => {
    const scope = await resolveScope(req);
    const {
      prompt = '',
      languagePref = 'auto',
      knowledgeContext = '',
      memoryContext = '',
      enableWebSearch = true,
      webSearchMode = 'auto',
      searchProviderPref = 'auto',
      projectId = '',
      extensionPermissions,
    } = req.body || {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required for Multi-Agent execution' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const start = Date.now();
    try {
      const outcome = await executeMultiAgentWorkflow(prompt.trim(), {
        scope,
        languagePref,
        knowledgeContext,
        memoryContext,
        enableWebSearch,
        webSearchMode: normalizeSearchMode(webSearchMode, enableWebSearch === false ? 'off' : 'auto'),
        searchProviderPref: normalizeProviderPref(searchProviderPref, 'auto'),
        projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
        extensionPermissions: Array.isArray(extensionPermissions) ? extensionPermissions : undefined,
        onStep: (step) => {
          res.write(`data: ${JSON.stringify({ agentStep: step })}\n\n`);
        },
      });

      if (outcome.searchStatus) {
        res.write(`data: ${JSON.stringify({ searchStatus: outcome.searchStatus })}\n\n`);
      }
      if (outcome.groundingSources.length > 0 || outcome.searchQueries.length > 0) {
        res.write(
          `data: ${JSON.stringify({
            groundingSources: outcome.groundingSources,
            searchQueries: outcome.searchQueries,
          })}\n\n`
        );
      }

      res.write(
        `data: ${JSON.stringify({
          text: outcome.finalReport,
          routedModel: outcome.modelUsed,
          routedProvider: outcome.routedProvider,
          fallbackUsed: outcome.fallbackUsed,
          verifiedSummary: `Synthesized across ${outcome.steps.length} agents (${outcome.routedProvider})`,
        })}\n\n`
      );

      await recordTelemetry(scope, {
        modelUsed: outcome.modelUsed,
        latencyMs: Date.now() - start,
        estimatedChars: prompt.length + outcome.finalReport.length,
        fallbackUsed: outcome.fallbackUsed,
        kind: 'multi-agent',
      });

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (err: any) {
      const classified = classifyRouterError(err);
      await recordTelemetry(scope, {
        errorMessage: classified.rawDetail,
        latencyMs: Date.now() - start,
        kind: 'multi-agent',
      });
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

  // ==========================================
  // Real AI Project Execution Agent (SSE + Fix)
  // ==========================================
  function sanitizeProjectFileName(rawName: unknown, fallback = 'index.html'): string {
    if (typeof rawName !== 'string') return fallback;
    const cleaned = rawName
      .trim()
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\.\.\//g, '')
      .replace(/[^a-zA-Z0-9._/-]/g, '-')
      .slice(0, 120);
    return cleaned || fallback;
  }

  function inferProjectFileLanguage(fileName: string, rawLang?: unknown): string {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
    if (lower.endsWith('.css')) return 'css';
    if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
    if (lower.endsWith('.jsx')) return 'jsx';
    if (lower.endsWith('.tsx')) return 'tsx';
    if (lower.endsWith('.ts')) return 'typescript';
    if (lower.endsWith('.json')) return 'json';
    if (lower.endsWith('.md')) return 'markdown';
    if (lower.endsWith('.svg')) return 'svg';
    if (lower.endsWith('.py')) return 'python';
    return typeof rawLang === 'string' && rawLang.trim() ? rawLang.trim().toLowerCase() : 'plaintext';
  }

  function parseGeneratedProjectPayload(
    rawText: string,
    defaultName: string
  ): {
    projectName: string;
    description: string;
    kind: 'app' | 'game' | 'writing' | 'research' | 'code';
    files: Array<{ name: string; language: string; content: string }>;
  } {
    const normalizedRaw = stripThinkingTags(rawText);
    const tryExtractJson = (text: string): any | null => {
      const cleaned = stripThinkingTags(text);
      try {
        return JSON.parse(cleaned);
      } catch {
        const fenced = cleaned.match(/```(?:json)?\s*\r?\n([\s\S]*?)```/i);
        if (fenced?.[1]) {
          try {
            return JSON.parse(fenced[1].trim());
          } catch {
            // ignore
          }
        }
        const firstBrace = cleaned.indexOf('{');
        const lastBrace = cleaned.lastIndexOf('}');
        if (firstBrace >= 0 && lastBrace > firstBrace) {
          try {
            return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
          } catch {
            // ignore
          }
        }
      }
      return null;
    };

    const parsedJson = tryExtractJson(normalizedRaw);
    if (parsedJson && Array.isArray(parsedJson.files) && parsedJson.files.length > 0) {
      const validKind = ['app', 'game', 'writing', 'research', 'code'].includes(parsedJson.kind)
        ? parsedJson.kind
        : 'app';
      const files = parsedJson.files
        .filter((f: any) => f && typeof f.content === 'string')
        .slice(0, 24)
        .map((f: any, idx: number) => {
          const name = sanitizeProjectFileName(f.name, `file-${idx + 1}.txt`);
          return {
            name,
            language: inferProjectFileLanguage(name, f.language),
            content: String(f.content),
          };
        });
      if (files.length > 0) {
        return {
          projectName:
            typeof parsedJson.projectName === 'string' && parsedJson.projectName.trim()
              ? parsedJson.projectName.trim().slice(0, 80)
              : defaultName,
          description:
            typeof parsedJson.description === 'string' && parsedJson.description.trim()
              ? parsedJson.description.trim().slice(0, 240)
              : `Built by RIO 9.0 Project Execution Agent`,
          kind: validKind,
          files,
        };
      }
    }

    // Fallback: extract named or typed markdown code blocks into structured project files
    const extractedFiles: Array<{ name: string; language: string; content: string }> = [];
    const blockRe = /```([a-zA-Z0-9._-]*)\s*\r?\n([\s\S]*?)```/g;
    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = blockRe.exec(normalizedRaw)) !== null) {
      count += 1;
      const langRaw = (match[1] || 'html').toLowerCase();
      const body = match[2] || '';
      const nameHint = body.match(/^(?:\/\/|<!--|\/\*|#)\s*([a-zA-Z0-9._/-]+\.[a-zA-Z0-9]+)/);
      const extMap: Record<string, string> = {
        html: 'index.html',
        htm: 'index.html',
        css: 'styles.css',
        javascript: 'app.js',
        js: 'app.js',
        jsx: 'App.jsx',
        tsx: 'App.tsx',
        typescript: 'main.ts',
        ts: 'main.ts',
        json: 'data.json',
        markdown: 'README.md',
        md: 'README.md',
      };
      const fileName = sanitizeProjectFileName(
        nameHint?.[1] || extMap[langRaw] || `module-${count}.${langRaw || 'txt'}`
      );
      extractedFiles.push({
        name: fileName,
        language: inferProjectFileLanguage(fileName, langRaw),
        content: body.trim(),
      });
    }

    if (extractedFiles.length > 0) {
      return {
        projectName: defaultName,
        description: 'Built by RIO 9.0 Project Execution Agent',
        kind: 'app',
        files: extractedFiles,
      };
    }

    throw new Error('Project generator returned no structured workspace files.');
  }

  async function upsertProjectInWorkspaceStore(
    scope: string,
    projectInput: {
      id?: string;
      name: string;
      description: string;
      kind: 'app' | 'game' | 'writing' | 'research' | 'code';
      files: Array<{ name: string; language: string; content: string }>;
      buildStatus?: ProjectBuildStatus;
      plannedFiles?: string[];
      verificationReport?: ProjectVerificationReport;
    }
  ) {
    const filename = `workspace_${scope}.json`;
    const state = await readJsonFile<any>(filename, defaultWorkspaceState());
    const projects = Array.isArray(state.projects) ? [...state.projects] : [];
    const now = Date.now();
    const targetId = projectInput.id && projectInput.id.trim() ? projectInput.id.trim() : `proj-${now}`;
    const existingIdx = projects.findIndex((p: any) => p.id === targetId);
    const prevFiles = existingIdx >= 0 && Array.isArray(projects[existingIdx]?.files) ? projects[existingIdx].files : [];

    const mappedFiles = projectInput.files.map((f, idx) => {
      const existingFile = prevFiles.find((pf: any) => pf.name === f.name);
      return {
        id: existingFile?.id || `file-${now}-${idx}-${crypto.randomUUID().slice(0, 5)}`,
        name: f.name,
        language: f.language,
        content: f.content,
        updatedAt: now,
      };
    });

    const savedProject = {
      id: targetId,
      name: projectInput.name,
      description: projectInput.description,
      kind: projectInput.kind,
      files: mappedFiles,
      buildStatus: projectInput.buildStatus,
      plannedFiles: projectInput.plannedFiles,
      verificationReport: projectInput.verificationReport,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      projects[existingIdx] = savedProject;
    } else {
      projects.unshift(savedProject);
    }

    await writeJsonFile(filename, {
      ...state,
      projects: projects.slice(0, 80),
      activeProjectId: savedProject.id,
      updatedAt: now,
    });

    return savedProject;
  }

  const autonomousEngine = createAutonomousEngineSystem({
    resolveScope,
    generateTextViaRouter,
    resolveUniversalSearchForPrompt,
    readJsonFile,
    writeJsonFile,
    upsertProjectInWorkspaceStore,
    parseGeneratedProjectPayload,
    sanitizeProjectFileName,
    inferProjectFileLanguage,
    classifyRouterError,
    buildLanguageDirective,
    stripThinkingTags,
    recordTelemetry,
  });
  router.use(autonomousEngine.router);

  router.post('/api/rio/build-project', async (req: Request, res: Response) => {
    const scope = await resolveScope(req);
    const {
      prompt = '',
      projectId = '',
      projectName = '',
      projectKind = 'app',
      existingFiles = [],
      languagePref = 'auto',
      knowledgeContext = '',
    } = req.body || {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Project description prompt is required' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const start = Date.now();
    const abortCtrl = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortCtrl.abort();
    });

    const emit = (payload: Record<string, any>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const stageHistory: Array<{ stage: ProjectBuildStatus; at: number; detail?: string }> = [];
    const pushStage = (stage: ProjectBuildStatus, detail?: string) => {
      stageHistory.push({ stage, at: Date.now(), detail });
    };

    try {
      const cleanPrompt = prompt.trim();
      const targetProjName =
        typeof projectName === 'string' && projectName.trim()
          ? projectName.trim().slice(0, 80)
          : cleanPrompt.split(/[\n.!?]/)[0].trim().slice(0, 48) || 'HUSKGENIX Workspace App';
      const langDir = buildLanguageDirective(languagePref);
      const normalizedKind: 'app' | 'game' | 'writing' | 'research' | 'code' =
        ['app', 'game', 'writing', 'research', 'code'].includes(projectKind) ? projectKind : 'app';

      // Stage 1: Planning
      const planStart = Date.now();
      pushStage('Planning', 'Designing file architecture and planned workspace files.');
      emit({
        stage: 'planning',
        projectStatus: 'Planning',
        statusText: 'Planning · Rio Planner is defining requirements & exact file list...',
        agentStep: {
          agentId: 'rio-planner',
          agentName: 'Rio Planner',
          role: 'Requirements & File Architecture',
          status: 'running',
          output: 'Analyzing project scope, target workspace filenames, and runtime verification steps...',
        },
        terminalLine: {
          kind: 'info',
          text: `$ rio-agent build "${cleanPrompt.slice(0, 100)}"\n[STAGE: Planning] Designing architecture and planned file manifest...`,
        },
      });

      const existingFilesNote =
        Array.isArray(existingFiles) && existingFiles.length > 0
          ? `\nExisting workspace files (${existingFiles.map((f: any) => f.name).join(', ')}) can be updated or replaced as needed.`
          : '';

      const planRes = await generateTextViaRouter({
        scope,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Create a crisp 4-bullet implementation plan for building:\n"${cleanPrompt}"${existingFilesNote}\nInclude a line starting with "Planned Files:" listing the exact workspace filenames to create (e.g. Planned Files: index.html, styles.css, app.js), plus runtime verification checks to perform after launch. Do NOT claim any code or FPS/physics has been verified yet. Keep under 160 words.`,
              },
            ],
          },
        ],
        systemInstruction: `You are Rio Planner in HUSKGENIX Project Execution Engine.${langDir}`,
        thinkingLevel: ThinkingLevel.LOW,
        signal: abortCtrl.signal,
      });

      const plannedFiles = extractPlannedFilesFromPlan(planRes.text);

      emit({
        stage: 'plan-ready',
        projectStatus: 'Planning',
        plan: planRes.text,
        plannedFiles,
        agentStep: {
          agentId: 'rio-planner',
          agentName: 'Rio Planner',
          role: 'Requirements & File Architecture',
          status: 'completed',
          output: planRes.text,
          durationMs: Date.now() - planStart,
        },
        terminalLine: {
          kind: 'output',
          text: `[STAGE: Planning Complete] Planned files (${plannedFiles.length}): ${plannedFiles.join(', ') || 'not explicitly listed'}\n${planRes.text}`,
        },
      });

      // Stage 2: Building
      const codeStart = Date.now();
      pushStage('Building', 'Synthesizing multi-file workspace codebase.');
      emit({
        stage: 'generating',
        projectStatus: 'Building',
        statusText: 'Building · Rio Coder is writing workspace project files...',
        agentStep: {
          agentId: 'rio-coder',
          agentName: 'Rio Coder',
          role: 'Multi-File Code Synthesis',
          status: 'running',
          output: `Generating workspace files${plannedFiles.length > 0 ? ` (${plannedFiles.join(', ')})` : ''}...`,
        },
        terminalLine: {
          kind: 'info',
          text: '[STAGE: Building] Generating multi-file workspace codebase...',
        },
      });

      const plannedFilesContract =
        plannedFiles.length > 0
          ? `\nMANDATORY FILE LIST FROM PLAN:\nCreate ALL of these exact filenames without renaming them: ${plannedFiles.join(', ')}.`
          : '';

      const genPrompt = `Build a complete, real, immediately runnable web project for:
"${cleanPrompt}"

Implementation Blueprint:
${planRes.text}
${plannedFilesContract}

STRICT OUTPUT CONTRACT:
Return ONLY valid JSON matching this schema:
{
  "projectName": "${targetProjName.replace(/"/g, '\\"')}",
  "description": "Concise 1-sentence project summary",
  "kind": "${normalizedKind}",
  "files": [
    { "name": "index.html", "language": "html", "content": "..." },
    { "name": "styles.css", "language": "css", "content": "..." },
    { "name": "app.js", "language": "javascript", "content": "..." }
  ]
}

TECHNICAL RULES:
1. Always include an "index.html" entry file linking cleanly to sibling files (exact matching filenames in <link rel="stylesheet" href="..."> and <script src="..."></script>), OR include React/JSX files (index.html + App.jsx + styles.css) using React 18 browser globals cleanly without local Vite build steps.
2. Zero placeholders, zero TODOs, zero omitted sections. Every UI control, loop, or logic handler must be implemented cleanly.
3. Keep all JavaScript syntactically valid and browser-safe (never call window.alert).`;

      const genRes = await generateTextViaRouter({
        scope,
        contents: [{ role: 'user', parts: [{ text: genPrompt }] }],
        systemInstruction: `You are Rio Coder, a principal full-stack engineer inside HUSKGENIX.${knowledgeContext ? `\n${knowledgeContext}` : ''} Return strictly valid JSON with a complete "files" array.`,
        responseMimeType: 'application/json',
        thinkingLevel: ThinkingLevel.LOW,
        signal: abortCtrl.signal,
      });

      const parsedProject = parseGeneratedProjectPayload(genRes.text, targetProjName);
      pushStage('Files Created', `Created ${parsedProject.files.length} workspace file(s).`);

      emit({
        stage: 'saving',
        projectStatus: 'Files Created',
        statusText: `Files Created · Wrote ${parsedProject.files.length} file(s); starting static & sandbox checks...`,
        terminalLine: {
          kind: 'info',
          text: `[STAGE: Files Created] Saved ${parsedProject.files.length} file(s): ${parsedProject.files.map((f) => f.name).join(', ')} (not yet verified)`,
        },
      });

      let savedProject = await upsertProjectInWorkspaceStore(scope, {
        id: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
        name: parsedProject.projectName,
        description: parsedProject.description,
        kind: parsedProject.kind,
        files: parsedProject.files,
        buildStatus: 'Files Created',
        plannedFiles,
      });

      emit({
        project: savedProject,
        projectStatus: 'Files Created',
        agentStep: {
          agentId: 'rio-coder',
          agentName: 'Rio Coder',
          role: 'Multi-File Code Synthesis',
          status: 'completed',
          output: `Files Created (${savedProject.files.length}): ${savedProject.files.map((f: any) => f.name).join(', ')}`,
          durationMs: Date.now() - codeStart,
        },
      });

      // Stage 3: Static Code Checks (plan vs workspace consistency, imports, dependencies, entry points) + Isolated Node VM Sandbox Checks
      emit({
        stage: 'executing',
        projectStatus: 'Files Created',
        statusText: 'Running static integrity checks & isolated Node VM sandbox checks...',
        terminalLine: {
          kind: 'info',
          text: '[STATIC CHECK] Auditing plan filenames, imports, dependencies & entry points...\n[SANDBOX VM] Running isolated Node VM syntax & script checks (mocked DOM)...',
        },
      });

      let staticReport = verifyProjectStaticIntegrity(savedProject.files, plannedFiles, parsedProject.kind);
      let execReport = validateAndExecuteProjectFiles(savedProject.files);

      for (const sc of staticReport.staticChecks) {
        emit({
          terminalLine: {
            kind: sc.status === 'failed' ? 'error' : sc.status === 'passed' ? 'output' : 'info',
            text: `[STATIC ${sc.status.toUpperCase()}] ${sc.label}: ${sc.detail}`,
          },
        });
      }
      for (const line of execReport.logs) {
        emit({
          terminalLine: {
            kind: line.startsWith('[ERROR') ? 'error' : 'output',
            text: line,
          },
        });
      }

      let repairPasses = 0;
      while ((!staticReport.ok || !execReport.ok) && repairPasses < 2 && !abortCtrl.signal.aborted) {
        repairPasses += 1;
        const combinedRepairErrors = [staticReport.summaryError, execReport.summaryError]
          .filter((s) => typeof s === 'string' && s.trim())
          .join('\n');

        emit({
          stage: 'fixing',
          projectStatus: 'Building',
          statusText: `Checks detected issues — Rio Coder auto-repair pass ${repairPasses}/2...`,
          terminalLine: {
            kind: 'error',
            text: `[CHECK FAILURE]\n${combinedRepairErrors}\n[RIO AUTO-FIX] Repairing missing planned files, filename mismatches, references & code errors (pass ${repairPasses}/2)...`,
          },
        });

        const fixPrompt = `The generated project failed verification in HUSKGENIX's sandbox.

PLANNED FILES:
${plannedFiles.length > 0 ? plannedFiles.join(', ') : '(not specified)'}

ERROR REPORT:
${combinedRepairErrors}

CURRENT FILES (JSON):
${JSON.stringify(
  savedProject.files.map((f: any) => ({ name: f.name, language: f.language, content: f.content }))
)}

Fix every missing planned file, filename inconsistency, broken local reference/import, and syntax or runtime error reported above. Return ONLY valid JSON:
{
  "files": [
    { "name": "...", "language": "...", "content": "...complete fixed file content..." }
  ]
}`;

        const fixRes = await generateTextViaRouter({
          scope,
          contents: [{ role: 'user', parts: [{ text: fixPrompt }] }],
          systemInstruction:
            'You are RIO 9.0 ULTRA Automated Debugger. Output strictly valid JSON containing only the fixed complete files array.',
          responseMimeType: 'application/json',
          thinkingLevel: ThinkingLevel.LOW,
          signal: abortCtrl.signal,
        });

        const repaired = parseGeneratedProjectPayload(fixRes.text, savedProject.name);
        const mergedFiles = savedProject.files.map((orig: any) => {
          const replacement = repaired.files.find((rf) => rf.name === orig.name);
          return replacement || { name: orig.name, language: orig.language, content: orig.content };
        });
        for (const extra of repaired.files) {
          if (!mergedFiles.some((mf: any) => mf.name === extra.name)) {
            mergedFiles.push(extra);
          }
        }

        savedProject = await upsertProjectInWorkspaceStore(scope, {
          id: savedProject.id,
          name: savedProject.name,
          description: savedProject.description,
          kind: savedProject.kind,
          files: mergedFiles,
          buildStatus: 'Files Created',
          plannedFiles,
        });
        staticReport = verifyProjectStaticIntegrity(savedProject.files, plannedFiles, parsedProject.kind);
        execReport = validateAndExecuteProjectFiles(savedProject.files);

        const passOk = staticReport.ok && execReport.ok;
        emit({
          project: savedProject,
          terminalLine: {
            kind: passOk ? 'info' : 'error',
            text: passOk
              ? `[RIO AUTO-FIX] Repair pass ${repairPasses} resolved static & Node VM checks (${execReport.totalDurationMs}ms). Browser runtime test still pending.`
              : `[RIO AUTO-FIX] Pass ${repairPasses} still has issues:\n${[staticReport.summaryError, execReport.summaryError].filter(Boolean).join('\n')}`,
          },
        });
      }

      const verificationReport = buildServerVerificationReport({
        files: savedProject.files,
        plannedFiles,
        projectKind: parsedProject.kind,
        staticResult: staticReport,
        sandboxResult: execReport,
        repairPasses,
        stageHistory,
      });

      savedProject = await upsertProjectInWorkspaceStore(scope, {
        id: savedProject.id,
        name: savedProject.name,
        description: savedProject.description,
        kind: savedProject.kind,
        files: savedProject.files,
        buildStatus: verificationReport.status,
        plannedFiles,
        verificationReport,
      });

      const preRuntimePassed = verificationReport.status === 'Runtime Pending';
      emit({
        stage: 'preview-ready',
        projectStatus: verificationReport.status,
        project: savedProject,
        executionResult: execReport,
        verificationReport,
        agentStep: {
          agentId: 'rio-9-verifier',
          agentName: 'RIO 9.0 Verifier',
          role: 'Static Integrity & Node VM Audit',
          status: 'completed',
          output: preRuntimePassed
            ? `Static checks & Node VM sandbox checks passed (${execReport.totalDurationMs}ms). Status: Runtime Pending — browser rendering, UI interaction, and runtime tests have not run yet.`
            : `Failed static or Node VM sandbox checks:\n${[staticReport.summaryError, execReport.summaryError].filter(Boolean).join('\n')}`,
          durationMs: execReport.totalDurationMs,
        },
        terminalLine: {
          kind: preRuntimePassed ? 'info' : 'error',
          text: preRuntimePassed
            ? `[STATUS: Runtime Pending] Static & Node VM checks passed (${execReport.totalDurationMs}ms). Launch Live Preview to run & verify browser runtime.`
            : `[STATUS: Failed] Pre-runtime checks failed:\n${[staticReport.summaryError, execReport.summaryError].filter(Boolean).join('\n')}`,
        },
      });

      const summaryMarkdown = formatHonestBuildReportMarkdown({
        projectName: savedProject.name,
        projectId: savedProject.id,
        planText: planRes.text,
        files: savedProject.files,
        report: verificationReport,
        sandboxDurationMs: execReport.totalDurationMs,
      });

      emit({
        text: summaryMarkdown,
        projectStatus: verificationReport.status,
        verificationReport,
        routedModel: genRes.modelUsed,
        routedProvider: genRes.routedProvider,
        fallbackUsed: genRes.fallbackUsed,
        verifiedSummary: preRuntimePassed
          ? `Files Created · Static & Node VM checks passed · Runtime Pending`
          : `Failed static or sandbox checks`,
      });

      await recordTelemetry(scope, {
        modelUsed: genRes.modelUsed,
        latencyMs: Date.now() - start,
        estimatedChars: cleanPrompt.length + summaryMarkdown.length,
        fallbackUsed: genRes.fallbackUsed,
        kind: 'multi-agent',
      });

      res.write('data: [DONE]\n\n');
      res.end();
    } catch (err: any) {
      const classified = classifyRouterError(err);
      await recordTelemetry(scope, {
        errorMessage: classified.rawDetail,
        latencyMs: Date.now() - start,
        kind: 'multi-agent',
      });
      emit({
        projectStatus: 'Failed',
        error: classified.userMessage,
        errorCategory: classified.category,
        errorDetail: classified.rawDetail,
        statusCode: classified.statusCode,
        retryable: classified.retryable,
        terminalLine: {
          kind: 'error',
          text: `[STATUS: Failed] ${classified.userMessage}`,
        },
      });
      res.write('data: [DONE]\n\n');
      res.end();
    }
  });

  router.post('/api/rio/fix-project', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const {
        projectId = '',
        projectName = 'HUSKGENIX Project',
        projectKind = 'app',
        plannedFiles = [],
        files = [],
        errorMessage = '',
      } = req.body || {};

      if (!Array.isArray(files) || files.length === 0) {
        res.status(400).json({ error: 'Project files array is required to fix errors.' });
        return;
      }

      const normalizedKind: 'app' | 'game' | 'writing' | 'research' | 'code' =
        ['app', 'game', 'writing', 'research', 'code'].includes(projectKind) ? projectKind : 'app';
      const cleanPlanned = Array.isArray(plannedFiles)
        ? plannedFiles.filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
        : [];

      const preStatic = verifyProjectStaticIntegrity(files, cleanPlanned, normalizedKind);
      const preCheck = validateAndExecuteProjectFiles(files);
      const combinedError = [errorMessage, preStatic.summaryError, preCheck.summaryError]
        .filter((s) => typeof s === 'string' && s.trim())
        .join('\n')
        .trim();

      if (!combinedError) {
        const cleanReport = buildServerVerificationReport({
          files,
          plannedFiles: cleanPlanned,
          projectKind: normalizedKind,
          staticResult: preStatic,
          sandboxResult: preCheck,
          repairPasses: 0,
        });
        res.json({
          ok: true,
          repaired: false,
          executionResult: preCheck,
          verificationReport: cleanReport,
          files,
          message: 'Static & Node VM sandbox checks passed. Run Live Preview to verify browser runtime.',
        });
        return;
      }

      const fixPrompt = `Inspect and fix the errors in this project workspace.

REPORTED RUNTIME / STATIC / SANDBOX ERRORS:
${combinedError}

CURRENT PROJECT FILES:
${JSON.stringify(
  files.map((f: any) => ({
    name: sanitizeProjectFileName(f.name),
    language: inferProjectFileLanguage(String(f.name || ''), f.language),
    content: String(f.content || ''),
  }))
)}

Return ONLY valid JSON:
{
  "summary": "1-sentence explanation of what was fixed",
  "files": [
    { "name": "...", "language": "...", "content": "...complete fixed file content..." }
  ]
}`;

      const fixRes = await generateTextViaRouter({
        scope,
        contents: [{ role: 'user', parts: [{ text: fixPrompt }] }],
        systemInstruction:
          'You are RIO 9.0 ULTRA Project Debugger inside HUSKGENIX. Output strictly valid JSON with fixed complete files.',
        responseMimeType: 'application/json',
        thinkingLevel: ThinkingLevel.LOW,
      });

      let parsedSummary = 'Repaired reported issues; static & Node VM checks updated (Runtime Pending).';
      try {
        const cleaned = stripThinkingTags(fixRes.text)
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const obj = JSON.parse(cleaned);
        if (typeof obj?.summary === 'string' && obj.summary.trim()) {
          parsedSummary = obj.summary.trim();
        }
      } catch {
        // ignore summary extraction
      }

      const parsed = parseGeneratedProjectPayload(fixRes.text, String(projectName || 'HUSKGENIX Project'));
      const mergedFiles = files.map((orig: any) => {
        const cleanName = sanitizeProjectFileName(orig.name);
        const match = parsed.files.find((pf) => pf.name === cleanName);
        return match || {
          name: cleanName,
          language: inferProjectFileLanguage(cleanName, orig.language),
          content: String(orig.content || ''),
        };
      });
      for (const extra of parsed.files) {
        if (!mergedFiles.some((mf) => mf.name === extra.name)) {
          mergedFiles.push(extra);
        }
      }

      const postStatic = verifyProjectStaticIntegrity(mergedFiles, cleanPlanned, normalizedKind);
      const postCheck = validateAndExecuteProjectFiles(mergedFiles);
      const verificationReport = buildServerVerificationReport({
        files: mergedFiles,
        plannedFiles: cleanPlanned,
        projectKind: normalizedKind,
        staticResult: postStatic,
        sandboxResult: postCheck,
        repairPasses: 1,
      });

      let savedProject: any = null;
      if (typeof projectId === 'string' && projectId.trim()) {
        savedProject = await upsertProjectInWorkspaceStore(scope, {
          id: projectId.trim(),
          name: String(projectName || parsed.projectName),
          description: parsed.description,
          kind: parsed.kind,
          files: mergedFiles,
          buildStatus: verificationReport.status,
          plannedFiles: cleanPlanned,
          verificationReport,
        });
      }

      res.json({
        ok: true,
        repaired: true,
        summary: parsedSummary,
        project: savedProject,
        files: savedProject ? savedProject.files : mergedFiles,
        executionResult: postCheck,
        verificationReport,
      });
    } catch (err: any) {
      const classified = classifyRouterError(err);
      res.status(classified.statusCode || 500).json({ error: classified.userMessage });
    }
  });

  // ==========================================
  // Background Task Queue Engine
  // ==========================================
  async function updateTaskInStore(scope: string, taskId: string, patch: Partial<PersistedTask>) {
    const filename = `tasks_${scope}.json`;
    const tasks = await readJsonFile<PersistedTask[]>(filename, []);
    const next = tasks.map((t) => (t.id === taskId ? { ...t, ...patch, updatedAt: Date.now() } : t));
    await writeJsonFile(filename, next);
  }

  async function runBackgroundTaskAsync(
    scope: string,
    task: PersistedTask,
    knowledgeContext = '',
    extensionPermissions?: string[]
  ) {
    const controller = new AbortController();
    activeTaskControllers.set(task.id, controller);
    const start = Date.now();
    const taskSearchMode = normalizeSearchMode(
      task.webSearchMode,
      task.type === 'research' ? 'force' : 'auto'
    );

    try {
      await updateTaskInStore(scope, task.id, {
        status: 'running',
        progress: 20,
        stageLabel: 'Initializing RIO 9.0 background runner...',
      });

      if (task.type === 'multi-agent') {
        const outcome = await executeMultiAgentWorkflow(task.prompt, {
          scope,
          languagePref: task.languagePref,
          knowledgeContext,
          webSearchMode: taskSearchMode,
          projectId: task.projectId,
          extensionPermissions,
          signal: controller.signal,
          onStep: (step) => {
            const pct =
              step.agentId === 'rio-planner'
                ? 35
                : step.agentId === 'rio-9-verifier'
                ? 90
                : 65;
            updateTaskInStore(scope, task.id, {
              progress: pct,
              stageLabel: `${step.agentName}: ${step.status}`,
            }).catch(() => {});
          },
        });
        await updateTaskInStore(scope, task.id, {
          status: 'completed',
          progress: 100,
          stageLabel: 'Multi-agent collaboration complete',
          result: outcome.finalReport,
          groundingSources: outcome.groundingSources,
          searchStatus: outcome.searchStatus,
          agentSteps: outcome.steps,
          modelUsed: outcome.modelUsed,
        });
        await recordTelemetry(scope, {
          modelUsed: outcome.modelUsed,
          latencyMs: Date.now() - start,
          estimatedChars: task.prompt.length + outcome.finalReport.length,
          fallbackUsed: outcome.fallbackUsed,
          kind: 'task',
        });
      } else {
        await updateTaskInStore(scope, task.id, {
          progress: 45,
          stageLabel:
            taskSearchMode !== 'off'
              ? 'Querying HUSKGENIX Universal Web Engine...'
              : 'Executing RIO 9.0 background synthesis...',
        });

        const agentRole =
          task.type === 'code'
            ? 'rio-coder'
            : task.type === 'writing'
            ? 'rio-writer'
            : 'rio-researcher';

        const webData = await resolveUniversalSearchForPrompt({
          scope,
          query: task.prompt,
          mode: taskSearchMode,
          agentRole,
          projectId: task.projectId,
          extensionPermissions,
          signal: controller.signal,
        });

        const langDir = buildLanguageDirective(task.languagePref);
        const typeInst =
          task.type === 'code'
            ? 'You are Rio Coder inside HUSKGENIX Background Runner. Produce complete, production-ready code with zero TODOs.'
            : task.type === 'writing'
            ? 'You are Rio Writer inside HUSKGENIX Background Runner. Produce polished long-form editorial prose.'
            : 'You are RIO 9.0 Deep Researcher inside HUSKGENIX Background Runner. Produce a thorough report backed by web citations.';

        const taskRes = await generateTextViaRouter({
          scope,
          contents: [{ role: 'user', parts: [{ text: task.prompt }] }],
          systemInstruction: `${typeInst}${langDir}${knowledgeContext ? `\n${knowledgeContext}` : ''}${webData.contextAddon}`,
          tools: webData.allowNativeGoogleSearch
            ? /https?:\/\/\S+/i.test(task.prompt)
              ? [{ googleSearch: {} }, { urlContext: {} }]
              : [{ googleSearch: {} }]
            : undefined,
          thinkingLevel: ThinkingLevel.LOW,
          signal: controller.signal,
        });
        const outputText = taskRes.text;
        const sources = mergeSources(
          webData.sources,
          taskRes.groundingSources.map((s) => ({ ...s, provider: 'rio-live-grounding' }))
        );
        const modelUsed = taskRes.modelUsed;
        const fallbackUsed = taskRes.fallbackUsed;

        if (controller.signal.aborted) {
          await updateTaskInStore(scope, task.id, {
            status: 'cancelled',
            stageLabel: 'Cancelled by user',
          });
          return;
        }

        await updateTaskInStore(scope, task.id, {
          status: 'completed',
          progress: 100,
          stageLabel: 'Completed',
          result: outputText,
          groundingSources: sources,
          searchStatus: webData.status,
          modelUsed,
        });
        await recordTelemetry(scope, {
          modelUsed,
          latencyMs: Date.now() - start,
          estimatedChars: task.prompt.length + outputText.length,
          fallbackUsed,
          kind: 'task',
        });
      }
    } catch (err: any) {
      const aborted = controller.signal.aborted;
      const classified = aborted ? null : classifyRouterError(err);
      await updateTaskInStore(scope, task.id, {
        status: aborted ? 'cancelled' : 'failed',
        stageLabel: aborted ? 'Cancelled' : 'Execution failed',
        error: aborted ? undefined : classified?.userMessage || err?.message || 'Task error',
      });
      if (!aborted) {
        await recordTelemetry(scope, {
          errorMessage: classified?.rawDetail || err?.message || 'Background task error',
          latencyMs: Date.now() - start,
          kind: 'task',
        });
      }
    } finally {
      activeTaskControllers.delete(task.id);
    }
  }

  router.get('/api/tasks', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const tasks = await readJsonFile<PersistedTask[]>(`tasks_${scope}.json`, []);
      res.json({ tasks });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load background tasks' });
    }
  });

  router.post('/api/tasks', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const {
        title,
        prompt,
        type = 'research',
        languagePref = 'auto',
        knowledgeContext = '',
        webSearchMode,
        projectId = '',
        extensionPermissions,
      } = req.body || {};

      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Task prompt is required' });
        return;
      }

      const validType = ['research', 'multi-agent', 'code', 'writing'].includes(type) ? type : 'research';
      const now = Date.now();
      const newTask: PersistedTask = {
        id: `task-${now}-${crypto.randomUUID().slice(0, 6)}`,
        title:
          typeof title === 'string' && title.trim()
            ? title.trim().slice(0, 80)
            : prompt.trim().slice(0, 60),
        prompt: prompt.trim().slice(0, 8000),
        type: validType,
        languagePref: ['auto', 'en', 'hi', 'hinglish'].includes(languagePref) ? languagePref : 'auto',
        webSearchMode: normalizeSearchMode(webSearchMode, validType === 'research' ? 'force' : 'auto'),
        projectId: typeof projectId === 'string' && projectId.trim() ? projectId.trim().slice(0, 80) : undefined,
        status: 'queued',
        progress: 10,
        stageLabel: 'Queued for RIO 9.0 background runner...',
        createdAt: now,
        updatedAt: now,
      };

      const filename = `tasks_${scope}.json`;
      const existing = await readJsonFile<PersistedTask[]>(filename, []);
      const next = [newTask, ...existing].slice(0, 50);
      await writeJsonFile(filename, next);

      // Trigger async execution without blocking HTTP response
      void runBackgroundTaskAsync(
        scope,
        newTask,
        typeof knowledgeContext === 'string' ? knowledgeContext : '',
        Array.isArray(extensionPermissions) ? extensionPermissions : undefined
      );

      res.status(201).json({ task: newTask });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to queue background task' });
    }
  });

  router.post('/api/tasks/:id/cancel', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const id = req.params.id;
      const controller = activeTaskControllers.get(id);
      if (controller) {
        controller.abort();
      }
      await updateTaskInStore(scope, id, {
        status: 'cancelled',
        stageLabel: 'Cancelled by user',
      });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to cancel task' });
    }
  });

  router.delete('/api/tasks/:id', async (req: Request, res: Response) => {
    try {
      const scope = await resolveScope(req);
      const id = req.params.id;
      const controller = activeTaskControllers.get(id);
      if (controller) controller.abort();
      const filename = `tasks_${scope}.json`;
      const existing = await readJsonFile<PersistedTask[]>(filename, []);
      await writeJsonFile(
        filename,
        existing.filter((t) => t.id !== id)
      );
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to delete task' });
    }
  });

  async function streamOpenAiCompletion(opts: {
    scope: string;
    modelType: string;
    contents: Array<{ role: 'user' | 'model'; parts: any[] }>;
    systemInstruction: string;
    temperature?: number;
    maxOutputTokens?: number;
    signal?: AbortSignal;
    onEvent: (payload: Record<string, any>) => void;
    requestStart: number;
  }): Promise<{
    ok: boolean;
    usedModel?: string;
    fallbackUsed?: boolean;
    streamedCharCount: number;
    aborted?: boolean;
    error?: ClassifiedGeminiError;
  }> {
    const openAiKey = sanitizeServerApiKey(deps.openAiApiKey ?? process.env.OPENAI_API_KEY);
    const openAiModel = opts.modelType === 'openai-gpt-4o' ? 'gpt-4o' : 'gpt-4o-mini';
    const rawBaseUrl = (deps.openAiBaseUrl ?? process.env.OPENAI_BASE_URL ?? '').trim().replace(/\/+$/, '');
    const openAiBaseUrl =
      rawBaseUrl && isSafePublicHttpsUrl(rawBaseUrl) ? rawBaseUrl : 'https://api.openai.com/v1';
    const openAiEndpoint = openAiBaseUrl.endsWith('/chat/completions')
      ? openAiBaseUrl
      : `${openAiBaseUrl}/chat/completions`;

    if (!openAiKey) {
      const err: ClassifiedGeminiError = {
        category: 'auth',
        statusCode: 401,
        userMessage:
          'AI Authentication Error (RIO Extended): OPENAI_API_KEY is not configured on this server. Add a valid OPENAI_API_KEY secret for RIO 9.0 Apex / Apex Mini, or switch to RIO 9.0 Ultra / Flash.',
        rawDetail: `HTTP 401: OPENAI_API_KEY is missing or placeholder on server for model=${openAiModel}`,
        retryable: false,
      };
      console.warn(`[Auth] RIO Extended (${openAiModel}) blocked: status=401 detail=${err.rawDetail}`);
      await recordTelemetry(opts.scope, {
        modelUsed: openAiModel,
        latencyMs: Date.now() - opts.requestStart,
        errorMessage: err.rawDetail,
        kind: 'chat',
      });
      opts.onEvent({
        error: err.userMessage,
        errorCategory: err.category,
        errorDetail: err.rawDetail,
        statusCode: err.statusCode,
        retryable: false,
      });
      return { ok: false, streamedCharCount: 0, error: err };
    }

    const fetcher = deps.customFetch || fetch;
    const openAiMessages: Array<{
      role: 'system' | 'user' | 'assistant';
      content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
    }> = [
      { role: 'system', content: opts.systemInstruction },
      ...opts.contents.map((turn) => {
        const hasImages = turn.role === 'user' && turn.parts.some((p: any) => p?.inlineData?.data);
        if (!hasImages) {
          return {
            role: (turn.role === 'model' ? 'assistant' : 'user') as 'assistant' | 'user',
            content: turn.parts
              .map((p: any) => (typeof p.text === 'string' ? p.text : ''))
              .filter(Boolean)
              .join('\n'),
          };
        }
        const multiParts: Array<
          { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
        > = [];
        for (const p of turn.parts) {
          if (typeof p.text === 'string' && p.text) {
            multiParts.push({ type: 'text', text: p.text });
          } else if (p.inlineData?.data) {
            const mime = String(p.inlineData.mimeType || 'image/jpeg');
            if (mime.startsWith('image/')) {
              multiParts.push({
                type: 'image_url',
                image_url: { url: `data:${mime};base64,${p.inlineData.data}` },
              });
            } else {
              multiParts.push({ type: 'text', text: `[Attached ${mime} media]` });
            }
          }
        }
        return {
          role: 'user' as const,
          content: multiParts.length > 0 ? multiParts : ' ',
        };
      }),
    ];

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openAiKey}`,
    };
    const orgId = sanitizeServerApiKey(deps.openAiOrganization ?? process.env.OPENAI_ORGANIZATION);
    const projectIdHeader = sanitizeServerApiKey(deps.openAiProject ?? process.env.OPENAI_PROJECT);
    if (orgId) headers['OpenAI-Organization'] = orgId;
    if (projectIdHeader) headers['OpenAI-Project'] = projectIdHeader;

    try {
      const response = await fetcher(openAiEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: openAiModel,
          messages: openAiMessages,
          stream: true,
          ...(typeof opts.temperature === 'number' ? { temperature: Math.min(2, Math.max(0, opts.temperature)) } : {}),
          ...(typeof opts.maxOutputTokens === 'number' ? { max_tokens: Math.min(4096, Math.max(64, opts.maxOutputTokens)) } : {}),
        }),
        signal: opts.signal,
      });

      if (!response.ok) {
        const errTxt = await response.text().catch(() => `HTTP ${response.status}`);
        const classified = classifyOpenAiError(response.status, errTxt, openAiModel);
        console.warn(
          `[Provider] RIO Extended (${openAiModel}) failed: status=${response.status} category=${classified.category} detail=${classified.rawDetail}`
        );
        await recordTelemetry(opts.scope, {
          modelUsed: openAiModel,
          latencyMs: Date.now() - opts.requestStart,
          errorMessage: classified.rawDetail,
          kind: 'chat',
        });
        opts.onEvent({
          error: classified.userMessage,
          errorCategory: classified.category,
          errorDetail: classified.rawDetail,
          statusCode: classified.statusCode,
          retryable: classified.retryable,
        });
        return { ok: false, streamedCharCount: 0, error: classified };
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      let streamedCharCount = 0;

      if (reader) {
        let buffer = '';
        let doneStream = false;
        while (!doneStream) {
          if (opts.signal?.aborted) return { ok: false, aborted: true, streamedCharCount };
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data: ')) continue;
            const dataStr = trimmed.slice(6).trim();
            if (dataStr === '[DONE]') {
              doneStream = true;
              break;
            }
            try {
              const parsed = JSON.parse(dataStr);
              const deltaText = parsed?.choices?.[0]?.delta?.content;
              if (typeof deltaText === 'string' && deltaText.length > 0) {
                streamedCharCount += deltaText.length;
                opts.onEvent({ text: deltaText });
              }
            } catch {
              // ignore chunk parse glitch
            }
          }
        }
      }

      if (streamedCharCount === 0) {
        const err = classifyGeminiError(`RIO Extended engine (${openAiModel}) returned an empty response.`);
        opts.onEvent({
          error: err.userMessage,
          errorCategory: err.category,
          errorDetail: err.rawDetail,
          statusCode: err.statusCode,
          retryable: true,
        });
        return { ok: false, streamedCharCount: 0, error: err };
      }

      opts.onEvent({
        routedModel: openAiModel,
        fallbackUsed: false,
        verifiedSummary: `Grounded via HUSKGENIX Universal Web Engine (${openAiModel})`,
      });
      await recordTelemetry(opts.scope, {
        modelUsed: openAiModel,
        latencyMs: Date.now() - opts.requestStart,
        estimatedChars: streamedCharCount,
        kind: 'chat',
      });
      return { ok: true, usedModel: openAiModel, fallbackUsed: false, streamedCharCount };
    } catch (err: any) {
      if (opts.signal?.aborted) return { ok: false, aborted: true, streamedCharCount: 0 };
      const classified = classifyGeminiError(err);
      opts.onEvent({
        error: classified.userMessage,
        errorCategory: classified.category,
        errorDetail: classified.rawDetail,
        statusCode: classified.statusCode,
        retryable: classified.retryable,
      });
      return { ok: false, streamedCharCount: 0, error: classified };
    }
  }

  async function streamRioChatCompletion(opts: {
    scope: string;
    messages: any[];
    modelType: string;
    systemInstruction: string;
    aiStudioConfig?: any;
    extensionPermissions?: string[];
    selfCheckEnabled?: boolean;
    webSearchMode?: WebSearchMode;
    searchProviderPref?: SearchProviderPref;
    projectId?: string;
    agentRole?: string;
    signal?: AbortSignal;
    onEvent: (payload: Record<string, any>) => void;
  }): Promise<{
    ok: boolean;
    usedModel?: string;
    fallbackUsed?: boolean;
    streamedCharCount: number;
    aborted?: boolean;
    error?: ClassifiedGeminiError;
    searchStatus?: WebSearchStatusPayload;
  }> {
    const requestStart = Date.now();
    const contents = normalizeConversationContents(
      opts.messages,
      opts.aiStudioConfig?.fewShotExamples
    );

    if (contents.length === 0) {
      const err: ClassifiedGeminiError = {
        category: 'server',
        statusCode: 400,
        userMessage: 'Cannot send an empty message. Please type a prompt or attach a file.',
        rawDetail: 'No non-empty valid messages in request payload',
        retryable: false,
      };
      opts.onEvent({
        error: err.userMessage,
        errorCategory: err.category,
        errorDetail: err.rawDetail,
        statusCode: err.statusCode,
        retryable: false,
      });
      return { ok: false, streamedCharCount: 0, error: err };
    }

    const latestUserTurn = [...contents].reverse().find((t) => t.role === 'user');
    const latestUserQuery = (latestUserTurn?.parts || [])
      .map((p: any) => (typeof p.text === 'string' ? p.text : ''))
      .join(' ')
      .trim();

    const effectiveSearchMode = normalizeSearchMode(
      opts.webSearchMode,
      opts.aiStudioConfig?.enableWebSearch || opts.aiStudioConfig?.enableGoogleSearch ? 'force' : 'auto'
    );

    // Execute shared HUSKGENIX Universal Web Engine decision & retrieval BEFORE model inference
    const webData = await resolveUniversalSearchForPrompt({
      scope: opts.scope,
      query: latestUserQuery,
      mode: effectiveSearchMode,
      providerPref: normalizeProviderPref(opts.searchProviderPref, 'auto'),
      modelType: opts.modelType,
      agentRole: opts.agentRole,
      projectId: opts.projectId,
      extensionPermissions: opts.extensionPermissions,
      signal: opts.signal,
    });

    opts.onEvent({
      searchStatus: webData.status,
      ...(webData.sources.length > 0 ? { groundingSources: webData.sources } : {}),
      ...(webData.queries.length > 0 ? { searchQueries: webData.queries } : {}),
    });



    if (!ai) {
      const classified = classifyGeminiError('Server cloud AI credentials are not configured.');
      await recordTelemetry(opts.scope, {
        latencyMs: Date.now() - requestStart,
        errorMessage: classified.rawDetail,
        kind: 'chat',
      });
      opts.onEvent({
        error: classified.userMessage,
        errorCategory: classified.category,
        errorDetail: classified.rawDetail,
        statusCode: classified.statusCode,
        retryable: false,
      });
      return { ok: false, streamedCharCount: 0, error: classified, searchStatus: webData.status };
    }

    const permSet = new Set(Array.isArray(opts.extensionPermissions) ? opts.extensionPermissions : []);
    const hasExplicitUrlInPrompt = /https?:\/\/\S+/i.test(latestUserQuery);
    const tools: any[] = [];
    if (webData.allowNativeGoogleSearch) {
      // Avoid double web-search latency in 'auto' mode when Universal Web Engine already retrieved sources
      if (effectiveSearchMode === 'force' || webData.sources.length === 0) {
        tools.push({ googleSearch: {} });
      }
      if (hasExplicitUrlInPrompt && (!Array.isArray(opts.extensionPermissions) || permSet.has('url_read'))) {
        tools.push({ urlContext: {} });
      }
    }
    if (opts.aiStudioConfig?.enableCodeExecution || permSet.has('code_exec')) {
      tools.push({ codeExecution: {} });
    }

    const stopSequences =
      Array.isArray(opts.aiStudioConfig?.stopSequences) && opts.aiStudioConfig.stopSequences.length > 0
        ? opts.aiStudioConfig.stopSequences.filter((s: string) => s && s.trim())
        : undefined;

    const safetyThreshold = opts.aiStudioConfig?.safetyThreshold;
    const safetySettings =
      safetyThreshold && safetyThreshold !== 'BLOCK_NONE'
        ? [
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: safetyThreshold },
            { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: safetyThreshold },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: safetyThreshold },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: safetyThreshold },
          ]
        : undefined;

    const fullSystemInstruction = `${opts.systemInstruction}${webData.contextAddon}`;
    const jsonSystemAddon =
      opts.aiStudioConfig?.responseMimeType === 'application/json' &&
      !fullSystemInstruction.toLowerCase().includes('json')
        ? `${fullSystemInstruction}\n[MANDATORY: Output must be strictly valid JSON format.]`
        : fullSystemInstruction;

    const isRio1 = opts.modelType === 'rio-1.0';
    const isRioFlash = opts.modelType === 'rio-flash';
    const isStudioModel = opts.modelType === 'husk9-studio' || opts.modelType === 'google-ai-studio';
    const isRioUltra = opts.modelType === 'rio-ultra';
    const isThinkingModel = opts.modelType === 'rio-thinking';

    const baseCandidateModels =
      isRio1 || isRioFlash || isStudioModel
        ? [FALLBACK_INTELLIGENCE_MODEL, PRIMARY_INTELLIGENCE_MODEL, ...CLOUD_RESCUE_MODELS]
        : [PRIMARY_INTELLIGENCE_MODEL, FALLBACK_INTELLIGENCE_MODEL, ...CLOUD_RESCUE_MODELS];
    const candidateModels = orderModelsWithCooldown(baseCandidateModels);

    let didStreamChunks = false;
    let streamedCharCount = 0;
    let lastError: any = null;
    let stopAllCandidates = false;
    let accumulatedNativeSources: WebSourceResult[] = [...webData.sources];

    const getFirstChunkTimeoutMs = (modelName: string, activeTools: any[], canFallback: boolean) => {
      const hasTools = Array.isArray(activeTools) && activeTools.length > 0;
      if (!canFallback) {
        return hasTools || isThinkingModel ? 24000 : 16000;
      }
      if (modelName === PRIMARY_INTELLIGENCE_MODEL) {
        return hasTools || isThinkingModel ? 10500 : 8000;
      }
      return hasTools ? 8500 : 6500;
    };

    const raceFirstTimeout = async <T>(
      promise: Promise<T>,
      label: string,
      timeoutMs: number,
      onTimeout?: () => void
    ): Promise<T> => {
      if (timeoutMs <= 0) {
        const err: any = new Error(`Model ${label} timed out before first token`);
        err.status = 504;
        onTimeout?.();
        throw err;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          promise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              onTimeout?.();
              const err: any = new Error(`Model ${label} timed out before first token`);
              err.status = 504;
              reject(err);
            }, timeoutMs);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    for (let i = 0; i < candidateModels.length && !stopAllCandidates; i++) {
      const candidateModel = candidateModels[i];
      let candidateTools = tools;
      let strippedGroundingForQuota = false;
      const hasMoreFallbacks = i < candidateModels.length - 1;
      const maxAttempts =
        (i === 0 && (isRio1 || isRioFlash || isStudioModel)) || !hasMoreFallbacks ? 3 : 2;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (opts.signal?.aborted) {
          return { ok: false, aborted: true, streamedCharCount, searchStatus: webData.status };
        }

        const attemptStart = Date.now();
        let activeIterator: AsyncIterator<any> | null = null;
        try {
          const config = sanitizeConfigForModel(candidateModel, {
            systemInstruction: jsonSystemAddon,
            tools: candidateTools,
            responseMimeType: opts.aiStudioConfig?.responseMimeType,
            stopSequences,
            safetySettings,
            thinkingLevel: isThinkingModel
              ? ThinkingLevel.MEDIUM
              : isRioUltra
              ? ThinkingLevel.LOW
              : ThinkingLevel.LOW,
            temperature:
              typeof opts.aiStudioConfig?.temperature === 'number'
                ? opts.aiStudioConfig.temperature
                : undefined,
            topP:
              typeof opts.aiStudioConfig?.topP === 'number'
                ? opts.aiStudioConfig.topP
                : undefined,
            maxOutputTokens:
              typeof opts.aiStudioConfig?.maxOutputTokens === 'number'
                ? opts.aiStudioConfig.maxOutputTokens
                : undefined,
          });

          const firstTokenDeadline =
            Date.now() + getFirstChunkTimeoutMs(candidateModel, candidateTools, hasMoreFallbacks);

          const streamPromise = ai.models.generateContentStream({
            model: candidateModel,
            contents,
            config,
          });
          const responseStream = hasMoreFallbacks
            ? await raceFirstTimeout(
                streamPromise,
                candidateModel,
                firstTokenDeadline - Date.now()
              )
            : await streamPromise;

          const iterator = responseStream[Symbol.asyncIterator]();
          activeIterator = iterator;
          while (true) {
            const nextStep =
              !didStreamChunks && hasMoreFallbacks
                ? await raceFirstTimeout(
                    iterator.next(),
                    candidateModel,
                    firstTokenDeadline - Date.now(),
                    () => {
                      iterator.return?.(undefined).catch(() => {});
                    }
                  )
                : await iterator.next();
            if (nextStep.done) break;
            const chunk = nextStep.value;

            if (opts.signal?.aborted) {
              iterator.return?.(undefined).catch(() => {});
              return { ok: false, aborted: true, streamedCharCount, searchStatus: webData.status };
            }

            const text = chunk?.text;
            if (text) {
              didStreamChunks = true;
              streamedCharCount += text.length;
              opts.onEvent({ text });
            }

            const groundingChunks = (chunk as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks;
            const searchQueries = (chunk as any)?.candidates?.[0]?.groundingMetadata?.webSearchQueries;
            if (groundingChunks || searchQueries) {
              const nativeSources: WebSourceResult[] = (groundingChunks || [])
                .map((c: any) => ({
                  title: c.web?.title || 'Web Source',
                  uri: c.web?.uri || '',
                  siteName: c.web?.uri ? extractSiteName(c.web.uri) : undefined,
                  provider: 'rio-live-grounding',
                }))
                .filter((s: WebSourceResult) => Boolean(s.uri));

              accumulatedNativeSources = mergeSources(accumulatedNativeSources, nativeSources);
              opts.onEvent({
                groundingSources: accumulatedNativeSources,
                searchQueries: searchQueries || [],
              });
            }
          }

          if (didStreamChunks) {
            clearModelFailureStreak(candidateModel);
            const fallbackUsed = i > 0;
            opts.onEvent({
              routedModel: candidateModel,
              fallbackUsed,
              verifiedSummary: opts.selfCheckEnabled
                ? 'Verified by RIO 9.0'
                : undefined,
            });
            void recordTelemetry(opts.scope, {
              modelUsed: candidateModel,
              latencyMs: Date.now() - requestStart,
              estimatedChars: streamedCharCount,
              fallbackUsed,
              kind: 'chat',
            });
            return {
              ok: true,
              usedModel: candidateModel,
              fallbackUsed,
              streamedCharCount,
              searchStatus: webData.status,
            };
          }

          // Stream ended cleanly with zero text chunks
          lastError = new Error(`Model ${candidateModel} returned an empty response stream.`);
          if (hasMoreFallbacks) {
            markModelFailureCooldown(candidateModel, 'availability');
          }
          break;
        } catch (modelErr: any) {
          if (opts.signal?.aborted || modelErr?.message === 'Task aborted') {
            return { ok: false, aborted: true, streamedCharCount, searchStatus: webData.status };
          }

          if (activeIterator && Number(modelErr?.status) === 504) {
            activeIterator.return?.(undefined).catch(() => {});
          }
          lastError = modelErr;
          const classified = classifyGeminiError(modelErr);
          const isFinalFailure = !hasMoreFallbacks && attempt === maxAttempts - 1;
          if (isFinalFailure || classified.category === 'auth') {
            console.warn(
              `[Provider] Gemini model=${candidateModel} (requested=${opts.modelType}) attempt ${attempt + 1}/${maxAttempts} failed: category=${classified.category} status=${classified.statusCode} detail=${classified.rawDetail}`
            );
          } else {
            console.info(
              `[Provider] Gemini model=${candidateModel} (requested=${opts.modelType}) attempt ${attempt + 1}/${maxAttempts} cascading: category=${classified.category} status=${classified.statusCode}`
            );
          }

          if (didStreamChunks) {
            await recordTelemetry(opts.scope, {
              modelUsed: candidateModel,
              latencyMs: Date.now() - requestStart,
              estimatedChars: streamedCharCount,
              errorMessage: classified.rawDetail,
              kind: 'chat',
            });
            opts.onEvent({
              error: classified.userMessage,
              errorCategory: classified.category,
              errorDetail: classified.rawDetail,
              statusCode: classified.statusCode,
              retryable: classified.retryable,
            });
            return { ok: false, streamedCharCount, error: classified, searchStatus: webData.status };
          }

          if (classified.category === 'auth') {
            stopAllCandidates = true;
            break;
          }

          // First-token timeout (504) cascades straight to the next fast model instead of retrying the stalled endpoint
          if (Number(modelErr?.status) === 504) {
            if (hasMoreFallbacks) {
              markModelFailureCooldown(candidateModel, 'availability', modelErr);
            }
            break;
          }

          if (classified.category === 'quota') {
            const cooldownMs = markModelCooldown(candidateModel, modelErr);
            const hasSearchTools = candidateTools.some((t) => t?.googleSearch || t?.urlContext);
            if (cooldownMs < 10 * 60 * 1000 && !strippedGroundingForQuota && hasSearchTools && attempt < maxAttempts - 1) {
              strippedGroundingForQuota = true;
              candidateTools = candidateTools.filter((t) => !t?.googleSearch && !t?.urlContext);
              await sleepWithAbort(150, opts.signal);
              continue;
            }
            break;
          }

          if (
            (classified.category === 'availability' || classified.category === 'network') &&
            attempt < maxAttempts - 1 &&
            !(hasMoreFallbacks && Date.now() - attemptStart > 1200)
          ) {
            await sleepWithAbort(150 * (attempt + 1), opts.signal);
            continue;
          }

          // For model (404), slow/exhausted retries on 503/network, cool down unhealthy candidate and cascade quickly
          if (
            hasMoreFallbacks &&
            (classified.category === 'availability' ||
              classified.category === 'network' ||
              classified.category === 'model')
          ) {
            markModelFailureCooldown(candidateModel, classified.category, modelErr);
          }
          break;
        }
      }
    }

    const classified = classifyGeminiError(
      lastError || 'No response chunks were returned by the AI model.'
    );

    await recordTelemetry(opts.scope, {
      modelUsed: candidateModels[candidateModels.length - 1],
      latencyMs: Date.now() - requestStart,
      errorMessage: classified.rawDetail,
      kind: 'chat',
    });
    opts.onEvent({
      error: classified.userMessage,
      errorCategory: classified.category,
      errorDetail: classified.rawDetail,
      statusCode: classified.statusCode,
      retryable: classified.retryable,
    });
    return { ok: false, streamedCharCount: 0, error: classified, searchStatus: webData.status };
  }

  return {
    router,
    webEngine,
    autonomousEngine,
    resolveScope,
    resolveUniversalSearchForPrompt,
    recordTelemetry,
    sanitizeConfigForModel,
    classifyGeminiError,
    classifyOpenAiError,
    classifyRouterError,
    stripThinkingTags,
    sleepWithAbort,
    isModelCooledDown,
    markModelCooldown,
    markModelFailureCooldown,
    orderModelsWithCooldown,
    generateTextViaRouter,
    streamRioChatCompletion,
    executeMultiAgentWorkflow,
    PRIMARY_INTELLIGENCE_MODEL,
    FALLBACK_INTELLIGENCE_MODEL,
    CLOUD_RESCUE_MODELS,
  };
}
