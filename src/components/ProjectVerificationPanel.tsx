import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Play,
  FlaskConical,
  ChevronDown,
  ChevronRight,
  FileWarning,
  Wrench,
  Activity,
  MinusCircle,
} from 'lucide-react';
import type {
  ProjectBuildStatus,
  ProjectVerificationCheck,
  ProjectVerificationReport,
} from '../types';

interface ProjectVerificationPanelProps {
  projectName?: string;
  status: ProjectBuildStatus;
  report?: ProjectVerificationReport;
  compact?: boolean;
  onRunInLivePreview?: () => void;
  onRunRuntimeTests?: () => void;
  onFixErrors?: () => void;
  isRunningTests?: boolean;
  isFixing?: boolean;
}

export function getBuildStatusStyle(status: ProjectBuildStatus): {
  colorClass: string;
  dotClass: string;
  borderClass: string;
  summaryHint: string;
} {
  switch (status) {
    case 'Verified':
      return {
        colorClass: 'text-emerald-400',
        dotClass: 'bg-emerald-400',
        borderClass: 'border-emerald-500/35 bg-emerald-500/10',
        summaryHint: 'Static, sandbox, and browser runtime checks passed.',
      };
    case 'Failed':
      return {
        colorClass: 'text-rose-400',
        dotClass: 'bg-rose-400',
        borderClass: 'border-rose-500/35 bg-rose-500/10',
        summaryHint: 'One or more verification checks failed.',
      };
    case 'Running':
    case 'Testing':
      return {
        colorClass: 'text-[#62D9FF]',
        dotClass: 'bg-[#62D9FF] animate-pulse',
        borderClass: 'border-[#438BFF]/40 bg-[#438BFF]/12',
        summaryHint:
          status === 'Running'
            ? 'Executing project inside Live Preview...'
            : 'Running DOM, error, and control checks...',
      };
    case 'Runtime Pending':
      return {
        colorClass: 'text-amber-300',
        dotClass: 'bg-amber-400',
        borderClass: 'border-amber-500/35 bg-amber-500/10',
        summaryHint: 'Files created & pre-runtime checks passed. Browser runtime test not yet performed.',
      };
    case 'Files Created':
      return {
        colorClass: 'text-[#62D9FF]',
        dotClass: 'bg-[#438BFF]',
        borderClass: 'border-[#438BFF]/35 bg-[#438BFF]/10',
        summaryHint: 'Files written to workspace; verification pending.',
      };
    case 'Planning':
    case 'Building':
    default:
      return {
        colorClass: 'text-[#62D9FF]',
        dotClass: 'bg-[#438BFF] animate-pulse',
        borderClass: 'border-[#292930] bg-[var(--husk-surface-2)]',
        summaryHint:
          status === 'Planning'
            ? 'Defining planned file manifest & architecture...'
            : 'Synthesizing project source files...',
      };
  }
}

const CheckRow: React.FC<{ check: ProjectVerificationCheck }> = ({ check }) => {
  return (
    <div className="flex items-start justify-between gap-2.5 py-1.5 border-b border-[var(--husk-border)]/60 last:border-b-0 text-[11px]">
      <div className="flex items-start gap-2 min-w-0">
        {check.status === 'passed' ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
        ) : check.status === 'failed' ? (
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
        ) : (
          <MinusCircle className="w-3.5 h-3.5 text-[var(--husk-text-muted)] shrink-0 mt-0.5" />
        )}
        <div className="min-w-0">
          <div className="font-medium text-[var(--husk-text)] leading-snug">
            {check.label}
          </div>
          <div className="text-[11px] text-[var(--husk-text-secondary)] break-words leading-snug mt-0.5">
            {check.detail}
          </div>
        </div>
      </div>
      <span
        className={`font-mono text-[10px] uppercase tracking-wider shrink-0 mt-0.5 tabular-nums ${
          check.status === 'passed'
            ? 'text-emerald-400'
            : check.status === 'failed'
            ? 'text-rose-400'
            : 'text-[var(--husk-text-muted)]'
        }`}
      >
        {check.status === 'not_performed' ? 'Not Run' : check.status}
      </span>
    </div>
  );
};

