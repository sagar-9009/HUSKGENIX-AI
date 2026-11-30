import React, { useState, useEffect } from 'react';
import {
  UserProfile,
  ModelType,
  AuthUser,
  VoiceSettings,
} from '../types';
import { MALE_VOICE_OPTIONS, SpeechPlayer } from '../utils/speech';
import {
  X,
  Sliders,
  Cpu,
  User,
  ShieldCheck,
  Volume2,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  authUser?: AuthUser | null;
  onUpdateUser: (user: UserProfile) => void;
  modelType: ModelType;
  onSelectModel: (type: ModelType) => void;
  customInstruction: string;
  onUpdateCustomInstruction: (instruction: string) => void;
  voiceSettings?: VoiceSettings;
  onUpdateVoiceSettings?: (patch: Partial<VoiceSettings>) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  user,
  authUser,
  onUpdateUser,
  modelType,
  onSelectModel,
  customInstruction,
  onUpdateCustomInstruction,
  voiceSettings = { voiceId: 'orion', loudSpeakAuto: false, loudBoost: true },
  onUpdateVoiceSettings,
}) => {
  const [name, setName] = useState(user.name);
  const [instruction, setInstruction] = useState(customInstruction);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(authUser ? authUser.name : user.name);
      setInstruction(customInstruction);
    }
  }, [isOpen, authUser, user.name, customInstruction]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const trimmed = name.trim() || 'Husky';
      onUpdateUser({ ...user, name: trimmed, avatarLetter: (trimmed[0] || 'H').toUpperCase() });
      onUpdateCustomInstruction(instruction);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl p-4 sm:p-6 text-[var(--husk-text)] space-y-5 sm:space-y-6">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--husk-border)]">
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="w-5 h-5 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
            <h2 className="text-base sm:text-lg font-semibold truncate">Settings · HUSKGENIX</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="husk-modal-close"
            aria-label="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-5 text-sm">
          {/* User Profile */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className="text-xs font-semibold text-[var(--husk-text-muted)] flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>Display Name</span>
              </label>
              {authUser && (
                <span className="text-[11px] text-[#2563EB] dark:text-[#62D9FF] truncate max-w-full">Signed in as {authUser.email}</span>
              )}
            </div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[var(--husk-surface-2)] px-3.5 py-2 rounded-xl border border-[var(--husk-border)] text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
              placeholder="Your name"
            />
          </div>

          {/* Attractive Male Voice & Loud Speak */}
          {onUpdateVoiceSettings && (
            <div className="space-y-2.5">
              <label className="text-xs font-semibold text-[var(--husk-text-muted)] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                <span>AI Male Voice &amp; Loud Speak</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {MALE_VOICE_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      onUpdateVoiceSettings({ voiceId: v.id });
                      SpeechPlayer.play(
                        `Hello, I am ${v.name}, your HUSKGENIX voice companion.`,
                        undefined,
                        { voiceId: v.id, loudBoost: voiceSettings.loudBoost, messageId: 'preview' }
                      );
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      voiceSettings.voiceId === v.id
                        ? 'border-[#438BFF] bg-[#438BFF]/12 text-[var(--husk-text)]'
                        : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:border-[#438BFF]/35 hover:text-[var(--husk-text)]'
                    }`}
                  >
                    <div className="font-semibold text-xs text-[var(--husk-text)]">{v.name}</div>
                    <div className="text-[10px] text-[#2563EB] dark:text-[#62D9FF] font-medium">{v.tagline}</div>
                    <div className="text-[10px] text-[var(--husk-text-muted)] mt-0.5 leading-snug">{v.description}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onUpdateVoiceSettings({ loudSpeakAuto: !voiceSettings.loudSpeakAuto })}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-colors ${
                    voiceSettings.loudSpeakAuto
                      ? 'border-[#438BFF]/60 bg-[#438BFF]/12 text-[var(--husk-text)]'
                      : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)]'
                  }`}
                >
                  <span className="font-medium">Auto-Loud Speak replies</span>
                  <span className="font-semibold text-[#2563EB] dark:text-[#62D9FF]">{voiceSettings.loudSpeakAuto ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateVoiceSettings({ loudBoost: !voiceSettings.loudBoost })}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-colors ${
                    voiceSettings.loudBoost
                      ? 'border-[#438BFF]/60 bg-[#438BFF]/12 text-[var(--husk-text)]'
                      : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)]'
                  }`}
                >
                  <span className="font-medium">Speaker Gain Boost</span>
                  <span className="font-semibold text-[#2563EB] dark:text-[#62D9FF]">{voiceSettings.loudBoost ? 'MAX' : 'STD'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Default AI Persona */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--husk-text-muted)] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
              <span>Default AI Persona</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {(
                [
                  { id: 'rio-ultra', title: 'RIO 9.0 ULTRA', desc: 'Flagship apps & 3D games' },
                  { id: 'husk9-studio', title: 'Creative Studio', desc: 'Developer tuning & code' },
                  { id: 'rio-flash', title: 'RIO 9.0 Flash', desc: 'Fast & versatile' },
                  { id: 'rio-thinking', title: 'RIO 9.0 Thinking', desc: 'Multi-step reasoning' },
                  { id: 'rio-1.0', title: 'RIO 1.0', desc: 'Classic fast chatbot' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectModel(m.id)}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    modelType === m.id
                      ? 'border-[#438BFF] bg-[#438BFF]/12 text-[var(--husk-text)]'
                      : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:border-[#438BFF]/35 hover:text-[var(--husk-text)]'
                  }`}
                >
                  <div className="font-semibold text-xs text-[var(--husk-text)]">{m.title}</div>
                  <div className="text-[10px] text-[var(--husk-text-muted)] mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Custom System Instruction */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--husk-text-muted)] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
              <span>Custom System Instruction for RIO 9.0 ULTRA</span>
            </label>
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              rows={3}
              placeholder="Optional: How would you like RIO 9.0 ULTRA to respond? (e.g. 'Prefer concise bullet points and provide code in TypeScript')"
              className="w-full bg-[var(--husk-surface-2)] px-3.5 py-2 rounded-xl border border-[var(--husk-border)] text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none focus:border-[#438BFF] resize-none text-xs leading-relaxed"
            />
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[var(--husk-border)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs husk-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-4 py-2 rounded-xl text-xs husk-btn-primary disabled:opacity-60"
          >
            {isSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};
