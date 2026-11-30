import React, { useState } from 'react';
import {
  Sliders,
  X,
  Code2,
  Sparkles,
  Terminal,
  RotateCcw,
  Shield,
  FileJson,
  Brain,
  Globe,
  Plus,
  Trash2,
  Tag,
  ChevronDown,
  ChevronRight,
  Bot,
  Play,
  Layers,
  Wrench,
} from 'lucide-react';
import { AIStudioConfig, ModelType, FewShotExample, WebSearchMode } from '../types';

interface AIStudioDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  config: AIStudioConfig;
  onUpdateConfig: (newConfig: Partial<AIStudioConfig>) => void;
  onResetDefaults: () => void;
  modelType: ModelType;
  onSelectModel: (model: ModelType) => void;
  webSearchMode?: WebSearchMode;
  onChangeWebSearchMode?: (mode: WebSearchMode) => void;
  tokenCount: { inputTokens: number; outputTokens: number; totalTokens: number };
  onOpenGetCode: () => void;
}

export const AIStudioDrawer: React.FC<AIStudioDrawerProps> = ({
  isOpen,
  onClose,
  config,
  onUpdateConfig,
  onResetDefaults,
  modelType,
  onSelectModel,
  webSearchMode = 'auto',
  onChangeWebSearchMode,
  tokenCount,
  onOpenGetCode,
}) => {
  const [newStopSeq, setNewStopSeq] = useState('');
  const [showFewShots, setShowFewShots] = useState(false);
  const [newExampleInput, setNewExampleInput] = useState('');
  const [newExampleOutput, setNewExampleOutput] = useState('');
  const [activeSection, setActiveSection] = useState<'all' | 'tools' | 'parameters' | 'structured'>('all');

  if (!isOpen) return null;

  const SYSTEM_INSTRUCTION_PRESETS = [
    {
      label: 'Default HUSKGENIX',
      value:
        'You are HUSKGENIX powered by RIO 9.0. Provide intelligent, articulate, complete, and production-grade solutions.',
    },
    {
      label: 'Software Engineer',
      value:
        'You are an elite principal software engineer. Provide robust, bug-free, production-ready code with complete implementations, zero placeholders, and TypeScript/Python best practices.',
    },
    {
      label: '3D Game Engine',
      value:
        'You are an elite 3D WebGL game engine architect specializing in high-graphics Three.js games. Build complete, self-contained single-file HTML5 games with PBR materials, composite 3D models, realistic physics, camera damping, atmospheric lighting with shadows, Web Audio API sound synthesis, and polished mobile+desktop HUDs.',
    },
    {
      label: 'Strict JSON API',
      value:
        'You are a backend JSON API microservice. Only return valid, raw JSON without markdown code fences or conversational text.',
    },
    {
      label: 'Deep Academic',
      value:
        'You are a world-class scientist and mathematician. Provide exhaustive proofs, conceptual intuitions, step-by-step logic, and formal citations.',
    },
  ];

  const handleAddStopSequence = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newStopSeq.trim();
    if (!trimmed) return;
    const current = config.stopSequences || [];
    if (!current.includes(trimmed)) {
      onUpdateConfig({ stopSequences: [...current, trimmed] });
    }
    setNewStopSeq('');
  };

  const handleRemoveStopSequence = (seq: string) => {
    const current = config.stopSequences || [];
    onUpdateConfig({ stopSequences: current.filter((s) => s !== seq) });
  };

  const handleAddExample = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExampleInput.trim() || !newExampleOutput.trim()) return;
    const newEx: FewShotExample = {
      id: 'ex-' + Date.now(),
      input: newExampleInput.trim(),
      output: newExampleOutput.trim(),
    };
    const current = config.fewShotExamples || [];
    onUpdateConfig({ fewShotExamples: [...current, newEx] });
    setNewExampleInput('');
    setNewExampleOutput('');
  };

  const handleRemoveExample = (id: string) => {
    const current = config.fewShotExamples || [];
    onUpdateConfig({ fewShotExamples: current.filter((ex) => ex.id !== id) });
  };

  // Context window capacity calculations (1,048,576 tokens)
  const maxTokens = 1048576;
  const tokenPercent = Math.min(100, Math.max(0.1, (tokenCount.totalTokens / maxTokens) * 100));

  return (
    <>
      {/* Backdrop for mobile and tablet screens */}
      <div
        className="fixed inset-0 bg-black/65 z-30 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="fixed inset-y-0 right-0 z-40 h-[100dvh] w-[min(24rem,92vw)] lg:static lg:h-full lg:w-96 lg:z-30 bg-[var(--husk-surface)] border-l border-[var(--husk-border)] flex flex-col shrink-0 transition-transform duration-200 text-[var(--husk-text)] select-none shadow-2xl">
      {/* Top Header */}
      <div className="h-14 px-4 border-b border-[var(--husk-border)] flex items-center justify-between shrink-0 bg-[var(--husk-surface)]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#438BFF] dark:text-[#62D9FF] shrink-0">
            <Sliders className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-[var(--husk-text)] tracking-tight truncate">
              Creative Studio
            </h3>
            <p className="text-[10px] text-[var(--husk-text-muted)] truncate">Parameters &amp; Developer Tools</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="husk-modal-close"
          aria-label="Close Creative Studio parameters"
          title="Close Creative Studio parameters"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Model Selection Dropdown */}
      <div className="px-4 py-3 border-b border-[var(--husk-border)] bg-[var(--husk-surface)]">
        <label className="text-[11px] font-semibold text-[var(--husk-text-muted)] block mb-1.5">
          Model
        </label>
        <div className="relative">
          <select
            value={modelType}
            onChange={(e) => onSelectModel(e.target.value as ModelType)}
            className="w-full bg-[var(--husk-surface-2)] text-xs font-semibold text-[var(--husk-text)] px-3 py-2 rounded-xl border border-[var(--husk-border)] outline-none focus:border-[#438BFF] transition-colors cursor-pointer appearance-none pr-8"
          >
            <option value="rio-ultra">RIO 9.0 ULTRA (Flagship Multimodal)</option>
            <option value="husk9-studio">Creative Studio (Developer Core)</option>
            <option value="rio-thinking">RIO 9.0 Thinking (Chain-of-Thought)</option>
            <option value="rio-flash">RIO 9.0 Flash (Fast &amp; Responsive)</option>
            <option value="rio-1.0">RIO 1.0 (Classic Chat)</option>
          </select>
          <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--husk-text-muted)]">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>

      {/* Section Filter Tabs */}
      <div className="flex border-b border-[var(--husk-border)] px-2 bg-[var(--husk-surface-2)] text-[11px]">
        <button
          onClick={() => setActiveSection('all')}
          className={`flex-1 py-2 font-medium border-b-2 text-center transition-colors ${
            activeSection === 'all'
              ? 'border-[#438BFF] text-[#2563EB] dark:text-[#62D9FF] font-semibold'
              : 'border-transparent text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
          }`}
        >
          All
        </button>
        <button
          onClick={() => setActiveSection('tools')}
          className={`flex-1 py-2 font-medium border-b-2 text-center transition-colors ${
            activeSection === 'tools'
              ? 'border-[#438BFF] text-[#2563EB] dark:text-[#62D9FF] font-semibold'
              : 'border-transparent text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
          }`}
        >
          Tools
        </button>
        <button
          onClick={() => setActiveSection('parameters')}
          className={`flex-1 py-2 font-medium border-b-2 text-center transition-colors ${
            activeSection === 'parameters'
              ? 'border-[#438BFF] text-[#2563EB] dark:text-[#62D9FF] font-semibold'
              : 'border-transparent text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
          }`}
        >
          Tuning
        </button>
        <button
          onClick={() => setActiveSection('structured')}
          className={`flex-1 py-2 font-medium border-b-2 text-center transition-colors ${
            activeSection === 'structured'
              ? 'border-[#438BFF] text-[#2563EB] dark:text-[#62D9FF] font-semibold'
              : 'border-transparent text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
          }`}
        >
          Few-Shot
        </button>
      </div>

      {/* Scrollable Control Elements */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-4 text-xs">
        {/* Token Telemetry Widget */}
        <div className="p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2">
          <div className="flex items-center justify-between text-[var(--husk-text-muted)] text-[11px]">
            <span className="flex items-center gap-1.5 font-medium text-[var(--husk-text)]">
              <Terminal className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
              <span>Context Window</span>
            </span>
            <span className="text-[10px] text-[#2563EB] dark:text-[#62D9FF] font-mono tabular-nums">1,048,576 Tokens</span>
          </div>

          {/* Visual Progress Bar */}
          <div className="w-full bg-[var(--husk-border)] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-[#438BFF] to-[#62D9FF] h-full rounded-full transition-[width] duration-300"
              style={{ width: `${tokenPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono tabular-nums">
            <div className="p-1.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
              <div className="text-[10px] text-[var(--husk-text-muted)]">Input</div>
              <div className="text-xs font-bold text-[var(--husk-text)] mt-0.5">{tokenCount.inputTokens}</div>
            </div>
            <div className="p-1.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
              <div className="text-[10px] text-[var(--husk-text-muted)]">Output</div>
              <div className="text-xs font-bold text-[var(--husk-text)] mt-0.5">{tokenCount.outputTokens}</div>
            </div>
            <div className="p-1.5 rounded-xl bg-[#438BFF]/10 border border-[#438BFF]/30">
              <div className="text-[10px] text-[#2563EB] dark:text-[#62D9FF]">Total</div>
              <div className="text-xs font-bold text-[#2563EB] dark:text-[#62D9FF] mt-0.5">{tokenCount.totalTokens}</div>
            </div>
          </div>
        </div>

        {/* HUSKGENIX STUDIO TOOLS SECTION */}
        {(activeSection === 'all' || activeSection === 'tools') && (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--husk-text-secondary)]">
              <Wrench className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
              <span>Developer Tools</span>
            </div>

            {/* Universal Web Intelligence Tool */}
            <div className="p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#438BFF] dark:text-[#62D9FF] shrink-0">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--husk-text)] truncate">
                      Universal Web Engine
                    </div>
                    <div className="text-[10px] text-[var(--husk-text-muted)]">
                      Shared live search across all models
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const nextForce = webSearchMode !== 'force';
                    onUpdateConfig({ enableWebSearch: nextForce });
                    onChangeWebSearchMode?.(nextForce ? 'force' : 'auto');
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
                    webSearchMode === 'force' || config.enableWebSearch
                      ? 'bg-[#438BFF]'
                      : 'bg-[var(--husk-border)]'
                  }`}
                  title="Force live web search on every prompt"
                >
                  <div
                    className={`w-5 h-5 rounded-full transition-transform ${
                      webSearchMode === 'force' || config.enableWebSearch
                        ? 'translate-x-5 bg-white'
                        : 'translate-x-0 bg-[var(--husk-text-muted)]'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['auto', 'Auto'],
                    ['force', 'Force Web'],
                    ['off', 'Off'],
                  ] as const
                ).map(([mId, label]) => {
                  const active = webSearchMode === mId;
                  return (
                    <button
                      key={mId}
                      type="button"
                      onClick={() => {
                        onChangeWebSearchMode?.(mId);
                        onUpdateConfig({ enableWebSearch: mId === 'force' });
                      }}
                      className={`py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                        active
                          ? 'bg-[#438BFF]/15 border-[#438BFF]/55 text-[#2563EB] dark:text-[#62D9FF]'
                          : 'bg-[var(--husk-surface)] border-[var(--husk-border)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="p-2 rounded-xl bg-[#438BFF]/10 border border-[#438BFF]/25 text-[10px] text-[#2563EB] dark:text-[#62D9FF] leading-normal">
                {webSearchMode === 'off'
                  ? 'Web search is disabled for all models.'
                  : webSearchMode === 'force'
                  ? 'Every prompt searches live web sources via HUSKGENIX Universal Web Engine (+ Native Live Grounding).'
                  : 'Auto mode detects real-time, URL, or documentation queries automatically across all RIO 9.0 ULTRA and Extended models.'}
              </div>
            </div>

            {/* Python Code Execution Tool */}
            <div className="p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#438BFF] dark:text-[#62D9FF] shrink-0">
                    <Play className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--husk-text)] truncate">
                      Code Execution · Python
                    </div>
                    <div className="text-[10px] text-[var(--husk-text-muted)]">Sandbox calculation &amp; code verification</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({ enableCodeExecution: !config.enableCodeExecution })
                  }
                  className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 ${
                    config.enableCodeExecution ? 'bg-[#438BFF]' : 'bg-[var(--husk-border)]'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full transition-transform ${
                      config.enableCodeExecution ? 'translate-x-5 bg-white' : 'translate-x-0 bg-[var(--husk-text-muted)]'
                    }`}
                  />
                </button>
              </div>

              {config.enableCodeExecution && (
                <div className="p-2 rounded-xl bg-[#438BFF]/10 border border-[#438BFF]/25 text-[10px] text-[#2563EB] dark:text-[#62D9FF] leading-normal">
                  Code execution enabled. The model generates and executes Python code internally to calculate exact results.
                </div>
              )}
            </div>
          </div>
        )}

        {/* STRUCTURED PROMPT / FEW-SHOT EXAMPLES */}
        {(activeSection === 'all' || activeSection === 'structured') && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-[var(--husk-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Structured Prompt (Few-Shot)</span>
              </label>
              <button
                type="button"
                onClick={() => setShowFewShots(!showFewShots)}
                className="text-[10px] text-[#2563EB] dark:text-[#62D9FF] hover:underline flex items-center gap-0.5 font-medium"
              >
                <span>{config.fewShotExamples?.length || 0} pairs</span>
                {showFewShots ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              </button>
            </div>

            {/* Few-Shot Builder */}
            <div className="p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-3">
              <p className="text-[10px] text-[var(--husk-text-muted)] leading-relaxed">
                Provide input/output pairs to condition the model&apos;s tone, format, and behavior before conversation turns.
              </p>

              {/* Existing Examples */}
              {config.fewShotExamples && config.fewShotExamples.length > 0 && (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {config.fewShotExamples.map((ex, idx) => (
                    <div
                      key={ex.id || idx}
                      className="p-2.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-1.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between text-[var(--husk-text-muted)] text-[10px]">
                        <span className="font-semibold text-[#2563EB] dark:text-[#62D9FF]">Example {idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveExample(ex.id)}
                          className="text-[var(--husk-text-muted)] hover:text-rose-500 transition-colors"
                          title="Delete example"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="space-y-1">
                        <div>
                          <span className="text-[9px] text-[var(--husk-text-muted)] font-mono uppercase">User Input:</span>
                          <div className="text-[var(--husk-text)] line-clamp-2 break-words">{ex.input}</div>
                        </div>
                        <div>
                          <span className="text-[9px] text-[var(--husk-text-muted)] font-mono uppercase">Model Output:</span>
                          <div className="text-[var(--husk-text-secondary)] line-clamp-2 break-words">{ex.output}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Add New Example Form */}
              <form onSubmit={handleAddExample} className="space-y-2 pt-2 border-t border-[var(--husk-border)]">
                <input
                  type="text"
                  value={newExampleInput}
                  onChange={(e) => setNewExampleInput(e.target.value)}
                  placeholder="Input (e.g. Translate to French: Apple)"
                  className="w-full bg-[var(--husk-surface)] text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] px-2.5 py-1.5 rounded-xl border border-[var(--husk-border)] outline-none focus:border-[#438BFF] text-xs"
                />
                <input
                  type="text"
                  value={newExampleOutput}
                  onChange={(e) => setNewExampleOutput(e.target.value)}
                  placeholder="Output (e.g. Pomme)"
                  className="w-full bg-[var(--husk-surface)] text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] px-2.5 py-1.5 rounded-xl border border-[var(--husk-border)] outline-none focus:border-[#438BFF] text-xs"
                />
                <button
                  type="submit"
                  disabled={!newExampleInput.trim() || !newExampleOutput.trim()}
                  className="w-full py-1.5 rounded-xl bg-[#438BFF]/15 hover:bg-[#438BFF]/25 text-[#2563EB] dark:text-[#62D9FF] font-semibold text-[11px] border border-[#438BFF]/35 transition-colors disabled:opacity-40 flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Example Pair</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* SYSTEM INSTRUCTIONS & PARAMETERS */}
        {(activeSection === 'all' || activeSection === 'parameters') && (
          <>
            {/* System Instructions Editor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-[var(--husk-text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>System Instructions</span>
                </label>
                <span className="text-[10px] text-[var(--husk-text-muted)] font-mono tabular-nums">
                  {config.systemInstruction?.length || 0} chars
                </span>
              </div>

              <textarea
                value={config.systemInstruction}
                onChange={(e) => onUpdateConfig({ systemInstruction: e.target.value })}
                placeholder="Define persona, formatting rules, constraints, and instructions..."
                rows={4}
                className="w-full bg-[var(--husk-surface-2)] text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] px-3 py-2.5 rounded-xl border border-[var(--husk-border)] outline-none focus:border-[#438BFF] text-xs leading-relaxed resize-none font-sans"
              />

              {/* Quick Presets */}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {SYSTEM_INSTRUCTION_PRESETS.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onUpdateConfig({ systemInstruction: preset.value })}
                    className="px-2 py-1 rounded-lg bg-[var(--husk-surface-2)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 text-[10px] text-[var(--husk-text-secondary)] hover:text-[#2563EB] dark:hover:text-[#62D9FF] transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Stop Sequences */}
            <div className="p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-[var(--husk-text-secondary)] flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Stop Sequences</span>
                </label>
                <span className="text-[10px] text-[var(--husk-text-muted)] font-mono tabular-nums">
                  {config.stopSequences?.length || 0} active
                </span>
              </div>

              {/* Active Stop Chips */}
              <div className="flex flex-wrap gap-1.5 min-h-[24px]">
                {config.stopSequences && config.stopSequences.length > 0 ? (
                  config.stopSequences.map((seq, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--husk-surface)] border border-[var(--husk-border)] text-[11px] text-[var(--husk-text)] font-mono"
                    >
                      <span>{seq}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveStopSequence(seq)}
                        className="text-[var(--husk-text-muted)] hover:text-rose-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                ) : (
                  <span className="text-[10px] text-[var(--husk-text-muted)] italic">No stop sequences set</span>
                )}
              </div>

              <form onSubmit={handleAddStopSequence} className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={newStopSeq}
                  onChange={(e) => setNewStopSeq(e.target.value)}
                  placeholder="e.g. ###, STOP, </user>"
                  className="flex-1 min-w-0 bg-[var(--husk-surface)] text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] px-2.5 py-1.5 rounded-xl border border-[var(--husk-border)] outline-none focus:border-[#438BFF] text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={!newStopSeq.trim()}
                  className="px-3 py-1.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 text-[var(--husk-text)] text-xs font-semibold disabled:opacity-40 shrink-0"
                >
                  Add
                </button>
              </form>
            </div>

            {/* Temperature Slider */}
            <div className="space-y-1.5 p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-[var(--husk-text-secondary)] flex items-center gap-1.5">
                  <span>Temperature</span>
                </label>
                <span className="font-mono text-[#2563EB] dark:text-[#62D9FF] text-xs font-bold tabular-nums">
                  {config.temperature.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="2"
                step="0.05"
                value={config.temperature}
                onChange={(e) => onUpdateConfig({ temperature: parseFloat(e.target.value) })}
                className="w-full h-1.5 bg-[var(--husk-border)] rounded-lg appearance-none cursor-pointer accent-[#438BFF]"
              />
              <div className="flex justify-between text-[10px] text-[var(--husk-text-muted)] font-mono">
                <span>0.0 (Precise)</span>
                <span>1.0 (Balanced)</span>
                <span>2.0 (Creative)</span>
              </div>
            </div>

            {/* Top P Slider */}
            <div className="space-y-1.5 p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-[var(--husk-text-secondary)]">Top P (Nucleus Sampling)</label>
                <span className="font-mono text-[#2563EB] dark:text-[#62D9FF] text-xs font-bold tabular-nums">{config.topP.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={config.topP}
                onChange={(e) => onUpdateConfig({ topP: parseFloat(e.target.value) })}
                className="w-full h-1.5 bg-[var(--husk-border)] rounded-lg appearance-none cursor-pointer accent-[#438BFF]"
              />
              <div className="flex justify-between text-[10px] text-[var(--husk-text-muted)] font-mono">
                <span>0.00</span>
                <span>0.50</span>
                <span>1.00</span>
              </div>
            </div>

            {/* Max Output Tokens */}
            <div className="space-y-1.5 p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-[var(--husk-text-secondary)]">Max Output Tokens</label>
                <span className="font-mono text-[#2563EB] dark:text-[#62D9FF] text-xs font-bold tabular-nums">{config.maxOutputTokens}</span>
              </div>
              <input
                type="range"
                min="256"
                max="8192"
                step="256"
                value={config.maxOutputTokens}
                onChange={(e) => onUpdateConfig({ maxOutputTokens: parseInt(e.target.value) })}
                className="w-full h-1.5 bg-[var(--husk-border)] rounded-lg appearance-none cursor-pointer accent-[#438BFF]"
              />
              <div className="flex justify-between text-[10px] text-[var(--husk-text-muted)] font-mono">
                <span>256</span>
                <span>4,096</span>
                <span>8,192</span>
              </div>
            </div>

            {/* Structured JSON Mode & Output Mime-Type */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]">
              <div className="flex items-center gap-2">
                <FileJson className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <div>
                  <div className="text-xs font-semibold text-[var(--husk-text)]">JSON Mode</div>
                  <div className="text-[10px] text-[var(--husk-text-muted)]">Enforce valid application/json output</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig({
                    responseMimeType:
                      config.responseMimeType === 'application/json' ? 'text/plain' : 'application/json',
                  })
                }
                className={`w-11 h-6 rounded-full transition-colors relative p-0.5 ${
                  config.responseMimeType === 'application/json' ? 'bg-[#438BFF]' : 'bg-[var(--husk-border)]'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full transition-transform ${
                    config.responseMimeType === 'application/json' ? 'translate-x-5 bg-white' : 'translate-x-0 bg-[var(--husk-text-muted)]'
                  }`}
                />
              </button>
            </div>

            {/* Thinking Budget Control */}
            <div className="space-y-2 p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Brain className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span className="text-xs font-semibold text-[var(--husk-text)]">Thinking Mode</span>
                </div>
                <span className="text-[10px] font-mono text-[#2563EB] dark:text-[#62D9FF]">
                  {config.thinkingBudget > 0 ? `${config.thinkingBudget} Tokens` : 'Auto'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--husk-text-muted)]">
                Multi-step chain-of-thought visible in expandable thought accordions.
              </p>
            </div>

            {/* Safety Settings Thresholds */}
            <div className="p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--husk-text)]">
                <Shield className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Safety Filters</span>
              </div>
              <select
                value={config.safetyThreshold}
                onChange={(e) => onUpdateConfig({ safetyThreshold: e.target.value as any })}
                className="w-full bg-[var(--husk-surface)] text-[var(--husk-text)] px-3 py-2 rounded-xl border border-[var(--husk-border)] outline-none focus:border-[#438BFF] text-xs"
              >
                <option value="BLOCK_NONE">Block None (Developer Unconstrained)</option>
                <option value="BLOCK_ONLY_HIGH">Block Few (High Severity Only)</option>
                <option value="BLOCK_MEDIUM_AND_ABOVE">Block Some (Default Balanced)</option>
                <option value="BLOCK_LOW_AND_ABOVE">Block Most (Strict Parental)</option>
              </select>
            </div>
          </>
        )}
      </div>

      {/* Footer Reset & Export */}
      <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:pb-3 border-t border-[var(--husk-border)] bg-[var(--husk-surface)] flex items-center justify-between gap-2 shrink-0 text-xs">
        <button
          onClick={onResetDefaults}
          className="flex items-center gap-1 text-[var(--husk-text-muted)] hover:text-[#2563EB] dark:hover:text-[#62D9FF] transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>

        <button
          onClick={onOpenGetCode}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl husk-btn-primary whitespace-nowrap shrink-0"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Export API Code</span>
        </button>
      </div>
      </aside>
    </>
  );
};
