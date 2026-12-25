import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, Shield } from 'lucide-react';
import { adminApi, ApiError, setAdminAuth } from '../../lib/api';
import type { AdminProfile } from '../../types';
import { useToast } from '../ToastContext';

interface AdminAuthGateProps {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  onAuthenticated: (admin: AdminProfile) => void;
  onExit: () => void;
}

export function AdminAuthGate({
  needsSetup,
  envPasscodeConfigured,
  onAuthenticated,
  onExit,
}: AdminAuthGateProps) {
  const { notify } = useToast();
  const [username, setUsername] = useState('admin');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
        notify('Super Admin account initialized and signed in.', 'success');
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#08080A] px-4 py-12">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={onExit}
          className="mb-6 inline-flex items-center gap-2 text-xs font-medium text-[#9A9AA8] transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Crunchyroll Hub
        </button>

        <div className="rounded-3xl border border-white/10 bg-[#101014] p-7 shadow-2xl md:p-9">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF6B00]/15 text-[#FF8224]">
            {needsSetup ? <KeyRound className="h-6 w-6" /> : <Shield className="h-6 w-6" />}
          </div>

          <h1 className="mt-5 font-display text-2xl font-semibold text-white">
            {needsSetup ? 'Initialize Admin Account' : 'Administrator Sign In'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#9A9AA8]">
            {needsSetup
              ? 'No administrator exists yet. Claim the initial super_admin account with a strong password (10+ characters). This setup locks permanently once submitted.'
              : envPasscodeConfigured
              ? 'Enter your configured environment admin credentials or an active admin account.'
              : 'Sign in with your administrator email or username and password.'}
          </p>

          {error && (
            <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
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
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@yourdomain.com"
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Password (min 10 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Username or Email
                  </label>
                  <input
                    type="text"
                    required={!envPasscodeConfigured}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={envPasscodeConfigured ? 'admin (optional for env passcode)' : 'admin@yourdomain.com'}
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#C4C4D2]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="orange-glow-btn mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6B00] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {loading
                ? 'Verifying...'
                : needsSetup
                ? 'Create Super Admin & Enter'
                : 'Sign In to Admin Console'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
