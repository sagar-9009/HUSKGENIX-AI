export interface ExtractedCodeSnippet {
  id: string;
  index: number;
  language: string;
  suggestedFileName: string;
  code: string;
}

export function inferLanguageFromFileName(fileName: string): string {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts')) return 'typescript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown';
  if (lower.endsWith('.svg')) return 'svg';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.sql')) return 'sql';
  return 'plaintext';
}

export function sanitizeWorkspaceFileName(raw: string, fallback = 'untitled.txt'): string {
  const clean = (raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\.\//g, '')
    .replace(/[^a-zA-Z0-9._/-]/g, '-')
    .slice(0, 120);
  return clean || fallback;
}

export function extractCodeSnippetsFromMarkdown(markdown: string): ExtractedCodeSnippet[] {
  if (!markdown || typeof markdown !== 'string') return [];
  const snippets: ExtractedCodeSnippet[] = [];
  const regex = /```([a-zA-Z0-9._-]*)\s*\r?\n([\s\S]*?)```/g;
  const usedNames = new Set<string>();
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = regex.exec(markdown)) !== null) {
    index += 1;
    const rawLang = (match[1] || 'plaintext').trim().toLowerCase();
    const code = match[2] || '';
    if (!code.trim()) continue;

    // Look for a leading filename comment like // app.js, /* styles.css */, <!-- index.html -->
    const firstLine = code.split(/\r?\n/)[0]?.trim() || '';
    const commentMatch = firstLine.match(
      /^(?:\/\/|#|\/\*|<!--)\s*(?:file(?:name)?:?\s*)?([a-zA-Z0-9._/-]+\.[a-zA-Z0-9]{1,8})/i
    );

    const defaultByLang: Record<string, string> = {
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
      svg: 'graphic.svg',
      python: 'main.py',
      py: 'main.py',
      markdown: 'notes.md',
      md: 'notes.md',
    };

    let candidateName = sanitizeWorkspaceFileName(
      commentMatch?.[1] || defaultByLang[rawLang] || `snippet-${index}.${rawLang || 'txt'}`
    );
    if (usedNames.has(candidateName)) {
      const dotIdx = candidateName.lastIndexOf('.');
      candidateName =
        dotIdx > 0
          ? `${candidateName.slice(0, dotIdx)}-${index}${candidateName.slice(dotIdx)}`
          : `${candidateName}-${index}`;
    }
    usedNames.add(candidateName);

    snippets.push({
      id: `snippet-${index}-${match.index}`,
      index,
      language: rawLang || inferLanguageFromFileName(candidateName),
      suggestedFileName: candidateName,
      code,
    });
  }

  return snippets;
}

