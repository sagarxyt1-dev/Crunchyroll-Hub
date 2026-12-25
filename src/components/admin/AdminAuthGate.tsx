import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft, Eye, EyeOff, KeyRound, Lock, Shield } from 'lucide-react';
import { adminApi, ApiError, setAdminAuth } from '../../lib/api';
import type { AdminProfile } from '../../types';
import { useToast } from '../ToastContext';

interface AdminAuthGateProps {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  databaseError?: string | null;
  onAuthenticated: (admin: AdminProfile) => void;
  onExit: () => void;
}

export function AdminAuthGate({
  needsSetup,
  envPasscodeConfigured,
  databaseError,
  onAuthenticated,
  onExit,
}: AdminAuthGateProps) {
  const { notify } = useToast();
  const [username, setUsername] = useState('admin');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup) {
      if (password.length < 10) {
        setError('Administrator password must be at least 10 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await adminApi.post<{
          admin: AdminProfile;
          sessionToken: string;
          csrfToken: string;
        }>('/api/admin/auth/setup', { username, email, password });
        setAdminAuth(res.sessionToken, res.csrfToken);
        onAuthenticated(res.admin);
        notify('Owner administrator account initialized.', 'success');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Setup failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await adminApi.post<{
        admin: AdminProfile;
        sessionToken: string;
        csrfToken: string;
      }>('/api/admin/auth/login', { identifier, password });
      setAdminAuth(res.sessionToken, res.csrfToken);
      onAuthenticated(res.admin);
      notify(`Signed in as ${res.admin.username} (${res.admin.role}).`, 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#07070A] px-4 py-12">
      <div
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(244,117,33,0.14),transparent_55%)]"
        aria-hidden="true"
      />
      <div className="relative w-full max-w-md">
        <button
          type="button"
          onClick={onExit}
          className="mb-6 inline-flex items-center gap-2 text-xs font-medium text-[#9A9AA8] transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Crunchyroll Hub
        </button>

        <div className="rounded-3xl border border-white/10 bg-[#0E0E13]/95 p-7 shadow-2xl backdrop-blur-xl md:p-9">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#F47521]/25 bg-[#F47521]/12 text-[#FF8224]">
            {needsSetup ? <KeyRound className="h-6 w-6" /> : <Shield className="h-6 w-6" />}
          </div>

          <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight text-white">
            {needsSetup ? 'Initialize Owner Admin' : 'Admin Sign In'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#9A9AA8]">
            {needsSetup
              ? 'No administrator account exists yet. Set up the single owner account with a strong password (10+ characters). Setup locks permanently afterward.'
              : envPasscodeConfigured
              ? 'Private console protected by server-side sessions and HttpOnly cookies. Enter your admin username and password.'
              : 'Private console. Enter your administrator username and password to continue.'}
          </p>

          {databaseError && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{databaseError}</span>
            </div>
          )}

          {error && (
            <div className="mt-5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {needsSetup ? (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Admin Username
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-[#F47521]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@yourdomain.com"
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-[#F47521]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Password (min 10 chars)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 pr-10 text-sm text-white outline-none transition-colors focus:border-[#F47521]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8C9C] hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Confirm Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-[#F47521]"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Admin Username
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Enter admin username or email"
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-[#F47521]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Admin Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 pr-10 text-sm text-white outline-none transition-colors focus:border-[#F47521]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8C9C] hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading || Boolean(databaseError)}
              className="orange-glow-btn mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#F47521] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#FF8224] disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {loading
                ? 'Verifying...'
                : needsSetup
                ? 'Create Owner Account'
                : 'Sign In Securely'}
            </button>
          </form>

          <p className="mt-6 text-center text-[11px] text-[#6E6E7C]">
            Protected by HttpOnly sessions, CSRF verification, and login rate limiting.
          </p>
        </div>
      </div>
    </div>
  );
}
