import React, { useState, useEffect } from 'react';
import { AuthMode, AuthUser, AvatarColor, ModelType, UserProfile } from '../types';
import {
  X,
  User,
  Mail,
  MapPin,
  Briefcase,
  Sparkles,
  ShieldCheck,
  KeyRound,
  LogIn,
  UserPlus,
  LogOut,
  Check,
  AlertCircle,
  Loader2,
  MessageSquare,
  Calendar,
} from 'lucide-react';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile;
  authUser: AuthUser | null;
  authToken: string | null;
  totalChats: number;
  totalMessages: number;
  onSaveProfile: (patch: Partial<UserProfile>) => Promise<{ ok: boolean; error?: string }>;
  onTokenRefresh?: (token: string, user: AuthUser) => void;
  onOpenAuth: (mode: AuthMode) => void;
  onSignOut: () => void;
}

const AVATAR_SWATCHES: { id: AvatarColor; label: string; gradient: string }[] = [
  { id: 'cobalt', label: 'Cobalt Blue', gradient: 'from-blue-600 to-indigo-600' },
  { id: 'sky', label: 'Arctic Sky', gradient: 'from-sky-500 to-blue-600' },
  { id: 'emerald', label: 'Emerald', gradient: 'from-emerald-500 to-teal-600' },
  { id: 'indigo', label: 'Deep Indigo', gradient: 'from-indigo-500 to-violet-600' },
  { id: 'amber', label: 'Solar Amber', gradient: 'from-amber-500 to-orange-600' },
];

