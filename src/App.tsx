import React, { useState, useEffect, useRef, useCallback } from 'react';
import { flushSync } from 'react-dom';
import {
  Conversation,
  ChatMessage as ChatMessageType,
  ModelType,
  UserProfile,
  ImageAttachment,
  RioGem,
  GroundingSource,
  AuthUser,
  AuthMode,
  VoiceSettings,
  LiveTranscriptTurn,
  ChatRunMode,
  AgentContribution,
  BackgroundTask,
  BackgroundTaskType,
  LanguagePreference,
  UsageStats,
  WorkspaceProject,
  WorkspaceStateSnapshot,
  ProjectFile,
  LongTermMemoryItem,
  ChatErrorCategory,
  WebSearchMode,
  SearchProviderPref,
  WebSearchStatus,
  ProjectBuildStatus,
  ProjectVerificationReport,
} from './types';
import {
  loadConversations,
  saveConversations,
  loadActiveChatId,
  saveActiveChatId,
  loadUserProfile,
  saveUserProfile,
  loadTheme,
  saveTheme,
  loadVoiceSettings,
  saveVoiceSettings,
} from './utils/storage';
import { SpeechPlayer } from './utils/speech';
import { RIO_GEMS } from './utils/constants';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { WelcomeView } from './components/WelcomeView';
import { ChatMessage, StudioLaunchCodePayload } from './components/ChatMessage';
import { ChatInput } from './components/ChatInput';
import { SettingsModal } from './components/SettingsModal';
import { GemsModal } from './components/GemsModal';
import { HelpModal } from './components/HelpModal';
import { CreateNewAppModal } from './components/CreateNewAppModal';
import { AIStudioDrawer } from './components/AIStudioDrawer';
import { GetCodeModal } from './components/GetCodeModal';
import { AuthModal } from './components/AuthModal';
import { GameStudioModal } from './components/GameStudioModal';
import { UserProfileModal } from './components/UserProfileModal';
import { LiveVoiceModal } from './components/LiveVoiceModal';
import { MemoryVaultModal } from './components/MemoryVaultModal';
import { StudioSuiteModal, StudioModuleTab } from './components/StudioSuiteModal';
import { WorkspaceDashboardModal, WorkspaceTab } from './components/WorkspaceDashboardModal';
import { AutonomousEngineModal } from './components/AutonomousEngineModal';
import { SplashScreen } from './components/SplashScreen';
import { ThemeTransitionOverlay, ThemeTransitionEffect } from './components/ThemeTransitionOverlay';
import { inferLanguageFromFileName, sanitizeWorkspaceFileName } from './utils/projectBundler';
import {
  loadMemories,
  saveMemories,
  loadMemoryEnabled,
  saveMemoryEnabled,
  formatMemoriesForPrompt,
} from './utils/memoryStorage';
import {
  DEFAULT_EXTENSIONS,
  DEFAULT_PROJECTS,
  collectAllowedExtensionTools,
  cancelBackgroundTask,
  deleteBackgroundTask,
  enqueueBackgroundTask,
  fetchBackgroundTasks,
  fetchUsageStats,
  fetchWorkspaceState,
  formatKnowledgeForPrompt,
  getWorkspaceClientId,
  loadWorkspaceSnapshot,
  saveWebSourceToWorkspace,
  syncWorkspaceState,
} from './utils/workspaceStorage';
import { exportConversationToPdf } from './utils/pdfExport';
import { AIStudioConfig } from './types';
import {
  ToastHost,
  ToastMessage,
  copyTextResilient,
  formatConversationForCopy,
} from './utils/clipboard';

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    const savedId = loadActiveChatId();
    if (!savedId) return null;
    const loaded = loadConversations();
    return loaded.some((c) => c.id === savedId) ? savedId : null;
  });
  const [modelType, setModelType] = useState<ModelType>('rio-flash');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success', detail?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone, detail }]);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleCopyActiveConversation = useCallback(async () => {
    const active = conversations.find((c) => c.id === activeChatId);
    if (!active || active.messages.length === 0) {
      showToast('No messages in active conversation to copy', 'info');
      return;
    }
    const formatted = formatConversationForCopy(active);
    const ok = await copyTextResilient(formatted);
    if (ok) {
      showToast(
        `Copied entire conversation (${active.messages.length} messages) to clipboard`,
        'success'
      );
    } else {
      showToast('Failed to copy conversation to clipboard', 'error');
    }
  }, [conversations, activeChatId, showToast]);
  const [user, setUser] = useState<UserProfile>(() => loadUserProfile());
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [themeTransitionFx, setThemeTransitionFx] = useState<ThemeTransitionEffect | null>(null);
  const themeTransitionTimerRef = useRef<number | null>(null);
  const activeViewTransitionRef = useRef<{ skipTransition?: () => void } | null>(null);

  const closeSidebarOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let wasDesktop = window.innerWidth >= 768;
    const handleResize = () => {
      const isDesktop = window.innerWidth >= 768;
      if (wasDesktop && !isDesktop) {
        setIsSidebarOpen(false);
      }
      wasDesktop = isDesktop;
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  const [layoutView, setLayoutView] = useState<'workspace' | 'chat-focus'>(() => {
    return (localStorage.getItem('husk9_layout_view') as 'workspace' | 'chat-focus') || 'workspace';
  });

  useEffect(() => {
    localStorage.setItem('husk9_layout_view', layoutView);
  }, [layoutView]);
  const [customInstruction, setCustomInstruction] = useState<string>(() => {
    return localStorage.getItem('husk9_rio_custom_instruction') || '';
  });

  // Authentication state held strictly in React memory (never persisted to localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);
  const serverChatsReadyRef = useRef(false);
  const hasUserMutatedChatsRef = useRef(false);

  // Modals & Panels
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showGems, setShowGems] = useState(false);
  const [showCreateAppModal, setShowCreateAppModal] = useState(false);
  const [showGameStudio, setShowGameStudio] = useState(false);
  const [showLiveVoice, setShowLiveVoice] = useState(false);
  const [showMemoryVault, setShowMemoryVault] = useState(false);
  const [studioModalTab, setStudioModalTab] = useState<StudioModuleTab | null>(null);
  const [studioInitialFile, setStudioInitialFile] = useState<{ projectId: string; file: ProjectFile } | null>(null);
  const [studioInitialCodePayload, setStudioInitialCodePayload] = useState<StudioLaunchCodePayload | null>(null);
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [workspaceInitialTab, setWorkspaceInitialTab] = useState<WorkspaceTab>('overview');
  const [showAutonomousEngine, setShowAutonomousEngine] = useState(false);
  const [autonomousInitialPrompt, setAutonomousInitialPrompt] = useState('');
  const [isAutonomousRunning, setIsAutonomousRunning] = useState(false);
  const [showGetCodeModal, setShowGetCodeModal] = useState(false);
  const [isAIStudioDrawerOpen, setIsAIStudioDrawerOpen] = useState(false);
  const [activeGem, setActiveGem] = useState<RioGem | null>(null);

  // RIO 9.0 Ecosystem State
  const [runMode, setRunMode] = useState<ChatRunMode>('chat');
  const [memoriesList, setMemoriesList] = useState<LongTermMemoryItem[]>(() => loadMemories());
  const [workspaceState, setWorkspaceState] = useState<WorkspaceStateSnapshot>(() => ({
    ...loadWorkspaceSnapshot(),
    memoryEnabled: loadMemoryEnabled(),
  }));
  const [tasks, setTasks] = useState<BackgroundTask[]>([]);
  const [usageStats, setUsageStats] = useState<UsageStats | null>(null);
  const [modifyNotice, setModifyNotice] = useState<string | null>(null);
  const workspaceReadyRef = useRef(false);

  const updateWorkspaceState = (updater: (prev: WorkspaceStateSnapshot) => WorkspaceStateSnapshot) => {
    setWorkspaceState((prev) => ({
      ...updater(prev),
      updatedAt: Date.now(),
    }));
  };

  const refreshTasks = async () => {
    const list = await fetchBackgroundTasks(authToken);
    setTasks(list);
  };

  const refreshUsage = async () => {
    const stats = await fetchUsageStats(authToken);
    if (stats) setUsageStats(stats);
  };

  // Voice & Loud Speak preferences (default: Orion attractive male voice)
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => loadVoiceSettings());
  const voiceSettingsRef = useRef<VoiceSettings>(voiceSettings);
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState(false);

  useEffect(() => {
    voiceSettingsRef.current = voiceSettings;
    saveVoiceSettings(voiceSettings);
    SpeechPlayer.setPreferences(voiceSettings.voiceId, voiceSettings.loudBoost);
  }, [voiceSettings]);

  useEffect(() => {
    SpeechPlayer.setAuthToken(authToken);
  }, [authToken]);

  useEffect(() => {
    return SpeechPlayer.subscribe((status) => {
      setIsVoiceSpeaking(status === 'playing' || status === 'loading');
    });
  }, []);

  const handleUpdateVoiceSettings = (patch: Partial<VoiceSettings>) => {
    setVoiceSettings((prev) => ({ ...prev, ...patch }));
  };

  // HUSKGENIX Creative Studio parameters state
  const [aiStudioConfig, setAiStudioConfig] = useState<AIStudioConfig>(() => {
    return {
      temperature: 1.0,
      topP: 0.95,
      maxOutputTokens: 8192,
      systemInstruction: 'You are HUSKGENIX, powered by Rio 9.0 and Creative Studio. Provide complete, verified, production-ready code, games, research, and applications.',
      responseMimeType: 'text/plain',
      thinkingBudget: 0,
      safetyThreshold: 'BLOCK_NONE',
      enableWebSearch: false,
      enableCodeExecution: false,
      stopSequences: [],
      fewShotExamples: [],
      jsonSchemaPreset: 'none',
    };
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const generationSeqRef = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const shouldAutoScrollRef = useRef(true);

  // Sync theme
  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
      try {
        activeViewTransitionRef.current?.skipTransition?.();
      } catch {
        // Ignore
      }
      activeViewTransitionRef.current = null;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('husk-theme-transitioning');
      }
    };
  }, []);

  const handleToggleTheme = (event?: React.MouseEvent<HTMLButtonElement>) => {
    const nextTheme: 'dark' | 'light' = theme === 'dark' ? 'light' : 'dark';

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      setTheme(nextTheme);
      return;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setTheme(nextTheme);
      saveTheme(nextTheme);
      return;
    }

    const rect = event?.currentTarget?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth * 0.85;
    const y = rect ? rect.top + rect.height / 2 : 28;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const rootEl = document.documentElement;
    rootEl.style.setProperty('--theme-reveal-x', `${Math.round(x)}px`);
    rootEl.style.setProperty('--theme-reveal-y', `${Math.round(y)}px`);
    rootEl.style.setProperty('--theme-reveal-r', `${Math.ceil(maxRadius)}px`);

    if (themeTransitionTimerRef.current !== null) {
      window.clearTimeout(themeTransitionTimerRef.current);
      themeTransitionTimerRef.current = null;
    }

    // Cancel any in-flight View Transition cleanly so rapid clicks never jam or stall
    if (activeViewTransitionRef.current) {
      try {
        activeViewTransitionRef.current.skipTransition?.();
      } catch {
        // Ignore skip error
      }
      activeViewTransitionRef.current = null;
    }

    const fxPayload: ThemeTransitionEffect = {
      id: Date.now(),
      targetTheme: nextTheme,
      x,
      y,
      radius: maxRadius,
    };

    const cleanupTransitionFx = () => {
      rootEl.classList.remove('husk-theme-transitioning');
      setThemeTransitionFx(null);
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
        themeTransitionTimerRef.current = null;
      }
      activeViewTransitionRef.current = null;
    };

    const docWithVT = document as Document & {
      startViewTransition?: (callback: () => void) => {
        finished: Promise<void>;
        skipTransition?: () => void;
      };
    };

    if (typeof docWithVT.startViewTransition === 'function') {
      // Do NOT mix CSS element transitions inside a View Transition snapshot (causes frame drops & ghost states)
      rootEl.classList.remove('husk-theme-transitioning');
      try {
        const vt = docWithVT.startViewTransition(() => {
          saveTheme(nextTheme);
          flushSync(() => {
            setTheme(nextTheme);
            setThemeTransitionFx(fxPayload);
          });
        });
        activeViewTransitionRef.current = vt;
        vt.finished
          .catch(() => {})
          .finally(() => {
            if (activeViewTransitionRef.current === vt) {
              cleanupTransitionFx();
            }
          });
        themeTransitionTimerRef.current = window.setTimeout(cleanupTransitionFx, 560);
        return;
      } catch {
        // Fall through cleanly to CSS transition fallback
      }
    }

    rootEl.classList.add('husk-theme-transitioning');
    saveTheme(nextTheme);
    setTheme(nextTheme);
    setThemeTransitionFx(fxPayload);
    themeTransitionTimerRef.current = window.setTimeout(cleanupTransitionFx, 500);
  };

  // Sync conversations: debounced to prevent main-thread lag during active streaming
  useEffect(() => {
    if (isGenerating) return;

    if (!authToken) {
      const timer = setTimeout(() => {
        saveConversations(conversations);
      }, 350);
      return () => clearTimeout(timer);
    }

    if (!serverChatsReadyRef.current) return;

    const timer = setTimeout(() => {
      fetch('/api/auth/chats', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        credentials: 'same-origin',
        body: JSON.stringify({ conversations }),
      }).catch(() => {});
    }, 500);

    return () => clearTimeout(timer);
  }, [conversations, authToken, isGenerating]);

  // Hydrate RIO 9.0 Ecosystem Workspace State, Background Tasks & Usage Telemetry
  useEffect(() => {
    let cancelled = false;
    workspaceReadyRef.current = false;
    (async () => {
      const [remoteState, remoteTasks, remoteUsage] = await Promise.all([
        fetchWorkspaceState(authToken),
        fetchBackgroundTasks(authToken),
        fetchUsageStats(authToken),
      ]);
      if (cancelled) return;

      if (remoteState) {
        const mergedExtensions =
          remoteState.extensions && remoteState.extensions.length > 0
            ? remoteState.extensions
            : DEFAULT_EXTENSIONS;
        const mergedProjects =
          remoteState.projects && remoteState.projects.length > 0
            ? remoteState.projects
            : DEFAULT_PROJECTS;
        const nextState: WorkspaceStateSnapshot = {
          ...remoteState,
          extensions: mergedExtensions,
          projects: mergedProjects,
        };
        setWorkspaceState(nextState);
        saveMemoryEnabled(nextState.memoryEnabled);
        if (Array.isArray(remoteState.memories) && remoteState.memories.length > 0) {
          setMemoriesList(remoteState.memories);
          saveMemories(remoteState.memories);
        }
      }
      setTasks(remoteTasks);
      if (remoteUsage) setUsageStats(remoteUsage);
      workspaceReadyRef.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, [authToken]);

  // Debounced persistence of workspaceState to backend + localStorage cache
  useEffect(() => {
    if (!workspaceReadyRef.current) return;
    const timer = setTimeout(() => {
      void syncWorkspaceState(workspaceState, authToken);
    }, 450);
    return () => clearTimeout(timer);
  }, [workspaceState, authToken]);

  // Poll active background tasks while queued/running or dashboard is open
  const activeTasksCount = tasks.filter(
    (t) => t.status === 'queued' || t.status === 'running'
  ).length;

  useEffect(() => {
    if (activeTasksCount === 0 && !showWorkspace) return;
    const interval = setInterval(() => {
      void fetchBackgroundTasks(authToken).then(setTasks);
      void fetchUsageStats(authToken).then((u) => {
        if (u) setUsageStats(u);
      });
    }, 2500);
    return () => clearInterval(interval);
  }, [activeTasksCount, showWorkspace, authToken]);

  // Restore server session cleanly on initial mount (via HttpOnly session cookie -> React memory token)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'same-origin',
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!data?.user || !data?.token || cancelled) return;

        const restoredUser = data.user as AuthUser;
        setAuthToken(data.token);
        setAuthUser(restoredUser);
        setUser({
          name: restoredUser.name,
          email: restoredUser.email,
          avatarLetter: restoredUser.avatarLetter,
          tier: restoredUser.tier,
          roleTitle: restoredUser.roleTitle,
          bio: restoredUser.bio,
          location: restoredUser.location,
          avatarColor: restoredUser.avatarColor,
          preferredModel: restoredUser.preferredModel,
        });
        if (restoredUser.preferredModel) {
          setModelType(restoredUser.preferredModel);
        }

        const chatsRes = await fetch('/api/auth/chats', {
          headers: { Authorization: `Bearer ${data.token}` },
          credentials: 'same-origin',
        });
        if (chatsRes.ok && !cancelled) {
          const chatsData = await chatsRes.json();
          if (Array.isArray(chatsData.conversations)) {
            if (hasUserMutatedChatsRef.current) {
              setConversations((prev) => {
                const existingIds = new Set(prev.map((c) => c.id));
                const missingRemote = (chatsData.conversations as Conversation[]).filter(
                  (c) => !existingIds.has(c.id)
                );
                return [...prev, ...missingRemote];
              });
            } else {
              setConversations(chatsData.conversations);
              setActiveChatId(chatsData.conversations[0]?.id || null);
            }
          }
        }
        serverChatsReadyRef.current = true;
      } catch {
        // Guest session remains active
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync activeChatId & reset scroll anchor on conversation switch
  useEffect(() => {
    saveActiveChatId(activeChatId);
    shouldAutoScrollRef.current = true;
    if (activeChatId) {
      const current = conversations.find((c) => c.id === activeChatId);
      if (current && current.gemId) {
        const found = RIO_GEMS.find((g) => g.id === current.gemId) || null;
        setActiveGem(found);
      } else {
        setActiveGem(null);
      }
      requestAnimationFrame(() => {
        const el = scrollContainerRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      });
    }
  }, [activeChatId]);

  const handleMainScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 96;
  };

  // URL query parameter handler
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);

    const urlModel = params.get('model');
    if (urlModel === 'husk9-studio' || urlModel === 'studio') {
      setModelType('husk9-studio');
    } else if (urlModel && ['rio-ultra', 'rio-flash', 'rio-thinking', 'rio-1.0'].includes(urlModel)) {
      setModelType(urlModel as ModelType);
    }

    // Custom gem parameter (e.g. ?gem=rio-creator)
    const urlGem = params.get('gem');
    if (urlGem) {
      const found = RIO_GEMS.find((g) => g.id === urlGem);
      if (found) setActiveGem(found);
    }

    // Direct app studio launch (e.g. ?create=true)
    if (params.get('create') === 'true' || params.get('studio') === 'true') {
      setShowCreateAppModal(true);
    }



    // Preloaded prompt trigger (e.g. ?prompt=...)
    const urlPrompt = params.get('prompt') || params.get('q');
    if (urlPrompt && urlPrompt.trim()) {
      const t = setTimeout(() => {
        handleSendMessage(urlPrompt.trim());
      }, 400);
      return () => clearTimeout(t);
    }
  }, []);

  // Current active conversation
  const activeConversation = conversations.find((c) => c.id === activeChatId) || null;

  // Auth handlers
  const handleAuthSuccess = async (token: string, signedInUser: AuthUser, mode: AuthMode) => {
    serverChatsReadyRef.current = false;
    setAuthToken(token);
    setAuthUser(signedInUser);
    setUser({
      name: signedInUser.name,
      email: signedInUser.email,
      avatarLetter: signedInUser.avatarLetter,
      tier: signedInUser.tier,
      roleTitle: signedInUser.roleTitle,
      bio: signedInUser.bio,
      location: signedInUser.location,
      avatarColor: signedInUser.avatarColor,
      preferredModel: signedInUser.preferredModel,
    });
    if (signedInUser.preferredModel) {
      setModelType(signedInUser.preferredModel);
    }

    try {
      if (mode === 'signup') {
        // Persist any guest chats started before signup to the newly created account
        if (conversations.length > 0) {
          await fetch('/api/auth/chats', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              Authorization: `Bearer ${token}`,
            },
            credentials: 'same-origin',
            body: JSON.stringify({ conversations }),
          });
        }
      } else {
        const res = await fetch('/api/auth/chats', {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'same-origin',
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.conversations)) {
            setConversations(data.conversations);
            setActiveChatId(data.conversations[0]?.id || null);
          }
        }
      }
    } catch {
      // Keep UI responsive even if initial chat sync fails
    } finally {
      serverChatsReadyRef.current = true;
    }
  };

  const handleSaveProfile = async (
    patch: Partial<UserProfile>
  ): Promise<{ ok: boolean; error?: string }> => {
    const nextUser: UserProfile = {
      ...user,
      ...patch,
      avatarLetter: (
        (patch.name || user.name).trim()[0] ||
        user.avatarLetter ||
        'H'
      ).toUpperCase(),
    };
    setUser(nextUser);
    if (patch.preferredModel) {
      setModelType(patch.preferredModel);
    }

    if (authToken && authUser) {
      try {
        const res = await fetch('/api/auth/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          },
          credentials: 'same-origin',
          body: JSON.stringify(patch),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Failed to save profile' };
        }
        if (data.user) {
          setAuthUser(data.user as AuthUser);
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while saving profile' };
      }
    } else {
      saveUserProfile(nextUser);
      return { ok: true };
    }
  };

  const handleSignOut = async () => {
    const tokenToRevoke = authToken;
    serverChatsReadyRef.current = false;
    setAuthToken(null);
    setAuthUser(null);
    setUser(loadUserProfile());
    const guestChats = loadConversations();
    setConversations(guestChats);
    setActiveChatId(guestChats[0]?.id || null);
    setActiveGem(null);

    fetch('/api/auth/signout', {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(tokenToRevoke ? { Authorization: `Bearer ${tokenToRevoke}` } : {}),
      },
      credentials: 'same-origin',
    }).catch(() => {});
  };

  // New Chat
  const handleNewChat = (gemId?: string) => {
    hasUserMutatedChatsRef.current = true;
    generationSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);

    if (gemId) {
      const gem = RIO_GEMS.find((g) => g.id === gemId) || null;
      setActiveGem(gem);
    } else {
      setActiveGem(null);
    }

    setActiveChatId(null);
    closeSidebarOnMobile();
  };

  // Launch New App Creation Studio (Real Project Execution Agent)
  const handleCreateApp = (
    appName: string,
    prompt: string,
    kind: 'app' | 'game' | 'code' = 'app'
  ) => {
    hasUserMutatedChatsRef.current = true;
    generationSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setModelType('rio-ultra');
    setActiveGem(null);
    closeSidebarOnMobile();
    void handleBuildProjectAgent(prompt, undefined, kind, true, appName);
  };

  // Select Chat
  const handleSelectChat = (id: string) => {
    setActiveChatId(id);
    const conv = conversations.find((c) => c.id === id);
    if (conv?.gemId) {
      const gem = RIO_GEMS.find((g) => g.id === conv.gemId) || null;
      setActiveGem(gem);
    } else {
      setActiveGem(null);
    }
    closeSidebarOnMobile();
  };

  // Delete Chat
  const handleDeleteChat = (id: string) => {
    hasUserMutatedChatsRef.current = true;
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeChatId === id) {
      generationSeqRef.current += 1;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      setIsGenerating(false);
      setActiveChatId(null);
      setActiveGem(null);
    }
  };

  // Rename Chat
  const handleRenameChat = (id: string, newTitle: string) => {
    hasUserMutatedChatsRef.current = true;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: newTitle, updatedAt: Date.now() } : c))
    );
  };

  // Pin / Unpin Chat
  const handlePinChat = (id: string) => {
    hasUserMutatedChatsRef.current = true;
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isPinned: !c.isPinned } : c))
    );
  };

  // Send Message (supports Chat, Deep Research, Multi-Agent & Multimodal attachments)
  const handleSendMessage = async (
    text: string,
    images: ImageAttachment[] = [],
    requestedRunMode?: ChatRunMode,
    retryContext?: {
      conversationId: string;
      userMsgId: string;
      failedRioMsgId: string;
      priorHistory: ChatMessageType[];
    }
  ) => {
    const cleanText = text.trim();
    if (isGenerating || (!cleanText && images.length === 0)) return false;

    hasUserMutatedChatsRef.current = true;
    const mySeq = ++generationSeqRef.current;

    const activeMode: ChatRunMode = requestedRunMode ?? runMode;
    let targetConvId = retryContext?.conversationId ?? activeChatId;
    let isFirstMessage = false;

    const rioMsgId = `msg-${Date.now()}-rio`;
    const rioMsg: ChatMessageType = {
      id: rioMsgId,
      role: 'model',
      text: '',
      timestamp: Date.now(),
      modelUsed: modelType,
      runMode: activeMode,
      isStreaming: true,
    };

    if (retryContext) {
      // Replace only the failed RIO bubble without duplicating the user message
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id === retryContext.conversationId) {
            return {
              ...c,
              updatedAt: Date.now(),
              messages: c.messages.map((m) => (m.id === retryContext.failedRioMsgId ? rioMsg : m)),
            };
          }
          return c;
        })
      );
    } else {
      const userMsg: ChatMessageType = {
        id: `msg-${Date.now()}-user`,
        role: 'user',
        text: cleanText,
        images: images.length > 0 ? images : undefined,
        timestamp: Date.now(),
        runMode: activeMode,
      };

      const existingTargetConv = targetConvId
        ? conversations.find((c) => c.id === targetConvId)
        : undefined;

      // Create a new conversation if none is active OR activeChatId is orphaned
      if (!targetConvId || !existingTargetConv) {
        const newId = `chat-${Date.now()}`;
        const newConv: Conversation = {
          id: newId,
          title: cleanText ? cleanText.slice(0, 30) : 'New chat',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: [userMsg, rioMsg],
          gemId: activeGem?.id,
        };

        targetConvId = newId;
        isFirstMessage = true;
        setConversations((prev) => [newConv, ...prev]);
        setActiveChatId(newId);
      } else {
        if (existingTargetConv.messages.length === 0) {
          isFirstMessage = true;
        }
        // Append to existing conversation (with fallback prepend if absent during concurrent updates)
        setConversations((prev) => {
          const hasTarget = prev.some((c) => c.id === targetConvId);
          if (!hasTarget) {
            const recoveredConv: Conversation = {
              id: targetConvId as string,
              title: cleanText ? cleanText.slice(0, 30) : 'New chat',
              createdAt: Date.now(),
              updatedAt: Date.now(),
              messages: [userMsg, rioMsg],
              gemId: activeGem?.id,
            };
            return [recoveredConv, ...prev];
          }
          return prev.map((c) => {
            if (c.id === targetConvId) {
              return {
                ...c,
                title:
                  c.messages.length === 0 && cleanText ? cleanText.slice(0, 30) : c.title,
                updatedAt: Date.now(),
                messages: [...c.messages, userMsg, rioMsg],
              };
            }
            return c;
          });
        });
      }
    }

    shouldAutoScrollRef.current = true;
    setIsGenerating(true);
    requestAnimationFrame(() => {
      const el = scrollContainerRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    let rafId: number | null = null;
    let flushTimerId: number | null = null;

    try {
      // Gather previous valid non-error messages for context
      const currentConv = conversations.find((c) => c.id === targetConvId);
      const historySource = retryContext
        ? retryContext.priorHistory
        : currentConv
        ? currentConv.messages
        : [];
      const history = historySource.filter(
        (m) =>
          !m.isError &&
          ((typeof m.text === 'string' && m.text.trim().length > 0) ||
            (Array.isArray(m.images) && m.images.length > 0))
      );

      const outgoingMessages = [
        ...history.map((m) => ({
          role: m.role,
          text: m.text,
          images: m.images?.map((att) => ({
            data: att.data,
            mimeType: att.mimeType,
            name: att.name,
            kind: att.kind,
            textContent: att.textContent,
          })),
        })),
        {
          role: 'user' as const,
          text: cleanText,
          images: images.map((att) => ({
            data: att.data,
            mimeType: att.mimeType,
            name: att.name,
            kind: att.kind,
            textContent: att.textContent,
          })),
        },
      ];

      const memoryContext = formatMemoriesForPrompt(memoriesList, workspaceState.memoryEnabled);
      const knowledgeContext = formatKnowledgeForPrompt(
        workspaceState.knowledgeVault,
        cleanText,
        workspaceState.extensions
      );
      const { permissions: extensionPermissions, systemAddons: extensionAddons } =
        collectAllowedExtensionTools(workspaceState.extensions);

      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Husk9-Workspace-Id': getWorkspaceClientId(),
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      };

      const webSearchMode: WebSearchMode = workspaceState.webSearchMode || 'auto';
      const searchProviderPref: SearchProviderPref = workspaceState.searchProviderPref || 'auto';
      const activeProjectId = workspaceState.activeProjectId || undefined;

      let endpoint = '/api/rio/chat';
      let requestBody: any = {
        messages: outgoingMessages,
        modelType,
        gemPersona: activeGem?.persona || 'default',
        customSystemInstruction:
          (aiStudioConfig.systemInstruction || customInstruction || '') + memoryContext,
        aiStudioConfig,
        languagePref: workspaceState.languagePref,
        knowledgeContext,
        extensionPermissions,
        extensionAddons,
        selfCheckEnabled: workspaceState.selfCheckEnabled,
        webSearchMode,
        searchProviderPref,
        projectId: activeProjectId,
      };

      if (activeMode === 'research') {
        endpoint = '/api/rio/research';
        requestBody = {
          query: cleanText || 'Analyze attached document and find supporting web sources.',
          languagePref: workspaceState.languagePref,
          knowledgeContext,
          memoryContext,
          webSearchMode,
          searchProviderPref,
          projectId: activeProjectId,
          extensionPermissions,
        };
      } else if (activeMode === 'multi-agent') {
        endpoint = '/api/rio/multi-agent';
        requestBody = {
          prompt: cleanText || 'Collaborate on the attached media context.',
          languagePref: workspaceState.languagePref,
          knowledgeContext,
          memoryContext,
          webSearchMode,
          searchProviderPref,
          projectId: activeProjectId,
          extensionPermissions,
          enableWebSearch: webSearchMode !== 'off' && extensionPermissions.includes('web_search'),
        };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: reqHeaders,
        signal: abortController.signal,
        body: JSON.stringify(requestBody),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const httpErr: any = new Error(errJson.error || `Server responded with HTTP ${res.status}`);
        httpErr.errorCategory = errJson.errorCategory || (res.status >= 500 ? 'server' : 'availability');
        httpErr.errorDetail = errJson.errorDetail;
        httpErr.retryable = typeof errJson.retryable === 'boolean' ? errJson.retryable : res.status >= 500;
        throw httpErr;
      }

      const contentType = res.headers.get('content-type') || '';
      let accumulatedText = '';
      let accumulatedSources: GroundingSource[] = [];
      let accumulatedQueries: string[] = [];
      let accumulatedAgentSteps: AgentContribution[] = [];
      let verifiedSummary: string | undefined;
      let routedModel: string | undefined;
      let routedProvider: string | undefined;
      let fallbackUsed: boolean | undefined;
      let accumulatedSearchStatus: WebSearchStatus | undefined;
      let streamErrorMsg = '';
      let streamErrorCategory: ChatErrorCategory | undefined;
      let streamErrorDetail: string | undefined;
      let streamErrorRetryable = true;

      if (contentType.includes('application/json')) {
        const json = await res.json().catch(() => ({}));
        if (json?.error) {
          const jsonErr: any = new Error(json.error);
          jsonErr.errorCategory = json.errorCategory || 'server';
          jsonErr.errorDetail = json.errorDetail;
          jsonErr.retryable = typeof json.retryable === 'boolean' ? json.retryable : true;
          throw jsonErr;
        }
        if (typeof json?.text === 'string') {
          accumulatedText = json.text;
        }
      } else {
        const reader = res.body?.getReader();
        const decoder = new TextDecoder('utf-8');

        const parseSseLine = (rawLine: string): { changed: boolean; done: boolean } => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return { changed: false, done: false };
          const dataStr = trimmed.slice(5).trim();
          if (dataStr === '[DONE]') {
            return { changed: false, done: true };
          }

          let changed = false;
          try {
            const parsed = JSON.parse(dataStr);

            if (parsed.error) {
              streamErrorMsg = parsed.error;
              streamErrorCategory = parsed.errorCategory || 'server';
              streamErrorDetail = parsed.errorDetail;
              streamErrorRetryable =
                typeof parsed.retryable === 'boolean' ? parsed.retryable : true;
              changed = true;
            } else if (parsed.text) {
              accumulatedText += parsed.text;
              changed = true;
            }

            if (parsed.agentStep && parsed.agentStep.agentId) {
              const incomingStep = parsed.agentStep as AgentContribution;
              const existingIdx = accumulatedAgentSteps.findIndex(
                (s) => s.agentId === incomingStep.agentId
              );
              if (existingIdx >= 0) {
                accumulatedAgentSteps[existingIdx] = incomingStep;
              } else {
                accumulatedAgentSteps.push(incomingStep);
              }
              changed = true;
            }

            if (typeof parsed.verifiedSummary === 'string' && parsed.verifiedSummary) {
              verifiedSummary = parsed.verifiedSummary;
              changed = true;
            }
            if (typeof parsed.routedModel === 'string' && parsed.routedModel) {
              routedModel = parsed.routedModel;
              changed = true;
            }
            if (typeof parsed.routedProvider === 'string' && parsed.routedProvider) {
              routedProvider = parsed.routedProvider;
              changed = true;
            }
            if (typeof parsed.fallbackUsed === 'boolean') {
              fallbackUsed = parsed.fallbackUsed;
              changed = true;
            }
            if (parsed.searchStatus && typeof parsed.searchStatus === 'object') {
              accumulatedSearchStatus = parsed.searchStatus as WebSearchStatus;
              changed = true;
            }

            if (Array.isArray(parsed.groundingSources) && parsed.groundingSources.length > 0) {
              const seen = new Set(accumulatedSources.map((s) => s.uri));
              for (const src of parsed.groundingSources) {
                if (src.uri && !seen.has(src.uri)) {
                  accumulatedSources.push(src);
                  seen.add(src.uri);
                  changed = true;
                }
              }
            }

            if (Array.isArray(parsed.searchQueries) && parsed.searchQueries.length > 0) {
              for (const q of parsed.searchQueries) {
                if (q && !accumulatedQueries.includes(q)) {
                  accumulatedQueries.push(q);
                  changed = true;
                }
              }
            }
          } catch {
            // Ignore transient stream formatting
          }
          return { changed, done: false };
        };

        if (reader) {
          let buffer = '';
          let streamDone = false;

          let lastFlushAt = 0;
          const STREAM_FLUSH_INTERVAL_MS = 42;

          const flushStreamToState = () => {
            rafId = null;
            flushTimerId = null;
            lastFlushAt = performance.now();
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id === targetConvId) {
                  return {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === rioMsgId
                        ? {
                            ...m,
                            text: accumulatedText,
                            agentSteps:
                              accumulatedAgentSteps.length > 0
                                ? [...accumulatedAgentSteps]
                                : m.agentSteps,
                            verifiedSummary: verifiedSummary ?? m.verifiedSummary,
                            routedModel: routedModel ?? m.routedModel,
                            routedProvider: routedProvider ?? m.routedProvider,
                            fallbackUsed: fallbackUsed ?? m.fallbackUsed,
                            searchStatus: accumulatedSearchStatus ?? m.searchStatus,
                            groundingSources:
                              accumulatedSources.length > 0 ? [...accumulatedSources] : m.groundingSources,
                            searchQueries:
                              accumulatedQueries.length > 0 ? [...accumulatedQueries] : m.searchQueries,
                          }
                        : m
                    ),
                  };
                }
                return c;
              })
            );
            if (shouldAutoScrollRef.current) {
              const el = scrollContainerRef.current;
              if (el) el.scrollTop = el.scrollHeight;
            }
          };

          const scheduleStreamFlush = () => {
            if (rafId !== null || flushTimerId !== null) return;
            const elapsed = performance.now() - lastFlushAt;
            if (elapsed >= STREAM_FLUSH_INTERVAL_MS) {
              rafId = requestAnimationFrame(flushStreamToState);
            } else {
              flushTimerId = window.setTimeout(() => {
                flushTimerId = null;
                if (rafId === null) {
                  rafId = requestAnimationFrame(flushStreamToState);
                }
              }, Math.max(8, STREAM_FLUSH_INTERVAL_MS - elapsed));
            }
          };

          while (!streamDone) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            let stateChanged = false;
            for (const line of lines) {
              const resLine = parseSseLine(line);
              if (resLine.changed) stateChanged = true;
              if (resLine.done) {
                streamDone = true;
                break;
              }
            }

            if (stateChanged) {
              scheduleStreamFlush();
            }
          }

          buffer += decoder.decode();
          if (!streamDone && buffer.trim()) {
            for (const line of buffer.split('\n')) {
              parseSseLine(line);
            }
          }
        }
      }

      if (flushTimerId !== null) {
        window.clearTimeout(flushTimerId);
        flushTimerId = null;
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      const emptyResponseWithoutError =
        !streamErrorMsg && !accumulatedText.trim() && accumulatedAgentSteps.length === 0;
      const isErrorTurn = Boolean(streamErrorMsg) || emptyResponseWithoutError;
      const finalText = accumulatedText.trim()
        ? accumulatedText
        : streamErrorMsg ||
          'No response was returned by the AI model. Please retry or switch models.';

      // Mark streaming as completed with honest success or classified error state
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id === targetConvId) {
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === rioMsgId
                  ? {
                      ...m,
                      text: finalText,
                      isStreaming: false,
                      isError: isErrorTurn || undefined,
                      errorCategory: isErrorTurn
                        ? streamErrorCategory || 'server'
                        : undefined,
                      errorDetail: isErrorTurn
                        ? streamErrorDetail || (accumulatedText.trim() ? streamErrorMsg : undefined)
                        : undefined,
                      retryable: isErrorTurn ? streamErrorRetryable : undefined,
                      agentSteps:
                        accumulatedAgentSteps.length > 0
                          ? [...accumulatedAgentSteps]
                          : m.agentSteps,
                      verifiedSummary: verifiedSummary ?? m.verifiedSummary,
                      routedModel: routedModel ?? m.routedModel,
                      routedProvider: routedProvider ?? m.routedProvider,
                      fallbackUsed: fallbackUsed ?? m.fallbackUsed,
                      searchStatus: accumulatedSearchStatus ?? m.searchStatus,
                      groundingSources:
                        accumulatedSources.length > 0 ? accumulatedSources : m.groundingSources,
                      searchQueries:
                        accumulatedQueries.length > 0 ? accumulatedQueries : m.searchQueries,
                    }
                  : m
              ),
            };
          }
          return c;
        })
      );

      if (shouldAutoScrollRef.current) {
        requestAnimationFrame(() => {
          const el = scrollContainerRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
      }

      // Loud Speak auto-read only on non-error completed responses
      const latestVoice = voiceSettingsRef.current;
      if (latestVoice.loudSpeakAuto && !isErrorTurn && accumulatedText.trim()) {
        SpeechPlayer.play(accumulatedText, undefined, {
          voiceId: latestVoice.voiceId,
          loudBoost: latestVoice.loudBoost,
          messageId: rioMsgId,
        });
      }

      // If this was the first message and succeeded, generate a smart concise title
      if (isFirstMessage && !isErrorTurn && cleanText) {
        fetch('/api/rio/generate-title', {
          method: 'POST',
          credentials: 'same-origin',
          headers: reqHeaders,
          body: JSON.stringify({ prompt: cleanText }),
        })
          .then((r) => r.json())
          .then((data) => {
            if (data.title) {
              setConversations((prev) =>
                prev.map((c) => (c.id === targetConvId ? { ...c, title: data.title } : c))
              );
            }
          })
          .catch(() => {});
      }
      return !isErrorTurn;
    } catch (err: any) {
      if (flushTimerId !== null) {
        window.clearTimeout(flushTimerId);
        flushTimerId = null;
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (err?.name === 'AbortError') {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id === targetConvId) {
              return {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === rioMsgId ? { ...m, isStreaming: false } : m
                ),
              };
            }
            return c;
          })
        );
      } else {
        console.error('Error generating response:', err);
        const category: ChatErrorCategory =
          err?.errorCategory || (err instanceof TypeError ? 'network' : 'server');
        const messageText =
          err?.message || 'Unable to reach RIO 9.0 ULTRA. Please check your connection and try again.';

        setConversations((prev) =>
          prev.map((c) => {
            if (c.id === targetConvId) {
              return {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === rioMsgId
                    ? {
                        ...m,
                        text: m.text || messageText,
                        isStreaming: false,
                        isError: true,
                        errorCategory: category,
                        errorDetail: err?.errorDetail || err?.message,
                        retryable: typeof err?.retryable === 'boolean' ? err.retryable : true,
                      }
                    : m
                ),
              };
            }
            return c;
          })
        );
      }
      return false;
    } finally {
      if (generationSeqRef.current === mySeq) {
        setIsGenerating(false);
        abortControllerRef.current = null;
      }
    }
  };

  // Stop Generation
  const handleStopGeneration = () => {
    generationSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
  };

  // Retry failed or specific AI response cleanly without duplicating user prompt
  const handleRetryMessage = (targetRioMsgId?: string) => {
    if (!activeConversation || activeConversation.messages.length === 0) return;
    const msgs = activeConversation.messages;
    const targetIdx = targetRioMsgId
      ? msgs.findIndex((m) => m.id === targetRioMsgId)
      : msgs.length - 1;
    if (targetIdx < 0) return;

    let userIdx = -1;
    for (let i = targetIdx - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) return;

    const userMsg = msgs[userIdx];
    const priorHistory = msgs.slice(0, userIdx);
    const failedRioMsg = msgs[targetIdx].role === 'model' ? msgs[targetIdx] : undefined;

    if (failedRioMsg) {
      void handleSendMessage(userMsg.text, userMsg.images || [], userMsg.runMode, {
        conversationId: activeConversation.id,
        userMsgId: userMsg.id,
        failedRioMsgId: failedRioMsg.id,
        priorHistory,
      });
    } else {
      void handleSendMessage(userMsg.text, userMsg.images || [], userMsg.runMode);
    }
  };

  // Regenerate Response
  const handleRegenerate = (targetRioMsgId?: string) => {
    handleRetryMessage(targetRioMsgId);
  };

  // Edit Message
  const handleEditMessage = (newText: string) => {
    handleSendMessage(newText, []);
  };

  // Modify Response Style
  const handleModifyResponse = async (
    messageId: string,
    style: 'shorter' | 'longer' | 'simpler' | 'casual' | 'professional'
  ) => {
    if (!activeConversation) return;
    const targetMsg = activeConversation.messages.find((m) => m.id === messageId);
    if (!targetMsg || !targetMsg.text) return;
    setModifyNotice(null);

    try {
      const res = await fetch('/api/rio/modify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ content: targetMsg.text, style }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error || !data?.modifiedText) {
        setModifyNotice(
          data?.error || 'Could not rewrite response right now. Check your active model connection.'
        );
        return;
      }
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id === activeConversation.id) {
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === messageId ? { ...m, text: data.modifiedText } : m
              ),
            };
          }
          return c;
        })
      );
    } catch (e: any) {
      console.error('Failed to modify response', e);
      setModifyNotice(e?.message || 'Network error while modifying response.');
    }
  };

  // Clear all chats
  const handleClearAllChats = () => {
    if (confirm('Are you sure you want to delete all HUSKGENIX chat history? This cannot be undone.')) {
      hasUserMutatedChatsRef.current = true;
      generationSeqRef.current += 1;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      setIsGenerating(false);
      setConversations([]);
      setActiveChatId(null);
      setActiveGem(null);
    }
  };

  // Export all chats
  const handleExportAll = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(conversations, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `husk9-rio-chats-${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Export conversation as PDF
  const handleExportConversationPdf = async (conv: Conversation | null | undefined) => {
    if (!conv || conv.messages.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportConversationToPdf(conv, user);
    } catch (err) {
      console.error('Failed to export PDF:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Token telemetry calculation
  const currentConv = conversations.find((c) => c.id === activeChatId);
  const inputTokens = currentConv
    ? Math.round(
        currentConv.messages
          .filter((m) => m.role === 'user')
          .reduce((acc, m) => acc + (m.text?.length || 0), 0) / 4
      )
    : 0;
  const outputTokens = currentConv
    ? Math.round(
        currentConv.messages
          .filter((m) => m.role === 'model')
          .reduce((acc, m) => acc + (m.text?.length || 0), 0) / 4
      )
    : 0;
  const tokenCount = {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
  };

  // Ecosystem Helpers (Background Tasks, Knowledge Vault, Project Files, Backup/Restore)
  const handleInsertGeneratedChat = (title: string, markdownContent: string) => {
    const newId = `chat-${Date.now()}`;
    const now = Date.now();
    const newConv: Conversation = {
      id: newId,
      title: title || 'RIO 9.0 ULTRA Deliverable',
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: `msg-${now}-user`,
          role: 'user',
          text: title,
          timestamp: now,
        },
        {
          id: `msg-${now}-rio`,
          role: 'model',
          text: markdownContent,
          timestamp: now + 1,
          modelUsed: 'rio-ultra',
        },
      ],
    };
    setConversations((prev) => [newConv, ...prev]);
    setActiveChatId(newId);
  };

  const handleEnqueueBackgroundTask = async (text: string, mode: ChatRunMode) => {
    const clean = text.trim();
    if (!clean) return;
    const taskType: BackgroundTaskType =
      mode === 'multi-agent' ? 'multi-agent' : mode === 'research' ? 'research' : 'code';
    const knowledgeContext = formatKnowledgeForPrompt(
      workspaceState.knowledgeVault,
      clean,
      workspaceState.extensions
    );
    const { permissions: extensionPermissions } = collectAllowedExtensionTools(
      workspaceState.extensions
    );
    const created = await enqueueBackgroundTask(
      {
        title: clean.slice(0, 64),
        prompt: clean,
        type: taskType,
        languagePref: workspaceState.languagePref,
        knowledgeContext,
        webSearchMode: workspaceState.webSearchMode || 'auto',
        projectId: workspaceState.activeProjectId || undefined,
        extensionPermissions,
      },
      authToken
    );
    if (created) {
      setTasks((prev) => [created, ...prev]);
      setWorkspaceInitialTab('tasks');
      setShowWorkspace(true);
    }
  };

  const handleCancelTask = async (id: string) => {
    await cancelBackgroundTask(id, authToken);
    await refreshTasks();
  };

  const handleDeleteTask = async (id: string) => {
    await deleteBackgroundTask(id, authToken);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleSaveToVault = (title: string, content: string, tags: string[] = ['rio-9']) => {
    const cleanContent = content.trim();
    if (!cleanContent) return;
    updateWorkspaceState((prev) => ({
      ...prev,
      knowledgeVault: [
        {
          id: `know-${Date.now()}`,
          title: title.trim() || 'Saved Knowledge Note',
          content: cleanContent,
          tags,
          source: 'Chat Capture',
          updatedAt: Date.now(),
        },
        ...prev.knowledgeVault,
      ],
    }));
  };

  const handleUpsertProject = (project: WorkspaceProject, makeActive = true) => {
    updateWorkspaceState((prev) => {
      const idx = prev.projects.findIndex((p) => p.id === project.id);
      const nextProjects =
        idx >= 0
          ? prev.projects.map((p, i) => (i === idx ? project : p))
          : [project, ...prev.projects];
      return {
        ...prev,
        projects: nextProjects,
        activeProjectId: makeActive ? project.id : prev.activeProjectId,
      };
    });
  };

  const handleUpdateProjectVerification = useCallback(
    (projectId: string, status: ProjectBuildStatus, report: ProjectVerificationReport) => {
      if (!projectId) return;
      updateWorkspaceState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? { ...p, buildStatus: status, verificationReport: report, updatedAt: Date.now() }
            : p
        ),
      }));
      const honestBadge =
        status === 'Verified'
          ? 'Static, sandbox & Live Preview runtime checks passed'
          : status === 'Failed'
          ? 'Verification failed — inspect diagnostics'
          : status === 'Testing'
          ? 'Running Live Preview runtime tests...'
          : status === 'Running'
          ? 'Running in Live Preview...'
          : status === 'Runtime Pending'
          ? 'Files Created · Static & Node VM checks passed · Runtime Pending'
          : status;
      setConversations((prev) =>
        prev.map((c) => {
          const hasMatch = c.messages.some((m) => m.builtProjectId === projectId);
          if (!hasMatch) return c;
          return {
            ...c,
            messages: c.messages.map((m) =>
              m.builtProjectId === projectId
                ? {
                    ...m,
                    projectBuildStatus: status,
                    verificationReport: report,
                    verifiedSummary: honestBadge,
                  }
                : m
            ),
          };
        })
      );
    },
    []
  );

  const handleRenameProjectFile = (projectId: string, fileId: string, newName: string) => {
    const cleanName = sanitizeWorkspaceFileName(newName, '');
    if (!cleanName) return;
    const nextLang = inferLanguageFromFileName(cleanName);
    const now = Date.now();
    updateWorkspaceState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              updatedAt: now,
              files: p.files.map((f) =>
                f.id === fileId
                  ? { ...f, name: cleanName, language: nextLang, updatedAt: now }
                  : f
              ),
            }
          : p
      ),
    }));
  };

  const handleDeleteProjectFile = (projectId: string, fileId: string) => {
    const now = Date.now();
    updateWorkspaceState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              updatedAt: now,
              files: p.files.filter((f) => f.id !== fileId),
            }
          : p
      ),
    }));
  };

  const handleBuildProjectAgent = async (
    rawPrompt: string,
    existingProjectId?: string,
    kindOverride: 'app' | 'game' | 'code' = 'app',
    autoOpenPreview = false,
    customProjectName?: string
  ) => {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt || isGenerating) return;

    hasUserMutatedChatsRef.current = true;
    const mySeq = ++generationSeqRef.current;

    const now = Date.now();
    const userMsg: ChatMessageType = {
      id: `msg-${now}-user`,
      role: 'user',
      text: `Build Project: ${cleanPrompt}`,
      timestamp: now,
      runMode: 'multi-agent',
    };
    const rioMsgId = `msg-${now + 1}-rio`;
    const rioMsg: ChatMessageType = {
      id: rioMsgId,
      role: 'model',
      text: 'RIO 9.0 ULTRA Project Agent initialized. Designing file architecture, writing code, and running sandbox checks...',
      timestamp: now + 1,
      modelUsed: 'rio-ultra',
      runMode: 'multi-agent',
      isStreaming: true,
      terminalLogs: [],
    };

    let targetConvId = activeChatId;
    const existingTargetConv = targetConvId
      ? conversations.find((c) => c.id === targetConvId)
      : undefined;
    if (!targetConvId || !existingTargetConv) {
      targetConvId = `chat-${now}`;
      const newConv: Conversation = {
        id: targetConvId,
        title: (customProjectName || cleanPrompt).slice(0, 32),
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, rioMsg],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveChatId(targetConvId);
    } else {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? { ...c, updatedAt: now, messages: [...c.messages, userMsg, rioMsg] }
            : c
        )
      );
    }

    shouldAutoScrollRef.current = true;
    setIsGenerating(true);
    const abortCtrl = new AbortController();
    abortControllerRef.current = abortCtrl;

    try {
      const existingProj = existingProjectId
        ? workspaceState.projects.find((p) => p.id === existingProjectId)
        : undefined;
      const knowledgeContext = formatKnowledgeForPrompt(
        workspaceState.knowledgeVault,
        cleanPrompt,
        workspaceState.extensions
      );

      const res = await fetch('/api/rio/build-project', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        signal: abortCtrl.signal,
        body: JSON.stringify({
          prompt: cleanPrompt,
          projectId: existingProjectId || undefined,
          projectName: customProjectName || existingProj?.name || undefined,
          projectKind: kindOverride,
          existingFiles: existingProj?.files || [],
          languagePref: workspaceState.languagePref,
          knowledgeContext,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Project build failed (HTTP ${res.status})`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder('utf-8');
      let agentSteps: AgentContribution[] = [];
      let terminalLogs: NonNullable<ChatMessageType['terminalLogs']> = [];
      let latestProject: WorkspaceProject | null = null;
      let summaryText = '';
      let hasFinalReportText = false;
      let projectBuildStatus: ProjectBuildStatus = 'Planning';
      let verificationReport: ProjectVerificationReport | undefined;
      let verifiedSummary: string | undefined;
      let routedModel: string | undefined;
      let routedProvider: string | undefined;
      let fallbackUsed: boolean | undefined;
      let streamError = '';

      const patchRioMessage = (isDone: boolean) => {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== targetConvId) return c;
            return {
              ...c,
              updatedAt: Date.now(),
              messages: c.messages.map((m) => {
                if (m.id !== rioMsgId) return m;
                return {
                  ...m,
                  text: summaryText || (streamError ? streamError : m.text),
                  isStreaming: !isDone,
                  isError: isDone && Boolean(streamError) ? true : undefined,
                  agentSteps: agentSteps.length > 0 ? [...agentSteps] : m.agentSteps,
                  terminalLogs: terminalLogs.length > 0 ? [...terminalLogs] : m.terminalLogs,
                  builtProjectId: latestProject?.id ?? m.builtProjectId,
                  builtProjectName: latestProject?.name ?? m.builtProjectName,
                  builtFileNames: latestProject
                    ? latestProject.files.map((f) => f.name)
                    : m.builtFileNames,
                  projectBuildStatus: streamError ? 'Failed' : projectBuildStatus,
                  verificationReport: verificationReport ?? m.verificationReport,
                  verifiedSummary: verifiedSummary ?? m.verifiedSummary,
                  routedModel: routedModel ?? m.routedModel,
                  routedProvider: routedProvider ?? m.routedProvider,
                  fallbackUsed: fallbackUsed ?? m.fallbackUsed,
                };
              }),
            };
          })
        );
      };

      if (reader) {
        let buffer = '';
        let dirty = false;
        const processBuildSseLine = (rawLine: string): boolean => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) return false;
          const payloadStr = trimmed.slice(5).trim();
          if (!payloadStr || payloadStr === '[DONE]') return payloadStr === '[DONE]';
          let parsed: any = null;
          try {
            parsed = JSON.parse(payloadStr);
          } catch {
            return false;
          }
          if (parsed.projectStatus) {
            projectBuildStatus = parsed.projectStatus as ProjectBuildStatus;
            dirty = true;
          }
          if (parsed.verificationReport) {
            verificationReport = parsed.verificationReport as ProjectVerificationReport;
            dirty = true;
          }
          if (parsed.agentStep?.agentId) {
            const step = parsed.agentStep as AgentContribution;
            const idx = agentSteps.findIndex((s) => s.agentId === step.agentId);
            if (idx >= 0) agentSteps[idx] = step;
            else agentSteps.push(step);
            dirty = true;
          }
          if (parsed.terminalLine?.text) {
            terminalLogs.push({
              kind: parsed.terminalLine.kind || 'output',
              text: String(parsed.terminalLine.text),
            });
            dirty = true;
          }
          if (parsed.statusText && !hasFinalReportText) {
            summaryText = parsed.statusText;
            dirty = true;
          }
          if (parsed.project && Array.isArray(parsed.project.files)) {
            latestProject = parsed.project as WorkspaceProject;
            handleUpsertProject(latestProject, true);
            dirty = true;
          }
          if (typeof parsed.text === 'string' && parsed.text.trim()) {
            summaryText = parsed.text;
            hasFinalReportText = true;
            dirty = true;
          }
          if (typeof parsed.verifiedSummary === 'string') verifiedSummary = parsed.verifiedSummary;
          if (typeof parsed.routedModel === 'string') routedModel = parsed.routedModel;
          if (typeof parsed.routedProvider === 'string') routedProvider = parsed.routedProvider;
          if (typeof parsed.fallbackUsed === 'boolean') fallbackUsed = parsed.fallbackUsed;
          if (parsed.error) {
            streamError = String(parsed.error);
            projectBuildStatus = 'Failed';
            dirty = true;
          }
          return false;
        };

        let buildStreamDone = false;
        while (!buildStreamDone) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          dirty = false;

          for (const line of lines) {
            if (processBuildSseLine(line)) {
              buildStreamDone = true;
              break;
            }
          }
          if (dirty) patchRioMessage(false);
        }
        buffer += decoder.decode();
        if (!buildStreamDone && buffer.trim()) {
          for (const line of buffer.split('\n')) {
            processBuildSseLine(line);
          }
        }
      }

      patchRioMessage(true);

      const finishedProject = latestProject as WorkspaceProject | null;
      if (autoOpenPreview && finishedProject && !streamError) {
        const entryFile =
          finishedProject.files.find((f) => f.name.toLowerCase() === 'index.html') ||
          finishedProject.files[0];
        setStudioInitialFile(null);
        setStudioInitialCodePayload(
          entryFile
            ? {
                fileName: entryFile.name,
                content: entryFile.content,
                language: entryFile.language,
                projectId: finishedProject.id,
                files: finishedProject.files,
                terminalLogs,
              }
            : null
        );
        setStudioModalTab('preview');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === rioMsgId
                      ? {
                          ...m,
                          text: err?.message || 'Project build failed. Please retry.',
                          isStreaming: false,
                          isError: true,
                          retryable: true,
                        }
                      : m
                  ),
                }
              : c
          )
        );
      }
    } finally {
      if (generationSeqRef.current === mySeq) {
        setIsGenerating(false);
        abortControllerRef.current = null;
      }
    }
  };

  const handleSaveProjectFile = (
    projectId: string,
    fileName: string,
    content: string,
    language: string
  ) => {
    const cleanFileName = sanitizeWorkspaceFileName(fileName, 'untitled.txt');
    const resolvedLang = language || inferLanguageFromFileName(cleanFileName);
    const now = Date.now();
    updateWorkspaceState((prev) => {
      const idx = prev.projects.findIndex((p) => p.id === projectId);
      if (idx === -1) {
        const newProj = {
          id: projectId || `proj-${now}`,
          name: `${cleanFileName.replace(/\.[^.]+$/, '')} Project`,
          description: 'Created from HUSKGENIX Creative Studio',
          kind: (resolvedLang === 'markdown' ? 'writing' : 'code') as 'writing' | 'code',
          updatedAt: now,
          files: [
            {
              id: `file-${now}`,
              name: cleanFileName,
              language: resolvedLang,
              content,
              updatedAt: now,
            },
          ],
        };
        return { ...prev, activeProjectId: newProj.id, projects: [newProj, ...prev.projects] };
      }

      const nextProjects = prev.projects.map((p) => {
        if (p.id !== projectId) return p;
        const fileIdx = p.files.findIndex((f) => f.name === cleanFileName);
        const updatedFiles =
          fileIdx >= 0
            ? p.files.map((f, i) =>
                i === fileIdx ? { ...f, content, language: resolvedLang, updatedAt: now } : f
              )
            : [
                {
                  id: `file-${now}`,
                  name: cleanFileName,
                  language: resolvedLang,
                  content,
                  updatedAt: now,
                },
                ...p.files,
              ];
        return { ...p, files: updatedFiles, updatedAt: now };
      });
      return { ...prev, projects: nextProjects };
    });
  };

  const handleExportBackup = async () => {
    try {
      const res = await fetch('/api/workspace/backup', {
        headers: {
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        credentials: 'same-origin',
      });
      const payload = res.ok
        ? await res.json()
        : {
            backupVersion: 'husk9-rio-9.0-v1',
            exportedAt: Date.now(),
            state: workspaceState,
            tasks,
            conversations,
          };
      const blob = new Blob([JSON.stringify({ ...payload, conversations }, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `husk9-rio9-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore export errors
    }
  };

  const handleImportBackup = async (raw: unknown): Promise<boolean> => {
    try {
      if (!raw || typeof raw !== 'object') return false;
      const obj = raw as Record<string, any>;
      if (!obj.state || typeof obj.state !== 'object') return false;
      const res = await fetch('/api/workspace/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify(obj),
      });
      if (!res.ok) return false;

      if (Array.isArray(obj.conversations)) {
        setConversations(obj.conversations);
        setActiveChatId(obj.conversations[0]?.id || null);
      }
      const nextState = await fetchWorkspaceState(authToken);
      if (nextState) setWorkspaceState(nextState);
      await refreshTasks();
      return true;
    } catch {
      return false;
    }
  };

  const handleResetAIStudioDefaults = () => {
    setAiStudioConfig({
      temperature: 1.0,
      topP: 0.95,
      maxOutputTokens: 8192,
      systemInstruction: 'You are HUSKGENIX, powered by Rio 9.0 and Creative Studio. Provide complete, verified, production-ready code, games, research, and applications.',
      responseMimeType: 'text/plain',
      thinkingBudget: 0,
      safetyThreshold: 'BLOCK_NONE',
      enableWebSearch: false,
      enableCodeExecution: false,
      stopSequences: [],
      fewShotExamples: [],
      jsonSchemaPreset: 'none',
    });
  };

  const messageActionRef = useRef<{
    onRegenerate: (id?: string) => void;
    onRetry: (id: string) => void;
    onEdit: (newText: string) => void;
    onModifyResponse: (
      id: string,
      style: 'shorter' | 'longer' | 'simpler' | 'casual' | 'professional'
    ) => void;
    onSaveToVault: (title: string, content: string) => void;
    onSaveSource: (source: GroundingSource, query?: string) => Promise<void>;
    onSaveToProject: (fileName: string, content: string, language: string) => void;
    onOpenStudioTab: (
      tab: 'coding' | 'preview' | 'terminal',
      payload?: StudioLaunchCodePayload
    ) => void;
    onBuildProject: (promptOrSpec: string) => void;
  }>({
    onRegenerate: () => {},
    onRetry: () => {},
    onEdit: () => {},
    onModifyResponse: () => {},
    onSaveToVault: () => {},
    onSaveSource: async () => {},
    onSaveToProject: () => {},
    onOpenStudioTab: () => {},
    onBuildProject: () => {},
  });

  messageActionRef.current = {
    onRegenerate: handleRegenerate,
    onRetry: handleRetryMessage,
    onEdit: handleEditMessage,
    onModifyResponse: handleModifyResponse,
    onSaveToVault: (title, content) => handleSaveToVault(title, content, ['chat-capture']),
    onSaveSource: async (source, query) => {
      await saveWebSourceToWorkspace(
        {
          ...source,
          query,
          projectId: workspaceState.activeProjectId || undefined,
        },
        authToken
      );
    },
    onSaveToProject: (fileName, content, language) =>
      handleSaveProjectFile(
        workspaceState.activeProjectId || workspaceState.projects[0]?.id || 'proj-default',
        fileName,
        content,
        language
      ),
    onOpenStudioTab: (tab, payload) => {
      if (payload?.projectId) {
        updateWorkspaceState((prev) => ({
          ...prev,
          activeProjectId: payload.projectId,
        }));
        const targetProj = workspaceState.projects.find((p) => p.id === payload.projectId);
        const entryFile =
          targetProj?.files.find((f) => f.name.toLowerCase() === 'index.html') ||
          targetProj?.files[0];
        setStudioInitialFile(null);
        setStudioInitialCodePayload(
          entryFile
            ? {
                ...payload,
                fileName: payload.fileName || entryFile.name,
                content: payload.content || entryFile.content,
                language: payload.language || entryFile.language,
                files: targetProj?.files || payload.files,
              }
            : payload
        );
      } else {
        setStudioInitialFile(null);
        setStudioInitialCodePayload(payload || null);
      }
      setStudioModalTab(tab);
    },
    onBuildProject: (promptOrSpec) => {
      void handleBuildProjectAgent(promptOrSpec, undefined, 'app', true);
    },
  };

  const stableOnRegenerate = useCallback(
    (id?: string) => messageActionRef.current.onRegenerate(id),
    []
  );
  const stableOnRetry = useCallback((id: string) => messageActionRef.current.onRetry(id), []);
  const stableOnEdit = useCallback(
    (newText: string) => messageActionRef.current.onEdit(newText),
    []
  );
  const stableOnModifyResponse = useCallback(
    (id: string, style: 'shorter' | 'longer' | 'simpler' | 'casual' | 'professional') =>
      messageActionRef.current.onModifyResponse(id, style),
    []
  );
  const stableOnSaveToVault = useCallback(
    (title: string, content: string) => messageActionRef.current.onSaveToVault(title, content),
    []
  );
  const stableOnSaveSource = useCallback(
    (source: GroundingSource, query?: string) =>
      messageActionRef.current.onSaveSource(source, query),
    []
  );
  const stableOnSaveToProject = useCallback(
    (fileName: string, content: string, language: string) =>
      messageActionRef.current.onSaveToProject(fileName, content, language),
    []
  );
  const stableOnOpenStudioTab = useCallback(
    (tab: 'coding' | 'preview' | 'terminal', payload?: StudioLaunchCodePayload) =>
      messageActionRef.current.onOpenStudioTab(tab, payload),
    []
  );
  const stableOnBuildProject = useCallback(
    (promptOrSpec: string) => messageActionRef.current.onBuildProject(promptOrSpec),
    []
  );

  return (
    <>
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
      <ThemeTransitionOverlay effect={themeTransitionFx} />
      <div className={`husk-app-shell flex h-[100dvh] w-full overflow-hidden husk-canvas-texture text-[var(--husk-text)] ${layoutView === 'chat-focus' ? 'flex-row-reverse' : 'flex-row'}`}>
      {/* Collapsible Sidebar */}
      <Sidebar
        isOpen={isSidebarOpen}
        onToggle={() => setIsSidebarOpen(!isSidebarOpen)}
        conversations={conversations}
        activeChatId={activeChatId}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onRenameChat={handleRenameChat}
        onPinChat={handlePinChat}
        onOpenSettings={() => { closeSidebarOnMobile(); setShowSettings(true); }}
        onOpenHelp={() => { closeSidebarOnMobile(); setShowHelp(true); }}
        onOpenGems={() => { closeSidebarOnMobile(); setShowGems(true); }}
        onOpenCreateApp={() => { closeSidebarOnMobile(); setShowCreateAppModal(true); }}
        onOpenGameStudio={() => { closeSidebarOnMobile(); setShowGameStudio(true); }}
        onOpenStudio={(tab) => { closeSidebarOnMobile(); setStudioInitialFile(null); setStudioModalTab(tab); }}
        onOpenWorkspace={() => { closeSidebarOnMobile(); setWorkspaceInitialTab('overview'); setShowWorkspace(true); }}
        runningTasksCount={activeTasksCount}
        onOpenLiveVoice={() => { closeSidebarOnMobile(); SpeechPlayer.stop(); setShowLiveVoice(true); }}
        onOpenMemoryVault={() => { closeSidebarOnMobile(); setShowMemoryVault(true); }}
        authUser={authUser}
        onOpenProfile={() => { closeSidebarOnMobile(); setShowProfileModal(true); }}
        onOpenAuth={(mode) => { closeSidebarOnMobile(); setAuthModalMode(mode); }}
        onSignOut={handleSignOut}
        onExportChatPdf={(id) => {
          const conv = conversations.find((c) => c.id === id);
          void handleExportConversationPdf(conv);
        }}
        onOpenAutonomousEngine={() => {
          closeSidebarOnMobile();
          setShowAutonomousEngine(true);
        }}
        isAutonomousRunning={isAutonomousRunning}
      />

      {/* Main Chat Interface */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full relative husk-chat-canvas">
        <Header
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          modelType={modelType}
          onSelectModel={setModelType}
          activeGem={activeGem}
          user={user}
          authUser={authUser}
          onOpenProfile={() => setShowProfileModal(true)}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onSignOut={handleSignOut}
          onOpenSettings={() => setShowSettings(true)}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onClearAllChats={handleClearAllChats}
          onExportAll={handleExportAll}
          canExportCurrentChat={Boolean(activeConversation && activeConversation.messages.length > 0)}
          isExportingPdf={isExportingPdf}
          onExportCurrentChatPdf={() => void handleExportConversationPdf(activeConversation)}
          onCopyCurrentChat={handleCopyActiveConversation}
          onOpenCreateApp={() => setShowCreateAppModal(true)}
          onOpenGameStudio={() => setShowGameStudio(true)}
          onOpenStudio={(tab) => { setStudioInitialFile(null); setStudioModalTab(tab); }}
          onOpenWorkspace={() => { setWorkspaceInitialTab('overview'); setShowWorkspace(true); }}
          runningTasksCount={activeTasksCount}
          onOpenLiveVoice={() => {
            SpeechPlayer.stop();
            setShowLiveVoice(true);
          }}
          onToggleAIStudioDrawer={() => setIsAIStudioDrawerOpen(!isAIStudioDrawerOpen)}
          isAIStudioDrawerOpen={isAIStudioDrawerOpen}
          onOpenGetCode={() => setShowGetCodeModal(true)}
          layoutView={layoutView}
          onToggleLayoutView={() => setLayoutView(layoutView === 'workspace' ? 'chat-focus' : 'workspace')}
        />

        {modifyNotice && (
          <div className="mx-3 sm:mx-6 mt-2 px-3.5 py-2 rounded-xl bg-[var(--husk-surface)] border border-[#438BFF]/35 text-xs text-[var(--husk-text-secondary)] flex items-center justify-between gap-2 z-10 shadow-sm">
            <span className="truncate">{modifyNotice}</span>
            <button
              type="button"
              onClick={() => setModifyNotice(null)}
              className="text-[11px] font-semibold text-[#2563EB] dark:text-[#62D9FF] hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Chat Stream or Welcome View */}
        <main
          ref={scrollContainerRef}
          onScroll={handleMainScroll}
          className="flex-1 min-h-0 w-full max-w-full min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain flex flex-col"
        >
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <WelcomeView
              user={user}
              modelType={modelType}
              activeGem={activeGem}
              onSelectSuggestion={(prompt) => handleSendMessage(prompt, [])}
              onOpenCreateApp={() => setShowCreateAppModal(true)}
              onOpenGameStudio={() => setShowGameStudio(true)}
              onOpenStudio={(tab) => { setStudioInitialFile(null); setStudioModalTab(tab); }}
              onOpenWorkspace={() => { setWorkspaceInitialTab('overview'); setShowWorkspace(true); }}
              onOpenMemoryVault={() => setShowMemoryVault(true)}
              onOpenLiveVoice={() => {
                SpeechPlayer.stop();
                setShowLiveVoice(true);
              }}
              onOpenAutonomousEngine={() => setShowAutonomousEngine(true)}
            />
          ) : (
            <div className="flex-1 w-full max-w-full min-w-0 overflow-x-hidden py-6 sm:py-8">
              {activeConversation.messages.map((msg) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  onRegenerate={stableOnRegenerate}
                  onRetry={stableOnRetry}
                  onEdit={stableOnEdit}
                  onModifyResponse={stableOnModifyResponse}
                  onSaveToVault={stableOnSaveToVault}
                  onSaveSource={stableOnSaveSource}
                  onSaveToProject={stableOnSaveToProject}
                  onOpenStudioTab={stableOnOpenStudioTab}
                  onBuildProject={stableOnBuildProject}
                  voiceId={voiceSettings.voiceId}
                  loudBoost={voiceSettings.loudBoost}
                  onShowToast={showToast}
                />
              ))}
              <div ref={messagesEndRef} className="h-4" />
            </div>
          )}
        </main>

        {/* Floating Capsule Input */}
        <ChatInput
          onSendMessage={handleSendMessage}
          onEnqueueBackgroundTask={handleEnqueueBackgroundTask}
          onBuildProject={(promptText) => {
            if (promptText.trim()) {
              void handleBuildProjectAgent(promptText, undefined, 'app', true);
            } else {
              setShowCreateAppModal(true);
            }
          }}
          onOpenAutonomousEngine={(promptText) => {
            if (promptText.trim()) setAutonomousInitialPrompt(promptText);
            setShowAutonomousEngine(true);
          }}
          onOpenStudioTab={(tab) => {
            setStudioInitialFile(null);
            setStudioInitialCodePayload(null);
            setStudioModalTab(tab);
          }}
          isGenerating={isGenerating}
          onStopGeneration={handleStopGeneration}
          modelType={modelType}
          onToggleModelType={setModelType}
          runMode={runMode}
          onChangeRunMode={setRunMode}
          webSearchMode={workspaceState.webSearchMode || 'auto'}
          onChangeWebSearchMode={(webSearchMode: WebSearchMode) =>
            updateWorkspaceState((prev) => ({ ...prev, webSearchMode }))
          }
          webSearchPermissionEnabled={collectAllowedExtensionTools(
            workspaceState.extensions
          ).permissions.includes('web_search')}
          languagePref={workspaceState.languagePref}
          onChangeLanguagePref={(languagePref: LanguagePreference) =>
            updateWorkspaceState((prev) => ({ ...prev, languagePref }))
          }
          onOpenLiveVoice={() => {
            SpeechPlayer.stop();
            setShowLiveVoice(true);
          }}
          loudSpeakAuto={voiceSettings.loudSpeakAuto}
          onToggleLoudSpeakAuto={() => {
            const next = !voiceSettings.loudSpeakAuto;
            handleUpdateVoiceSettings({ loudSpeakAuto: next });
            if (!next) {
              SpeechPlayer.stop();
            }
          }}
          isVoiceSpeaking={isVoiceSpeaking}
          onStopVoicePlayback={() => SpeechPlayer.stop()}
        />
      </div>

      {/* HUSKGENIX Creative Studio Developer Parameter Drawer */}
      <AIStudioDrawer
        isOpen={isAIStudioDrawerOpen}
        onClose={() => setIsAIStudioDrawerOpen(false)}
        config={aiStudioConfig}
        onUpdateConfig={(patch) => setAiStudioConfig((prev) => ({ ...prev, ...patch }))}
        onResetDefaults={handleResetAIStudioDefaults}
        modelType={modelType}
        onSelectModel={setModelType}
        tokenCount={tokenCount}
        onOpenGetCode={() => setShowGetCodeModal(true)}
        webSearchMode={workspaceState.webSearchMode || 'auto'}
        onChangeWebSearchMode={(webSearchMode: WebSearchMode) =>
          updateWorkspaceState((prev) => ({ ...prev, webSearchMode }))
        }
      />

      {/* Modals */}
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        user={user}
        authUser={authUser}
        onUpdateUser={async (updated) => {
          await handleSaveProfile({ name: updated.name, avatarLetter: updated.avatarLetter });
        }}
        modelType={modelType}
        onSelectModel={setModelType}
        customInstruction={customInstruction}
        onUpdateCustomInstruction={(inst) => {
          setCustomInstruction(inst);
          localStorage.setItem('husk9_rio_custom_instruction', inst);
        }}
        voiceSettings={voiceSettings}
        onUpdateVoiceSettings={handleUpdateVoiceSettings}
      />

      <GemsModal
        isOpen={showGems}
        onClose={() => setShowGems(false)}
        onSelectGem={(gem) => {
          handleNewChat(gem.id);
        }}
      />

      <HelpModal isOpen={showHelp} onClose={() => setShowHelp(false)} />

      <CreateNewAppModal
        isOpen={showCreateAppModal}
        onClose={() => setShowCreateAppModal(false)}
        onCreateApp={handleCreateApp}
      />

      <GetCodeModal
        isOpen={showGetCodeModal}
        onClose={() => setShowGetCodeModal(false)}
        config={aiStudioConfig}
        modelType={modelType}
        messages={activeConversation?.messages || []}
      />

      <AuthModal
        isOpen={authModalMode !== null}
        initialMode={authModalMode || 'signin'}
        onClose={() => setAuthModalMode(null)}
        onAuthSuccess={handleAuthSuccess}
      />

      <UserProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        user={user}
        authUser={authUser}
        authToken={authToken}
        totalChats={conversations.length}
        totalMessages={conversations.reduce((sum, c) => sum + c.messages.length, 0)}
        onSaveProfile={handleSaveProfile}
        onTokenRefresh={(freshToken, updatedUser) => {
          setAuthToken(freshToken);
          setAuthUser(updatedUser);
        }}
        onOpenAuth={(mode) => setAuthModalMode(mode)}
        onSignOut={handleSignOut}
      />

      <GameStudioModal
        isOpen={showGameStudio}
        onClose={() => setShowGameStudio(false)}
        webSearchMode={workspaceState.webSearchMode || 'auto'}
        extensionPermissions={collectAllowedExtensionTools(workspaceState.extensions).permissions}
        authToken={authToken}
        onSendToChat={(title, markdownContent) => {
          const newId = `chat-${Date.now()}`;
          const now = Date.now();
          const newConv: Conversation = {
            id: newId,
            title,
            createdAt: now,
            updatedAt: now,
            messages: [
              {
                id: `msg-${now}-user`,
                role: 'user',
                text: title,
                timestamp: now,
              },
              {
                id: `msg-${now}-rio`,
                role: 'model',
                text: markdownContent,
                timestamp: now + 1,
                modelUsed: 'rio-ultra',
              },
            ],
          };
          setConversations((prev) => [newConv, ...prev]);
          setActiveChatId(newId);
        }}
      />

      <LiveVoiceModal
        isOpen={showLiveVoice}
        voiceId={voiceSettings.voiceId}
        onChangeVoice={(voiceId) => handleUpdateVoiceSettings({ voiceId })}
        loudBoost={voiceSettings.loudBoost}
        onToggleLoudBoost={() => handleUpdateVoiceSettings({ loudBoost: !voiceSettings.loudBoost })}
        authToken={authToken}
        onClose={(liveTurns: LiveTranscriptTurn[]) => {
          setShowLiveVoice(false);
          if (liveTurns.length > 0) {
            const formattedMsgs: ChatMessageType[] = liveTurns.map((t) => ({
              id: t.id,
              role: t.role,
              text: t.text,
              timestamp: t.timestamp,
              modelUsed: t.role === 'model' ? modelType : undefined,
            }));

            if (activeChatId) {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === activeChatId
                    ? { ...c, updatedAt: Date.now(), messages: [...c.messages, ...formattedMsgs] }
                    : c
                )
              );
            } else {
              const newId = `chat-${Date.now()}`;
              const firstUserTurn = liveTurns.find((t) => t.role === 'user');
              const newConv: Conversation = {
                id: newId,
                title: firstUserTurn ? `Voice Mode: ${firstUserTurn.text.slice(0, 28)}` : 'HUSKGENIX · Voice Mode',
                createdAt: Date.now(),
                updatedAt: Date.now(),
                messages: formattedMsgs,
                gemId: activeGem?.id,
              };
              setConversations((prev) => [newConv, ...prev]);
              setActiveChatId(newId);
            }
          }
        }}
      />
      <MemoryVaultModal
        isOpen={showMemoryVault}
        onClose={() => setShowMemoryVault(false)}
        memoryEnabled={workspaceState.memoryEnabled}
        onToggleMemoryEnabled={(memoryEnabled) => {
          saveMemoryEnabled(memoryEnabled);
          updateWorkspaceState((prev) => ({ ...prev, memoryEnabled }));
        }}
        onMemoriesChange={(items) => {
          setMemoriesList(items);
          updateWorkspaceState((prev) => ({ ...prev, memories: items }));
        }}
      />

      <StudioSuiteModal
        isOpen={studioModalTab !== null}
        initialTab={studioModalTab || 'coding'}
        initialFile={studioInitialFile}
        initialCodePayload={studioInitialCodePayload}
        projects={workspaceState.projects}
        webSearchMode={workspaceState.webSearchMode || 'auto'}
        searchProviderPref={workspaceState.searchProviderPref || 'auto'}
        activeProjectId={workspaceState.activeProjectId || undefined}
        extensionPermissions={collectAllowedExtensionTools(workspaceState.extensions).permissions}
        authToken={authToken}
        onSaveProjectFile={handleSaveProjectFile}
        onUpsertProject={handleUpsertProject}
        onUpdateProjectVerification={handleUpdateProjectVerification}
        onRenameProjectFile={handleRenameProjectFile}
        onDeleteProjectFile={handleDeleteProjectFile}
        onSelectActiveProject={(projectId) =>
          updateWorkspaceState((prev) => ({ ...prev, activeProjectId: projectId }))
        }
        onSaveToVault={handleSaveToVault}
        onClose={() => {
          setStudioModalTab(null);
          setStudioInitialFile(null);
          setStudioInitialCodePayload(null);
        }}
        onOpenAppBuilder={() => setShowCreateAppModal(true)}
        onOpenGameBuilder={() => setShowGameStudio(true)}
        onOpenMemorySettings={() => setShowMemoryVault(true)}
        onOpenLiveCamera={() => {
          SpeechPlayer.stop();
          setShowLiveVoice(true);
        }}
        totalChats={conversations.length}
        onSendToChat={(title, markdownContent) => {
          handleInsertGeneratedChat(title, markdownContent);
        }}
      />

      <WorkspaceDashboardModal
        isOpen={showWorkspace}
        initialTab={workspaceInitialTab}
        authToken={authToken}
        onClose={() => setShowWorkspace(false)}
        workspaceState={workspaceState}
        onUpdateWorkspaceState={updateWorkspaceState}
        tasks={tasks}
        onRefreshTasks={refreshTasks}
        onEnqueueTask={async (payload) => {
          const knowledgeContext = formatKnowledgeForPrompt(
            workspaceState.knowledgeVault,
            payload.prompt,
            workspaceState.extensions
          );
          const { permissions: extensionPermissions } = collectAllowedExtensionTools(
            workspaceState.extensions
          );
          const created = await enqueueBackgroundTask(
            {
              ...payload,
              knowledgeContext,
              webSearchMode: workspaceState.webSearchMode || 'auto',
              projectId: workspaceState.activeProjectId || undefined,
              extensionPermissions,
            },
            authToken
          );
          if (created) {
            setTasks((prev) => [created, ...prev]);
          }
        }}
        onCancelTask={handleCancelTask}
        onDeleteTask={handleDeleteTask}
        usageStats={usageStats}
        onRefreshUsage={refreshUsage}
        memories={memoriesList}
        onOpenMemoryVault={() => {
          setShowWorkspace(false);
          setShowMemoryVault(true);
        }}
        onOpenCreateApp={() => {
          setShowWorkspace(false);
          setShowCreateAppModal(true);
        }}
        onOpenGameBuilder={() => {
          setShowWorkspace(false);
          setShowGameStudio(true);
        }}
        onOpenStudio={(tab, filePayload) => {
          setShowWorkspace(false);
          if (filePayload?.projectId) {
            updateWorkspaceState((prev) => ({
              ...prev,
              activeProjectId: filePayload.projectId,
            }));
          }
          setStudioInitialCodePayload(null);
          setStudioInitialFile(filePayload || null);
          setStudioModalTab(tab);
        }}
        onBuildProject={(prompt, projectId) => {
          setShowWorkspace(false);
          void handleBuildProjectAgent(prompt, projectId, 'app', true);
        }}
        onSendToChat={(title, content) => handleInsertGeneratedChat(title, content)}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        totalChats={conversations.length}
      />

      <AutonomousEngineModal
        isOpen={showAutonomousEngine}
        initialPrompt={autonomousInitialPrompt}
        projects={workspaceState.projects}
        activeProjectId={workspaceState.activeProjectId}
        authToken={authToken}
        languagePref={workspaceState.languagePref}
        knowledgeContext={formatKnowledgeForPrompt(
          workspaceState.knowledgeVault,
          autonomousInitialPrompt || '',
          workspaceState.extensions
        )}
        extensionPermissions={collectAllowedExtensionTools(workspaceState.extensions).permissions}
        webSearchPermissionEnabled={collectAllowedExtensionTools(
          workspaceState.extensions
        ).permissions.includes('web_search')}
        onClose={() => setShowAutonomousEngine(false)}
        onProjectSaved={(project, makeActive = true) => handleUpsertProject(project, makeActive)}
        onOpenStudio={(tab, project) => {
          if (project) {
            handleUpsertProject(project, true);
            const entry =
              project.files.find((f) => f.name.toLowerCase() === 'index.html') ||
              project.files[0];
            setStudioInitialFile(entry ? { projectId: project.id, file: entry } : null);
            setStudioInitialCodePayload(
              entry
                ? {
                    projectId: project.id,
                    fileName: entry.name,
                    content: entry.content,
                    language: entry.language,
                    files: project.files,
                  }
                : null
            );
          } else {
            setStudioInitialFile(null);
            setStudioInitialCodePayload(null);
          }
          setStudioModalTab(tab);
        }}
        onSendToChat={(title, content) => handleInsertGeneratedChat(title, content)}
        onRunningChange={setIsAutonomousRunning}
      />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </div>
    </>
  );
}
