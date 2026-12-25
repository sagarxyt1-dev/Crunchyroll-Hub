import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Clock, Copy, ExternalLink, KeyRound, Lock, Send, Ticket } from 'lucide-react';
import { api, ApiError, copyToClipboard, formatShortDate } from '../lib/api';
import type { PublicConfigResponse, RedeemCodePublic, UserProfile } from '../types';
import { useToast } from './ToastContext';

const REDEEM_BANNER = '/src/assets/images/cr_redeem_anime_bg_1798209774963.jpg';

interface RedeemViewProps {
  config: PublicConfigResponse;
  user: UserProfile | null;
  onRequireAuth: () => void;
  onDataChanged: () => void;
}

interface RedeemedResult {
  redemptionId: string;
  title: string;
  code: string;
  redeemInstructions: string;
  alreadyClaimed: boolean;
}

export function RedeemView({ config, user, onRequireAuth, onDataChanged }: RedeemViewProps) {
  const { notify } = useToast();
  const [codes, setCodes] = useState<RedeemCodePublic[]>([]);
  const [enabled, setEnabled] = useState(config.site.redeemSectionEnabled);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Manual code entry state
  const [manualCode, setManualCode] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);
  const [redeemError, setRedeemError] = useState('');
  const [redeemedResult, setRedeemedResult] = useState<RedeemedResult | null>(null);
  const [copiedResult, setCopiedResult] = useState(false);

  const supportUsername = config.site.supportUsername || '@ruhiiiii00';
  const supportUrl = config.site.supportUrl || 'https://t.me/ruhiiiii00';

  const loadCodes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<{ enabled: boolean; codes: RedeemCodePublic[] }>('/api/redeem/codes');
      setEnabled(data.enabled);
      setCodes(data.codes);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load redeem codes.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadCodes();
  }, [loadCodes, user?.publicId]);

  const handleManualRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = manualCode.trim();
    if (!trimmed) {
      setRedeemError('Please enter your redeem code.');
      return;
    }
    setRedeemError('');
    setRedeemedResult(null);
    setSubmittingCode(true);
    try {
      const res = await api.post<RedeemedResult>('/api/redeem/submit', { code: trimmed });
      setRedeemedResult(res);
      setManualCode('');
      notify(
        res.alreadyClaimed
          ? 'This code is already saved in your Redemption History.'
          : `Redeemed "${res.title}" successfully!`,
        'success'
      );
      await loadCodes();
      onDataChanged();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not redeem this code.';
      setRedeemError(msg);
      notify(msg, 'error');
    } finally {
      setSubmittingCode(false);
    }
  };

  const handleCopyReusable = async (item: RedeemCodePublic) => {
    const ok = await copyToClipboard(item.displayCode);
    if (!ok) {
      notify('Unable to copy code automatically.', 'error');
      return;
    }
    setCopiedId(item.id);
    notify(`Copied code: ${item.displayCode}`, 'success');
    if (user) {
      api
        .post('/api/user/copy-history', {
          sourceType: 'redeem',
          label: item.title,
          codePreview: item.displayCode.slice(0, 12),
        })
        .catch(() => {});
      if (!item.claimedByUser && !item.isDepleted) {
        api
          .post('/api/redeem/claim', { id: item.id })
          .then(() => {
            loadCodes();
            onDataChanged();
          })
          .catch(() => {});
      }
    }
    window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2200);
  };

  const handleClaimSingleUse = async (item: RedeemCodePublic) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setClaimingId(item.id);
    try {
      const res = await api.post<{
        redemptionId: string;
        title: string;
        code: string;
        alreadyClaimed: boolean;
      }>('/api/redeem/claim', { id: item.id });

      await copyToClipboard(res.code);
      notify(
        res.alreadyClaimed
          ? 'Code copied from your redemption history.'
          : `Claimed & copied "${res.title}"!`,
        'success'
      );
      await loadCodes();
      onDataChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not claim this code.', 'error');
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Crunchyroll Vibe Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-[#F47521]/25 bg-[#0D0D12] shadow-[0_0_50px_rgba(244,117,33,0.1)]">
        <img
          src={REDEEM_BANNER}
          alt="Crunchyroll orange anime energy ribbons"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#07070A] via-[#07070A]/80 to-[#07070A]/25" />
        <div className="relative z-10 max-w-2xl p-7 md:p-11">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white md:text-4xl">
            Redeem Code
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#D0D0DC] md:text-base">
            Enter your redeem code below to claim your reward immediately. Need a redeem code?
            Contact{' '}
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono font-semibold text-[#FF8938] underline decoration-[#F47521]/60 underline-offset-2 hover:text-white"
            >
              {supportUsername}
            </a>{' '}
            on Telegram.
          </p>
        </div>
      </div>

      {/* Enter Redeem Code + Telegram Contact Row */}
      {enabled && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-white/10 bg-[#111117]/90 p-6 backdrop-blur-xl lg:col-span-8">
            <h2 className="font-display text-xl font-semibold text-white">Enter Your Redeem Code</h2>
            <p className="mt-1 text-sm text-[#9A9AA8]">
              Paste an active single-use or reusable code issued by the administrator.
            </p>

            <form onSubmit={handleManualRedeem} className="mt-5 flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => {
                  setManualCode(e.target.value);
                  if (redeemError) setRedeemError('');
                }}
                placeholder="Enter redeem code (e.g. CRH-XXXX-XXXX)"
                className="flex-1 rounded-xl border border-white/15 bg-[#08080C] px-4 py-3 font-mono text-sm tracking-wide text-white outline-none transition-colors placeholder:text-white/30 focus:border-[#F47521]"
              />
              <button
                type="submit"
                disabled={submittingCode}
                className="orange-glow-btn inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#F47521] px-6 py-3 text-sm font-semibold text-white disabled:opacity-60 whitespace-nowrap"
              >
                <KeyRound className="h-4 w-4" />
                {user ? (submittingCode ? 'Redeeming...' : 'Redeem Code') : 'Sign In to Redeem'}
              </button>
            </form>

            {redeemError && (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {redeemError}
              </div>
            )}

            {redeemedResult && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4"
              >
                <div className="text-xs font-medium text-emerald-400">
                  {redeemedResult.alreadyClaimed ? 'Already in your history' : 'Code redeemed successfully'}
                </div>
                <div className="mt-1 font-display text-lg font-semibold text-white">
                  {redeemedResult.title}
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <code className="flex-1 rounded-lg bg-black/50 px-3.5 py-2 font-mono text-sm text-white">
                    {redeemedResult.code}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await copyToClipboard(redeemedResult.code)) {
                        setCopiedResult(true);
                        notify('Code copied.', 'success');
                        window.setTimeout(() => setCopiedResult(false), 2000);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-400"
                  >
                    {copiedResult ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedResult ? 'Copied' : 'Copy Code'}
                  </button>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-[#D0D0DC]">
                  {redeemedResult.redeemInstructions}
                </p>
              </motion.div>
            )}
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-[#F47521]/30 bg-[#F47521]/[0.08] p-6 lg:col-span-4">
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F47521]/20 text-[#FF8938]">
                <Send className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-white">
                Need a Redeem Code?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#D8D8E4]">
                For a redeem code, contact{' '}
                <span className="font-mono font-semibold text-[#FF8938]">{supportUsername}</span> on
                Telegram.
              </p>
            </div>
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#F47521] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#FF8938]"
            >
              Contact {supportUsername}
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      )}

      {/* Available Listed Redeem Codes */}
      {!enabled ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111117] px-6 py-16 text-center">
          <Lock className="mx-auto h-8 w-8 text-[#FF8938]" />
          <h2 className="mt-4 font-display text-xl font-semibold text-white">
            Redeem section is temporarily paused
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#9A9AA8]">
            For assistance, contact{' '}
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[#FF8938] underline"
            >
              {supportUsername}
            </a>{' '}
            on Telegram.
          </p>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-white/[0.06] bg-[#111117]"
            />
          ))}
        </div>
      ) : codes.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111117]/85 px-6 py-12 text-center">
          <Ticket className="mx-auto h-8 w-8 text-[#FF8938]/85" />
          <h2 className="mt-3 font-display text-lg font-semibold text-white">
            No public codes listed right now
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#9A9AA8]">
            Enter a private redeem code above, or contact{' '}
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono font-semibold text-[#FF8938] hover:text-white"
            >
              {supportUsername}
            </a>{' '}
            on Telegram.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-white">Available Redeem Codes</h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {codes.map((item, idx) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04, duration: 0.24 }}
                className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111117]/90 p-6 transition-colors hover:border-[#F47521]/30"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#9A9AA8]">
                    <span className={item.usageType === 'single_use' ? 'text-[#FF8938]' : 'text-emerald-400'}>
                      {item.usageType === 'single_use' ? 'Single-use code' : 'Reusable code'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {item.remainingClaims} of {item.maxClaims} left
                    </span>
                    {item.expiresAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Expires {formatShortDate(item.expiresAt)}
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="mt-2 font-display text-xl font-semibold text-white">{item.title}</h3>
                  {item.description && (
                    <p className="mt-1.5 text-sm leading-relaxed text-[#9A9AA8]">{item.description}</p>
                  )}

                  <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-[#08080C] p-3">
                    <code className="flex-1 select-all truncate font-mono text-base font-medium tracking-wider text-white">
                      {item.displayCode}
                    </code>
                    {item.isRevealed ? (
                      <button
                        type="button"
                        onClick={() => handleCopyReusable(item)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                          copiedId === item.id
                            ? 'bg-emerald-500 text-white'
                            : 'bg-[#F47521] text-white hover:bg-[#FF8938]'
                        }`}
                      >
                        {copiedId === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === item.id ? 'Copied' : 'Copy Code'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={claimingId === item.id || item.isDepleted}
                        onClick={() => handleClaimSingleUse(item)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#F47521] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#FF8938] disabled:opacity-50 whitespace-nowrap"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {claimingId === item.id ? 'Claiming...' : item.isDepleted ? 'Claimed' : 'Claim & Copy'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-white/[0.06] pt-3.5 text-xs leading-relaxed text-[#8C8C9C]">
                  <span className="font-medium text-[#C8C8D4]">How to redeem: </span>
                  {item.redeemInstructions}
                  {item.claimedByUser && (
                    <span className="ml-2 font-medium text-emerald-400">· Claimed by you</span>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
