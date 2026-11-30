import React from 'react';
import { RioGem, UserProfile } from '../types';
import { HuskyLogo } from './HuskyLogo';
import { WELCOME_SUGGESTIONS } from '../utils/constants';
import { StudioModuleTab } from './StudioSuiteModal';
import {
  Sparkles,
  Gamepad2,
  ArrowRight,
  Brain,
  AudioLines,
  Layers,
  LayoutDashboard,
  Bot,
} from 'lucide-react';

interface WelcomeViewProps {
  user: UserProfile;
  modelType: string;
  activeGem?: RioGem | null;
  onSelectSuggestion: (prompt: string) => void;
  onOpenCreateApp?: () => void;
  onOpenGameStudio?: () => void;
  onOpenStudio?: (tab: StudioModuleTab) => void;
  onOpenWorkspace?: () => void;
  onOpenMemoryVault?: () => void;
  onOpenLiveVoice?: () => void;
  onOpenAutonomousEngine?: () => void;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  user,
  modelType,
  activeGem,
  onSelectSuggestion,
  onOpenCreateApp,
  onOpenGameStudio,
  onOpenStudio,
  onOpenWorkspace,
  onOpenMemoryVault,
  onOpenLiveVoice,
  onOpenAutonomousEngine,
}) => {
  const currentAiName =
    modelType === 'rio-ultra'
      ? 'RIO 9.0 ULTRA'
      : modelType === 'husk9-studio'
      ? 'Creative Studio'
      : modelType === 'rio-1.0'
      ? 'Rio 1.0'
      : modelType === 'rio-thinking'
      ? 'RIO 9.0 Thinking'
      : 'RIO 9.0 Flash';

  const STUDIO_MODULES: Array<{
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
  }> = [
    ...(onOpenAutonomousEngine
      ? [{ label: 'Autonomous Engine', desc: 'RIO multi-agent dev squad', icon: Bot, action: onOpenAutonomousEngine }]
      : []),
    ...(onOpenWorkspace
      ? [{ label: 'Live Workspace', desc: 'Projects, tasks & knowledge vault', icon: LayoutDashboard, action: onOpenWorkspace }]
      : []),
    ...(onOpenStudio
      ? [{ label: 'Creative Studio', desc: 'Code, writing, preview & media', icon: Layers, action: () => onOpenStudio('coding') }]
      : []),
    ...(onOpenCreateApp
      ? [{ label: 'App Builder', desc: 'Full-stack web applications', icon: Sparkles, action: onOpenCreateApp }]
      : []),
    ...(onOpenGameStudio
      ? [{ label: 'Game Builder', desc: '3D WebGL & Unreal Engine C++', icon: Gamepad2, action: onOpenGameStudio }]
      : []),
    ...(onOpenMemoryVault
      ? [{ label: 'Smart Memory', desc: 'Persistent long-term recall', icon: Brain, action: onOpenMemoryVault }]
      : []),
    ...(onOpenLiveVoice
      ? [{ label: 'Voice Mode', desc: 'Real-time voice & camera', icon: AudioLines, action: onOpenLiveVoice }]
      : []),
  ];

  return (
    <div className="flex-1 flex flex-col items-center max-w-4xl mx-auto px-3 sm:px-6 py-6 sm:py-10 w-full select-none min-w-0">
      <div className="my-auto w-full min-w-0 space-y-7 sm:space-y-9">
        {/* Clean Hero */}
        <div className="w-full text-center flex flex-col items-center min-w-0">
          <div className="relative mb-5">
            <div
              aria-hidden="true"
              className="absolute -inset-4 rounded-full bg-radial from-[#438BFF]/22 via-[#62D9FF]/8 to-transparent blur-2xl"
            />
            <HuskyLogo size={68} animate className="relative" />
          </div>

          <div className="flex items-center justify-center gap-2 text-xs font-medium text-[var(--husk-text-muted)] mb-2.5 flex-wrap px-1">
            {activeGem ? (
              <span className="text-[#2563EB] dark:text-[#62D9FF] font-semibold">
                {activeGem.name} Active
              </span>
            ) : (
              <>
                <span className="text-[#2563EB] dark:text-[#62D9FF] font-bold tracking-wider uppercase drop-shadow-[0_0_10px_rgba(67,139,255,0.28)]">
                  HUSKGENIX
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--husk-text-secondary)]">{currentAiName}</span>
                <span aria-hidden="true" className="hidden min-[420px]:inline">·</span>
                <span className="w-full min-[420px]:w-auto text-[11px] sm:text-xs tracking-wide uppercase text-[var(--husk-text-muted)]">
                  THE NEXT EVOLUTION OF INTELLIGENCE.
                </span>
              </>
            )}
          </div>

          <h1 className="text-[28px] sm:text-5xl md:text-[52px] font-bold tracking-tight text-balance break-words leading-[1.08]">
            <span className="bg-gradient-to-r from-[#09090B] via-[#1D4ED8] to-[#0284C7] dark:from-[#F5F5F7] dark:via-[#F5F5F7] dark:to-[#62D9FF] bg-clip-text text-transparent">
              Hello, {user.name}
            </span>
          </h1>

          <p className="text-sm sm:text-base font-normal text-[var(--husk-text-muted)] mt-3 max-w-xl text-balance break-words leading-relaxed">
            {activeGem
              ? activeGem.tagline
              : 'Build full-stack apps, run Agent Mode teams, and collaborate in Live Workspace with Rio 9.0.'}
          </p>
        </div>

        {/* Curated Workspace & Creative Studio Launchpad */}
        {STUDIO_MODULES.length > 0 && (
          <div className="w-full min-w-0">
            <div className="flex items-center justify-between gap-2 mb-2.5 px-1">
              <div className="text-[11px] font-semibold text-[var(--husk-text-muted)] flex items-center gap-1.5 uppercase tracking-wider min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                <span className="truncate">HUSKGENIX · Core Modes &amp; Creative Studio</span>
              </div>
            </div>

            <div className="grid grid-cols-1 min-[370px]:grid-cols-2 sm:grid-cols-3 gap-2.5">
              {STUDIO_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <button
                    key={mod.label}
                    type="button"
                    onClick={mod.action}
                    className="group flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-sm hover:bg-[var(--husk-surface-hover)] hover:border-[#438BFF]/55 text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out active:scale-[0.985] hover:shadow-[0_6px_18px_rgba(67,139,255,0.12)] min-w-0"
                  >
                    <div className="p-2 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] text-[#438BFF] dark:text-[#62D9FF] group-hover:border-[#438BFF]/40 shrink-0 transition-colors duration-150">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--husk-text)] truncate">
                        {mod.label}
                      </div>
                      <div className="text-[11px] text-[var(--husk-text-muted)] truncate">
                        {mod.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Suggestion Cards */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {activeGem
            ? activeGem.starterPrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectSuggestion(prompt)}
                  className="group flex flex-col justify-between p-4 rounded-2xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/55 hover:shadow-[0_8px_22px_rgba(67,139,255,0.1)] text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out active:scale-[0.99] min-w-0"
                >
                  <p className="text-sm text-[var(--husk-text)] line-clamp-3 leading-relaxed mb-4 break-words">
                    {prompt}
                  </p>
                  <div className="flex items-center justify-between text-xs text-[var(--husk-text-muted)] group-hover:text-[#2563EB] dark:group-hover:text-[#62D9FF] transition-colors">
                    <span>Try prompt</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              ))
            : WELCOME_SUGGESTIONS.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectSuggestion(item.desc)}
                  className="group flex flex-col justify-between p-4 rounded-2xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/55 hover:shadow-[0_8px_22px_rgba(67,139,255,0.1)] text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out active:scale-[0.99] min-w-0"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#2563EB] dark:text-[#62D9FF] mb-1 truncate">
                      {item.category}
                    </div>
                    <h3 className="text-sm font-semibold text-[var(--husk-text)] mb-1 break-words">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[var(--husk-text-muted)] line-clamp-2 leading-relaxed break-words">
                      {item.desc}
                    </p>
                  </div>
                  <div className="flex justify-end mt-4">
                    <div className="w-7 h-7 rounded-full bg-[var(--husk-surface-2)] border border-[var(--husk-border)] flex items-center justify-center text-[var(--husk-text-muted)] group-hover:bg-[#438BFF] group-hover:border-[#438BFF] group-hover:text-white transition-colors">
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </button>
              ))}
        </div>
      </div>
    </div>
  );
};
