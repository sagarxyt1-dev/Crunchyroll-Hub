import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff, X } from 'lucide-react';
import { api, ApiError, setUserAuth } from '../lib/api';
import type { UserProfile } from '../types';
import { useFirebase } from './FirebaseProvider';
import { useToast } from './ToastContext';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  initialReferralCode?: string;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  initialReferralCode = '',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const { notify } = useToast();
  const { signInWithGoogle } = useFirebase();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError('');
  }, [initialMode, open]);

  useEffect(() => {
    if (initialReferralCode) setReferralCode(initialReferralCode);
  }, [initialReferralCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.post<{ user: UserProfile; sessionToken: string; csrfToken: string }>(
          '/api/auth/login',
          { identifier, password }
        );
        setUserAuth(res.sessionToken, res.csrfToken);
        onAuthenticated(res.user);
        notify(`Welcome back, ${res.user.username}.`, 'success');
        onClose();
      } else {
        const res = await api.post<{ user: UserProfile; sessionToken: string; csrfToken: string }>(
          '/api/auth/register',
          { username, email, password, referralCode: referralCode.trim() || undefined }
        );
        setUserAuth(res.sessionToken, res.csrfToken);
        onAuthenticated(res.user);
        notify(`Account created! Your Member ID is ${res.user.publicId}.`, 'success');
        onClose();
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete authentication.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      notify(
        `Connected ${fbUser.email || 'Google account'} with Firebase Cloud.`,
        'success'
      );
      onClose();
    } catch {
      setError('Google sign-in was cancelled or blocked. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md rounded-2xl border border-white/10 bg-[#111116] p-6 shadow-2xl md:p-8"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close authentication modal"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-white/45 transition-colors hover:bg-white/5 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="font-display text-2xl font-semibold text-white">
              {mode === 'login' ? 'Sign in to your account' : 'Create member account'}
            </h2>
            <p className="mt-1.5 text-sm text-[#9A9AA8]">
              {mode === 'login'
                ? 'Access the reward generator, claim promotional codes, and view your history.'
                : 'Get a unique Member ID, daily generation quota, and referral rewards.'}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`rounded-lg py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-[#1D1D25] text-white' : 'text-[#9A9AA8] hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`rounded-lg py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-[#1D1D25] text-white' : 'text-[#9A9AA8] hover:text-white'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={googleLoading || loading}
              onClick={handleGoogleSignIn}
              className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.1] disabled:opacity-60"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-.9 2.4-2 3.1l3.2 2.5c1.9-1.7 3-4.3 3-7.3 0-.7-.1-1.5-.2-2.2H12z"
                />
                <path
                  fill="#34A853"
                  d="M12 22c2.7 0 5-.9 6.7-2.4l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.9v2.7C4.6 19.9 8 22 12 22z"
                />
                <path
                  fill="#FBBC05"
                  d="M6.2 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.5H2.9C2.3 8.9 2 10.4 2 12s.3 3.1.9 4.5l3.3-2.7z"
                />
                <path
                  fill="#4285F4"
                  d="M12 5.9c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8 2 4.6 4.1 2.9 7.5l3.3 2.7c.8-2.5 3.1-4.3 5.8-4.3z"
                />
              </svg>
              {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
            </button>

            <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-white/30">
              <div className="h-px flex-1 bg-white/[0.08]" />
              <span>or use email</span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'login' ? (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#B8B8C6]">
                    Username or Email
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3.5 py-2.5 text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#FF6B00]"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#B8B8C6]">Username</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={28}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="anime_fan_01"
                      className="w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3.5 py-2.5 text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#FF6B00]"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#B8B8C6]">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3.5 py-2.5 text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#FF6B00]"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#B8B8C6]">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                    className="w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3.5 py-2.5 pr-10 text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#FF6B00]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#B8B8C6]">
                    Referral Code <span className="text-white/35">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="CRHXXXXXX"
                    className="w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3.5 py-2.5 font-mono text-sm text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#FF6B00]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="orange-glow-btn mt-2 w-full rounded-xl bg-[#FF6B00] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {loading
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
