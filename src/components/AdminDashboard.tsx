import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Boxes,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { adminApi, ApiError, setAdminAuth } from '../lib/api';
import type { AdminProfile } from '../types';
import { BrandLogo } from './BrandLogo';
import { useToast } from './ToastContext';
import { AdminAuthGate } from './admin/AdminAuthGate';
import { AdminFirebasePanel } from './admin/AdminFirebase';
import { AdminInventory } from './admin/AdminInventory';
import { AdminAnalytics, AdminOverview } from './admin/AdminOverview';
import { AdminActivityLogs, AdminSecurity, AdminSettingsView } from './admin/AdminSystem';
import { AdminUsers } from './admin/AdminUsers';

type AdminTab =
  | 'overview'
  | 'inventory'
  | 'users'
  | 'analytics'
  | 'logs'
  | 'settings'
  | 'security';

interface AuthStatusResponse {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  databaseDriver?: string;
  databaseConfigured?: boolean;
  error?: string;
}

export function AdminDashboard({
  siteName,
  logoUrl,
  onExit,
  onConfigUpdated,
}: {
  siteName: string;
  logoUrl?: string;
  onExit: () => void;
  onConfigUpdated: () => void;
}) {
  const { notify } = useToast();
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [checking, setChecking] = useState(true);
  const [apiUnavailable, setApiUnavailable] = useState(false);
  const [showCloudFallback, setShowCloudFallback] = useState(false);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [tab, setTab] = useState<AdminTab>('overview');

  const checkSession = useCallback(async () => {
    setChecking(true);
    setDatabaseError(null);
    try {
      const res = await fetch('/api/admin/auth/status', {
        method: 'GET',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
      });
      const contentType = res.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? ((await res.json().catch(() => null)) as AuthStatusResponse | null)
        : null;

      if (res.status === 503 && payload?.databaseConfigured === false) {
        setApiUnavailable(false);
        setDatabaseError(
          payload.error ||
            'PostgreSQL DATABASE_URL is not configured yet. Set DATABASE_URL in Vercel Environment Variables and redeploy.'
        );
        setAdmin(null);
        return;
      }

      if (!res.ok || !payload) {
        throw new ApiError(payload?.error || `HTTP ${res.status}`, res.status);
      }

      setApiUnavailable(false);
      setNeedsSetup(Boolean(payload.needsSetup));
      setEnvPasscodeConfigured(Boolean(payload.envPasscodeConfigured));

      if (!payload.needsSetup) {
        try {
          const me = await adminApi.get<{ admin: AdminProfile; csrfToken: string }>(
            '/api/admin/auth/me'
          );
          setAdminAuth(null, me.csrfToken);
          setAdmin(me.admin);
        } catch {
          setAdmin(null);
        }
      }
    } catch {
      setAdmin(null);
      setApiUnavailable(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const handleLogout = async () => {
    try {
      await adminApi.post('/api/admin/auth/logout');
    } catch {
      // Ignore network errors while clearing local session state
    }
    setAdminAuth(null, null);
    setAdmin(null);
    notify('Signed out of Admin Console.', 'info');
  };

  if (checking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#07070A] text-sm text-[#9A9AA8]">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-white/10 border-t-[#F47521]" />
        <span>Verifying admin session...</span>
      </div>
    );
  }

  if (!admin && apiUnavailable) {
    if (showCloudFallback) {
      return (
        <div className="min-h-screen bg-[#07070A] text-[#F5F5F7]">
          <header className="flex items-center justify-between border-b border-white/[0.07] bg-[#0B0B0F] px-5 py-4 md:px-8">
            <div className="flex items-center gap-3">
              <BrandLogo logoUrl={logoUrl} size={28} />
              <div>
                <div className="font-display text-sm font-semibold text-white">{siteName}</div>
                <div className="text-[11px] text-[#FF8224]">Firebase Cloud Admin</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCloudFallback(false)}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white hover:bg-white/[0.08]"
              >
                Back to Admin Login
              </button>
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Site
              </button>
            </div>
          </header>
          <main className="mx-auto w-full max-w-5xl p-5 md:p-8">
            <AdminFirebasePanel />
          </main>
        </div>
      );
    }

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07070A] px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0E0E13] p-8 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-5 font-display text-xl font-semibold text-white">
            Admin API Unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#9A9AA8]">
            The backend authentication endpoint could not be reached. Verify that your server or Vercel serverless function is deployed and <code className="font-mono text-white">DATABASE_URL</code> is configured.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={checkSession}
              className="w-full rounded-xl bg-[#F47521] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={() => setShowCloudFallback(true)}
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-[#C4C4D2] hover:bg-white/[0.08]"
            >
              Open Firebase Cloud Panel
            </button>
            <button
              type="button"
              onClick={onExit}
              className="mt-1 inline-flex items-center justify-center gap-1.5 text-xs text-[#8C8C9C] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to Crunchyroll Hub
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!admin) {
    return (
      <AdminAuthGate
        needsSetup={needsSetup}
        envPasscodeConfigured={envPasscodeConfigured}
        databaseError={databaseError}
        onAuthenticated={(a) => setAdmin(a)}
        onExit={onExit}
      />
    );
  }

  // Exact 8-section admin sidebar (7 views + Logout)
  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'logs', label: 'Activity Logs', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'security', label: 'Security', icon: ShieldCheck },
  ];

  return (
    <div className="flex min-h-screen bg-[#07070A] text-[#F5F5F7]">
      {/* Desktop Admin Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/[0.07] bg-[#0B0B0F] md:flex">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-5">
          <BrandLogo logoUrl={logoUrl} size={30} />
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-semibold text-white">{siteName}</div>
            <div className="text-[11px] font-medium text-[#FF8224]">Private Admin</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Admin navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#F47521]/15 text-[#FF8224]'
                    : 'text-[#9A9AA8] hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-rose-300 transition-colors hover:bg-rose-500/10 whitespace-nowrap"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            Logout
          </button>
        </nav>

        <div className="space-y-2 border-t border-white/[0.07] p-3">
          <div className="px-3 py-1.5">
            <div className="truncate text-xs font-medium text-white">{admin.username}</div>
            <div className="font-mono text-[11px] text-[#8C8C9C]">{admin.role}</div>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#9A9AA8] transition-colors hover:bg-white/[0.05] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Site
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Admin Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-white/[0.07] bg-[#0B0B0F]/95 px-4 py-3 backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2.5">
            <BrandLogo logoUrl={logoUrl} size={26} />
            <span className="font-display text-sm font-semibold text-white">Private Admin</span>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={onExit} className="text-xs text-[#9A9AA8]">
              Site
            </button>
            <button type="button" onClick={handleLogout} className="text-xs font-medium text-rose-300">
              Logout
            </button>
          </div>
        </header>

        <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#0B0B0F] px-3 py-2 md:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                tab === item.id ? 'bg-[#F47521] text-white' : 'text-[#9A9AA8]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 p-5 md:p-8">
          {tab === 'overview' && <AdminOverview />}
          {tab === 'inventory' && <AdminInventory onChanged={onConfigUpdated} />}
          {tab === 'users' && <AdminUsers />}
          {tab === 'analytics' && <AdminAnalytics />}
          {tab === 'logs' && <AdminActivityLogs />}
          {tab === 'settings' && <AdminSettingsView onChanged={onConfigUpdated} />}
          {tab === 'security' && <AdminSecurity admin={admin} />}
        </main>
      </div>
    </div>
  );
}