export function getAvatarGradient(color?: AvatarColor): string {
  return AVATAR_SWATCHES.find((s) => s.id === color)?.gradient || AVATAR_SWATCHES[0].gradient;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  user,
  authUser,
  authToken,
  totalChats,
  totalMessages,
  onSaveProfile,
  onTokenRefresh,
  onOpenAuth,
  onSignOut,
}) => {
  const activeProfile = authUser || user;

  const [activeTab, setActiveTab] = useState<'profile' | 'security'>('profile');
  const [name, setName] = useState(activeProfile.name);
  const [roleTitle, setRoleTitle] = useState(activeProfile.roleTitle || 'Creator & Explorer');
  const [location, setLocation] = useState(activeProfile.location || 'Live Workspace');
  const [bio, setBio] = useState(activeProfile.bio || '');
  const [avatarColor, setAvatarColor] = useState<AvatarColor>(activeProfile.avatarColor || 'cobalt');
  const [preferredModel, setPreferredModel] = useState<ModelType>(
    activeProfile.preferredModel || 'rio-ultra'
  );

  const [isSaving, setIsSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Security / change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (isOpen) {
      const current = authUser || user;
      setName(current.name || 'Husky');
      setRoleTitle(current.roleTitle || 'Creator & Explorer');
      setLocation(current.location || 'Live Workspace');
      setBio(current.bio || '');
      setAvatarColor(current.avatarColor || 'cobalt');
      setPreferredModel(current.preferredModel || 'rio-ultra');
      setProfileNotice(null);
      setPasswordNotice(null);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      if (!authUser) {
        setActiveTab('profile');
      }
    }
  }, [isOpen, authUser, user]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const previewLetter = (name.trim()[0] || activeProfile.avatarLetter || 'H').toUpperCase();
  const memberSince = authUser?.createdAt
    ? new Date(authUser.createdAt).toLocaleDateString(undefined, {
        month: 'short',
        year: 'numeric',
      })
    : 'Guest Session';

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setProfileNotice({ type: 'error', text: 'Display name cannot be empty.' });
      return;
    }

    setIsSaving(true);
    setProfileNotice(null);
    const result = await onSaveProfile({
      name: trimmedName,
      avatarLetter: previewLetter,
      roleTitle: roleTitle.trim(),
      location: location.trim(),
      bio: bio.trim(),
      avatarColor,
      preferredModel,
    });
    setIsSaving(false);

    if (result.ok) {
      setProfileNotice({
        type: 'success',
        text: authUser
          ? 'Profile updated and synced to your account.'
          : 'Guest profile saved locally.',
      });
    } else {
      setProfileNotice({
        type: 'error',
        text: result.error || 'Unable to update profile right now.',
      });
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdatingPassword || !authUser) return;

    if (!currentPassword) {
      setPasswordNotice({ type: 'error', text: 'Enter your current password.' });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordNotice({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordNotice({ type: 'error', text: 'New passwords do not match.' });
      return;
    }

    setIsUpdatingPassword(true);
    setPasswordNotice(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordNotice({ type: 'error', text: data.error || 'Failed to update password.' });
        return;
      }

      if (data.token && data.user && onTokenRefresh) {
        onTokenRefresh(data.token, data.user as AuthUser);
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordNotice({ type: 'success', text: 'Password updated securely.' });
    } catch {
      setPasswordNotice({ type: 'error', text: 'Connection error while updating password.' });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl text-[var(--husk-text)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Profile Banner */}
        <div className="px-4 sm:px-6 pt-5 pb-4 border-b border-[var(--husk-border)] bg-[var(--husk-surface-2)] shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-14 h-14 rounded-2xl bg-gradient-to-tr ${getAvatarGradient(
                  avatarColor
                )} flex items-center justify-center text-white text-xl font-bold shadow-md shrink-0`}
              >
                {previewLetter}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="text-lg font-bold text-[var(--husk-text)] truncate">
                    {name.trim() || activeProfile.name}
                  </h2>
                  {authUser && <ShieldCheck className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />}
                </div>
                <p className="text-xs text-[var(--husk-text-secondary)] truncate">
                  {roleTitle.trim() || 'Creator & Explorer'}
                </p>
                <p className="text-[11px] text-[var(--husk-text-muted)] truncate mt-0.5">
                  {authUser ? authUser.email : 'Guest Session · Sign in to sync across devices'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="husk-modal-close"
              aria-label="Close profile modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Workspace Stats Row */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 mt-4 tabular-nums">
            <div className="px-3 py-2 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
              <div className="text-[11px] text-[var(--husk-text-muted)] flex items-center gap-1">
                <MessageSquare className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                <span className="truncate">Saved Chats</span>
              </div>
              <div className="text-sm font-bold text-[var(--husk-text)] mt-0.5">{totalChats}</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
              <div className="text-[11px] text-[var(--husk-text-muted)] flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#62D9FF] shrink-0" />
                <span className="truncate">Messages</span>
              </div>
              <div className="text-sm font-bold text-[var(--husk-text)] mt-0.5">{totalMessages}</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
              <div className="text-[11px] text-[var(--husk-text-muted)] flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#438BFF] dark:text-[#62D9FF] shrink-0" />
                <span className="truncate">Status</span>
              </div>
              <div className="text-sm font-bold text-[var(--husk-text)] mt-0.5 truncate">
                {memberSince}
              </div>
            </div>
          </div>

          {/* Tabs */}
          {authUser && (
            <div className="flex gap-1.5 mt-4 p-1 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)]">
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className={`flex-1 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap ${
                  activeTab === 'profile'
                    ? 'husk-btn-primary'
                    : 'font-semibold text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
                }`}
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`flex-1 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap ${
                  activeTab === 'security'
                    ? 'husk-btn-primary'
                    : 'font-semibold text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
                }`}
              >
                Account &amp; Security
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          {/* Guest Sign-In Prompt Card */}
          {!authUser && (
            <div className="p-3.5 rounded-2xl bg-[#438BFF]/10 border border-[#438BFF]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--husk-text)]">
                  Sign in or create a HUSKGENIX account
                </div>
                <p className="text-[11px] text-[var(--husk-text-muted)] mt-0.5">
                  Save your profile, preferred engine, and chat history securely on the server.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth('signin');
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--husk-surface)] border border-[var(--husk-border)] hover:border-[#438BFF]/45 text-xs font-semibold text-[var(--husk-text)] whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth('signup');
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl husk-btn-primary text-xs whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Sign Up</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'profile' ? (
            <form onSubmit={handleProfileSubmit} className="space-y-4">
              {profileNotice && (
                <div
                  className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${
                    profileNotice.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {profileNotice.type === 'success' ? (
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{profileNotice.text}</span>
                </div>
              )}

              {/* Avatar Color Swatches */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                  Avatar Theme Color
                </label>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_SWATCHES.map((swatch) => {
                    const selected = avatarColor === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => setAvatarColor(swatch.id)}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition-colors whitespace-nowrap ${
                          selected
                            ? 'border-[#438BFF] bg-[#438BFF]/12 text-[var(--husk-text)] font-semibold'
                            : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded-full bg-gradient-to-tr ${swatch.gradient} shrink-0`}
                        />
                        <span>{swatch.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="profile-name" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                    Display Name
                  </label>
                  <div className="relative flex items-center">
                    <User className="w-4 h-4 text-[var(--husk-text-muted)] absolute left-3 pointer-events-none" />
                    <input
                      id="profile-name"
                      type="text"
                      maxLength={60}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-[var(--husk-surface-2)] pl-9 pr-3 py-2 rounded-xl border border-[var(--husk-border)] text-sm text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                      placeholder="Your display name"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-role" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                    Role / Title
                  </label>
                  <div className="relative flex items-center">
                    <Briefcase className="w-4 h-4 text-[var(--husk-text-muted)] absolute left-3 pointer-events-none" />
                    <input
                      id="profile-role"
                      type="text"
                      maxLength={60}
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      className="w-full bg-[var(--husk-surface-2)] pl-9 pr-3 py-2 rounded-xl border border-[var(--husk-border)] text-sm text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                      placeholder="e.g. 3D Game Developer"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-location" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                    Studio / Location
                  </label>
                  <div className="relative flex items-center">
                    <MapPin className="w-4 h-4 text-[var(--husk-text-muted)] absolute left-3 pointer-events-none" />
                    <input
                      id="profile-location"
                      type="text"
                      maxLength={60}
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full bg-[var(--husk-surface-2)] pl-9 pr-3 py-2 rounded-xl border border-[var(--husk-border)] text-sm text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                      placeholder="Live Workspace"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-model" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                    Preferred Engine
                  </label>
                  <select
                    id="profile-model"
                    value={preferredModel}
                    onChange={(e) => setPreferredModel(e.target.value as ModelType)}
                    className="w-full bg-[var(--husk-surface-2)] px-3 py-2 rounded-xl border border-[var(--husk-border)] text-sm text-[var(--husk-text)] outline-none focus:border-[#438BFF]"
                  >
                    <option value="rio-ultra">RIO 9.0 ULTRA</option>
                    <option value="husk9-studio">Creative Studio</option>
                    <option value="rio-thinking">RIO 9.0 Thinking</option>
                    <option value="rio-flash">RIO 9.0 Flash</option>
                    <option value="rio-1.0">RIO 1.0</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="profile-bio" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                    Bio
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--husk-text-muted)]">
                    {bio.length}/240
                  </span>
                </div>
                <textarea
                  id="profile-bio"
                  rows={3}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Share what you are building in HUSKGENIX..."
                  className="w-full bg-[var(--husk-surface-2)] px-3.5 py-2.5 rounded-xl border border-[var(--husk-border)] text-xs text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none focus:border-[#438BFF] resize-none leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--husk-border)]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs husk-btn-secondary"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs husk-btn-primary whitespace-nowrap"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Profile</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Account Summary */}
              <div className="p-3.5 rounded-2xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--husk-text-muted)] flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Registered Email</span>
                  </span>
                  <span className="font-medium text-[var(--husk-text)] truncate">{authUser?.email}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--husk-text-muted)] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
                    <span>Workspace Plan</span>
                  </span>
                  <span className="font-semibold text-[#2563EB] dark:text-[#62D9FF]">
                    {authUser?.tier}
                  </span>
                </div>
              </div>

              {/* Change Password Form */}
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--husk-text)]">
                  <KeyRound className="w-4 h-4 text-[#438BFF] dark:text-[#62D9FF]" />
                  <span>Change Password</span>
                </div>

                {passwordNotice && (
                  <div
                    className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${
                      passwordNotice.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {passwordNotice.type === 'success' ? (
                      <Check className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{passwordNotice.text}</span>
                  </div>
                )}

                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full bg-[var(--husk-surface-2)] px-3.5 py-2 rounded-xl border border-[var(--husk-border)] text-xs text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none focus:border-[#438BFF]"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="w-full bg-[var(--husk-surface-2)] px-3.5 py-2 rounded-xl border border-[var(--husk-border)] text-xs text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none focus:border-[#438BFF]"
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full bg-[var(--husk-surface-2)] px-3.5 py-2 rounded-xl border border-[var(--husk-border)] text-xs text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none focus:border-[#438BFF]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--husk-border)]">
                  <button
                    type="button"
                    onClick={() => {
                      onSignOut();
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isUpdatingPassword}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs husk-btn-primary whitespace-nowrap"
                  >
                    {isUpdatingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Update Password</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
