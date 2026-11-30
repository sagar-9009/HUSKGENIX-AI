import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';

import {
  buildLanguageDirective,
  sanitizeScopeId,
  isSafePublicHttpsUrl,
  classifyGeminiError,
  classifyOpenAiError,
  classifyRouterError,
  sanitizeServerApiKey,
  redactSensitiveTokens,
  normalizeConversationContents,
  createEcosystemSystem,
  stripThinkingTags,
  PRIMARY_INTELLIGENCE_MODEL,
  FALLBACK_INTELLIGENCE_MODEL,
} from '../server/ecosystem';
import {
  createUniversalWebEngine,
  decideWebSearch,
  isPermittedPublicWebUrl,
  stripHtmlToText,
} from '../server/webEngine';
import { formatMemoriesForPrompt, DEFAULT_MEMORIES } from '../src/utils/memoryStorage';
import {
  DEFAULT_EXTENSIONS,
  DEFAULT_KNOWLEDGE_ITEMS,
  collectAllowedExtensionTools,
  formatKnowledgeForPrompt,
} from '../src/utils/workspaceStorage';
import {
  createIndependentToolsRouter,
  validateAndExecuteProjectFiles,
} from '../server/independentTools';
import {
  extractCodeSnippetsFromMarkdown,
  bundleProjectToHtml,
} from '../src/utils/projectBundler';
import {
  extractPlannedFilesFromPlan,
  auditPlanVsWorkspaceFiles,
  verifyProjectStaticIntegrity,
  buildServerVerificationReport,
  applyRuntimeTelemetryToReport,
} from '../src/utils/projectVerification';
import type { WorkspaceExtension } from '../src/types';

describe('RIO 9.0 Multilingual & Security Utilities', () => {
  it('generates targeted language directives for hi, hinglish, en, and auto', () => {
    assert.match(buildLanguageDirective('hi'), /Devanagari/i);
    assert.match(buildLanguageDirective('hinglish'), /Hinglish/i);
    assert.match(buildLanguageDirective('en'), /English/i);
    assert.match(buildLanguageDirective('auto'), /MULTILINGUAL/i);
  });

  it('sanitizes workspace scope IDs to safe filesystem identifiers', () => {
    assert.equal(sanitizeScopeId('user_abc-123'), 'user_abc-123');
    assert.equal(sanitizeScopeId('../../etc/passwd'), 'etcpasswd');
    assert.equal(sanitizeScopeId(''), 'guest_default');
    assert.equal(sanitizeScopeId(null), 'guest_default');
  });

  it('blocks insecure protocols and private/metadata hosts in SSRF guard', () => {
    assert.equal(isSafePublicHttpsUrl('https://api.example.com/v1/webhook'), true);
    assert.equal(isSafePublicHttpsUrl('http://api.example.com/v1'), false);
    assert.equal(isSafePublicHttpsUrl('https://localhost:3000/hook'), false);
    assert.equal(isSafePublicHttpsUrl('https://127.0.0.1/admin'), false);
    assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data'), false);
    assert.equal(isSafePublicHttpsUrl('https://10.0.0.5/internal'), false);
    assert.equal(isSafePublicHttpsUrl('https://192.168.1.10/router'), false);
    assert.equal(isSafePublicHttpsUrl('not-a-url'), false);
  });
});

describe('Memory Privacy, Knowledge Vault RAG & Extension Permissions', () => {
  it('suppresses long-term memory injection when user pauses memory', () => {
    const enabledPrompt = formatMemoriesForPrompt(DEFAULT_MEMORIES, true);
    const pausedPrompt = formatMemoriesForPrompt(DEFAULT_MEMORIES, false);
    assert.match(enabledPrompt, /USER LONG-TERM MEMORY/);
    assert.equal(pausedPrompt, '');
  });

  it('retrieves Knowledge Vault notes only when knowledge_read extension permission is active', () => {
    const vaultBlock = formatKnowledgeForPrompt(
      DEFAULT_KNOWLEDGE_ITEMS,
      'ecosystem vision rio 9.0',
      DEFAULT_EXTENSIONS
    );
    assert.match(vaultBlock, /HUSKGENIX & RIO 9\.0 Ecosystem Vision/);

    const disabledExt: WorkspaceExtension[] = DEFAULT_EXTENSIONS.map((e) =>
      e.id === 'ext-vault-rag' ? { ...e, enabled: false } : e
    );
    const gatedBlock = formatKnowledgeForPrompt(
      DEFAULT_KNOWLEDGE_ITEMS,
      'ecosystem vision',
      disabledExt
    );
    assert.equal(gatedBlock, '');
  });

  it('collects only installed and enabled extension permissions & prompt addons', () => {
    const collected = collectAllowedExtensionTools(DEFAULT_EXTENSIONS);
    assert.ok(collected.permissions.includes('web_search'));
    assert.ok(collected.permissions.includes('knowledge_read'));
    assert.equal(collected.permissions.includes('code_exec'), false);
    assert.equal(collected.permissions.includes('project_write'), false);
    assert.ok(collected.systemAddons.some((a) => a.includes('Devanagari')));
  });
});

describe('Ecosystem Express Router & Persistent Background Runner', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-eco-test-'));
  let queue: Promise<void> = Promise.resolve();

  const ecosystem = createEcosystemSystem({
    ai: null,
    hasApiKey: false,
    ensureDataDir: () => {
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    },
    getSafeDataPath: (filename: string) => {
      assert.match(filename, /^[a-zA-Z0-9._-]+$/);
      return path.join(tmpDir, filename);
    },
    runSerializedWrite: (task) => {
      const next = queue.then(task, task);
      queue = next.catch(() => {});
      return next;
    },
    resolveUserIdFromReq: async () => null,
  });

  const app = express();
  app.use(express.json());
  app.use(ecosystem.router);

  const server = http.createServer(app);
  let baseUrl = '';

  const startServer = new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('exposes valid model sanitization for primary & fallback intelligence models', () => {
    const primaryCfg = ecosystem.sanitizeConfigForModel(PRIMARY_INTELLIGENCE_MODEL, {
      systemInstruction: 'Test',
      temperature: 0.7,
      topP: 0.9,
      maxOutputTokens: 2048,
    });
    assert.equal(primaryCfg.temperature, undefined);
    assert.equal(primaryCfg.topP, undefined);
    assert.equal(primaryCfg.maxOutputTokens, undefined);

    const fallbackCfg = ecosystem.sanitizeConfigForModel(FALLBACK_INTELLIGENCE_MODEL, {
      systemInstruction: 'Test',
      temperature: 0.7,
      topP: 0.9,
      maxOutputTokens: 2048,
    });
    assert.equal(fallbackCfg.temperature, 0.7);
    assert.equal(fallbackCfg.topP, 0.9);
    assert.equal(fallbackCfg.maxOutputTokens, 2048);
  });

  it('persists workspace state and strips unsafe extension endpoint URLs', async () => {
    await startServer;
    const putRes = await fetch(`${baseUrl}/api/workspace/state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Husk9-Workspace-Id': 'test_scope_alpha',
      },
      body: JSON.stringify({
        state: {
          knowledgeVault: DEFAULT_KNOWLEDGE_ITEMS,
          projects: [],
          extensions: [
            {
              id: 'ext-custom-1',
              name: 'Webhook Tool',
              description: 'Test SSRF guard',
              category: 'custom',
              version: '1.0.0',
              author: 'Tester',
              installed: true,
              enabled: true,
              permissions: ['web_search'],
              endpointUrl: 'http://127.0.0.1:8080/secret',
            },
            {
              id: 'ext-custom-2',
              name: 'Safe Webhook',
              description: 'Public HTTPS',
              category: 'custom',
              version: '1.0.0',
              author: 'Tester',
              installed: true,
              enabled: true,
              permissions: ['knowledge_read'],
              endpointUrl: 'https://api.example.com/tools',
            },
          ],
          memoryEnabled: false,
          selfCheckEnabled: true,
          languagePref: 'hi',
        },
      }),
    });
    assert.equal(putRes.status, 200);
    const putJson: any = await putRes.json();
    assert.equal(putJson.state.extensions[0].endpointUrl, undefined);
    assert.equal(putJson.state.extensions[1].endpointUrl, 'https://api.example.com/tools');
    assert.equal(putJson.state.memoryEnabled, false);
    assert.equal(putJson.state.languagePref, 'hi');

    const getRes = await fetch(`${baseUrl}/api/workspace/state`, {
      headers: { 'X-Husk9-Workspace-Id': 'test_scope_alpha' },
    });
    assert.equal(getRes.status, 200);
    const getJson: any = await getRes.json();
    assert.equal(getJson.state.languagePref, 'hi');
  });

  it('validates and roundtrips workspace backup and restore archives', async () => {
    await startServer;
    const badRestore = await fetch(`${baseUrl}/api/workspace/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Husk9-Workspace-Id': 'test_scope_alpha',
      },
      body: JSON.stringify({ invalid: true }),
    });
    assert.equal(badRestore.status, 400);

    const backupRes = await fetch(`${baseUrl}/api/workspace/backup`, {
      headers: { 'X-Husk9-Workspace-Id': 'test_scope_alpha' },
    });
    assert.equal(backupRes.status, 200);
    const archive: any = await backupRes.json();
    assert.equal(archive.backupVersion, 'husk9-rio-9.0-v1');

    const restoreRes = await fetch(`${baseUrl}/api/workspace/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Husk9-Workspace-Id': 'test_scope_beta',
      },
      body: JSON.stringify(archive),
    });
    assert.equal(restoreRes.status, 200);
  });

  it('fails background tasks honestly without fake text when GEMINI_API_KEY is missing', async () => {
    await startServer;
    const createRes = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Husk9-Workspace-Id': 'test_scope_tasks',
      },
      body: JSON.stringify({
        title: 'Keyless Task Check',
        prompt: 'Analyze modular architecture best practices',
        type: 'code',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdJson: any = await createRes.json();
    const taskId = createdJson.task.id;
    assert.ok(taskId);

    await new Promise((r) => setTimeout(r, 80));

    const listRes = await fetch(`${baseUrl}/api/tasks`, {
      headers: { 'X-Husk9-Workspace-Id': 'test_scope_tasks' },
    });
    assert.equal(listRes.status, 200);
    const listJson: any = await listRes.json();
    const found = listJson.tasks.find((t: any) => t.id === taskId);
    assert.ok(found);
    assert.equal(found.status, 'failed');
    assert.match(found.error || '', /GEMINI_API_KEY|Authentication/i);

    const delRes = await fetch(`${baseUrl}/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
      headers: { 'X-Husk9-Workspace-Id': 'test_scope_tasks' },
    });
    assert.equal(delRes.status, 200);
  });

  it('emits structured SSE auth errors instead of static fallbacks when ai is null', async () => {
    await startServer;
    const researchRes = await fetch(`${baseUrl}/api/rio/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Husk9-Workspace-Id': 'test_scope_sse',
      },
      body: JSON.stringify({ query: 'HUSKGENIX modular AI architecture' }),
    });
    assert.equal(researchRes.status, 200);
    const researchBody = await researchRes.text();
    assert.match(researchBody, /"errorCategory":"auth"/);
    assert.match(researchBody, /\[DONE\]/);

    const multiRes = await fetch(`${baseUrl}/api/rio/multi-agent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Husk9-Workspace-Id': 'test_scope_sse',
      },
      body: JSON.stringify({ prompt: 'Design and build a TypeScript API service' }),
    });
    assert.equal(multiRes.status, 200);
    const multiBody = await multiRes.text();
    assert.match(multiBody, /"errorCategory":"auth"/);
    assert.match(multiBody, /\[DONE\]/);

    const keylessChatEvents: any[] = [];
    const keylessResult = await ecosystem.streamRioChatCompletion({
      scope: 'test_scope_sse',
      messages: [{ role: 'user', text: 'What is artificial intelligence?' }],
      modelType: 'rio-flash',
      systemInstruction: 'Be helpful.',
      onEvent: (ev) => keylessChatEvents.push(ev),
    });
    assert.equal(keylessResult.ok, false);
    const errEvent = keylessChatEvents.find((e) => Boolean(e.error));
    assert.ok(errEvent);
    assert.equal(errEvent.errorCategory, 'auth');
    assert.equal(errEvent.retryable, false);
    assert.doesNotMatch(errEvent.error, /I received your message/i);
  });
});

