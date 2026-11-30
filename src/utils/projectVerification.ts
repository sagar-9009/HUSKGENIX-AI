import type {
  PlanFileAudit,
  PlanFilenameMismatch,
  ProjectBuildStatus,
  ProjectVerificationCheck,
  ProjectVerificationReport,
  RuntimeMeasurements,
} from '../types';

export interface ProjectFileLike {
  name: string;
  language?: string;
  content: string;
}

export interface SandboxExecutionLike {
  ok: boolean;
  totalDurationMs: number;
  checks: Array<{
    file: string;
    language: string;
    ok: boolean;
    logs: string[];
    durationMs: number;
    error?: string;
    skipped?: boolean;
  }>;
  summaryError?: string;
}

export interface PreviewRuntimeTelemetryPayload {
  bootDurationMs?: number;
  domChildCount?: number;
  bodyTextLength?: number;
  mountedRoot?: boolean;
  canvasCount?: number;
  canvasSized?: boolean;
  interactiveControlsCount?: number;
  measuredFps?: number;
  rafFramesSampled?: number;
  runtimeErrors: string[];
  consoleErrors: string[];
  failedResources?: string[];
  interactionSmokePassed?: boolean;
  interactionSmokeDetail?: string;
}

const KNOWN_LIBRARY_TOKENS = new Set([
  'node.js',
  'three.js',
  'react.js',
  'next.js',
  'vue.js',
  'nuxt.js',
  'chart.js',
  'p5.js',
  'matter.js',
  'cannon.js',
  'gsap.js',
  'd3.js',
  'pixi.js',
  'babylon.js',
  'express.js',
  'socket.io',
  'tailwind.css',
  'bootstrap.css',
  'three.min.js',
  'react.production.min.js',
  'babel.min.js',
  'e.g.',
  'i.e.',
  'etc.',
]);

const VALID_WORKSPACE_EXTENSIONS = new Set([
  'html',
  'htm',
  'css',
  'js',
  'mjs',
  'jsx',
  'ts',
  'tsx',
  'json',
  'svg',
  'md',
  'txt',
  'py',
  'sql',
]);

function normalizePathKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
}

function fileExt(name: string): string {
  const clean = normalizePathKey(name).toLowerCase();
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1) : '';
}

function fileBase(name: string): string {
  const clean = normalizePathKey(name);
  const slashIdx = clean.lastIndexOf('/');
  return slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;
}

function stemName(name: string): string {
  const base = fileBase(name).toLowerCase();
  const dotIdx = base.lastIndexOf('.');
  return dotIdx >= 0 ? base.slice(0, dotIdx) : base;
}

const SIMILAR_STEM_GROUPS: string[][] = [
  ['style', 'styles', 'main', 'index', 'app'],
  ['app', 'main', 'index', 'script', 'scripts', 'game', 'engine'],
  ['index', 'app', 'main'],
];

function areLikelyFilenameVariants(a: string, b: string): boolean {
  const extA = fileExt(a);
  const extB = fileExt(b);
  if (!extA || !extB) return false;
  const sameExtFamily =
    extA === extB ||
    ((extA === 'html' || extA === 'htm') && (extB === 'html' || extB === 'htm')) ||
    ((extA === 'js' || extA === 'mjs') && (extB === 'js' || extB === 'mjs')) ||
    ((extA === 'jsx' || extA === 'tsx') && (extB === 'jsx' || extB === 'tsx'));
  if (!sameExtFamily) return false;

  const baseA = fileBase(a).toLowerCase();
  const baseB = fileBase(b).toLowerCase();
  if (baseA === baseB) return true;

  const stemA = stemName(a);
  const stemB = stemName(b);
  if (stemA === stemB) return true;
  if (`${stemA}s` === stemB || `${stemB}s` === stemA) return true;

  for (const group of SIMILAR_STEM_GROUPS) {
    if (group.includes(stemA) && group.includes(stemB)) {
      return true;
    }
  }
  return false;
}

/**
 * Extracts explicit planned workspace filenames from a Rio Planner response.
 * Avoids false positives for library names (e.g. "Three.js", "Node.js") or URLs.
 */
