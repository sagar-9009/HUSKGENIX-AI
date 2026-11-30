import crypto from 'crypto';
import dns from 'node:dns';
import fs from 'fs';
import net from 'node:net';

export type WebSearchMode = 'auto' | 'force' | 'off';
export type SearchProviderPref = 'auto' | 'tavily' | 'serper' | 'brave' | 'public-web';

export interface WebSourceResult {
  title: string;
  uri: string;
  siteName?: string;
  snippet?: string;
  publishedDate?: string;
  provider?: string;
  score?: number;
  extractedText?: string;
}

export interface WebSearchStatusPayload {
  mode: WebSearchMode;
  executed: boolean;
  reason: string;
  providerUsed?: string;
  cacheHit?: boolean;
  queries?: string[];
  extractedPages?: number;
  error?: string;
  permissionBlocked?: boolean;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  mode: WebSearchMode;
  providerUsed: string;
  modelType?: string;
  agentId?: string;
  projectId?: string;
  resultCount: number;
  cacheHit: boolean;
  latencyMs: number;
  sources: WebSourceResult[];
  error?: string;
  createdAt: number;
}

export interface SavedSourceItem {
  id: string;
  title: string;
  uri: string;
  siteName?: string;
  snippet?: string;
  publishedDate?: string;
  projectId?: string;
  query?: string;
  savedAt: number;
}

export interface WebStoreData {
  history: SearchHistoryEntry[];
  savedSources: SavedSourceItem[];
}

export interface SearchDecision {
  executeSearch: boolean;
  mode: WebSearchMode;
  reason: string;
  cleanQuery: string;
  targetUrls: string[];
  permissionBlocked?: boolean;
}

export interface WebSearchExecutionResult {
  ok: boolean;
  query: string;
  providerUsed: string;
  cacheHit: boolean;
  latencyMs: number;
  results: WebSourceResult[];
  extractedPages: number;
  error?: string;
}

export interface ModelSearchCompatibility {
  modelId: string;
  displayName: string;
  underlyingModel: string;
  provider: string;
  configured: boolean;
  nativeSearchGrounding: boolean;
  externalUniversalWebEngine: boolean;
  supportedModes: WebSearchMode[];
  capabilitiesNote: string;
}

export interface AgentSearchCompatibility {
  agentId: string;
  agentName: string;
  role: string;
  connectedToUniversalWebEngine: boolean;
  autoSearchFocus: string;
}

export interface WebEngineMetrics {
  totalSearches: number;
  cacheHits: number;
  extractedPages: number;
  providerFailures: number;
  providerHits: Record<string, number>;
  lastError?: string;
}

export interface UniversalWebEngineDeps {
  ensureDataDir: () => void;
  getSafeDataPath: (filename: string) => string;
  runSerializedWrite: (task: () => Promise<void>) => Promise<void>;
  hasGeminiKey: boolean;
  hasOpenAiKey?: boolean;
  tavilyApiKey?: string;
  serperApiKey?: string;
  braveApiKey?: string;
  defaultProviderPref?: SearchProviderPref;
  customFetch?: typeof fetch;
  skipDnsLookupForTest?: boolean;
  cacheTtlMs?: number;
  rateLimitMaxPerMinute?: number;
}

export function normalizeSearchMode(raw: unknown, fallback: WebSearchMode = 'auto'): WebSearchMode {
  if (raw === 'force' || raw === 'off' || raw === 'auto') return raw;
  return fallback;
}

export function normalizeProviderPref(
  raw: unknown,
  fallback: SearchProviderPref = 'auto'
): SearchProviderPref {
  if (
    raw === 'auto' ||
    raw === 'tavily' ||
    raw === 'serper' ||
    raw === 'brave' ||
    raw === 'public-web'
  ) {
    return raw;
  }
  return fallback;
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : ' ';
    });
}

export function stripHtmlToText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;

  if (clean.startsWith('::ffff:')) {
    const mappedV4 = clean.slice(7);
    if (net.isIPv4(mappedV4)) return isPrivateOrReservedIp(mappedV4);
  }

  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) return true;
    return false;
  }

  return true;
}

export function isPermittedPublicWebUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
      return false;
    }
    if (net.isIP(host)) {
      return !isPrivateOrReservedIp(host);
    }
    if (!host.includes('.')) return false;
    return true;
  } catch {
    return false;
  }
}

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  const valid: string[] = [];
  for (const m of matches) {
    const cleaned = m.replace(/[.,;!?]+$/, '');
    if (isPermittedPublicWebUrl(cleaned) && !valid.includes(cleaned)) {
      valid.push(cleaned);
    }
  }
  return valid.slice(0, 3);
}

export function normalizeCanonicalUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    parsed.hostname = host;
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    parsed.pathname = path;
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

export function extractSiteName(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'web';
  }
}