const PREVIEW_RUNTIME_BRIDGE = `<script>
(function(){
  if (window.__husk9BridgeInstalled) return;
  window.__husk9BridgeInstalled = true;
  var bootStart = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  var capturedErrors = [];
  var capturedConsoleErrors = [];
  var failedResources = [];

  function makeMemoryStorage() {
    var store = Object.create(null);
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); },
      removeItem: function(k) { delete store[String(k)]; },
      clear: function() { store = Object.create(null); },
      key: function(i) { var keys = Object.keys(store); return keys[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }
  ['localStorage', 'sessionStorage'].forEach(function(prop) {
    try {
      var s = window[prop];
      var t = '__husk9_test__';
      s.setItem(t, '1');
      s.removeItem(t);
    } catch (_) {
      try {
        Object.defineProperty(window, prop, { configurable: true, value: makeMemoryStorage() });
      } catch (__) {}
    }
  });

  function send(type, level, text, extra) {
    try {
      if (!window.parent) return;
      var payload = { source: 'husk9-preview', type: type, level: level, text: String(text || '') };
      if (extra) payload.report = extra;
      window.parent.postMessage(payload, '*');
    } catch (_) {}
  }

  window.addEventListener('error', function(e) {
    if (e && e.target && e.target !== window && e.target.tagName) {
      var tag = String(e.target.tagName || '').toLowerCase();
      var resSrc = e.target.src || e.target.href || '';
      var resMsg = 'Failed to load <' + tag + '> resource' + (resSrc ? ': ' + resSrc : '');
      if (failedResources.length < 20) failedResources.push(resMsg);
      send('error', 'error', resMsg);
      return;
    }
    var msg = (e && e.message) ? e.message : 'Uncaught preview script error';
    if (e && e.lineno) msg += ' (line ' + e.lineno + ')';
    if (capturedErrors.length < 25) capturedErrors.push(msg);
    send('error', 'error', msg);
  }, true);

  window.addEventListener('unhandledrejection', function(e) {
    var reason = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
    if (capturedErrors.length < 25) capturedErrors.push(reason);
    send('error', 'error', reason);
  });

  ['log', 'warn', 'error'].forEach(function(lvl) {
    var orig = console[lvl];
    console[lvl] = function() {
      var parts = Array.prototype.slice.call(arguments).map(function(a) {
        if (typeof a === 'string') return a;
        try { return JSON.stringify(a); } catch(_) { return String(a); }
      });
      var joined = parts.join(' ');
      if (lvl === 'error' && capturedConsoleErrors.length < 25) {
        capturedConsoleErrors.push(joined);
      }
      send('console', lvl, joined);
      if (orig) return orig.apply(console, arguments);
    };
  });

  function collectAndEmitRuntimeReport(measureRaf) {
    var nowFn = (typeof performance !== 'undefined' && performance.now) ? function(){ return performance.now(); } : function(){ return Date.now(); };
    var body = document.body;
    var domChildren = 0;
    if (body && body.children) {
      for (var i = 0; i < body.children.length; i++) {
        var tag = String(body.children[i].tagName || '').toUpperCase();
        if (tag !== 'SCRIPT' && tag !== 'STYLE') domChildren++;
      }
    }
    var rootEl = document.getElementById('root') || document.getElementById('app');
    var mountedRoot = rootEl ? rootEl.children.length > 0 || (rootEl.innerText || '').trim().length > 0 : domChildren > 0;
    var bodyTextLength = body ? String(body.innerText || '').trim().length : 0;

    var canvases = document.querySelectorAll('canvas');
    var canvasCount = canvases ? canvases.length : 0;
    var canvasSized = false;
    for (var c = 0; c < canvasCount; c++) {
      var cv = canvases[c];
      if ((cv.width > 0 && cv.height > 0) && (cv.clientWidth > 0 || cv.clientHeight > 0 || canvasCount > 0)) {
        canvasSized = true;
      }
    }

    var interactiveEls = document.querySelectorAll('button, input, select, textarea, a[href], [role="button"]');
    var interactiveControlsCount = interactiveEls ? interactiveEls.length : 0;
    var interactionSmokePassed = true;
    var interactionSmokeDetail = '';
    try {
      if (interactiveControlsCount > 0) {
        var firstCtrl = interactiveEls[0];
        if (firstCtrl && typeof firstCtrl.focus === 'function') {
          firstCtrl.focus({ preventScroll: true });
          if (typeof firstCtrl.blur === 'function') firstCtrl.blur();
        }
        interactionSmokeDetail = 'Verified ' + interactiveControlsCount + ' rendered interactive control(s) without runtime throw.';
      }
    } catch (ctrlErr) {
      interactionSmokePassed = false;
      interactionSmokeDetail = 'Interactive control focus probe threw: ' + (ctrlErr && ctrlErr.message ? ctrlErr.message : String(ctrlErr));
    }

    var bootDurationMs = Math.max(1, Math.round(nowFn() - bootStart));

    function finish(measuredFps, rafFramesSampled) {
      send('runtime-report', capturedErrors.length > 0 ? 'error' : 'info', 'Runtime report collected', {
        bootDurationMs: bootDurationMs,
        domChildCount: domChildren,
        bodyTextLength: bodyTextLength,
        mountedRoot: mountedRoot,
        canvasCount: canvasCount,
        canvasSized: canvasSized,
        interactiveControlsCount: interactiveControlsCount,
        measuredFps: measuredFps,
        rafFramesSampled: rafFramesSampled,
        runtimeErrors: capturedErrors.slice(),
        consoleErrors: capturedConsoleErrors.slice(),
        failedResources: failedResources.slice(),
        interactionSmokePassed: interactionSmokePassed,
        interactionSmokeDetail: interactionSmokeDetail || undefined
      });
    }

    if (measureRaf && canvasCount > 0 && typeof window.requestAnimationFrame === 'function') {
      var frames = 0;
      var tStart = nowFn();
      var done = false;
      var tick = function() {
        if (done) return;
        frames++;
        var elapsed = nowFn() - tStart;
        if (elapsed >= 450 || frames >= 35) {
          done = true;
          var fps = (frames >= 2 && elapsed >= 150) ? Math.round((frames * 1000) / elapsed) : undefined;
          finish(fps, frames);
          return;
        }
        window.requestAnimationFrame(tick);
      };
      window.requestAnimationFrame(tick);
      setTimeout(function() {
        if (!done) {
          done = true;
          var elapsed = nowFn() - tStart;
          var fps = (frames >= 2 && elapsed >= 150) ? Math.round((frames * 1000) / elapsed) : undefined;
          finish(fps, frames);
        }
      }, 650);
    } else {
      finish(undefined, 0);
    }
  }

  window.addEventListener('message', function(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object' || d.source !== 'husk9-host') return;
    if (d.command === 'run-runtime-tests') {
      collectAndEmitRuntimeReport(true);
    }
  });

  window.addEventListener('load', function() {
    setTimeout(function() {
      collectAndEmitRuntimeReport(true);
    }, 600);
  });
})();
</script>`;

