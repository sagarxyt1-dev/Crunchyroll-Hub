import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  ExternalLink,
  Gift,
  HelpCircle,
  LogOut,
  Megaphone,
  Search,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import { api, ApiError, copyToClipboard, formatDateTime, formatShortDate } from '../lib/api';
import { FIREBASE_CONFIG_META } from '../lib/firebase';
import type {
  AppView,
  CopyHistoryItem,
  GenerationHistoryItem,
  NotificationItem,
  PublicConfigResponse,
  PublicRewardMetadata,
  RedemptionHistoryItem,
  ReferralEntry,
  UserProfile,
} from '../types';
import { AnimatedCounter } from './AnimatedCounter';
import { useFirebase } from './FirebaseProvider';
import { useToast } from './ToastContext';

const HERO_IMG = '/src/assets/images/cr_hero_anime_bg_1798209773865.jpg';
const DEFAULT_AVATAR = '/src/assets/images/avatar_user_default_1798208897908.jpg';

// -----------------------------------------------------------------------------
// HOME / USER DASHBOARD VIEW
// -----------------------------------------------------------------------------

interface HomeViewProps {
  config: PublicConfigResponse;
  user: UserProfile | null;
  onNavigate: (view: AppView) => void;
  onRequireAuth: () => void;
}

export function HomeView({ config, user, onNavigate, onRequireAuth }: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [browseCategory, setBrowseCategory] = useState('all');
  const [browseResults, setBrowseResults] = useState<PublicRewardMetadata[]>(config.recentRewards);
  const [searching, setSearching] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (browseCategory !== 'all') params.set('category', browseCategory);
        const res = await api.publicGet<{ rewards: PublicRewardMetadata[] }>(
          `/api/rewards/browse?${params.toString()}`
        );
        setBrowseResults(res.rewards);
      } catch {
        // Keep current list on transient error
      } finally {
        setSearching(false);
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery, browseCategory, config.recentRewards]);

  const sections = config.site.homepageSections;

  return (
    <div className="mx-auto max-w-6xl space-y-12">
      {/* Admin-configured announcement banner */}
      {config.site.announcementBanner && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#FF6B00]/30 bg-[#FF6B00]/10 px-5 py-3.5 text-sm text-[#FFD9BD]">
          <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8224]" />
          <p className="leading-snug">{config.site.announcementBanner}</p>
        </div>
      )}

      {/* Hero Section */}
      {sections.hero && (
        <section className="relative overflow-hidden rounded-3xl border border-[#F47521]/30 bg-[#0D0D12] shadow-[0_0_60px_rgba(244,117,33,0.14)]">
          <img
            src={HERO_IMG}
            alt="Vibrant Crunchyroll orange and black anime Tokyo skyline"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-70"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#07070A] via-[#07070A]/75 to-[#07070A]/15" />

          <div className="relative z-10 grid grid-cols-1 gap-8 p-7 md:p-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8">
              <div className="text-xs font-medium text-[#FF8938]">
                {config.site.status === 'operational'
                  ? 'Platform Status: Operational'
                  : 'Platform Status: Maintenance Mode'}
              </div>
              <h1 className="mt-3 max-w-2xl font-display text-4xl font-semibold leading-[1.08] tracking-tight text-white md:text-5xl">
                Unlock curated anime accounts in one clean hub.
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#D2D2DE]">
                {config.site.tagline ||
                  'Generate authorized accounts with live inventory tracking, enter redeem codes instantly, and manage your complete history.'}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('generator')}
                  className="orange-glow-btn inline-flex items-center gap-2 rounded-xl bg-[#F47521] px-6 py-3.5 text-sm font-semibold text-white whitespace-nowrap"
                >
                  Generate Account
                  <ArrowRight className="h-4 w-4" />
                </button>
                {config.site.redeemSectionEnabled && (
                  <button
                    type="button"
                    onClick={() => onNavigate('redeem')}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-black/45 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/65 whitespace-nowrap"
                  >
                    <Ticket className="h-4 w-4 text-[#FF8938]" />
                    Redeem Code
                  </button>
                )}
              </div>
            </div>

            <div className="hidden lg:col-span-4 lg:block">
              <div className="glass-panel rounded-2xl p-6">
                <div className="text-xs font-medium text-[#9A9AA8]">Member Snapshot</div>
                {user ? (
                  <div className="mt-4 space-y-4">
                    <div>
                      <div className="text-sm font-semibold text-white">{user.username}</div>
                      <div className="font-mono text-xs text-[#FF8224]">{user.publicId}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-4 text-sm">
                      <div>
                        <div className="text-xs text-[#8C8C9C]">Today</div>
                        <div className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                          {user.dailyUsedCount}/{user.dailyLimit}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#8C8C9C]">Points</div>
                        <div className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                          {user.rewardPoints}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('profile')}
                      className="w-full rounded-xl bg-white/[0.07] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12]"
                    >
                      {user.dailyRewardClaimedToday ? 'Open Profile & Referrals' : 'Claim Daily Reward'}
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    <p className="text-sm leading-relaxed text-[#B8B8C6]">
                      Create a free member account to receive a unique ID, unlock daily rewards, and
                      save generated codes securely.
                    </p>
                    <button
                      type="button"
                      onClick={onRequireAuth}
                      className="w-full rounded-xl bg-white/[0.08] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.14]"
                    >
                      Sign In or Register
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Live Metrics Strip */}
      {sections.stats && (
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
            <div className="text-xs text-[#8C8C9C]">Available Rewards</div>
            <div className="mt-2 font-display text-3xl font-semibold text-[#FF8224]">
              <AnimatedCounter value={config.stats.availableRewards} />
            </div>
            <div className="mt-1 text-xs text-[#6E6E7C]">Ready for generation</div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
            <div className="text-xs text-[#8C8C9C]">Total Generations</div>
            <div className="mt-2 font-display text-3xl font-semibold text-white">
              <AnimatedCounter value={config.stats.totalGenerations} />
            </div>
            <div className="mt-1 text-xs text-[#6E6E7C]">Recorded all-time</div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
            <div className="text-xs text-[#8C8C9C]">Active Promo Codes</div>
            <div className="mt-2 font-display text-3xl font-semibold text-white">
              <AnimatedCounter value={config.stats.availableRedeemCodes} />
            </div>
            <div className="mt-1 text-xs text-[#6E6E7C]">Available on Redeem</div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
            <div className="text-xs text-[#8C8C9C]">Registered Members</div>
            <div className="mt-2 font-display text-3xl font-semibold text-white">
              <AnimatedCounter value={config.stats.totalUsers} />
            </div>
            <div className="mt-1 text-xs text-[#6E6E7C]">Verified accounts</div>
          </div>
        </section>
      )}

      {/* Search & Recently Added Rewards (Safe Metadata Only) */}
      {sections.recent_rewards && (
        <section className="space-y-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="font-display text-2xl font-semibold text-white">Browse Rewards</h2>
              <p className="mt-1 text-sm text-[#9A9AA8]">
                Search available inventory by title or category. Codes remain protected until rolled.
              </p>
            </div>
            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rewards..."
                className="w-full rounded-xl border border-white/10 bg-[#101014] py-2.5 pl-10 pr-4 text-sm text-white outline-none transition-colors placeholder:text-white/30 focus:border-[#FF6B00]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBrowseCategory('all')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                browseCategory === 'all'
                  ? 'bg-[#FF6B00] text-white'
                  : 'bg-white/[0.05] text-[#B8B8C6] hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              All
            </button>
            {config.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setBrowseCategory(cat.slug)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  browseCategory === cat.slug
                    ? 'bg-[#FF6B00] text-white'
                    : 'bg-white/[0.05] text-[#B8B8C6] hover:bg-white/[0.1] hover:text-white'
                }`}
              >
                {cat.name} · {cat.availableCount ?? 0}
              </button>
            ))}
          </div>

          {searching ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-32 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
              ))}
            </div>
          ) : browseResults.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#101014] px-6 py-12 text-center">
              <p className="text-sm text-[#9A9AA8]">
                {searchQuery || browseCategory !== 'all'
                  ? 'No active rewards match your current filter.'
                  : 'No reward codes have been stocked yet. Administrators can add codes from the Admin Console.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {browseResults.map((reward) => (
                <motion.div
                  key={reward.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#101014] p-5 transition-colors hover:border-white/15"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#8C8C9C]">
                      <span className="text-[#FF8224]">{reward.categoryName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{reward.usageType === 'reusable' ? 'Reusable' : 'Single-use'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{reward.remainingUses} left</span>
                    </div>
                    <h3 className="mt-2 font-display text-lg font-semibold text-white">{reward.title}</h3>
                    {reward.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#9A9AA8]">
                        {reward.description}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs">
                    <span className="text-[#6E6E7C]">
                      {reward.expiresAt ? `Expires ${formatShortDate(reward.expiresAt)}` : 'No expiry'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('generator')}
                      className="font-medium text-[#FF8224] transition-colors hover:text-[#FFA258]"
                    >
                      Roll now
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Announcements */}
      {sections.announcements && config.announcements.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold text-white">Announcements</h2>
          <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#101014]">
            {config.announcements.map((a) => (
              <div key={a.id} className="p-5">
                <div className="flex items-center gap-2 text-xs text-[#8C8C9C]">
                  <span className={a.tone === 'warning' ? 'text-amber-400' : a.tone === 'promo' ? 'text-[#FF8224]' : 'text-sky-400'}>
                    {a.tone === 'promo' ? 'Drop Update' : a.tone === 'warning' ? 'Notice' : 'Announcement'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatShortDate(a.created_at)}</span>
                </div>
                <h3 className="mt-1.5 font-display text-base font-semibold text-white">{a.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[#9A9AA8]">{a.message}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* FAQ + Support Split */}
      {sections.faq && (
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <h2 className="font-display text-2xl font-semibold text-white">Frequently Asked Questions</h2>
            {config.faqs.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#101014] p-6 text-sm text-[#9A9AA8]">
                <div className="flex items-center gap-2 text-white">
                  <HelpCircle className="h-4 w-4 text-[#FF8224]" />
                  No FAQs published yet
                </div>
                <p className="mt-1.5">
                  Administrators can add and organize FAQ entries from Website Management.
                </p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#101014]">
                {config.faqs.map((faq) => {
                  const isOpen = openFaq === faq.id;
                  return (
                    <div key={faq.id}>
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? null : faq.id)}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-white transition-colors hover:bg-white/[0.02]"
                      >
                        <span>{faq.question}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#9A9AA8] transition-transform ${
                            isOpen ? 'rotate-180 text-[#FF8224]' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-5 pb-4 text-sm leading-relaxed text-[#9A9AA8]">
                          {faq.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
              <h3 className="font-display text-lg font-semibold text-white">Need Assistance?</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#9A9AA8]">
                Have questions about a redeemed code, daily generation quota, or referral bonuses?
                Reach out to platform support.
              </p>
              {config.site.supportUsername && (
                <div className="mt-4 rounded-xl bg-white/[0.04] px-3.5 py-2.5 text-xs text-[#C4C4D2]">
                  Support Telegram:{' '}
                  <span className="font-mono font-medium text-white">
                    {config.site.supportUsername}
                  </span>
                </div>
              )}
              {config.site.supportUrl && (
                <a
                  href={config.site.supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white/[0.08] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.14]"
                >
                  Contact Support on Telegram
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
              <div className="mt-5 flex items-center gap-4 border-t border-white/[0.07] pt-4 text-xs text-[#8C8C9C]">
                <button
                  type="button"
                  onClick={() => onNavigate('terms')}
                  className="transition-colors hover:text-white"
                >
                  Terms & Conditions
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('privacy')}
                  className="transition-colors hover:text-white"
                >
                  Privacy Policy
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// HISTORY VIEW (Generations, Redemptions, Copy History)
// -----------------------------------------------------------------------------

export function HistoryView({
  user,
  onRequireAuth,
}: {
  user: UserProfile | null;
  onRequireAuth: () => void;
}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'generations' | 'redemptions' | 'copies'>('generations');
  const [generations, setGenerations] = useState<GenerationHistoryItem[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionHistoryItem[]>([]);
  const [copies, setCopies] = useState<CopyHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [g, r, c] = await Promise.all([
        api.get<{ generations: GenerationHistoryItem[] }>('/api/user/generations'),
        api.get<{ redemptions: RedemptionHistoryItem[] }>('/api/user/redemptions'),
        api.get<{ history: CopyHistoryItem[] }>('/api/user/copy-history'),
      ]);
      setGenerations(g.generations);
      setRedemptions(r.redemptions);
      setCopies(c.history);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCopy = async (key: string, label: string, code: string, sourceType: 'generation' | 'redeem') => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopiedKey(key);
      notify('Code copied to clipboard.', 'success');
      api
        .post('/api/user/copy-history', {
          sourceType,
          label,
          codePreview: code.slice(0, 6) + '••••',
        })
        .then(loadAll)
        .catch(() => {});
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/[0.08] bg-[#101014] px-6 py-16 text-center">
        <ShieldCheck className="mx-auto h-9 w-9 text-[#FF8224]" />
        <h1 className="mt-4 font-display text-2xl font-semibold text-white">Sign in to view history</h1>
        <p className="mt-2 text-sm text-[#9A9AA8]">
          Your generated rewards, claimed promo codes, and copy activity are stored securely on your account.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="orange-glow-btn mt-6 rounded-xl bg-[#FF6B00] px-6 py-3 text-sm font-semibold text-white"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold text-white">Activity History</h1>
          <p className="mt-1.5 text-sm text-[#9A9AA8]">
            Review every generated reward, claimed promo code, and clipboard copy recorded for {user.username}.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[#101014] p-1 border border-white/[0.08]">
          {[
            { id: 'generations', label: `Generations (${generations.length})` },
            { id: 'redemptions', label: `Redemptions (${redemptions.length})` },
            { id: 'copies', label: `Copy Log (${copies.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as 'generations' | 'redemptions' | 'copies')}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.id ? 'bg-[#1D1D25] text-white' : 'text-[#9A9AA8] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
          ))}
        </div>
      ) : tab === 'generations' ? (
        generations.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] px-6 py-14 text-center text-sm text-[#9A9AA8]">
            You haven’t generated any rewards yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.07] text-xs font-medium text-[#8C8C9C]">
                  <th className="px-5 py-3.5">Reward</th>
                  <th className="px-5 py-3.5">Category</th>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Generated</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {generations.map((g) => (
                  <tr key={g.public_id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5 font-medium text-white">{g.reward_title}</td>
                    <td className="px-5 py-3.5 text-[#9A9AA8]">{g.category_name || 'General'}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-white">{g.code_snapshot}</td>
                    <td className="px-5 py-3.5 text-xs text-[#8C8C9C] tabular-nums">
                      {formatDateTime(g.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleCopy(g.public_id, g.reward_title, g.code_snapshot, 'generation')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#FF6B00]"
                      >
                        {copiedKey === g.public_id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedKey === g.public_id ? 'Copied' : 'Copy'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'redemptions' ? (
        redemptions.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] px-6 py-14 text-center text-sm text-[#9A9AA8]">
            You haven’t claimed any promotional codes yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.07] text-xs font-medium text-[#8C8C9C]">
                  <th className="px-5 py-3.5">Promotion</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Claimed</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {redemptions.map((r) => (
                  <tr key={r.public_id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5 font-medium text-white">{r.title}</td>
                    <td className="px-5 py-3.5 text-[#9A9AA8]">
                      {r.usage_type === 'single_use' ? 'Single-use' : 'Reusable'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-white">{r.code_snapshot}</td>
                    <td className="px-5 py-3.5 text-xs text-[#8C8C9C] tabular-nums">
                      {formatDateTime(r.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleCopy(r.public_id, r.title, r.code_snapshot, 'redeem')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#FF6B00]"
                      >
                        {copiedKey === r.public_id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedKey === r.public_id ? 'Copied' : 'Copy'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : copies.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] px-6 py-14 text-center text-sm text-[#9A9AA8]">
          No copy events recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#101014]">
          {copies.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
              <div>
                <div className="font-medium text-white">{c.label}</div>
                <div className="mt-0.5 text-xs text-[#8C8C9C]">
                  {c.source_type === 'generation'
                    ? 'Generated Reward'
                    : c.source_type === 'redeem'
                    ? 'Promo Code'
                    : 'Referral Code'}{' '}
                  · <span className="font-mono">{c.code_preview}</span>
                </div>
              </div>
              <div className="text-xs text-[#8C8C9C] tabular-nums">{formatDateTime(c.created_at)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// PROFILE, DAILY REWARD, REFERRALS & NOTIFICATIONS VIEW
// -----------------------------------------------------------------------------

export function ProfileView({
  config,
  user,
  onRequireAuth,
  onUserUpdated,
}: {
  config: PublicConfigResponse;
  user: UserProfile | null;
  onRequireAuth: () => void;
  onUserUpdated: (user: UserProfile) => void;
}) {
  const { notify } = useToast();
  const { firebaseUser, cloudProfile, isFirebaseAdmin, signInWithGoogle, signOutFirebase } =
    useFirebase();
  const [usernameInput, setUsernameInput] = useState(user?.username || '');
  const [savingName, setSavingName] = useState(false);
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [referrals, setReferrals] = useState<ReferralEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    setUsernameInput(user?.username || '');
  }, [user?.username]);

  const loadExtras = useCallback(async () => {
    if (!user) return;
    try {
      const [refRes, notifRes] = await Promise.all([
        api.get<{ referrals: ReferralEntry[] }>('/api/user/referrals'),
        api.get<{ notifications: NotificationItem[] }>('/api/user/notifications'),
      ]);
      setReferrals(refRes.referrals);
      setNotifications(notifRes.notifications);
    } catch {
      // Non-fatal
    }
  }, [user]);

  useEffect(() => {
    loadExtras();
  }, [loadExtras]);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="rounded-3xl border border-white/[0.08] bg-[#101014] px-6 py-16 text-center">
          <Users className="mx-auto h-9 w-9 text-[#FF8224]" />
          <h1 className="mt-4 font-display text-2xl font-semibold text-white">Member Profile</h1>
          <p className="mt-2 text-sm text-[#9A9AA8]">
            Sign in or register to unlock your unique Member ID, daily reward streak, referral bonuses, and notifications center.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onRequireAuth}
              className="orange-glow-btn rounded-xl bg-[#FF6B00] px-6 py-3 text-sm font-semibold text-white"
            >
              Sign In / Register
            </button>
            {!firebaseUser && (
              <button
                type="button"
                disabled={googleBusy}
                onClick={async () => {
                  setGoogleBusy(true);
                  try {
                    const u = await signInWithGoogle();
                    notify(`Connected ${u.email || 'Google account'} with Firebase.`, 'success');
                  } catch {
                    notify('Google sign-in was cancelled or blocked.', 'error');
                  } finally {
                    setGoogleBusy(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-5 py-3 text-sm font-medium text-white hover:bg-white/[0.1] disabled:opacity-60"
              >
                <Cloud className="h-4 w-4 text-[#FF8938]" />
                {googleBusy ? 'Connecting...' : 'Connect with Google'}
              </button>
            )}
          </div>
        </div>

        {firebaseUser && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-5 py-4 text-sm">
            <div>
              <div className="flex items-center gap-2 font-medium text-emerald-300">
                <Cloud className="h-4 w-4" />
                Firebase Cloud Connected
              </div>
              <div className="mt-1 text-xs text-[#C4C4D2]">
                {firebaseUser.email}
                {cloudProfile?.publicId ? ` · ${cloudProfile.publicId}` : ''}
                {isFirebaseAdmin ? ' · Verified Admin' : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => signOutFirebase().then(() => notify('Signed out of Firebase.', 'info'))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.12]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Disconnect
            </button>
          </div>
        )}
      </div>
    );
  }

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    try {
      const res = await api.patch<{ user: UserProfile }>('/api/user/profile', {
        username: usernameInput,
      });
      onUserUpdated(res.user);
      notify('Username updated.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to update username.', 'error');
    } finally {
      setSavingName(false);
    }
  };

  const handleClaimDaily = async () => {
    setClaimingDaily(true);
    try {
      const res = await api.post<{
        reward: { bonusGens: number; pointsAwarded: number; streakDay: number };
        user: UserProfile;
      }>('/api/user/daily-reward');
      onUserUpdated(res.user);
      notify(
        `Day ${res.reward.streakDay} streak! +${res.reward.bonusGens} generation & +${res.reward.pointsAwarded} points.`,
        'success'
      );
      loadExtras();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not claim daily reward.', 'error');
    } finally {
      setClaimingDaily(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post('/api/user/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      onUserUpdated({ ...user, unreadNotifications: 0 });
      notify('Notifications marked as read.', 'info');
    } catch {
      // Ignore
    }
  };

  const usagePct = user.dailyLimit > 0 ? Math.min(100, Math.round((user.dailyUsedCount / user.dailyLimit) * 100)) : 100;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Top Profile Card */}
      <div className="flex flex-col gap-6 rounded-3xl border border-white/[0.08] bg-[#101014] p-6 md:flex-row md:items-center md:justify-between md:p-8">
        <div className="flex items-center gap-5">
          <img
            src={user.avatarUrl || DEFAULT_AVATAR}
            alt={user.username}
            referrerPolicy="no-referrer"
            className="h-20 w-20 shrink-0 rounded-2xl border border-white/10 object-cover"
          />
          <div>
            <h1 className="font-display text-2xl font-semibold text-white">{user.username}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9A9AA8]">
              <span>{user.email}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#FF8224]">{user.publicId}</span>
              <button
                type="button"
                onClick={async () => {
                  if (await copyToClipboard(user.publicId)) {
                    notify('Unique Member ID copied.', 'success');
                  }
                }}
                aria-label="Copy unique user ID"
                className="text-white/45 transition-colors hover:text-white"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 text-xs text-[#6E6E7C]">
              Member since {formatShortDate(user.createdAt)} · {user.rewardPoints} points · {user.streakDays}-day streak
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveUsername} className="flex w-full gap-2 md:w-auto">
          <input
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            minLength={3}
            maxLength={28}
            className="w-full rounded-xl border border-white/10 bg-[#0A0A0E] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00] md:w-48"
          />
          <button
            type="submit"
            disabled={savingName || usernameInput === user.username}
            className="shrink-0 rounded-xl bg-white/[0.08] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.14] disabled:opacity-40 whitespace-nowrap"
          >
            {savingName ? 'Saving...' : 'Save'}
          </button>
        </form>
      </div>

      {/* Quota + Daily Reward Row */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white">Daily Generation Quota</h2>
            <span className="font-mono text-sm font-semibold text-[#FF8224] tabular-nums">
              {user.dailyUsedCount} / {user.dailyLimit}
            </span>
          </div>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-[#FF6B00] transition-transform duration-300 origin-left"
              style={{ width: `${usagePct}%` }}
            />
          </div>
          <p className="mt-3 text-xs text-[#8C8C9C]">
            {user.dailyRemaining} generation{user.dailyRemaining === 1 ? '' : 's'} remaining today.
            {user.bonusDailyLimit > 0 && ` Includes +${user.bonusDailyLimit} bonus generations.`}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Daily Reward Bonus</h2>
              <Gift className="h-5 w-5 text-[#FF8224]" />
            </div>
            <p className="mt-2 text-sm text-[#9A9AA8]">
              Claim once per day to receive +{config.site.dailyRewardBonusGens} bonus generation and +
              {config.site.dailyRewardPoints} points (plus streak bonuses).
            </p>
          </div>
          <button
            type="button"
            disabled={user.dailyRewardClaimedToday || claimingDaily}
            onClick={handleClaimDaily}
            className="orange-glow-btn mt-5 w-full rounded-xl bg-[#FF6B00] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-[#8C8C9C] disabled:shadow-none"
          >
            {user.dailyRewardClaimedToday
              ? 'Already Claimed Today'
              : claimingDaily
              ? 'Claiming...'
              : 'Claim Daily Reward'}
          </button>
        </div>
      </div>

      {/* Firebase Cloud Sync Row */}
      <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-[#101014] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Cloud className={`h-4 w-4 ${firebaseUser ? 'text-emerald-400' : 'text-[#FF8938]'}`} />
            Firebase Cloud Sync
          </div>
          {firebaseUser ? (
            <p className="mt-1 truncate text-xs text-[#A4A4B4]">
              Linked to <span className="font-mono text-white">{firebaseUser.email}</span>
              {cloudProfile?.publicId && (
                <>
                  {' '}
                  · ID <span className="font-mono text-[#FF8938]">{cloudProfile.publicId}</span>
                </>
              )}
              {' '}
              · Project <span className="font-mono text-white/80">{FIREBASE_CONFIG_META.projectId}</span>
              {isFirebaseAdmin && <span className="ml-2 text-emerald-400">· Admin</span>}
            </p>
          ) : (
            <p className="mt-1 text-xs text-[#8C8C9C]">
              Link your Google account to sync your profile with Cloud Firestore ({FIREBASE_CONFIG_META.projectId}).
            </p>
          )}
        </div>
        {firebaseUser ? (
          <button
            type="button"
            onClick={() => signOutFirebase().then(() => notify('Disconnected Google Cloud sync.', 'info'))}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.1] whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Disconnect Google
          </button>
        ) : (
          <button
            type="button"
            disabled={googleBusy}
            onClick={async () => {
              setGoogleBusy(true);
              try {
                const u = await signInWithGoogle();
                notify(`Linked ${u.email || 'Google account'} with Firebase.`, 'success');
              } catch {
                notify('Google sign-in was cancelled or blocked.', 'error');
              } finally {
                setGoogleBusy(false);
              }
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#F47521] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#FF8938] disabled:opacity-60 whitespace-nowrap"
          >
            <Cloud className="h-3.5 w-3.5" />
            {googleBusy ? 'Connecting...' : 'Link Google Account'}
          </button>
        )}
      </div>

      {/* Referrals & Notifications */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <h2 className="font-display text-lg font-semibold text-white">Referral Program</h2>
          <p className="mt-1.5 text-sm text-[#9A9AA8]">
            Share your code. Earn +{config.site.referralBonusGens} daily generations and +
            {config.site.referralPoints} points for each new member who registers.
          </p>

          <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-[#0A0A0E] p-3">
            <code className="flex-1 font-mono text-base font-semibold tracking-widest text-white">
              {user.referralCode}
            </code>
            <button
              type="button"
              onClick={async () => {
                if (await copyToClipboard(user.referralCode)) {
                  notify('Referral code copied.', 'success');
                  api
                    .post('/api/user/copy-history', {
                      sourceType: 'referral',
                      label: 'Referral Code',
                      codePreview: user.referralCode,
                    })
                    .catch(() => {});
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#FF8224]"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Code
            </button>
          </div>

          <div className="mt-5 border-t border-white/[0.07] pt-4">
            <div className="mb-3 text-xs font-medium text-[#8C8C9C]">
              Referral History ({referrals.length})
            </div>
            {referrals.length === 0 ? (
              <p className="text-xs text-[#6E6E7C]">No referrals recorded yet.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] text-sm">
                {referrals.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-medium text-white">{r.referred_username}</div>
                      <div className="font-mono text-xs text-[#8C8C9C]">{r.referred_public_id}</div>
                    </div>
                    <div className="text-right text-xs text-emerald-400 tabular-nums">
                      +{r.bonus_awarded} gens · +{r.points_awarded} pts
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#FF8224]" />
              <h2 className="font-display text-lg font-semibold text-white">Notifications Center</h2>
            </div>
            {notifications.some((n) => !n.is_read) && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-medium text-[#FF8224] hover:text-[#FFA258]"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {notifications.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#8C8C9C]">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-xl border p-3.5 text-sm ${
                    n.is_read
                      ? 'border-white/[0.06] bg-white/[0.02] text-[#A4A4B4]'
                      : 'border-[#FF6B00]/30 bg-[#FF6B00]/[0.07] text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{n.title}</span>
                    <span className="text-[11px] text-[#8C8C9C] tabular-nums">
                      {formatDateTime(n.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#B4B4C4]">{n.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// LEGAL VIEW (Terms & Privacy from Admin Settings)
// -----------------------------------------------------------------------------

export function LegalView({
  title,
  content,
  onBack,
}: {
  title: string;
  content: string;
  onBack: () => void;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-medium text-[#FF8224] hover:text-[#FFA258]"
      >
        ← Back to Dashboard
      </button>
      <div className="rounded-3xl border border-white/[0.08] bg-[#101014] p-7 md:p-10">
        <h1 className="font-display text-3xl font-semibold text-white">{title}</h1>
        <div className="mt-6 whitespace-pre-line text-sm leading-7 text-[#C4C4D2]">
          {content || 'No document content has been configured yet.'}
        </div>
      </div>
    </div>
  );
}
