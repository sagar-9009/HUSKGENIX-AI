import React, { useState, useRef, useEffect, useMemo } from 'react';
import { HuskyLogo } from './HuskyLogo';
import { HuskLoadingAnimation } from './HuskLoadingAnimation';
import { HighlightedCode } from '../utils/syntaxHighlight';
import { loadMemories } from '../utils/memoryStorage';
import { getWorkspaceClientId } from '../utils/workspaceStorage';
import {
  bundleProjectToHtml,
  inferLanguageFromFileName,
  sanitizeWorkspaceFileName,
} from '../utils/projectBundler';
import type { StudioLaunchCodePayload } from './ChatMessage';
import {
  X,
  Code2,
  Eye,
  Terminal as TerminalIcon,
  Image as ImageIcon,
  Film,
  Presentation,
  PenTool,
  Sparkles,
  Play,
  Download,
  RotateCcw,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  Brain,
  Video,
  Layers,
  Send,
  Trash2,
  FolderPlus,
  Hammer,
  Pencil,
  Plus,
  FileCode2,
  Monitor,
  Tablet,
  Smartphone,
  AlertTriangle,
  Wrench,
  FlaskConical,
} from 'lucide-react';
import {
  ExtensionPermission,
  ProjectBuildStatus,
  ProjectFile,
  ProjectVerificationReport,
  SearchProviderPref,
  WebSearchMode,
  WorkspaceProject,
} from '../types';
import {
  applyRuntimeTelemetryToReport,
  buildServerVerificationReport,
  type PreviewRuntimeTelemetryPayload,
  verifyProjectStaticIntegrity,
} from '../utils/projectVerification';
import { ProjectVerificationPanel, getBuildStatusStyle } from './ProjectVerificationPanel';

export type StudioModuleTab =
  | 'coding'
  | 'writing'
  | 'preview'
  | 'terminal'
  | 'image'
  | 'video'
  | 'ppt';

interface StudioSuiteModalProps {
  isOpen: boolean;
  initialTab?: StudioModuleTab;
  initialFile?: { projectId: string; file: ProjectFile } | null;
  initialCodePayload?: StudioLaunchCodePayload | null;
  projects?: WorkspaceProject[];
  webSearchMode?: WebSearchMode;
  searchProviderPref?: SearchProviderPref;
  activeProjectId?: string;
  extensionPermissions?: ExtensionPermission[];
  authToken?: string | null;
  onSaveProjectFile?: (projectId: string, fileName: string, content: string, language: string) => void;
  onUpsertProject?: (project: WorkspaceProject, makeActive?: boolean) => void;
  onUpdateProjectVerification?: (
    projectId: string,
    status: ProjectBuildStatus,
    report: ProjectVerificationReport
  ) => void;
  onRenameProjectFile?: (projectId: string, fileId: string, newName: string) => void;
  onDeleteProjectFile?: (projectId: string, fileId: string) => void;
  onSelectActiveProject?: (projectId: string) => void;
  onSaveToVault?: (title: string, content: string, tags: string[]) => void;
  onClose: () => void;
  onOpenAppBuilder: () => void;
  onOpenGameBuilder: () => void;
  onOpenMemorySettings: () => void;
  onOpenLiveCamera: () => void;
  onSendToChat?: (title: string, markdownContent: string) => void;
  totalChats?: number;
}

interface SlideItem {
  title: string;
  subtitle?: string;
  bullets: string[];
  accent?: string;
  notes?: string;
}

interface TerminalLine {
  id: string;
  kind: 'input' | 'output' | 'error' | 'info';
  text: string;
}

const DEFAULT_STUDIO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>HUSKGENIX Live Preview</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: radial-gradient(circle at top, #18181D, #09090B 68%);
      color: #F5F5F7;
      font-family: system-ui, -apple-system, sans-serif;
      padding: 24px;
    }
    .card {
      max-width: 460px;
      width: 100%;
      background: #111114;
      border: 1px solid #292930;
      border-radius: 20px;
      padding: 28px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    }
    h1 { font-size: 22px; margin-bottom: 8px; color: #62D9FF; }
    p { font-size: 14px; color: #A1A1AA; line-height: 1.6; margin-bottom: 18px; }
    button {
      background: #438BFF;
      color: #FFFFFF;
      border: 0;
      padding: 10px 18px;
      border-radius: 10px;
      font-weight: 700;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>Creative Studio · Coding Studio</h1>
    <p>Edit HTML, CSS, and JavaScript or prompt RIO 9.0 ULTRA to synthesize complete interactive modules with instant live preview.</p>
    <button onclick="this.innerText='Pulse Activated (' + (++window.c || (window.c=1)) + ')'">Trigger Interaction</button>
  </div>
</body>
</html>`;

const DEFAULT_SVG_ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <defs>
    <radialGradient id="sky" cx="50%" cy="35%" r="75%">
      <stop offset="0%" stop-color="#1C1C22"/>
      <stop offset="55%" stop-color="#111114"/>
      <stop offset="100%" stop-color="#09090B"/>
    </radialGradient>
    <linearGradient id="cyanBeam" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#438BFF"/>
      <stop offset="100%" stop-color="#62D9FF"/>
    </linearGradient>
  </defs>
  <rect width="800" height="500" fill="url(#sky)"/>
  <circle cx="400" cy="210" r="115" fill="none" stroke="#438BFF" stroke-opacity="0.4" stroke-width="2"/>
  <circle cx="400" cy="210" r="150" fill="none" stroke="#62D9FF" stroke-opacity="0.2" stroke-dasharray="8 8" stroke-width="1.5"/>
  <polygon points="140,390 290,235 420,390" fill="#18181D" stroke="#62D9FF" stroke-opacity="0.3"/>
  <polygon points="340,390 510,205 680,390" fill="#111114" stroke="#438BFF" stroke-opacity="0.4"/>
  <rect x="0" y="390" width="800" height="110" fill="#09090B"/>
  <line x1="0" y1="390" x2="800" y2="390" stroke="url(#cyanBeam)" stroke-width="2.5"/>
  <text x="400" y="452" text-anchor="middle" fill="#F5F5F7" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="4">HUSKGENIX HORIZON</text>
</svg>`;

const DEFAULT_VIDEO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; overflow: hidden; background: #09090B; }
  canvas { width: 100%; height: 100%; display: block; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
const c = document.getElementById('c');
const ctx = c.getContext('2d');
function resize(){ c.width = innerWidth; c.height = innerHeight; }
resize(); addEventListener('resize', resize);
let t = 0;
function loop(){
  t += 0.018;
  const w = c.width, h = c.height;
  ctx.fillStyle = 'rgba(9, 9, 11, 0.24)';
  ctx.fillRect(0, 0, w, h);
  for(let i = 0; i < 42; i++){
    const a = (i / 42) * Math.PI * 2 + t * 0.4;
    const r = Math.min(w, h) * (0.16 + 0.14 * Math.sin(t * 1.4 + i * 0.3));
    const x = w/2 + Math.cos(a) * r;
    const y = h/2 + Math.sin(a * 1.2) * r * 0.68;
    ctx.beginPath();
    ctx.arc(x, y, 2.5 + Math.sin(t + i) * 1.5, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#438BFF' : '#62D9FF';
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(67, 139, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(w/2, h/2, Math.min(w, h) * 0.24, t, t + Math.PI * 1.35);
  ctx.stroke();
  requestAnimationFrame(loop);
}
loop();
</script>
</body>
</html>`;

const DEFAULT_SLIDES: SlideItem[] = [
  {
    title: 'HUSKGENIX',
    subtitle: 'THE NEXT EVOLUTION OF INTELLIGENCE.',
    bullets: [
      'Engineered by Sagar Soni at HUSKGENIX',
      'Powered by RIO 9.0 & Multimodal Live Engine',
      'Unified Creative Studio, Game Builder & Agent Mode Workflows',
    ],
    notes: 'Opening slide introducing the HUSKGENIX platform vision.',
  },
  {
    title: 'Creative Studio Modules',
    subtitle: 'From Prompt to Production in Real Time',
    bullets: [
      'App Builder & Coding Studio with Live Preview',
      'Three.js 3D WebGL & Unreal Engine 5 C++ Game Builder',
      'Smart Memory & Searchable Live Workspace',
    ],
    notes: 'Highlight the end-to-end engineering suite.',
  },
  {
    title: 'Voice Mode & Visual Intelligence',
    subtitle: 'Natural Spoken Voice & Real-Time Camera Stream',
    bullets: [
      'Sub-second bidirectional voice conversation',
      'Voice Mode camera reasoning across code & hardware',
      'Loud Speak speaker gain boost for crystal clarity',
    ],
    notes: 'Closing slide emphasizing real-time multimodal interaction.',
  },
];

function stripStudioThinking(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<(?:thinking|think)>[\s\S]*?(?=(\{|\[|```|<svg|<!DOCTYPE|<html|$))/i, '')
    .trim();
}

async function streamRioText(
  prompt: string,
  systemInstruction: string,
  webOptions?: {
    authToken?: string | null;
    webSearchMode?: WebSearchMode;
    searchProviderPref?: SearchProviderPref;
    projectId?: string;
    extensionPermissions?: ExtensionPermission[];
  }
): Promise<string> {
  const res = await fetch('/api/rio/chat', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Husk9-Workspace-Id': getWorkspaceClientId(),
      'X-Requested-With': 'XMLHttpRequest',
      ...(webOptions?.authToken ? { Authorization: `Bearer ${webOptions.authToken}` } : {}),
    },
    body: JSON.stringify({
      modelType: 'husk9-studio',
      customSystemInstruction: systemInstruction,
      messages: [{ role: 'user', text: prompt }],
      webSearchMode: webOptions?.webSearchMode ?? 'auto',
      searchProviderPref: webOptions?.searchProviderPref ?? 'auto',
      projectId: webOptions?.projectId,
      extensionPermissions: webOptions?.extensionPermissions,
    }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error || `Server responded with ${res.status}`);
  }
  const reader = res.body?.getReader();
  const decoder = new TextDecoder('utf-8');
  let output = '';
  let doneStream = false;

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') {
      doneStream = true;
      return;
    }
    let parsed: { text?: string; error?: string } | null = null;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    if (parsed?.error) {
      throw new Error(parsed.error);
    }
    if (parsed?.text) output += parsed.text;
  };

  if (reader) {
    let buffer = '';
    while (!doneStream) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        processLine(line);
        if (doneStream) break;
      }
    }
    if (!doneStream && buffer.trim()) {
      processLine(buffer);
    }
  }
  return output;
}