const TEMPORAL_OR_WEB_INTENT_RE =
  /\b(latest|current|currently|today|yesterday|this week|this month|this year|202[4-9]|news|headline|breaking|live|price|cost|stock|market cap|weather|forecast|score|standings|release|version|changelog|update|roadmap|documentation|docs|sdk|api reference|npm|pypi|cve|vulnerability|election|who won|winner|president|ceo|founder|schedule|when did|when is|how much does|compare|best \w+ in|verify|source|citation|citations|look up|search the web|find online)\b/i;

const TIMELESS_PURE_PROMPT_RE =
  /^(?:what is \d+\s*[\+\-\*\/x]\s*\d+|calculate\b|solve\b|write a (?:poem|story|haiku|joke|sql|python|js|javascript|typescript|react|css|html)|explain photosynthesis|reverse a string|hello|hi|hey|how are you)\b/i;

export function decideWebSearch(opts: {
  query: string;
  mode?: WebSearchMode;
  agentRole?: string;
  extensionPermissions?: string[];
  enforcePermissions?: boolean;
}): SearchDecision {
  const mode = normalizeSearchMode(opts.mode, 'auto');
  const rawQuery = (opts.query || '').trim();
  const cleanQuery = rawQuery.replace(/\s+/g, ' ').slice(0, 400);
  const targetUrls = extractUrlsFromText(rawQuery);

  if (!cleanQuery && targetUrls.length === 0) {
    return {
      executeSearch: false,
      mode,
      reason: 'Empty query — web search skipped.',
      cleanQuery: '',
      targetUrls: [],
    };
  }

  if (mode === 'off') {
    return {
      executeSearch: false,
      mode: 'off',
      reason: 'Web search is OFF.',
      cleanQuery,
      targetUrls,
    };
  }

  // Enforce workspace extension permissions when explicitly tracked
  if (opts.enforcePermissions && Array.isArray(opts.extensionPermissions)) {
    const hasSearchPerm = opts.extensionPermissions.includes('web_search');
    if (!hasSearchPerm) {
      return {
        executeSearch: false,
        mode,
        reason: 'Blocked: enable "Live Web Search & Citations" permission in Workspace Extensions.',
        cleanQuery,
        targetUrls,
        permissionBlocked: true,
      };
    }
  }

  if (mode === 'force') {
    return {
      executeSearch: true,
      mode: 'force',
      reason: 'Forced live web search requested by user.',
      cleanQuery,
      targetUrls,
    };
  }

  // Auto mode heuristics
  if (targetUrls.length > 0) {
    return {
      executeSearch: true,
      mode: 'auto',
      reason: 'Auto search triggered by URL reference in prompt.',
      cleanQuery,
      targetUrls,
    };
  }

  if (opts.agentRole === 'rio-researcher') {
    return {
      executeSearch: true,
      mode: 'auto',
      reason: 'Auto search triggered for Rio Researcher verification.',
      cleanQuery,
      targetUrls,
    };
  }

  if (TEMPORAL_OR_WEB_INTENT_RE.test(cleanQuery)) {
    return {
      executeSearch: true,
      mode: 'auto',
      reason: 'Auto search triggered by real-time/freshness or documentation intent.',
      cleanQuery,
      targetUrls,
    };
  }

  if (
    (opts.agentRole === 'rio-analyst' || opts.agentRole === 'rio-coder') &&
    /\b(benchmark|framework|library|package|release|standard|spec|benchmark|trend|competitor)\b/i.test(
      cleanQuery
    )
  ) {
    return {
      executeSearch: true,
      mode: 'auto',
      reason: `Auto search triggered for ${opts.agentRole} technical lookup.`,
      cleanQuery,
      targetUrls,
    };
  }

  if (TIMELESS_PURE_PROMPT_RE.test(cleanQuery)) {
    return {
      executeSearch: false,
      mode: 'auto',
      reason: 'Auto mode skipped unnecessary search for timeless/creative prompt.',
      cleanQuery,
      targetUrls,
    };
  }

  return {
    executeSearch: false,
    mode: 'auto',
    reason: 'Auto mode answered directly from model knowledge without unnecessary web query.',
    cleanQuery,
    targetUrls,
  };
}

