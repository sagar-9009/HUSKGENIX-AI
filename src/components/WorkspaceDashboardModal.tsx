import React, { useState, useEffect } from 'react';
import {
  BackgroundTask,
  BackgroundTaskType,
  ExtensionPermission,
  KnowledgeItem,
  LanguagePreference,
  LongTermMemoryItem,
  ProjectFile,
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
import {
  clearWebSearchHistory,
  collectAllowedExtensionTools,
  deleteSavedWebSource,
  fetchWebEngineStatus,
  fetchWebHistoryAndSources,
  getWorkspaceClientId,
  runDirectWebSearch,
  saveWebSourceToWorkspace,
} from '../utils/workspaceStorage';
import { HuskyLogo } from './HuskyLogo';
import { StudioModuleTab } from './StudioSuiteModal';
import { IndependentToolsPanel } from './IndependentToolsPanel';
import {
  X,
  LayoutDashboard,
  BookOpen,
  FolderKanban,
  Cpu,
  Puzzle,
  Activity,
  Plus,
  Trash2,
  Download,
  Upload,
  Sparkles,
  Gamepad2,
  Code2,
  Presentation,
  Image as ImageIcon,
  Film,
  PenTool,
  Play,
  Square,
  CheckCircle2,
  AlertTriangle,
  Globe,
  RefreshCw,
  FileText,
  Brain,
  ShieldCheck,
  Search,
  Send,
  Bookmark,
  ExternalLink,
  Clock,
  Wrench,
  Pencil,
  Check,
  Eye,
  Hammer,
  Copy,
} from 'lucide-react';
import { copyTextResilient } from '../utils/clipboard';
import { inferLanguageFromFileName, sanitizeWorkspaceFileName } from '../utils/projectBundler';
import { ProjectVerificationPanel, getBuildStatusStyle } from './ProjectVerificationPanel';
import {
  buildServerVerificationReport,
  verifyProjectStaticIntegrity,
} from '../utils/projectVerification';

export type WorkspaceTab =
  | 'overview'
  | 'tools'
  | 'web'
  | 'knowledge'
  | 'projects'
  | 'tasks'
  | 'extensions'
  | 'reliability';

interface WorkspaceDashboardModalProps {
  isOpen: boolean;
  initialTab?: WorkspaceTab;
  authToken?: string | null;
  onClose: () => void;
  workspaceState: WorkspaceStateSnapshot;
  onUpdateWorkspaceState: (updater: (prev: WorkspaceStateSnapshot) => WorkspaceStateSnapshot) => void;
  tasks: BackgroundTask[];
  onRefreshTasks: () => Promise<void> | void;
  onEnqueueTask: (payload: {
    title: string;
    prompt: string;
    type: BackgroundTaskType;
    languagePref: LanguagePreference;
  }) => Promise<void>;
  onCancelTask: (id: string) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  usageStats: UsageStats | null;
  onRefreshUsage: () => Promise<void>;
  memories: LongTermMemoryItem[];
  onOpenMemoryVault: () => void;
  onOpenCreateApp: () => void;
  onOpenGameBuilder: () => void;
  onOpenStudio: (tab: StudioModuleTab, filePayload?: { projectId: string; file: ProjectFile }) => void;
  onSendToChat: (title: string, content: string) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (json: unknown) => Promise<boolean>;
  totalChats: number;
  onBuildProject?: (prompt: string, projectId?: string) => void;
}

const PERMISSION_LABELS: Record<ExtensionPermission, string> = {
  web_search: 'Web Search',
  url_read: 'URL Reader',
  code_exec: 'Code Sandbox',
  knowledge_read: 'Read Vault',
  project_write: 'Write Projects',
};

export const WorkspaceDashboardModal: React.FC<WorkspaceDashboardModalProps> = ({
  isOpen,
  initialTab = 'overview',
  authToken,
  onClose,
  workspaceState,
  onUpdateWorkspaceState,
  tasks,
  onRefreshTasks,
  onEnqueueTask,
  onCancelTask,
  onDeleteTask,
  usageStats,
  onRefreshUsage,
  memories,
  onOpenMemoryVault,
  onOpenCreateApp,
  onOpenGameBuilder,
  onOpenStudio,
  onSendToChat,
  onExportBackup,
  onImportBackup,
  totalChats,
  onBuildProject,
}) => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);

  // Knowledge Vault form
  const [vaultQuery, setVaultQuery] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);
  const [copiedFileId, setCopiedFileId] = useState<string | null>(null);

  const handleCopyNote = async (item: KnowledgeItem) => {
    const text = `${item.title}\n\n${item.content}`;
    const ok = await copyTextResilient(text);
    if (ok) {
      setCopiedNoteId(item.id);
      setTimeout(() => setCopiedNoteId(null), 2000);
    }
  };

  const handleCopyFile = async (file: ProjectFile) => {
    const ok = await copyTextResilient(file.content);
    if (ok) {
      setCopiedFileId(file.id);
      setTimeout(() => setCopiedFileId(null), 2000);
    }
  };

  // Projects form
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    workspaceState.projects[0]?.id || null
  );
  const [newProjName, setNewProjName] = useState('');
  const [newProjKind, setNewProjKind] = useState<WorkspaceProject['kind']>('app');
  const [newFileName, setNewFileName] = useState('');
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renameFileDraft, setRenameFileDraft] = useState('');
  const [inlineEditFileId, setInlineEditFileId] = useState<string | null>(null);
  const [inlineEditDraft, setInlineEditDraft] = useState('');
  const [agentBuildPrompt, setAgentBuildPrompt] = useState('');

  // Background Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [taskType, setTaskType] = useState<BackgroundTaskType>('research');
  const [isQueuingTask, setIsQueuingTask] = useState(false);

  // Custom Extension form
  const [extName, setExtName] = useState('');
  const [extDesc, setExtDesc] = useState('');
  const [extAddon, setExtAddon] = useState('');
  const [extPerms, setExtPerms] = useState<ExtensionPermission[]>(['knowledge_read']);

  // Health & Backup state
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthStatus, setHealthStatus] = useState<{
    ok: boolean;
    aiIdentity?: string;
    hasServerKey?: boolean;
    checkedAt?: number;
  } | null>(null);
  // Web Intelligence state
  const [webStatus, setWebStatus] = useState<WebEngineStatusResponse | null>(null);
  const [webHistory, setWebHistory] = useState<SearchHistoryEntry[]>([]);
  const [savedSources, setSavedSources] = useState<SavedSourceItem[]>([]);
  const [webProjectFilter, setWebProjectFilter] = useState<string>('all');
  const [directSearchQuery, setDirectSearchQuery] = useState('');
  const [directSearchBusy, setDirectSearchBusy] = useState(false);
  const [directSearchResult, setDirectSearchResult] = useState<{
    ok: boolean;
    query?: string;
    providerUsed?: string;
    cacheHit?: boolean;
    latencyMs?: number;
    error?: string;
    results?: Array<{
      title: string;
      uri: string;
      siteName?: string;
      snippet?: string;
      publishedDate?: string;
      provider?: string;
    }>;
  } | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const refreshWebIntelligence = async (projectFilterVal = webProjectFilter) => {
    const projectParam =
      projectFilterVal && projectFilterVal !== 'all' ? projectFilterVal : undefined;
    const [statusData, histData] = await Promise.all([
      fetchWebEngineStatus(authToken),
      fetchWebHistoryAndSources(projectParam, authToken),
    ]);
    if (statusData) setWebStatus(statusData);
    setWebHistory(histData.history);
    setSavedSources(histData.savedSources);
  };

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (!selectedProjectId && workspaceState.projects[0]?.id) {
        setSelectedProjectId(workspaceState.projects[0].id);
      }
      onRefreshUsage();
      onRefreshTasks();
      void refreshWebIntelligence(webProjectFilter);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (isOpen && activeTab === 'web') {
      void refreshWebIntelligence(webProjectFilter);
    }
  }, [activeTab, webProjectFilter]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  if (!isOpen) return null;

  const selectedProject =
    workspaceState.projects.find((p) => p.id === selectedProjectId) ||
    workspaceState.projects[0] ||
    null;

  const activeExtensionsCount = workspaceState.extensions.filter(
    (e) => e.installed && e.enabled
  ).length;
  const runningTasksCount = tasks.filter(
    (t) => t.status === 'running' || t.status === 'queued'
  ).length;

  const handleAddKnowledge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    const item: KnowledgeItem = {
      id: `know-${Date.now()}`,
      title: noteTitle.trim(),
      content: noteContent.trim(),
      tags: noteTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      source: 'Manual Entry',
      updatedAt: Date.now(),
    };
    onUpdateWorkspaceState((prev) => ({
      ...prev,
      knowledgeVault: [item, ...prev.knowledgeVault],
      updatedAt: Date.now(),
    }));
    setNoteTitle('');
    setNoteContent('');
    setNoteTags('');
    setNotice('Saved to Knowledge Vault.');
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    const id = `proj-${Date.now()}`;
    const starterFile: ProjectFile = {
      id: `file-${Date.now()}`,
      name: newProjKind === 'writing' ? 'draft.md' : 'index.html',
      language: newProjKind === 'writing' ? 'markdown' : 'html',
      content:
        newProjKind === 'writing'
          ? `# ${newProjName.trim()}\n\nDraft created inside HUSKGENIX · Live Workspace.`
          : `<!DOCTYPE html>\n<html><body style="background:#09090B;color:#F5F5F7;font-family:sans-serif;padding:32px;"><h1>${newProjName.trim()}</h1></body></html>`,
      updatedAt: Date.now(),
    };
    const project: WorkspaceProject = {
      id,
      name: newProjName.trim(),
      description: `${newProjKind.toUpperCase()} workspace project`,
      kind: newProjKind,
      files: [starterFile],
      updatedAt: Date.now(),
    };
    onUpdateWorkspaceState((prev) => ({
      ...prev,
      projects: [project, ...prev.projects],
      updatedAt: Date.now(),
    }));
    setSelectedProjectId(id);
    setNewProjName('');
    setNotice('Project created.');
  };

  const handleAddProjectFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !newFileName.trim()) return;
    const cleanName = newFileName.trim();
    const ext = cleanName.split('.').pop()?.toLowerCase() || 'txt';
    const file: ProjectFile = {
      id: `file-${Date.now()}`,
      name: cleanName,
      language: ext === 'md' ? 'markdown' : ext === 'html' ? 'html' : ext,
      content: `// ${cleanName} created in HUSKGENIX · Live Workspace\n`,
      updatedAt: Date.now(),
    };
    onUpdateWorkspaceState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === selectedProject.id
          ? { ...p, files: [...p.files, file], updatedAt: Date.now() }
          : p
      ),
      updatedAt: Date.now(),
    }));
    setNewFileName('');
  };

  const handleEnqueueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskPrompt.trim() || isQueuingTask) return;
    setIsQueuingTask(true);
    try {
      await onEnqueueTask({
        title: taskTitle.trim() || taskPrompt.trim().slice(0, 50),
        prompt: taskPrompt.trim(),
        type: taskType,
        languagePref: workspaceState.languagePref,
      });
      setTaskTitle('');
      setTaskPrompt('');
      setNotice('Background task queued with RIO 9.0 ULTRA runner.');
    } finally {
      setIsQueuingTask(false);
    }
  };

  const handleAddCustomExtension = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extName.trim() || !extDesc.trim()) return;
    const customExt: WorkspaceExtension = {
      id: `ext-custom-${Date.now()}`,
      name: extName.trim(),
      description: extDesc.trim(),
      category: 'custom',
      version: '1.0.0',
      author: 'Workspace User',
      installed: true,
      enabled: true,
      permissions: extPerms,
      systemPromptAddon: extAddon.trim() || undefined,
    };
    onUpdateWorkspaceState((prev) => ({
      ...prev,
      extensions: [customExt, ...prev.extensions],
      updatedAt: Date.now(),
    }));
    setExtName('');
    setExtDesc('');
    setExtAddon('');
    setNotice('Custom extension installed and enabled.');
  };

  const runHealthCheck = async () => {
    setHealthChecking(true);
    try {
      const res = await fetch('/api/health', {
        headers: {
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        credentials: 'same-origin',
      });
      const data = await res.json();
      const overallOk = Boolean(res.ok && data.status === 'online');

      setHealthStatus({
        ok: overallOk,
        aiIdentity: data.aiIdentity,
        hasServerKey: data.hasServerKey,
        checkedAt: Date.now(),
      });
      await onRefreshUsage();
      setNotice(
        overallOk
          ? 'System diagnostics passed.'
          : 'Backend health check detected an issue.'
      );
    } catch {
      setHealthStatus({ ok: false, checkedAt: Date.now() });
      setNotice('Failed to reach server health check.');
    } finally {
      setHealthChecking(false);
    }
  };

  const handleBackupFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        const ok = await onImportBackup(parsed);
        setNotice(ok ? 'Workspace backup restored cleanly.' : 'Invalid backup file.');
      } catch {
        setNotice('Could not parse backup JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredVault = workspaceState.knowledgeVault.filter((k) => {
    const q = vaultQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      k.title.toLowerCase().includes(q) ||
      k.content.toLowerCase().includes(q) ||
      k.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const TABS: Array<{ id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'tools', label: 'Workspace Tools', icon: Wrench },
    { id: 'web', label: 'Web Intelligence', icon: Globe },
    { id: 'knowledge', label: 'Knowledge Vault', icon: BookOpen },
    { id: 'projects', label: 'Projects & Files', icon: FolderKanban },
    { id: 'tasks', label: `Tasks${runningTasksCount > 0 ? ` (${runningTasksCount})` : ''}`, icon: Cpu },
    { id: 'extensions', label: 'Extensions', icon: Puzzle },
    { id: 'reliability', label: 'Usage & Health', icon: Activity },
  ];

  const { permissions: activePermissions } = collectAllowedExtensionTools(workspaceState.extensions);

  const handleDirectWebSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = directSearchQuery.trim();
    if (!q || directSearchBusy) return;
    setDirectSearchBusy(true);
    try {
      const res = await runDirectWebSearch(
        {
          query: q,
          mode: 'force',
          providerPref: workspaceState.searchProviderPref || 'auto',
          projectId: workspaceState.activeProjectId || undefined,
          extensionPermissions: activePermissions,
        },
        authToken
      );
      setDirectSearchResult(res);
      await refreshWebIntelligence(webProjectFilter);
    } finally {
      setDirectSearchBusy(false);
    }
  };

  const CREATIVE_STUDIOS: Array<{
    name: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
  }> = [
    { name: 'App Builder', desc: 'Full-stack web apps', icon: Sparkles, action: () => { onClose(); onOpenCreateApp(); } },
    { name: 'Game Builder', desc: '3D WebGL & UE5 C++', icon: Gamepad2, action: () => { onClose(); onOpenGameBuilder(); } },
    { name: 'Coding Studio', desc: 'IDE, syntax & preview', icon: Code2, action: () => { onClose(); onOpenStudio('coding'); } },
    { name: 'Writing Studio', desc: 'Long-form & Hindi docs', icon: PenTool, action: () => { onClose(); onOpenStudio('writing'); } },
    { name: 'Presentation Studio', desc: 'Slide decks & export', icon: Presentation, action: () => { onClose(); onOpenStudio('ppt'); } },
    { name: 'Image Studio', desc: 'Vector & PNG art', icon: ImageIcon, action: () => { onClose(); onOpenStudio('image'); } },
    { name: 'Video Studio', desc: '60fps motion scenes', icon: Film, action: () => { onClose(); onOpenStudio('video'); } },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col h-[100dvh] bg-[var(--husk-bg)] text-[var(--husk-text)] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="HUSKGENIX · Live Workspace"
    >
      {/* Top Bar */}
      <header className="h-14 px-3 sm:px-6 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <HuskyLogo size={28} />
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-tight truncate">HUSKGENIX · Live Workspace</h2>
            <p className="text-[11px] text-[var(--husk-text-muted)] hidden sm:block truncate">
              Powered by RIO 9.0 ULTRA · Smart Memory, Creative Studio, Background Runner &amp; Extensions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {notice && (
            <span className="hidden md:inline-block px-3 py-1 rounded-lg bg-[#438BFF]/15 border border-[#438BFF]/40 text-xs text-[#2563EB] dark:text-[#62D9FF] font-medium">
              {notice}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl husk-btn-secondary text-xs whitespace-nowrap shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className="px-3 sm:px-6 py-2 bg-[var(--husk-surface)] border-b border-[var(--husk-border)] flex items-center gap-1.5 overflow-x-auto no-scrollbar overscroll-contain shrink-0">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'husk-btn-primary'
                  : 'bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] border border-[var(--husk-border)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
        {/* LOCAL WORKSPACE TOOLS */}
        {activeTab === 'tools' && (
          <IndependentToolsPanel
            authToken={authToken}
            onSendToChat={(title, content) => {
              onSendToChat(title, content);
              onClose();
            }}
          />
        )}

        {/* UNIVERSAL WEB INTELLIGENCE 2.0 */}
        {activeTab === 'web' && (
          <div className="space-y-5">
            {/* Global Controls & Provider Configuration */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span>HUSKGENIX Universal Web Engine</span>
                  </h3>
                  <p className="text-xs text-[var(--husk-text-muted)] mt-0.5">
                    Centralized search, webpage extraction, caching, and citations shared across RIO 9.0 ULTRA, Extended, and Agent Mode systems.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshWebIntelligence(webProjectFilter)}
                  className="px-3 py-1.5 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh Status</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[var(--husk-text-muted)]">
                    Default Web Search Mode
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'force', label: 'Force Web' },
                        { id: 'off', label: 'Off' },
                      ] as Array<{ id: WebSearchMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          onUpdateWorkspaceState((prev) => ({
                            ...prev,
                            webSearchMode: m.id,
                            updatedAt: Date.now(),
                          }))
                        }
                        className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          (workspaceState.webSearchMode || 'auto') === m.id
                            ? 'bg-[#438BFF]/15 border-[#438BFF] text-[#2563EB] dark:text-[#62D9FF]'
                            : 'bg-[var(--husk-surface)] border-[var(--husk-border)] text-[var(--husk-text-muted)]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1.5">
                  <label className="text-[11px] font-semibold text-[var(--husk-text-muted)] block">
                    Search Provider Preference
                  </label>
                  <select
                    value={workspaceState.searchProviderPref || 'auto'}
                    onChange={(e) =>
                      onUpdateWorkspaceState((prev) => ({
                        ...prev,
                        searchProviderPref: e.target.value as SearchProviderPref,
                        updatedAt: Date.now(),
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--husk-surface)] border border-[var(--husk-border)] text-xs text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                  >
                    <option value="auto">Auto Cascade (Tavily -&gt; Serper -&gt; Brave -&gt; Public Web)</option>
                    <option value="tavily">Tavily Search</option>
                    <option value="serper">Serper Live Web Search</option>
                    <option value="brave">Brave Search</option>
                    <option value="public-web">Public Web (Keyless Fallback)</option>
                  </select>
                </div>

                <div className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1.5">
                  <label className="text-[11px] font-semibold text-[var(--husk-text-muted)] block">
                    Tag Searches to Active Project
                  </label>
                  <select
                    value={workspaceState.activeProjectId || ''}
                    onChange={(e) =>
                      onUpdateWorkspaceState((prev) => ({
                        ...prev,
                        activeProjectId: e.target.value,
                        updatedAt: Date.now(),
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--husk-surface)] border border-[var(--husk-border)] text-xs text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                  >
                    <option value="">Global Workspace (Untagged)</option>
                    {workspaceState.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Configured Search Providers & Engine Metrics */}
              {webStatus && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--husk-text-muted)]">
                      Server Search Providers
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {webStatus.providers.map((p) => (
                        <div
                          key={p.id}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 ${
                            p.configured
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                              : 'bg-[var(--husk-surface)] border-[var(--husk-border)] text-[var(--husk-text-muted)]'
                          }`}
                        >
                          <span className="font-semibold">{p.label}</span>
                          <span className="text-[10px] font-mono">
                            {p.configured ? 'Configured' : p.requiresKey ? 'Key Missing' : 'Standby'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      ['Searches', webStatus.metrics.totalSearches],
                      ['Cache Hits', webStatus.metrics.cacheHits],
                      ['Pages Read', webStatus.metrics.extractedPages],
                      ['Failures', webStatus.metrics.providerFailures],
                    ].map(([label, val]) => (
                      <div
                        key={String(label)}
                        className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]"
                      >
                        <div className="text-[10px] text-[var(--husk-text-muted)]">{label}</div>
                        <div className="text-lg font-bold tabular-nums mt-0.5 text-[#2563EB] dark:text-[#62D9FF]">{val}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Direct Live Web Search Tester */}
              <form onSubmit={handleDirectWebSearchSubmit} className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  value={directSearchQuery}
                  onChange={(e) => setDirectSearchQuery(e.target.value)}
                  placeholder="Test live search directly across Universal Web Engine (e.g. latest TypeScript 5.8 release notes)"
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] text-xs text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                />
                <button
                  type="submit"
                  disabled={directSearchBusy || !directSearchQuery.trim()}
                  className="husk-btn-primary px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{directSearchBusy ? 'Searching...' : 'Search Live Web'}</span>
                </button>
              </form>

              {directSearchResult && (
                <div className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[#438BFF]/30 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-[#2563EB] dark:text-[#62D9FF]">
                      {directSearchResult.ok
                        ? `Found ${directSearchResult.results?.length || 0} sources via ${
                            directSearchResult.providerUsed
                          }${directSearchResult.cacheHit ? ' (Cached)' : ''}`
                        : `Search failed: ${directSearchResult.error || 'Unavailable'}`}
                    </span>
                    {typeof directSearchResult.latencyMs === 'number' && (
                      <span className="font-mono text-[11px] text-[var(--husk-text-muted)]">
                        {directSearchResult.latencyMs}ms
                      </span>
                    )}
                  </div>
                  {Array.isArray(directSearchResult.results) && directSearchResult.results.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {directSearchResult.results.map((r, i) => (
                        <div
                          key={`${r.uri}-${i}`}
                          className="p-2.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <a
                              href={r.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[var(--husk-text)] hover:text-[#438BFF] dark:hover:text-[#62D9FF] flex items-center gap-1"
                            >
                              <span className="truncate">{r.title || r.uri}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            <div className="text-[10px] font-mono text-[var(--husk-text-muted)] mt-0.5">
                              {r.siteName || r.provider}
                              {r.publishedDate ? ` · ${r.publishedDate}` : ''}
                            </div>
                            {r.snippet && (
                              <p className="text-[11px] text-[var(--husk-text-secondary)] line-clamp-2 mt-1">
                                {r.snippet}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await saveWebSourceToWorkspace(
                                {
                                  ...r,
                                  query: directSearchResult.query,
                                  projectId: workspaceState.activeProjectId || undefined,
                                },
                                authToken
                              );
                              await refreshWebIntelligence(webProjectFilter);
                              setNotice('Source bookmarked to Saved Sources.');
                            }}
                            className="p-1.5 rounded-lg bg-[var(--husk-surface-2)] border border-[var(--husk-border)] hover:border-[#438BFF]/50 text-[#438BFF] dark:text-[#62D9FF] shrink-0"
                            title="Save Source"
                          >
                            <Bookmark className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Compatibility Matrix: Models vs Agent Mode */}
            {webStatus && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--husk-text-muted)]">
                      AI Model Search Compatibility Matrix
                    </h4>
                    <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                      Distinguishes native model grounding from shared external Universal Web Engine grounding.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {webStatus.compatibility.models.map((m) => (
                      <div
                        key={m.modelId}
                        className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold">{m.displayName}</span>
                            <span className="text-[10px] font-mono text-[var(--husk-text-muted)]">
                              {m.underlyingModel}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                              m.configured
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            {m.configured ? `${m.provider} Engine Ready` : `${m.provider} Credentials Missing`}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[10px]">
                          <span
                            className={`px-2 py-0.5 rounded border ${
                              m.nativeSearchGrounding
                                ? 'bg-[#438BFF]/12 border-[#438BFF]/35 text-[#2563EB] dark:text-[#62D9FF]'
                                : 'bg-[var(--husk-surface)] border-[var(--husk-border)] text-[var(--husk-text-muted)]'
                            }`}
                          >
                            Native Search Grounding: {m.nativeSearchGrounding ? 'Yes' : 'No'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                            Universal Web Engine: Connected
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--husk-text-secondary)]">{m.capabilitiesNote}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--husk-text-muted)]">
                      Agent Mode Specialists ({webStatus.compatibility.agents.length})
                    </h4>
                    <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                      Every specialist agent shares the centralized search cache and citation extractor.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {webStatus.compatibility.agents.map((a) => (
                      <div
                        key={a.agentId}
                        className="p-3 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold text-[#2563EB] dark:text-[#62D9FF]">{a.agentName}</span>
                            <span className="text-[11px] text-[var(--husk-text-muted)] ml-2">{a.role}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-[#438BFF]/12 text-[10px] font-semibold text-[#2563EB] dark:text-[#62D9FF]">
                            Universal Search Linked
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--husk-text-secondary)]">{a.autoSearchFocus}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Search History & Saved Sources */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                    <h4 className="text-xs font-bold">Search History ({webHistory.length})</h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={webProjectFilter}
                      onChange={(e) => setWebProjectFilter(e.target.value)}
                      className="px-2 py-1 rounded-lg bg-[var(--husk-surface-2)] border border-[var(--husk-border)] text-[11px] text-[var(--husk-text)]"
                    >
                      <option value="all">All Projects</option>
                      {workspaceState.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    {webHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await clearWebSearchHistory(
                            webProjectFilter === 'all' ? undefined : webProjectFilter,
                            authToken
                          );
                          await refreshWebIntelligence(webProjectFilter);
                          setNotice('Web search history cleared.');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-[11px] font-semibold"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {webHistory.length === 0 ? (
                    <p className="text-xs text-[var(--husk-text-muted)] py-4">
                      No web searches recorded yet for this filter. Ask any fresh question in Chat or use the search test bar above.
                    </p>
                  ) : (
                    webHistory.map((h) => (
                      <div
                        key={h.id}
                        className="p-2.5 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-[var(--husk-text)] line-clamp-1">
                            {h.query}
                          </span>
                          <span className="text-[10px] font-mono text-[var(--husk-text-muted)] shrink-0">
                            {new Date(h.createdAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-1.5 text-[10px] text-[var(--husk-text-muted)] font-mono">
                          <span className="text-[#2563EB] dark:text-[#62D9FF]">{h.providerUsed}</span>
                          <span>· mode:{h.mode}</span>
                          <span>· {h.resultCount} results</span>
                          <span>· {h.latencyMs}ms</span>
                          {h.cacheHit && <span className="text-emerald-400">· cached</span>}
                          {h.modelType && <span>· {h.modelType}</span>}
                          {h.agentId && <span>· {h.agentId}</span>}
                        </div>
                        {h.error && <div className="text-[11px] text-rose-400">{h.error}</div>}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                    <h4 className="text-xs font-bold">Saved Sources ({savedSources.length})</h4>
                  </div>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {savedSources.length === 0 ? (
                    <p className="text-xs text-[var(--husk-text-muted)] py-4">
                      Bookmark any citation card from a RIO 9.0 ULTRA, Extended, or Creative Studio response to store it here.
                    </p>
                  ) : (
                    savedSources.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={s.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[var(--husk-text)] hover:text-[#438BFF] dark:hover:text-[#62D9FF] flex items-center gap-1 min-w-0"
                          >
                            <span className="truncate">{s.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onSendToChat(
                                  `Source: ${s.title}`,
                                  `### ${s.title}\n- URL: ${s.uri}\n${
                                    s.publishedDate ? `- Published: ${s.publishedDate}\n` : ''
                                  }\n${s.snippet || ''}`
                                );
                                onClose();
                              }}
                              className="p-1 rounded hover:bg-[var(--husk-surface-hover)] text-[#438BFF] dark:text-[#62D9FF]"
                              title="Send source to new chat"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteSavedWebSource(s.id, authToken);
                                await refreshWebIntelligence(webProjectFilter);
                              }}
                              className="p-1 rounded hover:bg-rose-500/20 text-rose-400"
                              title="Remove saved source"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="text-[10px] font-mono text-[var(--husk-text-muted)]">
                          {s.siteName || s.uri}
                          {s.publishedDate ? ` · ${s.publishedDate}` : ''}
                        </div>
                        {s.snippet && (
                          <p className="text-[11px] text-[var(--husk-text-secondary)] line-clamp-2">
                            {s.snippet}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* OVERVIEW DASHBOARD */}
        {activeTab === 'overview' && (
          <>
            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
                <div className="text-[11px] font-medium text-[var(--husk-text-muted)]">Saved Chats</div>
                <div className="text-2xl font-bold tabular-nums mt-1 text-[#2563EB] dark:text-[#62D9FF]">{totalChats}</div>
                <div className="text-[11px] text-[var(--husk-text-muted)] mt-1">Searchable archive</div>
              </div>
              <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
                <div className="text-[11px] font-medium text-[var(--husk-text-muted)]">Smart Memory &amp; Notes</div>
                <div className="text-2xl font-bold tabular-nums mt-1 text-[#2563EB] dark:text-[#62D9FF]">
                  {workspaceState.knowledgeVault.length + memories.length}
                </div>
                <div className="text-[11px] text-[var(--husk-text-muted)] mt-1">
                  {workspaceState.knowledgeVault.length} notes · {memories.length} memories
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
                <div className="text-[11px] font-medium text-[var(--husk-text-muted)]">Projects &amp; Extensions</div>
                <div className="text-2xl font-bold tabular-nums mt-1">
                  {workspaceState.projects.length} / {activeExtensionsCount}
                </div>
                <div className="text-[11px] text-[var(--husk-text-muted)] mt-1">
                  Active tools permitted
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
                <div className="text-[11px] font-medium text-[var(--husk-text-muted)]">RIO 9.0 ULTRA Latency</div>
                <div className="text-2xl font-bold tabular-nums mt-1">
                  {usageStats?.avgLatencyMs ? `${usageStats.avgLatencyMs}ms` : 'Ready'}
                </div>
                <div className="text-[11px] text-[var(--husk-text-muted)] mt-1">
                  {usageStats?.totalRequests || 0} total runs
                </div>
              </div>
            </div>

            {/* Intelligence & Language Preferences */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span>RIO 9.0 ULTRA · Smart Memory &amp; Privacy Controls</span>
                  </h3>
                  <p className="text-xs text-[var(--husk-text-muted)] mt-0.5">
                    Control Smart Memory injection, self-verification checks, and Hindi / multilingual preferences.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenMemoryVault}
                  className="px-3 py-1.5 rounded-xl husk-btn-secondary text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Brain className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Manage Smart Memory</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateWorkspaceState((prev) => ({
                      ...prev,
                      memoryEnabled: !prev.memoryEnabled,
                      updatedAt: Date.now(),
                    }))
                  }
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    workspaceState.memoryEnabled
                      ? 'border-[#438BFF]/50 bg-[#438BFF]/10'
                      : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Smart Memory Context</span>
                    <span className="text-[#2563EB] dark:text-[#62D9FF]">{workspaceState.memoryEnabled ? 'ON' : 'OFF'}</span>
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-muted)] mt-1">
                    {workspaceState.memoryEnabled
                      ? 'Smart Memory is injected cleanly into prompts.'
                      : 'Paused for private off-record conversations.'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateWorkspaceState((prev) => ({
                      ...prev,
                      selfCheckEnabled: !prev.selfCheckEnabled,
                      updatedAt: Date.now(),
                    }))
                  }
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    workspaceState.selfCheckEnabled
                      ? 'border-[#438BFF]/50 bg-[#438BFF]/10'
                      : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Self-Check Verification</span>
                    <span className="text-[#2563EB] dark:text-[#62D9FF]">{workspaceState.selfCheckEnabled ? 'ON' : 'OFF'}</span>
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-muted)] mt-1">
                    Verifies code &amp; facts before finalizing output.
                  </p>
                </button>

                <div className="p-3 rounded-xl border border-[var(--husk-border)] bg-[var(--husk-surface-2)]">
                  <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      <span>Language Mode</span>
                    </span>
                  </div>
                  <select
                    value={workspaceState.languagePref}
                    onChange={(e) =>
                      onUpdateWorkspaceState((prev) => ({
                        ...prev,
                        languagePref: e.target.value as LanguagePreference,
                        updatedAt: Date.now(),
                      }))
                    }
                    className="w-full bg-[var(--husk-surface)] px-2.5 py-1.5 rounded-lg border border-[var(--husk-border)] text-xs text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                  >
                    <option value="auto">Auto Multilingual (English / हिन्दी / Global)</option>
                    <option value="en">English (Primary)</option>
                    <option value="hi">Hindi (हिन्दी · Devanagari)</option>
                    <option value="hinglish">Hinglish (Conversational Hindi + English)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 7 Creative Studios Grid */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Creative Studio</h3>
                <span className="text-xs text-[var(--husk-text-muted)]">7 Integrated Creation Modules</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {CREATIVE_STUDIOS.map((st) => {
                  const Icon = st.icon;
                  return (
                    <button
                      key={st.name}
                      type="button"
                      onClick={st.action}
                      className="group p-4 rounded-2xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 text-left transition-colors flex items-start gap-3"
                    >
                      <div className="p-2.5 rounded-xl bg-[#438BFF]/12 text-[#438BFF] dark:text-[#62D9FF] shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate group-hover:text-[#438BFF] dark:group-hover:text-[#62D9FF] transition-colors">
                          {st.name}
                        </div>
                        <div className="text-[11px] text-[var(--husk-text-muted)] mt-0.5 truncate">
                          {st.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Data Backup & Restore */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold">Live Workspace Backup &amp; Restore</h3>
                <p className="text-xs text-[var(--husk-text-muted)] mt-0.5">
                  Export or restore your Knowledge Vault, Projects, Extensions, and Background Tasks as JSON.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleBackupFileSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-xs font-semibold flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Restore JSON</span>
                </button>
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="husk-btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Full Backup</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* KNOWLEDGE VAULT */}
        {activeTab === 'knowledge' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form
              onSubmit={handleAddKnowledge}
              className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Add Knowledge Note</span>
              </h3>
              <p className="text-xs text-[var(--husk-text-muted)]">
                Notes stored here are automatically retrieved as RAG context when RIO 9.0 answers related prompts.
              </p>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Note title (e.g. API Auth Spec)"
                required
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
              />
              <textarea
                rows={5}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Specs, research excerpts, architectural decisions, or facts..."
                required
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none resize-none leading-relaxed"
              />
              <input
                type="text"
                value={noteTags}
                onChange={(e) => setNoteTags(e.target.value)}
                placeholder="Tags (comma-separated, e.g. backend, security)"
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
              />
              <button
                type="submit"
                className="w-full husk-btn-primary py-2 rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save to Vault</span>
              </button>
            </form>

            <div className="lg:col-span-2 space-y-3">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 absolute left-3.5 text-[var(--husk-text-muted)] pointer-events-none" />
                <input
                  type="text"
                  value={vaultQuery}
                  onChange={(e) => setVaultQuery(e.target.value)}
                  placeholder="Search Knowledge Vault..."
                  className="w-full bg-[var(--husk-surface)] pl-10 pr-4 py-2.5 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
                />
              </div>

              {filteredVault.length === 0 ? (
                <div className="p-10 text-center rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] text-xs text-[var(--husk-text-muted)]">
                  No knowledge entries match your filter.
                </div>
              ) : (
                filteredVault.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold">{item.title}</h4>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {item.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-md bg-[var(--husk-surface-2)] text-[10px] font-mono text-[#2563EB] dark:text-[#62D9FF]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyNote(item)}
                          className="p-1.5 rounded-lg hover:bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:text-[#438BFF] dark:hover:text-[#62D9FF] transition-colors"
                          title="Copy note to clipboard"
                          aria-label="Copy note to clipboard"
                        >
                          {copiedNoteId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSendToChat(item.title, item.content);
                            onClose();
                          }}
                          className="p-1.5 rounded-lg hover:bg-[var(--husk-surface-2)] text-[#438BFF] dark:text-[#62D9FF]"
                          title="Send note to chat"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateWorkspaceState((prev) => ({
                              ...prev,
                              knowledgeVault: prev.knowledgeVault.filter((x) => x.id !== item.id),
                              updatedAt: Date.now(),
                            }))
                          }
                          className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[var(--husk-text-muted)] hover:text-rose-500"
                          title="Delete note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--husk-text-secondary)] whitespace-pre-wrap leading-relaxed">
                      {item.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* PROJECTS & FILES */}
        {activeTab === 'projects' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="space-y-4">
              <form
                onSubmit={handleCreateProject}
                className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3"
              >
                <h3 className="text-sm font-bold">New Project</h3>
                <input
                  type="text"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="Project name..."
                  required
                  className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
                />
                <select
                  value={newProjKind}
                  onChange={(e) => setNewProjKind(e.target.value as WorkspaceProject['kind'])}
                  className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] text-xs outline-none"
                >
                  <option value="app">Web App</option>
                  <option value="code">Code Module</option>
                  <option value="writing">Writing / Spec</option>
                  <option value="game">3D Game</option>
                  <option value="research">Research</option>
                </select>
                <button type="submit" className="w-full husk-btn-primary py-2 rounded-xl text-xs">
                  Create Project
                </button>
              </form>

              <div className="space-y-2">
                {workspaceState.projects.map((p) => {
                  const pStatus =
                    p.buildStatus || p.verificationReport?.status || 'Runtime Pending';
                  const pStyle = getBuildStatusStyle(pStatus);
                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selectedProject?.id === p.id
                          ? 'bg-[#438BFF]/12 border-[#438BFF]/50'
                          : 'bg-[var(--husk-surface)] border-[var(--husk-border)] hover:bg-[var(--husk-surface-2)]'
                      }`}
                      onClick={() => setSelectedProjectId(p.id)}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{p.name}</div>
                        <div className="text-[11px] text-[var(--husk-text-muted)] flex items-center gap-1.5 mt-0.5 tabular-nums">
                          <span>
                            {p.kind} · {p.files.length} file(s)
                          </span>
                          <span className={`inline-flex items-center gap-1 ${pStyle.colorClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${pStyle.dotClass}`} />
                            <span>{pStatus}</span>
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateWorkspaceState((prev) => ({
                            ...prev,
                            projects: prev.projects.filter((x) => x.id !== p.id),
                            updatedAt: Date.now(),
                          }));
                        }}
                        className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[var(--husk-text-muted)] hover:text-rose-500"
                        title="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-2 p-4 sm:p-5 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-4">
              {selectedProject ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--husk-border)]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold truncate">{selectedProject.name}</h3>
                        {(() => {
                          const st =
                            selectedProject.buildStatus ||
                            selectedProject.verificationReport?.status ||
                            'Runtime Pending';
                          const style = getBuildStatusStyle(st);
                          return (
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 ${style.borderClass} ${style.colorClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${style.dotClass}`} />
                              <span>{st}</span>
                            </span>
                          );
                        })()}
                      </div>
                      <p className="text-xs text-[var(--husk-text-muted)] truncate">{selectedProject.description}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const entry =
                            selectedProject.files.find((f) => f.name.toLowerCase() === 'index.html') ||
                            selectedProject.files[0];
                          if (!entry) return;
                          onClose();
                          onOpenStudio('preview', { projectId: selectedProject.id, file: entry });
                        }}
                        disabled={selectedProject.files.length === 0}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-500 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Run in Live Preview</span>
                      </button>
                      <form onSubmit={handleAddProjectFile} className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
                        <input
                          type="text"
                          value={newFileName}
                          onChange={(e) => setNewFileName(e.target.value)}
                          placeholder="app.js / index.html"
                          className="bg-[var(--husk-surface-2)] px-3 py-1.5 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none flex-1 min-w-0 sm:flex-none sm:w-44"
                        />
                        <button type="submit" className="husk-btn-primary px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0">
                          Add File
                        </button>
                      </form>
                    </div>
                  </div>

                  {onBuildProject && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const q = agentBuildPrompt.trim();
                        if (!q) return;
                        setAgentBuildPrompt('');
                        onClose();
                        onBuildProject(q, selectedProject.id);
                      }}
                      className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[var(--husk-surface-2)] border border-[#438BFF]/30"
                    >
                      <Hammer className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                      <input
                        type="text"
                        value={agentBuildPrompt}
                        onChange={(e) => setAgentBuildPrompt(e.target.value)}
                        placeholder={`Ask RIO 9.0 ULTRA to build or expand "${selectedProject.name}"...`}
                        className="min-w-0 w-full sm:w-auto sm:flex-1 bg-transparent text-xs text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!agentBuildPrompt.trim()}
                        className="husk-btn-primary px-3 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 disabled:opacity-40"
                      >
                        Build with RIO 9.0 ULTRA
                      </button>
                    </form>
                  )}

                  {(() => {
                    const selectedStatus =
                      selectedProject.buildStatus ||
                      selectedProject.verificationReport?.status ||
                      'Runtime Pending';
                    const selectedReport =
                      selectedProject.verificationReport ||
                      buildServerVerificationReport({
                        files: selectedProject.files,
                        plannedFiles: selectedProject.plannedFiles || [],
                        staticResult: verifyProjectStaticIntegrity(
                          selectedProject.files,
                          selectedProject.plannedFiles || [],
                          selectedProject.kind
                        ),
                        sandboxResult: { ok: true, totalDurationMs: 0, checks: [] },
                        projectKind: selectedProject.kind,
                      });
                    return (
                      <ProjectVerificationPanel
                        projectName={selectedProject.name}
                        status={selectedStatus}
                        report={selectedReport}
                        compact
                        onRunInLivePreview={
                          selectedProject.files.length > 0
                            ? () => {
                                const entry =
                                  selectedProject.files.find(
                                    (f) => f.name.toLowerCase() === 'index.html'
                                  ) || selectedProject.files[0];
                                if (!entry) return;
                                onClose();
                                onOpenStudio('preview', {
                                  projectId: selectedProject.id,
                                  file: entry,
                                });
                              }
                            : undefined
                        }
                      />
                    );
                  })()}

                  <div className="space-y-2.5">
                    {selectedProject.files.map((file) => {
                      const isRenaming = renamingFileId === file.id;
                      const isInlineEditing = inlineEditFileId === file.id;
                      return (
                        <div
                          key={file.id}
                          className="p-3.5 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <FileText className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                              {isRenaming ? (
                                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                  <input
                                    type="text"
                                    value={renameFileDraft}
                                    onChange={(e) => setRenameFileDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        const cleanName = sanitizeWorkspaceFileName(renameFileDraft, file.name);
                                        onUpdateWorkspaceState((prev) => ({
                                          ...prev,
                                          projects: prev.projects.map((p) =>
                                            p.id === selectedProject.id
                                              ? {
                                                  ...p,
                                                  updatedAt: Date.now(),
                                                  files: p.files.map((f) =>
                                                    f.id === file.id
                                                      ? {
                                                          ...f,
                                                          name: cleanName,
                                                          language: inferLanguageFromFileName(cleanName),
                                                          updatedAt: Date.now(),
                                                        }
                                                      : f
                                                  ),
                                                }
                                              : p
                                          ),
                                          updatedAt: Date.now(),
                                        }));
                                        setRenamingFileId(null);
                                      } else if (e.key === 'Escape') {
                                        setRenamingFileId(null);
                                      }
                                    }}
                                    className="bg-[var(--husk-surface)] px-2.5 py-1 rounded-lg border border-[#438BFF] text-xs font-mono outline-none flex-1 min-w-0"
                                    autoFocus
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const cleanName = sanitizeWorkspaceFileName(renameFileDraft, file.name);
                                      onUpdateWorkspaceState((prev) => ({
                                        ...prev,
                                        projects: prev.projects.map((p) =>
                                          p.id === selectedProject.id
                                            ? {
                                                ...p,
                                                updatedAt: Date.now(),
                                                files: p.files.map((f) =>
                                                  f.id === file.id
                                                    ? {
                                                        ...f,
                                                        name: cleanName,
                                                        language: inferLanguageFromFileName(cleanName),
                                                        updatedAt: Date.now(),
                                                      }
                                                    : f
                                                ),
                                              }
                                            : p
                                        ),
                                        updatedAt: Date.now(),
                                      }));
                                      setRenamingFileId(null);
                                    }}
                                    className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-500"
                                    title="Confirm rename"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingFileId(null)}
                                    className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400"
                                    title="Cancel rename"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="min-w-0">
                                  <div className="text-xs font-mono font-semibold truncate">{file.name}</div>
                                  <div className="text-[11px] text-[var(--husk-text-muted)] tabular-nums">
                                    {file.content.length} chars · {file.language}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  const tab: StudioModuleTab =
                                    file.language === 'markdown' || file.name.endsWith('.md')
                                      ? 'writing'
                                      : 'coding';
                                  onClose();
                                  onOpenStudio(tab, { projectId: selectedProject.id, file });
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#438BFF]/15 hover:bg-[#438BFF]/25 border border-[#438BFF]/40 text-[#2563EB] dark:text-[#62D9FF] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                              >
                                <Play className="w-3 h-3" />
                                <span>Open in Studio</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isInlineEditing) {
                                    setInlineEditFileId(null);
                                  } else {
                                    setInlineEditFileId(file.id);
                                    setInlineEditDraft(file.content);
                                  }
                                }}
                                className="p-1.5 rounded-lg hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[#438BFF] dark:hover:text-[#62D9FF]"
                                title="Edit file content inline"
                              >
                                <Code2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingFileId(file.id);
                                  setRenameFileDraft(file.name);
                                }}
                                className="p-1.5 rounded-lg hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[#438BFF] dark:hover:text-[#62D9FF]"
                                title="Rename file"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyFile(file)}
                                className="p-1.5 rounded-lg hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[#438BFF] dark:hover:text-[#62D9FF] transition-colors"
                                title="Copy file content to clipboard"
                                aria-label="Copy file content to clipboard"
                              >
                                {copiedFileId === file.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement('a');
                                  a.href = url;
                                  a.download = file.name;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                                className="p-1.5 rounded-lg hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]"
                                title="Download file"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateWorkspaceState((prev) => ({
                                    ...prev,
                                    projects: prev.projects.map((p) =>
                                      p.id === selectedProject.id
                                        ? { ...p, files: p.files.filter((f) => f.id !== file.id) }
                                        : p
                                    ),
                                    updatedAt: Date.now(),
                                  }))
                                }
                                className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[var(--husk-text-muted)] hover:text-rose-500"
                                title="Delete file"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isInlineEditing && (
                            <div className="space-y-2 pt-2 border-t border-[var(--husk-border)]">
                              <textarea
                                value={inlineEditDraft}
                                onChange={(e) => setInlineEditDraft(e.target.value)}
                                rows={10}
                                spellCheck={false}
                                className="w-full rounded-xl bg-[#09090B] border border-[#438BFF]/40 p-3 font-mono text-xs text-[#F5F5F7] outline-none resize-y leading-relaxed"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setInlineEditFileId(null)}
                                  className="px-3 py-1.5 rounded-lg bg-[var(--husk-surface)] text-xs text-[var(--husk-text-muted)]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateWorkspaceState((prev) => ({
                                      ...prev,
                                      projects: prev.projects.map((p) =>
                                        p.id === selectedProject.id
                                          ? {
                                              ...p,
                                              updatedAt: Date.now(),
                                              files: p.files.map((f) =>
                                                f.id === file.id
                                                  ? { ...f, content: inlineEditDraft, updatedAt: Date.now() }
                                                  : f
                                              ),
                                            }
                                          : p
                                      ),
                                      updatedAt: Date.now(),
                                    }));
                                    setInlineEditFileId(null);
                                    setNotice(`Saved changes to ${file.name}`);
                                  }}
                                  className="husk-btn-primary px-3.5 py-1.5 rounded-lg text-xs"
                                >
                                  Save File
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="py-12 text-center text-xs text-[var(--husk-text-muted)]">
                  Create or select a project to manage source &amp; studio files.
                </div>
              )}
            </div>
          </div>
        )}

        {/* BACKGROUND TASKS */}
        {activeTab === 'tasks' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form
              onSubmit={handleEnqueueSubmit}
              className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Queue Background Task</span>
              </h3>
              <p className="text-xs text-[var(--husk-text-muted)]">
                RIO 9.0 ULTRA executes deep research, Agent Mode planning, coding, or writing tasks asynchronously on the server.
              </p>
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Short task title (optional)"
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
              />
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as BackgroundTaskType)}
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] text-xs outline-none"
              >
                <option value="research">Deep Research (Citations)</option>
                <option value="multi-agent">Agent Mode Collaboration</option>
                <option value="code">Background Code Engineering</option>
                <option value="writing">Long-Form Writing &amp; Editing</option>
              </select>
              <textarea
                rows={4}
                value={taskPrompt}
                onChange={(e) => setTaskPrompt(e.target.value)}
                placeholder="Describe the objective for RIO 9.0 ULTRA..."
                required
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none resize-none"
              />
              <button
                type="submit"
                disabled={isQueuingTask || !taskPrompt.trim()}
                className="w-full husk-btn-primary py-2.5 rounded-xl text-xs"
              >
                {isQueuingTask ? 'Queuing...' : 'Run in Background'}
              </button>
            </form>

            <div className="lg:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Execution Queue ({tasks.length})</h3>
                <button
                  type="button"
                  onClick={() => onRefreshTasks()}
                  className="px-3 py-1.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] text-xs flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              {tasks.length === 0 ? (
                <div className="p-10 text-center rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] text-xs text-[var(--husk-text-muted)]">
                  No background tasks yet. Queue a research or Agent Mode job to run asynchronously.
                </div>
              ) : (
                tasks.map((task) => (
                  <div
                    key={task.id}
                    className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold">{task.title}</span>
                          <span className="px-2 py-0.5 rounded-md bg-[var(--husk-surface-2)] text-[10px] font-mono uppercase text-[#2563EB] dark:text-[#62D9FF]">
                            {task.type}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                              task.status === 'completed'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : task.status === 'failed' || task.status === 'cancelled'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-[#438BFF]/15 text-[#2563EB] dark:text-[#62D9FF]'
                            }`}
                          >
                            {task.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--husk-text-muted)] mt-1">{task.stageLabel}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {(task.status === 'running' || task.status === 'queued') && (
                          <button
                            type="button"
                            onClick={() => onCancelTask(task.id)}
                            className="p-1.5 rounded-lg hover:bg-amber-500/15 text-amber-400"
                            title="Cancel task"
                          >
                            <Square className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[var(--husk-text-muted)] hover:text-rose-500"
                          title="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[var(--husk-surface-2)] overflow-hidden">
                      <div
                        className="h-full bg-[#438BFF] transition-[width] duration-300"
                        style={{ width: `${Math.min(100, Math.max(5, task.progress))}%` }}
                      />
                    </div>

                    {task.result && (
                      <div className="pt-2 border-t border-[var(--husk-border)] space-y-2">
                        <p className="text-xs text-[var(--husk-text-secondary)] line-clamp-3 whitespace-pre-wrap">
                          {task.result}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSendToChat(task.title, task.result || '');
                              onClose();
                            }}
                            className="px-3 py-1.5 rounded-lg husk-btn-primary text-xs"
                          >
                            Open Result in Chat
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateWorkspaceState((prev) => ({
                                ...prev,
                                knowledgeVault: [
                                  {
                                    id: `know-task-${Date.now()}`,
                                    title: task.title,
                                    content: task.result || '',
                                    tags: ['task-output', task.type],
                                    source: 'Background Runner',
                                    updatedAt: Date.now(),
                                  },
                                  ...prev.knowledgeVault,
                                ],
                                updatedAt: Date.now(),
                              }));
                              setNotice('Saved task result to Knowledge Vault.');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[var(--husk-surface-2)] border border-[var(--husk-border)] text-xs font-medium"
                          >
                            Save to Knowledge Vault
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* EXTENSIONS ECOSYSTEM */}
        {activeTab === 'extensions' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form
              onSubmit={handleAddCustomExtension}
              className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Puzzle className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Create Custom Tool Extension</span>
              </h3>
              <input
                type="text"
                value={extName}
                onChange={(e) => setExtName(e.target.value)}
                placeholder="Extension name"
                required
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
              />
              <input
                type="text"
                value={extDesc}
                onChange={(e) => setExtDesc(e.target.value)}
                placeholder="Short capability summary"
                required
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none"
              />
              <textarea
                rows={3}
                value={extAddon}
                onChange={(e) => setExtAddon(e.target.value)}
                placeholder="System instruction addon / tool protocol..."
                className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs outline-none resize-none"
              />
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--husk-text-muted)]">
                  Granted Permissions
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(PERMISSION_LABELS) as ExtensionPermission[]).map((perm) => {
                    const active = extPerms.includes(perm);
                    return (
                      <button
                        key={perm}
                        type="button"
                        onClick={() =>
                          setExtPerms((prev) =>
                            prev.includes(perm) ? prev.filter((x) => x !== perm) : [...prev, perm]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                          active
                            ? 'bg-[#438BFF]/15 border-[#438BFF] text-[#2563EB] dark:text-[#62D9FF]'
                            : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-muted)]'
                        }`}
                      >
                        {PERMISSION_LABELS[perm]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="submit" className="w-full husk-btn-primary py-2 rounded-xl text-xs">
                Install Custom Extension
              </button>
            </form>

            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {workspaceState.extensions.map((ext) => (
                <div
                  key={ext.id}
                  className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold">{ext.name}</h4>
                        <div className="text-[10px] text-[var(--husk-text-muted)]">
                          v{ext.version} · {ext.author}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--husk-surface-2)] text-[10px] uppercase text-[#2563EB] dark:text-[#62D9FF]">
                        {ext.category}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--husk-text-secondary)] leading-relaxed">
                      {ext.description}
                    </p>
                    {ext.permissions.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {ext.permissions.map((p) => (
                          <span
                            key={p}
                            className="px-1.5 py-0.5 rounded bg-[var(--husk-surface-2)] text-[10px] font-mono text-[var(--husk-text-muted)]"
                          >
                            {PERMISSION_LABELS[p]}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--husk-border)] gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateWorkspaceState((prev) => ({
                          ...prev,
                          extensions: prev.extensions.map((e) =>
                            e.id === ext.id
                              ? { ...e, installed: !e.installed, enabled: !e.installed }
                              : e
                          ),
                          updatedAt: Date.now(),
                        }))
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        ext.installed
                          ? 'bg-[var(--husk-surface-2)] text-[var(--husk-text)] border border-[var(--husk-border)]'
                          : 'husk-btn-primary'
                      }`}
                    >
                      {ext.installed ? 'Uninstall' : 'Install'}
                    </button>

                    {ext.installed && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateWorkspaceState((prev) => ({
                            ...prev,
                            extensions: prev.extensions.map((e) =>
                              e.id === ext.id ? { ...e, enabled: !e.enabled } : e
                            ),
                            updatedAt: Date.now(),
                          }))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          ext.enabled
                            ? 'bg-[#438BFF]/15 border-[#438BFF]/50 text-[#2563EB] dark:text-[#62D9FF]'
                            : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-muted)]'
                        }`}
                      >
                        {ext.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* RELIABILITY & USAGE MONITORING */}
        {activeTab === 'reliability' && (
          <div className="space-y-4">
            <div className="p-4 sm:p-5 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold">Model Routing, Fallback &amp; Health Monitor</h3>
                <p className="text-xs text-[var(--husk-text-muted)] mt-0.5">
                  Tracks primary vs fallback model routing, average latency, estimated tokens, and server health.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={runHealthCheck}
                  disabled={healthChecking}
                  className="husk-btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 disabled:opacity-60"
                >
                  {healthChecking ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Activity className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {healthChecking
                      ? 'Testing...'
                      : healthStatus && !healthStatus.ok
                      ? 'Retry Connection'
                      : 'Test Connection'}
                  </span>
                </button>
              </div>
            </div>

            {healthStatus && (
              <div
                className={`p-4 rounded-2xl bg-[var(--husk-surface)] border space-y-2.5 text-xs ${
                  healthStatus.ok ? 'border-emerald-500/40' : 'border-rose-500/40'
                }`}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    {healthStatus.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <span className="font-semibold">
                      {healthStatus.ok
                        ? `Online · ${healthStatus.aiIdentity || 'RIO 9.0 ULTRA'} (Server Key: ${
                            healthStatus.hasServerKey ? 'Configured' : 'Unset'
                          })`
                        : 'Health check reported an issue'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-[var(--husk-text-muted)]">
                      {new Date(healthStatus.checkedAt || Date.now()).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                ['Total Requests', usageStats?.totalRequests ?? 0],
                ['Research Runs', usageStats?.researchCount ?? 0],
                ['Agent Mode Runs', usageStats?.multiAgentCount ?? 0],
                ['Background Tasks', usageStats?.backgroundTaskCount ?? 0],
                ['Model Fallbacks', usageStats?.fallbackCount ?? 0],
                ['Errors Recovered', usageStats?.totalErrors ?? 0],
              ].map(([label, val]) => (
                <div
                  key={String(label)}
                  className="p-3.5 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)]"
                >
                  <div className="text-[11px] text-[var(--husk-text-muted)]">{label}</div>
                  <div className="text-xl font-bold tabular-nums mt-1">{val}</div>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-2">
              <div className="text-xs font-bold">Model Routing Breakdown</div>
              {usageStats && Object.keys(usageStats.modelHits || {}).length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(usageStats.modelHits).map(([model, count]) => (
                    <div
                      key={model}
                      className="px-3 py-2 rounded-xl bg-[var(--husk-surface-2)] flex items-center justify-between text-xs"
                    >
                      <span className="font-mono text-[#2563EB] dark:text-[#62D9FF]">{model}</span>
                      <span className="font-bold tabular-nums">{count} calls</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--husk-text-muted)]">
                  Send messages, research queries, or Agent Mode tasks to populate live routing telemetry.
                </p>
              )}
              {usageStats?.lastErrorMessage && (
                <div className="mt-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300">
                  Last recovered warning: {usageStats.lastErrorMessage}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
