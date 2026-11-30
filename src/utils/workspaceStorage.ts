import {
  BackgroundTask,
  BackgroundTaskType,
  ExtensionPermission,
  GroundingSource,
  KnowledgeItem,
  LanguagePreference,
  SavedSourceItem,
  SearchHistoryEntry,
  SearchProviderPref,
  UsageStats,
  WebEngineStatusResponse,
  WebSearchMode,
  WorkspaceExtension,
  WorkspaceProject,
  WorkspaceStateSnapshot,
} from '../types';

const WORKSPACE_CACHE_KEY = 'husk9_workspace_state_v1';
const WORKSPACE_CLIENT_ID_KEY = 'husk9_workspace_client_id';

export const DEFAULT_EXTENSIONS: WorkspaceExtension[] = [
  {
    id: 'ext-web-research',
    name: 'Live Web Search & Citations',
    description: 'Grounds RIO 9.0 answers in live web search results with verifiable source URLs.',
    category: 'intelligence',
    version: '1.2.0',
    author: 'Huskgenix Core',
    installed: true,
    enabled: true,
    permissions: ['web_search', 'url_read'],
  },
  {
    id: 'ext-code-sandbox',
    name: 'Python & Logic Execution',
    description: 'Allows RIO 9.0 to run algorithmic computations and verify math/code output.',
    category: 'developer',
    version: '1.1.0',
    author: 'Huskgenix Core',
    installed: true,
    enabled: false,
    permissions: ['code_exec'],
  },
  {
    id: 'ext-vault-rag',
    name: 'Knowledge Vault Context Bridge',
    description: 'Automatically retrieves relevant notes from your Personal Knowledge Vault during prompts.',
    category: 'intelligence',
    version: '1.0.0',
    author: 'Huskgenix Core',
    installed: true,
    enabled: true,
    permissions: ['knowledge_read'],
  },
  {
    id: 'ext-hindi-bridge',
    name: 'Bilingual Hindi & Devanagari Pro',
    description: 'Enhances natural Hindi, Hinglish, and regional idiom accuracy with technical clarity.',
    category: 'intelligence',
    version: '1.0.4',
    author: 'Huskgenix Labs',
    installed: true,
    enabled: true,
    permissions: [],
    systemPromptAddon:
      'When replying in Hindi or Hinglish, preserve technical accuracy while matching crisp conversational flow.',
  },
  {
    id: 'ext-architect-blueprint',
    name: 'System Architect Spec Formatter',
    description: 'Formats engineering proposals with trade-off matrices, API contracts, and security checklists.',
    category: 'developer',
    version: '1.0.0',
    author: 'Huskgenix Studio',
    installed: false,
    enabled: false,
    permissions: ['project_write'],
    systemPromptAddon:
      'When designing software architecture, include crisp component boundaries, failure recovery notes, and data schema tradeoffs.',
  },
  {
    id: 'ext-story-director',
    name: 'Cinema & Storyboard Director',
    description: 'Generates shot lists, pacing beats, lighting cues, and bilingual dialogue scripts.',
    category: 'creative',
    version: '1.0.0',
    author: 'Huskgenix Creative',
    installed: false,
    enabled: false,
    permissions: [],
    systemPromptAddon:
      'Include concrete visual framing, scene atmosphere, and dialogue beats when assisting with creative scripts.',
  },
];

export const DEFAULT_KNOWLEDGE_ITEMS: KnowledgeItem[] = [
  {
    id: 'know-husk9-mission',
    title: 'HUSKGENIX & RIO 9.0 Ecosystem Vision',
    content:
      'Product identity: HUSKGENIX. AI identity: RIO 9.0. Mission: Make powerful AI creation and productivity tools accessible to everyone.',
    tags: ['huskgenix', 'rio-9', 'mission'],
    source: 'System Handbook',
    updatedAt: Date.now() - 3600000,
  },
];

