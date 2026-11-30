import React from 'react';
import { Check, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  message: string;
  tone?: 'success' | 'error' | 'info';
  detail?: string;
}

interface ToastHostProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastHost: React.FC<ToastHostProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 left-2 right-2 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 sm:max-w-md sm:w-full px-0 sm:px-3 pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start justify-between gap-3 p-3.5 rounded-2xl border shadow-xl backdrop-blur-md bg-[#18181D]/95 border-[#438BFF]/40 text-[#F5F5F7]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {t.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <Check className="w-4 h-4 text-[#62D9FF] shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#F5F5F7] truncate">{t.message}</div>
              {t.detail && (
                <div className="text-[11px] text-[#A1A1AA] mt-0.5 break-words leading-snug">
                  {t.detail}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="p-1 rounded-lg hover:bg-[#292930] text-[#A1A1AA] hover:text-[#F5F5F7] shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

export async function copyTextResilient(text: string): Promise<{ ok: boolean; method: 'clipboard-api' | 'exec-command' | 'failed'; error?: string }> {
  if (!text) {
    return { ok: false, method: 'failed', error: 'Empty text' };
  }

  if (navigator?.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard-api' };
    } catch {
      // Fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.width = '2em';
    textarea.style.height = '2em';
    textarea.style.padding = '0';
    textarea.style.border = 'none';
    textarea.style.outline = 'none';
    textarea.style.boxShadow = 'none';
    textarea.style.background = 'transparent';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();

    const successful = document.execCommand('copy');
    document.body.removeChild(textarea);

    if (successful) {
      return { ok: true, method: 'exec-command' };
    }
    return { ok: false, method: 'failed', error: 'document.execCommand returned false' };
  } catch (err: any) {
    return { ok: false, method: 'failed', error: err?.message || 'Clipboard access blocked' };
  }
}

export function formatMarkdownToPlainText(markdown: string): string {
  if (!markdown) return '';
  return markdown
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```[\s\S]*?```/g, (match) => {
      const lines = match.split('\n');
      return lines.slice(1, lines.length - 1).join('\n');
    })
    .replace(/`([^`]+)`/g, '$1')
    .replace(/#{1,6}\s+/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .trim();
}

export function formatConversationForCopy(conv: { title: string; messages: Array<{ role: string; text: string; modelUsed?: string }> }): string {
  if (!conv || !Array.isArray(conv.messages)) return '';
  let out = `# ${conv.title || 'Conversation'}\n\n`;
  for (const m of conv.messages) {
    const roleName = m.role === 'user' ? 'User' : `RIO 9.0 (${m.modelUsed || 'Flash'})`;
    out += `### ${roleName}\n${m.text}\n\n---\n\n`;
  }
  return out.trim();
}