export function rankAndDedupeResults(query: string, items: WebSourceResult[], maxResults = 8): WebSourceResult[] {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f]+/)
    .filter((t) => t.length >= 3);

  const byUrl = new Map<string, WebSourceResult>();

  for (const item of items) {
    if (!item?.uri || !isPermittedPublicWebUrl(item.uri)) continue;
    const canonical = normalizeCanonicalUrl(item.uri);
    const title = decodeHtmlEntities(String(item.title || '').trim()).slice(0, 180) || extractSiteName(item.uri);
    const snippet = decodeHtmlEntities(String(item.snippet || '').trim()).slice(0, 380);
    const hay = `${title} ${snippet} ${item.uri}`.toLowerCase();
    const termHits = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
    const baseScore = typeof item.score === 'number' ? item.score : 0.4;
    const computedScore = Number(
      (baseScore + (terms.length > 0 ? termHits / terms.length : 0.2) + (snippet ? 0.15 : 0)).toFixed(3)
    );

    const existing = byUrl.get(canonical);
    if (!existing || computedScore > (existing.score || 0)) {
      byUrl.set(canonical, {
        title,
        uri: item.uri.trim(),
        siteName: item.siteName || extractSiteName(item.uri),
        snippet: snippet || undefined,
        publishedDate: item.publishedDate,
        provider: item.provider,
        score: computedScore,
        extractedText: item.extractedText,
      });
    }
  }

  return Array.from(byUrl.values())
    .sort((a, b) => (b.score || 0) - (a.score || 0))
    .slice(0, maxResults);
}

export function buildSearchContextBlock(query: string, results: WebSourceResult[], providerUsed: string): string {
  if (!results || results.length === 0) return '';

  const nowIso = new Date().toISOString().slice(0, 10);
  let block = `\n\n[HUSKGENIX UNIVERSAL WEB ENGINE · RETRIEVED SOURCES (${nowIso}) · Provider: ${providerUsed}]\n`;
  block += `Query: "${query}"\n`;
  block += `GROUNDING RULES:\n`;
  block += `- Use the verified sources below to ground facts, versions, and recent updates.\n`;
  block += `- Cite supporting facts inline with exact markdown links [Title](URL) using ONLY URLs listed below.\n`;
  block += `- NEVER invent URLs, dates, or quotes not present in retrieved sources. State clearly if sources are insufficient.\n\n`;

  results.forEach((src, i) => {
    block += `[${i + 1}] ${src.title}\n`;
    block += `URL: ${src.uri}\n`;
    if (src.siteName) block += `Website: ${src.siteName}\n`;
    if (src.publishedDate) block += `Date: ${src.publishedDate}\n`;
    if (src.snippet) block += `Summary: ${src.snippet}\n`;
    if (src.extractedText) block += `Extracted Excerpt: ${src.extractedText.slice(0, 1200)}\n`;
    block += '\n';
  });

  return block;
}

