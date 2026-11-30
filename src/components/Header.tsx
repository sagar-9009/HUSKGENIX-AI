import React, { useState, useEffect, useRef } from 'react';
import { ModelType, UserProfile, RioGem, AuthUser, AuthMode } from '../types';
import { RioSparkle } from './RioSparkle';
import { getAvatarGradient } from './UserProfileModal';
import { StudioModuleTab } from './StudioSuiteModal';
import {
  Menu,
  ChevronDown,
  Sparkles,
  Sun,
  Moon,
  Zap,
  Brain,
  Download,
  Trash2,
  Check,
  Cpu,
  Sliders,
  Code2,
  Layout,
  LogIn,
  UserPlus,
  LogOut,
  ShieldCheck,
  Settings,
  Gamepad2,
  User,
  AudioLines,
  Layers,
  FileDown,
  LayoutDashboard,
  Copy,
} from 'lucide-react';

interface HeaderProps {
  onToggleSidebar: () => void;
  modelType: ModelType;
  onSelectModel: (type: ModelType) => void;
  activeGem?: RioGem | null;
  user: UserProfile;
  authUser?: AuthUser | null;
  onOpenAuth?: (mode: AuthMode) => void;
  onSignOut?: () => void;
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: (event?: React.MouseEvent<HTMLButtonElement>) => void;
  onClearAllChats: () => void;
  onExportAll: () => void;
  onOpenCreateApp?: () => void;
  onOpenGameStudio?: () => void;
  onOpenStudio?: (tab: StudioModuleTab) => void;
  onOpenWorkspace?: () => void;
  runningTasksCount?: number;
  onOpenLiveVoice?: () => void;
  onToggleAIStudioDrawer?: () => void;
  isAIStudioDrawerOpen?: boolean;
  onOpenGetCode?: () => void;
  layoutView?: 'workspace' | 'chat-focus';
  onToggleLayoutView?: () => void;
  canExportCurrentChat?: boolean;
  isExportingPdf?: boolean;
  onExportCurrentChatPdf?: () => void;
  onCopyCurrentChat?: () => Promise<void> | void;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleSidebar,
  modelType,
  onSelectModel,
  activeGem,
  user,
  authUser,
  onOpenAuth,
  onSignOut,
  onOpenProfile,
  onOpenSettings,
  theme,
  onToggleTheme,
  onClearAllChats,
  onExportAll,
  onOpenCreateApp,
  onOpenGameStudio,
  onOpenStudio,
  onOpenWorkspace,
  runningTasksCount = 0,
  onOpenLiveVoice,
  onToggleAIStudioDrawer,
  isAIStudioDrawerOpen,
  onOpenGetCode,
  layoutView = 'workspace',
  onToggleLayoutView,
  canExportCurrentChat = false,
  isExportingPdf = false,
  onExportCurrentChatPdf,
  onCopyCurrentChat,
}) => {
  const [showModelMenu, setShowModelMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [copiedChat, setCopiedChat] = useState(false);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  const handleCopyChatClick = async () => {
    if (onCopyCurrentChat) {
      await onCopyCurrentChat();
      setCopiedChat(true);
      setTimeout(() => setCopiedChat(false), 2000);
    }
  };

  useEffect(() => {
    if (!showModelMenu && !showUserMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (showModelMenu && modelMenuRef.current && !modelMenuRef.current.contains(target)) {
        setShowModelMenu(false);
      }
      if (showUserMenu && userMenuRef.current && !userMenuRef.current.contains(target)) {
        setShowUserMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowModelMenu(false);
        setShowUserMenu(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showModelMenu, showUserMenu]);

  const isStudioModel = modelType === 'husk9-studio';

  return (
    <header className="h-14 w-full max-w-full flex items-center justify-between gap-1.5 sm:gap-3 px-2 sm:px-4 border-b border-[var(--husk-border)] bg-[var(--husk-chat-bg)]/90 backdrop-blur-md z-20 shrink-0">
      {/* Zone 1: Sidebar Toggle & Model Picker */}
      <div className="flex items-center gap-1 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="h-9 w-9 inline-flex items-center justify-center rounded-xl hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] transition-colors shrink-0"
          title="Toggle sidebar"
          aria-label="Toggle sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Model Picker */}
        <div ref={modelMenuRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setShowUserMenu(false);
              setShowModelMenu(!showModelMenu);
            }}
            className="h-9 flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 rounded-xl hover:bg-[var(--husk-surface)] text-xs sm:text-sm font-medium text-[var(--husk-text)] transition-colors max-w-full"
            title="Switch AI model"
          >
            <span className="font-semibold truncate max-w-[105px] min-[380px]:max-w-[140px] sm:max-w-[230px]">
              {activeGem
                ? activeGem.name
                : modelType === 'rio-ultra'
                ? 'RIO 9.0 ULTRA'
                : isStudioModel
                ? 'Creative Studio'
                : modelType === 'rio-flash'
                ? 'RIO 9.0 Flash'
                : modelType === 'rio-thinking'
                ? 'RIO 9.0 Thinking'
                : 'Rio 1.0'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--husk-text-muted)] shrink-0" />
          </button>

          {showModelMenu && (
            <div
              className="absolute left-0 top-full mt-1.5 w-[min(21.5rem,calc(100vw-1.5rem))] max-h-[75dvh] overflow-y-auto overscroll-contain p-1.5 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl z-30"
            >
              <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold text-[var(--husk-text-muted)]">
                <span>HUSKGENIX Engines</span>
                <span className="text-[11px] text-[#2563EB] dark:text-[#62D9FF] font-medium">Rio 9.0</span>
              </div>

              {/* RIO 9.0 ULTRA */}
              <button
                type="button"
                onClick={() => {
                  onSelectModel('rio-ultra');
                  setShowModelMenu(false);
                }}
                className={`w-full flex items-start gap-3 p-2.5 rounded-xl text-left transition-colors ${
                  modelType === 'rio-ultra' && !activeGem
                    ? 'bg-[#438BFF]/14 border border-[#438BFF]/40 text-[var(--husk-text)]'
                    : 'text-[var(--husk-text)] hover:bg-[var(--husk-surface-2)]'
                }`}
              >
                <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#2563EB] dark:text-[#62D9FF] shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span className="truncate">RIO 9.0 ULTRA</span>
                    {modelType === 'rio-ultra' && !activeGem && (
                      <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                    Flagship engine for apps, 3D WebGL worlds, websites, and full-stack code
                  </p>
                </div>
              </button>

              {/* Creative Studio */}
              <button
                type="button"
                onClick={() => {
                  onSelectModel('husk9-studio');
                  setShowModelMenu(false);
                }}
                className={`w-full flex items-start gap-3 p-2.5 rounded-xl text-left transition-colors ${
                  isStudioModel && !activeGem
                    ? 'bg-[#438BFF]/14 border border-[#438BFF]/40 text-[var(--husk-text)]'
                    : 'text-[var(--husk-text)] hover:bg-[var(--husk-surface-2)]'
                }`}
              >
                <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#2563EB] dark:text-[#62D9FF] shrink-0 mt-0.5">
                  <Cpu className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span className="truncate">Creative Studio</span>
                    {isStudioModel && !activeGem && (
                      <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                    Developer workbench with parameter tuning, grounding, and code export
                  </p>
                </div>
              </button>

              {/* RIO 9.0 Flash */}
              <button
                type="button"
                onClick={() => {
                  onSelectModel('rio-flash');
                  setShowModelMenu(false);
                }}
                className={`w-full flex items-start gap-3 p-2.5 rounded-xl text-left transition-colors ${
                  modelType === 'rio-flash' && !activeGem
                    ? 'bg-[#438BFF]/14 border border-[#438BFF]/40 text-[var(--husk-text)]'
                    : 'text-[var(--husk-text)] hover:bg-[var(--husk-surface-2)]'
                }`}
              >
                <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#2563EB] dark:text-[#62D9FF] shrink-0 mt-0.5">
                  <Zap className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span className="truncate">RIO 9.0 Flash</span>
                    {modelType === 'rio-flash' && !activeGem && (
                      <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                    High-speed multimodal chat, vision, and everyday workflows
                  </p>
                </div>
              </button>

              {/* RIO 9.0 Thinking */}
              <button
                type="button"
                onClick={() => {
                  onSelectModel('rio-thinking');
                  setShowModelMenu(false);
                }}
                className={`w-full flex items-start gap-3 p-2.5 rounded-xl text-left transition-colors ${
                  modelType === 'rio-thinking' && !activeGem
                    ? 'bg-[#438BFF]/14 border border-[#438BFF]/40 text-[var(--husk-text)]'
                    : 'text-[var(--husk-text)] hover:bg-[var(--husk-surface-2)]'
                }`}
              >
                <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#2563EB] dark:text-[#62D9FF] shrink-0 mt-0.5">
                  <Brain className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span className="truncate">RIO 9.0 Thinking</span>
                    {modelType === 'rio-thinking' && !activeGem && (
                      <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                    Multi-step reasoning with expandable thought blocks
                  </p>
                </div>
              </button>

              {/* Rio 1.0 */}
              <button
                type="button"
                onClick={() => {
                  onSelectModel('rio-1.0');
                  setShowModelMenu(false);
                }}
                className={`w-full flex items-start gap-3 p-2.5 rounded-xl text-left transition-colors ${
                  modelType === 'rio-1.0' && !activeGem
                    ? 'bg-[#438BFF]/14 border border-[#438BFF]/40 text-[var(--husk-text)]'
                    : 'text-[var(--husk-text)] hover:bg-[var(--husk-surface-2)]'
                }`}
              >
                <div className="p-1.5 rounded-lg bg-[#438BFF]/15 text-[#2563EB] dark:text-[#62D9FF] shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span className="truncate">Rio 1.0</span>
                    {modelType === 'rio-1.0' && !activeGem && (
                      <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                    Classic snappy assistant · Native + Web Engine
                  </p>
                </div>
              </button>


            </div>
          )}
        </div>
      </div>

      {/* Zone 2: Clean Brand Wordmark */}
      <div className="hidden lg:flex items-center gap-2 select-none shrink-0">
        <RioSparkle size={22} />
        <span className="font-extrabold text-[var(--husk-text)] tracking-[0.06em] text-sm whitespace-nowrap drop-shadow-[0_0_12px_rgba(67,139,255,0.28)]">
          HUSKGENIX
        </span>
      </div>

      {/* Zone 3: Streamlined Primary Actions & Profile */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {onOpenWorkspace && (
          <button
            type="button"
            onClick={onOpenWorkspace}
            className="h-9 flex items-center gap-1.5 px-2 sm:px-3 rounded-xl husk-btn-secondary text-xs whitespace-nowrap shrink-0"
            title="Open Live Workspace (Projects, Tasks & Vault)"
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            <span className="hidden md:inline">Live Workspace</span>
            {runningTasksCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#438BFF] text-white text-[10px] font-bold tabular-nums leading-none">
                {runningTasksCount}
              </span>
            )}
          </button>
        )}

        {onOpenStudio && (
          <button
            type="button"
            onClick={() => onOpenStudio('coding')}
            className="h-9 flex items-center gap-1.5 px-2 sm:px-3 rounded-xl bg-[#438BFF]/12 hover:bg-[#438BFF]/20 border border-[#438BFF]/35 text-xs font-semibold text-[#2563EB] dark:text-[#62D9FF] whitespace-nowrap shrink-0 transition-colors"
            title="Open Creative Studio"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">Creative Studio</span>
          </button>
        )}

        {onOpenLiveVoice && (
          <button
            type="button"
            onClick={onOpenLiveVoice}
            className="hidden sm:flex h-9 items-center gap-1.5 px-2.5 sm:px-3 rounded-xl husk-btn-secondary text-xs whitespace-nowrap shrink-0"
            title="Open Voice Mode (Live Voice & Camera)"
          >
            <AudioLines className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            <span className="hidden lg:inline">Voice Mode</span>
          </button>
        )}

        {onToggleAIStudioDrawer && (
          <button
            type="button"
            onClick={onToggleAIStudioDrawer}
            className={`hidden sm:inline-flex h-9 items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isAIStudioDrawerOpen
                ? 'husk-btn-primary border-transparent'
                : 'husk-btn-secondary'
            }`}
            title="Toggle Creative Studio Parameters"
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Parameters</span>
          </button>
        )}

        {onCopyCurrentChat && canExportCurrentChat && (
          <button
            type="button"
            onClick={handleCopyChatClick}
            className="hidden sm:inline-flex h-9 items-center gap-1.5 px-2.5 rounded-xl husk-btn-secondary text-xs whitespace-nowrap shrink-0"
            title="Copy entire conversation to clipboard"
          >
            {copiedChat ? (
              <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            )}
            <span className="hidden xl:inline">{copiedChat ? 'Copied Chat' : 'Copy Chat'}</span>
          </button>
        )}

        {onExportCurrentChatPdf && canExportCurrentChat && (
          <button
            type="button"
            onClick={onExportCurrentChatPdf}
            disabled={isExportingPdf}
            className="hidden sm:inline-flex h-9 items-center gap-1.5 px-2.5 rounded-xl husk-btn-secondary text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
            title="Export current conversation as PDF"
          >
            <FileDown className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            <span className="hidden xl:inline">{isExportingPdf ? 'Exporting...' : 'Export PDF'}</span>
          </button>
        )}

        {/* Theme toggle */}
        <button
          type="button"
          onClick={(e) => onToggleTheme(e)}
          className="h-9 w-9 inline-flex items-center justify-center rounded-xl hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] transition-[transform,background-color,color] duration-200 active:scale-90 shrink-0"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
          aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
        >
          <span className="relative flex items-center justify-center w-4 h-4">
            <Sun
              className={`w-4 h-4 absolute transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                theme === 'dark'
                  ? 'opacity-100 rotate-0 scale-100 text-[#62D9FF]'
                  : 'opacity-0 rotate-90 scale-50'
              }`}
            />
            <Moon
              className={`w-4 h-4 absolute transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                theme === 'light'
                  ? 'opacity-100 rotate-0 scale-100 text-[#2563EB]'
                  : 'opacity-0 -rotate-90 scale-50'
              }`}
            />
          </span>
        </button>

        {/* Compact Sign In button when signed out */}
        {!authUser && onOpenAuth && (
          <button
            type="button"
            onClick={() => onOpenAuth('signin')}
            className="hidden sm:inline-flex h-9 items-center gap-1.5 px-3 rounded-xl husk-btn-primary text-xs whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>Sign In</span>
          </button>
        )}

        {/* User Profile & Tools Menu */}
        <div ref={userMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowModelMenu(false);
              setShowUserMenu(!showUserMenu);
            }}
            className={`relative w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold transition-transform hover:scale-105 bg-gradient-to-tr ${getAvatarGradient(
              (authUser || user).avatarColor
            )} ${authUser ? 'ring-2 ring-[#438BFF]/55' : ''}`}
            title={authUser ? `${authUser.name} (${authUser.email})` : 'Account & Tools menu'}
            aria-label="Account and tools menu"
          >
            {(authUser || user).avatarLetter}
          </button>

          {showUserMenu && (
            <div
              className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-1.5rem))] max-h-[75dvh] overflow-y-auto overscroll-contain p-3 rounded-2xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl z-30"
              onClick={() => setShowUserMenu(false)}
            >
              <button
                type="button"
                onClick={onOpenProfile}
                className="w-full flex items-center gap-3 pb-3 border-b border-[var(--husk-border)] text-left group"
              >
                <div
                  className={`w-10 h-10 rounded-full bg-gradient-to-tr ${getAvatarGradient(
                    (authUser || user).avatarColor
                  )} flex items-center justify-center text-white text-sm font-bold shrink-0`}
                >
                  {(authUser || user).avatarLetter}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-[var(--husk-text)] group-hover:text-[#438BFF] dark:group-hover:text-[#62D9FF] truncate transition-colors">
                      {authUser ? authUser.name : `${user.name} (Guest)`}
                    </span>
                    {authUser && (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                    )}
                  </div>
                  <div className="text-xs text-[var(--husk-text-muted)] truncate">
                    {authUser ? authUser.email : 'View profile or sign in'}
                  </div>
                </div>
              </button>

              <div className="py-2 text-xs space-y-1">
                {!authUser && onOpenAuth && (
                  <div className="grid grid-cols-2 gap-1.5 pb-2 mb-1 border-b border-[var(--husk-border)]">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signin')}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl husk-btn-secondary font-semibold"
                    >
                      <LogIn className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      <span>Sign In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl husk-btn-primary"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Sign Up</span>
                    </button>
                  </div>
                )}

                <div className="px-2 py-1 text-[var(--husk-text-muted)] flex items-center justify-between">
                  <span>Plan</span>
                  <span className="font-semibold text-[#2563EB] dark:text-[#62D9FF]">{(authUser || user).tier}</span>
                </div>

                {onOpenProfile && (
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left"
                  >
                    <User className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span>My Profile</span>
                  </button>
                )}

                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left"
                  >
                    <Settings className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span>Settings</span>
                  </button>
                )}

                {(onOpenCreateApp || onOpenGameStudio || onOpenLiveVoice || onOpenGetCode || onToggleAIStudioDrawer || onToggleLayoutView) && (
                  <div className="pt-1 mt-1 border-t border-[var(--husk-border)] space-y-1">
                    {onOpenLiveVoice && (
                      <button
                        type="button"
                        onClick={onOpenLiveVoice}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left sm:hidden"
                      >
                        <AudioLines className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Voice Mode</span>
                      </button>
                    )}

                    {onOpenCreateApp && (
                      <button
                        type="button"
                        onClick={onOpenCreateApp}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Creative Studio · App Builder</span>
                      </button>
                    )}

                    {onOpenGameStudio && (
                      <button
                        type="button"
                        onClick={onOpenGameStudio}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left"
                      >
                        <Gamepad2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Creative Studio · Game Builder</span>
                      </button>
                    )}

                    {onToggleAIStudioDrawer && (
                      <button
                        type="button"
                        onClick={onToggleAIStudioDrawer}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left sm:hidden"
                      >
                        <Sliders className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Creative Studio · Parameters</span>
                      </button>
                    )}

                    {onOpenGetCode && (
                      <button
                        type="button"
                        onClick={onOpenGetCode}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>Export API Code</span>
                      </button>
                    )}

                    {onToggleLayoutView && (
                      <button
                        type="button"
                        onClick={onToggleLayoutView}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left"
                      >
                        <Layout className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                        <span>{layoutView === 'chat-focus' ? 'Dock Sidebar Left' : 'Dock Sidebar Right'}</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-1 mt-1 border-t border-[var(--husk-border)] space-y-1">
                  {onCopyCurrentChat && (
                    <button
                      type="button"
                      onClick={handleCopyChatClick}
                      disabled={!canExportCurrentChat}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left disabled:opacity-40 disabled:pointer-events-none"
                    >
                      {copiedChat ? (
                        <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      )}
                      <span>{copiedChat ? 'Copied Conversation' : 'Copy Current Chat'}</span>
                    </button>
                  )}

                  {onExportCurrentChatPdf && (
                    <button
                      type="button"
                      onClick={onExportCurrentChatPdf}
                      disabled={!canExportCurrentChat || isExportingPdf}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      <span>{isExportingPdf ? 'Exporting PDF...' : 'Export Current Chat (PDF)'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onExportAll}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface-2)] hover:text-[var(--husk-text)] transition-colors text-left"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export All Chats (JSON)</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClearAllChats}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors text-left"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Chat History</span>
                  </button>
                </div>

                {authUser && onSignOut && (
                  <div className="pt-1 mt-1 border-t border-[var(--husk-border)]">
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[var(--husk-text)] hover:bg-[var(--husk-surface-2)] transition-colors text-left font-medium"
                    >
                      <LogOut className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
