import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Bot,
  Play,
  Pause,
  Square,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Clock,
  ShieldAlert,
  FileCode2,
  Eye,
  Layers,
  MessageSquarePlus,
  Loader2,
  ChevronRight,
  History,
  Cpu,
  Layout,
  Terminal,
  FlaskConical,
  SearchCheck,
  Sparkles,
  Copy,
  Check,
} from 'lucide-react';
import { copyTextResilient } from '../utils/clipboard';
import type {
  AutonomousAgentRole,
  AutonomousRunSnapshot,
  AutonomousTargetStack,
  AutonomousTaskStatus,
  AutonomousWorkflowPhase,
  WorkspaceProject,
} from '../types';
import { RioNeuralThinkingOrb } from './RioNeuralThinkingOrb';
import { ProjectVerificationPanel } from './ProjectVerificationPanel';
import { getWorkspaceClientId } from '../utils/workspaceStorage';
import type { StudioModuleTab } from './StudioSuiteModal';

interface AutonomousEngineModalProps {
  isOpen: boolean;
  initialPrompt?: string;
  projects: WorkspaceProject[];
  activeProjectId?: string;
  authToken?: string | null;
  languagePref?: string;
  knowledgeContext?: string;
  extensionPermissions?: string[];
  webSearchPermissionEnabled?: boolean;
  onClose: () => void;
  onProjectSaved: (project: WorkspaceProject, makeActive?: boolean) => void;
  onOpenStudio: (tab: StudioModuleTab, project?: WorkspaceProject) => void;
  onSendToChat: (title: string, markdownContent: string) => void;
  onRunningChange?: (isRunning: boolean) => void;
}

const STACK_OPTIONS: Array<{ id: AutonomousTargetStack; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto-Detect Stack', hint: 'RIO chooses best architecture' },
  { id: 'web-app', label: 'Web Application', hint: 'HTML/CSS/JS interactive app' },
  { id: 'game-2d', label: '2D Canvas Game', hint: 'Sprite loop & controls' },
  { id: 'game-3d', label: '3D WebGL Game', hint: 'Three.js / 3D physics scene' },
  { id: 'interactive-site', label: 'Interactive Website', hint: 'Responsive multi-section site' },
  { id: 'database-app', label: 'Stateful Database App', hint: 'IndexedDB / LocalStorage CRUD' },
  { id: 'api-backend', label: 'Backend API + Test UI', hint: 'API contracts & live test harness' },
  { id: 'android-project', label: 'Android / Mobile Scaffold', hint: 'Mobile web prototype + Kotlin spec' },
];

const AGENT_ICONS: Record<AutonomousAgentRole, React.ComponentType<{ className?: string }>> = {
  rio: Bot,
  planner: Sparkles,
  architect: Cpu,
  designer: Layout,
  developer: Terminal,
  tester: FlaskConical,
  reviewer: SearchCheck,
};

