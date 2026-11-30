import React, { useState, useRef, useEffect } from 'react';
import {
  AttachmentKind,
  ChatRunMode,
  ImageAttachment,
  LanguagePreference,
  ModelType,
  WebSearchMode,
} from '../types';
import { VoiceDictation } from '../utils/speech';
import {
  ArrowUp,
  Paperclip,
  Mic,
  MicOff,
  Square,
  X,
  Brain,
  AudioLines,
  Volume2,
  VolumeX,
  Search,
  Users,
  Sparkles,
  FileText,
  Music,
  Film,
  Cpu,
  Globe,
  Hammer,
  Code2,
  Eye,
  Terminal as TerminalIcon,
  Bot,
  SlidersHorizontal,
  Image as ImageIcon,
  FileUp,
  Layers,
  Check,
} from 'lucide-react';

interface ChatInputProps {
  onSendMessage: (
    text: string,
    attachments: ImageAttachment[],
    runMode?: ChatRunMode
  ) => Promise<boolean> | boolean | void;
  onEnqueueBackgroundTask?: (text: string, runMode: ChatRunMode) => Promise<void> | void;
  onBuildProject?: (prompt: string) => Promise<boolean> | boolean | void;
  onOpenAutonomousEngine?: (prompt: string) => void;
  onOpenStudioTab?: (tab: 'coding' | 'preview' | 'terminal') => void;
  isGenerating: boolean;
  onStopGeneration?: () => void;
  modelType: ModelType;
  onToggleModelType: (type: ModelType) => void;
  runMode: ChatRunMode;
  onChangeRunMode: (mode: ChatRunMode) => void;
  webSearchMode?: WebSearchMode;
  onChangeWebSearchMode?: (mode: WebSearchMode) => void;
  webSearchPermissionEnabled?: boolean;
  languagePref: LanguagePreference;
  onChangeLanguagePref: (lang: LanguagePreference) => void;
  onOpenLiveVoice?: () => void;
  loudSpeakAuto?: boolean;
  onToggleLoudSpeakAuto?: () => void;
  isVoiceSpeaking?: boolean;
  onStopVoicePlayback?: () => void;
}

const TEXT_DOC_EXT_RE =
  /\.(txt|md|markdown|json|csv|ts|tsx|js|jsx|py|html|htm|css|sql|yaml|yml|xml|log)$/i;

const BASE_TEXTAREA_HEIGHT = 24;
const MAX_TEXTAREA_HEIGHT = 168;

const MODEL_CHOICES: Array<{ id: ModelType; label: string; shortLabel: string }> = [
  { id: 'rio-ultra', label: 'RIO 9.0 ULTRA', shortLabel: 'ULTRA' },
  { id: 'rio-thinking', label: 'RIO 9.0 Thinking', shortLabel: 'Thinking' },
  { id: 'rio-flash', label: 'RIO 9.0 Flash', shortLabel: 'Flash' },
  { id: 'husk9-studio', label: 'Creative Studio', shortLabel: 'Studio' },
  { id: 'rio-1.0', label: 'Rio 1.0', shortLabel: 'Rio 1.0' },
];