export function createUniversalWebEngine(deps: UniversalWebEngineDeps) {
  const fetcher = deps.customFetch || fetch;
  const cacheTtlMs = deps.cacheTtlMs ?? 10 * 60 * 1000;
  const rateLimitMax = deps.rateLimitMaxPerMinute ?? 40;
  const defaultPref = normalizeProviderPref(
    deps.defaultProviderPref || process.env.HUSK9_SEARCH_PROVIDER,
    'auto'
  );

  const searchCache = new Map<string, { expiresAt: number; payload: WebSearchExecutionResult }>();
  const rateWindows = new Map<string, number[]>();
  const metrics: WebEngineMetrics = {
    totalSearches: 0,
    cacheHits: 0,
    extractedPages: 0,
    providerFailures: 0,
    providerHits: {},
  };

  function getConfiguredProviders(): Array<{ id: Exclude<SearchProviderPref, 'auto'>; label: string; configured: boolean; requiresKey: boolean }> {
    const tavily = Boolean((deps.tavilyApiKey ?? process.env.TAVILY_API_KEY)?.trim());
    const serper = Boolean((deps.serperApiKey ?? process.env.SERPER_API_KEY)?.trim());
    const brave = Boolean((deps.braveApiKey ?? process.env.BRAVE_SEARCH_API_KEY)?.trim());
    return [
      { id: 'tavily', label: 'Tavily AI Search', configured: tavily, requiresKey: true },
      { id: 'serper', label: 'Serper Live Web Search', configured: serper, requiresKey: true },
      { id: 'brave', label: 'Brave Web Search', configured: brave, requiresKey: true },
      { id: 'public-web', label: 'DuckDuckGo + Wikipedia Web', configured: true, requiresKey: false },
    ];
  }

  function checkRateLimit(scope: string): boolean {
    const now = Date.now();
    const cutoff = now - 60_000;
    const prev = (rateWindows.get(scope) || []).filter((ts) => ts > cutoff);
    if (prev.length >= rateLimitMax) {
      rateWindows.set(scope, prev);
      return false;
    }
    prev.push(now);
    rateWindows.set(scope, prev);
    return true;
  }

  async function verifyPublicDns(rawUrl: string): Promise<boolean> {
    if (!isPermittedPublicWebUrl(rawUrl)) return false;
    if (deps.skipDnsLookupForTest) return true;
    try {
      const host = new URL(rawUrl).hostname;
      if (net.isIP(host)) return !isPrivateOrReservedIp(host);
      const looked = await dns.promises.lookup(host, { all: true });
      if (!looked || looked.length === 0) return false;
      return looked.every((entry) => !isPrivateOrReservedIp(entry.address));
    } catch {
      return false;
    }
  }

  async function extractWebPageContent(
    rawUrl: string,
    opts?: { signal?: AbortSignal }
  ): Promise<{ title?: string; publishedDate?: string; text: string } | null> {
    if (!isPermittedPublicWebUrl(rawUrl)) return null;
    const dnsOk = await verifyPublicDns(rawUrl);
    if (!dnsOk) return null;

    try {
      const res = await fetcher(rawUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'HUSKGENIX-Universal-Web-Engine/2.0',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        },
        signal: opts?.signal ?? AbortSignal.timeout(2000),
      });

      if (!res.ok) return null;
      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      if (!ctype.includes('text/html') && !ctype.includes('text/plain') && !ctype.includes('application/xhtml')) {
        return null;
      }

      const rawText = (await res.text()).slice(0, 600_000);
      const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()).slice(0, 180) : undefined;

      const dateMatch =
        rawText.match(/<meta[^>]+(?:property|name)=["'](?:article:published_time|pubdate|date|publishdate)["'][^>]+content=["']([^"']+)["']/i) ||
        rawText.match(/<time[^>]+datetime=["']([^"']+)["']/i);
      const publishedDate = dateMatch?.[1]?.slice(0, 32);

      const cleanText = ctype.includes('text/plain') ? rawText.trim() : stripHtmlToText(rawText);
      if (!cleanText || cleanText.length < 40) return null;
      metrics.extractedPages += 1;
      return {
        title,
        publishedDate,
        text: cleanText.slice(0, 2200),
      };
    } catch {
      return null;
    }
  }

  async function searchTavily(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSourceResult[]> {
    const key = (deps.tavilyApiKey ?? process.env.TAVILY_API_KEY)?.trim();
    if (!key) throw new Error('TAVILY_API_KEY is not configured');
    const res = await fetcher('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: key,
        query,
        search_depth: 'basic',
        max_results: maxResults,
        include_raw_content: false,
      }),
      signal: signal ?? AbortSignal.timeout(3500),
    });
    if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
    const data: any = await res.json();
    const list = Array.isArray(data?.results) ? data.results : [];
    return list.map((r: any) => ({
      title: String(r.title || ''),
      uri: String(r.url || ''),
      snippet: String(r.content || ''),
      publishedDate: typeof r.published_date === 'string' ? r.published_date.slice(0, 32) : undefined,
      provider: 'tavily',
      score: typeof r.score === 'number' ? r.score : 0.85,
    }));
  }

  async function searchSerper(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSourceResult[]> {
    const key = (deps.serperApiKey ?? process.env.SERPER_API_KEY)?.trim();
    if (!key) throw new Error('SERPER_API_KEY is not configured');
    const res = await fetcher('https://google.serper.dev/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': key,
      },
      body: JSON.stringify({ q: query, num: maxResults }),
      signal: signal ?? AbortSignal.timeout(3500),
    });
    if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
    const data: any = await res.json();
    const list = Array.isArray(data?.organic) ? data.organic : [];
    return list.map((r: any, idx: number) => ({
      title: String(r.title || ''),
      uri: String(r.link || ''),
      snippet: String(r.snippet || ''),
      publishedDate: typeof r.date === 'string' ? r.date.slice(0, 32) : undefined,
      provider: 'serper',
      score: Math.max(0.4, 0.92 - idx * 0.06),
    }));
  }

  async function searchBrave(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSourceResult[]> {
    const key = (deps.braveApiKey ?? process.env.BRAVE_SEARCH_API_KEY)?.trim();
    if (!key) throw new Error('BRAVE_SEARCH_API_KEY is not configured');
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
    const res = await fetcher(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': key,
      },
      signal: signal ?? AbortSignal.timeout(3500),
    });
    if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
    const data: any = await res.json();
    const list = Array.isArray(data?.web?.results) ? data.web.results : [];
    return list.map((r: any, idx: number) => ({
      title: String(r.title || ''),
      uri: String(r.url || ''),
      snippet: String(r.description || ''),
      publishedDate: typeof r.page_age === 'string' ? r.page_age.slice(0, 32) : undefined,
      provider: 'brave',
      score: Math.max(0.4, 0.9 - idx * 0.06),
    }));
  }

  async function searchPublicWeb(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSourceResult[]> {
    const collected: WebSourceResult[] = [];
    const errors: string[] = [];

    // 1. DuckDuckGo HTML Lite (real web search results without an API key)
    const ddgPromise = (async () => {
      try {
        const res = await fetcher(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; HUSKGENIX-WebEngine/2.0)',
            Accept: 'text/html',
          },
          signal: signal ?? AbortSignal.timeout(2200),
        });
        if (!res.ok) throw new Error(`DDG HTML HTTP ${res.status}`);
        const html = await res.text();
        const linkRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        const snippetRe = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

        const links: Array<{ uri: string; title: string }> = [];
        let m: RegExpExecArray | null;
        while ((m = linkRe.exec(html)) !== null && links.length < maxResults) {
          let href = decodeHtmlEntities(m[1]);
          if (href.startsWith('//')) href = `https:${href}`;
          if (href.includes('duckduckgo.com/l/?') || href.includes('uddg=')) {
            try {
              const u = new URL(href.startsWith('http') ? href : `https://duckduckgo.com${href}`);
              const realTarget = u.searchParams.get('uddg');
              if (realTarget) href = realTarget;
            } catch {
              // keep original
            }
          }
          const title = stripHtmlToText(m[2]);
          if (isPermittedPublicWebUrl(href)) {
            links.push({ uri: href, title });
          }
        }

        const snippets: string[] = [];
        let sm: RegExpExecArray | null;
        while ((sm = snippetRe.exec(html)) !== null && snippets.length < links.length) {
          snippets.push(stripHtmlToText(sm[1] || sm[2] || ''));
        }

        links.forEach((item, idx) => {
          collected.push({
            title: item.title,
            uri: item.uri,
            siteName: extractSiteName(item.uri),
            snippet: snippets[idx] || undefined,
            provider: 'duckduckgo',
            score: Math.max(0.45, 0.88 - idx * 0.06),
          });
        });
      } catch (err: any) {
        errors.push(`DDG: ${err?.message || 'failed'}`);
      }
    })();

    // 2. Wikipedia OpenSearch + Summary REST API (fast verified encyclopedic fallback)
    const wikiPromise = (async () => {
      try {
        const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query
        )}&srlimit=${Math.min(4, maxResults)}&format=json&origin=*`;
        const res = await fetcher(wikiUrl, {
          method: 'GET',
          headers: { Accept: 'application/json', 'User-Agent': 'HUSKGENIX-WebEngine/2.0' },
          signal: signal ?? AbortSignal.timeout(2200),
        });
        if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
        const data: any = await res.json();
        const searchList = Array.isArray(data?.query?.search) ? data.query.search : [];
        for (let i = 0; i < searchList.length; i++) {
          const item = searchList[i];
          const title = String(item.title || '').trim();
          if (!title) continue;
          const slug = encodeURIComponent(title.replace(/\s+/g, '_'));
          collected.push({
            title: `${title} — Wikipedia`,
            uri: `https://en.wikipedia.org/wiki/${slug}`,
            siteName: 'en.wikipedia.org',
            snippet: stripHtmlToText(String(item.snippet || '')),
            publishedDate: typeof item.timestamp === 'string' ? item.timestamp.slice(0, 10) : undefined,
            provider: 'wikipedia',
            score: Math.max(0.4, 0.8 - i * 0.07),
          });
        }
      } catch (err: any) {
        errors.push(`Wikipedia: ${err?.message || 'failed'}`);
      }
    })();

    await Promise.allSettled([ddgPromise, wikiPromise]);

    if (collected.length === 0 && errors.length > 0) {
      throw new Error(errors.join('; '));
    }

    return collected;
  }

  async function executeSearch(opts: {
    scope: string;
    query: string;
    mode?: WebSearchMode;
    providerPref?: SearchProviderPref;
    modelType?: string;
    agentId?: string;
    projectId?: string;
    maxResults?: number;
    extractTopPages?: boolean;
    targetUrls?: string[];
    signal?: AbortSignal;
    skipHistory?: boolean;
  }): Promise<WebSearchExecutionResult> {
    const start = Date.now();
    const cleanQuery = (opts.query || '').trim().replace(/\s+/g, ' ').slice(0, 400);
    const maxResults = Math.max(1, Math.min(10, opts.maxResults ?? 6));
    const providerPref = normalizeProviderPref(opts.providerPref, defaultPref);

    if (!cleanQuery && (!opts.targetUrls || opts.targetUrls.length === 0)) {
      return {
        ok: false,
        query: '',
        providerUsed: 'none',
        cacheHit: false,
        latencyMs: 0,
        results: [],
        extractedPages: 0,
        error: 'Search query cannot be empty.',
      };
    }

    const cacheKey = `${providerPref}::${cleanQuery.toLowerCase()}::${Boolean(opts.extractTopPages)}`;
    const cached = searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      metrics.totalSearches += 1;
      metrics.cacheHits += 1;
      const resultPayload: WebSearchExecutionResult = {
        ...cached.payload,
        cacheHit: true,
        latencyMs: Date.now() - start,
      };
      if (!opts.skipHistory) {
        void recordSearchHistory(opts.scope, {
          query: cleanQuery,
          mode: opts.mode || 'auto',
          providerUsed: `${resultPayload.providerUsed} (cache)`,
          modelType: opts.modelType,
          agentId: opts.agentId,
          projectId: opts.projectId,
          resultCount: resultPayload.results.length,
          cacheHit: true,
          latencyMs: resultPayload.latencyMs,
          sources: resultPayload.results,
        });
      }
      return resultPayload;
    }

    if (!checkRateLimit(opts.scope)) {
      return {
        ok: false,
        query: cleanQuery,
        providerUsed: 'rate-limiter',
        cacheHit: false,
        latencyMs: Date.now() - start,
        results: [],
        extractedPages: 0,
        error: `Search rate limit reached (${rateLimitMax} searches/min). Please wait a moment and try again.`,
      };
    }

    metrics.totalSearches += 1;

    const configured = getConfiguredProviders();
    const availableOrder: Array<Exclude<SearchProviderPref, 'auto'>> = [];

    if (providerPref !== 'auto') {
      const match = configured.find((p) => p.id === providerPref);
      if (match?.configured) availableOrder.push(match.id);
    }
    for (const p of configured) {
      if (p.configured && !availableOrder.includes(p.id)) {
        availableOrder.push(p.id);
      }
    }

    let rawResults: WebSourceResult[] = [];
    let providerUsed = 'public-web';
    const providerErrors: string[] = [];

    for (const pid of availableOrder) {
      if (opts.signal?.aborted) break;
      try {
        if (pid === 'tavily') rawResults = await searchTavily(cleanQuery, maxResults, opts.signal);
        else if (pid === 'serper') rawResults = await searchSerper(cleanQuery, maxResults, opts.signal);
        else if (pid === 'brave') rawResults = await searchBrave(cleanQuery, maxResults, opts.signal);
        else rawResults = await searchPublicWeb(cleanQuery, maxResults, opts.signal);

        if (rawResults.length > 0) {
          providerUsed = pid === 'public-web' ? rawResults[0]?.provider || 'public-web' : pid;
          break;
        }
      } catch (err: any) {
        metrics.providerFailures += 1;
        const msg = err?.message || String(err);
        providerErrors.push(`${pid}: ${msg}`);
        metrics.lastError = `${pid}: ${msg}`.slice(0, 180);
      }
    }

    // Optional direct URL content extraction for permitted target URLs or top 2 search hits
    let extractedPages = 0;
    const directUrls = (opts.targetUrls || []).filter(isPermittedPublicWebUrl).slice(0, 2);
    for (const u of directUrls) {
      if (opts.signal?.aborted) break;
      const ext = await extractWebPageContent(u, { signal: opts.signal });
      if (ext) {
        extractedPages += 1;
        rawResults.unshift({
          title: ext.title || extractSiteName(u),
          uri: u,
          siteName: extractSiteName(u),
          snippet: ext.text.slice(0, 240),
          publishedDate: ext.publishedDate,
          extractedText: ext.text,
          provider: 'url-extractor',
          score: 0.99,
        });
      }
    }

    const ranked = rankAndDedupeResults(cleanQuery, rawResults, maxResults);

    if (opts.extractTopPages && ranked.length > 0 && extractedPages < 2) {
      const topCandidates = ranked.filter((r) => !r.extractedText).slice(0, 2 - extractedPages);
      const extractions = await Promise.all(
        topCandidates.map(async (item) => ({
          item,
          ext: await extractWebPageContent(item.uri, { signal: opts.signal }),
        }))
      );
      for (const { item, ext } of extractions) {
        if (ext) {
          extractedPages += 1;
          item.extractedText = ext.text;
          if (!item.publishedDate && ext.publishedDate) item.publishedDate = ext.publishedDate;
          if (!item.snippet) item.snippet = ext.text.slice(0, 240);
        }
      }
    }

    const latencyMs = Date.now() - start;
    const ok = ranked.length > 0;
    const errorMsg = !ok ? providerErrors.join(' | ') || 'No matching live web sources were returned.' : undefined;

    if (ok) {
      metrics.providerHits[providerUsed] = (metrics.providerHits[providerUsed] || 0) + 1;
      if (searchCache.size >= 200) {
        const oldestKey = searchCache.keys().next().value;
        if (oldestKey) searchCache.delete(oldestKey);
      }
      searchCache.set(cacheKey, {
        expiresAt: Date.now() + cacheTtlMs,
        payload: {
          ok: true,
          query: cleanQuery,
          providerUsed,
          cacheHit: false,
          latencyMs,
          results: ranked,
          extractedPages,
        },
      });
    }

    if (!opts.skipHistory) {
      void recordSearchHistory(opts.scope, {
        query: cleanQuery,
        mode: opts.mode || 'auto',
        providerUsed: ok ? providerUsed : 'error',
        modelType: opts.modelType,
        agentId: opts.agentId,
        projectId: opts.projectId,
        resultCount: ranked.length,
        cacheHit: false,
        latencyMs,
        sources: ranked,
        error: errorMsg,
      });
    }

    return {
      ok,
      query: cleanQuery,
      providerUsed: ok ? providerUsed : providerErrors.length > 0 ? 'failed' : 'none',
      cacheHit: false,
      latencyMs,
      results: ranked,
      extractedPages,
      error: errorMsg,
    };
  }

  async function readWebStore(scope: string): Promise<WebStoreData> {
    deps.ensureDataDir();
    const filePath = deps.getSafeDataPath(`web_store_${scope}.json`);
    try {
      const raw = await fs.promises.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        history: Array.isArray(parsed?.history) ? parsed.history : [],
        savedSources: Array.isArray(parsed?.savedSources) ? parsed.savedSources : [],
      };
    } catch (err: any) {
      if (err?.code === 'ENOENT' || err instanceof SyntaxError) {
        return { history: [], savedSources: [] };
      }
      throw err;
    }
  }

  async function updateWebStore<T>(
    scope: string,
    mutator: (store: WebStoreData) => { changed: boolean; result: T }
  ): Promise<T> {
    let out!: T;
    await deps.runSerializedWrite(async () => {
      const store = await readWebStore(scope);
      const { changed, result } = mutator(store);
      out = result;
      if (changed) {
        deps.ensureDataDir();
        const filePath = deps.getSafeDataPath(`web_store_${scope}.json`);
        const tmpFile = `${filePath}.${crypto.randomUUID().slice(0, 8)}.tmp`;
        await fs.promises.writeFile(tmpFile, JSON.stringify(store, null, 2), { mode: 0o600 });
        await fs.promises.rename(tmpFile, filePath);
      }
    });
    return out;
  }

  async function recordSearchHistory(
    scope: string,
    entry: Omit<SearchHistoryEntry, 'id' | 'createdAt'>
  ): Promise<void> {
    try {
      await updateWebStore(scope, (store) => {
        const nextEntry: SearchHistoryEntry = {
          ...entry,
          id: `wh-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
          sources: entry.sources.slice(0, 6).map((s) => ({
            title: s.title,
            uri: s.uri,
            siteName: s.siteName,
            snippet: s.snippet,
            publishedDate: s.publishedDate,
            provider: s.provider,
          })),
          createdAt: Date.now(),
        };
        store.history = [nextEntry, ...store.history].slice(0, 150);
        return { changed: true, result: undefined };
      });
    } catch {
      // History errors never interrupt active requests
    }
  }

  async function saveSource(
    scope: string,
    payload: {
      title: string;
      uri: string;
      siteName?: string;
      snippet?: string;
      publishedDate?: string;
      projectId?: string;
      query?: string;
    }
  ): Promise<SavedSourceItem | null> {
    if (!isPermittedPublicWebUrl(payload.uri)) return null;
    return updateWebStore(scope, (store) => {
      const canonical = normalizeCanonicalUrl(payload.uri);
      const existing = store.savedSources.find((s) => normalizeCanonicalUrl(s.uri) === canonical);
      if (existing) {
        if (payload.projectId) {
          existing.projectId = payload.projectId;
          return { changed: true, result: existing };
        }
        return { changed: false, result: existing };
      }
      const item: SavedSourceItem = {
        id: `src-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
        title: String(payload.title || extractSiteName(payload.uri)).slice(0, 180),
        uri: payload.uri.trim(),
        siteName: payload.siteName || extractSiteName(payload.uri),
        snippet: payload.snippet?.slice(0, 380),
        publishedDate: payload.publishedDate,
        projectId: payload.projectId,
        query: payload.query?.slice(0, 200),
        savedAt: Date.now(),
      };
      store.savedSources = [item, ...store.savedSources].slice(0, 200);
      return { changed: true, result: item };
    });
  }

  async function deleteSavedSource(scope: string, sourceId: string): Promise<void> {
    await updateWebStore(scope, (store) => {
      const next = store.savedSources.filter((s) => s.id !== sourceId);
      const changed = next.length !== store.savedSources.length;
      store.savedSources = next;
      return { changed, result: undefined };
    });
  }

  async function clearHistory(scope: string, projectId?: string): Promise<void> {
    await updateWebStore(scope, (store) => {
      const next = projectId ? store.history.filter((h) => h.projectId !== projectId) : [];
      const changed = next.length !== store.history.length;
      store.history = next;
      return { changed, result: undefined };
    });
  }

  function getCompatibilityCatalog(): {
    models: ModelSearchCompatibility[];
    agents: AgentSearchCompatibility[];
  } {
    const geminiOk = deps.hasGeminiKey;
    const openAiOk = Boolean(deps.hasOpenAiKey ?? process.env.OPENAI_API_KEY?.trim());
    return {
      models: [
        {
          modelId: 'rio-ultra',
          displayName: 'RIO 9.0 Ultra',
          underlyingModel: 'rio-9-core',
          provider: 'RIO Cloud',
          configured: geminiOk,
          nativeSearchGrounding: true,
          externalUniversalWebEngine: true,
          supportedModes: ['auto', 'force', 'off'],
          capabilitiesNote: 'Hybrid Native Live Search Grounding + HUSKGENIX Universal Web Engine extraction',
        },
        {
          modelId: 'husk9-studio',
          displayName: 'Huskgenix AI Studio',
          underlyingModel: 'rio-9-core',
          provider: 'RIO Cloud',
          configured: geminiOk,
          nativeSearchGrounding: true,
          externalUniversalWebEngine: true,
          supportedModes: ['auto', 'force', 'off'],
          capabilitiesNote: 'Hybrid Native Live Search Grounding + Studio Universal Web Engine',
        },
        {
          modelId: 'rio-thinking',
          displayName: 'RIO 9.0 Thinking',
          underlyingModel: 'rio-9-core',
          provider: 'RIO Cloud',
          configured: geminiOk,
          nativeSearchGrounding: true,
          externalUniversalWebEngine: true,
          supportedModes: ['auto', 'force', 'off'],
          capabilitiesNote: 'Deep reasoning with Native Grounding + Universal Web Engine citations',
        },
        {
          modelId: 'rio-flash',
          displayName: 'RIO 9.0 Flash',
          underlyingModel: 'rio-9-flash',
          provider: 'RIO Cloud',
          configured: geminiOk,
          nativeSearchGrounding: true,
          externalUniversalWebEngine: true,
          supportedModes: ['auto', 'force', 'off'],
          capabilitiesNote: 'Fast multimodal inference with Native Grounding + Universal Web Engine',
        },
        {
          modelId: 'rio-1.0',
          displayName: 'Rio 1.0',
          underlyingModel: 'rio-9-flash',
          provider: 'RIO Cloud',
          configured: geminiOk,
          nativeSearchGrounding: true,
          externalUniversalWebEngine: true,
          supportedModes: ['auto', 'force', 'off'],
          capabilitiesNote: 'Classic assistant connected to Native Grounding + Universal Web Engine',
        },

      ],
      agents: [
        {
          agentId: 'rio-planner',
          agentName: 'Rio Planner',
          role: 'Task Decomposition & Routing',
          connectedToUniversalWebEngine: true,
          autoSearchFocus: 'Triggers on recent frameworks, tools, or current event timelines',
        },
        {
          agentId: 'rio-researcher',
          agentName: 'Rio Researcher',
          role: 'Live Search & Evidence Audit',
          connectedToUniversalWebEngine: true,
          autoSearchFocus: 'Always searches & extracts citations unless Web Search is Off',
        },
        {
          agentId: 'rio-coder',
          agentName: 'Rio Coder',
          role: 'Architecture & Production Code',
          connectedToUniversalWebEngine: true,
          autoSearchFocus: 'Searches current SDKs, APIs, versions, and documentation',
        },
        {
          agentId: 'rio-designer',
          agentName: 'Rio Designer',
          role: 'UX Flow & Visual System',
          connectedToUniversalWebEngine: true,
          autoSearchFocus: 'Searches modern UI patterns & accessibility specs when needed',
        },
        {
          agentId: 'rio-writer',
          agentName: 'Rio Writer',
          role: 'Editorial & Multilingual Prose',
          connectedToUniversalWebEngine: true,
          autoSearchFocus: 'Grounds factual articles, scripts, and briefs in retrieved links',
        },
        {
          agentId: 'rio-analyst',
          agentName: 'Rio Analyst',
          role: 'Metrics, Benchmarks & Risk',
          connectedToUniversalWebEngine: true,
          autoSearchFocus: 'Retrieves latest market data, benchmarks, and pricing figures',
        },
        {
          agentId: 'rio-9-verifier',
          agentName: 'RIO 9.0 Supervisor',
          role: 'Verification & Citation Audit',
          connectedToUniversalWebEngine: true,
          autoSearchFocus: 'Cross-checks citations and ensures zero unverified fabricated URLs',
        },
      ],
    };
  }

  return {
    decideWebSearch,
    executeSearch,
    extractWebPageContent,
    buildSearchContextBlock,
    getConfiguredProviders,
    getCompatibilityCatalog,
    getMetrics: (): WebEngineMetrics => ({ ...metrics, providerHits: { ...metrics.providerHits } }),
    readWebStore,
    saveSource,
    deleteSavedSource,
    clearHistory,
    clearCache: () => searchCache.clear(),
  };
}

export type UniversalWebEngine = ReturnType<typeof createUniversalWebEngine>;
