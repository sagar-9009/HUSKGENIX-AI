import React from 'react';
import { RioGem } from '../types';
import { RIO_GEMS } from '../utils/constants';
import { X, Sparkles, Code2, PenTool, Brain, BarChart3, ArrowRight } from 'lucide-react';

interface GemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectGem: (gem: RioGem) => void;
}

export const GemsModal: React.FC<GemsModalProps> = ({
  isOpen,
  onClose,
  onSelectGem,
}) => {
  if (!isOpen) return null;

  const renderIcon = (id: string) => {
    switch (id) {
      case 'rio-creator':
        return <Sparkles className="w-6 h-6 text-fuchsia-400" />;
      case 'rio-coder':
        return <Code2 className="w-6 h-6 text-blue-400" />;
      case 'rio-writer':
        return <PenTool className="w-6 h-6 text-purple-400" />;
      case 'rio-reasoner':
        return <Brain className="w-6 h-6 text-amber-400" />;
      case 'rio-analyst':
        return <BarChart3 className="w-6 h-6 text-emerald-400" />;
      default:
        return <Sparkles className="w-6 h-6 text-indigo-400" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl p-4 sm:p-6 text-[var(--husk-text)] space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--husk-border)] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
              <h2 className="text-lg sm:text-xl font-semibold text-[var(--husk-text)]">RIO 9.0 Personas</h2>
            </div>
            <p className="text-xs text-[var(--husk-text-muted)] mt-1">
              Specialized RIO 9.0 ULTRA personas tailored for specific workflows
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="husk-modal-close"
            aria-label="Close RIO 9.0 Personas"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Gems Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
          {RIO_GEMS.map((gem) => (
            <div
              key={gem.id}
              onClick={() => {
                onSelectGem(gem);
                onClose();
              }}
              className="group p-4 rounded-2xl bg-[var(--husk-surface-2)] hover:border-[#438BFF]/50 border border-[var(--husk-border)] cursor-pointer transition-colors flex flex-col justify-between min-w-0"
            >
              <div className="min-w-0">
                <div className="p-2.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] inline-flex mb-3">
                  {renderIcon(gem.id)}
                </div>
                <h3 className="font-semibold text-sm text-[var(--husk-text)] mb-1 group-hover:text-[#2563EB] dark:group-hover:text-[#62D9FF] transition-colors break-words">
                  {gem.name}
                </h3>
                <p className="text-xs text-[var(--husk-text-muted)] leading-relaxed mb-3 break-words">
                  {gem.tagline}
                </p>
              </div>

              <div className="flex items-center justify-between text-xs font-medium text-[#2563EB] dark:text-[#62D9FF] pt-2 border-t border-[var(--husk-border)]">
                <span>Start conversation</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
