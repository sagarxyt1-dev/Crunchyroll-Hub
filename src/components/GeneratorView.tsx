import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Gift,
  History,
  Lock,
  PackageX,
  RotateCw,
  ShieldCheck,
} from 'lucide-react';
import { api, ApiError, copyToClipboard, formatDateTime } from '../lib/api';
import type {
  AppView,
  GenerationResult,
  PublicConfigResponse,
  UserProfile,
} from '../types';
import { AnimatedCounter } from './AnimatedCounter';
import { useToast } from './ToastContext';

const CHAMBER_BG = '/src/assets/images/cr_generator_anime_bg_1798209773459.jpg';
const REEL_GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomMaskString(length = 14): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    if (i === 4 || i === 9) {
      out += '-';
    } else {
      out += REEL_GLYPHS[Math.floor(Math.random() * REEL_GLYPHS.length)];
    }
  }
  return out;
}

interface GeneratorViewProps {
  config: PublicConfigResponse;
  user: UserProfile | null;
  onRequireAuth: () => void;
  onNavigate: (view: AppView) => void;
  onDataChanged: () => void;
}

export function GeneratorView({
  config,
  user,
  onRequireAuth,
  onNavigate,
  onDataChanged,
}: GeneratorViewProps) {
  const { notify } = useToast();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [rolling, setRolling] = useState(false);
  const [rollingDisplay, setRollingDisplay] = useState('••••-••••-••••');
  const [reelIndex, setReelIndex] = useState(0);
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const intervalRef = useRef<number | null>(null);

  const categoryObj = config.categories.find((c) => c.slug === selectedCategory);
  const selectedStock =
    selectedCategory === 'all'
      ? config.stats.availableRewards
      : categoryObj?.availableCount || 0;

  useEffect(() => {
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, []);

  const handleGenerate = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (config.site.maintenanceMode) {
      setErrorMsg(config.site.maintenanceMessage || 'Generator is paused for maintenance.');
      return;
    }

    setErrorMsg('');
    setResult(null);
    setCopied(false);
    setRolling(true);

    const animMs = config.site.generatorAnimationMs || 2600;
    const startAt = Date.now();
    const reelLabels =
      config.recentRewards.length > 0
        ? config.recentRewards.map((r) => r.title)
        : ['Checking vault inventory', 'Selecting authorized reward', 'Preparing verified code'];

    intervalRef.current = window.setInterval(() => {
      setRollingDisplay(randomMaskString(14));
      setReelIndex((prev) => (prev + 1) % reelLabels.length);
    }, 65);

    try {
      const apiResult = await api.post<GenerationResult>('/api/generator/roll', {
        category: selectedCategory,
      });

      const elapsed = Date.now() - startAt;
      const waitMs = Math.max(0, animMs - elapsed);
      if (waitMs > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, waitMs));
      }

      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      setRolling(false);
      setResult(apiResult);
      notify(`Reward unlocked: ${apiResult.rewardTitle}`, 'success');
      onDataChanged();
    } catch (err) {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setRolling(false);
      const message = err instanceof ApiError ? err.message : 'Unable to generate a reward right now.';
      setErrorMsg(message);
      notify(message, 'error');
      onDataChanged();
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const ok = await copyToClipboard(result.code);
    if (ok) {
      setCopied(true);
      notify('Reward code copied to clipboard.', 'success');
      api
        .post('/api/user/copy-history', {
          sourceType: 'generation',
          label: result.rewardTitle,
          codePreview: result.code.slice(0, 6) + '••••',
        })
        .catch(() => {});
      window.setTimeout(() => setCopied(false), 2400);
    } else {
      notify('Could not access clipboard. Select the code manually.', 'error');
    }
  };

  const reelLabels =
    config.recentRewards.length > 0
      ? config.recentRewards.map((r) => r.title)
      : ['Scanning authorized vault', 'Verifying reward availability', 'Finalizing selection'];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white md:text-4xl">
            Generate Account
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9A9AA8]">
            Select an available category and spin the vault. Each roll pulls one authorized account
            directly from server-side inventory and saves it permanently to your history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('history')}
          className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-white/10 bg-[#131318] px-4 py-2.5 text-sm font-medium text-[#E5E5EC] transition-colors hover:border-white/20 hover:bg-[#191921] sm:self-auto whitespace-nowrap"
        >
          <History className="h-4 w-4 text-[#FF8224]" />
          View History
        </button>
      </div>

      {/* Live Quota & Inventory Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs font-medium text-[#8C8C9C]">Available Inventory</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={config.stats.availableRewards} />
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs font-medium text-[#8C8C9C]">Category Stock</div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#FF8224]">
            <AnimatedCounter value={selectedStock} />
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs font-medium text-[#8C8C9C]">Daily Usage</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white tabular-nums">
            {user ? `${user.dailyUsedCount} / ${user.dailyLimit}` : `0 / ${config.site.defaultDailyLimit}`}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs font-medium text-[#8C8C9C]">Your Total Rolls</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={user ? user.totalGenerations : 0} />
          </div>
        </div>
      </div>

      {/* Interactive Chamber */}
      <div className="relative overflow-hidden rounded-3xl border border-[#F47521]/25 bg-[#08080C] shadow-[0_0_50px_rgba(244,117,33,0.12)]">
        <img
          src={CHAMBER_BG}
          alt="Crunchyroll orange anime energy portal"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07070A]/90 via-[#07070A]/55 to-[#07070A]/50" />

        <div className="relative z-10 p-6 md:p-10">
          {/* Category Filter Segmented Bar */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={rolling}
              onClick={() => setSelectedCategory('all')}
              className={`rounded-xl px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-[#FF6B00] text-white'
                  : 'bg-white/[0.06] text-[#C8C8D4] hover:bg-white/[0.11] hover:text-white'
              }`}
            >
              All Categories ({config.stats.availableRewards})
            </button>
            {config.categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                disabled={rolling}
                onClick={() => setSelectedCategory(cat.slug)}
                className={`rounded-xl px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedCategory === cat.slug
                    ? 'bg-[#FF6B00] text-white'
                    : 'bg-white/[0.06] text-[#C8C8D4] hover:bg-white/[0.11] hover:text-white'
                }`}
              >
                {cat.name} ({cat.availableCount ?? 0})
              </button>
            ))}
          </div>

          {/* Rolling Slot Machine Stage */}
          <div className="mx-auto mt-8 max-w-2xl rounded-2xl border border-white/10 bg-[#0A0A0E]/85 p-6 text-center backdrop-blur-xl md:p-9">
            <AnimatePresence mode="wait">
              {rolling ? (
                <motion.div
                  key="rolling"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="space-y-4 py-4"
                >
                  <div className="text-xs font-medium text-[#FF8224]">
                    Selecting an authorized reward code...
                  </div>
                  <div className="mx-auto max-w-md overflow-hidden rounded-xl border border-[#FF6B00]/45 bg-black/70 px-6 py-5 shadow-[0_0_40px_rgba(255,107,0,0.22)]">
                    <div className="font-mono text-2xl font-semibold tracking-[0.14em] text-white tabular-nums md:text-3xl">
                      {rollingDisplay}
                    </div>
                  </div>
                  <motion.div
                    key={reelIndex}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.14 }}
                    className="h-5 text-sm text-[#A5A5B4]"
                  >
                    {reelLabels[reelIndex]}
                  </motion.div>
                </motion.div>
              ) : result ? (
                <motion.div
                  key="result"
                  initial={{ opacity: 0, scale: 0.94, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-5 py-2"
                >
                  <div className="inline-flex items-center gap-2 text-sm font-medium text-emerald-400">
                    <ShieldCheck className="h-4 w-4" />
                    Reward Unlocked · {result.categoryName}
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-white md:text-3xl">
                    {result.rewardTitle}
                  </h2>

                  <div className="mx-auto flex max-w-lg flex-col items-stretch gap-3 rounded-xl border border-[#FF6B00]/50 bg-black/65 p-3 sm:flex-row sm:items-center">
                    <code className="flex-1 select-all break-all px-3 py-2 text-center font-mono text-lg font-semibold tracking-wider text-white sm:text-left">
                      {result.code}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                        copied
                          ? 'bg-emerald-500 text-white'
                          : 'bg-[#FF6B00] text-white hover:bg-[#FF8224]'
                      }`}
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      {copied ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>

                  <div className="mx-auto max-w-lg rounded-xl bg-white/[0.04] p-4 text-left text-xs leading-relaxed text-[#C4C4D2]">
                    <div className="mb-1 font-medium text-white">Redemption Instructions</div>
                    {result.redeemInstructions}
                  </div>

                  <div className="text-xs text-[#8C8C9C] tabular-nums">
                    ID: {result.generationId} · Recorded {formatDateTime(result.createdAt)} ·{' '}
                    {result.remainingInventory} remaining in vault
                  </div>
                </motion.div>
              ) : selectedStock === 0 ? (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="space-y-3 py-6"
                >
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.05] text-[#FF8224]">
                    <PackageX className="h-7 w-7" />
                  </div>
                  <h2 className="font-display text-xl font-semibold text-white">
                    Inventory is currently empty
                  </h2>
                  <p className="mx-auto max-w-md text-sm text-[#9A9AA8]">
                    {selectedCategory === 'all'
                      ? 'No authorized reward codes are available right now. Check back after the next admin restock or visit the Redeem page for promotional codes.'
                      : 'This category has no available codes right now. Switch to another category or check back soon.'}
                  </p>
                  <div className="pt-2 flex flex-col items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate('redeem')}
                      className="orange-glow-btn inline-flex items-center gap-2 rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#FF8938]"
                    >
                      Redeem Code
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <p className="text-xs text-[#C4C4D2]">
                      For a redeem code, contact{' '}
                      <a
                        href={config.site.supportUrl || 'https://t.me/ruhiiiii00'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono font-semibold text-[#FF8938] underline decoration-[#F47521]/50 underline-offset-2 hover:text-white"
                      >
                        {config.site.supportUsername || '@ruhiiiii00'}
                      </a>{' '}
                      on Telegram.
                    </p>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="ready"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="space-y-4 py-5"
                >
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF6B00]/15 text-[#FF8224]">
                    <Gift className="h-7 w-7" />
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-white">
                    Ready to roll
                  </h2>
                  <div className="mx-auto max-w-md rounded-xl border border-white/10 bg-black/50 px-6 py-4 font-mono text-xl tracking-[0.18em] text-white/40">
                    ••••-••••-••••
                  </div>
                  <p className="text-sm text-[#9A9AA8]">
                    {selectedStock} authorized code{selectedStock === 1 ? '' : 's'} ready in{' '}
                    {selectedCategory === 'all' ? 'the vault' : categoryObj?.name}.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {errorMsg && !rolling && (
              <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-left text-sm text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Primary CTA */}
            <div className="mt-7 flex flex-col items-center gap-3">
              {user ? (
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={rolling || config.site.maintenanceMode || selectedStock === 0}
                  className="orange-glow-btn inline-flex min-w-[220px] items-center justify-center gap-2.5 rounded-2xl bg-[#FF6B00] px-8 py-4 text-base font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
                >
                  <RotateCw className={`h-5 w-5 ${rolling ? 'animate-spin' : ''}`} />
                  {rolling ? 'Generating...' : result ? 'Generate Again' : 'Generate Account'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="orange-glow-btn inline-flex min-w-[220px] items-center justify-center gap-2.5 rounded-2xl bg-[#F47521] px-8 py-4 text-base font-semibold text-white"
                >
                  <Lock className="h-5 w-5" />
                  Sign In to Generate Account
                </button>
              )}

              {user && user.dailyRemaining === 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="text-xs font-medium text-[#FF8224] transition-colors hover:text-[#FFA258]"
                >
                  Out of daily spins? Claim your daily bonus or invite a friend
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
