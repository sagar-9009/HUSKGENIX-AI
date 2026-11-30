import React, { useState } from 'react';
import { GroundingSource } from '../types';
import {
  runToolCalculate,
  runToolDocumentAnalysis,
  runToolMemorySearch,
  runToolSandbox,
  runToolWebSearch,
} from '../utils/workspaceStorage';
import {
  Calculator,
  Terminal,
  FileText,
  Database,
  Globe,
  Play,
  ExternalLink,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

interface IndependentToolsPanelProps {
  authToken?: string | null;
  onSendToChat?: (title: string, content: string) => void;
}

export const IndependentToolsPanel: React.FC<IndependentToolsPanelProps> = ({
  authToken,
  onSendToChat,
}) => {
  // 1. Safe Math & Unit Calculator
  const [calcExpr, setCalcExpr] = useState('(128 * 0.75) + sqrt(144) / 2');
  const [calcResult, setCalcResult] = useState<{
    ok: boolean;
    formatted?: string;
    mode?: string;
    error?: string;
  } | null>(null);
  const [calcBusy, setCalcBusy] = useState(false);

  // 2. Isolated JS Sandbox
  const [sandboxCode, setSandboxCode] = useState(
    `const prices = [19.5, 42.0, 15.25];\nconst total = prices.reduce((a, b) => a + b, 0);\nconsole.log('Items:', prices.length, 'Total:', total.toFixed(2));\ntotal * 1.08;`
  );
  const [sandboxResult, setSandboxResult] = useState<{
    ok: boolean;
    logs?: string[];
    returnValue?: string;
    durationMs?: number;
    error?: string;
  } | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState(false);

  // 3. Deterministic Document Analyzer
  const [docText, setDocText] = useState(
    `# HUSKGENIX Architecture Overview\n\nRIO 9.0 coordinates intelligent workflows across the workspace.\n\n## Local Tools\nCalculator, isolated code sandbox, Smart Memory index search, and keyless web retrieval run locally.`
  );
  const [docQuery, setDocQuery] = useState('workspace sandbox');
  const [docResult, setDocResult] = useState<{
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
  } | null>(null);
  const [docBusy, setDocBusy] = useState(false);

  // 4. Local Memory, Vault & Project Search
  const [memQuery, setMemQuery] = useState('');
  const [memResult, setMemResult] = useState<{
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
  } | null>(null);
  const [memBusy, setMemBusy] = useState(false);

  // 5. Keyless Public Web Search
  const [webQuery, setWebQuery] = useState('');
  const [webResult, setWebResult] = useState<{
    ok: boolean;
    providerUsed?: string;
    latencyMs?: number;
    results?: GroundingSource[];
    error?: string;
  } | null>(null);
  const [webBusy, setWebBusy] = useState(false);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calcExpr.trim() || calcBusy) return;
    setCalcBusy(true);
    try {
      setCalcResult(await runToolCalculate(calcExpr.trim(), authToken));
    } finally {
      setCalcBusy(false);
    }
  };

  const handleExecuteSandbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sandboxCode.trim() || sandboxBusy) return;
    setSandboxBusy(true);
    try {
      setSandboxResult(await runToolSandbox(sandboxCode, authToken));
    } finally {
      setSandboxBusy(false);
    }
  };

  const handleAnalyzeDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docText.trim() || docBusy) return;
    setDocBusy(true);
    try {
      setDocResult(
        await runToolDocumentAnalysis(
          { text: docText, query: docQuery.trim() || undefined },
          authToken
        )
      );
    } finally {
      setDocBusy(false);
    }
  };

  const handleMemorySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memQuery.trim() || memBusy) return;
    setMemBusy(true);
    try {
      setMemResult(await runToolMemorySearch(memQuery.trim(), authToken));
    } finally {
      setMemBusy(false);
    }
  };

  const handleWebSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webQuery.trim() || webBusy) return;
    setWebBusy(true);
    try {
      setWebResult(await runToolWebSearch(webQuery.trim(), 'auto', authToken));
    } finally {
      setWebBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Workspace Utility Suite</span>
          </h3>
          <p className="text-xs text-[var(--husk-text-muted)] mt-0.5">
            Every tool below executes locally on the HUSKGENIX server for fast deterministic calculations, code verification, and search.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Safe Math & Unit Calculator */}
        <form
          onSubmit={handleCalculate}
          className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3"
        >
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
            <h4 className="text-xs font-bold">Deterministic Math &amp; Unit Converter</h4>
          </div>
          <p className="text-[11px] text-[var(--husk-text-muted)]">
            Supports arithmetic, <code className="font-mono">sqrt()</code>, <code className="font-mono">pow()</code>, constants (<code className="font-mono">pi</code>, <code className="font-mono">e</code>), and units like <code className="font-mono">100 km to mi</code> or <code className="font-mono">72 f to c</code>.
          </p>
          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <input
              type="text"
              value={calcExpr}
              onChange={(e) => setCalcExpr(e.target.value)}
              placeholder="e.g. (250 * 1.18) + sqrt(81) or 50 gb to mb"
              className="flex-1 min-w-0 bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs font-mono outline-none"
            />
            <button
              type="submit"
              disabled={calcBusy}
              className="husk-btn-primary px-3.5 py-2 rounded-xl text-xs whitespace-nowrap"
            >
              {calcBusy ? 'Computing...' : 'Compute'}
            </button>
          </div>
          {calcResult && (
            <div
              className={`p-3 rounded-xl border text-xs font-mono ${
                calcResult.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {calcResult.ok
                ? `Result (${calcResult.mode}): ${calcResult.formatted}`
                : calcResult.error}
            </div>
          )}
        </form>

        {/* 2. Isolated JS Code Sandbox */}
        <form
          onSubmit={handleExecuteSandbox}
          className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
              <h4 className="text-xs font-bold">Isolated JavaScript Sandbox (400ms Timeout)</h4>
            </div>
            <button
              type="submit"
              disabled={sandboxBusy}
              className="husk-btn-primary px-3 py-1.5 rounded-xl text-xs flex items-center gap-1"
            >
              {sandboxBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
              <span>Run Code</span>
            </button>
          </div>
          <textarea
            rows={4}
            value={sandboxCode}
            onChange={(e) => setSandboxCode(e.target.value)}
            className="w-full bg-[var(--husk-surface-2)] p-3 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs font-mono outline-none resize-none"
          />
          {sandboxResult && (
            <div
              className={`p-3 rounded-xl border text-xs font-mono space-y-1 ${
                sandboxResult.ok
                  ? 'bg-[var(--husk-surface-2)] border-[#438BFF]/30'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {sandboxResult.ok ? (
                <>
                  <div className="text-[11px] text-emerald-400">
                    Executed cleanly ({sandboxResult.durationMs}ms) · Return: {sandboxResult.returnValue}
                  </div>
                  {sandboxResult.logs && sandboxResult.logs.length > 0 && (
                    <pre className="text-[11px] text-[var(--husk-text-secondary)] whitespace-pre-wrap">
                      {sandboxResult.logs.join('\n')}
                    </pre>
                  )}
                </>
              ) : (
                <div>{sandboxResult.error}</div>
              )}
            </div>
          )}
        </form>

        {/* 3. Deterministic Document Analyzer */}
        <form
          onSubmit={handleAnalyzeDoc}
          className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
              <h4 className="text-xs font-bold">Deterministic Document &amp; Chunk Analyzer</h4>
            </div>
            <button type="submit" disabled={docBusy} className="husk-btn-primary px-3 py-1.5 rounded-xl text-xs">
              {docBusy ? 'Analyzing...' : 'Analyze Text'}
            </button>
          </div>
          <textarea
            rows={4}
            value={docText}
            onChange={(e) => setDocText(e.target.value)}
            placeholder="Paste markdown, logs, notes, or specification text..."
            className="w-full bg-[var(--husk-surface-2)] p-3 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none resize-none"
          />
          <input
            type="text"
            value={docQuery}
            onChange={(e) => setDocQuery(e.target.value)}
            placeholder="Optional search query to rank relevant chunks..."
            className="w-full bg-[var(--husk-surface-2)] px-3 py-1.5 rounded-xl border border-[var(--husk-border)] text-xs outline-none"
          />
          {docResult?.ok && docResult.metrics && (
            <div className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2 text-xs">
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div>Words: <strong>{docResult.metrics.words}</strong></div>
                <div>~Tokens: <strong>{docResult.metrics.estimatedTokens}</strong></div>
                <div>Read: <strong>{docResult.metrics.readingTimeMinutes} min</strong></div>
              </div>
              {docResult.topKeywords && docResult.topKeywords.length > 0 && (
                <div className="text-[11px] text-[var(--husk-text-muted)]">
                  Top terms:{' '}
                  {docResult.topKeywords.slice(0, 6).map((k) => `${k.word} (${k.count})`).join(', ')}
                </div>
              )}
              {docResult.chunks && docResult.chunks.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-[var(--husk-border)]">
                  <div className="text-[11px] font-semibold text-[#2563EB] dark:text-[#62D9FF]">
                    Top Matched Chunk (score {docResult.chunks[0].score}):
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-secondary)] line-clamp-2">
                    {docResult.chunks[0].preview}
                  </p>
                </div>
              )}
            </div>
          )}
        </form>

        {/* 4. Local Memory, Vault & Project Search + 5. Keyless Web Search */}
        <div className="space-y-5">
          <form
            onSubmit={handleMemorySearch}
            className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3"
          >
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
              <h4 className="text-xs font-bold">Local Memory, Vault &amp; Project Search</h4>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={memQuery}
                onChange={(e) => setMemQuery(e.target.value)}
                placeholder="Search saved memories, Knowledge Vault notes, and project files..."
                className="flex-1 min-w-0 bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
              />
              <button
                type="submit"
                disabled={memBusy || !memQuery.trim()}
                className="husk-btn-primary px-3.5 py-2 rounded-xl text-xs whitespace-nowrap"
              >
                {memBusy ? 'Searching...' : 'Search Local'}
              </button>
            </div>
            {memResult && (
              <div className="space-y-1.5 text-xs max-h-40 overflow-y-auto">
                {memResult.matches && memResult.matches.length > 0 ? (
                  memResult.matches.map((m, idx) => (
                    <div
                      key={`${m.title}-${idx}`}
                      className="p-2.5 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]"
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="truncate">{m.title}</span>
                        <span className="text-[10px] font-mono uppercase text-[#2563EB] dark:text-[#62D9FF]">{m.source}</span>
                      </div>
                      <p className="text-[11px] text-[var(--husk-text-muted)] line-clamp-2 mt-0.5">{m.snippet}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-[11px] text-[var(--husk-text-muted)]">
                    No matching local memory, vault note, or project file found.
                  </p>
                )}
              </div>
            )}
          </form>

          <form
            onSubmit={handleWebSearch}
            className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3"
          >
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
              <h4 className="text-xs font-bold">Keyless Web Intelligence Retrieval</h4>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                value={webQuery}
                onChange={(e) => setWebQuery(e.target.value)}
                placeholder="Query live web sources without AI API keys..."
                className="flex-1 min-w-0 bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
              />
              <button
                type="submit"
                disabled={webBusy || !webQuery.trim()}
                className="husk-btn-primary px-3.5 py-2 rounded-xl text-xs whitespace-nowrap"
              >
                {webBusy ? 'Fetching...' : 'Search Web'}
              </button>
            </div>
            {webResult && (
              <div className="space-y-1.5 text-xs max-h-48 overflow-y-auto">
                {webResult.ok && webResult.results && webResult.results.length > 0 ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--husk-text-muted)]">
                      <span>Provider: {webResult.providerUsed} ({webResult.latencyMs}ms)</span>
                      {onSendToChat && (
                        <button
                          type="button"
                          onClick={() =>
                            onSendToChat(
                              `Web Research: ${webQuery}`,
                              webResult.results!
                                .map((r, i) => `${i + 1}. **${r.title}** (${r.uri})\n${r.snippet || ''}`)
                                .join('\n\n')
                            )
                          }
                          className="text-[#2563EB] dark:text-[#62D9FF] hover:underline font-semibold"
                        >
                          Send sources to Chat
                        </button>
                      )}
                    </div>
                    {webResult.results.map((r, i) => (
                      <a
                        key={`${r.uri}-${i}`}
                        href={r.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block p-2 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] hover:border-[#438BFF]/45"
                      >
                        <div className="font-semibold flex items-center gap-1 text-[var(--husk-text)]">
                          <span className="truncate">{r.title || r.uri}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </div>
                        {r.snippet && (
                          <p className="text-[11px] text-[var(--husk-text-muted)] line-clamp-2 mt-0.5">{r.snippet}</p>
                        )}
                      </a>
                    ))}
                  </>
                ) : (
                  <p className="text-[11px] text-rose-400">
                    {webResult.error || 'No web results returned.'}
                  </p>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
