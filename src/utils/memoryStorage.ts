import { LongTermMemoryItem } from '../types';

const MEMORY_KEY = 'husk9_long_term_memories';
const MEMORY_ENABLED_KEY = 'husk9_memory_enabled';

export const DEFAULT_MEMORIES: LongTermMemoryItem[] = [
  {
    id: 'mem-1',
    category: 'preference',
    title: 'Code Style & Stack',
    content: 'Prefers production-grade TypeScript, Tailwind CSS, clean modular architecture, and modern React 19 functional hooks.',
    updatedAt: Date.now() - 86400000,
  },
  {
    id: 'mem-2',
    category: 'fact',
    title: 'Developer & Studio',
    content: 'Human Developer is Sagar Soni, founder of Huskgenix Development Studio, building Unreal Engine 5 C++ & Three.js 3D game engines.',
    updatedAt: Date.now() - 43200000,
  },
  {
    id: 'mem-3',
    category: 'project',
    title: 'HUSKGENIX Next-Gen Ecosystem (RIO 9.0)',
    content: 'Upgrading HUSKGENIX with RIO 9.0 intelligence, multi-agent orchestration, deep research citations, creative studios, and extensions.',
    updatedAt: Date.now(),
  },
];

export function loadMemories(): LongTermMemoryItem[] {
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    if (!raw) return DEFAULT_MEMORIES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_MEMORIES;
  } catch {
    return DEFAULT_MEMORIES;
  }
}

export function saveMemories(items: LongTermMemoryItem[]) {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMemoryEnabled(): boolean {
  try {
    const raw = localStorage.getItem(MEMORY_ENABLED_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveMemoryEnabled(enabled: boolean) {
  try {
    localStorage.setItem(MEMORY_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function formatMemoriesForPrompt(items: LongTermMemoryItem[], enabled = true): string {
  if (!enabled || !items || items.length === 0) return '';
  let summary = '\n\nUSER LONG-TERM MEMORY (Preferences, Important Facts, and Ongoing Projects):\n';
  for (const item of items) {
    summary += `- [${item.category.toUpperCase()}] ${item.title}: ${item.content}\n`;
  }
  return summary;
}
