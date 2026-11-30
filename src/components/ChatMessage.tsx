import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChatMessage as ChatMessageType, GroundingSource, MaleVoiceId } from '../types';
import { RioSparkle } from './RioSparkle';
import { MarkdownView } from './MarkdownView';
import { RioNeuralThinkingOrb } from './RioNeuralThinkingOrb';
import { ProjectVerificationPanel, getBuildStatusStyle } from './ProjectVerificationPanel';
import { SpeechPlayer, SpeechStatus } from '../utils/speech';
import { extractCodeSnippetsFromMarkdown } from '../utils/projectBundler';
import { copyTextResilient, formatMarkdownToPlainText } from '../utils/clipboard';
import {
  Volume2,
  VolumeX,
  Loader2,
  Copy,
  Check,
  ThumbsUp,
  ThumbsDown,
  RotateCw,
  Edit3,
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  Globe,
  Search,
  ExternalLink,
  FileText,
  Music,
  Film,
  Users,
  ShieldCheck,
  BookmarkPlus,
  BookmarkCheck,
  AlertTriangle,
  RefreshCw,
  Code2,
  Eye,
  Terminal as TerminalIcon,
  Hammer,
  FolderPlus,
} from 'lucide-react';

export interface StudioLaunchCodePayload {
  fileName: string;
  content: string;
  language: string;
  projectId?: string;
  files?: Array<{ name: string; content: string; language: string }>;
  terminalLogs?: Array<{ kind: 'input' | 'output' | 'error' | 'info'; text: string }>;
}

interface ChatMessageProps {
  message: ChatMessageType;
  onRegenerate?: (messageId?: string) => void;
  onRetry?: (messageId: string) => void;
  onEdit?: (newText: string) => void;
  onModifyResponse?: (
    messageId: string,
    style: 'shorter' | 'longer' | 'simpler' | 'casual' | 'professional'
  ) => void;
  onSaveToVault?: (title: string, content: string) => void;
  onSaveSource?: (source: GroundingSource, query?: string) => Promise<boolean | void> | void;
  voiceId?: MaleVoiceId;
  loudBoost?: boolean;
  onSaveToProject?: (fileName: string, content: string, language: string) => void;
  onOpenStudioTab?: (tab: 'coding' | 'preview' | 'terminal', payload?: StudioLaunchCodePayload) => void;
  onBuildProject?: (promptOrSpec: string) => void;
  onShowToast?: (message: string, tone?: 'success' | 'error' | 'info', detail?: string) => void;
}

