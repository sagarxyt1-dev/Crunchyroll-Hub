/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Gift,
  History,
  Home,
  LogOut,
  Shield,
  Ticket,
  User,
} from 'lucide-react';
import { api, setUserAuth } from './lib/api';
import { loadConfigFromFirestore } from './lib/fallbackConfig';
import type { AppView, PublicConfigResponse, UserProfile } from './types';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { BrandLogo } from './components/BrandLogo';
import { FirebaseErrorBoundary, FirebaseProvider } from './components/FirebaseProvider';
import { GeneratorView } from './components/GeneratorView';
import { RedeemView } from './components/RedeemView';
import { ToastProvider, useToast } from './components/ToastContext';
import { HistoryView, HomeView, LegalView, ProfileView } from './components/UserPages';

function AppShell() {
  const { notify } = useToast();
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [view, setView] = useState<AppView>(() =>
    window.location.pathname === '/admin' ? 'admin' : 'home'
  );
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [referralPrefill, setReferralPrefill] = useState('');

  const navigate = useCallback((next: AppView) => {
    setView(next);
    const targetPath = next === 'admin' ? '/admin' : next === 'home' ? '/' : `/${next}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) {
      setReferralPrefill(ref.toUpperCase());
      setAuthMode('register');
    }
    const handlePop = () => {
      const p = window.location.pathname.replace(/^\//, '');
      const valid: AppView[] = ['home', 'generator', 'redeem', 'history', 'profile', 'terms', 'privacy', 'admin'];
      setView(valid.includes(p as AppView) ? (p as AppView) : 'home');
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const applySiteMeta = useCallback((data: PublicConfigResponse) => {
    setConfig(data);
    if (data.site.name) {
      document.title = data.site.name;
    }
    if (data.site.faviconUrl) {
      const link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
      if (link) link.href = data.site.faviconUrl;
    }
  }, []);

  const fetchConfig = useCallback(async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('/api/public/config', {
        method: 'GET',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Config HTTP ${res.status}`);
      }
      const data = (await res.json()) as PublicConfigResponse;
      applySiteMeta(data);
    } catch {
      const fallback = await loadConfigFromFirestore();
      applySiteMeta(fallback);
    } finally {
      window.clearTimeout(timer);
    }
  }, [applySiteMeta]);

  const fetchUser = useCallback(async () => {
    try {
      const res = await api.get<{ user: UserProfile; csrfToken: string }>('/api/auth/me');
      setUserAuth(null, res.csrfToken);
      setUser(res.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
    fetchUser();
  }, [fetchConfig, fetchUser]);

  const handleDataChanged = useCallback(() => {
    fetchConfig();
    fetchUser();
  }, [fetchConfig, fetchUser]);

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Ignore
    }
    setUserAuth(null, null);
    setUser(null);
    notify('Signed out of your account.', 'info');
  };

  if (!config) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#08080A] text-[#9A9AA8]">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-[#FF6B00]" />
        <p className="text-sm">Loading platform...</p>
      </div>
    );
  }

  if (view === 'admin') {
    return (
      <AdminDashboard
        siteName={config.site.name}
        logoUrl={config.site.logoUrl}
        onExit={() => navigate('home')}
        onConfigUpdated={fetchConfig}
      />
    );
  }

  const navItems: Array<{ id: AppView; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Dashboard', icon: Home },
    { id: 'generator', label: 'Generator', icon: Gift },
    { id: 'redeem', label: 'Redeem', icon: Ticket },
    { id: 'history', label: 'History', icon: History },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="relative flex min-h-screen bg-transparent text-[#F5F5F7]">
      {/* Ambient Crunchyroll anime backdrop */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <img
          src="/src/assets/images/cr_hero_anime_bg_1798209773865.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-[0.16] scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07070A]/80 via-[#07070A]/88 to-[#07070A]/96" />
      </div>

      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/[0.07] bg-[#0B0B0F]/85 backdrop-blur-xl md:flex">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-5 text-left"
        >
          <BrandLogo logoUrl={config.site.logoUrl} size={30} />
          <span className="truncate font-display text-base font-semibold tracking-tight text-white">
            {config.site.name}
          </span>
        </button>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#FF6B00]/15 text-[#FF8224]'
                    : 'text-[#9A9AA8] hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'profile' && user && user.unreadNotifications > 0 && (
                  <span className="font-mono text-[11px] font-semibold text-[#FF8224]">
                    {user.unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1.5 border-t border-white/[0.07] p-3">
          {user ? (
            <>
              <div className="px-3 py-1.5">
                <div className="truncate text-xs font-medium text-white">{user.username}</div>
                <div className="font-mono text-[11px] text-[#8C8C9C]">{user.publicId}</div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#9A9AA8] transition-colors hover:bg-white/[0.05] hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthModalOpen(true);
              }}
              className="w-full rounded-xl bg-[#FF6B00] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#FF8224]"
            >
              Sign In / Register
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('admin')}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#6E6E7C] transition-colors hover:bg-white/[0.04] hover:text-[#C4C4D2]"
          >
            <Shield className="h-3.5 w-3.5" />
            Admin Console
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-6 border-b border-white/[0.07] bg-[#08080A]/85 px-5 py-3.5 backdrop-blur-xl md:px-8">
          <div className="flex items-center gap-3 md:hidden">
            <BrandLogo logoUrl={config.site.logoUrl} size={26} />
            <span className="font-display text-sm font-semibold text-white whitespace-nowrap">
              {config.site.name}
            </span>
          </div>
          <div className="hidden text-sm font-medium text-[#C4C4D2] md:block">
            {view === 'home'
              ? 'Dashboard'
              : view === 'generator'
              ? 'Generate Account'
              : view === 'redeem'
              ? 'Redeem Code'
              : view === 'history'
              ? 'History'
              : view === 'profile'
              ? 'Member Profile'
              : view === 'terms'
              ? 'Terms & Conditions'
              : 'Privacy Policy'}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => navigate('profile')}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.08] whitespace-nowrap tabular-nums"
              >
                {user.dailyRemaining} rolls left
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthModalOpen(true);
                }}
                className="rounded-xl bg-[#FF6B00] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#FF8224] whitespace-nowrap"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 pb-24 pt-6 md:px-8 md:pb-12 md:pt-8">
          {config.site.maintenanceMode && (
            <div className="mx-auto mb-6 max-w-6xl rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-3.5 text-sm text-amber-200">
              {config.site.maintenanceMessage || 'The platform is currently undergoing scheduled maintenance.'}
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {view === 'home' && (
                <HomeView
                  config={config}
                  user={user}
                  onNavigate={navigate}
                  onRequireAuth={() => {
                    setAuthMode('register');
                    setAuthModalOpen(true);
                  }}
                />
              )}
              {view === 'generator' && (
                <GeneratorView
                  config={config}
                  user={user}
                  onRequireAuth={() => {
                    setAuthMode('login');
                    setAuthModalOpen(true);
                  }}
                  onNavigate={navigate}
                  onDataChanged={handleDataChanged}
                />
              )}
              {view === 'redeem' && (
                <RedeemView
                  config={config}
                  user={user}
                  onRequireAuth={() => {
                    setAuthMode('login');
                    setAuthModalOpen(true);
                  }}
                  onDataChanged={handleDataChanged}
                />
              )}
              {view === 'history' && (
                <HistoryView
                  user={user}
                  onRequireAuth={() => {
                    setAuthMode('login');
                    setAuthModalOpen(true);
                  }}
                />
              )}
              {view === 'profile' && (
                <ProfileView
                  config={config}
                  user={user}
                  onRequireAuth={() => {
                    setAuthMode('login');
                    setAuthModalOpen(true);
                  }}
                  onUserUpdated={(u) => setUser(u)}
                />
              )}
              {view === 'terms' && (
                <LegalView
                  title="Terms & Conditions"
                  content={config.site.termsContent}
                  onBack={() => navigate('home')}
                />
              )}
              {view === 'privacy' && (
                <LegalView
                  title="Privacy Policy"
                  content={config.site.privacyContent}
                  onBack={() => navigate('home')}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Quiet Footer */}
        <footer className="hidden border-t border-white/[0.06] px-8 py-5 text-xs text-[#6E6E7C] md:flex md:items-center md:justify-between">
          <span>
            © {new Date().getFullYear()} {config.site.name}
          </span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => navigate('terms')} className="hover:text-white">
              Terms
            </button>
            <button type="button" onClick={() => navigate('privacy')} className="hover:text-white">
              Privacy
            </button>
            <button type="button" onClick={() => navigate('admin')} className="hover:text-white">
              Admin
            </button>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-white/[0.08] bg-[#0B0B0F]/95 px-1 py-1.5 backdrop-blur-xl md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
                active ? 'text-[#FF8224]' : 'text-[#8C8C9C]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        initialReferralCode={referralPrefill}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(u) => {
          setUser(u);
          fetchConfig();
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <FirebaseErrorBoundary>
      <FirebaseProvider>
        <ToastProvider>
          <AppShell />
        </ToastProvider>
      </FirebaseProvider>
    </FirebaseErrorBoundary>
  );
}
