import React from 'react';
import { X, HelpCircle, Image, Mic, Brain, Keyboard } from 'lucide-react';
import { HuskyLogo } from './HuskyLogo';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl p-4 sm:p-6 text-[var(--husk-text)] space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--husk-border)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="w-5 h-5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            <h2 className="text-base sm:text-lg font-semibold text-[var(--husk-text)] truncate">About HUSKGENIX &amp; RIO 9.0</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="husk-modal-close"
            aria-label="Close help modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs leading-relaxed flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
          <div className="p-3.5 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1.5">
            <div className="flex items-center gap-2 text-[var(--husk-text)] font-medium text-sm">
              <HuskyLogo size={22} />
              <span>What is HUSKGENIX &amp; RIO 9.0?</span>
            </div>
            <p className="text-[var(--husk-text-secondary)]">
              RIO 9.0 is the flagship AI engine inside HUSKGENIX, combining Agent Mode, Creative Studio, Smart Memory, Live Workspace, and Voice Mode.
            </p>
            <div className="pt-2 mt-2 border-t border-[var(--husk-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--husk-text-muted)]">
              <span>
                Human Developer: <strong className="text-[var(--husk-text)]">Sagar Soni</strong>
              </span>
              <span>
                Studio: <strong className="text-[#2563EB] dark:text-[#62D9FF]">HUSKGENIX</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1">
              <div className="flex items-center gap-2 text-[var(--husk-text)] font-medium">
                <Brain className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Deep Reasoning</span>
              </div>
              <p className="text-[var(--husk-text-muted)]">
                Select RIO 9.0 Thinking or Agent Mode to engage multi-step reasoning with visible thought breakdowns.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1">
              <div className="flex items-center gap-2 text-[var(--husk-text)] font-medium">
                <Image className="w-4 h-4 text-[#62D9FF]" />
                <span>Multimodal Vision</span>
              </div>
              <p className="text-[var(--husk-text-muted)]">
                Attach images, screenshots, diagrams, and code snippets. RIO 9.0 ULTRA analyzes and debugs them visually.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1">
              <div className="flex items-center gap-2 text-[var(--husk-text)] font-medium">
                <Mic className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Voice Mode &amp; Audio</span>
              </div>
              <p className="text-[var(--husk-text-muted)]">
                Use Voice Mode or microphone dictation for hands-free interaction, or tap Read Aloud on any response.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-1">
              <div className="flex items-center gap-2 text-[var(--husk-text)] font-medium">
                <Keyboard className="w-4 h-4 text-[#62D9FF]" />
                <span>Shortcuts</span>
              </div>
              <p className="text-[var(--husk-text-muted)]">
                Press <kbd className="px-1.5 py-0.5 rounded bg-[var(--husk-surface)] border border-[var(--husk-border)] font-mono text-[10px]">Enter</kbd> to send, or <kbd className="px-1.5 py-0.5 rounded bg-[var(--husk-surface)] border border-[var(--husk-border)] font-mono text-[10px]">Shift+Enter</kbd> for a newline.
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-3 border-t border-[var(--husk-border)]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl text-xs husk-btn-primary"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