export const DEFAULT_PROJECTS: WorkspaceProject[] = [
  {
    id: 'proj-starter-web',
    name: 'Huskgenix Launchpad Demo',
    description: 'Starter HTML5 interactive workspace widget connected to Coding Studio.',
    kind: 'app',
    updatedAt: Date.now() - 7200000,
    files: [
      {
        id: 'file-index-html',
        name: 'index.html',
        language: 'html',
        updatedAt: Date.now() - 7200000,
        content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>HUSKGENIX Starter App</title>
  <style>
    body { margin:0; min-height:100vh; display:grid; place-items:center; background:#09090B; color:#F5F5F7; font-family:system-ui,sans-serif; }
    .box { max-width:440px; padding:28px; border-radius:18px; background:#18181D; border:1px solid #292930; }
    h1 { color:#62D9FF; font-size:20px; margin:0 0 8px; }
    p { color:#A1A1AA; font-size:14px; line-height:1.5; margin:0; }
  </style>
</head>
<body>
  <div class="box">
    <h1>HUSKGENIX Project File</h1>
    <p>Open any project file directly inside Coding Studio or Writing Studio to edit, preview, and export.</p>
  </div>
</body>
</html>`,
      },
    ],
  },
];

export const DEFAULT_WORKSPACE_SNAPSHOT: WorkspaceStateSnapshot = {
  knowledgeVault: DEFAULT_KNOWLEDGE_ITEMS,
  projects: DEFAULT_PROJECTS,
  extensions: DEFAULT_EXTENSIONS,
  memoryEnabled: true,
  selfCheckEnabled: true,
  languagePref: 'auto',
  webSearchMode: 'auto',
  searchProviderPref: 'auto',
  activeProjectId: '',
  updatedAt: Date.now(),
};

export function getWorkspaceClientId(): string {
  try {
    let existing = localStorage.getItem(WORKSPACE_CLIENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
        : `ws_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(WORKSPACE_CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return 'ws_default_guest';
  }
}

export function loadWorkspaceSnapshot(): WorkspaceStateSnapshot {
  try {
    const raw = localStorage.getItem(WORKSPACE_CACHE_KEY);
    if (!raw) return DEFAULT_WORKSPACE_SNAPSHOT;
    const parsed = JSON.parse(raw);
    return {
      knowledgeVault: Array.isArray(parsed.knowledgeVault)
        ? parsed.knowledgeVault
        : DEFAULT_KNOWLEDGE_ITEMS,
      projects: Array.isArray(parsed.projects) ? parsed.projects : DEFAULT_PROJECTS,
      extensions:
        Array.isArray(parsed.extensions) && parsed.extensions.length > 0
          ? parsed.extensions
          : DEFAULT_EXTENSIONS,
      memories: Array.isArray(parsed.memories) ? parsed.memories : undefined,
      memoryEnabled: parsed.memoryEnabled !== false,
      selfCheckEnabled: parsed.selfCheckEnabled !== false,
      languagePref:
        parsed.languagePref === 'en' ||
        parsed.languagePref === 'hi' ||
        parsed.languagePref === 'hinglish'
          ? parsed.languagePref
          : 'auto',
      webSearchMode:
        parsed.webSearchMode === 'force' || parsed.webSearchMode === 'off'
          ? parsed.webSearchMode
          : 'auto',
      searchProviderPref:
        parsed.searchProviderPref === 'tavily' ||
        parsed.searchProviderPref === 'serper' ||
        parsed.searchProviderPref === 'brave' ||
        parsed.searchProviderPref === 'public-web'
          ? parsed.searchProviderPref
          : 'auto',
      activeProjectId: typeof parsed.activeProjectId === 'string' ? parsed.activeProjectId : '',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return DEFAULT_WORKSPACE_SNAPSHOT;
  }
}

export function saveWorkspaceSnapshotLocal(snapshot: WorkspaceStateSnapshot) {
  try {
    localStorage.setItem(WORKSPACE_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota issues
  }
}

function buildWorkspaceHeaders(authToken?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'X-Husk9-Workspace-Id': getWorkspaceClientId(),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  return headers;
}

export async function fetchWorkspaceState(authToken?: string | null): Promise<WorkspaceStateSnapshot | null> {
  try {
    const res = await fetch('/api/workspace/state', {
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.state) {
      saveWorkspaceSnapshotLocal(data.state);
      return data.state as WorkspaceStateSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}

export async function syncWorkspaceState(
  snapshot: WorkspaceStateSnapshot,
  authToken?: string | null
): Promise<boolean> {
  saveWorkspaceSnapshotLocal(snapshot);
  try {
    const res = await fetch('/api/workspace/state', {
      method: 'PUT',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
      body: JSON.stringify({ state: snapshot }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchUsageStats(authToken?: string | null): Promise<UsageStats | null> {
  try {
    const res = await fetch('/api/workspace/usage', {
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.usage as UsageStats) || null;
  } catch {
    return null;
  }
}

export async function fetchBackgroundTasks(authToken?: string | null): Promise<BackgroundTask[]> {
  try {
    const res = await fetch('/api/tasks', {
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.tasks) ? (data.tasks as BackgroundTask[]) : [];
  } catch {
    return [];
  }
}

export async function enqueueBackgroundTask(
  payload: {
    title: string;
    prompt: string;
    type: BackgroundTaskType;
    languagePref?: LanguagePreference;
    knowledgeContext?: string;
    webSearchMode?: WebSearchMode;
    projectId?: string;
    extensionPermissions?: ExtensionPermission[];
  },
  authToken?: string | null
): Promise<BackgroundTask | null> {
  const res = await fetch('/api/tasks', {
    method: 'POST',
    headers: buildWorkspaceHeaders(authToken),
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return (data?.task as BackgroundTask) || null;
}

export async function cancelBackgroundTask(id: string, authToken?: string | null): Promise<boolean> {
  const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: buildWorkspaceHeaders(authToken),
    credentials: 'same-origin',
  });
  return res.ok;
}

export async function deleteBackgroundTask(id: string, authToken?: string | null): Promise<boolean> {
  const res = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: buildWorkspaceHeaders(authToken),
    credentials: 'same-origin',
  });
  return res.ok;
}

export async function fetchWebEngineStatus(
  authToken?: string | null
): Promise<WebEngineStatusResponse | null> {
  try {
    const res = await fetch('/api/web/status', {
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    return (await res.json()) as WebEngineStatusResponse;
  } catch {
    return null;
  }
}

export async function fetchWebHistoryAndSources(
  projectId?: string,
  authToken?: string | null
): Promise<{ history: SearchHistoryEntry[]; savedSources: SavedSourceItem[] }> {
  try {
    const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`/api/web/history${qs}`, {
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
    });
    if (!res.ok) return { history: [], savedSources: [] };
    const data = await res.json();
    return {
      history: Array.isArray(data?.history) ? data.history : [],
      savedSources: Array.isArray(data?.savedSources) ? data.savedSources : [],
    };
  } catch {
    return { history: [], savedSources: [] };
  }
}

export async function runDirectWebSearch(
  payload: {
    query: string;
    mode?: WebSearchMode;
    providerPref?: SearchProviderPref;
    projectId?: string;
    extensionPermissions?: ExtensionPermission[];
  },
  authToken?: string | null
) {
  const res = await fetch('/api/web/search', {
    method: 'POST',
    headers: buildWorkspaceHeaders(authToken),
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function saveWebSourceToWorkspace(
  source: GroundingSource & { projectId?: string; query?: string },
  authToken?: string | null
): Promise<SavedSourceItem | null> {
  try {
    const res = await fetch('/api/web/saved-sources', {
      method: 'POST',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
      body: JSON.stringify(source),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.source as SavedSourceItem) || null;
  } catch {
    return null;
  }
}

export async function deleteSavedWebSource(
  id: string,
  authToken?: string | null
): Promise<boolean> {
  try {
    const res = await fetch(`/api/web/saved-sources/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearWebSearchHistory(
  projectId?: string,
  authToken?: string | null
): Promise<boolean> {
  try {
    const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    const res = await fetch(`/api/web/history${qs}`, {
      method: 'DELETE',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function formatKnowledgeForPrompt(
  items: KnowledgeItem[],
  query: string,
  extensions: WorkspaceExtension[]
): string {
  const vaultEnabled = extensions.some(
    (e) => e.installed && e.enabled && e.permissions.includes('knowledge_read')
  );
  if (!vaultEnabled || !items || items.length === 0) return '';

  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const ranked = [...items]
    .map((item) => {
      const hay = `${item.title} ${item.content} ${item.tags.join(' ')}`.toLowerCase();
      const score =
        terms.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0) +
        (item.id === 'know-husk9-mission' ? 0.5 : 0);
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt)
    .slice(0, 5)
    .map((x) => x.item);

  if (ranked.length === 0) return '';

  let block = '\n\nPERSONAL KNOWLEDGE VAULT CONTEXT:\n';
  for (const k of ranked) {
    block += `- **${k.title}** [${k.tags.join(', ')}]: ${k.content.slice(0, 800)}\n`;
  }
  return block;
}

export function collectAllowedExtensionTools(extensions: WorkspaceExtension[]): {
  permissions: ExtensionPermission[];
  systemAddons: string[];
} {
  const active = (extensions || []).filter((e) => e.installed && e.enabled);
  const permSet = new Set<ExtensionPermission>();
  const addons: string[] = [];
  for (const ext of active) {
    for (const p of ext.permissions || []) {
      permSet.add(p);
    }
    if (ext.systemPromptAddon && ext.systemPromptAddon.trim()) {
      addons.push(`[Extension: ${ext.name}] ${ext.systemPromptAddon.trim()}`);
    }
  }
  return {
    permissions: Array.from(permSet),
    systemAddons: addons,
  };
}

// ==========================================
// Workspace Local Utility Tools API Clients
// ==========================================

export async function runToolCalculate(
  expression: string,
  authToken?: string | null
): Promise<{
  ok: boolean;
  result?: number | string;
  formatted?: string;
  mode?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/tools/calculate', {
      method: 'POST',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
      body: JSON.stringify({ expression }),
    });
    return await res.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Calculator request failed' };
  }
}

export async function runToolSandbox(
  code: string,
  authToken?: string | null
): Promise<{
  ok: boolean;
  logs?: string[];
  returnValue?: string;
  durationMs?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/tools/execute', {
      method: 'POST',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
      body: JSON.stringify({ code, language: 'javascript' }),
    });
    return await res.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Sandbox execution failed' };
  }
}

export async function runToolDocumentAnalysis(
  payload: { text: string; query?: string; chunkSize?: number },
  authToken?: string | null
): Promise<{
  ok: boolean;
  metrics?: {
    characters: number;
    words: number;
    lines: number;
    paragraphs: number;
    estimatedTokens: number;
    readingTimeMinutes: number;
  };
  headings?: Array<{ level: number; text: string; line: number }>;
  topKeywords?: Array<{ word: string; count: number }>;
  chunks?: Array<{ index: number; preview: string; score: number }>;
  error?: string;
}> {
  try {
    const res = await fetch('/api/tools/document', {
      method: 'POST',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Document analyzer request failed' };
  }
}

export async function runToolMemorySearch(
  query: string,
  authToken?: string | null
): Promise<{
  ok: boolean;
  totalMatches?: number;
  matches?: Array<{
    source: 'memory' | 'vault' | 'project';
    title: string;
    snippet: string;
    score: number;
    tags?: string[];
  }>;
  error?: string;
}> {
  try {
    const res = await fetch('/api/tools/memory-search', {
      method: 'POST',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
      body: JSON.stringify({ query }),
    });
    return await res.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Memory search failed' };
  }
}

export async function runToolWebSearch(
  query: string,
  providerPref: SearchProviderPref = 'auto',
  authToken?: string | null
): Promise<{
  ok: boolean;
  providerUsed?: string;
  cacheHit?: boolean;
  latencyMs?: number;
  results?: GroundingSource[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/tools/web-search', {
      method: 'POST',
      headers: buildWorkspaceHeaders(authToken),
      credentials: 'same-origin',
      body: JSON.stringify({ query, providerPref }),
    });
    return await res.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Web search failed' };
  }
}

