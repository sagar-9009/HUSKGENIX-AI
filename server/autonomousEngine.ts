import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'crypto';
import { ThinkingLevel } from '@google/genai';
import type {
  AutonomousAgentRole,
  AutonomousAgentState,
  AutonomousApprovalRequest,
  AutonomousReviewIssue,
  AutonomousReviewReport,
  AutonomousRunSnapshot,
  AutonomousTargetStack,
  AutonomousTaskItem,
  AutonomousTimelineEvent,
  AutonomousWorkflowPhase,
  ProjectBuildStatus,
  ProjectVerificationReport,
  WorkspaceProject,
} from '../src/types';
import {
  extractPlannedFilesFromPlan,
  verifyProjectStaticIntegrity,
  buildServerVerificationReport,
  formatHonestBuildReportMarkdown,
} from '../src/utils/projectVerification';
import { validateAndExecuteProjectFiles } from './independentTools';
import type { WebSearchMode, WebSourceResult, WebSearchStatusPayload } from './webEngine';

export interface AutonomousEngineDeps {
  resolveScope: (req: Request) => Promise<string>;
  generateTextViaRouter: (opts: {
    scope: string;
    contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
    systemInstruction: string;
    tools?: any[];
    responseMimeType?: string;
    thinkingLevel?: ThinkingLevel;
    preferFast?: boolean;
    temperature?: number;
    maxOutputTokens?: number;
    signal?: AbortSignal;
  }) => Promise<{
    text: string;
    groundingSources: Array<{ title?: string; uri?: string }>;
    modelUsed: string;
    routedProvider: string;
    fallbackUsed: boolean;
  }>;
  resolveUniversalSearchForPrompt: (opts: {
    scope: string;
    query: string;
    mode: WebSearchMode;
    providerPref?: any;
    agentRole?: string;
    projectId?: string;
    extensionPermissions?: string[];
    signal?: AbortSignal;
  }) => Promise<{
    sources: WebSourceResult[];
    queries: string[];
    status: WebSearchStatusPayload;
    contextAddon: string;
    allowNativeGoogleSearch: boolean;
  }>;
  readJsonFile: <T>(filename: string, fallback: T) => Promise<T>;
  writeJsonFile: (filename: string, data: unknown) => Promise<void>;
  upsertProjectInWorkspaceStore: (
    scope: string,
    projectInput: {
      id?: string;
      name: string;
      description: string;
      kind: 'app' | 'game' | 'writing' | 'research' | 'code';
      files: Array<{ name: string; language: string; content: string }>;
      buildStatus?: ProjectBuildStatus;
      plannedFiles?: string[];
      verificationReport?: ProjectVerificationReport;
    }
  ) => Promise<WorkspaceProject>;
  parseGeneratedProjectPayload: (
    rawText: string,
    defaultName: string
  ) => {
    projectName: string;
    description: string;
    kind: 'app' | 'game' | 'writing' | 'research' | 'code';
    files: Array<{ name: string; language: string; content: string }>;
  };
  sanitizeProjectFileName: (rawName: unknown, fallback?: string) => string;
  inferProjectFileLanguage: (fileName: string, rawLang?: unknown) => string;
  classifyRouterError: (err: any) => {
    category: string;
    statusCode: number;
    userMessage: string;
    rawDetail: string;
    retryable: boolean;
  };
  buildLanguageDirective: (languagePref?: string) => string;
  stripThinkingTags: (text: string) => string;
  recordTelemetry: (
    scope: string,
    entry: {
      modelUsed?: string;
      latencyMs: number;
      estimatedChars?: number;
      fallbackUsed?: boolean;
      errorMessage?: string;
      kind: 'chat' | 'research' | 'multi-agent' | 'task';
    }
  ) => Promise<void>;
}

interface AutonomousRunController {
  runId: string;
  scope: string;
  abortController: AbortController;
  isPaused: boolean;
  isCancelled: boolean;
  resumeResolvers: Array<() => void>;
  pendingApprovalResolver?: {
    approvalId: string;
    resolve: (approved: boolean) => void;
  };
  snapshot: AutonomousRunSnapshot;
  listeners: Set<(snapshot: AutonomousRunSnapshot) => void>;
}

const VALID_STACKS: AutonomousTargetStack[] = [
  'auto',
  'web-app',
  'game-2d',
  'game-3d',
  'interactive-site',
  'api-backend',
  'database-app',
  'android-project',
];

function createInitialAgents(): AutonomousAgentState[] {
  return [
    {
      agentRole: 'rio',
      displayName: 'RIO',
      specialty: 'Central AI Orchestrator & Final Delivery',
      currentTask: 'Analyzing objective & coordinating team',
      status: 'idle',
      retries: 0,
    },
    {
      agentRole: 'planner',
      displayName: 'Planner Agent',
      specialty: 'Scope, Tasks, Dependencies & File Manifest',
      currentTask: 'Awaiting RIO delegation',
      status: 'idle',
      retries: 0,
    },
    {
      agentRole: 'architect',
      displayName: 'Architect Agent',
      specialty: 'Tech Stack, File Tree, APIs & Storage',
      currentTask: 'Awaiting implementation plan',
      status: 'idle',
      retries: 0,
    },
    {
      agentRole: 'designer',
      displayName: 'UI/UX Designer Agent',
      specialty: 'Visual Hierarchy, Layout & Responsiveness',
      currentTask: 'Awaiting system architecture',
      status: 'idle',
      retries: 0,
    },
    {
      agentRole: 'developer',
      displayName: 'Developer Agent',
      specialty: 'Frontend, Backend & Logic Implementation',
      currentTask: 'Awaiting approved specs',
      status: 'idle',
      retries: 0,
    },
    {
      agentRole: 'tester',
      displayName: 'Tester Agent',
      specialty: 'Static Audit, Node VM Execution & QA',
      currentTask: 'Awaiting workspace files',
      status: 'idle',
      retries: 0,
    },
    {
      agentRole: 'reviewer',
      displayName: 'Reviewer Agent',
      specialty: 'Requirements & Code Quality Gate',
      currentTask: 'Awaiting QA diagnostics',
      status: 'idle',
      retries: 0,
    },
  ];
}