export const ProjectVerificationPanel: React.FC<ProjectVerificationPanelProps> = ({
  projectName,
  status,
  report,
  compact = false,
  onRunInLivePreview,
  onRunRuntimeTests,
  onFixErrors,
  isRunningTests = false,
  isFixing = false,
}) => {
  const [expanded, setExpanded] = useState(!compact || status === 'Failed');
  const style = getBuildStatusStyle(status);

  const staticPassed = report?.staticChecks.filter((c) => c.status === 'passed').length ?? 0;
  const staticFailed = report?.staticChecks.filter((c) => c.status === 'failed').length ?? 0;
  const sandboxPassed = report?.sandboxChecks.filter((c) => c.status === 'passed').length ?? 0;
  const sandboxFailed = report?.sandboxChecks.filter((c) => c.status === 'failed').length ?? 0;
  const runtimePassed = report?.runtimeChecks.filter((c) => c.status === 'passed').length ?? 0;
  const runtimeFailed = report?.runtimeChecks.filter((c) => c.status === 'failed').length ?? 0;
  const runtimeNotRun = report?.runtimeChecks.filter((c) => c.status === 'not_performed').length ?? 0;

  const hasPlanIssues =
    Boolean(report?.planAudit) &&
    (report!.planAudit.missingFiles.length > 0 || report!.planAudit.mismatchedNames.length > 0);

  return (
    <div className="mt-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] overflow-hidden text-xs">
      {/* Top Status & Action Header */}
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--husk-border)] bg-[var(--husk-surface)]/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 text-left min-w-0 hover:opacity-90"
            aria-expanded={expanded}
          >
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--husk-text-muted)] shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[var(--husk-text-muted)] shrink-0" />
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 ${style.borderClass} ${style.colorClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${style.dotClass}`} />
              <span>{status}</span>
            </span>
            {projectName && (
              <span className="font-semibold text-[var(--husk-text)] truncate">
                {projectName}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {onRunInLivePreview && (
            <button
              type="button"
              onClick={onRunInLivePreview}
              className="husk-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Run in Live Preview</span>
            </button>
          )}
          {onRunRuntimeTests && (
            <button
              type="button"
              disabled={isRunningTests}
              onClick={onRunRuntimeTests}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--husk-surface)] hover:border-[#438BFF]/50 border border-[var(--husk-border)] text-[11px] font-semibold text-[#2563EB] dark:text-[#62D9FF] whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <FlaskConical className="w-3 h-3" />
              <span>{isRunningTests ? 'Testing...' : 'Run Runtime Tests'}</span>
            </button>
          )}
          {onFixErrors && status === 'Failed' && (
            <button
              type="button"
              disabled={isFixing}
              onClick={onFixErrors}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-[11px] font-semibold text-rose-300 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Wrench className="w-3 h-3" />
              <span>{isFixing ? 'Repairing...' : 'Fix Errors'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Concise 3-layer summary line */}
      <div className="px-3.5 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--husk-text-secondary)] border-b border-[var(--husk-border)]/70 tabular-nums">
        <span>
          Static Checks:{' '}
          <strong className={staticFailed > 0 ? 'text-rose-400' : 'text-emerald-400'}>
            {staticPassed} passed{staticFailed > 0 ? `, ${staticFailed} failed` : ''}
          </strong>
        </span>
        <span>
          Node VM Sandbox:{' '}
          <strong className={sandboxFailed > 0 ? 'text-rose-400' : 'text-[var(--husk-text)]'}>
            {sandboxPassed} passed{sandboxFailed > 0 ? `, ${sandboxFailed} failed` : ''}
          </strong>
        </span>
        <span>
          Runtime Tests:{' '}
          <strong
            className={
              runtimeFailed > 0
                ? 'text-rose-400'
                : runtimePassed > 0 && runtimeNotRun === 0
                ? 'text-emerald-400'
                : 'text-amber-300'
            }
          >
            {runtimePassed > 0
              ? `${runtimePassed} passed${runtimeFailed > 0 ? `, ${runtimeFailed} failed` : ''}`
              : 'Not Performed'}
          </strong>
        </span>
        {report?.measurements && (
          <span className="inline-flex items-center gap-1 text-[#62D9FF]">
            <Activity className="w-3 h-3" />
            <span>
              DOM {report.measurements.domChildCount ?? 0} nodes
              {typeof report.measurements.bootDurationMs === 'number'
                ? ` · ${report.measurements.bootDurationMs}ms boot`
                : ''}
              {typeof report.measurements.measuredFps === 'number'
                ? ` · ${report.measurements.measuredFps} FPS measured`
                : ''}
            </span>
          </span>
        )}
      </div>

      {expanded && report && (
        <div className="p-3.5 space-y-3">
          {/* Plan vs Workspace File Audit */}
          <div className="rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[11px] text-[var(--husk-text)] flex items-center gap-1.5">
                {hasPlanIssues ? (
                  <FileWarning className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span>Plan vs Workspace File Audit</span>
              </span>
              <span className="font-mono text-[10px] text-[var(--husk-text-muted)] tabular-nums">
                {report.planAudit.plannedFiles.length} planned · {report.planAudit.createdFiles.length} created
              </span>
            </div>
            {report.planAudit.missingFiles.length > 0 && (
              <div className="text-[11px] text-rose-300 font-mono">
                Missing planned files: {report.planAudit.missingFiles.join(', ')}
              </div>
            )}
            {report.planAudit.mismatchedNames.length > 0 && (
              <div className="text-[11px] text-amber-300">
                {report.planAudit.mismatchedNames.map((m, idx) => (
                  <div key={idx}>{m.reason}</div>
                ))}
              </div>
            )}
            {report.planAudit.createdFiles.length > 0 && (
              <div className="text-[11px] font-mono text-[var(--husk-text-secondary)] break-all">
                Workspace files: {report.planAudit.createdFiles.join(' · ')}
              </div>
            )}
          </div>

          {/* Static Checks */}
          <div className="rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] p-3">
            <div className="text-[11px] font-semibold text-[#62D9FF] mb-1">
              Static Code Checks (Imports, Dependencies, Entry Points)
            </div>
            {report.staticChecks.map((c) => (
              <CheckRow key={c.id} check={c} />
            ))}
          </div>

          {/* Sandbox Checks */}
          <div className="rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] p-3">
            <div className="text-[11px] font-semibold text-[var(--husk-text)] mb-1">
              Isolated Node VM Sandbox Checks (Mocked DOM)
            </div>
            {report.sandboxChecks.length > 0 ? (
              report.sandboxChecks.map((c) => <CheckRow key={c.id} check={c} />)
            ) : (
              <div className="text-[11px] text-[var(--husk-text-muted)]">
                No Node VM checks recorded.
              </div>
            )}
          </div>

          {/* Actual Runtime Checks */}
          <div className="rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] p-3">
            <div className="text-[11px] font-semibold text-[var(--husk-text)] mb-1">
              Actual Browser Runtime Testing (Live Preview)
            </div>
            {report.runtimeChecks.map((c) => (
              <CheckRow key={c.id} check={c} />
            ))}
          </div>

          {/* Not Performed Checks */}
          {report.notPerformedChecks.length > 0 && (
            <div className="rounded-xl bg-amber-500/8 border border-amber-500/25 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                <Clock className="w-3.5 h-3.5" />
                <span>Not Yet Performed</span>
              </div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[var(--husk-text-secondary)]">
                {report.notPerformedChecks.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
