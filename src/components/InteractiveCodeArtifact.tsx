import React, { useState, useEffect, useRef } from 'react';
import {
  Check,
  Copy,
  Play,
  Code2,
  Maximize2,
  RotateCcw,
  Download,
  X,
  Monitor,
  Smartphone,
  Tablet,
  ExternalLink,
  Layers,
} from 'lucide-react';
import { HighlightedCode } from '../utils/syntaxHighlight';
import { HuskyLogo } from './HuskyLogo';

interface InteractiveCodeArtifactProps {
  language: string;
  code: string;
  codeId: string;
  copied: boolean;
  onCopy: () => void;
  isStreaming?: boolean;
  onSaveToProject?: (fileName: string, content: string, language: string) => void;
}

export const InteractiveCodeArtifact: React.FC<InteractiveCodeArtifactProps> = ({
  language,
  code,
  codeId,
  copied,
  onCopy,
  isStreaming = false,
  onSaveToProject,
}) => {
  const langLower = (language || '').toLowerCase();

  // Detect if code is runnable as an interactive HTML/JS/SVG artifact
  const isHtml = langLower === 'html' || langLower === 'htm';
  const isSvg = langLower === 'svg' || (code.trim().startsWith('<svg') && code.trim().endsWith('</svg>'));
  const isJs = langLower === 'javascript' || langLower === 'js';

  const hasHtmlMarkup =
    code.includes('<!DOCTYPE') ||
    code.includes('<html') ||
    code.includes('<body') ||
    code.includes('<canvas') ||
    code.includes('<script>') ||
    (code.includes('<div') && code.includes('</div>'));

  const hasJsDomApp =
    isJs &&
    (code.includes('document.createElement') ||
      code.includes('document.body') ||
      code.includes('document.getElementById') ||
      code.includes('canvas') ||
      code.includes('requestAnimationFrame') ||
      code.includes('THREE.') ||
      code.includes('addEventListener'));

  const isInteractiveArtifact =
    isHtml || isSvg || (hasHtmlMarkup && langLower !== 'markdown') || hasJsDomApp;

  // Auto-switch to preview mode when generation finishes, or default to preview for completed messages
  const [activeTab, setActiveTab] = useState<'code' | 'preview'>(() => {
    return isInteractiveArtifact && !isStreaming ? 'preview' : 'code';
  });

  const prevStreamingRef = useRef(isStreaming);
  useEffect(() => {
    // When stream transitions from active (true) to finished (false), automatically show the interactive preview
    if (prevStreamingRef.current && !isStreaming && isInteractiveArtifact) {
      setActiveTab('preview');
    }
    prevStreamingRef.current = isStreaming;
  }, [isStreaming, isInteractiveArtifact]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [deviceView, setDeviceView] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewKey, setPreviewKey] = useState(0);

  // Prepare sandboxed iframe source document
  const getIframeSrcDoc = () => {
    if (isSvg && !code.includes('<html')) {
      return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { margin: 0; padding: 1.5rem; display: flex; align-items: center; justify-content: center; min-height: 100vh; background: #09090B; }
    svg { max-width: 100%; height: auto; filter: drop-shadow(0 10px 25px rgba(67,139,255,0.22)); }
  </style>
</head>
<body>
  ${code}
</body>
</html>`;
    }

    if (hasJsDomApp && !code.includes('<html')) {
      return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
  <style>
    body { margin: 0; padding: 1rem; background: #09090B; color: #F5F5F7; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; min-height: 100vh; }
    canvas { display: block; max-width: 100%; }
  </style>
</head>
<body>
  <div id="app"></div>
  <canvas id="canvas"></canvas>
  <script>
    window.addEventListener('error', function(e) {
      var errDiv = document.createElement('div');
      errDiv.style = 'position:fixed;bottom:12px;left:12px;right:12px;background:#ef4444;color:#fff;padding:8px 12px;border-radius:8px;font-size:12px;font-family:monospace;z-index:99999;';
      errDiv.innerText = 'Runtime error: ' + e.message;
      document.body.appendChild(errDiv);
    });
    try {
      ${code}
    } catch (err) {
      console.error(err);
      var errDiv = document.createElement('div');
      errDiv.style = 'padding:16px;background:#261313;border:1px solid #ef4444;color:#fca5a5;border-radius:10px;font-family:monospace;font-size:13px;';
      errDiv.innerHTML = '<strong>Application Error:</strong> ' + err.message;
      document.body.appendChild(errDiv);
    }
  </script>
</body>
</html>`;
    }

    // Wrap plain HTML snippets without DOCTYPE if needed
    if (!code.includes('<!DOCTYPE') && !code.includes('<html')) {
      return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { margin: 0; padding: 1.5rem; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #09090B; color: #F5F5F7; }
  </style>
</head>
<body>
  ${code}
</body>
</html>`;
    }

    return code;
  };

  const handleDownloadCode = () => {
    const ext = isSvg ? 'svg' : isHtml ? 'html' : isJs ? 'js' : 'txt';
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `huskgenix-artifact-${Date.now()}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePublishLive = () => {
    const fullHtml = getIframeSrcDoc();
    const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const artifactTypeLabel = isSvg
    ? 'SVG Vector'
    : isHtml
    ? 'Interactive Web App'
    : hasJsDomApp
    ? 'JavaScript Sandbox'
    : language || 'code';

  return (
    <div className="my-4 rounded-2xl border border-[#292930] bg-[#0D0D10] overflow-hidden text-sm shadow-lg w-full max-w-full min-w-0">
      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 bg-[#18181D] border-b border-[#292930] text-xs">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {/* Language / Artifact Tag */}
          <span className="font-mono text-[11px] font-semibold text-[#62D9FF] uppercase tracking-wide px-2 py-0.5 rounded-md bg-[#1C1C22] border border-[#292930]">
            {language || 'code'}
          </span>

          {/* Interactive Mode Label */}
          {isInteractiveArtifact && (
            <span className="text-[11px] font-medium text-[#438BFF]">
              {artifactTypeLabel}
            </span>
          )}

          {/* Tab switcher: Live Preview vs Source Code */}
          {isInteractiveArtifact && (
            <div className="flex items-center ml-0 sm:ml-1 p-0.5 bg-[#0D0D10] rounded-xl border border-[#292930] max-w-full">
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs transition-colors whitespace-nowrap ${
                  activeTab === 'preview'
                    ? 'husk-btn-primary'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7] font-medium'
                }`}
                title="Preview running interactive application in sandboxed iframe"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Live Preview</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('code')}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'code'
                    ? 'bg-[#1C1C22] text-[#62D9FF] border border-[#438BFF]/35 shadow-sm'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
                title="Inspect source code"
              >
                <Code2 className="w-3 h-3" />
                <span>Source</span>
              </button>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1 flex-wrap">
          {isInteractiveArtifact && (
            <button
              type="button"
              onClick={handlePublishLive}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#438BFF]/15 hover:bg-[#438BFF]/25 text-[#62D9FF] border border-[#438BFF]/35 transition-colors text-xs font-semibold whitespace-nowrap"
              title="Open in standalone browser window for full screen gameplay"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Publish Live</span>
            </button>
          )}

          {isInteractiveArtifact && activeTab === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => setPreviewKey((prev) => prev + 1)}
                className="p-1.5 rounded-lg hover:bg-[#23232B] text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
                title="Reload / Restart Sandbox"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setIsFullscreen(true)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1C1C22] hover:border-[#438BFF]/45 border border-[#292930] text-[#62D9FF] hover:text-[#F5F5F7] transition-colors text-xs font-medium whitespace-nowrap"
                title="Expand to Fullscreen Sandbox"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Fullscreen</span>
              </button>
            </>
          )}

          {onSaveToProject && (
            <button
              type="button"
              onClick={() => {
                const ext = isSvg ? 'svg' : isHtml ? 'html' : isJs ? 'js' : language || 'txt';
                const fileName = `huskgenix-artifact-${Date.now()}.${ext}`;
                onSaveToProject(fileName, code, language || 'plaintext');
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1C1C22] hover:bg-[#23232B] text-[#62D9FF] border border-[#292930] transition-colors text-xs font-semibold whitespace-nowrap"
              title="Save code snippet as a file into the active workspace project"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save to Project</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadCode}
            className="p-1.5 rounded-lg hover:bg-[#23232B] text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
            title="Download code file"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onCopy}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[#23232B] transition-colors text-[#A1A1AA] hover:text-[#F5F5F7] text-xs font-medium whitespace-nowrap"
            title="Copy code to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#62D9FF]" />
                <span className="text-[#62D9FF] font-semibold">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Content: Sandboxed Iframe Preview or Syntax-Highlighted Code View */}
      {isInteractiveArtifact && activeTab === 'preview' ? (
        <div className="relative w-full bg-[#09090B] overflow-hidden min-h-[240px] h-[280px] sm:h-[380px] md:h-[460px] flex flex-col">
          {/* Mini in-chat control ribbon */}
          <div className="h-7 px-3 bg-[#18181D] border-b border-[#292930] flex items-center justify-between text-[11px] text-[#A1A1AA] shrink-0">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-[#62D9FF] font-medium text-[11px]">
                <Layers className="w-3 h-3 text-[#438BFF]" />
                <span>Live Preview</span>
              </span>
              <span className="text-[#A1A1AA]/40">·</span>
              <span className="text-[#A1A1AA] text-[10px] hidden sm:inline">
                Interactive preview rendered in chat
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewKey((prev) => prev + 1)}
                className="hover:text-[#62D9FF] flex items-center gap-1 transition-colors text-[10px]"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Sandboxed iframe */}
          <div className="flex-1 relative w-full h-full bg-[#09090B]">
            <iframe
              key={previewKey}
              title="HUSKGENIX Sandboxed Preview"
              srcDoc={getIframeSrcDoc()}
              sandbox="allow-scripts allow-forms allow-same-origin allow-modals allow-pointer-lock allow-popups allow-downloads"
              className="w-full h-full border-none bg-transparent"
            />
          </div>
        </div>
      ) : (
        <pre className="p-4 overflow-x-auto bg-[#0D0D10] text-[#F5F5F7] font-mono text-[13px] leading-relaxed max-h-[500px]">
          <HighlightedCode code={code} />
        </pre>
      )}

      {/* Fullscreen Sandbox Modal */}
      {isFullscreen && (
        <div className="fixed inset-0 z-50 flex flex-col h-[100dvh] bg-[#09090B] text-[#F5F5F7]">
          {/* Modal Header */}
          <div className="min-h-14 py-2 px-3 sm:px-4 bg-[#18181D] border-b border-[#292930] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <HuskyLogo size={24} />
                <span className="font-bold text-sm tracking-tight text-[#F5F5F7]">
                  Creative Studio · Live Preview
                </span>
              </div>
              <span className="text-xs px-2.5 py-0.5 rounded-lg bg-[#438BFF]/15 text-[#62D9FF] border border-[#438BFF]/30 font-mono">
                {artifactTypeLabel}
              </span>
            </div>

            {/* Viewport device switcher */}
            <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-[#0D0D10] border border-[#292930]">
              <button
                type="button"
                onClick={() => setDeviceView('desktop')}
                className={`p-1.5 rounded-md transition-colors ${
                  deviceView === 'desktop' ? 'husk-btn-primary' : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
                title="Desktop View (100%)"
              >
                <Monitor className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeviceView('tablet')}
                className={`p-1.5 rounded-md transition-colors ${
                  deviceView === 'tablet' ? 'husk-btn-primary' : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
                title="Tablet View (768px)"
              >
                <Tablet className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeviceView('mobile')}
                className={`p-1.5 rounded-md transition-colors ${
                  deviceView === 'mobile' ? 'husk-btn-primary' : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
                title="Mobile View (375px)"
              >
                <Smartphone className="w-4 h-4" />
              </button>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setPreviewKey((k) => k + 1)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C1C22] hover:bg-[#23232B] border border-[#292930] text-xs font-medium text-[#F5F5F7] transition-colors"
                title="Restart Sandbox"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload</span>
              </button>

              <button
                type="button"
                onClick={handlePublishLive}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#438BFF]/15 hover:bg-[#438BFF]/25 text-[#62D9FF] text-xs font-semibold transition-colors border border-[#438BFF]/40 shadow-sm"
                title="Open & Play Live in Standalone Browser Window"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Publish Live</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadCode}
                className="husk-btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs"
                title="Download code file"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download App</span>
              </button>

              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="p-2 rounded-full hover:bg-[#23232B] text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors ml-2"
                title="Close Fullscreen"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Sandbox Canvas Area */}
          <div className="flex-1 overflow-hidden bg-[#09090B] flex items-center justify-center p-2 sm:p-4">
            <div
              className={`h-full bg-[#111114] rounded-2xl overflow-hidden shadow-2xl border border-[#292930] transition-[width] duration-300 ${
                deviceView === 'mobile'
                  ? 'w-[375px] max-w-full'
                  : deviceView === 'tablet'
                  ? 'w-[768px] max-w-full'
                  : 'w-full'
              }`}
            >
              <iframe
                key={`modal-${previewKey}`}
                title="HUSKGENIX Fullscreen Canvas"
                srcDoc={getIframeSrcDoc()}
                sandbox="allow-scripts allow-forms allow-same-origin allow-modals allow-pointer-lock allow-popups allow-downloads"
                className="w-full h-full border-none bg-transparent"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