function createInitialTasks(): AutonomousTaskItem[] {
  return [
    {
      id: 'task-analyze',
      title: 'RIO Objective Analysis & Delegation',
      description: 'Classify requirements, capabilities, permissions & agent dependencies.',
      assignedAgent: 'rio',
      dependsOn: [],
      status: 'pending',
      retries: 0,
    },
    {
      id: 'task-plan',
      title: 'Implementation Planning & File Manifest',
      description: 'Break objective into ordered tasks and declare exact workspace filenames.',
      assignedAgent: 'planner',
      dependsOn: ['task-analyze'],
      status: 'pending',
      retries: 0,
    },
    {
      id: 'task-arch',
      title: 'System & Data Architecture Design',
      description: 'Design components, API contracts, state management & persistence schema.',
      assignedAgent: 'architect',
      dependsOn: ['task-plan'],
      status: 'pending',
      retries: 0,
    },
    {
      id: 'task-ux',
      title: 'UI/UX & Responsive Layout Specification',
      description: 'Specify Obsidian-grade interface, controls, ergonomics & feedback states.',
      assignedAgent: 'designer',
      dependsOn: ['task-arch'],
      status: 'pending',
      retries: 0,
    },
    {
      id: 'task-dev',
      title: 'Multi-File Code Synthesis & Persistence',
      description: 'Build complete functional application/game code matching architecture & specs.',
      assignedAgent: 'developer',
      dependsOn: ['task-ux'],
      status: 'pending',
      retries: 0,
    },
    {
      id: 'task-test',
      title: 'Automated Static & Node VM Sandbox QA',
      description: 'Verify file integrity, references, syntax & Node VM runtime checks honestly.',
      assignedAgent: 'tester',
      dependsOn: ['task-dev'],
      status: 'pending',
      retries: 0,
    },
    {
      id: 'task-review',
      title: 'Final Quality & Requirement Audit',
      description: 'Inspect code for completeness, bugs, or missing features before delivery.',
      assignedAgent: 'reviewer',
      dependsOn: ['task-test'],
      status: 'pending',
      retries: 0,
    },
    {
      id: 'task-deliver',
      title: 'RIO Verification Report & Project Delivery',
      description: 'Compile honest status report and prepare project for Live Preview.',
      assignedAgent: 'rio',
      dependsOn: ['task-review'],
      status: 'pending',
      retries: 0,
    },
  ];
}

function classifyStackAndCapabilities(
  prompt: string,
  requestedStack: AutonomousTargetStack
): {
  resolvedStack: Exclude<AutonomousTargetStack, 'auto'>;
  resolvedStackLabel: string;
  projectKind: 'app' | 'game' | 'code';
  capabilityNotice?: string;
} {
  const lower = prompt.toLowerCase();
  let resolved: Exclude<AutonomousTargetStack, 'auto'> =
    requestedStack && requestedStack !== 'auto' ? requestedStack : 'web-app';

  if (requestedStack === 'auto') {
    if (/\b(android|apk|kotlin|jetpack\s*compose|mobile\s*app|gradle)\b/.test(lower)) {
      resolved = 'android-project';
    } else if (/\b(3d|three\.?js|webgl|voxel|fps|first[- ]person|racing\s*game|flight\s*sim)\b/.test(lower)) {
      resolved = 'game-3d';
    } else if (/\b(game|2d|canvas|arcade|platformer|puzzle|chess|snake|tetris|shooter|rpg)\b/.test(lower)) {
      resolved = 'game-2d';
    } else if (/\b(api|backend|endpoint|express|rest|graphql|microservice|webhook|server)\b/.test(lower)) {
      resolved = 'api-backend';
    } else if (/\b(database|sqlite|indexeddb|postgres|crud|inventory|crm|ledger|tracker\s*with\s*storage)\b/.test(lower)) {
      resolved = 'database-app';
    } else if (/\b(website|landing\s*page|portfolio|showcase|marketing\s*site|editorial)\b/.test(lower)) {
      resolved = 'interactive-site';
    } else {
      resolved = 'web-app';
    }
  }

  switch (resolved) {
    case 'game-3d':
      return {
        resolvedStack: resolved,
        resolvedStackLabel: '3D WebGL Game (Three.js / Canvas)',
        projectKind: 'game',
      };
    case 'game-2d':
      return {
        resolvedStack: resolved,
        resolvedStackLabel: '2D HTML5 Canvas Game',
        projectKind: 'game',
      };
    case 'interactive-site':
      return {
        resolvedStack: resolved,
        resolvedStackLabel: 'Interactive Responsive Website',
        projectKind: 'app',
      };
    case 'api-backend':
      return {
        resolvedStack: resolved,
        resolvedStackLabel: 'Backend API + Interactive Test Harness',
        projectKind: 'code',
        capabilityNotice:
          'Browser Live Preview runs frontend HTML/JS harnesses only; server code (e.g. Node/Express routes) is generated and statically syntax-checked alongside an interactive API simulator in index.html.',
      };
    case 'database-app':
      return {
        resolvedStack: resolved,
        resolvedStackLabel: 'Stateful Persistent Web App (IndexedDB / LocalStorage)',
        projectKind: 'app',
      };
    case 'android-project':
      return {
        resolvedStack: resolved,
        resolvedStackLabel: 'Mobile Web Prototype + Android/Kotlin Architecture',
        projectKind: 'app',
        capabilityNotice:
          'Native Android APK / Gradle builds cannot execute inside HUSKGENIX’s browser preview sandbox. RIO generates a live-previewable mobile web app (index.html) plus Android/Kotlin source scaffolding whose native APK compilation requires Android Studio.',
      };
    default:
      return {
        resolvedStack: 'web-app',
        resolvedStackLabel: 'Interactive Full-Featured Web App',
        projectKind: 'app',
      };
  }
}