const ChatMessageComponent: React.FC<ChatMessageProps> = ({
  message,
  onRegenerate,
  onRetry,
  onEdit,
  onModifyResponse,
  onSaveToVault,
  onSaveSource,
  voiceId = 'orion',
  loudBoost = true,
  onSaveToProject,
  onOpenStudioTab,
  onBuildProject,
  onShowToast,
}) => {
  const isUser = message.role === 'user';
  const [copied, setCopied] = useState(false);
  const [copiedPlain, setCopiedPlain] = useState(false);
  const [userCopied, setUserCopied] = useState(false);
  const [quickCopied, setQuickCopied] = useState(false);
  const [quickSaved, setQuickSaved] = useState(false);
  const [showSnippetMenu, setShowSnippetMenu] = useState(false);
  const [savedVault, setSavedVault] = useState(false);
  const [savedSourceUris, setSavedSourceUris] = useState<Record<string, boolean>>({});
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('idle');
  const [feedback, setFeedback] = useState<'like' | 'dislike' | null>(message.feedback || null);
  const [showModifyMenu, setShowModifyMenu] = useState(false);
  const [showAgentTrace, setShowAgentTrace] = useState(false);
  const [showErrorDetail, setShowErrorDetail] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.text);
  const [isModifying, setIsModifying] = useState(false);
  const modifyMenuRef = useRef<HTMLDivElement>(null);
  const snippetMenuRef = useRef<HTMLDivElement>(null);

  const codeSnippets = useMemo(
    () => (isUser ? [] : extractCodeSnippetsFromMarkdown(message.text || '')),
    [isUser, message.text]
  );

  useEffect(() => {
    if (!showSnippetMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (snippetMenuRef.current && !snippetMenuRef.current.contains(e.target as Node)) {
        setShowSnippetMenu(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [showSnippetMenu]);

  useEffect(() => {
    return SpeechPlayer.subscribe((status, activeMsgId) => {
      if (activeMsgId === message.id) {
        setSpeechStatus(status);
      } else {
        setSpeechStatus('idle');
      }
    });
  }, [message.id]);

  useEffect(() => {
    if (!showModifyMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (modifyMenuRef.current && !modifyMenuRef.current.contains(e.target as Node)) {
        setShowModifyMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowModifyMenu(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showModifyMenu]);

  const isSpeaking = speechStatus === 'playing';
  const isLoadingSpeech = speechStatus === 'loading';

  const handleCopy = async () => {
    const ok = await copyTextResilient(message.text);
    if (ok) {
      setCopied(true);
      onShowToast?.('Copied response (Markdown) to clipboard', 'success');
      setTimeout(() => setCopied(false), 2000);
    } else {
      onShowToast?.('Failed to copy to clipboard', 'error');
    }
  };

  const handleCopyPlainText = async () => {
    const plain = formatMarkdownToPlainText(message.text);
    const ok = await copyTextResilient(plain);
    if (ok) {
      setCopiedPlain(true);
      onShowToast?.('Copied clean plain text to clipboard', 'success');
      setTimeout(() => setCopiedPlain(false), 2000);
    } else {
      onShowToast?.('Failed to copy to clipboard', 'error');
    }
  };

  const handleCopyUserPrompt = async () => {
    const ok = await copyTextResilient(message.text);
    if (ok) {
      setUserCopied(true);
      onShowToast?.('Copied prompt to clipboard', 'success');
      setTimeout(() => setUserCopied(false), 2000);
    } else {
      onShowToast?.('Failed to copy to clipboard', 'error');
    }
  };

  const handleToggleSpeak = () => {
    if (isSpeaking || isLoadingSpeech) {
      SpeechPlayer.stop();
    } else {
      SpeechPlayer.play(message.text, undefined, {
        voiceId,
        loudBoost,
        messageId: message.id,
      });
    }
  };

  const handleFeedback = (type: 'like' | 'dislike') => {
    setFeedback(feedback === type ? null : type);
  };

  const handleSaveEdit = () => {
    if (editText.trim() && onEdit) {
      onEdit(editText.trim());
      setIsEditing(false);
    }
  };

  const handleModify = async (
    style: 'shorter' | 'longer' | 'simpler' | 'casual' | 'professional'
  ) => {
    setShowModifyMenu(false);
    if (onModifyResponse) {
      setIsModifying(true);
      await onModifyResponse(message.id, style);
      setIsModifying(false);
    }
  };

  const isStudioModel = message.modelUsed === 'husk9-studio';

  if (isUser) {
    return (
      <div className="group flex justify-end my-4 sm:my-5 px-3 sm:px-6 max-w-3xl mx-auto w-full min-w-0 husk-message-enter">
        <div className="max-w-[90%] sm:max-w-[82%] md:max-w-[74%] min-w-0 flex flex-col items-end">
          {/* Attached Multimodal Media */}
          {message.images && message.images.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2 justify-end max-w-full">
              {message.images.map((att) => {
                const isImage =
                  att.kind === 'image' || (!att.kind && att.mimeType.startsWith('image/'));
                if (isImage && att.data) {
                  return (
                    <div
                      key={att.id}
                      className="relative rounded-2xl overflow-hidden border border-[var(--husk-border)] bg-[var(--husk-surface)] max-w-[200px] max-h-[160px] shadow-sm"
                    >
                      <img
                        src={att.data}
                        alt={att.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  );
                }
                return (
                  <div
                    key={att.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] text-xs text-[var(--husk-text)] max-w-full min-w-0"
                  >
                    {att.kind === 'audio' ? (
                      <Music className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                    ) : att.kind === 'video' ? (
                      <Film className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                    ) : (
                      <FileText className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                    )}
                    <span className="truncate max-w-[180px] font-medium">{att.name}</span>
                  </div>
                );
              })}
            </div>
          )}

          {isEditing ? (
            <div className="w-full bg-[var(--husk-surface)] rounded-2xl p-3 border border-[#438BFF]/45 shadow-md">
              <textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                className="w-full bg-transparent text-sm text-[var(--husk-text)] outline-none resize-none min-h-[70px]"
                rows={3}
              />
              <div className="flex justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 text-xs text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="husk-btn-primary px-3.5 py-1.5 text-xs rounded-lg"
                >
                  Update &amp; Resend
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-end gap-1 max-w-full min-w-0">
              <div className="px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl sm:rounded-3xl rounded-tr-md bg-[var(--husk-bubble-user)] border border-[var(--husk-border)] text-[var(--husk-text)] text-sm sm:text-[15px] leading-relaxed shadow-sm max-w-full min-w-0">
                <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.text}</p>
              </div>

              <div className="flex items-center gap-1 opacity-75 sm:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={handleCopyUserPrompt}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] text-[var(--husk-text-muted)] hover:text-[#2563EB] dark:hover:text-[#62D9FF] hover:bg-[var(--husk-surface-2)] transition-colors"
                  title="Copy prompt to clipboard"
                  aria-label="Copy prompt to clipboard"
                >
                  {userCopied ? (
                    <>
                      <Check className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF]" />
                      <span className="text-[#438BFF] dark:text-[#62D9FF]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>

                {onEdit && (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] text-[var(--husk-text-muted)] hover:text-[#2563EB] dark:hover:text-[#62D9FF] hover:bg-[var(--husk-surface-2)] transition-colors"
                    title="Edit message"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const modelTitle =
    message.runMode === 'research'
      ? 'RIO 9.0 ULTRA · Deep Research'
      : message.runMode === 'multi-agent'
      ? 'RIO 9.0 ULTRA · Agent Mode'
      : isStudioModel
      ? 'Creative Studio'
      : message.modelUsed === 'rio-1.0'
      ? 'Rio 1.0'
      : message.modelUsed === 'rio-thinking'
      ? 'RIO 9.0 Thinking'
      : message.modelUsed === 'rio-ultra'
      ? 'RIO 9.0 ULTRA'
      : 'RIO 9.0 Flash';

  const modelTier =
    message.runMode === 'research'
      ? 'Cited Research'
      : message.runMode === 'multi-agent'
      ? 'Orchestrated'
      : isStudioModel
      ? 'Studio'
      : message.modelUsed === 'rio-1.0'
      ? 'Classic'
      : message.modelUsed === 'rio-thinking'
      ? 'Reasoning'
      : message.modelUsed === 'rio-ultra'
      ? 'Flagship'
      : 'Fast';

  const primarySnippet = codeSnippets[0];

  const handleQuickCopySnippet = async (codeToCopy?: string) => {
    const payload = codeToCopy ?? (primarySnippet ? primarySnippet.code : message.text);
    if (!payload) return;
    const ok = await copyTextResilient(payload);
    if (ok) {
      setQuickCopied(true);
      setShowSnippetMenu(false);
      onShowToast?.(
        codeToCopy || primarySnippet
          ? 'Copied code snippet to clipboard'
          : 'Copied response to clipboard',
        'success'
      );
      setTimeout(() => setQuickCopied(false), 1800);
    } else {
      onShowToast?.('Failed to copy snippet', 'error');
    }
  };

  const handleQuickSaveAllSnippets = () => {
    if (!onSaveToProject) return;
    if (codeSnippets.length > 0) {
      for (const snip of codeSnippets) {
        onSaveToProject(snip.suggestedFileName, snip.code, snip.language);
      }
    } else if (message.text) {
      onSaveToProject(`rio-note-${Date.now().toString().slice(-4)}.md`, message.text, 'markdown');
    }
    setQuickSaved(true);
    setShowSnippetMenu(false);
    setTimeout(() => setQuickSaved(false), 2000);
  };

  const buildStudioPayload = (): StudioLaunchCodePayload | undefined => {
    if (message.builtProjectId) {
      return {
        projectId: message.builtProjectId,
        fileName: message.builtFileNames?.[0] || 'index.html',
        content: primarySnippet?.code || '',
        language: primarySnippet?.language || 'html',
        terminalLogs: message.terminalLogs,
      };
    }
    if (primarySnippet) {
      return {
        fileName: primarySnippet.suggestedFileName,
        content: primarySnippet.code,
        language: primarySnippet.language,
        files: codeSnippets.map((s) => ({
          name: s.suggestedFileName,
          content: s.code,
          language: s.language,
        })),
        terminalLogs: message.terminalLogs,
      };
    }
    return message.terminalLogs ? { fileName: 'index.html', content: '', language: 'html', terminalLogs: message.terminalLogs } : undefined;
  };

  return (
    <div className="flex gap-3 sm:gap-4 my-5 sm:my-7 px-3 sm:px-6 max-w-3xl mx-auto w-full group min-w-0 husk-message-enter">
      {/* Blue Husky Brand Mark */}
      <div className="mt-1 shrink-0">
        <RioSparkle size={28} animate={message.isStreaming} />
      </div>

      <div
        className={`relative group/bubble flex-1 min-w-0 max-w-full rounded-2xl px-3.5 sm:px-5 py-3.5 ${
          message.isError
            ? 'bg-rose-500/5 border border-rose-500/35'
            : 'bg-[var(--husk-surface)]/55 border border-[var(--husk-border)]/75'
        }`}
      >
        {/* Non-overlapping Header Row + Inline Quick-Action Toolbar */}
        <div className="flex items-start justify-between gap-2 mb-2.5 flex-wrap text-xs">
          <div className="flex items-center gap-2 flex-wrap min-w-0 pt-0.5">
            <span className="font-semibold text-sm text-[var(--husk-text)]">
              {modelTitle}
            </span>
            <span aria-hidden="true" className="text-[var(--husk-text-muted)]">·</span>
            <span className="text-[#2563EB] dark:text-[#62D9FF] font-medium">
              {modelTier}
            </span>
            {message.verifiedSummary && !message.isError && (
              <>
                <span aria-hidden="true" className="text-[var(--husk-text-muted)]">·</span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    message.projectBuildStatus
                      ? getBuildStatusStyle(message.projectBuildStatus).colorClass
                      : 'text-emerald-500 dark:text-emerald-400'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{message.verifiedSummary}</span>
                </span>
              </>
            )}
          </div>

          {!message.isStreaming && !message.isError && message.text && (
            <div
              ref={snippetMenuRef}
              className="relative max-w-full flex items-center gap-0.5 flex-wrap ml-auto rounded-xl bg-[var(--husk-surface)]/95 border border-[var(--husk-border)] shadow-sm p-1 opacity-100 md:opacity-0 md:group-hover/bubble:opacity-100 focus-within:opacity-100 transition-opacity duration-150"
              role="toolbar"
              aria-label="Message quick actions"
            >
              <button
                type="button"
                onClick={() => handleQuickCopySnippet()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[11px] font-medium text-[var(--husk-text)] whitespace-nowrap shrink-0 transition-colors"
                title={primarySnippet ? `Copy ${primarySnippet.suggestedFileName}` : 'Copy response'}
              >
                {quickCopied ? <Check className="w-3 h-3 text-[#62D9FF]" /> : <Copy className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF]" />}
                <span>{quickCopied ? 'Copied' : primarySnippet ? 'Copy Code' : 'Copy'}</span>
              </button>

              {codeSnippets.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowSnippetMenu((s) => !s)}
                  className="p-1 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[#438BFF] dark:text-[#62D9FF] transition-colors shrink-0"
                  title={`Select among ${codeSnippets.length} code snippets`}
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              )}

              {onSaveToProject && (
                <button
                  type="button"
                  onClick={handleQuickSaveAllSnippets}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[11px] font-medium text-[#2563EB] dark:text-[#62D9FF] whitespace-nowrap shrink-0 transition-colors"
                  title={
                    codeSnippets.length > 1
                      ? `Save all ${codeSnippets.length} code files to Live Workspace`
                      : primarySnippet
                      ? `Save ${primarySnippet.suggestedFileName} to Live Workspace`
                      : 'Save note to Live Workspace'
                  }
                >
                  {quickSaved ? <Check className="w-3 h-3" /> : <FolderPlus className="w-3 h-3" />}
                  <span>{quickSaved ? 'Saved' : codeSnippets.length > 1 ? `Save (${codeSnippets.length})` : 'Save File'}</span>
                </button>
              )}

              {onBuildProject && (
                <button
                  type="button"
                  onClick={() => onBuildProject(message.text.slice(0, 2400))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[11px] font-medium text-[#2563EB] dark:text-[#62D9FF] whitespace-nowrap shrink-0 transition-colors"
                  title="Build full project from this response"
                >
                  <Hammer className="w-3 h-3" />
                  <span className="hidden sm:inline">Build</span>
                </button>
              )}

              {onOpenStudioTab && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenStudioTab('coding', buildStudioPayload())}
                    className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[11px] font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] whitespace-nowrap shrink-0 transition-colors"
                    title="Open in Creative Studio · Code"
                  >
                    <Code2 className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span className="hidden lg:inline">Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStudioTab('preview', buildStudioPayload())}
                    className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[11px] font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] whitespace-nowrap shrink-0 transition-colors"
                    title="Open in Creative Studio · Preview"
                  >
                    <Eye className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span className="hidden lg:inline">Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStudioTab('terminal', buildStudioPayload())}
                    className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[11px] font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] whitespace-nowrap shrink-0 transition-colors"
                    title="Open in Creative Studio · Terminal"
                  >
                    <TerminalIcon className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF]" />
                  </button>
                </>
              )}

              {showSnippetMenu && codeSnippets.length > 1 && (
                <div className="absolute right-0 top-full mt-1.5 w-[min(15rem,calc(100vw-3rem))] rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl p-1.5 z-30 space-y-1">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)]">
                    Snippets ({codeSnippets.length})
                  </div>
                  {codeSnippets.map((snip) => (
                    <div
                      key={snip.id}
                      className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] text-[11px]"
                    >
                      <span className="font-mono text-[var(--husk-text)] truncate">{snip.suggestedFileName}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleQuickCopySnippet(snip.code)}
                          className="p-1 rounded hover:bg-white/10 text-[#438BFF] dark:text-[#62D9FF]"
                          title={`Copy ${snip.suggestedFileName}`}
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        {onSaveToProject && (
                          <button
                            type="button"
                            onClick={() => {
                              onSaveToProject(snip.suggestedFileName, snip.code, snip.language);
                              setQuickSaved(true);
                              setTimeout(() => setQuickSaved(false), 1800);
                            }}
                            className="p-1 rounded hover:bg-white/10 text-[#438BFF] dark:text-[#62D9FF]"
                            title={`Save ${snip.suggestedFileName}`}
                          >
                            <FolderPlus className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Agent Mode Collaboration Trace */}
        {message.agentSteps && message.agentSteps.length > 0 && (
          <div className="mb-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] overflow-hidden text-xs max-w-full min-w-0">
            <button
              type="button"
              onClick={() => setShowAgentTrace(!showAgentTrace)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--husk-surface-hover)] transition-colors min-w-0"
            >
              <div className="flex items-center gap-2 font-semibold text-[#2563EB] dark:text-[#62D9FF] min-w-0">
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Agent Mode ({message.agentSteps.length} agents ·{' '}
                  {message.agentSteps.some((s) => s.status === 'running')
                    ? 'collaborating...'
                    : 'complete'}
                  )
                </span>
              </div>
              {showAgentTrace ? (
                <ChevronDown className="w-4 h-4 text-[var(--husk-text-muted)] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[var(--husk-text-muted)] shrink-0" />
              )}
            </button>

            {(showAgentTrace || message.isStreaming) && (
              <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-[var(--husk-border)] min-w-0">
                {message.agentSteps.map((step) => (
                  <div
                    key={step.agentId}
                    className="p-2.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] space-y-1 min-w-0 max-w-full"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-[11px] text-[#2563EB] dark:text-[#62D9FF] min-w-0 break-words">
                        {step.agentName} ·{' '}
                        <span className="text-[var(--husk-text-muted)] font-normal">{step.role}</span>
                      </span>
                      <span className="text-[10px] font-mono text-[var(--husk-text-muted)] tabular-nums shrink-0">
                        {step.status === 'running'
                          ? 'running...'
                          : step.durationMs
                          ? `${step.durationMs}ms`
                          : 'done'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--husk-text-secondary)] whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                      {step.output}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Message Content or Classified Error Recovery Card */}
        <div className="text-[var(--husk-text)] min-w-0 max-w-full">
          {message.isError ? (
            <div className="space-y-3">
              {message.text && message.errorDetail && message.errorDetail !== message.text && !message.text.startsWith('AI ') && !message.text.startsWith('Temporary ') && !message.text.startsWith('Model ') && !message.text.startsWith('Network ') && (
                <MarkdownView content={message.text} isStreaming={false} onSaveToProject={onSaveToProject} />
              )}

              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-rose-400 font-semibold text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {message.errorCategory === 'auth'
                        ? 'Authentication Issue'
                        : message.errorCategory === 'quota'
                        ? 'High Traffic / Capacity Limit'
                        : message.errorCategory === 'availability'
                        ? 'Temporary High Demand'
                        : message.errorCategory === 'model'
                        ? 'Model Unavailable'
                        : message.errorCategory === 'network'
                        ? 'Network Connection Error'
                        : 'AI Generation Error'}
                    </span>
                  </div>

                  {(onRetry || onRegenerate) && (
                    <button
                      type="button"
                      onClick={() => (onRetry ? onRetry(message.id) : onRegenerate?.(message.id))}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#438BFF]/15 hover:bg-[#438BFF]/25 border border-[#438BFF]/40 text-xs font-semibold text-[#2563EB] dark:text-[#62D9FF] transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>

                <p className="text-sm text-[var(--husk-text)] leading-relaxed break-words [overflow-wrap:anywhere]">
                  {message.text || 'The AI request failed to generate a response.'}
                </p>

                    {message.errorDetail && message.errorDetail !== message.text && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowErrorDetail(!showErrorDetail)}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]"
                        >
                          {showErrorDetail ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <span>Technical details</span>
                        </button>
                        {showErrorDetail && (
                          <pre className="mt-1.5 p-2.5 rounded-lg bg-black/30 border border-white/10 text-[11px] font-mono text-[var(--husk-text-secondary)] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                            {message.errorDetail}
                          </pre>
                        )}
                      </div>
                    )}
              </div>
            </div>
          ) : message.text ? (
            <MarkdownView content={message.text} isStreaming={message.isStreaming} onSaveToProject={onSaveToProject} />
          ) : message.isStreaming ? (
            <div className="py-1.5">
              {(() => {
                const runningStep = message.agentSteps?.find((s) => s.status === 'running');
                const phase = runningStep
                  ? 'agent'
                  : message.runMode === 'multi-agent' || (message.images && message.images.length > 0)
                  ? 'analyzing'
                  : 'processing';
                const statusText = runningStep
                  ? `${runningStep.agentName} · ${runningStep.role}...`
                  : message.runMode === 'multi-agent'
                  ? 'Analyzing your request...'
                  : 'Processing...';
                return (
                  <RioNeuralThinkingOrb
                    size="md"
                    phase={phase}
                    statusText={statusText}
                  />
                );
              })()}
            </div>
          ) : (
            <div className="text-sm text-[var(--husk-text-muted)] italic py-1">
              Response stopped.
            </div>
          )}

          {message.isStreaming &&
            message.text &&
            !message.isError &&
            !(
              /^\s*<thinking>/i.test(message.text) &&
              !/<\/thinking>/i.test(message.text)
            ) && (
              <div className="mt-2.5 pt-2 border-t border-[var(--husk-border)]/45">
                {(() => {
                  const runningStep = message.agentSteps?.find((s) => s.status === 'running');
                  return (
                    <RioNeuralThinkingOrb
                      size="sm"
                      variant="compact"
                      phase={runningStep ? 'agent' : 'preparing'}
                      statusText={
                        runningStep
                          ? `${runningStep.agentName} · ${runningStep.role}...`
                          : 'Preparing response...'
                      }
                    />
                  );
                })()}
              </div>
            )}
        </div>

        {/* Universal Web Intelligence Status & Citations */}
        {(message.searchStatus ||
          (message.searchQueries && message.searchQueries.length > 0) ||
          (message.groundingSources && message.groundingSources.length > 0)) && (
          <div className="mt-3.5 p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2.5 text-xs">
            {/* Search Status Header */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                    message.searchStatus?.error
                      ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                      : message.searchStatus?.permissionBlocked
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      : message.searchStatus?.executed
                      ? 'bg-[#438BFF]/15 text-[#2563EB] dark:text-[#62D9FF] border border-[#438BFF]/35'
                      : 'bg-[var(--husk-surface)] text-[var(--husk-text-muted)] border border-[var(--husk-border)]'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  <span>
                    {message.searchStatus?.permissionBlocked
                      ? 'Web Search Blocked (Extension Permission)'
                      : message.searchStatus?.error && !message.searchStatus.executed
                      ? 'Web Search Unavailable'
                      : message.searchStatus?.executed
                      ? `Web Searched · ${message.searchStatus.providerUsed || 'Universal Web Engine'}${
                          message.searchStatus.cacheHit ? ' (Cached)' : ''
                        }`
                      : message.searchStatus?.mode === 'off'
                      ? 'Web Search Off'
                      : message.searchStatus
                      ? 'Direct Model Knowledge (Auto)'
                      : 'Live Web Citations'}
                  </span>
                </span>
                {typeof message.searchStatus?.extractedPages === 'number' &&
                  message.searchStatus.extractedPages > 0 && (
                    <span className="text-[10px] font-mono text-[var(--husk-text-muted)] tabular-nums">
                      {message.searchStatus.extractedPages} page
                      {message.searchStatus.extractedPages > 1 ? 's' : ''} extracted
                    </span>
                  )}
              </div>
              {message.searchStatus?.reason && (
                <span className="text-[10px] text-[var(--husk-text-muted)] truncate max-w-full">
                  {message.searchStatus.reason}
                </span>
              )}
            </div>

            {message.searchStatus?.error && (
              <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] text-rose-300">
                {message.searchStatus.error}
              </div>
            )}

            {message.searchQueries && message.searchQueries.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap text-[var(--husk-text-muted)]">
                <span className="flex items-center gap-1 text-[11px] font-medium text-[#2563EB] dark:text-[#62D9FF]">
                  <Search className="w-3 h-3" />
                  <span>Searched:</span>
                </span>
                {message.searchQueries.map((q, idx) => (
                  <span key={idx} className="text-[11px] text-[var(--husk-text-secondary)]">
                    &ldquo;{q}&rdquo;{idx < (message.searchQueries?.length || 0) - 1 ? ' · ' : ''}
                  </span>
                ))}
              </div>
            )}

            {message.groundingSources && message.groundingSources.length > 0 && (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--husk-text-secondary)]">
                  <Globe className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Verified Sources ({message.groundingSources.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {message.groundingSources.map((source, idx) => {
                    const sourceUri = source.uri || '';
                    let domain = source.siteName || '';
                    if (!domain && sourceUri) {
                      try {
                        domain = new URL(sourceUri).hostname.replace(/^www\./, '');
                      } catch {
                        domain = '';
                      }
                    }
                    const isBookmarked = Boolean(sourceUri && savedSourceUris[sourceUri]);
                    return (
                      <div
                        key={idx}
                        className="flex flex-col justify-between gap-1.5 p-2.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 transition-colors min-w-0 max-w-full"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={sourceUri || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-0 flex-1 group/link"
                            title={sourceUri}
                          >
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--husk-text)] group-hover/link:text-[#2563EB] dark:group-hover/link:text-[#62D9FF]">
                              <span className="truncate">{source.title || domain || 'Web Source'}</span>
                              <ExternalLink className="w-3 h-3 opacity-60 group-hover/link:opacity-100 shrink-0" />
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-[var(--husk-text-muted)] font-mono mt-0.5 flex-wrap">
                              {domain && <span className="truncate">{domain}</span>}
                              {source.publishedDate && (
                                <>
                                  <span>·</span>
                                  <span>{source.publishedDate}</span>
                                </>
                              )}
                              {source.provider && (
                                <>
                                  <span>·</span>
                                  <span className="uppercase">{source.provider}</span>
                                </>
                              )}
                            </div>
                          </a>
                          {onSaveSource && sourceUri && (
                            <button
                              type="button"
                              onClick={async () => {
                                await onSaveSource(source, message.searchQueries?.[0]);
                                setSavedSourceUris((prev) => ({ ...prev, [sourceUri]: true }));
                              }}
                              className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                                isBookmarked
                                  ? 'bg-[#438BFF]/15 border-[#438BFF]/45 text-[#2563EB] dark:text-[#62D9FF]'
                                  : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-muted)] hover:text-[#2563EB] dark:hover:text-[#62D9FF]'
                              }`}
                              title={isBookmarked ? 'Saved to Web Intelligence' : 'Save Source'}
                            >
                              {isBookmarked ? (
                                <BookmarkCheck className="w-3.5 h-3.5" />
                              ) : (
                                <BookmarkPlus className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                        {source.snippet && (
                          <p className="text-[11px] text-[var(--husk-text-secondary)] line-clamp-2 leading-relaxed">
                            {source.snippet}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Real Built Workspace Launch Bar & Honest Verification Breakdown */}
        {!message.isStreaming && message.builtProjectId && onOpenStudioTab && (
          <div className="mt-3.5 space-y-2.5">
            <div className="p-3 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--husk-text)] truncate">
                  Live Workspace Project: {message.builtProjectName || 'Active Build'}
                </div>
                {message.builtFileNames && message.builtFileNames.length > 0 && (
                  <div className="text-[11px] font-mono text-[#2563EB] dark:text-[#62D9FF] truncate mt-0.5">
                    {message.builtFileNames.join(' · ')}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => onOpenStudioTab('preview', buildStudioPayload())}
                  className="husk-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Run in Live Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudioTab('coding', buildStudioPayload())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--husk-surface)] hover:border-[#438BFF]/50 border border-[var(--husk-border)] text-xs font-semibold text-[var(--husk-text)] whitespace-nowrap shrink-0"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudioTab('terminal', buildStudioPayload())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--husk-surface)] hover:border-[#438BFF]/50 border border-[var(--husk-border)] text-xs font-semibold text-[var(--husk-text)] whitespace-nowrap shrink-0"
                >
                  <TerminalIcon className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Terminal</span>
                </button>
              </div>
            </div>

            {(message.projectBuildStatus || message.verificationReport) && (
              <ProjectVerificationPanel
                projectName={message.builtProjectName}
                status={message.projectBuildStatus || message.verificationReport?.status || 'Runtime Pending'}
                report={message.verificationReport}
                compact
                onRunInLivePreview={() => onOpenStudioTab('preview', buildStudioPayload())}
              />
            )}
          </div>
        )}

        {/* Action Toolbar */}
        {!message.isStreaming && !message.isError && message.text && (
          <div className="flex items-center flex-wrap gap-1 mt-3 pt-2 border-t border-[var(--husk-border)]/70 text-[var(--husk-text-muted)]">
            <button
              type="button"
              onClick={handleToggleSpeak}
              className={`inline-flex h-7 items-center gap-1.5 px-2.5 rounded-lg hover:bg-[var(--husk-surface-2)] text-xs transition-colors ${
                isSpeaking || isLoadingSpeech
                  ? 'text-[#2563EB] dark:text-[#62D9FF] bg-[#438BFF]/15 font-semibold'
                  : 'hover:text-[var(--husk-text)]'
              }`}
              title={
                isLoadingSpeech
                  ? 'Preparing voice...'
                  : isSpeaking
                  ? 'Stop voice playback'
                  : 'Read response aloud'
              }
            >
              {isLoadingSpeech ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isSpeaking ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>{isLoadingSpeech ? 'Loading...' : isSpeaking ? 'Stop' : 'Speak'}</span>
            </button>

            {/* Copy response as Markdown */}
            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex h-7 items-center gap-1 px-2 rounded-lg hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] text-xs transition-colors ${
                copied ? 'text-[#2563EB] dark:text-[#62D9FF] bg-[#438BFF]/15 font-medium' : ''
              }`}
              title="Copy response (Markdown)"
              aria-label="Copy response (Markdown)"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span className="text-[11px]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-[11px]">Copy</span>
                </>
              )}
            </button>

            {/* Copy response as Plain Text */}
            <button
              type="button"
              onClick={handleCopyPlainText}
              className={`inline-flex h-7 items-center gap-1 px-2 rounded-lg hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] text-xs transition-colors ${
                copiedPlain ? 'text-[#2563EB] dark:text-[#62D9FF] bg-[#438BFF]/15 font-medium' : ''
              }`}
              title="Copy clean plain text (removes markdown formatting)"
              aria-label="Copy clean plain text"
            >
              {copiedPlain ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span className="text-[11px]">Plain Copied</span>
                </>
              ) : (
                <span className="text-[11px] font-mono font-medium text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]">
                  TXT
                </span>
              )}
            </button>

            {onSaveToVault && (
              <button
                type="button"
                onClick={() => {
                  onSaveToVault(
                    message.text.split('\n')[0].replace(/[#*`]/g, '').trim().slice(0, 60) || 'RIO 9.0 ULTRA Insight',
                    message.text
                  );
                  setSavedVault(true);
                  setTimeout(() => setSavedVault(false), 2000);
                }}
                className="inline-flex h-7 items-center gap-1.5 px-2.5 rounded-lg hover:bg-[var(--husk-surface-2)] hover:text-[#2563EB] dark:hover:text-[#62D9FF] text-xs transition-colors"
                title="Save note to Live Workspace Knowledge Vault"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{savedVault ? 'Saved' : 'Save Note'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleFeedback('like')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--husk-surface-2)] transition-colors ${
                feedback === 'like'
                  ? 'text-[#2563EB] dark:text-[#62D9FF] bg-[#438BFF]/15'
                  : 'hover:text-[var(--husk-text)]'
              }`}
              title="Good response"
              aria-label="Good response"
            >
              <ThumbsUp className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => handleFeedback('dislike')}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--husk-surface-2)] transition-colors ${
                feedback === 'dislike' ? 'text-rose-500 bg-rose-500/10' : 'hover:text-[var(--husk-text)]'
              }`}
              title="Bad response"
              aria-label="Bad response"
            >
              <ThumbsDown className="w-3.5 h-3.5" />
            </button>

            {onModifyResponse && (
              <div ref={modifyMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowModifyMenu(!showModifyMenu)}
                  disabled={isModifying}
                  className="inline-flex h-7 items-center gap-1.5 px-2.5 rounded-lg hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] text-xs transition-colors"
                  title="Modify response style"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Modify</span>
                  <ChevronDown className="w-3 h-3" />
                </button>

                {showModifyMenu && (
                  <div className="absolute right-0 sm:left-0 sm:right-auto bottom-full mb-1 w-44 max-w-[calc(100vw-3rem)] py-1.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-xl z-20 text-xs text-[var(--husk-text)]">
                    <button
                      type="button"
                      onClick={() => handleModify('shorter')}
                      className="w-full text-left px-3 py-1.5 hover:bg-[var(--husk-surface-2)]"
                    >
                      Shorter &amp; Concise
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModify('longer')}
                      className="w-full text-left px-3 py-1.5 hover:bg-[var(--husk-surface-2)]"
                    >
                      Longer &amp; Detailed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModify('simpler')}
                      className="w-full text-left px-3 py-1.5 hover:bg-[var(--husk-surface-2)]"
                    >
                      Simpler explanation
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModify('casual')}
                      className="w-full text-left px-3 py-1.5 hover:bg-[var(--husk-surface-2)]"
                    >
                      More casual tone
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModify('professional')}
                      className="w-full text-left px-3 py-1.5 hover:bg-[var(--husk-surface-2)]"
                    >
                      More professional
                    </button>
                  </div>
                )}
              </div>
            )}

            {onRegenerate && (
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors"
                title="Regenerate response"
                aria-label="Regenerate response"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}

            {isModifying && (
              <RioNeuralThinkingOrb
                size="sm"
                variant="compact"
                phase="preparing"
                statusText="Preparing response..."
                className="ml-1"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const ChatMessage = React.memo(ChatMessageComponent, (prev, next) => {
  return (
    prev.message === next.message &&
    prev.voiceId === next.voiceId &&
    prev.loudBoost === next.loudBoost &&
    Boolean(prev.onRegenerate) === Boolean(next.onRegenerate) &&
    Boolean(prev.onRetry) === Boolean(next.onRetry) &&
    Boolean(prev.onEdit) === Boolean(next.onEdit) &&
    Boolean(prev.onModifyResponse) === Boolean(next.onModifyResponse) &&
    Boolean(prev.onSaveToVault) === Boolean(next.onSaveToVault) &&
    Boolean(prev.onSaveSource) === Boolean(next.onSaveSource) &&
    Boolean(prev.onSaveToProject) === Boolean(next.onSaveToProject) &&
    Boolean(prev.onOpenStudioTab) === Boolean(next.onOpenStudioTab) &&
    Boolean(prev.onBuildProject) === Boolean(next.onBuildProject)
  );
});
