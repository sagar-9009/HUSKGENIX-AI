import React, { useState } from 'react';
import { LongTermMemoryItem, MemoryCategory } from '../types';
import { loadMemories, saveMemories } from '../utils/memoryStorage';
import { HuskyLogo } from './HuskyLogo';
import { copyTextResilient } from '../utils/clipboard';
import {
  X,
  Brain,
  Plus,
  Trash2,
  Edit2,
  Check,
  FolderGit2,
  UserCheck,
  Lightbulb,
  Copy,
} from 'lucide-react';

interface MemoryVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  memoryEnabled?: boolean;
  onToggleMemoryEnabled?: (enabled: boolean) => void;
  onMemoriesChange?: (items: LongTermMemoryItem[]) => void;
}

export const MemoryVaultModal: React.FC<MemoryVaultModalProps> = ({
  isOpen,
  onClose,
  memoryEnabled = true,
  onToggleMemoryEnabled,
  onMemoriesChange,
}) => {
  const [memories, setMemories] = useState<LongTermMemoryItem[]>(() => loadMemories());
  const [selectedCategory, setSelectedCategory] = useState<MemoryCategory | 'all'>('all');
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('fact');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyItem = async (item: LongTermMemoryItem) => {
    const text = `${item.title}\n\n${item.content}`;
    const ok = await copyTextResilient(text);
    if (ok) {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  if (!isOpen) return null;

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || !cleanContent) return;

    let next: LongTermMemoryItem[];
    if (editingId) {
      next = memories.map((m) =>
        m.id === editingId
          ? { ...m, title: cleanTitle, content: cleanContent, category, updatedAt: Date.now() }
          : m
      );
    } else {
      const newItem: LongTermMemoryItem = {
        id: `mem-${Date.now()}`,
        category,
        title: cleanTitle,
        content: cleanContent,
        updatedAt: Date.now(),
      };
      next = [newItem, ...memories];
    }

    setMemories(next);
    saveMemories(next);
    onMemoriesChange?.(next);
    resetForm();
  };

  const handleEdit = (item: LongTermMemoryItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setCategory(item.category);
    setIsAdding(true);
  };

  const handleDelete = (id: string) => {
    const next = memories.filter((m) => m.id !== id);
    setMemories(next);
    saveMemories(next);
    onMemoriesChange?.(next);
  };

  const resetForm = () => {
    setIsAdding(false);
    setEditingId(null);
    setTitle('');
    setContent('');
    setCategory('fact');
  };

  const filtered = selectedCategory === 'all'
    ? memories
    : memories.filter((m) => m.category === selectedCategory);

  const getCategoryIcon = (cat: MemoryCategory) => {
    switch (cat) {
      case 'preference':
        return <UserCheck className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />;
      case 'fact':
        return <Lightbulb className="w-3.5 h-3.5 text-[#62D9FF]" />;
      case 'project':
        return <FolderGit2 className="w-3.5 h-3.5 text-[#438BFF]" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl p-4 sm:p-7 text-[var(--husk-text)] space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--husk-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <HuskyLogo size={32} />
            <div>
              <h2 className="text-lg font-bold tracking-tight">Smart Memory</h2>
              <p className="text-xs text-[var(--husk-text-muted)]">
                Preferences, important facts, and ongoing projects remembered across sessions.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onToggleMemoryEnabled && (
              <button
                type="button"
                onClick={() => onToggleMemoryEnabled(!memoryEnabled)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                  memoryEnabled
                    ? 'bg-[#438BFF]/15 border-[#438BFF]/45 text-[#2563EB] dark:text-[#62D9FF]'
                    : 'bg-[var(--husk-surface-2)] border-[var(--husk-border)] text-[var(--husk-text-muted)]'
                }`}
              >
                Smart Memory: {memoryEnabled ? 'ON' : 'PAUSED'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="husk-modal-close"
              aria-label="Close Smart Memory"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters & Add Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] text-xs font-medium max-w-full">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                selectedCategory === 'all'
                  ? 'husk-btn-primary'
                  : 'text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
              }`}
            >
              All ({memories.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('preference')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                selectedCategory === 'preference'
                  ? 'husk-btn-primary'
                  : 'text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
              }`}
            >
              Preferences
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('fact')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                selectedCategory === 'fact'
                  ? 'husk-btn-primary'
                  : 'text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
              }`}
            >
              Facts
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('project')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                selectedCategory === 'project'
                  ? 'husk-btn-primary'
                  : 'text-[var(--husk-text-secondary)] hover:text-[var(--husk-text)]'
              }`}
            >
              Projects
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              resetForm();
              setIsAdding(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl husk-btn-primary text-xs whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Memory</span>
          </button>
        </div>

        {/* Add / Edit Form */}
        {isAdding && (
          <form
            onSubmit={handleSaveItem}
            className="rounded-2xl bg-[var(--husk-surface-2)] border border-[#438BFF]/40 p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--husk-text)]">
              <span>{editingId ? 'Edit Memory Item' : 'New Long-Term Memory'}</span>
              <button
                type="button"
                onClick={resetForm}
                className="text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[var(--husk-text-muted)] mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                  className="w-full bg-[var(--husk-surface)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs text-[var(--husk-text)] outline-none"
                >
                  <option value="preference">Preference (Coding style, tools, tone)</option>
                  <option value="fact">Important Fact (Personal or technical)</option>
                  <option value="project">Ongoing Project (App / Game / Goal)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--husk-text-muted)] mb-1">
                  Title / Keyword
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Unreal Engine 5 C++ & Three.js"
                  required
                  className="w-full bg-[var(--husk-surface)] px-3 py-2 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs text-[var(--husk-text)] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--husk-text-muted)] mb-1">
                Memory Content &amp; Details
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={3}
                placeholder="What should RIO 9.0 ULTRA remember permanently?"
                required
                className="w-full bg-[var(--husk-surface)] px-3.5 py-2.5 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] text-xs text-[var(--husk-text)] outline-none resize-none leading-relaxed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl husk-btn-primary text-xs"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{editingId ? 'Update Memory' : 'Save to Smart Memory'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Memory Items List */}
        <div className="space-y-2.5 max-h-[380px] overflow-y-auto overscroll-contain pr-1">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-[var(--husk-text-muted)] text-xs space-y-2">
              <Brain className="w-8 h-8 mx-auto opacity-30" />
              <p>No memories found in this category.</p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className="group rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] p-3.5 flex items-start justify-between gap-3 hover:border-[#438BFF]/45 transition-colors"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--husk-surface)] border border-[var(--husk-border)] text-[10px] font-semibold uppercase tracking-wider text-[var(--husk-text-secondary)]">
                      {getCategoryIcon(item.category)}
                      <span>{item.category}</span>
                    </span>
                    <h3 className="text-xs font-bold text-[var(--husk-text)] truncate">{item.title}</h3>
                  </div>
                  <p className="text-xs text-[var(--husk-text-secondary)] leading-relaxed break-words">
                    {item.content}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => handleCopyItem(item)}
                    className="p-1.5 rounded-lg hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[#438BFF] dark:hover:text-[#62D9FF] transition-colors"
                    title="Copy memory content"
                    aria-label="Copy memory content"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(item)}
                    className="p-1.5 rounded-lg hover:bg-[var(--husk-surface)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]"
                    title="Edit memory"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-1.5 rounded-lg hover:bg-rose-500/15 text-[var(--husk-text-muted)] hover:text-rose-500"
                    title="Delete memory"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--husk-border)] text-[11px] text-[var(--husk-text-muted)]">
          <span>Memories are automatically included in RIO 9.0 ULTRA prompt context.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl husk-btn-secondary text-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
