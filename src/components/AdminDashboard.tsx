import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Boxes,
  Cloud,
  FileText,
  LogOut,
  Settings,
  Ticket,
  Users,
} from 'lucide-react';
import { adminApi, setAdminAuth } from '../lib/api';
import type { AdminProfile } from '../types';
import { BrandLogo } from './BrandLogo';
import { useToast } from './ToastContext';
import { AdminAuthGate } from './admin/AdminAuthGate';
import { AdminFirebasePanel } from './admin/AdminFirebase';
import { AdminInventory } from './admin/AdminInventory';
import { AdminOverview } from './admin/AdminOverview';
import { AdminRedeem } from './admin/AdminRedeem';
import { AdminLogsAndSecurity, AdminSettingsView } from './admin/AdminSystem';
import { AdminUsers } from './admin/AdminUsers';

type AdminTab = 'overview' | 'inventory' | 'redeem' | 'users' | 'settings' | 'firebase' | 'logs';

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
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [tab, setTab] = useState<AdminTab>('overview');

  const checkSession = useCallback(async () => {
    setChecking(true);
    try {
      const status = await adminApi.get<{ needsSetup: boolean; envPasscodeConfigured: boolean }>(
        '/api/admin/auth/status'
      );
      setApiUnavailable(false);
      setNeedsSetup(status.needsSetup);
      setEnvPasscodeConfigured(status.envPasscodeConfigured);

      if (!status.needsSetup) {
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
      // Ignore
    }
    setAdminAuth(null, null);
    setAdmin(null);
    notify('Signed out of Admin Console.', 'info');
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#08080A] text-sm text-[#9A9AA8]">
        Loading Admin Console...
      </div>
    );
  }

  if (!admin && apiUnavailable) {
    return (
      <div className="min-h-screen bg-[#08080A] text-[#F5F5F7]">
        <header className="flex items-center justify-between border-b border-white/[0.07] bg-[#0B0B0F] px-5 py-4 md:px-8">
          <div className="flex items-center gap-3">
            <BrandLogo logoUrl={logoUrl} size={28} />
            <div>
              <div className="font-display text-sm font-semibold text-white">{siteName}</div>
              <div className="text-[11px] text-[#FF8224]">Firebase Cloud Admin</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Site
          </button>
        </header>
        <main className="mx-auto w-full max-w-5xl p-5 md:p-8">
          <AdminFirebasePanel />
        </main>
      </div>
    );
  }

  if (!admin) {
    return (
      <AdminAuthGate
        needsSetup={needsSetup}
        envPasscodeConfigured={envPasscodeConfigured}
        onAuthenticated={(a) => setAdmin(a)}
        onExit={onExit}
      />
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Analytics', icon: BarChart3 },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    { id: 'redeem', label: 'Redeem Codes', icon: Ticket },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'settings', label: 'Website', icon: Settings },
    { id: 'firebase', label: 'Firebase', icon: Cloud },
    { id: 'logs', label: 'Logs & DB', icon: FileText },
  ];

  return (
    <div className="flex min-h-screen bg-[#08080A] text-[#F5F5F7]">
      {/* Desktop Admin Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/[0.07] bg-[#0B0B0F] md:flex">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-5">
          <BrandLogo logoUrl={logoUrl} size={30} />
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-semibold text-white">{siteName}</div>
            <div className="text-[11px] text-[#FF8224]">Admin Console</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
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
                    ? 'bg-[#FF6B00]/15 text-[#FF8224]'
                    : 'text-[#9A9AA8] hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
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
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Admin Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-white/[0.07] bg-[#0B0B0F]/95 px-4 py-3 backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2.5">
            <BrandLogo logoUrl={logoUrl} size={26} />
            <span className="font-display text-sm font-semibold text-white">Admin</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onExit} className="text-xs text-[#9A9AA8]">Site</button>
            <button type="button" onClick={handleLogout} className="text-xs text-rose-300">Logout</button>
          </div>
        </header>

        <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#0B0B0F] px-3 py-2 md:hidden">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                tab === item.id ? 'bg-[#FF6B00] text-white' : 'text-[#9A9AA8]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="mx-auto w-full max-w-6xl flex-1 p-5 md:p-8">
          {tab === 'overview' && <AdminOverview />}
          {tab === 'inventory' && <AdminInventory onChanged={onConfigUpdated} />}
          {tab === 'redeem' && <AdminRedeem onChanged={onConfigUpdated} />}
          {tab === 'users' && <AdminUsers />}
          {tab === 'settings' && <AdminSettingsView onChanged={onConfigUpdated} />}
          {tab === 'firebase' && <AdminFirebasePanel />}
          {tab === 'logs' && <AdminLogsAndSecurity admin={admin} />}
        </main>
      </div>
    </div>
  );
}