export function extractPlannedFilesFromPlan(planText: string): string[] {
  if (!planText || typeof planText !== 'string') return [];

  const found: string[] = [];
  const seenLower = new Set<string>();

  const addCandidate = (raw: string, requireNonLibrary = true) => {
    const cleaned = normalizePathKey(
      raw
        .replace(/^[`'"(\[]+/, '')
        .replace(/[`'"\])},:;!?]+$/, '')
        .trim()
    );
    if (!cleaned || cleaned.length > 100) return;
    if (/^https?:\/\//i.test(cleaned) || cleaned.startsWith('www.')) return;
    if (/^\d+(\.\d+)+$/.test(cleaned)) return;
    const ext = fileExt(cleaned);
    if (!VALID_WORKSPACE_EXTENSIONS.has(ext)) return;

    const lower = cleaned.toLowerCase();
    const baseLower = fileBase(cleaned).toLowerCase();
    const hasDir = cleaned.includes('/');
    if (requireNonLibrary && !hasDir && KNOWN_LIBRARY_TOKENS.has(baseLower)) {
      return;
    }

    if (!seenLower.has(lower)) {
      seenLower.add(lower);
      found.push(cleaned);
    }
  };

  // 1. Structured "Planned Files:" line if emitted by Rio Planner
  const lines = planText.split(/\r?\n/);
  for (const line of lines) {
    const structured = line.match(/^(?:[-*]\s*)?(?:\*\*)?planned\s*files(?:\*\*)?\s*:\s*(.+)$/i);
    if (structured?.[1]) {
      const tokens = structured[1].split(/[,;]+/);
      for (const tok of tokens) {
        const match = tok.match(/([a-zA-Z0-9._/-]+\.[a-zA-Z0-9]{1,8})/);
        if (match?.[1]) {
          addCandidate(match[1], !tok.includes('`'));
        }
      }
    }
  }

  // 2. Backticked filenames like `index.html`, `src/app.js`
  const backtickRe = /`([a-zA-Z0-9._/-]+\.[a-zA-Z0-9]{1,8})`/g;
  let m: RegExpExecArray | null;
  while ((m = backtickRe.exec(planText)) !== null) {
    addCandidate(m[1], true);
  }

  // 3. Action-verb phrases & bullet items mentioning file names
  const contextualRe =
    /(?:^|\s|["'(])([a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9._-]+)*\.(?:html|htm|css|js|mjs|jsx|ts|tsx|json|svg|md|py|sql))\b/gi;
  while ((m = contextualRe.exec(planText)) !== null) {
    const idx = m.index;
    const prefix = planText.slice(Math.max(0, idx - 24), idx).toLowerCase();
    if (prefix.includes('http://') || prefix.includes('https://') || prefix.includes('cdn')) {
      continue;
    }
    addCandidate(m[1], true);
  }

  return found;
}

/**
 * Compares planned filenames against generated workspace files,
 * identifying missing files, unexpected files, case discrepancies, and filename variants.
 */
export function auditPlanVsWorkspaceFiles(
  plannedFiles: string[],
  createdFiles: Array<{ name: string }>
): PlanFileAudit {
  const cleanPlanned = plannedFiles.map(normalizePathKey).filter(Boolean);
  const cleanCreated = createdFiles.map((f) => normalizePathKey(f.name)).filter(Boolean);

  const createdExactSet = new Set(cleanCreated);
  const createdLowerMap = new Map<string, string>();
  for (const c of cleanCreated) {
    createdLowerMap.set(c.toLowerCase(), c);
  }

  const missingFiles: string[] = [];
  const mismatchedNames: PlanFilenameMismatch[] = [];
  const matchedCreated = new Set<string>();

  for (const planned of cleanPlanned) {
    if (createdExactSet.has(planned)) {
      matchedCreated.add(planned);
      continue;
    }
    const caseMatch = createdLowerMap.get(planned.toLowerCase());
    if (caseMatch) {
      matchedCreated.add(caseMatch);
      mismatchedNames.push({
        planned,
        actual: caseMatch,
        reason: `Case mismatch: planned "${planned}" vs created "${caseMatch}"`,
      });
      continue;
    }

    // Look for unmatched created file with same basename or common variant (style.css vs styles.css)
    const variantCandidate = cleanCreated.find(
      (c) => !matchedCreated.has(c) && !cleanPlanned.includes(c) && areLikelyFilenameVariants(planned, c)
    );
    if (variantCandidate) {
      matchedCreated.add(variantCandidate);
      mismatchedNames.push({
        planned,
        actual: variantCandidate,
        reason: `Filename mismatch: planned "${planned}" vs created "${variantCandidate}"`,
      });
      missingFiles.push(planned);
      continue;
    }

    missingFiles.push(planned);
  }

  const unexpectedFiles = cleanCreated.filter(
    (c) =>
      !matchedCreated.has(c) &&
      !cleanPlanned.some((p) => p.toLowerCase() === c.toLowerCase())
  );

  const consistent = missingFiles.length === 0 && mismatchedNames.length === 0;

  return {
    plannedFiles: cleanPlanned,
    createdFiles: cleanCreated,
    missingFiles,
    unexpectedFiles,
    mismatchedNames,
    consistent,
  };
}

function resolveRelativeWorkspacePath(fromFile: string, refPath: string): string {
  const cleanRef = refPath.split('?')[0].split('#')[0].trim();
  const baseDir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  const rawParts = (baseDir ? `${baseDir}/${cleanRef}` : cleanRef).split('/');
  const resolved: string[] = [];
  for (const part of rawParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function isExternalUrl(ref: string): boolean {
  const trimmed = ref.trim();
  return (
    /^(?:https?:)?\/\//i.test(trimmed) ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('#')
  );
}

/**
 * Performs static code checks across workspace files:
 * - Workspace non-empty check
 * - Plan vs workspace existence & filename consistency
 * - Entry point verification
 * - Local HTML/CSS script/stylesheet reference resolution
 * - JS/JSX relative import & external CDN/importmap dependency verification
 * - Basic application initialization wiring check
 */
export function verifyProjectStaticIntegrity(
  files: ProjectFileLike[],
  plannedFiles: string[] = [],
  projectKind: 'app' | 'game' | 'writing' | 'research' | 'code' = 'app'
): {
  ok: boolean;
  planAudit: PlanFileAudit;
  staticChecks: ProjectVerificationCheck[];
  summaryError?: string;
} {
  const normalized = (Array.isArray(files) ? files : []).map((f) => ({
    name: normalizePathKey(f.name || 'untitled'),
    language: (f.language || '').toLowerCase(),
    content: String(f.content || ''),
  }));

  const planAudit = auditPlanVsWorkspaceFiles(plannedFiles, normalized);
  const staticChecks: ProjectVerificationCheck[] = [];

  // 1. Workspace non-empty check
  const emptyFiles = normalized.filter((f) => f.content.trim().length === 0).map((f) => f.name);
  if (normalized.length === 0) {
    staticChecks.push({
      id: 'workspace-nonempty',
      category: 'static',
      label: 'Workspace Files Present',
      status: 'failed',
      detail: 'No files exist in the workspace.',
    });
  } else if (emptyFiles.length > 0) {
    staticChecks.push({
      id: 'workspace-nonempty',
      category: 'static',
      label: 'Workspace Files Non-Empty',
      status: 'failed',
      detail: `Empty file(s) detected: ${emptyFiles.join(', ')}`,
    });
  } else {
    staticChecks.push({
      id: 'workspace-nonempty',
      category: 'static',
      label: 'Workspace Files Present',
      status: 'passed',
      detail: `${normalized.length} non-empty file(s) found (${normalized.map((f) => f.name).join(', ')}).`,
    });
  }

  // 2. Plan vs Workspace filename & existence check
  if (planAudit.plannedFiles.length === 0) {
    staticChecks.push({
      id: 'plan-files-exist',
      category: 'static',
      label: 'Plan vs Workspace File Audit',
      status: 'not_performed',
      detail: 'No implementation plan file list provided for cross-check.',
    });
  } else if (planAudit.consistent) {
    staticChecks.push({
      id: 'plan-files-exist',
      category: 'static',
      label: 'Plan vs Workspace File Audit',
      status: 'passed',
      detail: `All ${planAudit.plannedFiles.length} planned file(s) exist with matching filenames.`,
    });
  } else {
    const reasons: string[] = [];
    if (planAudit.missingFiles.length > 0) {
      reasons.push(`Missing planned file(s): ${planAudit.missingFiles.join(', ')}`);
    }
    if (planAudit.mismatchedNames.length > 0) {
      reasons.push(planAudit.mismatchedNames.map((m) => m.reason).join('; '));
    }
    staticChecks.push({
      id: 'plan-files-exist',
      category: 'static',
      label: 'Plan vs Workspace File Audit',
      status: 'failed',
      detail: reasons.join(' | '),
    });
  }

  // 3. Entry Point Check
  const htmlFiles = normalized.filter((f) => /\.(html?|svg)$/i.test(f.name) || f.language === 'html');
  const jsxFiles = normalized.filter((f) => /\.(jsx|tsx)$/i.test(f.name) || f.language === 'jsx' || f.language === 'tsx');
  const jsFiles = normalized.filter((f) => /\.(js|mjs|ts)$/i.test(f.name) || f.language === 'javascript' || f.language === 'typescript');
  const indexHtml = htmlFiles.find((f) => f.name.toLowerCase() === 'index.html') || htmlFiles[0];

  let entryOk = false;
  let entryDetail = '';
  if (projectKind === 'writing' || projectKind === 'research') {
    entryOk = normalized.length > 0;
    entryDetail = 'Document workspace does not require an HTML entry point.';
  } else if (indexHtml) {
    const hasBodyOrMarkup = /<(?:body|div|main|canvas|svg|h1|section|app|root)/i.test(indexHtml.content);
    if (hasBodyOrMarkup) {
      entryOk = true;
      entryDetail = `Entry point "${indexHtml.name}" present with valid document structure.`;
    } else {
      entryDetail = `Entry file "${indexHtml.name}" is missing body/root markup.`;
    }
  } else if (jsxFiles.length > 0) {
    const hasComponent = jsxFiles.some((f) =>
      /(?:export\s+default|function\s+App|const\s+App|ReactDOM\.(?:createRoot|render))/.test(f.content)
    );
    entryOk = hasComponent;
    entryDetail = hasComponent
      ? `React JSX entry component found (${jsxFiles[0].name}); preview bundler supplies HTML host.`
      : `JSX file(s) found (${jsxFiles.map((f) => f.name).join(', ')}) without an App component or default export.`;
  } else if (jsFiles.length > 0 && projectKind === 'code') {
    entryOk = true;
    entryDetail = `Code module entry "${jsFiles[0].name}" present.`;
  } else {
    entryDetail = 'Missing "index.html" or runnable entry component.';
  }

  staticChecks.push({
    id: 'entry-point',
    category: 'static',
    label: 'Entry Point & Root Structure',
    status: entryOk ? 'passed' : 'failed',
    detail: entryDetail,
  });

  // 4. Local HTML/CSS Reference Verification
  const exactFileMap = new Map(normalized.map((f) => [f.name, f]));
  const lowerFileMap = new Map(normalized.map((f) => [f.name.toLowerCase(), f]));
  const brokenRefs: string[] = [];

  for (const html of htmlFiles) {
    const refRegex = /<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)=["']([^"']+)["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = refRegex.exec(html.content)) !== null) {
      const fullTag = m[0];
      const rawRef = m[1].trim();
      if (!rawRef || isExternalUrl(rawRef)) continue;
      const isScript = /^<script\b/i.test(fullTag);
      const isStylesheet = /^<link\b/i.test(fullTag) && (/stylesheet/i.test(fullTag) || rawRef.toLowerCase().endsWith('.css'));
      if (!isScript && !isStylesheet) continue;

      const resolved = resolveRelativeWorkspacePath(html.name, rawRef);
      if (exactFileMap.has(resolved)) continue;

      const caseVariant = lowerFileMap.get(resolved.toLowerCase());
      if (caseVariant) {
        brokenRefs.push(
          `${html.name} references "${rawRef}" (case mismatch with workspace file "${caseVariant.name}")`
        );
        continue;
      }

      const similar = normalized.find((f) => areLikelyFilenameVariants(resolved, f.name));
      if (similar) {
        brokenRefs.push(
          `${html.name} references "${rawRef}" which does not exist (workspace has "${similar.name}")`
        );
      } else {
        brokenRefs.push(`${html.name} references missing local file "${rawRef}"`);
      }
    }
  }

  staticChecks.push({
    id: 'local-references',
    category: 'static',
    label: 'HTML Script & Stylesheet References',
    status: brokenRefs.length === 0 ? 'passed' : 'failed',
    detail:
      brokenRefs.length === 0
        ? 'All local <script src> and <link href> references resolve cleanly.'
        : brokenRefs.join('; '),
  });

  // 5. Imports & External Dependencies Check
  const allHtmlContent = htmlFiles.map((h) => h.content).join('\n');
  const hasThreeCdn = /three(?:\.min)?\.js/i.test(allHtmlContent) || /"three"\s*:/i.test(allHtmlContent);
  const hasTailwindCdn = /cdn\.tailwindcss\.com/i.test(allHtmlContent);
  const hasChartCdn = /chart(?:\.umd|\.min)?\.js/i.test(allHtmlContent);
  const hasReactInPreview = jsxFiles.length > 0 || /react(?:\.production|\.development)?\.min\.js/i.test(allHtmlContent);

  const importProblems: string[] = [];
  const codeFiles = [...jsFiles, ...jsxFiles];

  for (const cf of codeFiles) {
    const specifiers: string[] = [];
    const esImportRe = /^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm;
    const reqRe = /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = esImportRe.exec(cf.content)) !== null) specifiers.push(m[1]);
    while ((m = reqRe.exec(cf.content)) !== null) specifiers.push(m[1]);

    for (const spec of specifiers) {
      if (spec.startsWith('./') || spec.startsWith('../')) {
        const resolved = resolveRelativeWorkspacePath(cf.name, spec);
        const candidates = [
          resolved,
          `${resolved}.js`,
          `${resolved}.jsx`,
          `${resolved}.ts`,
          `${resolved}.tsx`,
          `${resolved}.css`,
          `${resolved}.json`,
          `${resolved}/index.js`,
        ];
        const exists = candidates.some((c) => lowerFileMap.has(c.toLowerCase()));
        if (!exists) {
          importProblems.push(`${cf.name} imports missing local module "${spec}"`);
        }
      } else {
        const pkg = spec.split('/')[0];
        const importMapMatch = new RegExp(`"${spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*:`).test(
          allHtmlContent
        );
        const supportedBare =
          importMapMatch ||
          ((pkg === 'react' || pkg === 'react-dom') && hasReactInPreview) ||
          (spec === 'three' && hasThreeCdn) ||
          (spec === 'chart.js' && hasChartCdn) ||
          (pkg === 'tailwindcss' && hasTailwindCdn);
        if (!supportedBare) {
          importProblems.push(
            `${cf.name} imports bare package "${spec}" without a matching CDN script or importmap in index.html`
          );
        }
      }
    }
  }

  staticChecks.push({
    id: 'imports-dependencies',
    category: 'static',
    label: 'Imports & Dependency Resolution',
    status: importProblems.length === 0 ? 'passed' : 'failed',
    detail:
      importProblems.length === 0
        ? 'All local imports and preview dependencies resolve without missing packages.'
        : importProblems.join('; '),
  });

  // 6. Application Initialization Wiring Check
  let initOk = true;
  let initDetail = 'Entry point and script/component initialization wiring detected.';
  if (projectKind === 'app' || projectKind === 'game') {
    const hasScriptInHtml = Boolean(
      indexHtml && /<script\b/i.test(indexHtml.content)
    );
    const hasStandaloneJsOrJsx = jsFiles.length > 0 || jsxFiles.length > 0;
    const hasInteractiveHtmlOnly = Boolean(
      indexHtml && /<(?:form|button|input|canvas|svg)\b/i.test(indexHtml.content)
    );
    if (!hasScriptInHtml && !hasStandaloneJsOrJsx && !hasInteractiveHtmlOnly) {
      initOk = false;
      initDetail = 'No <script>, JS/JSX logic, or interactive mount elements found.';
    } else if (codeFiles.length > 0) {
      const combinedCode = codeFiles.map((c) => c.content).join('\n');
      const hasMountOrExec =
        /(?:addEventListener|DOMContentLoaded|requestAnimationFrame|createRoot|ReactDOM\.render|document\.(?:getElementById|querySelector|createElement|body)|console\.log|window\.|export\s+default|function\s+App|const\s+App)/.test(
          combinedCode
        );
      if (!hasMountOrExec) {
        initOk = false;
        initDetail = 'JavaScript/JSX files appear to contain no DOM mount, event listener, or entry call.';
      }
    }
  }

  staticChecks.push({
    id: 'app-initialization',
    category: 'static',
    label: 'Application Initialization Wiring',
    status: initOk ? 'passed' : 'failed',
    detail: initDetail,
  });

  const failedStatic = staticChecks.filter((c) => c.status === 'failed');
  return {
    ok: failedStatic.length === 0,
    planAudit,
    staticChecks,
    summaryError:
      failedStatic.map((c) => `[${c.label}] ${c.detail}`).join('\n') || undefined,
  };
}

export function buildServerVerificationReport(opts: {
  files: ProjectFileLike[];
  plannedFiles?: string[];
  projectKind?: 'app' | 'game' | 'writing' | 'research' | 'code';
  staticResult: ReturnType<typeof verifyProjectStaticIntegrity>;
  sandboxResult: SandboxExecutionLike;
  repairPasses?: number;
  stageHistory?: ProjectVerificationReport['stageHistory'];
}): ProjectVerificationReport {
  const now = Date.now();
  const hasJsx = opts.files.some((f) => /\.(jsx|tsx)$/i.test(f.name) || f.language === 'jsx' || f.language === 'tsx');
  const hasCanvasOrGame =
    opts.projectKind === 'game' ||
    opts.files.some((f) => /<canvas|requestAnimationFrame|THREE\./i.test(f.content));

  const sandboxChecks: ProjectVerificationCheck[] = opts.sandboxResult.checks.map((c, idx) => {
    const isSkipped = Boolean(c.skipped);
    return {
      id: `sandbox-${idx}-${c.file}`,
      category: 'sandbox',
      label: `Node VM Sandbox: ${c.file}`,
      status: isSkipped ? 'not_performed' : c.ok ? 'passed' : 'failed',
      detail: c.error
        ? c.error
        : c.logs.length > 0
        ? c.logs[c.logs.length - 1]
        : isSkipped
        ? 'Skipped in Node VM (requires browser preview runtime).'
        : `Syntax & Node VM check passed (${c.durationMs}ms).`,
      durationMs: c.durationMs,
    };
  });

  const runtimeChecks: ProjectVerificationCheck[] = [
    {
      id: 'runtime-browser-boot',
      category: 'runtime',
      label: 'Live Preview Browser Execution & DOM Mount',
      status: 'not_performed',
      detail: 'Not yet executed in Live Preview iframe.',
    },
    {
      id: 'runtime-ui-controls',
      category: 'runtime',
      label: 'Interactive UI Controls & Handler Readiness',
      status: 'not_performed',
      detail: 'Not yet tested in Live Preview.',
    },
  ];

  if (hasCanvasOrGame) {
    runtimeChecks.push({
      id: 'runtime-canvas-graphics',
      category: 'runtime',
      label: 'Canvas / WebGL Initialization & Frame Loop',
      status: 'not_performed',
      detail: 'Not yet measured in Live Preview (no FPS or rendering claims verified yet).',
    });
  }

  const notPerformedChecks: string[] = [
    'Browser DOM render & initialization check (run in Live Preview)',
    'User-facing interactive controls & state update test (run in Live Preview)',
  ];
  if (hasJsx) {
    notPerformedChecks.push('Browser Babel/React JSX compilation & mount check (not run in Node VM)');
  }
  if (hasCanvasOrGame) {
    notPerformedChecks.push('Canvas / WebGL rendering & frame rate (FPS) measurement (not yet measured)');
    notPerformedChecks.push('Physics & full gameplay mechanics playtest (manual / live test required)');
  }

  const allPreRuntimeOk = opts.staticResult.ok && opts.sandboxResult.ok;
  const status: ProjectBuildStatus = allPreRuntimeOk ? 'Runtime Pending' : 'Failed';

  const history = [...(opts.stageHistory || [])];
  history.push({
    stage: status,
    at: now,
    detail: allPreRuntimeOk
      ? 'Static & Node VM sandbox checks passed; waiting for Live Preview runtime execution.'
      : opts.staticResult.summaryError || opts.sandboxResult.summaryError || 'Verification checks failed.',
  });

  return {
    status,
    stageHistory: history,
    planAudit: opts.staticResult.planAudit,
    staticChecks: opts.staticResult.staticChecks,
    sandboxChecks,
    runtimeChecks,
    notPerformedChecks,
    repairPasses: opts.repairPasses ?? 0,
    updatedAt: now,
  };
}

export function applyRuntimeTelemetryToReport(
  existingReport: ProjectVerificationReport | undefined,
  files: ProjectFileLike[],
  telemetry: PreviewRuntimeTelemetryPayload,
  projectKind: 'app' | 'game' | 'writing' | 'research' | 'code' = 'app'
): ProjectVerificationReport {
  const now = Date.now();
  const staticRes = verifyProjectStaticIntegrity(
    files,
    existingReport?.planAudit.plannedFiles || [],
    projectKind
  );

  const errorCount = (telemetry.runtimeErrors?.length || 0) + (telemetry.failedResources?.length || 0);
  const consoleErrorCount = telemetry.consoleErrors?.length || 0;
  const domMounted =
    Boolean(telemetry.mountedRoot) ||
    (typeof telemetry.bodyTextLength === 'number' && telemetry.bodyTextLength > 0) ||
    (typeof telemetry.canvasCount === 'number' && telemetry.canvasCount > 0 && Boolean(telemetry.canvasSized)) ||
    (typeof telemetry.domChildCount === 'number' && telemetry.domChildCount > 0);

  const hasCanvas =
    (typeof telemetry.canvasCount === 'number' && telemetry.canvasCount > 0) ||
    projectKind === 'game';

  const runtimeChecks: ProjectVerificationCheck[] = [
    {
      id: 'runtime-browser-boot',
      category: 'runtime',
      label: 'Live Preview Browser Execution & DOM Mount',
      status: errorCount === 0 && domMounted ? 'passed' : 'failed',
      detail:
        errorCount > 0
          ? `Captured ${errorCount} runtime/resource error(s): ${(telemetry.runtimeErrors[0] || telemetry.failedResources?.[0] || '').slice(0, 180)}`
          : domMounted
          ? `Mounted in Live Preview (${telemetry.domChildCount ?? 0} DOM node(s), ${telemetry.bodyTextLength ?? 0} text chars${typeof telemetry.bootDurationMs === 'number' ? `, ${telemetry.bootDurationMs}ms boot` : ''}).`
          : 'Preview loaded with empty DOM body / unmounted root.',
      durationMs: telemetry.bootDurationMs,
    },
    {
      id: 'runtime-console-errors',
      category: 'runtime',
      label: 'Console & Unhandled Rejection Audit',
      status: errorCount === 0 && consoleErrorCount === 0 ? 'passed' : 'failed',
      detail:
        errorCount === 0 && consoleErrorCount === 0
          ? '0 uncaught runtime errors and 0 console.error entries.'
          : `${errorCount} uncaught error(s), ${consoleErrorCount} console.error entry(s).`,
    },
    {
      id: 'runtime-ui-controls',
      category: 'runtime',
      label: 'Interactive UI Controls & Handler Readiness',
      status:
        telemetry.interactionSmokePassed === false
          ? 'failed'
          : typeof telemetry.interactiveControlsCount === 'number' && telemetry.interactiveControlsCount > 0
          ? 'passed'
          : hasCanvas
          ? 'passed'
          : 'not_performed',
      detail:
        telemetry.interactionSmokeDetail ||
        (typeof telemetry.interactiveControlsCount === 'number' && telemetry.interactiveControlsCount > 0
          ? `Detected ${telemetry.interactiveControlsCount} rendered interactive control(s) with zero throw on probe.`
          : hasCanvas
          ? 'Canvas viewport active; keyboard/pointer gameplay requires interactive user input.'
          : 'No interactive form/button controls detected to probe.'),
    },
  ];

  const notPerformedChecks: string[] = [];
  if (hasCanvas) {
    const hasRealCanvas = (telemetry.canvasCount ?? 0) > 0 && Boolean(telemetry.canvasSized);
    const hasMeasuredRaf =
      typeof telemetry.rafFramesSampled === 'number' &&
      telemetry.rafFramesSampled >= 2 &&
      typeof telemetry.measuredFps === 'number';
    runtimeChecks.push({
      id: 'runtime-canvas-graphics',
      category: 'runtime',
      label: 'Canvas Sizing & Measured Frame Loop',
      status: hasRealCanvas && errorCount === 0 ? 'passed' : 'failed',
      detail: hasRealCanvas
        ? hasMeasuredRaf
          ? `${telemetry.canvasCount} sized <canvas> active · Measured ${telemetry.measuredFps} FPS across ${telemetry.rafFramesSampled} rAF frame(s).`
          : `${telemetry.canvasCount} sized <canvas> present; requestAnimationFrame loop not actively ticking during sample window.`
        : 'Expected <canvas> missing or has 0x0 dimensions.',
    });
    if (!hasMeasuredRaf) {
      notPerformedChecks.push('Live FPS measurement (no active rAF frames observed during sample window)');
    }
    notPerformedChecks.push('Full physics accuracy & end-to-end gameplay playtest (requires human/playable session)');
  }

  const sandboxOk =
    !existingReport?.sandboxChecks ||
    existingReport.sandboxChecks.every((c) => c.status !== 'failed');
  const runtimeOk = runtimeChecks.every((c) => c.status !== 'failed');
  const finalStatus: ProjectBuildStatus =
    staticRes.ok && sandboxOk && runtimeOk ? 'Verified' : 'Failed';

  const measurements: RuntimeMeasurements = {
    measuredAt: now,
    bootDurationMs: telemetry.bootDurationMs,
    domChildCount: telemetry.domChildCount,
    bodyTextLength: telemetry.bodyTextLength,
    mountedRoot: telemetry.mountedRoot,
    canvasCount: telemetry.canvasCount,
    canvasSized: telemetry.canvasSized,
    interactiveControlsCount: telemetry.interactiveControlsCount,
    measuredFps:
      typeof telemetry.rafFramesSampled === 'number' && telemetry.rafFramesSampled >= 2
        ? telemetry.measuredFps
        : undefined,
    rafFramesSampled: telemetry.rafFramesSampled,
    runtimeErrorCount: errorCount,
    consoleErrorCount,
  };

  const history = [...(existingReport?.stageHistory || [])];
  if (history[history.length - 1]?.stage !== 'Testing') {
    history.push({ stage: 'Testing', at: now, detail: 'Executed Live Preview DOM & runtime checks.' });
  }
  history.push({
    stage: finalStatus,
    at: now,
    detail:
      finalStatus === 'Verified'
        ? 'Static checks and Live Preview runtime checks passed.'
        : runtimeChecks.find((c) => c.status === 'failed')?.detail || staticRes.summaryError || 'Runtime check failed.',
  });

  return {
    status: finalStatus,
    stageHistory: history,
    planAudit: staticRes.planAudit,
    staticChecks: staticRes.staticChecks,
    sandboxChecks: existingReport?.sandboxChecks || [],
    runtimeChecks,
    notPerformedChecks,
    measurements,
    repairPasses: existingReport?.repairPasses ?? 0,
    updatedAt: now,
  };
}

export function formatHonestBuildReportMarkdown(opts: {
  projectName: string;
  projectId: string;
  planText: string;
  files: ProjectFileLike[];
  report: ProjectVerificationReport;
  sandboxDurationMs: number;
}): string {
  const { projectName, projectId, planText, files, report, sandboxDurationMs } = opts;
  const passedStatic = report.staticChecks.filter((c) => c.status === 'passed');
  const failedStatic = report.staticChecks.filter((c) => c.status === 'failed');
  const passedSandbox = report.sandboxChecks.filter((c) => c.status === 'passed');
  const failedSandbox = report.sandboxChecks.filter((c) => c.status === 'failed');

  const planAuditLines: string[] = [];
  if (report.planAudit.plannedFiles.length > 0) {
    planAuditLines.push(`- Planned files (${report.planAudit.plannedFiles.length}): ${report.planAudit.plannedFiles.map((f) => `\`${f}\``).join(', ')}`);
  } else {
    planAuditLines.push('- Planned files: Not explicitly enumerated in plan.');
  }
  planAuditLines.push(
    `- Created files (${files.length}): ${files.map((f) => `\`${f.name}\``).join(', ')}`
  );
  if (report.planAudit.missingFiles.length > 0) {
    planAuditLines.push(`- **Missing planned files**: ${report.planAudit.missingFiles.map((f) => `\`${f}\``).join(', ')}`);
  }
  if (report.planAudit.mismatchedNames.length > 0) {
    planAuditLines.push(
      `- **Filename inconsistencies**: ${report.planAudit.mismatchedNames.map((m) => m.reason).join('; ')}`
    );
  }
  if (report.planAudit.unexpectedFiles.length > 0) {
    planAuditLines.push(
      `- Extra workspace files not in plan: ${report.planAudit.unexpectedFiles.map((f) => `\`${f}\``).join(', ')}`
    );
  }

  const staticLines = [
    ...passedStatic.map((c) => `- [PASS] ${c.label}: ${c.detail}`),
    ...failedStatic.map((c) => `- [FAIL] ${c.label}: ${c.detail}`),
  ];
  const sandboxLines = [
    ...passedSandbox.map((c) => `- [PASS] ${c.label}: ${c.detail}`),
    ...failedSandbox.map((c) => `- [FAIL] ${c.label}: ${c.detail}`),
  ];

  const notPerformedLines = report.notPerformedChecks.map((item) => `- [NOT PERFORMED] ${item}`);

  return `### Project Build Report: **${projectName}**

- **Current Status:** \`${report.status}\`
- **Workspace ID:** \`${projectId}\`${report.repairPasses > 0 ? ` · ${report.repairPasses} auto-repair pass(es)` : ''}

**1. Implementation Plan**
${planText}

**2. Plan vs Workspace File Audit**
${planAuditLines.join('\n')}

**3. Static Code Checks (Imports, Dependencies, Entry Points)**
${staticLines.length > 0 ? staticLines.join('\n') : '- [NOT PERFORMED] No static checks recorded.'}

**4. Isolated Node VM Sandbox Checks (${sandboxDurationMs}ms, mocked DOM)**
${sandboxLines.length > 0 ? sandboxLines.join('\n') : '- [NOT PERFORMED] No executable JS/CSS/JSON sandbox checks run.'}

**5. Actual Browser Runtime & User-Facing Testing (Not Yet Performed)**
${notPerformedLines.join('\n')}

> Note: File creation and Node VM checks do **not** verify live browser rendering, UI interaction, FPS, physics, or gameplay. Open **Live Preview** to transition from \`Runtime Pending\` → \`Running\` → \`Testing\` → \`Verified\` / \`Failed\`.`;
}