describe('Error Classification, History Hygiene, Retries & Dynamic Chat Pipeline (TEST 1–7)', () => {
  it('classifies auth, quota, model, availability, network, and server errors accurately', () => {
    assert.equal(classifyGeminiError({ status: 401, message: 'API_KEY_INVALID' }).category, 'auth');
    assert.equal(classifyGeminiError({ status: 403, message: 'PERMISSION_DENIED' }).retryable, false);
    assert.equal(classifyGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED: quota' }).category, 'quota');
    assert.equal(classifyGeminiError({ status: 404, message: 'model not found' }).category, 'model');
    assert.equal(classifyGeminiError({ status: 503, message: 'UNAVAILABLE high demand' }).category, 'availability');
    assert.equal(classifyGeminiError({ message: 'fetch failed ECONNRESET' }).category, 'network');
    assert.equal(classifyGeminiError({ status: 500, message: 'Internal failure' }).category, 'server');
  });

  it('excludes failed error turns and normalizes alternating user/model conversation history', () => {
    const normalized = normalizeConversationContents([
      { role: 'model', text: 'Stale orphan greeting' },
      { role: 'user', text: 'First question' },
      { role: 'model', text: 'Temporary High Demand (503)', isError: true },
      { role: 'user', text: 'Retried question' },
      { role: 'model', text: 'Valid answer' },
      { role: 'user', text: 'Follow up' },
    ]);
    assert.equal(normalized.length, 3);
    assert.equal(normalized[0].role, 'user');
    assert.equal(normalized[0].parts.length, 2);
    assert.equal(normalized[1].role, 'model');
    assert.equal(normalized[1].parts[0].text, 'Valid answer');
    assert.equal(normalized[2].role, 'user');
    assert.equal(normalized[2].parts[0].text, 'Follow up');
  });

  it('retries transient 503 high-demand errors and short-circuits auth errors without fake greetings', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-retry-test-'));
    let calls = 0;

    const flakyAi: any = {
      models: {
        generateContentStream: async ({ model }: any) => {
          calls += 1;
          if (calls < 3) {
            const err: any = new Error('This model is currently experiencing high demand.');
            err.status = 503;
            throw err;
          }
          async function* streamChunks() {
            yield { text: `Recovered reply from ${model} on attempt ${calls}` };
          }
          return streamChunks();
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: flakyAi,
      hasApiKey: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    const events: any[] = [];
    const result = await eco.streamRioChatCompletion({
      scope: 'retry_scope',
      messages: [{ role: 'user', text: 'Hello after overload' }],
      modelType: 'rio-flash',
      systemInstruction: 'Respond concisely.',
      onEvent: (ev) => events.push(ev),
    });

    assert.equal(result.ok, true);
    assert.equal(calls, 3);
    assert.equal(result.usedModel, FALLBACK_INTELLIGENCE_MODEL);
    assert.match(events.map((e) => e.text || '').join(''), /Recovered reply/);

    // Now verify 401 auth errors short-circuit immediately on attempt 1 without fallback calls
    let authCalls = 0;
    const authFailAi: any = {
      models: {
        generateContentStream: async () => {
          authCalls += 1;
          const err: any = new Error('API_KEY_INVALID');
          err.status = 401;
          throw err;
        },
      },
    };
    const authEco = createEcosystemSystem({
      ai: authFailAi,
      hasApiKey: true,
      ensureDataDir: () => {},
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });
    const authEvents: any[] = [];
    const authResult = await authEco.streamRioChatCompletion({
      scope: 'auth_scope',
      messages: [{ role: 'user', text: 'Test invalid key' }],
      modelType: 'rio-ultra',
      systemInstruction: 'Respond concisely.',
      onEvent: (ev) => authEvents.push(ev),
    });
    assert.equal(authResult.ok, false);
    assert.equal(authCalls, 1);
    const authErrEv = authEvents.find((e) => Boolean(e.error));
    assert.ok(authErrEv);
    assert.equal(authErrEv.errorCategory, 'auth');
    assert.doesNotMatch(authErrEv.error, /ready to build and answer anything/i);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('processes TEST 1–7 dynamically with model switching and multi-turn context retention', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-chat-e2e-'));
    const recordedCalls: Array<{ model: string; contents: any[] }> = [];

    const dynamicMockAi: any = {
      models: {
        generateContentStream: async ({ model, contents }: any) => {
          recordedCalls.push({ model, contents });
          const lastUserTurn = [...contents].reverse().find((c: any) => c.role === 'user');
          const prompt = (lastUserTurn?.parts?.map((p: any) => p.text || '').join(' ') || '').trim();
          const hasPriorAiContext = contents.some(
            (c: any) =>
              c.role === 'model' &&
              (c.parts || []).some((p: any) => (p.text || '').includes('machine learning'))
          );

          let reply = '';
          if (/what is artificial intelligence/i.test(prompt)) {
            reply = 'Artificial intelligence is the simulation of human reasoning via machine learning systems.';
          } else if (/photosynthesis/i.test(prompt)) {
            reply = 'Photosynthesis is how plants convert sunlight, water, and CO2 into glucose and oxygen.';
          } else if (/reverse a string/i.test(prompt)) {
            reply = '```js\nconst reverseString = (s) => [...s].reverse().join("");\n```';
          } else if (/25 multiplied by 16/i.test(prompt)) {
            reply = '25 multiplied by 16 equals 400.';
          } else if (/html landing page/i.test(prompt)) {
            reply = '```html\n<!doctype html><html><body><h1>Welcome</h1></body></html>\n```';
          } else if (/short funny story/i.test(prompt)) {
            reply = 'A SQL query walks into two tables and asks: Mind if I join you?';
          } else if (/real-world examples/i.test(prompt) && hasPriorAiContext) {
            reply = 'Two real-world AI examples from our discussion: medical imaging diagnostics and voice assistants.';
          } else {
            reply = `Dynamic answer for: ${prompt}`;
          }

          async function* streamChunks() {
            yield { text: reply };
          }
          return streamChunks();
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: dynamicMockAi,
      hasApiKey: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    const runPrompt = async (messages: any[], modelType = 'rio-flash') => {
      let text = '';
      let routedModel = '';
      const res = await eco.streamRioChatCompletion({
        scope: 'e2e_scope',
        messages,
        modelType,
        systemInstruction: 'You are RIO.',
        onEvent: (ev) => {
          if (ev.text) text += ev.text;
          if (ev.routedModel) routedModel = ev.routedModel;
        },
      });
      return { res, text, routedModel };
    };

    const t1 = await runPrompt([{ role: 'user', text: 'What is artificial intelligence?' }], 'rio-flash');
    assert.equal(t1.res.ok, true);
    assert.equal(t1.routedModel, FALLBACK_INTELLIGENCE_MODEL);
    assert.match(t1.text, /machine learning/i);

    const t2 = await runPrompt([{ role: 'user', text: 'Explain photosynthesis in simple words.' }], 'rio-flash');
    assert.match(t2.text, /sunlight/i);

    const t3 = await runPrompt([{ role: 'user', text: 'Write a JavaScript function to reverse a string.' }], 'rio-flash');
    assert.match(t3.text, /reverseString/);

    const t4 = await runPrompt([{ role: 'user', text: 'What is 25 multiplied by 16?' }], 'rio-flash');
    assert.match(t4.text, /400/);

    const t5 = await runPrompt([{ role: 'user', text: 'Create a simple HTML landing page.' }], 'rio-ultra');
    assert.equal(t5.routedModel, PRIMARY_INTELLIGENCE_MODEL);
    assert.match(t5.text, /<!doctype html>/i);

    const t6 = await runPrompt([{ role: 'user', text: 'Tell me a short funny story.' }], 'rio-flash');
    assert.match(t6.text, /SQL query/i);

    // Distinct outputs across all 6 isolated prompts
    const uniqueAnswers = new Set([t1.text, t2.text, t3.text, t4.text, t5.text, t6.text]);
    assert.equal(uniqueAnswers.size, 6);

    // TEST 7: Follow-up related to TEST 1 with clean history preserved
    const t7 = await runPrompt(
      [
        { role: 'user', text: 'What is artificial intelligence?' },
        { role: 'model', text: t1.text },
        { role: 'user', text: 'Give two real-world examples of what I just asked about.' },
      ],
      'rio-flash'
    );
    assert.equal(t7.res.ok, true);
    assert.match(t7.text, /real-world AI examples/i);
    assert.equal(recordedCalls[6].contents.length, 3);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});

describe('HUSKGENIX Universal Web Intelligence 2.0', () => {
  it('routes decideWebSearch across auto, force, off, URL extraction, and extension permissions', () => {
    const timeless = decideWebSearch({ query: 'What is 25 + 17?', mode: 'auto' });
    assert.equal(timeless.executeSearch, false);

    const temporal = decideWebSearch({
      query: 'What are the latest TypeScript 5.8 release features in 2026?',
      mode: 'auto',
    });
    assert.equal(temporal.executeSearch, true);

    const withUrl = decideWebSearch({
      query: 'Summarize https://example.com/docs/getting-started',
      mode: 'auto',
    });
    assert.equal(withUrl.executeSearch, true);
    assert.deepEqual(withUrl.targetUrls, ['https://example.com/docs/getting-started']);

    const forced = decideWebSearch({ query: 'What is 25 + 17?', mode: 'force' });
    assert.equal(forced.executeSearch, true);

    const turnedOff = decideWebSearch({
      query: 'Latest breaking tech headlines today',
      mode: 'off',
    });
    assert.equal(turnedOff.executeSearch, false);
    assert.equal(turnedOff.mode, 'off');

    const blocked = decideWebSearch({
      query: 'Latest AI news today',
      mode: 'force',
      extensionPermissions: ['knowledge_read'],
      enforcePermissions: true,
    });
    assert.equal(blocked.executeSearch, false);
    assert.equal(blocked.permissionBlocked, true);
  });

  it('enforces public URL SSRF boundaries and safely extracts HTML content', async () => {
    assert.equal(isPermittedPublicWebUrl('https://developer.mozilla.org/en-US/'), true);
    assert.equal(isPermittedPublicWebUrl('http://localhost:3000/api'), false);
    assert.equal(isPermittedPublicWebUrl('http://127.0.0.1:8080/secret'), false);
    assert.equal(isPermittedPublicWebUrl('http://169.254.169.254/latest/meta-data'), false);
    assert.equal(isPermittedPublicWebUrl('http://10.0.0.1/admin'), false);
    assert.equal(isPermittedPublicWebUrl('https://192.168.1.50/panel'), false);
    assert.equal(isPermittedPublicWebUrl('https://intranet.local/docs'), false);

    assert.equal(
      stripHtmlToText('<script>alert(1)</script><style>body{}</style><p>Hello &amp; Welcome</p>'),
      'Hello & Welcome'
    );

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-web-extract-'));
    const engine = createUniversalWebEngine({
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      hasGeminiKey: true,
      skipDnsLookupForTest: true,
      customFetch: async (url: any) => {
        const u = String(url);
        if (u === 'https://docs.example.org/release') {
          return new Response(
            `<!doctype html><html><head><title>Example Release 2026</title><meta property="article:published_time" content="2026-04-10T12:00:00Z"/></head><body><script>window.hack=1;</script><main><h1>Release Notes</h1><p>Fast edge caching is now stable.</p></main></body></html>`,
            { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }
          );
        }
        return new Response('Not Found', { status: 404 });
      },
    });

    const blockedPage = await engine.extractWebPageContent('http://127.0.0.1/internal');
    assert.equal(blockedPage, null);

    const extracted = await engine.extractWebPageContent('https://docs.example.org/release');
    assert.ok(extracted);
    assert.equal(extracted.title, 'Example Release 2026');
    assert.equal(extracted.publishedDate, '2026-04-10T12:00:00Z');
    assert.match(extracted.text, /Fast edge caching is now stable/);
    assert.doesNotMatch(extracted.text, /window\.hack/);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('cascades providers cleanly, caches repeat queries, and enforces search rate limits', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-web-cascade-'));
    let providerCalls = 0;

    const engine = createUniversalWebEngine({
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      hasGeminiKey: true,
      tavilyApiKey: 'test-tavily-key',
      serperApiKey: 'test-serper-key',
      skipDnsLookupForTest: true,
      cacheTtlMs: 600_000,
      rateLimitMaxPerMinute: 2,
      customFetch: async (url: any) => {
        providerCalls += 1;
        const u = String(url);
        if (u.includes('api.tavily.com')) {
          return new Response('Tavily upstream 503', { status: 503 });
        }
        if (u.includes('google.serper.dev')) {
          return new Response(
            JSON.stringify({
              organic: [
                {
                  title: 'Node.js Release Schedule',
                  link: 'https://nodejs.org/en/about/previous-releases',
                  snippet: 'Official Node.js LTS and current release schedule.',
                  date: '2026-03-01',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response('', { status: 404 });
      },
    });

    const first = await engine.executeSearch({
      scope: 'cascade_scope',
      query: 'Node.js latest LTS release',
      mode: 'force',
      extractTopPages: false,
    });
    assert.equal(first.ok, true);
    assert.equal(first.providerUsed, 'serper');
    assert.equal(first.cacheHit, false);
    assert.equal(first.results.length, 1);
    assert.equal(first.results[0].publishedDate, '2026-03-01');
    const callsAfterFirst = providerCalls;
    assert.equal(callsAfterFirst, 2); // Tavily failed + Serper succeeded

    // Repeat identical query -> hits in-memory cache without external calls
    const second = await engine.executeSearch({
      scope: 'cascade_scope',
      query: 'Node.js latest LTS release',
      mode: 'force',
      extractTopPages: false,
    });
    assert.equal(second.ok, true);
    assert.equal(second.cacheHit, true);
    assert.equal(providerCalls, callsAfterFirst);

    // Trigger rate limiter with distinct non-cached queries beyond max 2/min
    const third = await engine.executeSearch({
      scope: 'cascade_scope',
      query: 'Unique search query two',
      mode: 'force',
      extractTopPages: false,
    });
    assert.equal(third.ok, true);

    const fourthRateLimited = await engine.executeSearch({
      scope: 'cascade_scope',
      query: 'Unique search query three exceeding limit',
      mode: 'force',
      extractTopPages: false,
    });
    assert.equal(fourthRateLimited.ok, false);
    assert.match(fourthRateLimited.error || '', /rate limit/i);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('connects Gemini, OpenAI models, and all 7 specialist agents to the shared Universal Web Engine', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-web-models-'));
    const geminiCalls: Array<{ model: string; tools: any[] }> = [];
    const openAiSystemPrompts: string[] = [];

    const mockAi: any = {
      models: {
        generateContentStream: async ({ model, config }: any) => {
          geminiCalls.push({ model, tools: config?.tools || [] });
          async function* gen() {
            yield { text: `Gemini grounded response via ${model}` };
          }
          return gen();
        },
        generateContent: async ({ model }: any) => ({
          text: `Specialist output from ${model}`,
          candidates: [
            {
              groundingMetadata: {
                groundingChunks: [{ web: { title: 'Gemini Grounding Doc', uri: 'https://ai.google.dev/docs' } }],
                webSearchQueries: ['typescript 2026 release'],
              },
            },
          ],
        }),
      },
    };

    let writeQueue = Promise.resolve();
    const eco = createEcosystemSystem({
      ai: mockAi,
      hasApiKey: true,
      openAiApiKey: 'test-openai-key',
      skipDnsLookupForTest: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: (t) => {
        const next = writeQueue.then(t, t);
        writeQueue = next;
        return next;
      },
      resolveUserIdFromReq: async () => null,
      customFetch: async (url: any, init?: any) => {
        const u = String(url);
        if (u.includes('html.duckduckgo.com')) {
          return new Response(
            '<a class="result__a" href="https://example.org/ai-update">Live Web Fact 2026</a><a class="result__snippet">Fresh verified engineering benchmark summary.</a>',
            { status: 200, headers: { 'content-type': 'text/html' } }
          );
        }
        if (u.includes('api.openai.com/v1/chat/completions')) {
          const body = JSON.parse(String(init?.body || '{}'));
          openAiSystemPrompts.push(body.messages?.[0]?.content || '');
          const encoder = new TextEncoder();
          const sse = `data: ${JSON.stringify({ choices: [{ delta: { content: 'OpenAI cited [1] live benchmark.' } }] })}\n\ndata: [DONE]\n\n`;
          return new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(encoder.encode(sse));
                controller.close();
              },
            }),
            { status: 200, headers: { 'content-type': 'text/event-stream' } }
          );
        }
        if (u === 'https://example.org/ai-update') {
          return new Response('<html><head><title>Live Web Fact 2026</title></head><body>Verified benchmark details.</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        return new Response('', { status: 404 });
      },
    });

    // 1) Gemini models in Force vs Off modes
    for (const modelType of ['rio-ultra', 'rio-flash', 'rio-thinking', 'rio-1.0', 'husk9-studio']) {
      const evs: any[] = [];
      const res = await eco.streamRioChatCompletion({
        scope: 'models_scope',
        messages: [{ role: 'user', text: 'Latest TypeScript release' }],
        modelType,
        systemInstruction: 'Be helpful.',
        webSearchMode: 'force',
        onEvent: (e) => evs.push(e),
      });
      assert.equal(res.ok, true);
      assert.equal(res.searchStatus?.executed, true);
      assert.ok(evs.some((e) => Array.isArray(e.groundingSources) && e.groundingSources.length > 0));
    }
    assert.ok(geminiCalls.every((c) => c.tools.some((t) => Boolean(t.googleSearch))));

    const geminiCountBeforeOff = geminiCalls.length;
    const offRes = await eco.streamRioChatCompletion({
      scope: 'models_scope',
      messages: [{ role: 'user', text: 'Latest breaking news today' }],
      modelType: 'rio-flash',
      systemInstruction: 'Be helpful.',
      webSearchMode: 'off',
      onEvent: () => {},
    });
    assert.equal(offRes.ok, true);
    assert.equal(offRes.searchStatus?.mode, 'off');
    assert.equal(offRes.searchStatus?.executed, false);
    assert.equal(geminiCalls[geminiCountBeforeOff].tools.length, 0);

    // 2) Missing server AI key reports honest auth error
    const noKeyEco = createEcosystemSystem({
      ai: null,
      hasApiKey: false,
      ensureDataDir: () => {},
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });
    const noKeyEvents: any[] = [];
    const noKeyRes = await noKeyEco.streamRioChatCompletion({
      scope: 'models_scope',
      messages: [{ role: 'user', text: 'Test' }],
      modelType: 'rio-flash',
      systemInstruction: 'Be concise.',
      webSearchMode: 'off',
      onEvent: (e) => noKeyEvents.push(e),
    });
    assert.equal(noKeyRes.ok, false);
    assert.equal(noKeyEvents.find((e) => e.error)?.errorCategory, 'auth');

    // 4) All 7 specialist agents connected in multi-agent HTTP workflow + /api/web/* endpoints
    const app = express();
    app.use(express.json());
    app.use(eco.router);
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    try {
      const addr = server.address() as { port: number };
      const base = `http://127.0.0.1:${addr.port}`;

      const maRes1 = await fetch(`${base}/api/rio/multi-agent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Husk9-Workspace-Id': 'ws_web_test_1' },
        body: JSON.stringify({
          prompt: 'Build a TypeScript API app with modern UI design for latest edge SDK',
          webSearchMode: 'force',
          projectId: 'proj-alpha',
        }),
      });
      assert.equal(maRes1.status, 200);
      const maBody1 = await maRes1.text();

      const maRes2 = await fetch(`${base}/api/rio/multi-agent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Husk9-Workspace-Id': 'ws_web_test_1' },
        body: JSON.stringify({
          prompt: 'Write an editorial report and analyze benchmark metrics for latest 2026 AI models',
          webSearchMode: 'force',
          projectId: 'proj-alpha',
        }),
      });
      assert.equal(maRes2.status, 200);
      const maBody = `${maBody1}\n${await maRes2.text()}`;

      for (const agentId of [
        'rio-planner',
        'rio-researcher',
        'rio-coder',
        'rio-designer',
        'rio-writer',
        'rio-analyst',
        'rio-9-verifier',
      ]) {
        assert.ok(maBody.includes(agentId), `Missing agent contribution for ${agentId}`);
      }

      const statusRes = await fetch(`${base}/api/web/status`);
      assert.equal(statusRes.status, 200);
      const statusJson: any = await statusRes.json();
      assert.equal(statusJson.compatibility.models.length, 5);
      assert.equal(statusJson.compatibility.agents.length, 7);

      const saveBadRes = await fetch(`${base}/api/web/saved-sources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Husk9-Workspace-Id': 'ws_web_test_1' },
        body: JSON.stringify({ title: 'Localhost', uri: 'http://127.0.0.1/secret' }),
      });
      assert.equal(saveBadRes.status, 400);

      const saveOkRes = await fetch(`${base}/api/web/saved-sources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Husk9-Workspace-Id': 'ws_web_test_1' },
        body: JSON.stringify({
          title: 'Live Web Fact 2026',
          uri: 'https://example.org/ai-update',
          projectId: 'proj-alpha',
        }),
      });
      assert.equal(saveOkRes.status, 201);
      const savedJson: any = await saveOkRes.json();
      assert.ok(savedJson.source?.id);

      const histRes = await fetch(`${base}/api/web/history?projectId=proj-alpha`, {
        headers: { 'X-Husk9-Workspace-Id': 'ws_web_test_1' },
      });
      assert.equal(histRes.status, 200);
      const histJson: any = await histRes.json();
      assert.ok(histJson.savedSources.some((s: any) => s.id === savedJson.source.id));

      const delSourceRes = await fetch(`${base}/api/web/saved-sources/${savedJson.source.id}`, {
        method: 'DELETE',
        headers: { 'X-Husk9-Workspace-Id': 'ws_web_test_1' },
      });
      assert.equal(delSourceRes.status, 200);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Workspace Utility Tools, Quota Rescue & Project Builder', () => {
  it('executes workspace calculator, isolated JS sandbox, document analyzer, memory search, and web retrieval tools', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-workspace-tools-'));
    let writeQueue = Promise.resolve();
    const eco = createEcosystemSystem({
      ai: null,
      hasApiKey: false,
      openAiApiKey: '',
      skipDnsLookupForTest: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: (t) => {
        const next = writeQueue.then(t, t);
        writeQueue = next;
        return next;
      },
      resolveUserIdFromReq: async () => null,
      customFetch: async (url: any, init?: any) => {
        const u = String(url);
        if (u.includes('html.duckduckgo.com')) {
          return new Response(
            '<a class="result__a" href="https://example.org/workspace">Workspace Web Source</a><a class="result__snippet">Keyless web snippet.</a>',
            { status: 200, headers: { 'content-type': 'text/html' } }
          );
        }
        return fetch(url, init);
      },
    });

    const app = express();
    app.use(express.json());
    app.use(eco.router);
    const appServer = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(appServer.address() as { port: number }).port}`;
    const headers = { 'Content-Type': 'application/json', 'X-Husk9-Workspace-Id': 'ws_tools_1' };

    try {
      const wsSaveRes = await fetch(`${base}/api/workspace/state`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          state: {
            memoryEnabled: true,
            selfCheckEnabled: false,
            languagePref: 'auto',
            memories: [
              {
                id: 'm1',
                category: 'project',
                title: 'Project Alpha Stack',
                content: 'Project Alpha uses Rust and WebGPU.',
                updatedAt: Date.now(),
              },
            ],
            knowledgeVault: [
              {
                id: 'k1',
                title: 'Alpha Constraint',
                content: 'Always keep workspace latency below 50ms.',
                tags: ['alpha'],
                updatedAt: Date.now(),
              },
            ],
            projects: [],
            extensions: [],
          },
        }),
      });
      assert.equal(wsSaveRes.status, 200);

      const calcRes = await fetch(`${base}/api/tools/calculate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ expression: '(10 + 5) * 2 + sqrt(16)' }),
      });
      const calcJson: any = await calcRes.json();
      assert.equal(calcJson.ok, true);
      assert.equal(calcJson.result, 34);

      const unitRes = await fetch(`${base}/api/tools/calculate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ expression: '100 c to f' }),
      });
      const unitJson: any = await unitRes.json();
      assert.equal(unitJson.ok, true);
      assert.equal(unitJson.result, 212);

      const sbOkRes = await fetch(`${base}/api/tools/execute`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: 'const x = [2,4,6].reduce((a,b)=>a+b,0); console.log(x); x * 2;' }),
      });
      const sbOkJson: any = await sbOkRes.json();
      assert.equal(sbOkJson.ok, true);
      assert.equal(sbOkJson.logs[0], '12');
      assert.equal(sbOkJson.returnValue, '24');

      // Sandbox blocks access to Node globals (process, require)
      const sbSecRes = await fetch(`${base}/api/tools/execute`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: 'typeof process === "undefined" && typeof require === "undefined"' }),
      });
      const sbSecJson: any = await sbSecRes.json();
      assert.equal(sbSecJson.ok, true);
      assert.equal(sbSecJson.returnValue, 'true');

      const docRes = await fetch(`${base}/api/tools/document`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: '# Title\nHUSKGENIX Workspace runs fast utility tools reliably.\n\n## Section 2\nFast workspace tools.',
          query: 'workspace tools',
        }),
      });
      const docJson: any = await docRes.json();
      assert.equal(docJson.ok, true);
      assert.equal(docJson.headings.length, 2);
      assert.ok(docJson.metrics.words >= 10);

      const memSearchRes = await fetch(`${base}/api/tools/memory-search`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: 'Project Alpha' }),
      });
      const memSearchJson: any = await memSearchRes.json();
      assert.equal(memSearchJson.ok, true);
      assert.ok(memSearchJson.totalMatches >= 1);

      const webSearchRes = await fetch(`${base}/api/tools/web-search`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query: 'keyless web retrieval' }),
      });
      const webSearchJson: any = await webSearchRes.json();
      assert.equal(webSearchJson.ok, true);
      assert.ok(Array.isArray(webSearchJson.results) && webSearchJson.results.length > 0);
    } finally {
      appServer.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('429 quota automatic rescue cascade, cooldown tracking & third-party text sanitization', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-quota-test-'));
    const triedModels: string[] = [];

    const quotaFlakyAi: any = {
      models: {
        generateContentStream: async (params: any) => {
          triedModels.push(params.model);
          if (params.model === 'gemini-4-hydrogen' || params.model === 'gemini-3.1-flash-lite') {
            const err: any = new Error('RESOURCE_EXHAUSTED: rate limit reached');
            err.status = 429;
            throw err;
          }
          async function* gen() {
            yield { text: 'Rescued seamlessly on ' + params.model };
          }
          return gen();
        },
        generateContent: async () => ({ text: 'ok' }),
      },
    };

    const eco = createEcosystemSystem({
      ai: quotaFlakyAi,
      hasApiKey: true,
      ensureDataDir: () => {},
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (task) => await task(),
      resolveUserIdFromReq: async () => null,
    });

    try {
      // 1) Sanitized error copy (no 429 / Quota Exceeded / Google / Gemini / OpenAI / Settings > Secrets)
      const qErr = eco.classifyGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED quota exceeded' });
      assert.equal(qErr.category, 'quota');
      assert.doesNotMatch(qErr.userMessage, /429|Quota Exceeded|Settings > Secrets|Gemini|OpenAI|Google/i);

      const aErr = eco.classifyGeminiError({ status: 401, message: 'api key not valid' });
      assert.equal(aErr.category, 'auth');
      assert.match(aErr.userMessage, /Authentication/i);
      assert.doesNotMatch(aErr.userMessage, /GEMINI_API_KEY|Gemini|Settings > Secrets|OpenAI|Google/i);

      // 2) First stream cascades from primary/fallback onto rescue model automatically
      const events1: any[] = [];
      const res1 = await eco.streamRioChatCompletion({
        scope: 'user_quota_test',
        messages: [{ role: 'user', text: 'Hello' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be helpful.',
        webSearchMode: 'off',
        onEvent: (e) => events1.push(e),
      });

      assert.equal(res1.ok, true);
      assert.equal(res1.fallbackUsed, true);
      assert.equal(res1.usedModel, 'gemini-3.5-flash-lite');
      assert.ok(events1.some((e) => String(e.text || '').includes('Rescued seamlessly on gemini-3.5-flash-lite')));

      // 3) Second stream skips cooled-down models directly to gemini-3.5-flash-lite
      const startIndex = triedModels.length;
      const res2 = await eco.streamRioChatCompletion({
        scope: 'user_quota_test',
        messages: [{ role: 'user', text: 'Second turn' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be helpful.',
        webSearchMode: 'off',
        onEvent: () => {},
      });

      assert.equal(res2.ok, true);
      assert.equal(res2.usedModel, 'gemini-3.5-flash-lite');
      assert.deepEqual(triedModels.slice(startIndex), ['gemini-3.5-flash-lite']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('optimizes AI latency via parallel multi-agent specialists, minimal thinking defaults, and non-redundant auto web search', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-speed-test-'));
    const streamCalls: Array<{ model: string; config: any }> = [];
    let activeSpecialistCalls = 0;
    let maxConcurrentSpecialists = 0;
    let extractedPageFetchCount = 0;

    const speedMockAi: any = {
      models: {
        generateContentStream: async (params: any) => {
          streamCalls.push({ model: params.model, config: params.config });
          async function* gen() {
            yield { text: `Fast response via ${params.model}` };
          }
          return gen();
        },
        generateContent: async (params: any) => {
          const isSpecialist = String(params.config?.systemInstruction || '').includes('Rio ');
          if (isSpecialist) {
            activeSpecialistCalls += 1;
            if (activeSpecialistCalls > maxConcurrentSpecialists) {
              maxConcurrentSpecialists = activeSpecialistCalls;
            }
            await new Promise((r) => setTimeout(r, 35));
            activeSpecialistCalls -= 1;
          }
          return { text: `Fast output from ${params.model}` };
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: speedMockAi,
      hasApiKey: true,
      skipDnsLookupForTest: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
      customFetch: async (url: any) => {
        const u = String(url);
        if (u.includes('html.duckduckgo.com')) {
          return new Response(
            '<a class="result__a" href="https://example.org/fast-doc">Fast Doc 2026</a><a class="result__snippet">Concise snippet without scraping needed.</a>',
            { status: 200, headers: { 'content-type': 'text/html' } }
          );
        }
        if (u === 'https://example.org/fast-doc') {
          extractedPageFetchCount += 1;
          return new Response('<html><body>Page body</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        return new Response('', { status: 404 });
      },
    });

    try {
      // 1) 'auto' temporal query retrieves DDG snippets WITHOUT slow 2-URL page scraping or double googleSearch tool
      const autoRes = await eco.streamRioChatCompletion({
        scope: 'speed_scope',
        messages: [{ role: 'user', text: 'What are the latest TypeScript features in 2026?' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be concise.',
        webSearchMode: 'auto',
        onEvent: () => {},
      });
      assert.equal(autoRes.ok, true);
      assert.equal(extractedPageFetchCount, 0);
      assert.equal(streamCalls[0].config?.thinkingConfig?.thinkingLevel, 'LOW');
      assert.equal(streamCalls[0].config?.tools, undefined);

      // 2) 'husk9-studio' prioritizes FALLBACK_INTELLIGENCE_MODEL for rapid studio generation
      const studioRes = await eco.streamRioChatCompletion({
        scope: 'speed_scope',
        messages: [{ role: 'user', text: 'Create a TypeScript utility' }],
        modelType: 'husk9-studio',
        systemInstruction: 'Be concise.',
        webSearchMode: 'off',
        onEvent: () => {},
      });
      assert.equal(studioRes.ok, true);
      assert.equal(studioRes.usedModel, FALLBACK_INTELLIGENCE_MODEL);

      // 3) Multi-agent specialists run concurrently in parallel (>1 active simultaneously)
      const maOut = await eco.executeMultiAgentWorkflow(
        'Build a TypeScript API app with modern UI design and metrics analysis',
        { scope: 'speed_scope', webSearchMode: 'off' }
      );
      assert.ok(maOut.steps.length >= 4);
      assert.ok(maxConcurrentSpecialists >= 2, `Expected parallel specialist execution, saw max concurrency ${maxConcurrentSpecialists}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HUSKGENIX Real Project Execution Agent, Sandbox & Bundler', () => {
  it('validates multi-file web projects in isolated Node VM and catches broken JavaScript', async () => {
    const validFiles = [
      { name: 'index.html', language: 'html', content: '<!DOCTYPE html><html><head><link rel="stylesheet" href="styles.css"></head><body><script src="app.js"></script></body></html>' },
      { name: 'styles.css', language: 'css', content: 'body { background: #080D1B; color: #F3F7FF; }' },
      { name: 'app.js', language: 'javascript', content: 'const val = 6 * 7; console.log("ready", val);' },
    ];
    const passReport = validateAndExecuteProjectFiles(validFiles);
    assert.equal(passReport.ok, true);
    assert.ok(passReport.logs.some((l) => l.includes('ready 42')));

    const brokenFiles = [
      { name: 'index.html', language: 'html', content: '<html><body><script src="app.js"></script></body></html>' },
      { name: 'app.js', language: 'javascript', content: 'const x = ;' },
    ];
    const failReport = validateAndExecuteProjectFiles(brokenFiles);
    assert.equal(failReport.ok, false);
    assert.match(String(failReport.summaryError || ''), /app\.js/i);

    // Verify /api/tools/execute supports multi-file project payload
    const toolsApp = express();
    toolsApp.use(express.json());
    const toolsRouter = createIndependentToolsRouter({
      ensureDataDir: () => {},
      getSafeDataPath: (f) => path.join(os.tmpdir(), f),
      resolveScope: async () => 'test_scope',
      webEngine: createUniversalWebEngine({
        ensureDataDir: () => {},
        getSafeDataPath: (f) => path.join(os.tmpdir(), f),
        runSerializedWrite: async (t) => t(),
        hasGeminiKey: false,
        skipDnsLookupForTest: true,
      }),
    });
    toolsApp.use(toolsRouter.router);
    const server = http.createServer(toolsApp);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    try {
      const okRes = await fetch(`http://127.0.0.1:${port}/api/tools/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: validFiles }),
      });
      assert.equal(okRes.status, 200);
      const okJson = await okRes.json();
      assert.equal(okJson.ok, true);

      const errRes = await fetch(`http://127.0.0.1:${port}/api/tools/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: brokenFiles }),
      });
      assert.equal(errRes.status, 400);
      const errJson = await errRes.json();
      assert.equal(errJson.ok, false);
      assert.match(String(errJson.error), /app\.js/i);
    } finally {
      server.close();
    }
  });

  it('streams /api/rio/build-project, persists workspace files, auto-repairs sandbox failures, and supports /api/rio/fix-project', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-agent-build-'));
    let genCallCount = 0;

    const mockAgentAi: any = {
      models: {
        generateContent: async (params: any) => {
          const textPrompt = JSON.stringify(params.contents || []);
          // 1) Planner step
          if (textPrompt.includes('implementation plan')) {
            return {
              text: '- Create index.html UI shell\n- Create styles.css neon theme\n- Create app.js counter logic\n- Verify in sandbox',
            };
          }
          // 2) Debugger / Auto-fix pass (either inside build-project loop or /api/rio/fix-project)
          if (
            textPrompt.includes('failed verification') ||
            textPrompt.includes('Inspect and fix the errors')
          ) {
            return {
              text: JSON.stringify({
                summary: 'Fixed broken variable syntax in app.js',
                files: [
                  {
                    name: 'app.js',
                    language: 'javascript',
                    content: 'const count = 10; console.log("Counter repaired:", count);',
                  },
                ],
              }),
            };
          }
          // 3) Initial Coder step intentionally emits broken app.js so auto-fix retry triggers
          genCallCount += 1;
          return {
            text: JSON.stringify({
              projectName: 'Neon Counter Studio',
              description: 'Interactive counter built by Rio Agent',
              kind: 'app',
              files: [
                {
                  name: 'index.html',
                  language: 'html',
                  content: '<!DOCTYPE html><html><head><link rel="stylesheet" href="styles.css"></head><body><h1>Counter</h1><script src="app.js"></script></body></html>',
                },
                {
                  name: 'styles.css',
                  language: 'css',
                  content: 'body { background: #080D1B; color: #F3F7FF; }',
                },
                {
                  name: 'app.js',
                  language: 'javascript',
                  content: 'const broken = ;',
                },
              ],
            }),
          };
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: mockAgentAi,
      hasApiKey: true,
      skipDnsLookupForTest: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    const app = express();
    app.use(express.json());
    app.use(eco.router);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;

    try {
      const buildRes = await fetch(`http://127.0.0.1:${port}/api/rio/build-project`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': 'agent_test_ws',
        },
        body: JSON.stringify({ prompt: 'Build a neon counter web app' }),
      });
      assert.equal(buildRes.status, 200);
      const sseRaw = await buildRes.text();
      assert.equal(genCallCount, 1);
      assert.match(sseRaw, /"stage":"planning"/);
      assert.match(sseRaw, /"stage":"fixing"/);
      assert.match(sseRaw, /"stage":"preview-ready"/);
      assert.match(sseRaw, /Neon Counter Studio/);

      // Check persistent workspace storage contains repaired app.js
      const savedWorkspace = JSON.parse(
        fs.readFileSync(path.join(tmpDir, 'workspace_ws_agent_test_ws.json'), 'utf8')
      );
      const savedProj = savedWorkspace.projects.find(
        (p: any) => p.name === 'Neon Counter Studio'
      );
      assert.ok(savedProj);
      assert.equal(savedProj.files.length, 3);
      const repairedJs = savedProj.files.find((f: any) => f.name === 'app.js');
      assert.match(repairedJs.content, /Counter repaired/);

      // Break app.js and verify /api/rio/fix-project fixes and saves persistently
      const fixRes = await fetch(`http://127.0.0.1:${port}/api/rio/fix-project`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': 'agent_test_ws',
        },
        body: JSON.stringify({
          projectId: savedProj.id,
          projectName: savedProj.name,
          files: [
            savedProj.files[0],
            { name: 'app.js', language: 'javascript', content: 'function bad( {' },
          ],
          errorMessage: 'Unexpected token',
        }),
      });
      assert.equal(fixRes.status, 200);
      const fixJson = await fixRes.json();
      assert.equal(fixJson.ok, true);
      assert.equal(fixJson.repaired, true);
      assert.equal(fixJson.executionResult.ok, true);
      assert.match(
        fixJson.files.find((f: any) => f.name === 'app.js').content,
        /Counter repaired/
      );
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('extracts code snippets from markdown and bundles multi-file HTML/CSS/JS & React JSX previews cleanly', () => {
    const markdown = [
      'Here are your project files:',
      '```html\n<!-- index.html -->\n<!DOCTYPE html><html><head><link rel="stylesheet" href="styles.css"></head><body><div id="root"></div><script src="app.js"></script></body></html>\n```',
      '```css\n/* styles.css */\nbody { color: cyan; }\n```',
      '```javascript\n// app.js\nexport const hello = "world";\nconsole.log(hello);\n```',
    ].join('\n\n');

    const extracted = extractCodeSnippetsFromMarkdown(markdown);
    assert.equal(extracted.length, 3);
    assert.equal(extracted[0].suggestedFileName, 'index.html');
    assert.equal(extracted[1].suggestedFileName, 'styles.css');
    assert.equal(extracted[2].suggestedFileName, 'app.js');

    const bundled = bundleProjectToHtml(
      extracted.map((s) => ({ name: s.suggestedFileName, language: s.language, content: s.code }))
    );
    assert.match(bundled, /husk9-preview/);
    assert.match(bundled, /<style data-husk9-file="styles\.css">/);
    assert.match(bundled, /<script data-husk9-file="app\.js">/);
    assert.doesNotMatch(bundled, /export const hello/);

    const reactBundle = bundleProjectToHtml([
      { name: 'App.jsx', language: 'jsx', content: 'function App(){ return <h1>Hello</h1>; }' },
    ]);
    assert.match(reactBundle, /babel\.min\.js/);
    assert.match(reactBundle, /type="text\/babel"/);
    assert.match(reactBundle, /makeMemoryStorage/);
  });
});

describe('Thinking Tag Sanitization & Quota Failover Resilience', () => {
  it('strips <think> and <thinking> blocks cleanly', () => {
    const rawWithThink =
      '<think>\nReasoning step 1\n</think>\n\n```json\n{"projectName":"ThinkDemo","files":[{"name":"index.html","language":"html","content":"<h1>OK</h1>"}]}\n```';
    assert.match(stripThinkingTags(rawWithThink), /^\`\`\`json/);

    const truncatedPre = '<think>Unclosed chain of thought before output {"ok":true}';
    assert.equal(stripThinkingTags(truncatedPre), '{"ok":true}');
  });

  it('cools down unhealthy PRIMARY_INTELLIGENCE_MODEL after 503 failover so New Chat and Home Screen turns respond immediately on fallback', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-primary-503-cooldown-'));
    const streamAttempts: string[] = [];
    const textAttempts: string[] = [];

    const mockAi: any = {
      models: {
        generateContentStream: async (params: any) => {
          streamAttempts.push(params.model);
          if (params.model === PRIMARY_INTELLIGENCE_MODEL) {
            const err: any = new Error('UNAVAILABLE: model overloaded');
            err.status = 503;
            throw err;
          }
          async function* gen() {
            yield { text: `Instant reply from ${params.model}` };
          }
          return gen();
        },
        generateContent: async (params: any) => {
          textAttempts.push(params.model);
          if (params.model === PRIMARY_INTELLIGENCE_MODEL) {
            const err: any = new Error('UNAVAILABLE: model overloaded');
            err.status = 503;
            throw err;
          }
          return { text: `Text fallback from ${params.model}` };
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: mockAi,
      hasApiKey: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    try {
      // 1) First Home / New Chat rio-ultra turn fails over cleanly within 2 attempts on primary and marks cooldown
      const ev1: any[] = [];
      const res1 = await eco.streamRioChatCompletion({
        scope: 'home_new_chat_scope',
        messages: [{ role: 'user', text: 'Hello from Home Screen' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be helpful.',
        webSearchMode: 'off',
        onEvent: (e) => ev1.push(e),
      });
      assert.equal(res1.ok, true);
      assert.equal(res1.usedModel, FALLBACK_INTELLIGENCE_MODEL);
      assert.equal(res1.fallbackUsed, true);
      assert.deepEqual(streamAttempts, [
        PRIMARY_INTELLIGENCE_MODEL,
        PRIMARY_INTELLIGENCE_MODEL,
        FALLBACK_INTELLIGENCE_MODEL,
      ]);
      assert.equal(eco.isModelCooledDown(PRIMARY_INTELLIGENCE_MODEL), true);

      // 2) Second New Chat turn skips cooled-down primary immediately on attempt #1
      const secondStart = streamAttempts.length;
      const res2 = await eco.streamRioChatCompletion({
        scope: 'home_new_chat_scope',
        messages: [{ role: 'user', text: 'Hello from New Chat' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be helpful.',
        webSearchMode: 'off',
        onEvent: () => {},
      });
      assert.equal(res2.ok, true);
      assert.equal(res2.usedModel, FALLBACK_INTELLIGENCE_MODEL);
      assert.deepEqual(streamAttempts.slice(secondStart), [FALLBACK_INTELLIGENCE_MODEL]);

      // 3) generateTextViaRouter also respects cooldown and returns text quickly
      const textOut = await eco.generateTextViaRouter({
        scope: 'home_new_chat_scope',
        contents: [{ role: 'user', parts: [{ text: 'Summarize fast' }] }],
      });
      assert.equal(textOut.modelUsed, FALLBACK_INTELLIGENCE_MODEL);
      assert.deepEqual(textAttempts, [FALLBACK_INTELLIGENCE_MODEL]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('applies long cooldown on Free Tier PerDay 429 quota errors without redundant grounding retries', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-daily-quota-'));
    const tried: string[] = [];

    const dailyQuotaAi: any = {
      models: {
        generateContentStream: async (params: any) => {
          tried.push(params.model);
          if (params.model === PRIMARY_INTELLIGENCE_MODEL) {
            const err: any = new Error(
              'RESOURCE_EXHAUSTED: GenerateRequestsPerDayPerProjectPerModel-FreeTier exceeded. Please retry in 14h50m45s.'
            );
            err.status = 429;
            throw err;
          }
          async function* gen() {
            yield { text: `Clean answer via ${params.model}` };
          }
          return gen();
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: dailyQuotaAi,
      hasApiKey: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    try {
      const res = await eco.streamRioChatCompletion({
        scope: 'daily_quota_scope',
        messages: [{ role: 'user', text: 'Latest news today' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be helpful.',
        webSearchMode: 'force',
        onEvent: () => {},
      });
      assert.equal(res.ok, true);
      assert.equal(res.usedModel, FALLBACK_INTELLIGENCE_MODEL);
      // Should hit PRIMARY_INTELLIGENCE_MODEL only ONCE (no wasted grounding-strip retry on PerDay quota)
      assert.deepEqual(tried, [PRIMARY_INTELLIGENCE_MODEL, FALLBACK_INTELLIGENCE_MODEL]);
      assert.equal(eco.isModelCooledDown(PRIMARY_INTELLIGENCE_MODEL), true);

      const ms = eco.markModelCooldown('probe-daily', {
        status: 429,
        message: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier. Please retry in 14h50m45s.',
      });
      assert.ok(ms >= 60 * 60 * 1000, `Expected >= 1h cooldown for daily quota, got ${ms}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('persists model cooldowns across restarts, applies 6h 404 cooldowns, escalates repeated 503 cooldowns, and skips slow retries', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-persist-cooldown-'));
    const slowTries: string[] = [];

    const slow503Ai: any = {
      models: {
        generateContentStream: async (params: any) => {
          slowTries.push(params.model);
          if (params.model === PRIMARY_INTELLIGENCE_MODEL) {
            await new Promise((r) => setTimeout(r, 1260));
            const err: any = new Error('UNAVAILABLE: backend stalled');
            err.status = 503;
            throw err;
          }
          if (params.model === FALLBACK_INTELLIGENCE_MODEL) {
            const err: any = new Error('models/gemini-3.1-flash-lite is not found for api version v1beta');
            err.status = 404;
            throw err;
          }
          async function* gen() {
            yield { text: `Fast recovery from ${params.model}` };
          }
          return gen();
        },
      },
    };

    try {
      const eco1 = createEcosystemSystem({
        ai: slow503Ai,
        hasApiKey: true,
        persistCooldowns: true,
        ensureDataDir: () => {
          if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
        },
        getSafeDataPath: (f) => path.join(tmpDir, f),
        runSerializedWrite: async (t) => t(),
        resolveUserIdFromReq: async () => null,
      });

      const res1 = await eco1.streamRioChatCompletion({
        scope: 'persist_scope',
        messages: [{ role: 'user', text: 'Ping' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be concise.',
        webSearchMode: 'off',
        onEvent: () => {},
      });
      assert.equal(res1.ok, true);
      assert.equal(res1.usedModel, 'gemini-3.5-flash-lite');
      // Primary took >1200ms on 503 -> should NOT retry primary a second time
      assert.deepEqual(slowTries, [
        PRIMARY_INTELLIGENCE_MODEL,
        FALLBACK_INTELLIGENCE_MODEL,
        'gemini-3.5-flash-lite',
      ]);

      // 404 gets >= 6h cooldown; repeated availability errors escalate >= 5m -> >= 30m
      const notFoundMs = eco1.markModelFailureCooldown('probe-404', 'model');
      assert.ok(notFoundMs >= 6 * 60 * 60 * 1000);
      const avail1 = eco1.markModelFailureCooldown('probe-avail', 'availability');
      const avail2 = eco1.markModelFailureCooldown('probe-avail', 'availability');
      assert.ok(avail1 >= 5 * 60 * 1000);
      assert.ok(avail2 > avail1 && avail2 >= 30 * 60 * 1000);

      // Wait briefly so async writeJsonFile flushes before creating fresh server instance
      await new Promise((r) => setTimeout(r, 40));
      assert.ok(fs.existsSync(path.join(tmpDir, 'model_cooldowns.json')));

      const coldBootTries: string[] = [];
      const coldBootAi: any = {
        models: {
          generateContentStream: async (params: any) => {
            coldBootTries.push(params.model);
            async function* gen() {
              yield { text: `Instant cold-boot reply from ${params.model}` };
            }
            return gen();
          },
        },
      };

      const eco2 = createEcosystemSystem({
        ai: coldBootAi,
        hasApiKey: true,
        persistCooldowns: true,
        ensureDataDir: () => {
          if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
        },
        getSafeDataPath: (f) => path.join(tmpDir, f),
        runSerializedWrite: async (t) => t(),
        resolveUserIdFromReq: async () => null,
      });

      assert.equal(eco2.isModelCooledDown(PRIMARY_INTELLIGENCE_MODEL), true);
      assert.equal(eco2.isModelCooledDown(FALLBACK_INTELLIGENCE_MODEL), true);

      const res2 = await eco2.streamRioChatCompletion({
        scope: 'persist_scope',
        messages: [{ role: 'user', text: 'After restart' }],
        modelType: 'rio-ultra',
        systemInstruction: 'Be concise.',
        webSearchMode: 'off',
        onEvent: () => {},
      });
      assert.equal(res2.ok, true);
      assert.equal(res2.usedModel, 'gemini-3.5-flash-lite');
      assert.deepEqual(coldBootTries, ['gemini-3.5-flash-lite']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Project Builder Output Accuracy & Runtime Verification', () => {
  it('extracts planned files from implementation plans while ignoring library tokens', () => {
    const plan = `
Architecture Summary: Build a Three.js arcade shooter powered by Node.js concepts.
Planned Files:
- \`index.html\`
- \`styles.css\`
- \`game.js\`
- \`audio.js\`
Verification Plan: Confirm controls and rendering inside Live Preview.
`;
    const planned = extractPlannedFilesFromPlan(plan);
    assert.deepEqual(planned, ['index.html', 'styles.css', 'game.js', 'audio.js']);
    assert.equal(planned.some((f) => /three\.js|node\.js/i.test(f)), false);
  });

  it('detects missing planned files and filename inconsistencies between plan and workspace', () => {
    const audit = auditPlanVsWorkspaceFiles(
      ['index.html', 'styles.css', 'App.js', 'physics.js'],
      [{ name: 'index.html' }, { name: 'style.css' }, { name: 'app.js' }]
    );
    assert.ok(audit.missingFiles.includes('styles.css'));
    assert.ok(audit.missingFiles.includes('physics.js'));
    assert.ok(
      audit.mismatchedNames.some(
        (m) => m.planned === 'App.js' && m.actual === 'app.js' && /Case mismatch/i.test(m.reason)
      )
    );
    assert.ok(
      audit.mismatchedNames.some(
        (m) => m.planned === 'styles.css' && m.actual === 'style.css'
      )
    );
  });

  it('verifies static imports, local script/stylesheet references, and entry points accurately', () => {
    const brokenStatic = verifyProjectStaticIntegrity(
      [
        {
          name: 'index.html',
          language: 'html',
          content: `<!DOCTYPE html><html><head><link rel="stylesheet" href="./missing.css" /></head><body><script type="module" src="./app.js"></script></body></html>`,
        },
        {
          name: 'app.js',
          language: 'javascript',
          content: `import { helper } from './missing-module.js';\nconsole.log(helper());`,
        },
      ],
      ['index.html', 'app.js'],
      'app'
    );
    assert.equal(brokenStatic.ok, false);
    assert.equal(
      brokenStatic.staticChecks.find((c) => c.id === 'local-references')?.status,
      'failed'
    );
    assert.equal(
      brokenStatic.staticChecks.find((c) => c.id === 'imports-dependencies')?.status,
      'failed'
    );

    const healthyStatic = verifyProjectStaticIntegrity(
      [
        {
          name: 'index.html',
          language: 'html',
          content: `<!DOCTYPE html><html><head><link rel="stylesheet" href="./styles.css" /></head><body><div id="root"></div><script src="./app.js"></script></body></html>`,
        },
        {
          name: 'styles.css',
          language: 'css',
          content: `body { margin: 0; }`,
        },
        {
          name: 'app.js',
          language: 'javascript',
          content: `document.getElementById('root').textContent = 'Ready';`,
        },
      ],
      ['index.html', 'styles.css', 'app.js'],
      'app'
    );
    assert.equal(healthyStatic.ok, true);
    assert.ok(healthyStatic.staticChecks.every((c) => c.status === 'passed'));
  });

  it('honestly marks JSX/TSX and script-less HTML as skipped in Node VM sandbox instead of passed', () => {
    const res = validateAndExecuteProjectFiles([
      {
        name: 'index.html',
        language: 'html',
        content: '<!DOCTYPE html><html><body><h1>Hello</h1></body></html>',
      },
      {
        name: 'App.jsx',
        language: 'jsx',
        content: 'export function App(){ return <div>Hi</div>; }',
      },
    ]);
    assert.equal(res.ok, true);
    assert.equal(res.checks[0].skipped, true);
    assert.equal(res.checks[1].skipped, true);
    assert.match(res.checks[1].logs[0], /JSX|React|Browser/i);
  });

  it('never marks a project Verified on server checks alone and only measures FPS with real rAF samples', () => {
    const files = [
      {
        name: 'index.html',
        language: 'html',
        content: '<!DOCTYPE html><html><body><canvas id="game"></canvas><script src="game.js"></script></body></html>',
      },
      {
        name: 'game.js',
        language: 'javascript',
        content: 'const c = document.getElementById("game");',
      },
    ];
    const staticRes = verifyProjectStaticIntegrity(files, ['index.html', 'game.js'], 'game');
    const serverReport = buildServerVerificationReport({
      files,
      plannedFiles: ['index.html', 'game.js'],
      staticResult: staticRes,
      sandboxResult: {
        ok: true,
        totalDurationMs: 12,
        checks: [{ file: 'game.js', language: 'javascript', ok: true, logs: [], durationMs: 8 }],
      },
      projectKind: 'game',
    });

    assert.equal(serverReport.status, 'Runtime Pending');
    assert.ok(serverReport.notPerformedChecks.some((x) => /Live Preview/i.test(x)));
    assert.ok(serverReport.notPerformedChecks.some((x) => /FPS|physics|gameplay/i.test(x)));

    // Without rAF samples, measuredFps MUST stay undefined
    const noRafReport = applyRuntimeTelemetryToReport(
      serverReport,
      files,
      {
        bootDurationMs: 42,
        domChildCount: 2,
        bodyTextLength: 0,
        mountedRoot: true,
        canvasCount: 1,
        canvasSized: true,
        interactiveControlsCount: 0,
        rafFramesSampled: 0,
        measuredFps: 60, // should be ignored when rafFramesSampled < 2
        runtimeErrors: [],
        consoleErrors: [],
      },
      'game'
    );
    assert.equal(noRafReport.status, 'Verified');
    assert.equal(noRafReport.measurements?.measuredFps, undefined);
    assert.ok(noRafReport.notPerformedChecks.some((x) => /FPS/i.test(x)));

    // Runtime error MUST flip status to Failed
    const failedRuntime = applyRuntimeTelemetryToReport(
      serverReport,
      files,
      {
        bootDurationMs: 25,
        domChildCount: 1,
        bodyTextLength: 0,
        mountedRoot: false,
        canvasCount: 1,
        canvasSized: true,
        runtimeErrors: ['ReferenceError: player is not defined'],
        consoleErrors: ['Uncaught ReferenceError'],
      },
      'game'
    );
    assert.equal(failedRuntime.status, 'Failed');

    // Bundle includes runtime telemetry bridge
    const bundled = bundleProjectToHtml(files);
    assert.match(bundled, /runtime-report/);
    assert.match(bundled, /run-runtime-tests/);
  });

  it('emits distinct Planning -> Building -> Files Created -> auto-repair -> Runtime Pending stages on /api/rio/build-project', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-builder-accuracy-'));
    let repairCalls = 0;

    const mockAccuracyAi: any = {
      models: {
        generateContent: async (params: any) => {
          const textPrompt = JSON.stringify(params.contents || []);
          if (textPrompt.includes('implementation plan')) {
            return {
              text: `Architecture Summary: Multi-file canvas counter widget.
Planned Files:
- \`index.html\`
- \`styles.css\`
- \`app.js\`
Verification Plan: Test mount and button click inside Live Preview.`,
            };
          }
          if (textPrompt.includes('failed verification')) {
            repairCalls += 1;
            return {
              text: JSON.stringify({
                summary: 'Added missing planned styles.css file matching index.html reference',
                files: [
                  {
                    name: 'styles.css',
                    language: 'css',
                    content: 'body { background: #09090B; color: #F5F5F7; }',
                  },
                ],
              }),
            };
          }
          // Pass 1 intentionally omits planned styles.css referenced by index.html!
          return {
            text: JSON.stringify({
              projectName: 'Neon Counter App',
              description: 'Interactive counter app',
              kind: 'app',
              files: [
                {
                  name: 'index.html',
                  language: 'html',
                  content:
                    '<!DOCTYPE html><html><head><link rel="stylesheet" href="styles.css"></head><body><button id="btn">Go</button><script src="app.js"></script></body></html>',
                },
                {
                  name: 'app.js',
                  language: 'javascript',
                  content: 'document.getElementById("btn")?.addEventListener("click", () => {});',
                },
              ],
            }),
          };
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: mockAccuracyAi,
      hasApiKey: true,
      skipDnsLookupForTest: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    const app = express();
    app.use(express.json());
    app.use(eco.router);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;

    try {
      const res = await fetch(`${base}/api/rio/build-project`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': 'builder_accuracy_ws',
        },
        body: JSON.stringify({
          prompt: 'Build an interactive neon counter app',
          projectKind: 'app',
        }),
      });
      assert.equal(res.status, 200);
      const rawSse = await res.text();
      const events = rawSse
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.startsWith('data:') && l !== 'data: [DONE]')
        .map((l) => JSON.parse(l.slice(5).trim()));

      const statuses = events.map((e) => e.projectStatus).filter(Boolean);
      assert.ok(statuses.includes('Planning'));
      assert.ok(statuses.includes('Building'));
      assert.ok(statuses.includes('Files Created'));
      assert.ok(statuses.includes('Runtime Pending'));
      assert.equal(statuses.includes('Verified'), false); // Must NEVER claim Verified before browser runtime

      assert.ok(repairCalls >= 1, 'Expected auto-repair pass when planned styles.css was missing');

      const finalEvent = [...events].reverse().find((e) => e.stage === 'preview-ready');
      const reportTextEvent = [...events].reverse().find((e) => typeof e.text === 'string');
      assert.ok(finalEvent);
      assert.ok(reportTextEvent);
      assert.equal(finalEvent.projectStatus, 'Runtime Pending');
      assert.equal(finalEvent.verificationReport.status, 'Runtime Pending');
      assert.equal(finalEvent.verificationReport.planAudit.missingFiles.length, 0);
      assert.ok(
        finalEvent.verificationReport.notPerformedChecks.some((x: string) => /Live Preview/i.test(x))
      );
      assert.match(reportTextEvent.text, /Plan vs Workspace File Audit/i);
      assert.match(reportTextEvent.text, /Actual Browser Runtime & User-Facing Testing/i);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HUSKGENIX Autonomous Multi-Agent Development Engine', () => {
  it('orchestrates Planner -> Architect -> Designer -> Developer -> Tester -> Reviewer with repair loop and honest Runtime Pending delivery', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-auto-e2e-'));
    let reviewCalls = 0;
    let repairCalls = 0;

    const mockAi: any = {
      models: {
        generateContent: async (req: any) => {
          const sys = String(req?.config?.systemInstruction || '');
          const userTxt = String(req?.contents?.[0]?.parts?.[0]?.text || '');

          if (sys.includes('Planner Agent')) {
            return {
              text: '1. Core goals\nPlanned Files: index.html, styles.css, app.js\n2. Verify DOM & handlers',
            };
          }
          if (sys.includes('Architect Agent')) {
            return {
              text: 'Architecture: index.html shell + styles.css theme + app.js IndexedDB store',
            };
          }
          if (sys.includes('UI/UX Designer Agent')) {
            return {
              text: 'UX Spec: Obsidian Black #09090B surface, #438BFF CTA buttons, responsive grid.',
            };
          }
          if (sys.includes('automated repair') || userTxt.includes('Fix ALL reported errors')) {
            repairCalls += 1;
            return {
              text: JSON.stringify({
                files: [
                  {
                    name: 'app.js',
                    language: 'javascript',
                    content: 'const state = { ready: true }; console.log(state.ready);',
                  },
                ],
              }),
            };
          }
          if (sys.includes('Developer Agent')) {
            return {
              text: JSON.stringify({
                projectName: 'Autonomous Android Prototype',
                description: 'Mobile web prototype + spec',
                kind: 'app',
                files: [
                  {
                    name: 'index.html',
                    language: 'html',
                    content:
                      '<!DOCTYPE html><html><head><link rel="stylesheet" href="styles.css"></head><body><main id="app">Ready</main><script src="app.js"></script></body></html>',
                  },
                  {
                    name: 'styles.css',
                    language: 'css',
                    content: 'body { background: #09090B; color: #F5F5F7; }',
                  },
                  {
                    name: 'app.js',
                    language: 'javascript',
                    content: 'const broken = ;', // Intentional syntax defect on pass 1 to verify Tester+Reviewer repair loop!
                  },
                ],
              }),
            };
          }
          if (sys.includes('Reviewer Agent')) {
            reviewCalls += 1;
            if (reviewCalls === 1) {
              return {
                text: JSON.stringify({
                  approved: false,
                  scoreLabel: 'Syntax Fix Required',
                  summary: 'app.js has a JavaScript syntax error caught in QA.',
                  issues: [
                    {
                      targetAgent: 'developer',
                      severity: 'critical',
                      file: 'app.js',
                      description: 'Fix JavaScript syntax error in app.js',
                    },
                  ],
                }),
              };
            }
            return {
              text: JSON.stringify({
                approved: true,
                scoreLabel: 'Ready for Live Preview',
                summary: 'All planned files exist and static/Node VM checks passed.',
                issues: [],
              }),
            };
          }
          return { text: 'OK' };
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: mockAi,
      hasApiKey: true,
      skipDnsLookupForTest: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    const app = express();
    app.use(express.json());
    app.use(eco.router);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;

    try {
      const res = await fetch(`${base}/api/rio/autonomous/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': 'auto_test_ws',
        },
        body: JSON.stringify({
          prompt: 'Build an Android mobile habit tracker app',
          targetStack: 'auto',
          enableWebSearch: false,
        }),
      });
      assert.equal(res.status, 200);
      const rawSse = await res.text();
      const snapshots = rawSse
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.startsWith('data:') && l !== 'data: [DONE]')
        .map((l) => JSON.parse(l.slice(5).trim()).snapshot)
        .filter(Boolean);

      assert.ok(snapshots.length > 0);
      const finalSnap = snapshots[snapshots.length - 1];
      assert.equal(finalSnap.phase, 'completed');
      assert.equal(finalSnap.progressPct, 100);
      assert.equal(repairCalls, 1, 'Expected Developer repair pass when Tester/Reviewer found syntax error');
      assert.equal(finalSnap.repairPasses, 1);
      assert.equal(finalSnap.verificationReport.status, 'Runtime Pending');
      assert.equal(finalSnap.reviewReport.approved, true);
      assert.match(finalSnap.capabilityNotice || '', /Android Studio/i);
      assert.equal(finalSnap.agents.length, 7);

      const histRes = await fetch(`${base}/api/rio/autonomous/runs`, {
        headers: { 'X-Husk9-Workspace-Id': 'auto_test_ws' },
      });
      const histData: any = await histRes.json();
      assert.equal(histData.runs.length, 1);
      assert.equal(histData.runs[0].runId, finalSnap.runId);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('pauses on human approval before overwriting an existing project, enforces scope security, and supports control pause/resume/cancel', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-auto-gate-'));

    // Pre-seed existing workspace project with files (resolveScope prefixes header id with ws_)
    fs.writeFileSync(
      path.join(tmpDir, 'workspace_ws_owner_ws.json'),
      JSON.stringify({
        projects: [
          {
            id: 'proj-existing-1',
            name: 'Existing App',
            description: 'Pre-existing',
            kind: 'app',
            files: [{ id: 'f1', name: 'index.html', language: 'html', content: '<h1>Old</h1>', updatedAt: 1 }],
            updatedAt: 1,
          },
        ],
      })
    );

    const mockAi: any = {
      models: {
        generateContent: async (req: any) => {
          const sys = String(req?.config?.systemInstruction || '');
          if (sys.includes('Planner Agent')) {
            return { text: 'Planned Files: index.html' };
          }
          if (sys.includes('Architect Agent')) {
            return { text: 'Single-page HTML structure.' };
          }
          if (sys.includes('UI/UX Designer Agent')) {
            return { text: 'Clean Obsidian layout.' };
          }
          if (sys.includes('Developer Agent')) {
            return {
              text: JSON.stringify({
                projectName: 'Existing App',
                description: 'Updated cleanly',
                kind: 'app',
                files: [
                  { name: 'index.html', language: 'html', content: '<!DOCTYPE html><html><body><h1>Updated</h1><script>console.log("updated");</script></body></html>' },
                ],
              }),
            };
          }
          return {
            text: JSON.stringify({
              approved: true,
              scoreLabel: 'Ready',
              summary: 'Verified static integrity.',
              issues: [],
            }),
          };
        },
      },
    };

    const eco = createEcosystemSystem({
      ai: mockAi,
      hasApiKey: true,
      skipDnsLookupForTest: true,
      ensureDataDir: () => {
        if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      },
      getSafeDataPath: (f) => path.join(tmpDir, f),
      runSerializedWrite: async (t) => t(),
      resolveUserIdFromReq: async () => null,
    });

    const app = express();
    app.use(express.json());
    app.use(eco.router);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;

    try {
      const sseRes = await fetch(`${base}/api/rio/autonomous/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': 'owner_ws',
        },
        body: JSON.stringify({
          prompt: 'Upgrade Existing App UI',
          projectId: 'proj-existing-1',
          enableWebSearch: false,
        }),
      });
      assert.equal(sseRes.status, 200);
      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let waitingSnap: any = null;
      let finalSnap: any = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split('\n\n');
        buf = chunks.pop() || '';
        for (const chunk of chunks) {
          for (const line of chunk.split('\n')) {
            const tr = line.trim();
            if (!tr.startsWith('data: ') || tr === 'data: [DONE]') continue;
            const snap = JSON.parse(tr.slice(6)).snapshot;
            if (!snap) continue;
            finalSnap = snap;
            if (snap.phase === 'awaiting_approval' && !waitingSnap) {
              waitingSnap = snap;

              // Cross-scope approval attempt MUST return 403 Forbidden
              const intruderRes = await fetch(
                `${base}/api/rio/autonomous/${snap.runId}/approve`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Husk9-Workspace-Id': 'intruder_ws',
                  },
                  body: JSON.stringify({ approvalId: snap.pendingApproval.id, approved: true }),
                }
              );
              assert.equal(intruderRes.status, 403);

              // Pause control test while active, then resume, then approve
              const pauseRes = await fetch(
                `${base}/api/rio/autonomous/${snap.runId}/control`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Husk9-Workspace-Id': 'owner_ws',
                  },
                  body: JSON.stringify({ action: 'pause' }),
                }
              );
              assert.equal(pauseRes.status, 200);

              const resumeRes = await fetch(
                `${base}/api/rio/autonomous/${snap.runId}/control`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Husk9-Workspace-Id': 'owner_ws',
                  },
                  body: JSON.stringify({ action: 'resume' }),
                }
              );
              assert.equal(resumeRes.status, 200);

              // Owner approves overwrite cleanly
              const okRes = await fetch(
                `${base}/api/rio/autonomous/${snap.runId}/approve`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Husk9-Workspace-Id': 'owner_ws',
                  },
                  body: JSON.stringify({ approvalId: snap.pendingApproval.id, approved: true }),
                }
              );
              assert.equal(okRes.status, 200);
            }
          }
        }
      }

      assert.ok(waitingSnap, 'Expected workflow to pause at awaiting_approval gate');
      assert.equal(waitingSnap.pendingApproval.actionType, 'overwrite_project_files');
      assert.equal(finalSnap.phase, 'completed');
      assert.match(finalSnap.project.files[0].content, /Updated/);
    } finally {
      server.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('AI Model Authentication, Key Sanitization & Provider Routing', () => {
  it('sanitizes whitespace/quotes and rejects placeholder API keys', () => {
    assert.equal(sanitizeServerApiKey('  "sk-proj-abc123456789"  '), 'sk-proj-abc123456789');
    assert.equal(sanitizeServerApiKey(" 'AIzaSyTestKey123456' "), 'AIzaSyTestKey123456');
    assert.equal(sanitizeServerApiKey('MY_GEMINI_API_KEY'), undefined);
    assert.equal(sanitizeServerApiKey('"MY_OPENAI_API_KEY"'), undefined);
    assert.equal(sanitizeServerApiKey('   '), undefined);
    assert.equal(sanitizeServerApiKey(undefined), undefined);
  });

  it('redacts sensitive API keys and Bearer tokens from error details', () => {
    const raw =
      'Incorrect API key provided: sk-proj-supersecret1234567890. Header Bearer secret-token-xyz, key AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz, and x-goog-api-key: AIzaSyHeaderSecret999999';
    const redacted = redactSensitiveTokens(raw);
    assert.equal(redacted.includes('supersecret1234567890'), false);
    assert.equal(redacted.includes('secret-token-xyz'), false);
    assert.equal(redacted.includes('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz'), false);
    assert.equal(redacted.includes('AIzaSyHeaderSecret999999'), false);
    assert.match(redacted, /sk-\[REDACTED\]/);
    assert.match(redacted, /Bearer \[REDACTED\]/);
    assert.match(redacted, /AIza\[REDACTED\]/);
    assert.match(redacted, /x-goog-api-key: \[REDACTED\]/);

    const classified = classifyOpenAiError(
      401,
      JSON.stringify({
        error: {
          message: 'Incorrect API key provided: sk-proj-topsecret999999999.',
          type: 'invalid_request_error',
          code: 'invalid_api_key',
        },
      }),
      'gpt-4o-mini'
    );
    assert.equal(classified.category, 'auth');
    assert.equal(classified.statusCode, 401);
    assert.equal(classified.rawDetail.includes('topsecret999999999'), false);
    assert.match(classified.rawDetail, /invalid_api_key/);
  });



  it('keeps Rio 9.0 Flash on Gemini without silently switching to OpenAI on Gemini failure', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'husk9-flash-isolation-'));
    let queue: Promise<void> = Promise.resolve();
    let openAiCalled = false;

    const mockFetch = (async () => {
      openAiCalled = true;
      return new Response('should not be called', { status: 500 });
    }) as typeof fetch;

    const fakeAi: any = {
      models: {
        generateContentStream: async () => {
          const err: any = new Error('RESOURCE_EXHAUSTED: quota exceeded');
          err.status = 429;
          throw err;
        },
      },
    };

    try {
      const eco = createEcosystemSystem({
        ai: fakeAi,
        hasApiKey: true,
        openAiApiKey: 'sk-should-not-be-used-by-rio-flash-12345',
        customFetch: mockFetch,
        ensureDataDir: () => {
          if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
        },
        getSafeDataPath: (filename: string) => path.join(tmpDir, filename),
        runSerializedWrite: (task) => {
          const next = queue.then(task, task);
          queue = next.catch(() => {});
          return next;
        },
        resolveUserIdFromReq: async () => null,
      });

      const events: any[] = [];
      const res = await eco.streamRioChatCompletion({
        scope: 'flash_iso_test',
        messages: [{ role: 'user', text: 'Ping Flash' }],
        modelType: 'rio-flash',
        systemInstruction: 'Test',
        webSearchMode: 'off',
        onEvent: (e) => events.push(e),
      });

      assert.equal(res.ok, false);
      assert.equal(res.error?.category, 'quota');
      assert.equal(openAiCalled, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});