function normalizePathMatch(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/^\.?\//, '').trim().toLowerCase();
  return norm(a) === norm(b);
}

function stripBundlerModuleSyntaxForBrowser(code: string): string {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+default\s+/gm, 'window.__Husk9DefaultExport = ')
    .replace(/^\s*export\s+(?=(?:const|let|var|function|class|async)\b)/gm, '');
}

export function bundleProjectToHtml(
  files: Array<{ name: string; language?: string; content: string }>,
  preferredEntryFile?: string
): string {
  if (!Array.isArray(files) || files.length === 0) {
    return `<!DOCTYPE html><html><body style="background:#09090B;color:#F5F5F7;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;"><p>No project files available to preview.</p></body></html>`;
  }

  const normalizedFiles = files.map((f) => ({
    name: String(f.name || 'untitled'),
    language: (f.language || inferLanguageFromFileName(String(f.name || ''))).toLowerCase(),
    content: String(f.content || ''),
  }));

  const htmlFiles = normalizedFiles.filter(
    (f) => f.language === 'html' || f.name.toLowerCase().endsWith('.html') || f.name.toLowerCase().endsWith('.htm')
  );
  const cssFiles = normalizedFiles.filter(
    (f) => f.language === 'css' || f.name.toLowerCase().endsWith('.css')
  );
  const jsFiles = normalizedFiles.filter(
    (f) => f.language === 'javascript' || f.name.toLowerCase().endsWith('.js') || f.name.toLowerCase().endsWith('.mjs')
  );
  const jsxFiles = normalizedFiles.filter(
    (f) =>
      f.language === 'jsx' ||
      f.language === 'tsx' ||
      f.name.toLowerCase().endsWith('.jsx') ||
      f.name.toLowerCase().endsWith('.tsx')
  );
  const svgFiles = normalizedFiles.filter(
    (f) => f.language === 'svg' || f.name.toLowerCase().endsWith('.svg')
  );

  // If pure SVG project
  if (htmlFiles.length === 0 && jsxFiles.length === 0 && jsFiles.length === 0 && svgFiles.length > 0) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8" />${PREVIEW_RUNTIME_BRIDGE}<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#09090B;padding:20px;}svg{max-width:100%;height:auto;}</style></head><body>${svgFiles[0].content}</body></html>`;
  }

  let baseHtml = '';
  const entryHtml =
    (preferredEntryFile && htmlFiles.find((f) => normalizePathMatch(f.name, preferredEntryFile))) ||
    htmlFiles.find((f) => normalizePathMatch(f.name, 'index.html')) ||
    htmlFiles[0];

  if (entryHtml) {
    baseHtml = entryHtml.content;
  } else {
    baseHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>HUSKGENIX Live Project Preview</title>
</head>
<body>
  <div id="root"></div>
  <div id="app"></div>
</body>
</html>`;
  }

  const inlinedCssNames = new Set<string>();
  const inlinedJsNames = new Set<string>();

  // Replace local <link rel="stylesheet" href="..."> references
  baseHtml = baseHtml.replace(
    /<link\b([^>]*?)href=["']([^"']+)["']([^>]*)>/gi,
    (full, pre, href, post) => {
      if (!/stylesheet/i.test(pre + post) && !href.toLowerCase().endsWith('.css')) return full;
      const foundCss = cssFiles.find((f) => normalizePathMatch(f.name, href));
      if (!foundCss) return full;
      inlinedCssNames.add(foundCss.name);
      return `<style data-husk9-file="${foundCss.name}">\n${foundCss.content}\n</style>`;
    }
  );

  // Replace local <script src="..."> references
  baseHtml = baseHtml.replace(
    /<script\b([^>]*?)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (full, _pre, src) => {
      const foundJs = jsFiles.find((f) => normalizePathMatch(f.name, src));
      if (foundJs) {
        inlinedJsNames.add(foundJs.name);
        return `<script data-husk9-file="${foundJs.name}">\n${stripBundlerModuleSyntaxForBrowser(foundJs.content)}\n</script>`;
      }
      const foundJsx = jsxFiles.find((f) => normalizePathMatch(f.name, src));
      if (foundJsx) {
        inlinedJsNames.add(foundJsx.name);
        return `<script type="text/babel" data-husk9-file="${foundJsx.name}">\n${stripBundlerModuleSyntaxForBrowser(foundJsx.content)}\n</script>`;
      }
      return full;
    }
  );

  const extraCss = cssFiles
    .filter((f) => !inlinedCssNames.has(f.name))
    .map((f) => `<style data-husk9-file="${f.name}">\n${f.content}\n</style>`)
    .join('\n');

  const extraJs = jsFiles
    .filter((f) => !inlinedJsNames.has(f.name))
    .map((f) => `<script data-husk9-file="${f.name}">\n${stripBundlerModuleSyntaxForBrowser(f.content)}\n</script>`)
    .join('\n');

  const unlinedJsx = jsxFiles.filter((f) => !inlinedJsNames.has(f.name));
  const needsReactRuntime = jsxFiles.length > 0 && !/babel(\.min)?\.js/i.test(baseHtml);
  const reactHeadScripts = needsReactRuntime
    ? `<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>`
    : '';

  const jsxScripts = unlinedJsx
    .map((f) => {
      const transformed = stripBundlerModuleSyntaxForBrowser(f.content);
      const hasRenderCall = /ReactDOM\.(createRoot|render)/.test(transformed);
      const mountFooter =
        !hasRenderCall && (f.name.toLowerCase().includes('app') || unlinedJsx.length === 1)
          ? `\n;(function(){
  var target = document.getElementById('root') || document.getElementById('app') || document.body;
  var Comp = window.__Husk9DefaultExport || (typeof App !== 'undefined' ? App : null);
  if (Comp && target && window.ReactDOM) {
    if (ReactDOM.createRoot) ReactDOM.createRoot(target).render(React.createElement(Comp));
    else ReactDOM.render(React.createElement(Comp), target);
  }
})();`
          : '';
      return `<script type="text/babel" data-presets="react,typescript" data-husk9-file="${f.name}">
const { useState, useEffect, useRef, useMemo, useCallback, useReducer, useContext, createContext } = React;
${transformed}${mountFooter}
</script>`;
    })
    .join('\n');

  const headInject = `${PREVIEW_RUNTIME_BRIDGE}\n${reactHeadScripts}\n${extraCss}`;
  if (/<head[^>]*>/i.test(baseHtml)) {
    baseHtml = baseHtml.replace(/<head([^>]*)>/i, `<head$1>\n${headInject}`);
  } else if (/<html[^>]*>/i.test(baseHtml)) {
    baseHtml = baseHtml.replace(/<html([^>]*)>/i, `<html$1>\n<head>${headInject}</head>`);
  } else {
    baseHtml = `<!DOCTYPE html><html><head><meta charset="utf-8" />${headInject}</head><body>${baseHtml}</body></html>`;
  }

  const bodyInject = `${extraJs}\n${jsxScripts}`;
  if (bodyInject.trim()) {
    if (/<\/body>/i.test(baseHtml)) {
      baseHtml = baseHtml.replace(/<\/body>/i, `${bodyInject}\n</body>`);
    } else {
      baseHtml += `\n${bodyInject}`;
    }
  }

  return baseHtml;
}