export function createAutonomousEngineSystem(deps: AutonomousEngineDeps) {
  const router = express.Router();
  const activeRuns = new Map<string, AutonomousRunController>();

  const persistRunSnapshot = async (scope: string, snapshot: AutonomousRunSnapshot) => {
    try {
      const filename = `autonomous_runs_${scope}.json`;
      const existing = await deps.readJsonFile<AutonomousRunSnapshot[]>(filename, []);
      const idx = existing.findIndex((r) => r.runId === snapshot.runId);
      const compactSnapshot: AutonomousRunSnapshot = {
        ...snapshot,
        timeline: snapshot.timeline.slice(-80),
      };
      const next =
        idx >= 0
          ? existing.map((r, i) => (i === idx ? compactSnapshot : r))
          : [compactSnapshot, ...existing];
      await deps.writeJsonFile(filename, next.slice(0, 25));
    } catch {
      // non-fatal persistence failure
    }
  };

  const computeProgressPct = (snap: AutonomousRunSnapshot): number => {
    if (snap.phase === 'completed') return 100;
    if (snap.tasks.length === 0) return 0;
    let weight = 0;
    for (const task of snap.tasks) {
      if (task.status === 'completed') weight += 1;
      else if (task.status === 'running' || task.status === 'retrying') weight += 0.45;
    }
    return Math.min(99, Math.max(2, Math.round((weight / snap.tasks.length) * 100)));
  };

  const emitSnapshot = (ctrl: AutonomousRunController) => {
    ctrl.snapshot.updatedAt = Date.now();
    ctrl.snapshot.progressPct = computeProgressPct(ctrl.snapshot);
    const copy: AutonomousRunSnapshot = JSON.parse(JSON.stringify(ctrl.snapshot));
    for (const listener of ctrl.listeners) {
      try {
        listener(copy);
      } catch {
        // ignore listener failure
      }
    }
  };

  const appendTimeline = (
    ctrl: AutonomousRunController,
    agentRole: AutonomousAgentRole,
    kind: AutonomousTimelineEvent['kind'],
    message: string
  ) => {
    ctrl.snapshot.timeline.push({
      id: `evt-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
      timestamp: Date.now(),
      agentRole,
      kind,
      message,
    });
  };

  const setAgentState = (
    ctrl: AutonomousRunController,
    role: AutonomousAgentRole,
    patch: Partial<AutonomousAgentState>
  ) => {
    ctrl.snapshot.agents = ctrl.snapshot.agents.map((a) =>
      a.agentRole === role ? { ...a, ...patch } : a
    );
  };

  const setTaskState = (
    ctrl: AutonomousRunController,
    taskId: string,
    patch: Partial<AutonomousTaskItem>
  ) => {
    ctrl.snapshot.tasks = ctrl.snapshot.tasks.map((t) =>
      t.id === taskId ? { ...t, ...patch } : t
    );
  };

  const makeCancelError = (msg = 'Autonomous run cancelled by user') => {
    const err: any = new Error(msg);
    err.isCancelled = true;
    return err;
  };

  const awaitIfPausedOrAborted = async (ctrl: AutonomousRunController) => {
    if (ctrl.isCancelled || ctrl.abortController.signal.aborted) {
      throw makeCancelError();
    }
    if (!ctrl.isPaused) return;

    const prevPhase = ctrl.snapshot.phase;
    ctrl.snapshot.phase = 'paused';
    ctrl.snapshot.isPaused = true;
    emitSnapshot(ctrl);

    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        ctrl.abortController.signal.removeEventListener('abort', onAbort);
        reject(makeCancelError());
      };
      ctrl.abortController.signal.addEventListener('abort', onAbort, { once: true });
      ctrl.resumeResolvers.push(() => {
        ctrl.abortController.signal.removeEventListener('abort', onAbort);
        resolve();
      });
    });

    if (ctrl.isCancelled || ctrl.abortController.signal.aborted) {
      throw makeCancelError();
    }
    ctrl.snapshot.isPaused = false;
    if (ctrl.snapshot.phase === 'paused') {
      ctrl.snapshot.phase = prevPhase;
    }
    emitSnapshot(ctrl);
  };

  const requestHumanApproval = async (
    ctrl: AutonomousRunController,
    reqData: Omit<AutonomousApprovalRequest, 'id' | 'requestedAt'>
  ): Promise<boolean> => {
    await awaitIfPausedOrAborted(ctrl);
    const approvalId = `appr-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const approvalReq: AutonomousApprovalRequest = {
      ...reqData,
      id: approvalId,
      requestedAt: Date.now(),
    };
    const prevPhase = ctrl.snapshot.phase;
    ctrl.snapshot.phase = 'awaiting_approval';
    ctrl.snapshot.pendingApproval = approvalReq;
    setTaskState(ctrl, 'task-dev', { status: 'blocked' });
    appendTimeline(
      ctrl,
      'rio',
      'approval',
      `Approval required before modifying workspace files: ${approvalReq.reason}`
    );
    emitSnapshot(ctrl);

    const approved = await new Promise<boolean>((resolve, reject) => {
      const onAbort = () => {
        ctrl.pendingApprovalResolver = undefined;
        reject(makeCancelError());
      };
      ctrl.abortController.signal.addEventListener('abort', onAbort, { once: true });
      ctrl.pendingApprovalResolver = {
        approvalId,
        resolve: (decision: boolean) => {
          ctrl.abortController.signal.removeEventListener('abort', onAbort);
          ctrl.pendingApprovalResolver = undefined;
          resolve(decision);
        },
      };
    });

    ctrl.snapshot.pendingApproval = {
      ...approvalReq,
      resolved: true,
      approved,
    };

    if (!approved) {
      appendTimeline(ctrl, 'rio', 'approval', 'User rejected file modification request. Aborting run safely.');
      emitSnapshot(ctrl);
      return false;
    }

    ctrl.snapshot.phase = prevPhase;
    appendTimeline(ctrl, 'rio', 'approval', 'User approved workspace modification. Resuming Developer Agent.');
    emitSnapshot(ctrl);
    return true;
  };

  const runAgentWithRetry = async <T>(
    ctrl: AutonomousRunController,
    agentRole: AutonomousAgentRole,
    taskId: string,
    fn: (attempt: number) => Promise<T>
  ): Promise<T> => {
    const taskStart = Date.now();
    setTaskState(ctrl, taskId, { status: 'running', startedAt: taskStart });
    ctrl.snapshot.activeAgent = agentRole;
    emitSnapshot(ctrl);

    let lastErr: any;
    for (let attempt = 0; attempt < 2; attempt++) {
      await awaitIfPausedOrAborted(ctrl);
      try {
        const res = await fn(attempt);
        const now = Date.now();
        const dur = now - taskStart;
        setTaskState(ctrl, taskId, {
          status: 'completed',
          finishedAt: now,
          durationMs: dur,
          error: undefined,
        });
        setAgentState(ctrl, agentRole, {
          status: 'completed',
          durationMs: dur,
        });
        emitSnapshot(ctrl);
        return res;
      } catch (err: any) {
        if (err?.isCancelled || ctrl.isCancelled || ctrl.abortController.signal.aborted) {
          throw err;
        }
        lastErr = err;
        const classified = deps.classifyRouterError(err);
        if (attempt === 0 && classified.retryable !== false) {
          setTaskState(ctrl, taskId, {
            status: 'retrying',
            retries: 1,
            error: classified.userMessage,
          });
          setAgentState(ctrl, agentRole, {
            status: 'retrying',
            retries: 1,
            currentTask: `Retrying after error: ${classified.userMessage.slice(0, 80)}`,
          });
          appendTimeline(
            ctrl,
            agentRole,
            'retry',
            `${agentRole.toUpperCase()} encountered a recoverable error (${classified.userMessage}); automatically retrying.`
          );
          emitSnapshot(ctrl);
          continue;
        }
        const now = Date.now();
        setTaskState(ctrl, taskId, {
          status: 'failed',
          finishedAt: now,
          durationMs: now - taskStart,
          error: classified.userMessage,
        });
        setAgentState(ctrl, agentRole, {
          status: 'failed',
          durationMs: now - taskStart,
        });
        appendTimeline(ctrl, agentRole, 'error', `${agentRole.toUpperCase()} failed: ${classified.userMessage}`);
        emitSnapshot(ctrl);
        throw err;
      }
    }
    throw lastErr;
  };

  function parseReviewerPayload(rawText: string): AutonomousReviewReport {
    const cleaned = deps.stripThinkingTags(rawText);
    const tryParse = (s: string): any => {
      try {
        return JSON.parse(s);
      } catch {
        const fenced = s.match(/```(?:json)?\s*\r?\n([\s\S]*?)```/i);
        if (fenced?.[1]) {
          try {
            return JSON.parse(fenced[1].trim());
          } catch {
            return null;
          }
        }
        const fb = s.indexOf('{');
        const lb = s.lastIndexOf('}');
        if (fb >= 0 && lb > fb) {
          try {
            return JSON.parse(s.slice(fb, lb + 1));
          } catch {
            return null;
          }
        }
        return null;
      }
    };

    const obj = tryParse(cleaned);
    if (obj && typeof obj === 'object') {
      const issues: AutonomousReviewIssue[] = Array.isArray(obj.issues)
        ? obj.issues
            .filter((i: any) => i && typeof i.description === 'string' && i.description.trim())
            .slice(0, 12)
            .map((i: any) => ({
              targetAgent:
                i.targetAgent === 'designer' || i.targetAgent === 'architect'
                  ? i.targetAgent
                  : 'developer',
              severity: i.severity === 'critical' ? 'critical' : 'warning',
              file: typeof i.file === 'string' ? i.file : undefined,
              description: String(i.description).trim(),
            }))
        : [];
      const hasCritical = issues.some((i) => i.severity === 'critical');
      const approved = typeof obj.approved === 'boolean' ? obj.approved && !hasCritical : !hasCritical;
      return {
        approved,
        scoreLabel:
          typeof obj.scoreLabel === 'string' && obj.scoreLabel.trim()
            ? obj.scoreLabel.trim()
            : approved
            ? 'Ready for Live Preview'
            : 'Revisions Requested',
        issues,
        summary:
          typeof obj.summary === 'string' && obj.summary.trim()
            ? obj.summary.trim()
            : approved
            ? 'Code completeness and requirements audit passed.'
            : 'Critical issues detected during code review.',
      };
    }

    return {
      approved: true,
      scoreLabel: 'Static Review Complete',
      issues: [],
      summary: cleaned.slice(0, 320) || 'Reviewer completed structural audit.',
    };
  }

  // Launch Autonomous Multi-Agent Development Workflow (SSE + Control Handle)
  router.post('/api/rio/autonomous/run', async (req: Request, res: Response) => {
    const scope = await deps.resolveScope(req);
    const {
      prompt = '',
      targetStack = 'auto',
      projectId = '',
      projectName = '',
      languagePref = 'auto',
      knowledgeContext = '',
      extensionPermissions,
      enableWebSearch = true,
      preApprovedOverwrite = false,
    } = req.body || {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Project goal prompt is required for Autonomous Multi-Agent Engine.' });
      return;
    }

    const cleanPrompt = prompt.trim().slice(0, 8000);
    const normalizedStack: AutonomousTargetStack = VALID_STACKS.includes(targetStack)
      ? targetStack
      : 'auto';
    const stackMeta = classifyStackAndCapabilities(cleanPrompt, normalizedStack);
    const targetProjName =
      typeof projectName === 'string' && projectName.trim()
        ? projectName.trim().slice(0, 80)
        : cleanPrompt.split(/[\n.!?]/)[0].trim().slice(0, 48) || 'HUSKGENIX Autonomous App';

    const runId = `auto-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const now = Date.now();
    const snapshot: AutonomousRunSnapshot = {
      runId,
      prompt: cleanPrompt,
      projectName: targetProjName,
      targetStack: normalizedStack,
      resolvedStackLabel: stackMeta.resolvedStackLabel,
      phase: 'analyzing',
      activeAgent: 'rio',
      progressPct: 3,
      isPaused: false,
      isCancelled: false,
      capabilityNotice: stackMeta.capabilityNotice,
      plannedFiles: [],
      repairPasses: 0,
      agents: createInitialAgents(),
      tasks: createInitialTasks(),
      timeline: [
        {
          id: `evt-${now}-init`,
          timestamp: now,
          agentRole: 'rio',
          kind: 'stage',
          message: `RIO 9.0 ULTRA initialized autonomous session (${stackMeta.resolvedStackLabel}).`,
        },
      ],
      startedAt: now,
      updatedAt: now,
    };

    const ctrl: AutonomousRunController = {
      runId,
      scope,
      abortController: new AbortController(),
      isPaused: false,
      isCancelled: false,
      resumeResolvers: [],
      snapshot,
      listeners: new Set(),
    };
    activeRuns.set(runId, ctrl);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const listener = (snap: AutonomousRunSnapshot) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ snapshot: snap })}\n\n`);
      }
    };
    ctrl.listeners.add(listener);

    res.on('close', () => {
      ctrl.listeners.delete(listener);
      if (!res.writableEnded && !ctrl.snapshot.finishedAt) {
        ctrl.isCancelled = true;
        ctrl.abortController.abort();
      }
    });

    const startMs = Date.now();
    const langDir = deps.buildLanguageDirective(languagePref);
    const permList = Array.isArray(extensionPermissions)
      ? extensionPermissions.filter((p): p is string => typeof p === 'string')
      : undefined;

    let lastModel = 'rio-ultra';
    let lastProvider = 'RIO Cloud Engine';

    try {
      emitSnapshot(ctrl);

      // 1. RIO Analysis
      await runAgentWithRetry(ctrl, 'rio', 'task-analyze', async () => {
        ctrl.snapshot.phase = 'analyzing';
        setAgentState(ctrl, 'rio', {
          status: 'running',
          currentTask: `Classifying ${stackMeta.resolvedStackLabel} requirements`,
        });
        appendTimeline(
          ctrl,
          'rio',
          'delegation',
          `RIO classified target as "${stackMeta.resolvedStackLabel}" and mapped agent task dependencies.`
        );
        if (stackMeta.capabilityNotice) {
          appendTimeline(ctrl, 'rio', 'verification', stackMeta.capabilityNotice);
        }
        setAgentState(ctrl, 'rio', {
          outputPreview: `Target: ${stackMeta.resolvedStackLabel}. Pipeline: Planner -> Architect -> UI/UX Designer -> Developer -> Tester -> Reviewer -> RIO Delivery.`,
        });
      });

      // Check existing project upfront for approval metadata
      const workspaceState = await deps.readJsonFile<any>(`workspace_${scope}.json`, { projects: [] });
      const existingProj: WorkspaceProject | undefined =
        typeof projectId === 'string' && projectId.trim()
          ? (workspaceState.projects || []).find((p: any) => p.id === projectId.trim())
          : undefined;

      // 2. Planner Agent
      let planText = '';
      let plannedFiles: string[] = [];
      await runAgentWithRetry(ctrl, 'planner', 'task-plan', async () => {
        ctrl.snapshot.phase = 'planning';
        setAgentState(ctrl, 'planner', {
          status: 'running',
          currentTask: 'Creating dependency-ordered plan & file manifest',
        });
        appendTimeline(ctrl, 'planner', 'delegation', 'Planner Agent analyzing requirements and creating file plan.');

        let webAddon = '';
        if (enableWebSearch !== false && /\b(latest|2025|2026|current|modern|api|docs)\b/i.test(cleanPrompt)) {
          const webData = await deps.resolveUniversalSearchForPrompt({
            scope,
            query: cleanPrompt,
            mode: 'auto',
            agentRole: 'rio-planner',
            extensionPermissions: permList,
            signal: ctrl.abortController.signal,
          });
          webAddon = webData.contextAddon;
        }

        const planRes = await deps.generateTextViaRouter({
          scope,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Objective: "${cleanPrompt}"
Target Stack: ${stackMeta.resolvedStackLabel}
${existingProj ? `Existing Workspace Project: "${existingProj.name}" with files: ${existingProj.files.map((f) => f.name).join(', ')}` : 'New standalone workspace project.'}

Create a structured implementation plan:
1. Core user goals & functional modules (ordered by dependency).
2. Line starting strictly with "Planned Files:" listing exact workspace filenames to generate (always include index.html for web-runnable apps/games, plus clean modular files like styles.css, app.js).
3. Verification checks Tester Agent should evaluate.
Keep concise (under 200 words). Do not claim anything is already verified.`,
                },
              ],
            },
          ],
          systemInstruction: `You are Planner Agent inside HUSKGENIX Autonomous Multi-Agent Engine.${langDir}${webAddon}`,
          thinkingLevel: ThinkingLevel.LOW,
          signal: ctrl.abortController.signal,
        });

        planText = planRes.text;
        lastModel = planRes.modelUsed;
        lastProvider = planRes.routedProvider;
        plannedFiles = extractPlannedFilesFromPlan(planText);
        if (plannedFiles.length === 0) {
          plannedFiles = ['index.html', 'styles.css', 'app.js'];
        }
        ctrl.snapshot.planText = planText;
        ctrl.snapshot.plannedFiles = plannedFiles;
        setTaskState(ctrl, 'task-plan', {
          outputSummary: `Planned ${plannedFiles.length} file(s): ${plannedFiles.join(', ')}`,
        });
        setAgentState(ctrl, 'planner', {
          currentTask: `Planned ${plannedFiles.length} workspace file(s)`,
          outputPreview: planText,
        });
        appendTimeline(
          ctrl,
          'planner',
          'output',
          `Planner completed blueprint with ${plannedFiles.length} planned files (${plannedFiles.join(', ')}).`
        );
      });

      // 3. Architect Agent
      let architectureSpec = '';
      await runAgentWithRetry(ctrl, 'architect', 'task-arch', async () => {
        ctrl.snapshot.phase = 'architecting';
        setAgentState(ctrl, 'architect', {
          status: 'running',
          currentTask: 'Designing module architecture, APIs & persistence',
        });
        appendTimeline(ctrl, 'architect', 'delegation', 'Architect Agent designing system structure, data models, and API contracts.');

        const archRes = await deps.generateTextViaRouter({
          scope,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Objective: "${cleanPrompt}"
Target Stack: ${stackMeta.resolvedStackLabel}
Planner Blueprint:
${planText}
Planned Files: ${plannedFiles.join(', ')}

Produce a concise Technical Architecture Specification:
- Exact responsibilities of each file in Planned Files
- State management & persistence design (IndexedDB / localStorage / API schema if applicable)
- Core modules, event flows & error-handling boundaries
Keep concise and concrete (under 220 words).`,
                },
              ],
            },
          ],
          systemInstruction: `You are Architect Agent inside HUSKGENIX Autonomous Multi-Agent Engine.${langDir}${knowledgeContext ? `\n${knowledgeContext}` : ''}`,
          thinkingLevel: ThinkingLevel.LOW,
          signal: ctrl.abortController.signal,
        });

        architectureSpec = archRes.text;
        lastModel = archRes.modelUsed;
        ctrl.snapshot.architectureSpec = architectureSpec;
        setTaskState(ctrl, 'task-arch', {
          outputSummary: 'Defined file responsibilities, state persistence & module boundaries.',
        });
        setAgentState(ctrl, 'architect', {
          currentTask: 'Architecture specification ready',
          outputPreview: architectureSpec,
        });
        appendTimeline(ctrl, 'architect', 'output', 'Architect completed technical structure and storage contracts.');
      });

      // 4. UI/UX Designer Agent
      let designSpec = '';
      await runAgentWithRetry(ctrl, 'designer', 'task-ux', async () => {
        ctrl.snapshot.phase = 'designing';
        setAgentState(ctrl, 'designer', {
          status: 'running',
          currentTask: 'Crafting responsive layout & interaction UX',
        });
        appendTimeline(ctrl, 'designer', 'delegation', 'UI/UX Designer Agent defining visual hierarchy, responsive grid & interactive states.');

        const uxRes = await deps.generateTextViaRouter({
          scope,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Objective: "${cleanPrompt}"
Target Stack: ${stackMeta.resolvedStackLabel}
Architecture:
${architectureSpec}

Produce a concise UI/UX Design Spec:
- Visual direction (Obsidian Black #09090B surface, crisp borders #292930, high-contrast typography, #438BFF/#62D9FF accents, or immersive canvas HUD for games)
- Responsive desktop & mobile layout structure
- Empty, loading, error & accessible focus states
Keep under 180 words.`,
                },
              ],
            },
          ],
          systemInstruction: `You are UI/UX Designer Agent inside HUSKGENIX Autonomous Multi-Agent Engine.${langDir}`,
          thinkingLevel: ThinkingLevel.LOW,
          signal: ctrl.abortController.signal,
        });

        designSpec = uxRes.text;
        lastModel = uxRes.modelUsed;
        ctrl.snapshot.designSpec = designSpec;
        setTaskState(ctrl, 'task-ux', {
          outputSummary: 'Responsive layout, color hierarchy & interaction ergonomics specified.',
        });
        setAgentState(ctrl, 'designer', {
          currentTask: 'UI/UX design spec complete',
          outputPreview: designSpec,
        });
        appendTimeline(ctrl, 'designer', 'output', 'UI/UX Designer completed responsive visual and interaction blueprint.');
      });

      // 5. Security & Human Approval Gate before destructive workspace overwrites or restricted project_write
      const requiresOverwriteApproval =
        Boolean(existingProj && Array.isArray(existingProj.files) && existingProj.files.length > 0) &&
        !preApprovedOverwrite;
      const missingWritePerm = Array.isArray(permList) && !permList.includes('project_write');

      if (requiresOverwriteApproval || missingWritePerm) {
        const affected = existingProj?.files?.map((f) => f.name) || plannedFiles;
        const approved = await requestHumanApproval(ctrl, {
          title: requiresOverwriteApproval
            ? `Confirm overwrite of workspace project "${existingProj?.name}"`
            : 'Confirm Workspace Project Write Access',
          reason: requiresOverwriteApproval
            ? `Developer Agent will update ${affected.length} existing file(s) in "${existingProj?.name}". Confirm before modifying existing code.`
            : 'Extensions policy does not pre-grant automatic "Write Projects" permission. Approve to save generated files to Live Workspace.',
          actionType: requiresOverwriteApproval ? 'overwrite_project_files' : 'permission_project_write',
          affectedFiles: affected,
        });
        if (!approved) {
          ctrl.snapshot.phase = 'cancelled';
          ctrl.snapshot.isCancelled = true;
          ctrl.snapshot.finishedAt = Date.now();
          emitSnapshot(ctrl);
          await persistRunSnapshot(scope, ctrl.snapshot);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }
      }

      // 6. Developer Agent (Initial Implementation)
      let currentFiles: Array<{ name: string; language: string; content: string }> = [];
      let savedProject: WorkspaceProject | undefined;

      await runAgentWithRetry(ctrl, 'developer', 'task-dev', async () => {
        ctrl.snapshot.phase = 'developing';
        setAgentState(ctrl, 'developer', {
          status: 'running',
          currentTask: `Implementing ${plannedFiles.length} workspace files`,
        });
        appendTimeline(ctrl, 'developer', 'delegation', 'Developer Agent synthesizing full codebase from Architecture and UI/UX specs.');

        const genPrompt = `Build a complete, real, runnable project for:
"${cleanPrompt}"

Target Stack: ${stackMeta.resolvedStackLabel}
Mandatory Planned Files (do not rename): ${plannedFiles.join(', ')}

Planner Blueprint:
${planText}

Architect Specification:
${architectureSpec}

UI/UX Designer Specification:
${designSpec}

${existingProj ? `Existing Project Files (preserve or upgrade cleanly):\n${JSON.stringify(existingProj.files.map((f) => ({ name: f.name, language: f.language, content: f.content.slice(0, 3000) })))}` : ''}

STRICT OUTPUT CONTRACT:
Return ONLY valid JSON:
{
  "projectName": "${targetProjName.replace(/"/g, '\\"')}",
  "description": "Concise 1-sentence summary",
  "kind": "${stackMeta.projectKind}",
  "files": [
    { "name": "index.html", "language": "html", "content": "..." }
  ]
}

CRITICAL ENGINEERING RULES:
1. Create EVERY file in Planned Files (${plannedFiles.join(', ')}).
2. Always include a working "index.html" linked cleanly to local CSS/JS files with exact matching filenames.
3. Implement real functional interactivity, state persistence (localStorage/IndexedDB when database requested), game loops (Three.js/Canvas when 2D/3D game requested), and clean error handling.
4. Zero TODOs, zero placeholders, zero window.alert().`;

        const devRes = await deps.generateTextViaRouter({
          scope,
          contents: [{ role: 'user', parts: [{ text: genPrompt }] }],
          systemInstruction: `You are Developer Agent, a principal engineer inside HUSKGENIX.${knowledgeContext ? `\n${knowledgeContext}` : ''} Output strictly valid JSON with a complete "files" array.`,
          responseMimeType: 'application/json',
          thinkingLevel: ThinkingLevel.LOW,
          signal: ctrl.abortController.signal,
        });

        lastModel = devRes.modelUsed;
        const parsed = deps.parseGeneratedProjectPayload(devRes.text, targetProjName);
        currentFiles = parsed.files;
        savedProject = await deps.upsertProjectInWorkspaceStore(scope, {
          id: typeof projectId === 'string' && projectId.trim() ? projectId.trim() : undefined,
          name: parsed.projectName,
          description: parsed.description,
          kind: parsed.kind,
          files: parsed.files,
          buildStatus: 'Files Created',
          plannedFiles,
        });

        ctrl.snapshot.project = savedProject;
        setTaskState(ctrl, 'task-dev', {
          outputSummary: `Created ${savedProject.files.length} file(s): ${savedProject.files.map((f) => f.name).join(', ')}`,
        });
        setAgentState(ctrl, 'developer', {
          currentTask: `Wrote ${savedProject.files.length} file(s)`,
          outputPreview: savedProject.files.map((f) => `• ${f.name} (${f.content.length} chars)`).join('\n'),
        });
        appendTimeline(
          ctrl,
          'developer',
          'output',
          `Developer created ${savedProject.files.length} file(s) in workspace project "${savedProject.name}".`
        );
      });

      // 7. Tester + Reviewer Verification & Autonomous Repair Loop
      let staticResult = verifyProjectStaticIntegrity(
        currentFiles,
        plannedFiles,
        savedProject?.kind || stackMeta.projectKind
      );
      let sandboxResult = validateAndExecuteProjectFiles(currentFiles);
      let reviewReport: AutonomousReviewReport = {
        approved: true,
        scoreLabel: 'Pending',
        issues: [],
        summary: '',
      };

      const runTesterAndReviewer = async (passNumber: number) => {
        // Tester Agent
        await runAgentWithRetry(ctrl, 'tester', 'task-test', async () => {
          ctrl.snapshot.phase = 'testing';
          setAgentState(ctrl, 'tester', {
            status: 'running',
            currentTask: `Running static audit & Node VM sandbox checks (pass ${passNumber + 1})`,
          });
          appendTimeline(
            ctrl,
            'tester',
            'verification',
            `Tester Agent running static file consistency audit & isolated Node VM execution (pass ${passNumber + 1}).`
          );

          staticResult = verifyProjectStaticIntegrity(
            currentFiles,
            plannedFiles,
            savedProject?.kind || stackMeta.projectKind
          );
          sandboxResult = validateAndExecuteProjectFiles(currentFiles);

          const ok = staticResult.ok && sandboxResult.ok;
          const summaryMsg = ok
            ? `Static checks & Node VM sandbox passed (${sandboxResult.totalDurationMs}ms). Browser runtime test remains Runtime Pending.`
            : `Detected issues: ${[staticResult.summaryError, sandboxResult.summaryError].filter(Boolean).join(' | ')}`;

          setTaskState(ctrl, 'task-test', { outputSummary: summaryMsg });
          setAgentState(ctrl, 'tester', {
            currentTask: ok ? 'Static & Node VM checks passed' : 'Issues detected in static/VM checks',
            outputPreview: summaryMsg,
          });
          appendTimeline(
            ctrl,
            'tester',
            ok ? 'verification' : 'error',
            summaryMsg
          );
        });

        // Reviewer Agent
        await runAgentWithRetry(ctrl, 'reviewer', 'task-review', async () => {
          ctrl.snapshot.phase = 'reviewing';
          setAgentState(ctrl, 'reviewer', {
            status: 'running',
            currentTask: 'Auditing code quality, completeness & requirements coverage',
          });
          appendTimeline(
            ctrl,
            'reviewer',
            'delegation',
            'Reviewer Agent inspecting code against user requirements and QA output.'
          );

          const reviewPrompt = `Audit these generated files against the original user goal and QA results.

Original Objective: "${cleanPrompt}"
Planned Files: ${plannedFiles.join(', ')}
Static Integrity Ok: ${staticResult.ok} (${staticResult.summaryError || 'none'})
Node VM Sandbox Ok: ${sandboxResult.ok} (${sandboxResult.summaryError || 'none'})

Files:
${JSON.stringify(currentFiles.map((f) => ({ name: f.name, content: f.content.slice(0, 6000) })))}

Return strictly valid JSON:
{
  "approved": boolean,
  "scoreLabel": "short verdict string",
  "summary": "2-sentence engineering review",
  "issues": [
    { "targetAgent": "developer" | "designer" | "architect", "severity": "critical" | "warning", "file": "optional", "description": "specific concrete bug or missing requirement" }
  ]
}
Rule: If static or sandbox checks failed, set "approved": false and list concrete critical issues.`;

          const revRes = await deps.generateTextViaRouter({
            scope,
            contents: [{ role: 'user', parts: [{ text: reviewPrompt }] }],
            systemInstruction:
              'You are Reviewer Agent inside HUSKGENIX. Audit strictly for missing requirements, broken links, placeholders, or bugs. Output JSON only.',
            responseMimeType: 'application/json',
            thinkingLevel: ThinkingLevel.LOW,
            signal: ctrl.abortController.signal,
          });

          lastModel = revRes.modelUsed;
          reviewReport = parseReviewerPayload(revRes.text);
          if (!staticResult.ok || !sandboxResult.ok) {
            reviewReport.approved = false;
          }
          ctrl.snapshot.reviewReport = reviewReport;
          setTaskState(ctrl, 'task-review', {
            outputSummary: `${reviewReport.scoreLabel}: ${reviewReport.summary}`,
          });
          setAgentState(ctrl, 'reviewer', {
            currentTask: reviewReport.approved ? 'Review approved' : 'Revisions requested',
            outputPreview: `${reviewReport.scoreLabel}\n${reviewReport.summary}`,
          });
          appendTimeline(
            ctrl,
            'reviewer',
            reviewReport.approved ? 'output' : 'error',
            `Reviewer (${reviewReport.scoreLabel}): ${reviewReport.summary}`
          );
        });
      };

      await runTesterAndReviewer(0);

      let repairPasses = 0;
      while (
        (!staticResult.ok || !sandboxResult.ok || !reviewReport.approved) &&
        repairPasses < 2 &&
        !ctrl.isCancelled &&
        !ctrl.abortController.signal.aborted
      ) {
        repairPasses += 1;
        ctrl.snapshot.repairPasses = repairPasses;
        const repairTaskId = `task-repair-${repairPasses}`;
        const issuesDigest = [
          staticResult.summaryError,
          sandboxResult.summaryError,
          ...reviewReport.issues.map(
            (iss) => `[${iss.severity.toUpperCase()} -> ${iss.targetAgent}] ${iss.file ? `${iss.file}: ` : ''}${iss.description}`
          ),
        ]
          .filter((s) => typeof s === 'string' && s.trim())
          .join('\n');

        ctrl.snapshot.tasks.splice(
          ctrl.snapshot.tasks.length - 1,
          0,
          {
            id: repairTaskId,
            title: `Autonomous Repair Pass ${repairPasses}/2`,
            description: `Resolve Tester/Reviewer findings and synchronize workspace files.`,
            assignedAgent: 'developer',
            dependsOn: ['task-review'],
            status: 'retrying',
            retries: repairPasses,
          }
        );

        appendTimeline(
          ctrl,
          'rio',
          'retry',
          `RIO routed issues back to Developer Agent for autonomous repair pass ${repairPasses}/2.`
        );
        setAgentState(ctrl, 'developer', {
          status: 'retrying',
          retries: repairPasses,
          currentTask: `Fixing QA & Review defects (pass ${repairPasses}/2)`,
        });
        emitSnapshot(ctrl);

        await runAgentWithRetry(ctrl, 'developer', repairTaskId, async () => {
          ctrl.snapshot.phase = 'developing';
          const fixPrompt = `Fix ALL reported errors and code review issues below.

Planned Files (must all exist cleanly): ${plannedFiles.join(', ')}

Issues to Fix:
${issuesDigest}

Current Files:
${JSON.stringify(currentFiles)}

Return ONLY valid JSON:
{
  "files": [
    { "name": "...", "language": "...", "content": "...complete fixed file..." }
  ]
}`;

          const fixRes = await deps.generateTextViaRouter({
            scope,
            contents: [{ role: 'user', parts: [{ text: fixPrompt }] }],
            systemInstruction:
              'You are Developer Agent performing targeted automated repair in HUSKGENIX. Output strictly valid JSON with complete fixed files.',
            responseMimeType: 'application/json',
            thinkingLevel: ThinkingLevel.LOW,
            signal: ctrl.abortController.signal,
          });
          lastModel = fixRes.modelUsed;
          const repaired = deps.parseGeneratedProjectPayload(fixRes.text, targetProjName);
          const merged = currentFiles.map((orig) => {
            const match = repaired.files.find((rf) => rf.name === orig.name);
            return match || orig;
          });
          for (const extra of repaired.files) {
            if (!merged.some((mf) => mf.name === extra.name)) {
              merged.push(extra);
            }
          }
          currentFiles = merged;

          savedProject = await deps.upsertProjectInWorkspaceStore(scope, {
            id: savedProject?.id,
            name: savedProject?.name || targetProjName,
            description: savedProject?.description || 'Autonomous Multi-Agent Project',
            kind: savedProject?.kind || stackMeta.projectKind,
            files: currentFiles,
            buildStatus: 'Files Created',
            plannedFiles,
          });
          ctrl.snapshot.project = savedProject;
          setTaskState(ctrl, repairTaskId, {
            outputSummary: `Applied fixes across ${repaired.files.length} file(s). Re-running QA...`,
          });
        });

        await runTesterAndReviewer(repairPasses);
      }

      // 8. Final Delivery (RIO)
      await runAgentWithRetry(ctrl, 'rio', 'task-deliver', async () => {
        const verificationReport = buildServerVerificationReport({
          files: currentFiles,
          plannedFiles,
          projectKind: savedProject?.kind || stackMeta.projectKind,
          staticResult,
          sandboxResult,
          repairPasses,
        });

        savedProject = await deps.upsertProjectInWorkspaceStore(scope, {
          id: savedProject?.id,
          name: savedProject?.name || targetProjName,
          description: savedProject?.description || 'Autonomous Multi-Agent Project',
          kind: savedProject?.kind || stackMeta.projectKind,
          files: currentFiles,
          buildStatus: verificationReport.status,
          plannedFiles,
          verificationReport,
        });

        const finalMarkdown = formatHonestBuildReportMarkdown({
          projectName: savedProject.name,
          projectId: savedProject.id,
          planText,
          files: savedProject.files,
          report: verificationReport,
          sandboxDurationMs: sandboxResult.totalDurationMs,
        });

        ctrl.snapshot.project = savedProject;
        ctrl.snapshot.verificationReport = verificationReport;
        ctrl.snapshot.finalSummary = finalMarkdown;
        ctrl.snapshot.modelUsed = lastModel;
        ctrl.snapshot.routedProvider = lastProvider;
        ctrl.snapshot.phase = verificationReport.status === 'Failed' ? 'failed' : 'completed';
        ctrl.snapshot.finishedAt = Date.now();
        setTaskState(ctrl, 'task-deliver', {
          outputSummary: `Status: ${verificationReport.status}. ${savedProject.files.length} file(s) ready.`,
        });
        setAgentState(ctrl, 'rio', {
          status: verificationReport.status === 'Failed' ? 'failed' : 'completed',
          currentTask:
            verificationReport.status === 'Failed'
              ? 'Delivered with unresolved static/sandbox failures'
              : 'Ready for Live Preview runtime verification',
        });
        appendTimeline(
          ctrl,
          'rio',
          'verification',
          `Final status: ${verificationReport.status}. Static & Node VM checks complete; browser runtime test awaits Live Preview.`
        );
      });

      emitSnapshot(ctrl);
      await persistRunSnapshot(scope, ctrl.snapshot);
      await deps.recordTelemetry(scope, {
        modelUsed: lastModel,
        latencyMs: Date.now() - startMs,
        estimatedChars: cleanPrompt.length + (ctrl.snapshot.finalSummary?.length || 0),
        kind: 'multi-agent',
      });

      if (!res.writableEnded) {
        res.write('data: [DONE]\n\n');
        res.end();
      }
    } catch (err: any) {
      const isCancelled = Boolean(err?.isCancelled || ctrl.isCancelled);
      if (isCancelled) {
        ctrl.snapshot.phase = 'cancelled';
        ctrl.snapshot.isCancelled = true;
        ctrl.snapshot.finishedAt = Date.now();
        appendTimeline(ctrl, 'rio', 'control', 'Autonomous workflow cancelled cleanly.');
      } else {
        const classified = deps.classifyRouterError(err);
        ctrl.snapshot.phase = 'failed';
        ctrl.snapshot.error = classified.userMessage;
        ctrl.snapshot.finishedAt = Date.now();
        appendTimeline(ctrl, 'rio', 'error', `Orchestration halted: ${classified.userMessage}`);
        await deps.recordTelemetry(scope, {
          errorMessage: classified.rawDetail,
          latencyMs: Date.now() - startMs,
          kind: 'multi-agent',
        });
      }

      emitSnapshot(ctrl);
      await persistRunSnapshot(scope, ctrl.snapshot);
      if (!res.writableEnded) {
        res.write('data: [DONE]\n\n');
        res.end();
      }
    } finally {
      activeRuns.delete(runId);
    }
  });

  // Pause / Resume / Cancel running workflow (scope-verified)
  router.post('/api/rio/autonomous/:runId/control', async (req: Request, res: Response) => {
    try {
      const scope = await deps.resolveScope(req);
      const runId = String(req.params.runId || '');
      const { action } = req.body || {};

      if (!['pause', 'resume', 'cancel'].includes(action)) {
        res.status(400).json({ error: 'Invalid control action. Expected pause, resume, or cancel.' });
        return;
      }

      const ctrl = activeRuns.get(runId);
      if (!ctrl) {
        res.status(404).json({ error: 'Active autonomous run not found or already finished.' });
        return;
      }
      if (ctrl.scope !== scope) {
        res.status(403).json({ error: 'Forbidden: you do not own this autonomous run.' });
        return;
      }

      if (action === 'pause') {
        if (!ctrl.isPaused && !ctrl.isCancelled) {
          ctrl.isPaused = true;
          ctrl.snapshot.isPaused = true;
          ctrl.snapshot.phase = 'paused';
          appendTimeline(ctrl, 'rio', 'control', 'Workflow paused by user. Active agent will hold before next step.');
          emitSnapshot(ctrl);
        }
        res.json({ ok: true, isPaused: ctrl.isPaused, snapshot: ctrl.snapshot });
        return;
      }

      if (action === 'resume') {
        ctrl.isPaused = false;
        ctrl.snapshot.isPaused = false;
        appendTimeline(ctrl, 'rio', 'control', 'Workflow resumed by user.');
        while (ctrl.resumeResolvers.length > 0) {
          const resolve = ctrl.resumeResolvers.shift();
          resolve?.();
        }
        emitSnapshot(ctrl);
        res.json({ ok: true, isPaused: false, snapshot: ctrl.snapshot });
        return;
      }

      // Cancel
      ctrl.isCancelled = true;
      ctrl.isPaused = false;
      ctrl.snapshot.isCancelled = true;
      ctrl.snapshot.isPaused = false;
      if (ctrl.pendingApprovalResolver) {
        ctrl.pendingApprovalResolver.resolve(false);
      }
      while (ctrl.resumeResolvers.length > 0) {
        const resolve = ctrl.resumeResolvers.shift();
        resolve?.();
      }
      ctrl.abortController.abort();
      emitSnapshot(ctrl);
      res.json({ ok: true, cancelled: true, snapshot: ctrl.snapshot });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Control request failed' });
    }
  });

  // Human Approval Gate response (scope-verified)
  router.post('/api/rio/autonomous/:runId/approve', async (req: Request, res: Response) => {
    try {
      const scope = await deps.resolveScope(req);
      const runId = String(req.params.runId || '');
      const { approvalId, approved } = req.body || {};

      const ctrl = activeRuns.get(runId);
      if (!ctrl) {
        res.status(404).json({ error: 'Active autonomous run not found.' });
        return;
      }
      if (ctrl.scope !== scope) {
        res.status(403).json({ error: 'Forbidden: you do not own this autonomous run.' });
        return;
      }
      if (!ctrl.pendingApprovalResolver) {
        res.status(409).json({ error: 'This run is not waiting for approval.' });
        return;
      }
      if (typeof approvalId === 'string' && approvalId !== ctrl.pendingApprovalResolver.approvalId) {
        res.status(400).json({ error: 'Approval ID mismatch.' });
        return;
      }

      ctrl.pendingApprovalResolver.resolve(Boolean(approved));
      res.json({ ok: true, approved: Boolean(approved) });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Approval request failed' });
    }
  });

  // Fetch recent autonomous runs for workspace scope
  router.get('/api/rio/autonomous/runs', async (req: Request, res: Response) => {
    try {
      const scope = await deps.resolveScope(req);
      const persisted = await deps.readJsonFile<AutonomousRunSnapshot[]>(`autonomous_runs_${scope}.json`, []);
      const live: AutonomousRunSnapshot[] = [];
      for (const ctrl of activeRuns.values()) {
        if (ctrl.scope === scope) live.push(ctrl.snapshot);
      }
      const merged = [
        ...live,
        ...persisted.filter((p) => !live.some((l) => l.runId === p.runId)),
      ].slice(0, 25);
      res.json({ runs: merged });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load autonomous run history' });
    }
  });

  router.get('/api/rio/autonomous/:runId', async (req: Request, res: Response) => {
    try {
      const scope = await deps.resolveScope(req);
      const runId = String(req.params.runId || '');
      const ctrl = activeRuns.get(runId);
      if (ctrl) {
        if (ctrl.scope !== scope) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
        res.json({ snapshot: ctrl.snapshot });
        return;
      }
      const persisted = await deps.readJsonFile<AutonomousRunSnapshot[]>(`autonomous_runs_${scope}.json`, []);
      const found = persisted.find((r) => r.runId === runId);
      if (!found) {
        res.status(404).json({ error: 'Run not found' });
        return;
      }
      res.json({ snapshot: found });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to read run status' });
    }
  });

  return { router, activeRuns };
}
