import { Conversation, UserProfile, VoiceSettings } from '../types';
import { DEFAULT_USER } from './constants';

const CHATS_KEY = 'husk9_rio_conversations';
const ACTIVE_CHAT_KEY = 'husk9_rio_active_id';
const USER_KEY = 'husk9_rio_user_profile';
const THEME_KEY = 'husk9_rio_theme';
const VOICE_KEY = 'husk9_voice_prefs';

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voiceId: 'orion',
  loudSpeakAuto: false,
  loudBoost: true,
};

export function loadVoiceSettings(): VoiceSettings {
  try {
    const raw = localStorage.getItem(VOICE_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    const parsed = JSON.parse(raw);
    const voiceId =
      parsed?.voiceId === 'orion' || parsed?.voiceId === 'atlas' || parsed?.voiceId === 'leo'
        ? parsed.voiceId
        : 'orion';
    return {
      voiceId,
      loudSpeakAuto: Boolean(parsed?.loudSpeakAuto),
      loudBoost: parsed?.loudBoost !== false,
    };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function saveVoiceSettings(settings: VoiceSettings) {
  try {
    localStorage.setItem(VOICE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error('Failed to parse conversations from localStorage', e);
    return [];
  }
}

export function saveConversations(convs: Conversation[]) {
  try {
    localStorage.setItem(CHATS_KEY, JSON.stringify(convs));
  } catch (e) {
    console.error('Failed to save conversations to localStorage', e);
  }
}

export function loadActiveChatId(): string | null {
  return localStorage.getItem(ACTIVE_CHAT_KEY);
}

export function saveActiveChatId(id: string | null) {
  if (id) {
    localStorage.setItem(ACTIVE_CHAT_KEY, id);
  } else {
    localStorage.removeItem(ACTIVE_CHAT_KEY);
  }
}

export function loadUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return DEFAULT_USER;
    return { ...DEFAULT_USER, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_USER;
  }
}

export function saveUserProfile(user: UserProfile) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (e) {
    console.error('Failed to save user profile', e);
  }
}

export function loadTheme(): 'dark' | 'light' {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return 'dark'; // Default to Husk9 Cobalt Obsidian dark theme
}

export function saveTheme(theme: 'dark' | 'light') {
  localStorage.setItem(THEME_KEY, theme);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#09090B' : '#F4F4F5');
    }
  }
}
