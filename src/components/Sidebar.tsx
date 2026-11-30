import React, { useState, useEffect } from 'react';
import { Conversation, AuthUser, AuthMode } from '../types';
import { RIO_GEMS } from '../utils/constants';
import { HuskyLogo } from './HuskyLogo';
import { getAvatarGradient } from './UserProfileModal';
import { StudioModuleTab } from './StudioSuiteModal';
import {
  Plus,
  MessageSquare,
  Pin,
  Trash2,
  Edit2,
  MoreVertical,
  Search,
  Settings,
  HelpCircle,
  Sparkles,
  ChevronRight,
  Code2,
  PenTool,
  Brain,
  BarChart3,
  PanelLeftClose,
  X,
  LogIn,
  UserPlus,
  LogOut,
  ShieldCheck,
  Gamepad2,
  User,
  AudioLines,
  Layers,
  FileDown,
  LayoutDashboard,
  Bot,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  conversations: Conversation[];
  activeChatId: string | null;
  onSelectChat: (id: string) => void;
  onNewChat: (gemId?: string) => void;
  onDeleteChat: (id: string) => void;
  onRenameChat: (id: string, newTitle: string) => void;
  onPinChat: (id: string) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onOpenGems: () => void;
  onOpenCreateApp: () => void;
  onOpenGameStudio?: () => void;
  onOpenStudio?: (tab: StudioModuleTab) => void;
  onOpenWorkspace?: () => void;
  runningTasksCount?: number;
  onOpenLiveVoice?: () => void;
  authUser?: AuthUser | null;
  onOpenProfile?: () => void;
  onOpenAuth?: (mode: AuthMode) => void;
  onSignOut?: () => void;
  onOpenMemoryVault?: () => void;
  onExportChatPdf?: (id: string) => void;
  onOpenAutonomousEngine?: () => void;
  isAutonomousRunning?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onToggle,
  conversations,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onRenameChat,
  onPinChat,
  onOpenSettings,
  onOpenHelp,
  onOpenGems,
  onOpenCreateApp,
  onOpenGameStudio,
  onOpenStudio,
  onOpenWorkspace,
  runningTasksCount = 0,
  onOpenLiveVoice,
  authUser,
  onOpenProfile,
  onOpenAuth,
  onSignOut,
  onOpenMemoryVault,
  onExportChatPdf,
  onOpenAutonomousEngine,
  isAutonomousRunning = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  useEffect(() => {
    if (!menuOpenId) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest?.('[data-chat-menu-root]')) {
        setMenuOpenId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpenId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpenId]);

  const query = searchQuery.trim().toLowerCase();

  const filtered = conversations.filter((c) => {
    if (!query) return true;
    const titleMatch = c.title.toLowerCase().includes(query);
    const contentMatch = c.messages.some(
      (m) => m.text && m.text.toLowerCase().includes(query)
    );
    return titleMatch || contentMatch;
  });

  const pinnedChats = filtered.filter((c) => c.isPinned);
  const recentChats = filtered.filter((c) => !c.isPinned);

  const getMatchSnippet = (conv: Conversation): string | null => {
    if (!query) return null;
    const matchingMsg = conv.messages.find(
      (m) => m.text && m.text.toLowerCase().includes(query)
    );
    if (!matchingMsg) return null;

    const fullText = matchingMsg.text;
    const idx = fullText.toLowerCase().indexOf(query);
    if (idx === -1) return null;

    const start = Math.max(0, idx - 20);
    const end = Math.min(fullText.length, idx + query.length + 30);
    let snippet = fullText.slice(start, end).replace(/\n+/g, ' ');
    if (start > 0) snippet = '...' + snippet;
    if (end < fullText.length) snippet = snippet + '...';
    return snippet;
  };

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditTitle(conv.title);
    setMenuOpenId(null);
  };

  const handleSaveRename = (id: string) => {
    if (editTitle.trim()) {
      onRenameChat(id, editTitle.trim());
    }
    setEditingId(null);
  };

  const getGemIcon = (id?: string) => {
    switch (id) {
      case 'rio-creator':
        return <Sparkles className="w-4 h-4 text-[#2563EB] dark:text-[#62D9FF]" />;
      case 'rio-coder':
        return <Code2 className="w-4 h-4 text-[#2563EB] dark:text-[#438BFF]" />;
      case 'rio-writer':
        return <PenTool className="w-4 h-4 text-[#2563EB] dark:text-[#62D9FF]" />;
      case 'rio-reasoner':
        return <Brain className="w-4 h-4 text-[#2563EB] dark:text-[#438BFF]" />;
      case 'rio-analyst':
        return <BarChart3 className="w-4 h-4 text-[#2563EB] dark:text-[#62D9FF]" />;
      default:
        return null;
    }
  };

  return (
    <>
      {/* Mobile backdrop with smooth fade */}
      <div
        onClick={onToggle}
        aria-hidden={!isOpen}
        className={`fixed inset-0 bg-black/60 z-30 md:hidden transition-opacity duration-200 ease-out ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      <aside
        aria-hidden={!isOpen}
        className={`fixed md:static inset-y-0 left-0 z-40 h-[100dvh] md:h-full w-[min(18rem,85vw)] bg-[var(--husk-sidebar)] border-r border-[var(--husk-border)] shrink-0 overflow-hidden transition-[transform,opacity,width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[transform,opacity] ${
          isOpen
            ? 'translate-x-0 md:w-72 opacity-100'
            : '-translate-x-full md:translate-x-0 md:w-0 opacity-0 pointer-events-none border-r-0'
        }`}
      >
        <div className="w-[min(18rem,85vw)] md:w-72 h-full flex flex-col shrink-0">
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3 shrink-0 min-w-0 border-b border-[var(--husk-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onToggle}
              className="p-2 rounded-lg hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] transition-colors shrink-0"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <HuskyLogo size={28} />
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-[var(--husk-text)] tracking-[0.04em] text-sm leading-tight truncate">
                  HUSKGENIX
                </span>
                <span className="text-[10px] text-[#2563EB] dark:text-[#62D9FF] font-semibold tracking-wide truncate">
                  Rio 9.0 · AI Core
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Primary Action & Feature Navigation */}
        <div className="px-3 pt-3 pb-2 space-y-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onNewChat()}
              className="husk-btn-primary flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.25]" />
              <span>New Chat</span>
            </button>
            {onOpenWorkspace && (
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="relative px-3 py-2.5 rounded-xl husk-btn-secondary text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                title="Open Live Workspace (Projects, Tasks & Knowledge Vault)"
              >
                <LayoutDashboard className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Live Workspace</span>
                {runningTasksCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#438BFF] text-white text-[9px] font-bold tabular-nums leading-none">
                    {runningTasksCount}
                  </span>
                )}
              </button>
            )}
          </div>

          <div className="space-y-1">
            {onOpenStudio && (
              <button
                type="button"
                onClick={() => onOpenStudio('coding')}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/40 text-xs font-semibold text-[var(--husk-text)] transition-colors"
                title="Open Creative Studio (Code, Writing, Preview, Terminal, Image, Video, Slides)"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Layers className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                  <span className="truncate">Creative Studio</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[var(--husk-text-muted)] shrink-0" />
              </button>
            )}

            {onOpenAutonomousEngine && (
              <button
                type="button"
                onClick={onOpenAutonomousEngine}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#438BFF]/10 hover:bg-[#438BFF]/18 border border-[#438BFF]/35 text-xs font-semibold text-[#2563EB] dark:text-[#62D9FF] transition-colors"
                title="Launch HUSKGENIX Autonomous Multi-Agent Development Engine (Rio 9.0 Orchestrator)"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Bot className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Autonomous Engine</span>
                </span>
                {isAutonomousRunning ? (
                  <span className="px-1.5 py-0.5 rounded bg-[#438BFF] text-white text-[9px] font-bold uppercase shrink-0">
                    Active
                  </span>
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 opacity-70 shrink-0" />
                )}
              </button>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onOpenCreateApp}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/35 text-[11px] font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] transition-colors truncate"
                title="Open Creative Studio · App Builder"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                <span className="truncate">App Builder</span>
              </button>
              {onOpenGameStudio && (
                <button
                  type="button"
                  onClick={onOpenGameStudio}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/35 text-[11px] font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] transition-colors truncate"
                  title="Open Creative Studio · Game Builder"
                >
                  <Gamepad2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                  <span className="truncate">Game Builder</span>
                </button>
              )}
              {onOpenMemoryVault && (
                <button
                  type="button"
                  onClick={onOpenMemoryVault}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/35 text-[11px] font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] transition-colors truncate"
                  title="Manage Smart Memory"
                >
                  <Brain className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                  <span className="truncate">Smart Memory</span>
                </button>
              )}
              {onOpenLiveVoice && (
                <button
                  type="button"
                  onClick={onOpenLiveVoice}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] hover:border-[#438BFF]/35 text-[11px] font-medium text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)] transition-colors truncate"
                  title="Open Voice Mode (Live Voice & Camera)"
                >
                  <AudioLines className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                  <span className="truncate">Voice Mode</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Search chats */}
        <div className="px-3 py-1.5 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-3 text-[var(--husk-text-muted)] pointer-events-none" />
            <input
              type="text"
              placeholder="Search chats..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--husk-surface)] text-xs text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] pl-8 pr-7 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 p-0.5 rounded text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]"
                title="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          {query && (
            <div className="flex items-center justify-between px-1 pt-1.5 text-[11px] text-[var(--husk-text-muted)]">
              <span>{filtered.length} {filtered.length === 1 ? 'chat' : 'chats'} found</span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[#2563EB] dark:text-[#62D9FF] hover:underline"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Scrollable conversation history & Gems */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2.5 py-2 space-y-4 text-xs">
          {!query && (
            <div>
              <div className="flex items-center justify-between px-2 pb-1 text-[var(--husk-text-muted)] font-medium">
                <span>RIO 9.0 Personas</span>
                <button
                  type="button"
                  onClick={onOpenGems}
                  className="hover:text-[#2563EB] dark:hover:text-[#62D9FF] transition-colors flex items-center gap-0.5 text-[11px]"
                >
                  <span>Explore</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
              <div className="space-y-0.5">
                {RIO_GEMS.slice(0, 4).map((gem) => (
                  <button
                    key={gem.id}
                    type="button"
                    onClick={() => onNewChat(gem.id)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface)] hover:text-[var(--husk-text)] transition-colors text-left min-w-0"
                  >
                    <div className="shrink-0 opacity-85">{getGemIcon(gem.id)}</div>
                    <span className="truncate font-medium">{gem.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {query && filtered.length === 0 && (
            <div className="px-3 py-6 text-[var(--husk-text-muted)] text-center space-y-2">
              <Search className="w-6 h-6 mx-auto opacity-40" />
              <p className="text-xs text-[var(--husk-text)] break-words">No chats matching &quot;{searchQuery}&quot;</p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-2 px-3 py-1 text-xs text-[#2563EB] dark:text-[#62D9FF] hover:underline"
              >
                Clear search
              </button>
            </div>
          )}

          {pinnedChats.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[var(--husk-text-muted)] font-medium flex items-center gap-1">
                <Pin className="w-3 h-3" />
                <span>Pinned</span>
              </div>
              <div className="space-y-0.5">
                {pinnedChats.map((conv) => renderChatItem(conv))}
              </div>
            </div>
          )}

          {recentChats.length > 0 && (
            <div>
              <div className="px-2 pb-1 text-[var(--husk-text-muted)] font-medium">
                <span>{query ? 'Matching Conversations' : 'Recent'}</span>
              </div>
              <div className="space-y-0.5">
                {recentChats.map((conv) => renderChatItem(conv))}
              </div>
            </div>
          )}

          {!query && conversations.length === 0 && (
            <div className="px-3 py-4 text-[var(--husk-text-muted)] text-center">
              <MessageSquare className="w-6 h-6 mx-auto mb-1 opacity-40" />
              <p>No conversations yet</p>
            </div>
          )}
        </div>

        {/* Bottom utility options */}
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-3 border-t border-[var(--husk-border)] space-y-1 shrink-0 text-xs text-[var(--husk-text-muted)]">
          {authUser ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] mb-1">
              <button
                type="button"
                onClick={onOpenProfile}
                className="flex items-center gap-2 min-w-0 flex-1 text-left group"
                title="Open User Profile"
              >
                <div
                  className={`w-7 h-7 rounded-full bg-gradient-to-tr ${getAvatarGradient(
                    authUser.avatarColor
                  )} text-white font-bold text-xs flex items-center justify-center shrink-0 ring-1 ring-[#438BFF]/45`}
                >
                  {authUser.avatarLetter}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-semibold text-[var(--husk-text)] group-hover:text-[#2563EB] dark:group-hover:text-[#62D9FF] truncate transition-colors">
                    <span className="truncate">{authUser.name}</span>
                    <ShieldCheck className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                  </div>
                  <div className="text-[10px] text-[var(--husk-text-muted)] truncate">{authUser.email}</div>
                </div>
              </button>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="p-1.5 rounded-lg hover:bg-[var(--husk-surface-hover)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] transition-colors shrink-0"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            onOpenAuth && (
              <div className="grid grid-cols-2 gap-1.5 pb-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('signin')}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-[var(--husk-surface)] hover:bg-[var(--husk-surface-hover)] border border-[var(--husk-border)] text-[var(--husk-text)] font-semibold transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="husk-btn-primary flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Sign Up</span>
                </button>
              </div>
            )
          )}

          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--husk-surface)] hover:text-[var(--husk-text)] transition-colors"
            >
              <User className="w-4 h-4 shrink-0" />
              <span>User Profile</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenHelp}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--husk-surface)] hover:text-[var(--husk-text)] transition-colors"
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span>Help &amp; FAQ</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--husk-surface)] hover:text-[var(--husk-text)] transition-colors"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </button>
        </div>
        </div>
      </aside>
    </>
  );

  function highlightMatch(text: string, q: string) {
    if (!q) return text;
    const lower = text.toLowerCase();
    const idx = lower.indexOf(q.toLowerCase());
    if (idx === -1) return text;
    const before = text.slice(0, idx);
    const match = text.slice(idx, idx + q.length);
    const after = text.slice(idx + q.length);
    return (
      <>
        {before}
        <mark className="bg-[#438BFF]/25 text-[#2563EB] dark:text-[#62D9FF] px-0.5 rounded font-semibold">{match}</mark>
        {after}
      </>
    );
  }

  function renderChatItem(conv: Conversation) {
    const isActive = conv.id === activeChatId;
    const isEditingThis = editingId === conv.id;
    const snippet = getMatchSnippet(conv);

    if (isEditingThis) {
      return (
        <div key={conv.id} className="p-1">
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onBlur={() => handleSaveRename(conv.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveRename(conv.id);
              if (e.key === 'Escape') setEditingId(null);
            }}
            autoFocus
            className="w-full bg-[var(--husk-surface)] text-xs text-[var(--husk-text)] px-2.5 py-1.5 rounded-lg border border-[#438BFF] outline-none"
          />
        </div>
      );
    }

    return (
      <div
        key={conv.id}
        className={`group relative rounded-xl px-2.5 py-2 transition-colors ${
          isActive
            ? 'bg-[var(--husk-surface)] border border-[var(--husk-border)] text-[var(--husk-text)] font-medium shadow-sm'
            : 'border border-transparent text-[var(--husk-text-secondary)] hover:bg-[var(--husk-surface)]/65 hover:text-[var(--husk-text)]'
        }`}
      >
        <div className="flex items-center justify-between gap-1 min-w-0">
          <button
            type="button"
            onClick={() => onSelectChat(conv.id)}
            className="flex-1 flex items-center gap-2.5 min-w-0 text-left overflow-hidden"
          >
            {isActive ? (
              <span className="w-1.5 h-1.5 rounded-full bg-[#438BFF] shadow-[0_0_8px_rgba(98,217,255,0.65)] shrink-0" />
            ) : conv.gemId ? (
              <span className="shrink-0">{getGemIcon(conv.gemId)}</span>
            ) : (
              <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-50" />
            )}
            <span className={`truncate text-xs ${isActive ? 'text-[var(--husk-text)]' : ''}`}>
              {highlightMatch(conv.title, query)}
            </span>
          </button>

          <div data-chat-menu-root className="relative shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpenId(menuOpenId === conv.id ? null : conv.id);
              }}
              className={`p-1 rounded-md text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] transition-opacity ${
                isActive || menuOpenId === conv.id
                  ? 'opacity-100'
                  : 'opacity-60 sm:opacity-0 group-hover:opacity-100'
              }`}
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>

            {menuOpenId === conv.id && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1 w-36 py-1 bg-[var(--husk-surface)] border border-[var(--husk-border)] rounded-xl shadow-xl z-30 text-xs text-[var(--husk-text)]"
              >
                <button
                  type="button"
                  onClick={() => {
                    onPinChat(conv.id);
                    setMenuOpenId(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--husk-surface-hover)] text-left"
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>{conv.isPinned ? 'Unpin' : 'Pin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => startRename(conv)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--husk-surface-hover)] text-left"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Rename</span>
                </button>
                {onExportChatPdf && conv.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onExportChatPdf(conv.id);
                      setMenuOpenId(null);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--husk-surface-hover)] text-left text-[#2563EB] dark:text-[#62D9FF]"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Export PDF</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onDeleteChat(conv.id);
                    setMenuOpenId(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--husk-surface-hover)] text-left text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {query && snippet && (
          <button
            type="button"
            onClick={() => onSelectChat(conv.id)}
            className="w-full text-left mt-1.5 pl-6 text-[11px] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] line-clamp-2 leading-relaxed break-words"
          >
            <span className="text-[#2563EB] dark:text-[#62D9FF] font-medium">Match: </span>
            <span>{highlightMatch(snippet, query)}</span>
          </button>
        )}
      </div>
    );
  }
};
