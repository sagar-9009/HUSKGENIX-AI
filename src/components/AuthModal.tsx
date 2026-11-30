import React, { useState, useEffect } from 'react';
import { AuthMode, AuthUser } from '../types';
import { HuskyLogo } from './HuskyLogo';
import {
  X,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  initialMode: AuthMode;
  onClose: () => void;
  onAuthSuccess: (token: string, user: AuthUser, mode: AuthMode) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode,
  onClose,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (mode === 'signup') {
      if (!trimmedName) {
        setError('Please enter your display name.');
        return;
      }
      if (trimmedName.length > 60) {
        setError('Display name must be 60 characters or fewer.');
        return;
      }
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/signin';
      const payload =
        mode === 'signup'
          ? { name: trimmedName, email: trimmedEmail, password }
          : { email: trimmedEmail, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Authentication failed. Please try again.');
        return;
      }

      if (!data.token || !data.user) {
        setError('Unexpected response from authentication server.');
        return;
      }

      onAuthSuccess(data.token, data.user as AuthUser, mode);
      onClose();
    } catch {
      setError('Unable to reach the server. Please check your connection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl text-[var(--husk-text)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top brand bar */}
        <div className="relative px-4 sm:px-6 pt-5 sm:pt-6 pb-4 bg-[var(--husk-surface)] border-b border-[var(--husk-border)]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="absolute right-4 top-4 husk-modal-close disabled:opacity-40"
            aria-label="Close authentication modal"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3">
            <HuskyLogo size={38} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[var(--husk-text)] tracking-tight">HUSKGENIX Account</h2>
              </div>
              <p className="text-xs text-[var(--husk-text-muted)] mt-0.5">
                {mode === 'signin'
                  ? 'Sign in to sync your HUSKGENIX chats and Live Workspace'
                  : 'Create your HUSKGENIX account to save chats & settings'}
              </p>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="mt-5 grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--husk-surface-2)] border border-[var(--husk-border)]">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`py-2 rounded-lg text-xs transition-colors ${
                mode === 'signin'
                  ? 'husk-btn-primary'
                  : 'font-semibold text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`py-2 rounded-lg text-xs transition-colors ${
                mode === 'signup'
                  ? 'husk-btn-primary'
                  : 'font-semibold text-[var(--husk-text-muted)] hover:text-[var(--husk-text)]'
              }`}
            >
              Sign Up
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                Display Name
              </label>
              <div className="relative flex items-center">
                <User className="w-4 h-4 text-[var(--husk-text-muted)] absolute left-3.5 pointer-events-none" />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Mercer"
                  maxLength={60}
                  disabled={isSubmitting}
                  className="w-full bg-[var(--husk-surface-2)] text-sm text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] outline-none transition-colors"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
              Email Address
            </label>
            <div className="relative flex items-center">
              <Mail className="w-4 h-4 text-[var(--husk-text-muted)] absolute left-3.5 pointer-events-none" />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={isSubmitting}
                className="w-full bg-[var(--husk-surface-2)] text-sm text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] outline-none transition-colors"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="auth-password" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                Password
              </label>
              {mode === 'signup' && (
                <span className="text-[11px] text-[var(--husk-text-muted)]">Min 8 characters</span>
              )}
            </div>
            <div className="relative flex items-center">
              <Lock className="w-4 h-4 text-[var(--husk-text-muted)] absolute left-3.5 pointer-events-none" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signin' ? 'Enter your password' : 'Create a strong password'}
                disabled={isSubmitting}
                className="w-full bg-[var(--husk-surface-2)] text-sm text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] pl-10 pr-10 py-2.5 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 p-1 rounded-md text-[var(--husk-text-muted)] hover:text-[var(--husk-text)] transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-confirm-password" className="block text-xs font-semibold text-[var(--husk-text-secondary)]">
                Confirm Password
              </label>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-[var(--husk-text-muted)] absolute left-3.5 pointer-events-none" />
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  disabled={isSubmitting}
                  className="w-full bg-[var(--husk-surface-2)] text-sm text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--husk-border)] focus:border-[#438BFF] outline-none transition-colors"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl husk-btn-primary text-sm"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{mode === 'signin' ? 'Signing in...' : 'Creating account...'}</span>
              </>
            ) : (
              <>
                <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-[var(--husk-text-muted)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#438BFF] dark:text-[#62D9FF]" />
            <span>Passwords hashed &amp; verified securely on the server</span>
          </div>
        </form>
      </div>
    </div>
  );
};