export const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  onEnqueueBackgroundTask,
  onBuildProject,
  onOpenAutonomousEngine,
  onOpenStudioTab,
  isGenerating,
  onStopGeneration,
  modelType,
  onToggleModelType,
  runMode,
  onChangeRunMode,
  webSearchMode = 'auto',
  onChangeWebSearchMode,
  webSearchPermissionEnabled = true,
  languagePref,
  onChangeLanguagePref,
  onOpenLiveVoice,
  loudSpeakAuto = false,
  onToggleLoudSpeakAuto,
  isVoiceSpeaking = false,
  onStopVoicePlayback,
}) => {
  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<ImageAttachment[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isMultiline, setIsMultiline] = useState(false);
  const [isAtMaxHeight, setIsAtMaxHeight] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const composerContainerRef = useRef<HTMLDivElement | null>(null);
  const voiceRef = useRef<VoiceDictation | null>(null);

  useEffect(() => {
    voiceRef.current = new VoiceDictation(
      (transcript) => {
        setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      },
      (listening) => {
        setIsListening(listening);
      },
      (errMessage) => {
        setNotice(errMessage);
      }
    );

    return () => {
      voiceRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Keep textarea strictly single-line by default; expand smoothly only on multiple lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    if (!inputText) {
      el.style.height = `${BASE_TEXTAREA_HEIGHT}px`;
      setIsMultiline(false);
      setIsAtMaxHeight(false);
      return;
    }

    el.style.height = `${BASE_TEXTAREA_HEIGHT}px`;
    const scrollHeight = el.scrollHeight;
    const clampedHeight = Math.max(
      BASE_TEXTAREA_HEIGHT,
      Math.min(scrollHeight, MAX_TEXTAREA_HEIGHT)
    );
    el.style.height = `${clampedHeight}px`;
    setIsMultiline(scrollHeight > BASE_TEXTAREA_HEIGHT + 6);
    setIsAtMaxHeight(scrollHeight > MAX_TEXTAREA_HEIGHT);
  }, [inputText]);

  // Close Tools & Options popover on outside click or Escape
  useEffect(() => {
    if (!isToolsOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        composerContainerRef.current &&
        !composerContainerRef.current.contains(e.target as Node)
      ) {
        setIsToolsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsToolsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isToolsOpen]);

  // Keep composer cleanly positioned above Android/mobile soft keyboards
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onViewportResize = () => {
      if (document.activeElement === textareaRef.current) {
        composerContainerRef.current?.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth',
        });
      }
    };
    vv.addEventListener('resize', onViewportResize);
    return () => vv.removeEventListener('resize', onViewportResize);
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isGenerating) {
      if (!inputText.trim() && attachments.length === 0) {
        onStopGeneration?.();
      }
      return;
    }

    const trimmed = inputText.trim();
    if (!trimmed && attachments.length === 0) {
      textareaRef.current?.focus();
      return;
    }

    const outgoing = [...attachments];
    setInputText('');
    setAttachments([]);
    setNotice(null);
    setIsToolsOpen(false);
    setIsMultiline(false);
    setIsAtMaxHeight(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = `${BASE_TEXTAREA_HEIGHT}px`;
    }
    onSendMessage(trimmed, outgoing, runMode);
  };

  const handleQueueBackground = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !onEnqueueBackgroundTask) return;
    setInputText('');
    setAttachments([]);
    setIsToolsOpen(false);
    setNotice('Task queued in Live Workspace Background Runner.');
    await onEnqueueBackgroundTask(trimmed, runMode);
  };

  const handleBuildAction = () => {
    if (!onBuildProject || isGenerating) return;
    const trimmed = inputText.trim();
    if (trimmed) {
      setInputText('');
      setAttachments([]);
      setNotice(null);
      if (textareaRef.current) {
        textareaRef.current.style.height = `${BASE_TEXTAREA_HEIGHT}px`;
      }
    }
    setIsToolsOpen(false);
    void onBuildProject(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || (e as any).keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isGenerating) {
        setNotice('Response is currently streaming. Press Stop to interrupt or wait a moment.');
        return;
      }
      handleSubmit();
    }
  };

  const detectKind = (file: File): AttachmentKind => {
    if (file.type.startsWith('image/')) return 'image';
    if (file.type.startsWith('audio/')) return 'audio';
    if (file.type.startsWith('video/')) return 'video';
    return 'document';
  };

  const readFiles = (files: FileList | File[]) => {
    Array.from(files).forEach((file) => {
      if (file.size > 20 * 1024 * 1024) {
        setNotice(`${file.name} exceeds the 20MB attachment cap.`);
        return;
      }

      const kind = detectKind(file);
      const isTextDoc =
        file.type.startsWith('text/') ||
        file.type === 'application/json' ||
        TEXT_DOC_EXT_RE.test(file.name);

      const reader = new FileReader();
      if (isTextDoc) {
        reader.onload = (event) => {
          const text = String(event.target?.result || '').slice(0, 60000);
          setAttachments((prev) => [
            ...prev,
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: file.name,
              mimeType: file.type || 'text/plain',
              data: '',
              textContent: text,
              size: file.size,
              kind: 'document',
            },
          ]);
        };
        reader.readAsText(file);
      } else {
        reader.onload = (event) => {
          const base64 = event.target?.result as string;
          if (base64) {
            setAttachments((prev) => [
              ...prev,
              {
                id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                name: file.name || 'attachment',
                mimeType:
                  file.type ||
                  (kind === 'document' ? 'application/pdf' : 'application/octet-stream'),
                data: base64,
                size: file.size,
                kind,
              },
            ]);
          }
        };
        reader.readAsDataURL(file);
      }
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    readFiles(files);
    setIsToolsOpen(false);
    e.target.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      e.preventDefault();
      readFiles(items);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((att) => att.id !== id));
  };

  const toggleVoice = () => {
    setNotice(null);
    voiceRef.current?.toggle();
  };

  const isThinking = modelType === 'rio-thinking';
  const canSend = Boolean(inputText.trim() || attachments.length > 0);
  const activeModelMeta =
    MODEL_CHOICES.find((m) => m.id === modelType) || MODEL_CHOICES[0];
  const hasCustomSettings =
    runMode !== 'chat' ||
    modelType !== 'rio-ultra' ||
    webSearchMode !== 'auto' ||
    languagePref !== 'auto' ||
    loudSpeakAuto;

  const activeToolsLabel =
    runMode === 'research'
      ? 'Research'
      : runMode === 'multi-agent'
      ? 'Agent'
      : isThinking
      ? 'Thinking'
      : modelType !== 'rio-ultra'
      ? activeModelMeta.shortLabel
      : 'Tools';

  const placeholderText = isListening
    ? 'Listening...'
    : runMode === 'research'
    ? 'Ask Deep Research...'
    : runMode === 'multi-agent'
    ? 'Give Agent Mode a goal...'
    : modelType === 'husk9-studio'
    ? 'Prompt Creative Studio...'
    : 'Ask RIO 9.0...';

  const isExpandedCard = isMultiline || attachments.length > 0;

  return (
    <div
      ref={composerContainerRef}
      className="relative z-20 shrink-0 w-full max-w-3xl mx-auto px-2.5 sm:px-4 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] min-w-0"
    >
      {/* Hidden File & Image Inputs (preserved 100%) */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*,audio/*,video/*,.pdf,.txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css"
        multiple
        className="hidden"
      />
      <input
        type="file"
        ref={imageInputRef}
        onChange={handleFileChange}
        accept="image/*"
        multiple
        className="hidden"
      />

      {isVoiceSpeaking && onStopVoicePlayback && (
        <div className="mb-1.5 flex justify-center">
          <button
            type="button"
            onClick={onStopVoicePlayback}
            className="husk-btn-primary inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs shadow-sm"
          >
            <VolumeX className="w-3.5 h-3.5" />
            <span>Speaking aloud · Stop voice</span>
          </button>
        </div>
      )}

      {notice && (
        <div className="mb-1.5 px-3 py-1 rounded-xl bg-[var(--husk-surface)] border border-[#438BFF]/35 text-[11px] text-[var(--husk-text-secondary)] text-center shadow-sm">
          {notice}
        </div>
      )}

      {/* Floating Compact Tools, Model & Studio Popover */}
      {isToolsOpen && (
        <div
          role="dialog"
          aria-label="Composer tools and options"
          className="absolute bottom-full left-2.5 right-2.5 sm:left-4 sm:right-auto sm:w-[460px] mb-2 rounded-2xl husk-glass-panel p-3 shadow-2xl z-30 max-h-[min(430px,calc(100dvh-8.5rem))] overflow-y-auto overscroll-contain origin-bottom transition-all duration-150"
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[var(--husk-border)]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--husk-text)] min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
              <span className="truncate">HUSKGENIX · Tools &amp; Controls</span>
            </div>
            <button
              type="button"
              onClick={() => setIsToolsOpen(false)}
              className="p-1 rounded-lg text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] hover:bg-[var(--husk-surface-hover)] transition-colors"
              aria-label="Close tools menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {/* Upload Image & Upload File */}
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)] mb-1.5">
                Upload
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 text-xs font-medium text-[var(--husk-text)] transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                  <span className="truncate">Upload Image</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--husk-surface-2)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 text-xs font-medium text-[var(--husk-text)] transition-colors"
                >
                  <FileUp className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                  <span className="truncate">Upload File</span>
                </button>
              </div>
            </div>

            {/* Intelligence Mode */}
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)] mb-1.5">
                Mode
              </div>
              <div className="grid grid-cols-2 min-[380px]:grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'chat', label: 'Chat', icon: Sparkles, title: 'Standard Rio 9.0 Streaming Chat' },
                    { id: 'research', label: 'Research', icon: Search, title: 'Deep Research with Live Web Citations' },
                    { id: 'multi-agent', label: 'Agent Mode', icon: Users, title: 'Agent Mode · Multi-Agent Collaboration' },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = runMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChangeRunMode(item.id)}
                      title={item.title}
                      className={`flex items-center justify-center gap-1.5 px-2 sm:px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors min-w-0 ${
                        active
                          ? 'bg-[#438BFF]/16 border-[#438BFF]/50 text-[#2563EB] dark:text-[#62D9FF]'
                          : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] hover:border-[#438BFF]/35'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Engine / Model Selection */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)]">
                  Model
                </span>
                {runMode === 'chat' && (
                  <button
                    type="button"
                    onClick={() => onToggleModelType(isThinking ? 'rio-ultra' : 'rio-thinking')}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors ${
                      isThinking
                        ? 'bg-[#438BFF]/16 border-[#438BFF]/50 text-[#2563EB] dark:text-[#62D9FF]'
                        : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
                    }`}
                    title="Toggle Deep Thinking"
                  >
                    <Brain className="w-3 h-3" />
                    <span>Deep Thinking</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {MODEL_CHOICES.map((m) => {
                  const active = modelType === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onToggleModelType(m.id)}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors text-left min-w-0 ${
                        active
                          ? 'bg-[#438BFF]/16 border-[#438BFF]/50 text-[#2563EB] dark:text-[#62D9FF]'
                          : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] hover:border-[#438BFF]/35'
                      }`}
                    >
                      <span className="truncate">{m.label}</span>
                      {active && <Check className="w-3 h-3 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Universal Web Search & Language */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {onChangeWebSearchMode && (
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)] mb-1.5 flex items-center gap-1">
                    <Globe className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span>Web Search</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'force', label: 'Web' },
                        { id: 'off', label: 'Off' },
                      ] as const
                    ).map((item) => {
                      const active = webSearchMode === item.id;
                      const blocked = item.id === 'force' && !webSearchPermissionEnabled;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={blocked}
                          onClick={() => onChangeWebSearchMode(item.id)}
                          className={`py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                            active
                              ? item.id === 'off'
                                ? 'bg-zinc-500/25 text-[var(--husk-text)]'
                                : 'bg-[#438BFF]/18 text-[#2563EB] dark:text-[#62D9FF]'
                              : 'text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
                          } ${blocked ? 'opacity-40 cursor-not-allowed' : ''}`}
                          title={
                            blocked
                              ? 'Enable Web Search extension permission first'
                              : `Web Search: ${item.label}`
                          }
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)] mb-1.5">
                  Language
                </div>
                <select
                  value={languagePref}
                  onChange={(e) => onChangeLanguagePref(e.target.value as LanguagePreference)}
                  aria-label="Response language preference"
                  className="w-full h-[34px] bg-[var(--husk-surface-2)] border border-[var(--husk-border)] rounded-xl px-2.5 text-xs font-medium text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                  title="Multilingual output language"
                >
                  <option value="auto">Auto</option>
                  <option value="en">EN (English)</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                  <option value="hinglish">Hinglish</option>
                </select>
              </div>
            </div>

            {/* Voice & Background Actions */}
            {(onOpenLiveVoice || onToggleLoudSpeakAuto || onEnqueueBackgroundTask) && (
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)] mb-1.5">
                  Voice &amp; Background
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {onOpenLiveVoice && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsOpen(false);
                        onOpenLiveVoice();
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl husk-btn-secondary text-xs font-medium"
                      title="Open Voice Mode (Live Voice & Camera)"
                    >
                      <AudioLines className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      <span>Voice Mode</span>
                    </button>
                  )}

                  {onToggleLoudSpeakAuto && (
                    <button
                      type="button"
                      onClick={onToggleLoudSpeakAuto}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                        loudSpeakAuto
                          ? 'bg-[#438BFF]/16 border-[#438BFF]/50 text-[#2563EB] dark:text-[#62D9FF]'
                          : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
                      }`}
                      title="Toggle Loud Speak auto-voice"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Loud Speak</span>
                    </button>
                  )}

                  {onEnqueueBackgroundTask && (
                    <button
                      type="button"
                      disabled={!inputText.trim() || isGenerating}
                      onClick={() => void handleQueueBackground()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl husk-btn-secondary text-xs font-medium disabled:opacity-45 disabled:cursor-not-allowed"
                      title={
                        inputText.trim()
                          ? 'Queue prompt in Live Workspace Background Runner'
                          : 'Type a prompt first to queue in Background Runner'
                      }
                    >
                      <Cpu className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      <span>Queue Background</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Autonomous Engine, Build Project & Creative Studio */}
            {(onBuildProject || onOpenAutonomousEngine || onOpenStudioTab) && (
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--husk-text-muted)] mb-1.5 flex items-center gap-1">
                  <Layers className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Builders &amp; Creative Studio</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {onOpenAutonomousEngine && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsOpen(false);
                        onOpenAutonomousEngine(inputText.trim());
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#438BFF]/16 hover:bg-[#438BFF]/26 border border-[#438BFF]/40 text-xs font-semibold text-[#2563EB] dark:text-[#62D9FF] transition-colors"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>Autonomous Engine</span>
                    </button>
                  )}

                  {onBuildProject && (
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={handleBuildAction}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#438BFF]/14 hover:bg-[#438BFF]/22 border border-[#438BFF]/35 text-xs font-semibold text-[#2563EB] dark:text-[#62D9FF] transition-colors disabled:opacity-50"
                    >
                      <Hammer className="w-3.5 h-3.5" />
                      <span>Build Project</span>
                    </button>
                  )}

                  {onOpenStudioTab && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsOpen(false);
                          onOpenStudioTab('coding');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl husk-btn-secondary text-xs font-medium"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Code</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsOpen(false);
                          onOpenStudioTab('preview');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl husk-btn-secondary text-xs font-medium"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsOpen(false);
                          onOpenStudioTab('terminal');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl husk-btn-secondary text-xs font-medium"
                      >
                        <TerminalIcon className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Terminal</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sleek Compact Floating Composer Capsule */}
      <form
        onSubmit={handleSubmit}
        className={`relative husk-composer-surface transition-[border-radius,border-color,box-shadow] duration-200 ${
          isExpandedCard ? 'rounded-[22px]' : 'rounded-[28px]'
        }`}
      >
        {/* Attached Multimodal Previews (only rendered when attachments exist) */}
        {attachments.length > 0 && (
          <div className="flex items-center gap-2 px-3 pt-2.5 pb-2 border-b border-[var(--husk-border)] overflow-x-auto no-scrollbar">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="relative group rounded-xl overflow-hidden border border-[var(--husk-border)] bg-[var(--husk-surface)] shrink-0"
              >
                {att.kind === 'image' || (!att.kind && att.mimeType.startsWith('image/')) ? (
                  <div className="w-12 h-12">
                    <img
                      src={att.data}
                      alt={att.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-2.5 py-1.5 pr-6 text-xs max-w-[165px]">
                    {att.kind === 'audio' ? (
                      <Music className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    ) : att.kind === 'video' ? (
                      <Film className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    )}
                    <span className="truncate font-medium text-[var(--husk-text)]">{att.name}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  className="absolute top-1 right-1 p-0.5 rounded-full bg-[#09090B]/85 text-[#F5F5F7] hover:bg-[#09090B] transition-colors"
                  title="Remove attachment"
                  aria-label="Remove attachment"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Compact Single-Line Row (58px default on mobile, smooth vertical growth on multi-line) */}
        <div className="flex items-end gap-0.5 sm:gap-1.5 px-1.5 sm:px-2.5 py-2 min-w-0">
          {/* Left Compact Controls: Attachment + Tools/Model */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-8 sm:w-9 h-10 flex items-center justify-center rounded-full text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] hover:bg-[var(--husk-surface-hover)] transition-colors shrink-0"
              title="Attach image, audio, video, PDF, or code file"
              aria-label="Attach image or file"
            >
              <Paperclip className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => setIsToolsOpen((prev) => !prev)}
              aria-expanded={isToolsOpen}
              aria-haspopup="dialog"
              aria-label="Open tools, modes, and model options"
              title="Tools, Modes, Model & Studio"
              className={`h-10 flex items-center justify-center gap-1.5 rounded-full transition-colors shrink-0 ${
                isToolsOpen || hasCustomSettings
                  ? 'bg-[#438BFF]/14 text-[#2563EB] dark:text-[#62D9FF] border border-[#438BFF]/35 px-2 sm:px-3'
                  : 'text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] hover:bg-[var(--husk-surface-hover)] border border-transparent w-8 sm:w-auto sm:px-2.5'
              }`}
            >
              <SlidersHorizontal className="w-[17px] h-[17px] shrink-0" />
              <span className="hidden sm:inline text-xs font-medium whitespace-nowrap">
                {activeToolsLabel}
              </span>
            </button>
          </div>

          {/* Auto-Expanding Single-Line Textarea */}
          <div
            onClick={() => textareaRef.current?.focus()}
            className="flex-1 min-w-0 py-[8px] px-1 cursor-text flex items-center"
          >
            <textarea
              ref={textareaRef}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              enterKeyHint="send"
              aria-label="Prompt bar"
              placeholder={placeholderText}
              rows={1}
              style={{
                height: `${BASE_TEXTAREA_HEIGHT}px`,
                overflowY: isAtMaxHeight ? 'auto' : 'hidden',
              }}
              className="w-full min-h-[24px] max-h-[168px] bg-transparent text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] text-[16px] sm:text-[15px] leading-[24px] outline-none resize-none transition-[height] duration-150 ease-out"
            />
          </div>

          {/* Right Compact Controls: Voice Mode (desktop/tablet) + Mic + Send/Stop */}
          <div className="flex items-center gap-1 shrink-0">
            {onOpenLiveVoice && (
              <button
                type="button"
                onClick={onOpenLiveVoice}
                className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-full text-[#438BFF] dark:text-[#62D9FF] hover:bg-[var(--husk-surface-hover)] transition-colors shrink-0"
                title="Open Voice Mode (Live Voice & Camera)"
                aria-label="Open Voice Mode"
              >
                <AudioLines className="w-[18px] h-[18px]" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleVoice}
              className={`w-9 h-10 flex items-center justify-center rounded-full transition-colors shrink-0 ${
                isListening
                  ? 'bg-rose-500 text-white'
                  : 'text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] hover:bg-[var(--husk-surface-hover)]'
              }`}
              title={isListening ? 'Stop voice dictation' : 'Voice dictation'}
              aria-label={isListening ? 'Stop voice dictation' : 'Voice dictation'}
            >
              {isListening ? (
                <MicOff className="w-[18px] h-[18px]" />
              ) : (
                <Mic className="w-[18px] h-[18px]" />
              )}
            </button>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStopGeneration}
                className="w-10 h-10 flex items-center justify-center rounded-full bg-[var(--husk-text)] text-[var(--husk-bg)] hover:opacity-90 transition-opacity shrink-0"
                title="Stop response"
                aria-label="Stop response"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                className={`w-10 h-10 flex items-center justify-center rounded-full transition-[background-color,transform,opacity] duration-150 shrink-0 ${
                  canSend
                    ? 'husk-btn-primary cursor-pointer'
                    : 'bg-[var(--husk-surface-2)] border border-[var(--husk-border)] text-[var(--husk-text-muted)] cursor-not-allowed opacity-70'
                }`}
                title="Send message"
                aria-label="Send message"
              >
                <ArrowUp className="w-[18px] h-[18px] stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </form>

      <p className="hidden sm:flex items-center justify-center gap-1.5 text-[10.5px] text-[var(--husk-text-muted)] mt-1.5 select-none">
        <span>HUSKGENIX</span>
        <span aria-hidden="true">·</span>
        <span>{activeModelMeta.label}</span>
        {runMode !== 'chat' && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-[#2563EB] dark:text-[#62D9FF] font-medium">
              {runMode === 'research' ? 'Deep Research' : 'Agent Mode'}
            </span>
          </>
        )}
      </p>
    </div>
  );
};