const PHASE_LABELS: Record<AutonomousWorkflowPhase, string> = {
  analyzing: 'RIO Analyzing Objective',
  planning: 'Planner Agent Active',
  architecting: 'Architect Agent Designing',
  designing: 'UI/UX Designer Agent',
  awaiting_approval: 'Awaiting User Approval',
  developing: 'Developer Agent Coding',
  testing: 'Tester Agent Running QA',
  reviewing: 'Reviewer Agent Auditing',
  paused: 'Paused',
  completed: 'Delivery Ready',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

function getTaskStatusStyle(status: AutonomousTaskStatus): string {
  switch (status) {
    case 'completed':
      return 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10';
    case 'running':
      return 'text-[#62D9FF] border-[#438BFF]/50 bg-[#438BFF]/15';
    case 'retrying':
      return 'text-amber-300 border-amber-500/40 bg-amber-500/15';
    case 'failed':
      return 'text-rose-400 border-rose-500/40 bg-rose-500/10';
    case 'blocked':
      return 'text-amber-300 border-amber-500/35 bg-amber-500/10';
    default:
      return 'text-[var(--husk-text-muted)] border-[var(--husk-border)] bg-[var(--husk-surface-2)]';
  }
}

export const AutonomousEngineModal: React.FC<AutonomousEngineModalProps> = ({
  isOpen,
  initialPrompt = '',
  projects,
  activeProjectId,
  authToken,
  languagePref = 'auto',
  knowledgeContext = '',
  extensionPermissions,
  webSearchPermissionEnabled = true,
  onClose,
  onProjectSaved,
  onOpenStudio,
  onSendToChat,
  onRunningChange,
}) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [targetStack, setTargetStack] = useState<AutonomousTargetStack>('auto');
  const [selectedTargetProjectId, setSelectedTargetProjectId] = useState<string>('');
  const [projectName, setProjectName] = useState('');
  const [snapshot, setSnapshot] = useState<AutonomousRunSnapshot | null>(null);
  const [runHistory, setRunHistory] = useState<AutonomousRunSnapshot[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [selectedAgentRole, setSelectedAgentRole] = useState<AutonomousAgentRole>('rio');
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [copiedAgentOutput, setCopiedAgentOutput] = useState(false);
  const [copiedFileContent, setCopiedFileContent] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const handleCopyAgentOutput = async (text: string) => {
    if (!text) return;
    const ok = await copyTextResilient(text);
    if (ok) {
      setCopiedAgentOutput(true);
      setTimeout(() => setCopiedAgentOutput(false), 2000);
    }
  };

  const handleCopyInspectedFile = async (content: string) => {
    if (!content) return;
    const ok = await copyTextResilient(content);
    if (ok) {
      setCopiedFileContent(true);
      setTimeout(() => setCopiedFileContent(false), 2000);
    }
  };

  const isRunActive = Boolean(
    snapshot &&
      !['completed', 'failed', 'cancelled'].includes(snapshot.phase) &&
      !snapshot.finishedAt
  );

  useEffect(() => {
    onRunningChange?.(isRunActive);
  }, [isRunActive, onRunningChange]);

  useEffect(() => {
    if (isOpen && initialPrompt && !isRunActive) {
      setPrompt(initialPrompt);
    }
  }, [isOpen, initialPrompt, isRunActive]);

  useEffect(() => {
    if (!isOpen) return;
    const headers: Record<string, string> = {
      'X-Husk9-Workspace-Id': getWorkspaceClientId(),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    };
    fetch('/api/rio/autonomous/runs', { headers, credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.runs)) {
          setRunHistory(data.runs);
        }
      })
      .catch(() => {});
  }, [isOpen, authToken]);

  useEffect(() => {
    if (snapshot?.activeAgent) {
      setSelectedAgentRole(snapshot.activeAgent);
    }
  }, [snapshot?.activeAgent]);

  if (!isOpen) return null;

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    'X-Husk9-Workspace-Id': getWorkspaceClientId(),
    'X-Requested-With': 'XMLHttpRequest',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
  });

  const handleLaunchRun = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = prompt.trim();
    if (!clean || isRunActive) return;

    setLaunchError(null);
    setSelectedFileIndex(0);
    setShowHistory(false);

    const abortCtrl = new AbortController();
    streamAbortRef.current = abortCtrl;

    try {
      const res = await fetch('/api/rio/autonomous/run', {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'same-origin',
        signal: abortCtrl.signal,
        body: JSON.stringify({
          prompt: clean,
          targetStack,
          projectId: selectedTargetProjectId || undefined,
          projectName: projectName.trim() || undefined,
          languagePref,
          knowledgeContext,
          extensionPermissions,
          enableWebSearch: webSearchPermissionEnabled,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setLaunchError(errData?.error || `Failed to start autonomous workflow (HTTP ${res.status}).`);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setLaunchError('Streaming response unavailable.');
        return;
      }

      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          for (const line of evt.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data: ')) continue;
            const payloadStr = trimmed.slice(6).trim();
            if (payloadStr === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payloadStr);
              if (parsed.snapshot) {
                const nextSnap = parsed.snapshot as AutonomousRunSnapshot;
                setSnapshot(nextSnap);
                if (nextSnap.project && ['completed', 'failed'].includes(nextSnap.phase)) {
                  onProjectSaved(nextSnap.project, true);
                }
              }
            } catch {
              // ignore partial chunk
            }
          }
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setLaunchError(err?.message || 'Autonomous workflow connection interrupted.');
      }
    } finally {
      if (streamAbortRef.current === abortCtrl) {
        streamAbortRef.current = null;
      }
    }
  };

  const handleControl = async (action: 'pause' | 'resume' | 'cancel') => {
    if (!snapshot?.runId || controlBusy) return;
    setControlBusy(true);
    try {
      const res = await fetch(`/api/rio/autonomous/${encodeURIComponent(snapshot.runId)}/control`, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.snapshot) {
        setSnapshot(data.snapshot);
      }
      if (action === 'cancel') {
        streamAbortRef.current?.abort();
      }
    } catch {
      // ignore control error
    } finally {
      setControlBusy(false);
    }
  };

  const handleApprovalDecision = async (approved: boolean) => {
    if (!snapshot?.runId || !snapshot.pendingApproval || approvalBusy) return;
    setApprovalBusy(true);
    try {
      await fetch(`/api/rio/autonomous/${encodeURIComponent(snapshot.runId)}/approve`, {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'same-origin',
        body: JSON.stringify({
          approvalId: snapshot.pendingApproval.id,
          approved,
        }),
      });
    } catch {
      // ignore error
    } finally {
      setApprovalBusy(false);
    }
  };

  const activeAgentObj =
    snapshot?.agents.find((a) => a.agentRole === selectedAgentRole) || snapshot?.agents[0];
  const generatedFiles = snapshot?.project?.files || [];
  const inspectedFile = generatedFiles[selectedFileIndex] || generatedFiles[0];

  const handleLaunchLivePreview = () => {
    if (!snapshot?.project) return;
    onProjectSaved(snapshot.project, true);
    onClose();
    onOpenStudio('preview', snapshot.project);
  };

  const handleOpenInStudio = () => {
    if (!snapshot?.project) return;
    onProjectSaved(snapshot.project, true);
    onClose();
    onOpenStudio('coding', snapshot.project);
  };

  const handleDeliverToChat = () => {
    if (!snapshot) return;
    const summaryText =
      snapshot.finalSummary ||
      `## HUSKGENIX Autonomous Engine — ${snapshot.projectName}\n\nPhase: **${snapshot.phase}**\nStack: ${snapshot.resolvedStackLabel}`;
    onSendToChat(`Autonomous Build: ${snapshot.projectName}`, summaryText);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4">
      <div className="w-full max-w-6xl h-[92dvh] flex flex-col rounded-2xl bg-[#09090B] border border-[#292930] shadow-2xl overflow-hidden text-[#F5F5F7]">
        {/* Top Orchestrator Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#292930] bg-[#0D0D10] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {isRunActive && !snapshot?.isPaused ? (
              <RioNeuralThinkingOrb active size="sm" variant="compact" statusText="" />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-[#438BFF]/15 border border-[#438BFF]/40 flex items-center justify-center text-[#62D9FF] shrink-0">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold tracking-tight text-[#F5F5F7] truncate">
                  HUSKGENIX · Autonomous Multi-Agent Engine
                </h2>
                {snapshot && (
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${
                      snapshot.phase === 'completed'
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                        : snapshot.phase === 'failed'
                        ? 'border-rose-500/40 bg-rose-500/12 text-rose-300'
                        : snapshot.phase === 'awaiting_approval' || snapshot.phase === 'paused'
                        ? 'border-amber-500/40 bg-amber-500/12 text-amber-300'
                        : 'border-[#438BFF]/40 bg-[#438BFF]/12 text-[#62D9FF]'
                    }`}
                  >
                    {PHASE_LABELS[snapshot.phase]}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#A1A1AA] truncate">
                {snapshot
                  ? `Orchestrator: RIO 9.0 ULTRA · ${snapshot.resolvedStackLabel} · Progress: ${snapshot.progressPct}%`
                  : 'RIO orchestrates Planner, Architect, UI/UX Designer, Developer, Tester & Reviewer agents.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {snapshot && (
              <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#18181D] border border-[#292930]">
                <div className="w-20 h-1.5 rounded-full bg-[#292930] overflow-hidden">
                  <div
                    className="h-full bg-[#438BFF] transition-[width] duration-300"
                    style={{ width: `${snapshot.progressPct}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#62D9FF]">
                  {snapshot.progressPct}%
                </span>
              </div>
            )}

            {isRunActive && (
              <>
                <button
                  type="button"
                  disabled={controlBusy || snapshot?.phase === 'awaiting_approval'}
                  onClick={() => handleControl(snapshot?.isPaused ? 'resume' : 'pause')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#1C1C22] border border-[#292930] text-xs font-medium text-[#F5F5F7] disabled:opacity-45 whitespace-nowrap"
                >
                  {snapshot?.isPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-300" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={controlBusy}
                  onClick={() => handleControl('cancel')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-300 disabled:opacity-45 whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Cancel</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#1C1C22] border border-[#292930] text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F7] whitespace-nowrap"
              title="View past autonomous builds"
            >
              <History className="w-3.5 h-3.5 text-[#62D9FF]" />
              <span className="hidden md:inline">History ({runHistory.length})</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-[#18181D] text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors"
              aria-label="Close Autonomous Engine"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
          {/* Launch Form */}
          <form
            onSubmit={handleLaunchRun}
            className="p-3.5 rounded-2xl bg-[#111114] border border-[#292930] space-y-3"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-6">
                <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
                  Engineering Goal for RIO 9.0 ULTRA
                </label>
                <textarea
                  rows={2}
                  value={prompt}
                  disabled={isRunActive}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe an app, 2D/3D game, website, API + test UI, or stateful database tool to plan, build, verify, and preview..."
                  className="w-full rounded-xl bg-[#1C1C22] border border-[#292930] focus:border-[#438BFF] px-3 py-2 text-xs text-[#F5F5F7] placeholder-[#A1A1AA]/65 outline-none resize-none disabled:opacity-60"
                />
              </div>

              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-medium text-[#A1A1AA]">
                  Target Architecture
                </label>
                <select
                  value={targetStack}
                  disabled={isRunActive}
                  onChange={(e) => setTargetStack(e.target.value as AutonomousTargetStack)}
                  className="w-full rounded-xl bg-[#1C1C22] border border-[#292930] focus:border-[#438BFF] px-2.5 py-2 text-xs text-[#F5F5F7] outline-none disabled:opacity-60"
                >
                  {STACK_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={projectName}
                  disabled={isRunActive}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Optional project name"
                  className="w-full rounded-xl bg-[#1C1C22] border border-[#292930] focus:border-[#438BFF] px-2.5 py-1.5 text-xs text-[#F5F5F7] placeholder-[#A1A1AA]/60 outline-none disabled:opacity-60"
                />
              </div>

              <div className="lg:col-span-3 flex flex-col justify-between gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
                    Workspace Target
                  </label>
                  <select
                    value={selectedTargetProjectId}
                    disabled={isRunActive}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedTargetProjectId(nextId);
                      const found = projects.find((p) => p.id === nextId);
                      if (found) setProjectName(found.name);
                    }}
                    className="w-full rounded-xl bg-[#1C1C22] border border-[#292930] focus:border-[#438BFF] px-2.5 py-2 text-xs text-[#F5F5F7] outline-none disabled:opacity-60"
                  >
                    <option value="">Create New Workspace Project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        Update: {p.name} ({p.files.length} files)
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={!prompt.trim() || isRunActive}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#438BFF] hover:bg-[#357AE8] text-white text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {isRunActive ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Orchestrating...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Launch Autonomous Build</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {activeProjectId && !selectedTargetProjectId && (
              <div className="text-[11px] text-[#A1A1AA]">
                Tip: Creating a new standalone project by default. Select an existing project in Workspace Target to trigger an interactive overwrite approval gate.
              </div>
            )}

            {launchError && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{launchError}</span>
              </div>
            )}
          </form>

          {/* Past Run History Picker */}
          {showHistory && (
            <div className="p-3 rounded-2xl bg-[#111114] border border-[#292930] space-y-2">
              <div className="text-xs font-semibold text-[#F5F5F7]">Recent Autonomous Builds</div>
              {runHistory.length === 0 ? (
                <p className="text-xs text-[#A1A1AA]">No persisted autonomous runs yet in this workspace.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {runHistory.slice(0, 9).map((r) => (
                    <button
                      key={r.runId}
                      type="button"
                      onClick={() => {
                        setSnapshot(r);
                        setShowHistory(false);
                      }}
                      className="p-2.5 rounded-xl bg-[#18181D] hover:bg-[#1C1C22] border border-[#292930] text-left transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#F5F5F7]">
                        <span className="truncate">{r.projectName}</span>
                        <span className="text-[10px] text-[#62D9FF] shrink-0">{r.phase}</span>
                      </div>
                      <p className="text-[11px] text-[#A1A1AA] line-clamp-1 mt-0.5">{r.prompt}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Human Approval Gate */}
          {snapshot?.pendingApproval && !snapshot.pendingApproval.resolved && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/45 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-semibold text-amber-200">
                    {snapshot.pendingApproval.title}
                  </div>
                  <p className="text-xs text-[#F5F5F7]/90 leading-relaxed">
                    {snapshot.pendingApproval.reason}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {snapshot.pendingApproval.affectedFiles.map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 rounded-md bg-[#09090B]/70 border border-amber-500/30 text-[11px] font-mono text-amber-200"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  disabled={approvalBusy}
                  onClick={() => handleApprovalDecision(false)}
                  className="px-3 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#1C1C22] border border-[#292930] text-xs font-medium text-[#A1A1AA] hover:text-[#F5F5F7]"
                >
                  Reject &amp; Cancel
                </button>
                <button
                  type="button"
                  disabled={approvalBusy}
                  onClick={() => handleApprovalDecision(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#438BFF] hover:bg-[#357AE8] text-xs font-semibold text-white"
                >
                  {approvalBusy ? 'Applying...' : 'Approve & Continue'}
                </button>
              </div>
            </div>
          )}

          {/* Active Snapshot Dashboard */}
          {snapshot ? (
            <>
              {/* Honest Capability Disclosure */}
              {snapshot.capabilityNotice && (
                <div className="px-3.5 py-2.5 rounded-xl bg-[#18181D] border border-[#438BFF]/35 text-xs text-[#F5F5F7]/90 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-[#62D9FF] shrink-0 mt-0.5" />
                  <span>{snapshot.capabilityNotice}</span>
                </div>
              )}

              {/* Agent Squad Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#A1A1AA] uppercase tracking-wider px-0.5">
                  <span>Multi-Agent Squad</span>
                  {snapshot.repairPasses > 0 && (
                    <span className="text-amber-300 font-mono">
                      Auto-Repair Passes: {snapshot.repairPasses}/2
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {snapshot.agents.map((agent) => {
                    const Icon = AGENT_ICONS[agent.agentRole] || Bot;
                    const isSelected = selectedAgentRole === agent.agentRole;
                    const isActive =
                      snapshot.activeAgent === agent.agentRole &&
                      (agent.status === 'running' || agent.status === 'retrying');
                    return (
                      <button
                        key={agent.agentRole}
                        type="button"
                        onClick={() => setSelectedAgentRole(agent.agentRole)}
                        className={`p-2.5 rounded-xl border text-left transition-colors min-w-0 ${
                          isActive
                            ? 'bg-[#438BFF]/15 border-[#438BFF] shadow-[0_0_16px_rgba(67,139,255,0.18)]'
                            : isSelected
                            ? 'bg-[#18181D] border-[#62D9FF]/50'
                            : 'bg-[#111114] border-[#292930] hover:bg-[#18181D]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive
                                ? 'text-[#62D9FF]'
                                : agent.status === 'completed'
                                ? 'text-emerald-400'
                                : agent.status === 'failed'
                                ? 'text-rose-400'
                                : 'text-[#A1A1AA]'
                            }`}
                          />
                          {isActive ? (
                            <Loader2 className="w-3 h-3 animate-spin text-[#62D9FF] shrink-0" />
                          ) : agent.status === 'completed' ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : agent.status === 'failed' ? (
                            <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                          ) : null}
                        </div>
                        <div className="text-[11px] font-semibold text-[#F5F5F7] truncate">
                          {agent.displayName}
                        </div>
                        <div className="text-[10px] text-[#A1A1AA] truncate mt-0.5">
                          {agent.currentTask}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Main 2-Column Activity + Verification/Delivery */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Left: Task Dependency Graph + Agent Output + Live Timeline */}
                <div className="lg:col-span-6 space-y-4 min-w-0">
                  {/* Tasks & Dependencies */}
                  <div className="p-3.5 rounded-2xl bg-[#111114] border border-[#292930] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#F5F5F7]">
                        Task &amp; Dependency Pipeline
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#A1A1AA]">
                        {snapshot.tasks.filter((t) => t.status === 'completed').length}/
                        {snapshot.tasks.length} complete
                      </span>
                    </div>
                    <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                      {snapshot.tasks.map((task) => (
                        <div
                          key={task.id}
                          className="p-2.5 rounded-xl bg-[#18181D] border border-[#292930] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#F5F5F7] truncate">
                              {task.title}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase shrink-0 ${getTaskStatusStyle(
                                task.status
                              )}`}
                            >
                              {task.status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-[#A1A1AA]">
                            <span>
                              Agent: <strong className="text-[#62D9FF]">{task.assignedAgent.toUpperCase()}</strong>
                              {task.dependsOn.length > 0 && ` · After: ${task.dependsOn.join(', ')}`}
                            </span>
                            {typeof task.durationMs === 'number' && (
                              <span className="font-mono tabular-nums">{task.durationMs}ms</span>
                            )}
                          </div>
                          {task.outputSummary && (
                            <p className="text-[11px] text-[#F5F5F7]/80 leading-snug">
                              {task.outputSummary}
                            </p>
                          )}
                          {task.error && (
                            <p className="text-[11px] text-rose-300 leading-snug">{task.error}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Selected Agent Output */}
                  {activeAgentObj && (
                    <div className="p-3.5 rounded-2xl bg-[#111114] border border-[#292930] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-[#F5F5F7]">
                          {activeAgentObj.displayName} · {activeAgentObj.specialty}
                        </div>
                        <div className="flex items-center gap-2">
                          {typeof activeAgentObj.durationMs === 'number' && (
                            <span className="text-[10px] font-mono tabular-nums text-[#A1A1AA]">
                              {activeAgentObj.durationMs}ms
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyAgentOutput(
                                activeAgentObj.outputPreview || activeAgentObj.currentTask
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-[#18181D] text-[10px] text-[#A1A1AA] hover:text-[#62D9FF] transition-colors"
                            title="Copy agent output"
                          >
                            {copiedAgentOutput ? (
                              <>
                                <Check className="w-3 h-3 text-[#62D9FF]" />
                                <span className="text-[#62D9FF]">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <pre className="text-[11px] font-mono text-[#F5F5F7]/85 bg-[#09090B] border border-[#292930] rounded-xl p-2.5 max-h-40 overflow-y-auto whitespace-pre-wrap break-words">
                        {activeAgentObj.outputPreview || activeAgentObj.currentTask}
                      </pre>
                    </div>
                  )}

                  {/* Collaboration Timeline */}
                  <div className="p-3.5 rounded-2xl bg-[#111114] border border-[#292930] space-y-2">
                    <div className="text-xs font-semibold text-[#F5F5F7]">
                      Live Agent Collaboration Timeline
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {snapshot.timeline.map((evt) => (
                        <div
                          key={evt.id}
                          className="flex items-start gap-2 text-[11px] py-1 border-b border-[#292930]/60 last:border-b-0"
                        >
                          <span className="px-1.5 py-0.5 rounded bg-[#18181D] border border-[#292930] text-[10px] font-mono text-[#62D9FF] uppercase shrink-0">
                            {evt.agentRole}
                          </span>
                          <span className="text-[#F5F5F7]/90 leading-snug flex-1 min-w-0 break-words">
                            {evt.message}
                          </span>
                          <span className="text-[10px] font-mono text-[#A1A1AA] shrink-0">
                            {new Date(evt.timestamp).toLocaleTimeString([], {
                              hour12: false,
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right: Review Audit, Verification Report, Files & Delivery */}
                <div className="lg:col-span-6 space-y-4 min-w-0">
                  {/* Reviewer Agent Report */}
                  {snapshot.reviewReport && (
                    <div className="p-3.5 rounded-2xl bg-[#111114] border border-[#292930] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#F5F5F7] flex items-center gap-1.5">
                          <SearchCheck className="w-3.5 h-3.5 text-[#62D9FF]" />
                          Reviewer Agent Audit
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                            snapshot.reviewReport.approved
                              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                              : 'border-amber-500/40 bg-amber-500/12 text-amber-300'
                          }`}
                        >
                          {snapshot.reviewReport.scoreLabel}
                        </span>
                      </div>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        {snapshot.reviewReport.summary}
                      </p>
                      {snapshot.reviewReport.issues.length > 0 && (
                        <div className="space-y-1 pt-1">
                          {snapshot.reviewReport.issues.map((iss, idx) => (
                            <div
                              key={idx}
                              className="text-[11px] px-2.5 py-1.5 rounded-lg bg-[#18181D] border border-[#292930] text-[#F5F5F7]/90"
                            >
                              <span className="font-mono text-[10px] text-[#62D9FF] uppercase mr-1.5">
                                [{iss.severity} → {iss.targetAgent}]
                              </span>
                              {iss.file && (
                                <span className="font-mono text-[10px] text-[#A1A1AA] mr-1.5">
                                  {iss.file}:
                                </span>
                              )}
                              <span>{iss.description}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Honest Build & Testing Verification Panel */}
                  {snapshot.verificationReport && (
                    <ProjectVerificationPanel
                      projectName={snapshot.projectName}
                      status={snapshot.verificationReport.status}
                      report={snapshot.verificationReport}
                      onRunInLivePreview={snapshot.project ? handleLaunchLivePreview : undefined}
                    />
                  )}

                  {/* Generated Workspace Files Inspector */}
                  {generatedFiles.length > 0 && (
                    <div className="p-3.5 rounded-2xl bg-[#111114] border border-[#292930] space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-[#F5F5F7] flex items-center gap-1.5">
                          <FileCode2 className="w-3.5 h-3.5 text-[#62D9FF]" />
                          Generated Workspace Files ({generatedFiles.length})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[#A1A1AA] truncate">
                            {snapshot.project?.name}
                          </span>
                          {inspectedFile && (
                            <button
                              type="button"
                              onClick={() => handleCopyInspectedFile(inspectedFile.content)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-[#18181D] text-[10px] text-[#A1A1AA] hover:text-[#62D9FF] transition-colors"
                              title={`Copy ${inspectedFile.name}`}
                            >
                              {copiedFileContent ? (
                                <>
                                  <Check className="w-3 h-3 text-[#62D9FF]" />
                                  <span className="text-[#62D9FF]">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy File</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {generatedFiles.map((file, idx) => (
                          <button
                            key={file.id || file.name}
                            type="button"
                            onClick={() => setSelectedFileIndex(idx)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono transition-colors ${
                              idx === selectedFileIndex
                                ? 'bg-[#438BFF]/20 border-[#438BFF] text-[#62D9FF]'
                                : 'bg-[#18181D] border-[#292930] text-[#A1A1AA] hover:text-[#F5F5F7]'
                            }`}
                          >
                            {file.name}
                          </button>
                        ))}
                      </div>

                      {inspectedFile && (
                        <pre className="text-[11px] font-mono text-[#F5F5F7]/90 bg-[#09090B] border border-[#292930] rounded-xl p-3 max-h-56 overflow-auto whitespace-pre-wrap break-words">
                          {inspectedFile.content}
                        </pre>
                      )}
                    </div>
                  )}

                  {/* Final Delivery Actions */}
                  {snapshot.project && (
                    <div className="p-3.5 rounded-2xl bg-[#18181D] border border-[#438BFF]/40 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#F5F5F7]">
                          Project Delivery Ready
                        </div>
                        <div className="text-[11px] text-[#A1A1AA]">
                          Launch Live Preview to verify browser DOM, interactions, and zero runtime errors.
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={handleLaunchLivePreview}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#438BFF] hover:bg-[#357AE8] text-white text-xs font-semibold whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Run in Live Preview</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenInStudio}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111114] hover:bg-[#1C1C22] border border-[#292930] text-[#F5F5F7] text-xs font-medium whitespace-nowrap"
                        >
                          <Layers className="w-3.5 h-3.5 text-[#62D9FF]" />
                          <span>Open in Creative Studio</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDeliverToChat}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111114] hover:bg-[#1C1C22] border border-[#292930] text-[#F5F5F7] text-xs font-medium whitespace-nowrap"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5 text-[#62D9FF]" />
                          <span>Send Report to Chat</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="p-6 rounded-2xl bg-[#111114] border border-[#292930] text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#438BFF]/15 border border-[#438BFF]/35 flex items-center justify-center text-[#62D9FF]">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-semibold text-[#F5F5F7]">
                Autonomous Multi-Agent Software Engine
              </h3>
              <p className="text-xs text-[#A1A1AA] max-w-xl mx-auto leading-relaxed">
                Enter an engineering goal above. <strong className="text-[#F5F5F7]">RIO 9.0 ULTRA</strong> coordinates{' '}
                Planner, Architect, UI/UX Designer, Developer, Tester, and Reviewer agents with real static integrity checks,
                Node VM validation, autonomous repair passes, Pause/Resume controls, and human overwrite approval.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {[
                  'Build an Obsidian Black task & invoice manager with IndexedDB storage',
                  'Build a 3D Three.js neon space obstacle dodge game with score tracking',
                  'Create a REST API tester & interactive endpoint workbench web app',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setPrompt(sample)}
                    className="inline-flex max-w-full items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#1C1C22] border border-[#292930] text-[11px] text-[#A1A1AA] hover:text-[#F5F5F7] transition-colors text-left whitespace-normal break-words"
                  >
                    <span className="min-w-0">{sample}</span>
                    <ChevronRight className="w-3 h-3 text-[#62D9FF] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