export const StudioSuiteModal: React.FC<StudioSuiteModalProps> = ({
  isOpen,
  initialTab = 'coding',
  initialFile = null,
  initialCodePayload = null,
  projects = [],
  webSearchMode = 'auto',
  searchProviderPref = 'auto',
  activeProjectId,
  extensionPermissions,
  authToken,
  onSaveProjectFile,
  onUpsertProject,
  onUpdateProjectVerification,
  onRenameProjectFile,
  onDeleteProjectFile,
  onSelectActiveProject,
  onSaveToVault,
  onClose,
  onOpenAppBuilder,
  onOpenGameBuilder,
  onOpenMemorySettings,
  onOpenLiveCamera,
  onSendToChat,
  totalChats = 0,
}) => {
  const [activeTab, setActiveTab] = useState<StudioModuleTab>(initialTab);

  // Coding Studio & Live Preview state
  const [codePrompt, setCodePrompt] = useState('');
  const [codeSource, setCodeSource] = useState(DEFAULT_STUDIO_HTML);
  const [codeFileName, setCodeFileName] = useState('index.html');
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewRuntimeErrors, setPreviewRuntimeErrors] = useState<string[]>([]);
  const [isCodingBusy, setIsCodingBusy] = useState(false);
  const [isBuildingAgent, setIsBuildingAgent] = useState(false);
  const [isFixingProject, setIsFixingProject] = useState(false);
  const [isRunningRuntimeTests, setIsRunningRuntimeTests] = useState(false);
  const [buildStatusText, setBuildStatusText] = useState<string | null>(null);
  const [localBuildStatus, setLocalBuildStatus] = useState<ProjectBuildStatus>('Runtime Pending');
  const [localVerificationReport, setLocalVerificationReport] = useState<
    ProjectVerificationReport | undefined
  >(undefined);
  const [copiedCode, setCopiedCode] = useState(false);
  const [creatingNewFile, setCreatingNewFile] = useState(false);
  const [newFileNameInput, setNewFileNameInput] = useState('');
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renameFileValue, setRenameFileValue] = useState('');
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  // AI Writing Studio state
  const [writingTopic, setWritingTopic] = useState('');
  const [writingFormat, setWritingFormat] = useState<'article' | 'spec' | 'pitch' | 'script' | 'hindi'>('article');
  const [writingTitle, setWritingTitle] = useState('HUSKGENIX Editorial Draft');
  const [writingDraft, setWritingDraft] = useState(
    '# HUSKGENIX · Writing Studio\n\nCraft technical architecture specs, articles, product briefs, scripts, and bilingual Hindi/English prose with RIO 9.0 ULTRA.\n\n- Click **Generate Draft** or use quick transformations (**Expand**, **Polish**, **Translate to Hindi**).\n- Export directly as Markdown or save into your Live Workspace Project / Knowledge Vault.'
  );
  const [isWritingBusy, setIsWritingBusy] = useState(false);
  const [selectedSaveProjectId, setSelectedSaveProjectId] = useState(activeProjectId || projects[0]?.id || '');
  const [studioSaveNotice, setStudioSaveNotice] = useState<string | null>(null);

  // Terminal state
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([
    { id: 't-1', kind: 'info', text: 'Creative Studio Execution Terminal · Isolated Sandbox Ready' },
    { id: 't-2', kind: 'output', text: 'Commands: run | /fix | /build <prompt> | /files | /open <file> | /preview | calc <expr> | ai <prompt> | /help' },
  ]);
  const [terminalInput, setTerminalInput] = useState('');
  const [isTerminalBusy, setIsTerminalBusy] = useState(false);
  const terminalEndRef = useRef<HTMLDivElement | null>(null);

  // Image Generation state
  const [imagePrompt, setImagePrompt] = useState('Futuristic glowing cyber blue husky standing on an arctic neon cliff');
  const [imageStyle, setImageStyle] = useState<'cyber-blue' | 'architectural' | 'minimal-vector' | 'sci-fi'>('cyber-blue');
  const [generatedSvg, setGeneratedSvg] = useState(DEFAULT_SVG_ART);
  const [isImageBusy, setIsImageBusy] = useState(false);

  // Video Generation state
  const [videoPrompt, setVideoPrompt] = useState('Orbiting cyan particle constellation over deep navy cosmos with pulse rings');
  const [videoHtml, setVideoHtml] = useState(DEFAULT_VIDEO_HTML);
  const [videoKey, setVideoKey] = useState(0);
  const [isVideoPlaying, setIsVideoPlaying] = useState(true);
  const [isVideoBusy, setIsVideoBusy] = useState(false);

  // PPT Creator state
  const [pptPrompt, setPptPrompt] = useState('HUSKGENIX Ecosystem Architecture & Roadmap');
  const [slides, setSlides] = useState<SlideItem[]>(DEFAULT_SLIDES);
  const [slideIdx, setSlideIdx] = useState(0);
  const [isPptBusy, setIsPptBusy] = useState(false);

  const activeStudioProject = useMemo(() => {
    const preferredId = selectedSaveProjectId || activeProjectId;
    return projects.find((p) => p.id === preferredId) || projects[0] || null;
  }, [projects, selectedSaveProjectId, activeProjectId]);

  const appendTerminal = (kind: TerminalLine['kind'], text: string) => {
    setTerminalLines((prev) => [
      ...prev.slice(-180),
      { id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind, text },
    ]);
  };

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setPreviewRuntimeErrors([]);

    if (initialFile) {
      setSelectedSaveProjectId(initialFile.projectId);
      setActiveFileId(initialFile.file.id);
      if (initialTab === 'writing' || initialFile.file.language === 'markdown') {
        setWritingTitle(initialFile.file.name);
        setWritingDraft(initialFile.file.content);
      } else {
        setCodeFileName(initialFile.file.name);
        setCodeSource(initialFile.file.content);
      }
      return;
    }

    if (initialCodePayload) {
      if (initialCodePayload.projectId) {
        setSelectedSaveProjectId(initialCodePayload.projectId);
      }
      setActiveFileId(null);
      if (initialCodePayload.fileName) {
        setCodeFileName(initialCodePayload.fileName);
      }
      if (initialCodePayload.content) {
        setCodeSource(initialCodePayload.content);
      }
      if (Array.isArray(initialCodePayload.terminalLogs) && initialCodePayload.terminalLogs.length > 0) {
        setTerminalLines([
          { id: 't-head', kind: 'info', text: 'HUSKGENIX Project Agent · Sandbox Execution Log' },
          ...initialCodePayload.terminalLogs.map((l, idx) => ({
            id: `t-init-${Date.now()}-${idx}`,
            kind: l.kind,
            text: l.text,
          })),
        ]);
      }
      return;
    }

    const targetProj =
      projects.find((p) => p.id === (selectedSaveProjectId || activeProjectId)) || projects[0];
    if (targetProj) {
      setSelectedSaveProjectId(targetProj.id);
      const entry =
        targetProj.files.find((f) => f.name.toLowerCase() === 'index.html') || targetProj.files[0];
      if (entry) {
        setActiveFileId(entry.id);
        setCodeFileName(entry.name);
        setCodeSource(entry.content);
      }
    }
  }, [isOpen, initialTab, initialFile, initialCodePayload]);

  useEffect(() => {
    if (!isOpen) return;
    if (activeStudioProject) {
      setLocalBuildStatus(
        activeStudioProject.buildStatus ||
          activeStudioProject.verificationReport?.status ||
          'Runtime Pending'
      );
      setLocalVerificationReport(activeStudioProject.verificationReport);
    }
  }, [isOpen, activeStudioProject?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePreviewMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || data.source !== 'husk9-preview') return;

      if (data.type === 'runtime-report' && data.report && typeof data.report === 'object') {
        const telemetry = data.report as PreviewRuntimeTelemetryPayload;
        const filesForAudit = getWorkingProjectFiles();
        const kind = activeStudioProject?.kind || 'app';
        const baseReport =
          activeStudioProject?.verificationReport ||
          localVerificationReport ||
          buildServerVerificationReport({
            files: filesForAudit,
            plannedFiles: activeStudioProject?.plannedFiles || [],
            staticResult: verifyProjectStaticIntegrity(
              filesForAudit,
              activeStudioProject?.plannedFiles || [],
              kind
            ),
            sandboxResult: { ok: true, totalDurationMs: 0, checks: [] },
            projectKind: kind,
          });
        const nextReport = applyRuntimeTelemetryToReport(
          baseReport,
          filesForAudit,
          telemetry,
          kind
        );
        setLocalBuildStatus(nextReport.status);
        setLocalVerificationReport(nextReport);
        setIsRunningRuntimeTests(false);
        if (activeStudioProject?.id) {
          onUpdateProjectVerification?.(activeStudioProject.id, nextReport.status, nextReport);
        }
        const fpsNote =
          typeof nextReport.measurements?.measuredFps === 'number'
            ? ` · ${nextReport.measurements.measuredFps} FPS measured`
            : '';
        appendTerminal(
          nextReport.status === 'Verified' ? 'info' : 'error',
          `[LIVE PREVIEW ${nextReport.status.toUpperCase()}] DOM ${nextReport.measurements?.domChildCount ?? 0} nodes · ${nextReport.measurements?.bootDurationMs ?? 0}ms boot${fpsNote} · Errors: ${nextReport.measurements?.runtimeErrorCount ?? 0}`
        );
        return;
      }

      const msgText = String(data.text || '').trim();
      if (!msgText) return;
      if (data.type === 'error' || data.level === 'error') {
        setPreviewRuntimeErrors((prev) =>
          prev.includes(msgText) ? prev : [...prev.slice(-4), msgText]
        );
        setLocalBuildStatus('Failed');
        appendTerminal('error', `[PREVIEW RUNTIME ERROR] ${msgText}`);
      } else if (data.type === 'console') {
        appendTerminal(
          data.level === 'warn' ? 'info' : 'output',
          `[console.${data.level || 'log'}] ${msgText}`
        );
      }
    };
    window.addEventListener('message', handlePreviewMessage);
    return () => window.removeEventListener('message', handlePreviewMessage);
  }, [isOpen, activeStudioProject, localVerificationReport, codeFileName, codeSource]);

  useEffect(() => {
    if (!isRunningRuntimeTests) return;
    const timeout = setTimeout(() => {
      setIsRunningRuntimeTests(false);
    }, 4500);
    return () => clearTimeout(timeout);
  }, [isRunningRuntimeTests]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [terminalLines]);

  useEffect(() => {
    if (!studioSaveNotice) return;
    const t = setTimeout(() => setStudioSaveNotice(null), 5200);
    return () => clearTimeout(t);
  }, [studioSaveNotice]);

  const getWorkingProjectFiles = (): ProjectFile[] => {
    const cleanEditorName = sanitizeWorkspaceFileName(codeFileName, 'index.html');
    const editorLang = inferLanguageFromFileName(cleanEditorName);

    // If opened directly from an assistant chat bubble with extracted snippets (not yet bound to a project)
    if (
      initialCodePayload &&
      !initialCodePayload.projectId &&
      !activeFileId &&
      Array.isArray(initialCodePayload.files) &&
      initialCodePayload.files.length > 0
    ) {
      const now = Date.now();
      let matchedChatFile = false;
      const chatFiles: ProjectFile[] = initialCodePayload.files.map((cf, idx) => {
        if (cf.name === cleanEditorName) {
          matchedChatFile = true;
          return {
            id: `chat-file-${idx}`,
            name: cleanEditorName,
            language: editorLang,
            content: codeSource,
            updatedAt: now,
          };
        }
        return {
          id: `chat-file-${idx}`,
          name: cf.name,
          language: cf.language || inferLanguageFromFileName(cf.name),
          content: cf.content,
          updatedAt: now,
        };
      });
      if (!matchedChatFile) {
        chatFiles.unshift({
          id: 'chat-active',
          name: cleanEditorName,
          language: editorLang,
          content: codeSource,
          updatedAt: now,
        });
      }
      return chatFiles;
    }

    const baseFiles = activeStudioProject?.files || [];
    if (baseFiles.length === 0) {
      return [
        {
          id: activeFileId || 'scratch-file',
          name: cleanEditorName,
          language: editorLang,
          content: codeSource,
          updatedAt: Date.now(),
        },
      ];
    }

    let matched = false;
    const updated = baseFiles.map((f) => {
      if ((activeFileId && f.id === activeFileId) || f.name === cleanEditorName) {
        matched = true;
        return { ...f, name: cleanEditorName, language: editorLang, content: codeSource };
      }
      return f;
    });

    if (!matched) {
      return updated;
    }
    return updated;
  };

  const workingFilesForPreview = getWorkingProjectFiles();
  const bundledPreviewHtml = useMemo(
    () => bundleProjectToHtml(workingFilesForPreview, codeFileName),
    [workingFilesForPreview, codeFileName]
  );

  const effectiveProjectStatus: ProjectBuildStatus = isBuildingAgent
    ? localBuildStatus
    : isRunningRuntimeTests
    ? 'Testing'
    : activeStudioProject?.buildStatus || localBuildStatus;

  const effectiveVerificationReport: ProjectVerificationReport = useMemo(() => {
    if (activeStudioProject?.verificationReport) {
      return activeStudioProject.verificationReport;
    }
    if (localVerificationReport) {
      return localVerificationReport;
    }
    const kind = activeStudioProject?.kind || 'app';
    return buildServerVerificationReport({
      files: workingFilesForPreview,
      plannedFiles: activeStudioProject?.plannedFiles || [],
      staticResult: verifyProjectStaticIntegrity(
        workingFilesForPreview,
        activeStudioProject?.plannedFiles || [],
        kind
      ),
      sandboxResult: { ok: true, totalDurationMs: 0, checks: [] },
      projectKind: kind,
    });
  }, [activeStudioProject, localVerificationReport, workingFilesForPreview]);

  const triggerPreviewRuntimeTests = () => {
    setPreviewRuntimeErrors([]);
    setIsRunningRuntimeTests(true);
    setLocalBuildStatus('Testing');
    const win = previewIframeRef.current?.contentWindow;
    if (win) {
      try {
        win.postMessage({ source: 'husk9-host', command: 'run-runtime-tests' }, '*');
        return;
      } catch {
        // Fallback to reloading iframe
      }
    }
    setPreviewKey((k) => k + 1);
  };

  if (!isOpen) return null;

  const extractHtmlOrCode = (raw: string): string => {
    const cleanRaw = stripStudioThinking(raw);
    const fenced = cleanRaw.match(/```(?:html|htm|svg)?\s*\r?\n([\s\S]*?)```/i);
    if (fenced?.[1]) return fenced[1].trim();
    return cleanRaw.trim();
  };

  const commitActiveEditorToProject = (silent = false) => {
    if (!onSaveProjectFile || !activeStudioProject) return;
    const cleanName = sanitizeWorkspaceFileName(codeFileName, 'index.html');
    const lang = inferLanguageFromFileName(cleanName);
    onSaveProjectFile(activeStudioProject.id, cleanName, codeSource, lang);
    if (!silent) setStudioSaveNotice(`Saved ${cleanName}`);
  };

  const handleSelectProject = (projectId: string) => {
    setSelectedSaveProjectId(projectId);
    onSelectActiveProject?.(projectId);
    const nextProj = projects.find((p) => p.id === projectId);
    if (nextProj && nextProj.files.length > 0) {
      const entry =
        nextProj.files.find((f) => f.name.toLowerCase() === 'index.html') || nextProj.files[0];
      setActiveFileId(entry.id);
      setCodeFileName(entry.name);
      setCodeSource(entry.content);
      setPreviewRuntimeErrors([]);
      setPreviewKey((k) => k + 1);
    }
  };

  const handleOpenProjectFile = (file: ProjectFile) => {
    if (activeStudioProject && onSaveProjectFile && activeFileId && activeFileId !== file.id) {
      commitActiveEditorToProject(true);
    }
    setActiveFileId(file.id);
    setCodeFileName(file.name);
    setCodeSource(file.content);
  };

  const handleCreateNewFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudioProject || !onSaveProjectFile) return;
    const cleanName = sanitizeWorkspaceFileName(newFileNameInput, '');
    if (!cleanName) return;
    const lang = inferLanguageFromFileName(cleanName);
    const starter =
      lang === 'html'
        ? '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>HUSKGENIX Module</title>\n</head>\n<body>\n  <div id="app"></div>\n</body>\n</html>\n'
        : lang === 'css'
        ? ':root {\n  --bg: #09090B;\n  --accent: #62D9FF;\n}\nbody {\n  margin: 0;\n  background: var(--bg);\n  color: #F5F5F7;\n  font-family: system-ui, sans-serif;\n}\n'
        : lang === 'json'
        ? '{\n  "name": "huskgenix-module"\n}\n'
        : `// ${cleanName} — HUSKGENIX Workspace\nconsole.log("${cleanName} initialized");\n`;

    onSaveProjectFile(activeStudioProject.id, cleanName, starter, lang);
    setCodeFileName(cleanName);
    setCodeSource(starter);
    setActiveFileId(null);
    setNewFileNameInput('');
    setCreatingNewFile(false);
    setStudioSaveNotice(`Created ${cleanName}`);
  };

  const handleBuildMultiFileProject = async (
    explicitPrompt?: string,
    targetExistingProjectId?: string
  ) => {
    const q = (explicitPrompt ?? codePrompt).trim();
    if (!q || isBuildingAgent || isCodingBusy) return;
    setIsBuildingAgent(true);
    setLocalBuildStatus('Planning');
    setBuildStatusText('Planning · Initializing Rio Project Agent...');
    setPreviewRuntimeErrors([]);
    appendTerminal('info', `$ rio-agent build "${q}"`);

    const studioHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Husk9-Workspace-Id': getWorkspaceClientId(),
      'X-Requested-With': 'XMLHttpRequest',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    };

    try {
      const res = await fetch('/api/rio/build-project', {
        method: 'POST',
        credentials: 'same-origin',
        headers: studioHeaders,
        body: JSON.stringify({
          prompt: q,
          projectId: targetExistingProjectId || undefined,
          projectKind: 'app',
          existingFiles: activeStudioProject?.files || [],
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Build request failed (${res.status})`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      if (reader) {
        let buffer = '';
        let latestBuiltProject: WorkspaceProject | null = null;
        let streamDone = false;

        const processBuildLine = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) return;
          const raw = trimmed.slice(5).trim();
          if (!raw) return;
          if (raw === '[DONE]') {
            streamDone = true;
            return;
          }
          let parsed: any = null;
          try {
            parsed = JSON.parse(raw);
          } catch {
            return;
          }
          if (parsed?.projectStatus) {
            setLocalBuildStatus(parsed.projectStatus as ProjectBuildStatus);
          }
          if (parsed?.verificationReport) {
            setLocalVerificationReport(parsed.verificationReport as ProjectVerificationReport);
          }
          if (parsed?.statusText) {
            setBuildStatusText(String(parsed.statusText));
          }
          if (parsed?.terminalLine?.text) {
            appendTerminal(parsed.terminalLine.kind || 'output', String(parsed.terminalLine.text));
          }
          if (parsed?.project && Array.isArray(parsed.project.files)) {
            latestBuiltProject = parsed.project as WorkspaceProject;
            onUpsertProject?.(latestBuiltProject, true);
            setSelectedSaveProjectId(latestBuiltProject.id);
            const entry =
              latestBuiltProject.files.find((f) => f.name.toLowerCase() === 'index.html') ||
              latestBuiltProject.files[0];
            if (entry) {
              setActiveFileId(entry.id);
              setCodeFileName(entry.name);
              setCodeSource(entry.content);
            }
          }
          if (parsed?.error) {
            throw new Error(parsed.error);
          }
          if (parsed?.stage === 'preview-ready' && latestBuiltProject) {
            const nextStatus: ProjectBuildStatus =
              parsed.projectStatus === 'Failed' ? 'Failed' : 'Running';
            setLocalBuildStatus(nextStatus);
            setPreviewKey((k) => k + 1);
            setStudioSaveNotice(
              `Files Created (${latestBuiltProject.files.length}) · Running Live Preview runtime check...`
            );
          }
        };

        while (!streamDone) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            processBuildLine(line);
            if (streamDone) break;
          }
        }
        if (!streamDone && buffer.trim()) {
          processBuildLine(buffer);
        }
      }
      setCodePrompt('');
      setActiveTab('preview');
    } catch (err: any) {
      setLocalBuildStatus('Failed');
      appendTerminal('error', err?.message || 'Project build failed.');
      setStudioSaveNotice(err?.message || 'Project build failed.');
    } finally {
      setIsBuildingAgent(false);
      setBuildStatusText(null);
    }
  };

  const handleExecuteProjectInSandbox = async () => {
    if (isTerminalBusy) return;
    const filesToRun = getWorkingProjectFiles();
    const kind = activeStudioProject?.kind || 'app';
    const staticCheck = verifyProjectStaticIntegrity(
      filesToRun,
      activeStudioProject?.plannedFiles || [],
      kind
    );
    setIsTerminalBusy(true);
    appendTerminal(
      'input',
      `$ verify-static + run-sandbox (${filesToRun.length} file${filesToRun.length === 1 ? '' : 's'})`
    );
    try {
      const res = await fetch('/api/tools/execute', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ files: filesToRun }),
      });
      const data = await res.json().catch(() => ({}));
      const report = buildServerVerificationReport({
        files: filesToRun,
        plannedFiles: activeStudioProject?.plannedFiles || [],
        staticResult: staticCheck,
        sandboxResult: {
          ok: Boolean(data.ok),
          totalDurationMs: Number(data.durationMs || 0),
          checks: Array.isArray(data.checks) ? data.checks : [],
          summaryError: data.error,
        },
        projectKind: kind,
      });
      setLocalBuildStatus(report.status);
      setLocalVerificationReport(report);
      if (activeStudioProject?.id) {
        onUpdateProjectVerification?.(activeStudioProject.id, report.status, report);
      }

      if (Array.isArray(data.logs)) {
        for (const logLine of data.logs) {
          appendTerminal(
            String(logLine).startsWith('[ERROR') ? 'error' : 'output',
            String(logLine)
          );
        }
      }
      if (!res.ok || report.status === 'Failed') {
        const errMsg =
          staticCheck.summaryError || data.error || 'Static or Node VM sandbox checks failed.';
        appendTerminal('error', errMsg);
        setPreviewRuntimeErrors((prev) =>
          prev.includes(errMsg) ? prev : [...prev.slice(-4), errMsg]
        );
      } else {
        appendTerminal(
          'info',
          `[RUNTIME PENDING] Static checks + Node VM checks completed in ${data.durationMs ?? 0}ms. Open Live Preview to verify browser rendering & UI runtime.`
        );
      }
    } catch (err: any) {
      setLocalBuildStatus('Failed');
      appendTerminal('error', err?.message || 'Sandbox request failed.');
    } finally {
      setIsTerminalBusy(false);
    }
  };

  const handleFixProjectErrors = async (explicitError?: string) => {
    if (isFixingProject) return;
    const currentFiles = getWorkingProjectFiles();
    setIsFixingProject(true);
    setLocalBuildStatus('Building');
    setStudioSaveNotice('RIO 9.0 ULTRA inspecting & repairing errors...');
    appendTerminal('info', '[RIO AUTO-FIX] Analyzing project errors & regenerating fixed files...');
    try {
      const res = await fetch('/api/rio/fix-project', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          projectId: activeStudioProject?.id || undefined,
          projectName: activeStudioProject?.name || 'HUSKGENIX Workspace Project',
          projectKind: activeStudioProject?.kind || 'app',
          plannedFiles: activeStudioProject?.plannedFiles || [],
          files: currentFiles,
          errorMessage: explicitError || previewRuntimeErrors.join('\n'),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Auto-fix failed.');
      }

      if (data.verificationReport) {
        setLocalVerificationReport(data.verificationReport as ProjectVerificationReport);
      }
      const nextStatus: ProjectBuildStatus =
        data.verificationReport?.status === 'Failed' ? 'Failed' : 'Running';
      setLocalBuildStatus(nextStatus);

      if (data.project && onUpsertProject) {
        onUpsertProject(data.project as WorkspaceProject, true);
        const match = (data.project.files as ProjectFile[]).find(
          (f) => f.name === codeFileName
        ) || data.project.files[0];
        if (match) {
          setActiveFileId(match.id);
          setCodeFileName(match.name);
          setCodeSource(match.content);
        }
      } else if (Array.isArray(data.files) && activeStudioProject && onSaveProjectFile) {
        for (const f of data.files) {
          onSaveProjectFile(
            activeStudioProject.id,
            f.name,
            f.content,
            f.language || inferLanguageFromFileName(f.name)
          );
          if (f.name === codeFileName) {
            setCodeSource(f.content);
          }
        }
      }

      setPreviewRuntimeErrors([]);
      setPreviewKey((k) => k + 1);
      appendTerminal(
        data.executionResult?.ok ? 'info' : 'error',
        `[RIO AUTO-FIX] ${data.summary || data.message || 'Project files updated.'}`
      );
      setStudioSaveNotice(data.summary || 'Errors repaired · Running Live Preview check...');
    } catch (err: any) {
      setLocalBuildStatus('Failed');
      appendTerminal('error', err?.message || 'Auto-fix failed.');
      setStudioSaveNotice(err?.message || 'Auto-fix failed.');
    } finally {
      setIsFixingProject(false);
    }
  };

  // --- Coding Studio Handler ---
  const handleSynthesizeCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = codePrompt.trim();
    if (!q || isCodingBusy || isBuildingAgent) return;
    setIsCodingBusy(true);
    const studioWebOpts = {
      authToken,
      webSearchMode,
      searchProviderPref,
      projectId: activeProjectId || selectedSaveProjectId || undefined,
      extensionPermissions,
    };
    try {
      const raw = await streamRioText(
        `Update or generate complete code for file "${codeFileName}" fulfilling: ${q}. Output ONLY a single code block with complete working code.`,
        'You are HUSKGENIX Coding Studio. Return complete, working code inside a single fenced code block without placeholders.',
        studioWebOpts
      );
      const clean = extractHtmlOrCode(raw);
      if (clean) {
        setCodeSource(clean);
        if (activeStudioProject && onSaveProjectFile) {
          onSaveProjectFile(
            activeStudioProject.id,
            codeFileName,
            clean,
            inferLanguageFromFileName(codeFileName)
          );
        }
        setPreviewKey((k) => k + 1);
        setStudioSaveNotice(`Updated ${codeFileName}`);
      }
    } catch (err: any) {
      setStudioSaveNotice(err?.message || 'Code synthesis failed. Please retry.');
    } finally {
      setIsCodingBusy(false);
    }
  };

  const handleTerminalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = terminalInput.trim();
    if (!cmd || isTerminalBusy) return;
    setTerminalInput('');
    appendTerminal('input', `$ ${cmd}`);

    const lower = cmd.toLowerCase();
    if (lower === '/help' || lower === 'help') {
      appendTerminal(
        'info',
        'HUSKGENIX Execution Terminal Commands:\n  run / exec         Run & verify active workspace project files in Node VM sandbox\n  /fix               Inspect preview/sandbox errors and repair project files with Rio\n  /build <prompt>    Create a full multi-file project in workspace & launch preview\n  /files | ls        List files in the active workspace project\n  /open <file>       Open a workspace file in Coding Studio\n  /preview           Jump to Live Preview\n  calc <expr>        Deterministic math evaluator (e.g. calc sqrt(144) * 3)\n  ai <prompt>        Ask RIO 9.0 directly\n  /memories | /stats Inspect Memory Vault or Workspace stats\n  /clear             Clear terminal output\n  <js code>          Execute JavaScript in isolated backend Node VM sandbox'
      );
      return;
    }
    if (lower === '/clear' || lower === 'clear') {
      setTerminalLines([]);
      return;
    }
    if (lower === 'run' || lower === '/run' || lower === 'exec') {
      await handleExecuteProjectInSandbox();
      return;
    }
    if (lower === '/fix' || lower === 'fix') {
      await handleFixProjectErrors();
      return;
    }
    if (lower.startsWith('/build ')) {
      const promptArg = cmd.slice(7).trim();
      if (promptArg) {
        await handleBuildMultiFileProject(promptArg);
      }
      return;
    }
    if (lower === '/files' || lower === 'ls') {
      const files = getWorkingProjectFiles();
      appendTerminal(
        'output',
        files.length === 0
          ? 'No files in active project.'
          : files
              .map(
                (f) =>
                  `${f.name === codeFileName ? '* ' : '  '}${f.name.padEnd(22)} (${f.language} · ${f.content.length} chars)`
              )
              .join('\n')
      );
      return;
    }
    if (lower.startsWith('/open ')) {
      const targetName = cmd.slice(6).trim().toLowerCase();
      const found = getWorkingProjectFiles().find((f) => f.name.toLowerCase() === targetName);
      if (found) {
        handleOpenProjectFile(found);
        setActiveTab('coding');
        appendTerminal('info', `Opened ${found.name} in Coding Studio.`);
      } else {
        appendTerminal('error', `File not found in workspace: ${targetName}`);
      }
      return;
    }
    if (lower === '/memories') {
      const mems = loadMemories();
      appendTerminal(
        'output',
        mems.length === 0
          ? 'Memory Vault is empty.'
          : mems.map((m) => `[${m.category.toUpperCase()}] ${m.title}: ${m.content}`).join('\n')
      );
      return;
    }
    if (lower === '/stats') {
      const mems = loadMemories();
      appendTerminal(
        'output',
        `HUSKGENIX OS · Active Project: ${activeStudioProject?.name || 'Scratch'} (${workingFilesForPreview.length} files) · Chats: ${totalChats} · Memories: ${mems.length}`
      );
      return;
    }
    if (lower === '/preview') {
      setPreviewKey((k) => k + 1);
      setActiveTab('preview');
      return;
    }
    if (lower.startsWith('calc ')) {
      setIsTerminalBusy(true);
      try {
        const res = await fetch('/api/tools/calculate', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Husk9-Workspace-Id': getWorkspaceClientId(),
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ expression: cmd.slice(5).trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          appendTerminal('error', data.error || 'Calculation failed');
        } else {
          appendTerminal('output', `${data.expression} = ${data.formatted}`);
        }
      } catch (err: any) {
        appendTerminal('error', err?.message || 'Calculator request failed');
      } finally {
        setIsTerminalBusy(false);
      }
      return;
    }

    if (lower.startsWith('ai ')) {
      setIsTerminalBusy(true);
      try {
        const reply = await streamRioText(
          cmd.slice(3).trim(),
          'You are Rio 9.0 inside HUSKGENIX Terminal. Respond concisely in plain readable text suitable for a terminal console.',
          {
            authToken,
            webSearchMode,
            searchProviderPref,
            projectId: activeProjectId || selectedSaveProjectId || undefined,
            extensionPermissions,
          }
        );
        appendTerminal('output', stripStudioThinking(reply) || 'No response.');
      } catch (err: any) {
        appendTerminal('error', err?.message || 'AI request failed.');
      } finally {
        setIsTerminalBusy(false);
      }
      return;
    }

    // Isolated server-side Node VM sandbox execution (never client new Function)
    setIsTerminalBusy(true);
    try {
      const res = await fetch('/api/tools/execute', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ code: cmd, domMock: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.logs) && data.logs.length > 0) {
        appendTerminal('output', data.logs.join('\n'));
      }
      if (!res.ok || !data.ok) {
        appendTerminal('error', `${data.error || 'Execution error'}. Type /help for commands.`);
      } else if (data.returnValue && data.returnValue !== 'undefined') {
        appendTerminal('output', data.returnValue);
      } else if (!Array.isArray(data.logs) || data.logs.length === 0) {
        appendTerminal('info', `Executed cleanly in ${data.durationMs ?? 0}ms.`);
      }
    } catch (err: any) {
      appendTerminal('error', err?.message || 'Sandbox execution failed.');
    } finally {
      setIsTerminalBusy(false);
    }
  };

  // --- Image Generation Handler ---
  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imagePrompt.trim() || isImageBusy) return;
    setIsImageBusy(true);
    try {
      const raw = await streamRioText(
        `Create a rich, detailed, layered artistic SVG illustration (viewBox="0 0 800 500") depicting: "${imagePrompt.trim()}". Style: ${imageStyle}. Use gradients, geometric lighting, crisp silhouettes, and HUSKGENIX atmospheric electric blue/cyan tones where fitting. Output ONLY valid <svg ...>...</svg> markup.`,
        'You are an expert vector digital artist. Output ONLY complete, self-contained valid SVG XML starting with <svg and ending with </svg>.',
        { authToken, webSearchMode: 'off' }
      );
      const clean = stripStudioThinking(raw);
      const svgMatch = clean.match(/<svg[\s\S]*<\/svg>/i);
      if (svgMatch?.[0]) {
        setGeneratedSvg(svgMatch[0]);
        setStudioSaveNotice('Generated vector artwork.');
      } else {
        setStudioSaveNotice('Generated output did not contain valid SVG markup. Retry or switch models.');
      }
    } catch (err: any) {
      setStudioSaveNotice(err?.message || 'Image generation failed. Please retry.');
    } finally {
      setIsImageBusy(false);
    }
  };

  const handleDownloadPngFromSvg = () => {
    const svgBlob = new Blob([generatedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 1000;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, 1600, 1000);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `huskgenix-studio-art-${Date.now()}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  // --- Video Generation Handler ---
  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoPrompt.trim() || isVideoBusy) return;
    setIsVideoBusy(true);
    try {
      const raw = await streamRioText(
        `Create a smooth 60fps looping animated HTML5 Canvas visual motion sequence for: "${videoPrompt.trim()}". Fill the entire viewport (width: 100%, height: 100%, background: #09090B), include kinetic particles, lighting gradients, and motion choreography. Output ONLY a single self-contained \`\`\`html document.`,
        'You are a creative motion graphics director. Return a single complete HTML5 Canvas animation file inside ```html fences.',
        { authToken, webSearchMode: 'off' }
      );
      const html = extractHtmlOrCode(raw);
      if (html && /<canvas|<svg|requestAnimationFrame/i.test(html)) {
        setVideoHtml(html);
        setVideoKey((k) => k + 1);
        setIsVideoPlaying(true);
        setStudioSaveNotice('Rendered motion sequence.');
      } else {
        setStudioSaveNotice('Generated output did not contain an HTML5 Canvas animation. Retry or switch models.');
      }
    } catch (err: any) {
      setStudioSaveNotice(err?.message || 'Video generation failed. Please retry.');
    } finally {
      setIsVideoBusy(false);
    }
  };

  // --- PPT Creator Handler ---
  const handleGeneratePpt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pptPrompt.trim() || isPptBusy) return;
    setIsPptBusy(true);
    try {
      const raw = await streamRioText(
        `Create a 5-slide executive presentation deck on: "${pptPrompt.trim()}". Return ONLY a valid JSON array of objects, where each object has keys: "title" (string), "subtitle" (string), "bullets" (array of 3-4 concise strings), and "notes" (speaker note string).`,
        'Return strictly valid JSON array only, no markdown commentary.',
        { authToken, webSearchMode }
      );
      const clean = stripStudioThinking(raw);
      const jsonMatch = clean.match(/\[[\s\S]*\]/);
      if (!jsonMatch?.[0]) {
        throw new Error('Could not parse presentation slides JSON. Please retry.');
      }
      const parsed = JSON.parse(jsonMatch[0]);
      if (Array.isArray(parsed) && parsed.length > 0) {
        setSlides(parsed);
        setSlideIdx(0);
        setStudioSaveNotice(`Generated ${parsed.length}-slide deck.`);
      } else {
        throw new Error('Presentation response returned zero slides.');
      }
    } catch (err: any) {
      setStudioSaveNotice(err?.message || 'Presentation generation failed. Please retry.');
    } finally {
      setIsPptBusy(false);
    }
  };

  const handleDownloadDeckHtml = () => {
    const deckHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${pptPrompt}</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#09090B;color:#F5F5F7;display:grid;place-items:center;min-height:100vh;padding:24px;}
.slide{max-width:860px;width:100%;background:#111114;border:1px solid #292930;border-radius:24px;padding:48px;display:none;}
.slide.active{display:block;}h1{color:#F5F5F7;font-size:34px;margin:0 0 8px;}h2{color:#62D9FF;font-size:18px;font-weight:500;margin:0 0 24px;}
ul{padding-left:22px;line-height:1.9;font-size:18px;color:#D4D4D8;}button{margin:16px 6px 0;padding:10px 20px;border-radius:10px;border:0;background:#438BFF;color:#FFFFFF;font-weight:700;cursor:pointer;}</style></head>
<body>${slides.map((s, i) => `<section class="slide ${i === 0 ? 'active' : ''}"><h1>${s.title}</h1><h2>${s.subtitle || ''}</h2><ul>${(s.bullets || []).map((b) => `<li>${b}</li>`).join('')}</ul></section>`).join('')}
<div><button onclick="go(-1)">Prev</button><button onclick="go(1)">Next</button></div>
<script>let idx=0;const sl=[...document.querySelectorAll('.slide')];function go(d){sl[idx].classList.remove('active');idx=(idx+d+sl.length)%sl.length;sl[idx].classList.add('active');}</script></body></html>`;
    const blob = new Blob([deckHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `huskgenix-deck-${Date.now()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- Writing Studio Handler ---
  const handleWritingAction = async (mode: 'draft' | 'expand' | 'polish' | 'hindi') => {
    if (isWritingBusy) return;
    const topicText = writingTopic.trim();
    if (mode === 'draft' && !topicText) return;
    setIsWritingBusy(true);
    try {
      const promptMap: Record<'draft' | 'expand' | 'polish' | 'hindi', string> = {
        draft: `Write a comprehensive, polished ${writingFormat} in clean Markdown on: "${topicText}". Include structured headings, clear key points, and engaging prose.`,
        expand: `Expand the following draft with deeper insights, concrete examples, and crisp subheadings while preserving tone:\n\n${writingDraft}`,
        polish: `Edit and polish the following draft for clarity, flow, executive precision, and tight structure:\n\n${writingDraft}`,
        hindi: `Translate and culturally adapt the following Markdown document into natural Hindi (हिन्दी in Devanagari script) while preserving formatting and headings:\n\n${writingDraft}`,
      };
      const out = await streamRioText(
        promptMap[mode],
        'You are RIO 9.0 ULTRA in Creative Studio Writing Studio inside HUSKGENIX. Output clean, publication-ready Markdown without meta commentary.',
        {
          authToken,
          webSearchMode,
          searchProviderPref,
          projectId: activeProjectId || selectedSaveProjectId || undefined,
          extensionPermissions,
        }
      );
      const cleanOut = stripStudioThinking(out);
      if (cleanOut) {
        setWritingDraft(cleanOut);
        if (mode === 'draft' && topicText) {
          setWritingTitle(topicText.slice(0, 48));
        }
      }
    } catch (err: any) {
      setStudioSaveNotice(err?.message || 'Writing action failed. Please retry.');
    } finally {
      setIsWritingBusy(false);
    }
  };

  const handleDownloadWritingMd = () => {
    const safeName = (writingTitle || 'huskgenix-draft').toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
    const blob = new Blob([writingDraft], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName.endsWith('.md') ? safeName : `${safeName}.md`}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const NAV_TABS: Array<{ id: StudioModuleTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'coding', label: 'Coding Studio', icon: Code2 },
    { id: 'writing', label: 'Writing Studio', icon: PenTool },
    { id: 'preview', label: 'Live Preview', icon: Eye },
    { id: 'terminal', label: 'Terminal', icon: TerminalIcon },
    { id: 'image', label: 'Image Studio', icon: ImageIcon },
    { id: 'video', label: 'Video Studio', icon: Film },
    { id: 'ppt', label: 'Presentation Studio', icon: Presentation },
  ];

  const currentSlide = slides[slideIdx] || slides[0];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col h-[100dvh] bg-[var(--husk-bg)] text-[var(--husk-text)] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Creative Studio · HUSKGENIX"
    >
      {/* Top Studio Header */}
      <header className="min-h-14 py-1.5 px-3 sm:px-5 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <HuskyLogo size={28} />
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-tight truncate flex items-center gap-1.5">
              <span>Creative Studio</span>
            </h2>
            <p className="text-[11px] text-[var(--husk-text-muted)] hidden sm:block truncate">
              HUSKGENIX · Unified Creation Suite
            </p>
          </div>
        </div>

        {/* Quick Cross-Launcher for App Builder, Game Builder, Smart Memory & Voice Mode */}
        <div className="hidden lg:flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAppBuilder();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg husk-btn-secondary text-xs whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
            <span>App Builder</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenGameBuilder();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg husk-btn-secondary text-xs whitespace-nowrap shrink-0"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
            <span>Game Builder</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenMemorySettings();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg husk-btn-secondary text-xs whitespace-nowrap shrink-0"
          >
            <Brain className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
            <span>Smart Memory</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLiveCamera();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg husk-btn-secondary text-xs whitespace-nowrap shrink-0"
          >
            <Video className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
            <span>Voice Mode</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl husk-btn-secondary text-xs whitespace-nowrap shrink-0"
        >
          <X className="w-4 h-4" />
          <span>Close</span>
        </button>
      </header>

      {/* Module Tab Navigation Bar */}
      <div className="px-3 sm:px-5 py-2 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-contain shrink-0">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'husk-btn-primary'
                  : 'bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] border border-[var(--husk-border)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Studio Body */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {studioSaveNotice && (
          <div className="px-4 py-2 bg-[#438BFF]/12 border-b border-[#438BFF]/35 text-xs text-[var(--husk-text)] flex items-center justify-between gap-3 shrink-0">
            <span className="truncate font-medium text-[#2563EB] dark:text-[#62D9FF]">{studioSaveNotice}</span>
            <button
              type="button"
              onClick={() => setStudioSaveNotice(null)}
              className="text-[11px] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] px-2 py-0.5 rounded border border-[var(--husk-border)] shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {/* CODING STUDIO */}
        {activeTab === 'coding' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <form
              onSubmit={handleSynthesizeCode}
              className="p-3 sm:px-5 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex flex-wrap items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={codePrompt}
                onChange={(e) => setCodePrompt(e.target.value)}
                placeholder="Ask RIO 9.0 ULTRA to build a full multi-file project or update this file (e.g. 'Neon synth keyboard app')..."
                className="min-w-0 w-full sm:w-auto sm:flex-1 bg-[var(--husk-surface-2)] px-3.5 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs sm:text-sm text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none"
              />
              <button
                type="button"
                disabled={isBuildingAgent || isCodingBusy || !codePrompt.trim()}
                onClick={() => void handleBuildMultiFileProject(codePrompt, activeStudioProject?.id)}
                className="husk-btn-primary px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap"
                title="Create/update multi-file workspace project, verify in sandbox, and launch Live Preview"
              >
                <Hammer className="w-3.5 h-3.5" />
                <span>{isBuildingAgent ? 'Building Agent...' : 'Build Project'}</span>
              </button>
              <button
                type="submit"
                disabled={isCodingBusy || isBuildingAgent || !codePrompt.trim()}
                className="px-3.5 py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold text-[var(--husk-text)] flex items-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>{isCodingBusy ? 'Editing File...' : 'Edit File'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  commitActiveEditorToProject(true);
                  setLocalBuildStatus('Running');
                  setPreviewKey((k) => k + 1);
                  setActiveTab('preview');
                }}
                className="px-3.5 py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[#438BFF]/35 text-xs font-semibold text-[#2563EB] dark:text-[#62D9FF] flex items-center gap-1.5 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Run in Live Preview</span>
              </button>
              <button
                type="button"
                disabled={isTerminalBusy}
                onClick={() => {
                  setActiveTab('terminal');
                  void handleExecuteProjectInSandbox();
                }}
                className="px-3 py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold text-[var(--husk-text-secondary)] flex items-center gap-1.5 whitespace-nowrap"
                title="Run static file/import checks + isolated backend Node VM checks"
              >
                <TerminalIcon className="w-3.5 h-3.5 text-emerald-500" />
                <span>Static + Sandbox</span>
              </button>
            </form>

            {isBuildingAgent && buildStatusText && (
              <div className="px-4 py-2 bg-[#438BFF]/12 border-b border-[#438BFF]/30 text-xs text-[#2563EB] dark:text-[#62D9FF] flex items-center gap-2 shrink-0">
                <HuskLoadingAnimation size="sm" />
                <span className="truncate font-medium">{buildStatusText}</span>
              </div>
            )}

            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
              {/* Persistent Project File Explorer */}
              <aside className="w-full lg:w-64 bg-[var(--husk-surface)] border-b lg:border-b-0 lg:border-r border-[var(--husk-border)] flex flex-col shrink-0 max-h-48 lg:max-h-none overflow-hidden">
                <div className="p-2.5 border-b border-[var(--husk-border)] space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--husk-text-muted)]">
                      Project Explorer
                    </span>
                    {onSaveProjectFile && activeStudioProject && (
                      <button
                        type="button"
                        onClick={() => setCreatingNewFile((v) => !v)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#438BFF]/12 hover:bg-[#438BFF]/22 border border-[#438BFF]/30 text-[11px] font-semibold text-[#2563EB] dark:text-[#62D9FF]"
                      >
                        <Plus className="w-3 h-3" />
                        <span>File</span>
                      </button>
                    )}
                  </div>
                  {projects.length > 0 && (
                    <select
                      value={activeStudioProject?.id || ''}
                      onChange={(e) => handleSelectProject(e.target.value)}
                      aria-label="Select Workspace Project"
                      className="w-full bg-[var(--husk-surface-2)] px-2.5 py-1.5 rounded-lg border border-[var(--husk-border)] text-xs text-[var(--husk-text)] outline-none"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.files.length})
                        </option>
                      ))}
                    </select>
                  )}
                  {creatingNewFile && (
                    <form onSubmit={handleCreateNewFile} className="flex items-center gap-1">
                      <input
                        type="text"
                        value={newFileNameInput}
                        onChange={(e) => setNewFileNameInput(e.target.value)}
                        placeholder="e.g. app.js or App.jsx"
                        autoFocus
                        className="flex-1 min-w-0 bg-[var(--husk-bg)] px-2 py-1 rounded-lg border border-[#438BFF]/45 text-xs text-[var(--husk-text)] outline-none"
                      />
                      <button
                        type="submit"
                        className="px-2 py-1 rounded-lg bg-[#438BFF] text-white text-xs font-bold"
                      >
                        Add
                      </button>
                    </form>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
                  {(activeStudioProject?.files || []).map((file) => {
                    const isSelected = file.id === activeFileId || file.name === codeFileName;
                    const isRenaming = renamingFileId === file.id;
                    return (
                      <div
                        key={file.id}
                        className={`group rounded-lg px-2 py-1.5 text-xs flex items-center gap-1.5 transition-colors ${
                          isSelected
                            ? 'bg-[#438BFF]/15 border border-[#438BFF]/40 text-[var(--husk-text)]'
                            : 'hover:bg-[var(--husk-surface-2)] text-[var(--husk-text-secondary)]'
                        }`}
                      >
                        <FileCode2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                        {isRenaming ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const clean = sanitizeWorkspaceFileName(renameFileValue, file.name);
                              if (activeStudioProject && onRenameProjectFile && clean) {
                                onRenameProjectFile(activeStudioProject.id, file.id, clean);
                                if (isSelected) setCodeFileName(clean);
                              }
                              setRenamingFileId(null);
                            }}
                            className="flex-1 flex items-center gap-1 min-w-0"
                          >
                            <input
                              type="text"
                              value={renameFileValue}
                              onChange={(e) => setRenameFileValue(e.target.value)}
                              autoFocus
                              className="flex-1 min-w-0 bg-[var(--husk-bg)] px-1.5 py-0.5 rounded border border-[#438BFF]/50 text-[11px] text-[var(--husk-text)] outline-none"
                            />
                            <button type="submit" className="text-emerald-500 p-0.5" title="Confirm rename">
                              <Check className="w-3 h-3" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenProjectFile(file)}
                              className="flex-1 text-left font-mono text-[11px] truncate"
                            >
                              {file.name}
                            </button>
                            {onRenameProjectFile && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingFileId(file.id);
                                  setRenameFileValue(file.name);
                                }}
                                className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-[#438BFF] dark:hover:text-[#62D9FF]"
                                title="Rename file"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                            {onDeleteProjectFile && activeStudioProject && activeStudioProject.files.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProjectFile(activeStudioProject.id, file.id);
                                  if (isSelected) {
                                    const fallback = activeStudioProject.files.find((f) => f.id !== file.id);
                                    if (fallback) handleOpenProjectFile(fallback);
                                  }
                                }}
                                className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-rose-400"
                                title="Delete file"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* Editor + Highlighted Readout Split */}
              <div className="flex-1 min-h-[260px] grid grid-cols-1 xl:grid-cols-2 overflow-hidden">
                {/* Source Editor */}
                <div className="flex flex-col min-h-0 border-b xl:border-b-0 xl:border-r border-[var(--husk-border)] bg-[#09090B]">
                  <div className="min-h-10 py-1 px-3 sm:px-4 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex flex-wrap sm:flex-nowrap items-center justify-between text-xs shrink-0 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[#2563EB] dark:text-[#62D9FF] truncate">{codeFileName}</span>
                      {studioSaveNotice && (
                        <span className="text-[11px] text-[#2563EB] dark:text-[#62D9FF] font-medium truncate">
                          · {studioSaveNotice}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onSaveProjectFile && activeStudioProject && (
                        <button
                          type="button"
                          onClick={() => commitActiveEditorToProject(false)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#438BFF]/15 hover:bg-[#438BFF]/25 border border-[#438BFF]/35 text-[#2563EB] dark:text-[#62D9FF] text-xs"
                          title="Save file into active Workspace Project"
                        >
                          <FolderPlus className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Save File</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(codeSource);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 1800);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] text-[var(--husk-text)] text-xs"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={codeSource}
                    onChange={(e) => setCodeSource(e.target.value)}
                    spellCheck={false}
                    className="flex-1 w-full bg-[#09090B] text-[#F5F5F7] font-mono text-xs leading-relaxed p-4 outline-none resize-none"
                    aria-label="Coding Studio Source Editor"
                  />
                </div>

                {/* Syntax Highlight Readout */}
                <div className="hidden xl:flex flex-col min-h-0 bg-[var(--husk-bg)]">
                  <div className="h-10 px-4 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex items-center justify-between text-xs shrink-0">
                    <span className="font-semibold text-[var(--husk-text)]">Highlighted Readout</span>
                    <span className="text-[11px] font-mono text-[var(--husk-text-muted)] tabular-nums">
                      {codeSource.split('\n').length} lines · {workingFilesForPreview.length} bundled files
                    </span>
                  </div>
                  <pre className="flex-1 p-4 overflow-auto text-xs font-mono leading-relaxed">
                    <HighlightedCode code={codeSource} />
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* AI WRITING STUDIO */}
        {activeTab === 'writing' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
            <div className="w-full lg:w-88 max-h-[48dvh] lg:max-h-none p-4 bg-[var(--husk-surface)] border-b lg:border-b-0 lg:border-r border-[var(--husk-border)] space-y-3.5 shrink-0 overflow-y-auto">
              <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Writing Studio</span>
                </h3>
                <p className="text-xs text-[var(--husk-text-muted)] mt-1">
                  Draft specs, articles, scripts, and Hindi/English documents with RIO 9.0 ULTRA.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--husk-text-secondary)] block">Format</label>
                <select
                  value={writingFormat}
                  onChange={(e) => setWritingFormat(e.target.value as any)}
                  className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] text-xs text-[var(--husk-text)] outline-none"
                >
                  <option value="article">Deep Technical Article</option>
                  <option value="spec">Engineering Product Spec</option>
                  <option value="pitch">Executive Pitch Brief</option>
                  <option value="script">Interactive / Video Script</option>
                  <option value="hindi">Bilingual Hindi Essay / Guide</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--husk-text-secondary)] block">Topic / Prompt</label>
                <textarea
                  rows={3}
                  value={writingTopic}
                  onChange={(e) => setWritingTopic(e.target.value)}
                  placeholder="Describe what RIO 9.0 ULTRA should draft..."
                  className="w-full bg-[var(--husk-surface-2)] p-3 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs text-[var(--husk-text)] outline-none resize-none"
                />
              </div>

              <button
                type="button"
                disabled={isWritingBusy || !writingTopic.trim()}
                onClick={() => handleWritingAction('draft')}
                className="w-full husk-btn-primary py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isWritingBusy ? 'Writing...' : 'Generate Draft'}</span>
              </button>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={isWritingBusy}
                  onClick={() => handleWritingAction('expand')}
                  className="py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[11px] font-medium"
                >
                  Expand
                </button>
                <button
                  type="button"
                  disabled={isWritingBusy}
                  onClick={() => handleWritingAction('polish')}
                  className="py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[11px] font-medium"
                >
                  Polish
                </button>
                <button
                  type="button"
                  disabled={isWritingBusy}
                  onClick={() => handleWritingAction('hindi')}
                  className="py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[11px] font-medium"
                >
                  हिन्दी
                </button>
              </div>

              <div className="pt-2 border-t border-[var(--husk-border)] space-y-2">
                <button
                  type="button"
                  onClick={handleDownloadWritingMd}
                  className="w-full py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Export Markdown (.md)</span>
                </button>
                {onSaveToVault && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveToVault(writingTitle || 'Writing Studio Draft', writingDraft, ['writing-studio']);
                      setStudioSaveNotice('Saved to Knowledge Vault');
                    }}
                    className="w-full py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold"
                  >
                    Save to Knowledge Vault
                  </button>
                )}
                {onSaveProjectFile && projects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetProj = selectedSaveProjectId || projects[0]?.id;
                      if (!targetProj) return;
                      const fname = writingTitle.endsWith('.md') ? writingTitle : `${writingTitle}.md`;
                      onSaveProjectFile(targetProj, fname, writingDraft, 'markdown');
                      setStudioSaveNotice('Saved to Project');
                    }}
                    className="w-full py-2 rounded-xl bg-[#438BFF]/15 border border-[#438BFF]/35 text-[#2563EB] dark:text-[#62D9FF] text-xs font-semibold"
                  >
                    Save to Project File
                  </button>
                )}
                {onSendToChat && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToChat(writingTitle || 'Writing Studio Document', writingDraft);
                      onClose();
                    }}
                    className="w-full py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold"
                  >
                    Send Document to Chat
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-[280px] flex flex-col bg-[#09090B]">
              <div className="min-h-10 py-1 px-3 sm:px-4 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs shrink-0">
                <input
                  type="text"
                  value={writingTitle}
                  onChange={(e) => setWritingTitle(e.target.value)}
                  className="bg-transparent font-semibold text-[var(--husk-text)] outline-none flex-1 min-w-0"
                  aria-label="Document title"
                />
                <div className="flex items-center gap-3 text-[11px] font-mono text-[var(--husk-text-muted)] tabular-nums shrink-0">
                  {studioSaveNotice && <span className="text-[#2563EB] dark:text-[#62D9FF] font-sans">{studioSaveNotice}</span>}
                  <span>{writingDraft.trim() ? writingDraft.trim().split(/\s+/).length : 0} words</span>
                  <span>{Math.max(1, Math.ceil((writingDraft.trim().split(/\s+/).length || 1) / 200))} min read</span>
                </div>
              </div>
              <textarea
                value={writingDraft}
                onChange={(e) => setWritingDraft(e.target.value)}
                className="flex-1 w-full bg-[#09090B] text-[#F5F5F7] text-sm leading-relaxed p-5 outline-none resize-none font-sans"
                aria-label="Writing Studio Markdown Editor"
              />
            </div>
          </div>
        )}

        {/* LIVE PREVIEW */}
        {activeTab === 'preview' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-4 py-2 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                <span className="font-semibold truncate">
                  {activeStudioProject?.name || 'Live Preview'}
                </span>
                <span className="text-[11px] text-[var(--husk-text-muted)] hidden sm:inline tabular-nums">
                  · {workingFilesForPreview.length} file(s)
                </span>
                {(() => {
                  const statusStyle = getBuildStatusStyle(effectiveProjectStatus);
                  return (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 ${statusStyle.borderClass} ${statusStyle.colorClass}`}
                      title={statusStyle.summaryHint}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dotClass}`} />
                      <span>{effectiveProjectStatus}</span>
                    </span>
                  );
                })()}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <div className="flex items-center rounded-lg border border-[var(--husk-border)] bg-[var(--husk-surface-2)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    className={`p-1 rounded ${previewViewport === 'desktop' ? 'bg-[#438BFF]/20 text-[#2563EB] dark:text-[#62D9FF]' : 'text-[var(--husk-text-muted)]'}`}
                    title="Desktop width"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('tablet')}
                    className={`p-1 rounded ${previewViewport === 'tablet' ? 'bg-[#438BFF]/20 text-[#2563EB] dark:text-[#62D9FF]' : 'text-[var(--husk-text-muted)]'}`}
                    title="Tablet width (768px)"
                  >
                    <Tablet className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    className={`p-1 rounded ${previewViewport === 'mobile' ? 'bg-[#438BFF]/20 text-[#2563EB] dark:text-[#62D9FF]' : 'text-[var(--husk-text-muted)]'}`}
                    title="Mobile width (390px)"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  disabled={isRunningRuntimeTests}
                  onClick={triggerPreviewRuntimeTests}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#438BFF]/15 hover:bg-[#438BFF]/25 border border-[#438BFF]/35 text-[#2563EB] dark:text-[#62D9FF] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>{isRunningRuntimeTests ? 'Testing...' : 'Run Runtime Tests'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRuntimeErrors([]);
                    setLocalBuildStatus('Running');
                    setPreviewKey((k) => k + 1);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reload</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('coding')}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('terminal')}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <TerminalIcon className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Terminal</span>
                </button>
                {onSendToChat && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToChat('Coding Studio Build', `\`\`\`html\n${bundledPreviewHtml}\n\`\`\``);
                      onClose();
                    }}
                    className="husk-btn-primary px-3 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0"
                  >
                    Send to Chat
                  </button>
                )}
              </div>
            </div>

            {previewRuntimeErrors.length > 0 && (
              <div className="px-4 py-2 bg-rose-500/12 border-b border-rose-500/35 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200 shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="truncate font-mono">
                    {previewRuntimeErrors[previewRuntimeErrors.length - 1]}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isFixingProject}
                  onClick={() => void handleFixProjectErrors()}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#438BFF] text-white font-bold hover:opacity-90 shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{isFixingProject ? 'Repairing...' : 'Fix Errors with RIO 9.0 ULTRA'}</span>
                </button>
              </div>
            )}

            <div className="px-3 pb-2 shrink-0 max-h-56 overflow-y-auto">
              <ProjectVerificationPanel
                projectName={activeStudioProject?.name || 'Workspace Preview'}
                status={effectiveProjectStatus}
                report={effectiveVerificationReport}
                compact
                onRunRuntimeTests={triggerPreviewRuntimeTests}
                onFixErrors={
                  effectiveProjectStatus === 'Failed' || previewRuntimeErrors.length > 0
                    ? () => void handleFixProjectErrors()
                    : undefined
                }
                isRunningTests={isRunningRuntimeTests}
                isFixing={isFixingProject}
              />
            </div>

            <div className="flex-1 min-h-0 bg-[#09090B] p-3 flex justify-center overflow-auto">
              <iframe
                ref={previewIframeRef}
                key={previewKey}
                title="Creative Studio · Live Preview"
                srcDoc={bundledPreviewHtml}
                sandbox="allow-scripts allow-forms allow-modals"
                onLoad={() => {
                  setLocalBuildStatus('Testing');
                  setIsRunningRuntimeTests(true);
                }}
                style={{
                  width:
                    previewViewport === 'mobile'
                      ? '390px'
                      : previewViewport === 'tablet'
                      ? '768px'
                      : '100%',
                }}
                className="h-full max-w-full rounded-2xl border border-[#292930] bg-transparent transition-[width] duration-200"
              />
            </div>
          </div>
        )}

        {/* TERMINAL */}
        {activeTab === 'terminal' && (
          <div className="flex-1 min-h-0 flex flex-col bg-[#09090B] font-mono">
            <div className="px-4 py-2 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 font-sans">
              <div className="flex items-center gap-2">
                <TerminalIcon className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span className="font-semibold">Creative Studio · Execution Terminal</span>
                {activeStudioProject && (
                  <span className="text-[11px] text-[var(--husk-text-muted)] hidden sm:inline">
                    · {activeStudioProject.name}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={isTerminalBusy}
                  onClick={() => void handleExecuteProjectInSandbox()}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-500 whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Static + Sandbox</span>
                </button>
                <button
                  type="button"
                  disabled={isFixingProject}
                  onClick={() => void handleFixProjectErrors()}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#438BFF]/15 hover:bg-[#438BFF]/25 border border-[#438BFF]/35 text-xs font-semibold text-[#2563EB] dark:text-[#62D9FF] whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-3 h-3" />
                  <span>{isFixingProject ? 'Repairing...' : 'Fix Errors'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLocalBuildStatus('Running');
                    setPreviewKey((k) => k + 1);
                    setActiveTab('preview');
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] text-xs text-[var(--husk-text)] whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Run in Live Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTerminalLines([])}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] text-xs text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2 text-xs leading-relaxed">
              {terminalLines.map((line) => (
                <pre
                  key={line.id}
                  className={`whitespace-pre-wrap break-words font-mono ${
                    line.kind === 'input'
                      ? 'text-[#62D9FF] font-semibold'
                      : line.kind === 'error'
                      ? 'text-rose-400'
                      : line.kind === 'info'
                      ? 'text-[#438BFF]'
                      : 'text-[#F5F5F7]'
                  }`}
                >
                  {line.text}
                </pre>
              ))}
              {(isTerminalBusy || isFixingProject || isBuildingAgent) && (
                <HuskLoadingAnimation size="sm" label="Running sandbox execution" />
              )}
              <div ref={terminalEndRef} />
            </div>

            <form
              onSubmit={handleTerminalSubmit}
              className="p-3 bg-[var(--husk-surface)] border-t border-[var(--husk-border)] flex items-center gap-2 shrink-0"
            >
              <span className="text-[#438BFF] dark:text-[#62D9FF] font-bold text-xs pl-1">$</span>
              <input
                type="text"
                value={terminalInput}
                onChange={(e) => setTerminalInput(e.target.value)}
                placeholder="Type run, /fix, /build <prompt>, /files, calc <expr>, JS code, or ai <question>..."
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none font-mono"
              />
              <button
                type="submit"
                disabled={isTerminalBusy || !terminalInput.trim()}
                className="husk-btn-primary px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 font-sans"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Run</span>
              </button>
            </form>
          </div>
        )}

        {/* IMAGE GENERATION */}
        {activeTab === 'image' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
            <form
              onSubmit={handleGenerateImage}
              className="w-full lg:w-88 max-h-[48dvh] lg:max-h-none p-4 bg-[var(--husk-surface)] border-b lg:border-b-0 lg:border-r border-[var(--husk-border)] space-y-4 shrink-0 overflow-y-auto"
            >
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Image Generation Studio</span>
                </h3>
                <p className="text-xs text-[var(--husk-text-muted)] mt-1">
                  Synthesize crisp high-resolution vector art and export PNG or SVG.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--husk-text-secondary)] block">
                  Visual Prompt
                </label>
                <textarea
                  rows={4}
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  className="w-full bg-[var(--husk-surface-2)] p-3 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs text-[var(--husk-text)] outline-none resize-none leading-relaxed"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--husk-text-secondary)] block">
                  Art Direction
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['cyber-blue', 'Electric Blue'],
                      ['architectural', 'Architectural'],
                      ['minimal-vector', 'Minimal Vector'],
                      ['sci-fi', 'Deep Space'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setImageStyle(id)}
                      className={`px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                        imageStyle === id
                          ? 'bg-[#438BFF]/15 border-[#438BFF] text-[#2563EB] dark:text-[#62D9FF]'
                          : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={isImageBusy || !imagePrompt.trim()}
                className="w-full husk-btn-primary py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isImageBusy ? 'Rendering Artwork...' : 'Generate Image'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPngFromSvg}
                className="w-full py-2.5 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold text-[var(--husk-text)] flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Download 1600x1000 PNG</span>
              </button>
            </form>

            <div className="flex-1 min-h-[280px] flex items-center justify-center p-4 sm:p-8 bg-[#09090B] relative overflow-auto">
              {isImageBusy && (
                <div className="absolute inset-0 z-10 bg-[#09090B]/85 backdrop-blur-sm flex items-center justify-center">
                  <HuskLoadingAnimation size="lg" label="Synthesizing Artwork" />
                </div>
              )}
              <div
                className="w-full max-w-3xl aspect-[16/10] rounded-2xl overflow-hidden border border-[#292930] shadow-2xl bg-[#09090B] flex items-center justify-center"
                dangerouslySetInnerHTML={{ __html: generatedSvg }}
              />
            </div>
          </div>
        )}

        {/* VIDEO GENERATION */}
        {activeTab === 'video' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
            <form
              onSubmit={handleGenerateVideo}
              className="w-full lg:w-88 max-h-[48dvh] lg:max-h-none p-4 bg-[var(--husk-surface)] border-b lg:border-b-0 lg:border-r border-[var(--husk-border)] space-y-4 shrink-0 overflow-y-auto"
            >
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Film className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Video Motion Studio</span>
                </h3>
                <p className="text-xs text-[var(--husk-text-muted)] mt-1">
                  Generate 60fps interactive motion scenes and kinetic visual sequences.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--husk-text-secondary)] block">
                  Motion Scene Prompt
                </label>
                <textarea
                  rows={4}
                  value={videoPrompt}
                  onChange={(e) => setVideoPrompt(e.target.value)}
                  className="w-full bg-[var(--husk-surface-2)] p-3 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs text-[var(--husk-text)] outline-none resize-none leading-relaxed"
                />
              </div>

              <button
                type="submit"
                disabled={isVideoBusy || !videoPrompt.trim()}
                className="w-full husk-btn-primary py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
              >
                <Film className="w-4 h-4" />
                <span>{isVideoBusy ? 'Rendering Sequence...' : 'Generate Motion Video'}</span>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsVideoPlaying((p) => !p);
                    setVideoKey((k) => k + 1);
                  }}
                  className="flex-1 py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>{isVideoPlaying ? 'Restart Loop' : 'Play'}</span>
                </button>
              </div>
            </form>

            <div className="flex-1 min-h-[280px] flex items-center justify-center p-4 sm:p-8 bg-[#09090B] relative">
              {isVideoBusy && (
                <div className="absolute inset-0 z-10 bg-[#09090B]/85 backdrop-blur-sm flex items-center justify-center">
                  <HuskLoadingAnimation size="lg" label="Generating 60fps Video Sequence" />
                </div>
              )}
              <div className="w-full max-w-4xl aspect-video rounded-2xl overflow-hidden border border-[#292930] shadow-2xl bg-[#09090B]">
                <iframe
                  key={videoKey}
                  title="HUSKGENIX Video Sequence Viewport"
                  srcDoc={videoHtml}
                  sandbox="allow-scripts"
                  className="w-full h-full border-none block"
                />
              </div>
            </div>
          </div>
        )}

        {/* PPT CREATOR */}
        {activeTab === 'ppt' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
            <form
              onSubmit={handleGeneratePpt}
              className="w-full lg:w-88 max-h-[48dvh] lg:max-h-none p-4 bg-[var(--husk-surface)] border-b lg:border-b-0 lg:border-r border-[var(--husk-border)] space-y-4 shrink-0 overflow-y-auto"
            >
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Presentation className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Presentation Studio</span>
                </h3>
                <p className="text-xs text-[var(--husk-text-muted)] mt-1">
                  Build structured executive slide decks with instant HTML export.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--husk-text-secondary)] block">
                  Presentation Topic
                </label>
                <textarea
                  rows={3}
                  value={pptPrompt}
                  onChange={(e) => setPptPrompt(e.target.value)}
                  className="w-full bg-[var(--husk-surface-2)] p-3 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs text-[var(--husk-text)] outline-none resize-none leading-relaxed"
                />
              </div>

              <button
                type="submit"
                disabled={isPptBusy || !pptPrompt.trim()}
                className="w-full husk-btn-primary py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isPptBusy ? 'Building Slides...' : 'Generate Slide Deck'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadDeckHtml}
                className="w-full py-2.5 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Download Interactive Deck (.html)</span>
              </button>

              <div className="pt-2 border-t border-[var(--husk-border)] space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--husk-text-muted)]">
                  Slide Outline ({slides.length})
                </div>
                {slides.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors truncate ${
                      idx === slideIdx
                        ? 'bg-[#438BFF]/15 border border-[#438BFF]/45 text-[#2563EB] dark:text-[#62D9FF] font-semibold'
                        : 'bg-[var(--husk-surface-2)] text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
                    }`}
                  >
                    {idx + 1}. {s.title}
                  </button>
                ))}
              </div>
            </form>

            {/* Slide Stage */}
            <div className="flex-1 min-h-[280px] flex flex-col items-center justify-center p-4 sm:p-8 bg-[#09090B] relative overflow-auto">
              {isPptBusy && (
                <div className="absolute inset-0 z-10 bg-[#09090B]/85 backdrop-blur-sm flex items-center justify-center">
                  <HuskLoadingAnimation size="lg" label="Designing Presentation Slides" />
                </div>
              )}

              <div className="w-full max-w-3xl min-h-[260px] sm:aspect-[16/9] rounded-3xl bg-gradient-to-br from-[#18181D] to-[#0D0D10] border border-[#292930] shadow-2xl p-4 sm:p-10 flex flex-col justify-between overflow-y-auto">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
                  <div className="flex items-center gap-2">
                    <HuskyLogo size={20} />
                    <span className="font-semibold text-[#62D9FF]">HUSKGENIX DECK</span>
                  </div>
                  <span className="font-mono tabular-nums">
                    Slide {slideIdx + 1} / {slides.length}
                  </span>
                </div>

                <div className="my-auto space-y-4">
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-bold text-[#F5F5F7] tracking-tight">
                      {currentSlide?.title}
                    </h2>
                    {currentSlide?.subtitle && (
                      <p className="text-sm sm:text-base text-[#62D9FF] mt-1 font-medium">
                        {currentSlide.subtitle}
                      </p>
                    )}
                  </div>

                  <ul className="space-y-2.5 text-sm sm:text-base text-[#D4D4D8] list-disc pl-5">
                    {(currentSlide?.bullets || []).map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>

                {currentSlide?.notes && (
                  <div className="pt-3 border-t border-[#292930] text-xs text-[#A1A1AA]">
                    Speaker Note: {currentSlide.notes}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => (i - 1 + slides.length) % slides.length)}
                  className="p-2.5 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[var(--husk-text)]"
                  title="Previous slide"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-[var(--husk-text-muted)]">
                  {slideIdx + 1} / {slides.length}
                </span>
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
                  className="p-2.5 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[var(--husk-text)]"
                  title="Next slide"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
