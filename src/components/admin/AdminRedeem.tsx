import React, { useCallback, useEffect, useState } from 'react';
import { Layers, Pencil, Plus, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react';
import { adminApi, ApiError, formatDateTime, formatShortDate } from '../../lib/api';
import type { RedemptionHistoryItem } from '../../types';
import { useToast } from '../ToastContext';

interface AdminRedeemRow {
  id: number;
  public_id: string;
  title: string;
  description: string | null;
  code: string;
  redeem_instructions: string | null;
  usage_type: 'single_use' | 'reusable';
  max_claims: number;
  claim_count: number;
  remaining_claims: number;
  is_enabled: number;
  is_expired: boolean;
  expires_at: string | null;
}

export function AdminRedeem({ onChanged }: { onChanged: () => void }) {
  const { notify } = useToast();
  const [codes, setCodes] = useState<AdminRedeemRow[]>([]);
  const [history, setHistory] = useState<RedemptionHistoryItem[]>([]);
  const [sectionEnabled, setSectionEnabled] = useState(true);
  const [tab, setTab] = useState<'codes' | 'history'>('codes');
  const [mode, setMode] = useState<'none' | 'single' | 'edit' | 'bulk'>('none');
  const [editingId, setEditingId] = useState<number | null>(null);

  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [bulkCodesText, setBulkCodesText] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [usageType, setUsageType] = useState<'single_use' | 'reusable'>('reusable');
  const [maxClaims, setMaxClaims] = useState('100');
  const [expiresAt, setExpiresAt] = useState('');

  const load = useCallback(async () => {
    try {
      const [c, h] = await Promise.all([
        adminApi.get<{ codes: AdminRedeemRow[]; sectionEnabled: boolean }>('/api/admin/redeem-codes'),
        adminApi.get<{ history: RedemptionHistoryItem[] }>('/api/admin/redemption-history'),
      ]);
      setCodes(c.codes);
      setSectionEnabled(c.sectionEnabled);
      setHistory(h.history);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load redeem management.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleSection = async () => {
    try {
      const next = !sectionEnabled;
      await adminApi.put('/api/admin/settings', {
        settings: { redeem_section_enabled: next ? 'true' : 'false' },
      });
      setSectionEnabled(next);
      notify(`Redeem section ${next ? 'enabled' : 'disabled'}.`, 'info');
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to update setting.', 'error');
    }
  };

  const openEdit = (c: AdminRedeemRow) => {
    setEditingId(c.id);
    setTitle(c.title);
    setCode(c.code);
    setDescription(c.description || '');
    setInstructions(c.redeem_instructions || '');
    setUsageType(c.usage_type);
    setMaxClaims(String(c.max_claims));
    setExpiresAt(c.expires_at ? c.expires_at.slice(0, 10) : '');
    setMode('edit');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (mode === 'edit' && editingId !== null) {
        await adminApi.patch(`/api/admin/redeem-codes/${editingId}`, {
          title,
          description,
          redeemInstructions: instructions,
          usageType,
          maxClaims: usageType === 'reusable' ? Number(maxClaims) : 1,
          expiresAt: expiresAt || null,
        });
        notify('Promotional code updated.', 'success');
      } else if (mode === 'single') {
        await adminApi.post('/api/admin/redeem-codes', {
          title,
          code,
          description,
          redeemInstructions: instructions,
          usageType,
          maxClaims: usageType === 'reusable' ? Number(maxClaims) : 1,
          expiresAt: expiresAt || null,
        });
        notify('Promotional code added.', 'success');
      } else {
        const res = await adminApi.post<{ added: number; skipped: number }>('/api/admin/redeem-codes/bulk', {
          title,
          description,
          redeemInstructions: instructions,
          usageType,
          maxClaims: usageType === 'reusable' ? Number(maxClaims) : 1,
          expiresAt: expiresAt || null,
          codesText: bulkCodesText,
        });
        notify(`Added ${res.added} promo codes (${res.skipped} duplicates skipped).`, 'success');
      }
      setMode('none');
      setEditingId(null);
      setTitle('');
      setCode('');
      setBulkCodesText('');
      setDescription('');
      setInstructions('');
      load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Save failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            Redeem Codes
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            Manage official promotional drops, claim limits, and redemption history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleSection}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08]"
          >
            {sectionEnabled ? (
              <ToggleRight className="h-4 w-4 text-emerald-400" />
            ) : (
              <ToggleLeft className="h-4 w-4 text-[#8C8C9C]" />
            )}
            Section: {sectionEnabled ? 'Enabled' : 'Disabled'}
          </button>
          <button
            type="button"
            onClick={() => setMode('single')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B00] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF8224]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Promo Code
          </button>
          <button
            type="button"
            onClick={() => setMode('bulk')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08]"
          >
            <Layers className="h-3.5 w-3.5" /> Bulk Add
          </button>
        </div>
      </div>

      {mode !== 'none' && (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 rounded-2xl border border-[#FF6B00]/35 bg-[#121218] p-6 md:grid-cols-2"
        >
          <div className="flex items-center justify-between md:col-span-2">
            <h2 className="font-display text-lg font-semibold text-white">
              {mode === 'single'
                ? 'Add Promotional Code'
                : mode === 'edit'
                ? 'Edit Promotional Code'
                : 'Bulk Upload Promotional Codes'}
            </h2>
            <button type="button" onClick={() => { setMode('none'); setEditingId(null); }} className="text-xs text-[#9A9AA8] hover:text-white">
              Close
            </button>
          </div>
          <input
            required
            placeholder="Promotion title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
          />
          {mode === 'single' || mode === 'edit' ? (
            <input
              required
              disabled={mode === 'edit'}
              placeholder="Promotional code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#FF6B00] disabled:opacity-50"
            />
          ) : (
            <select
              value={usageType}
              onChange={(e) => setUsageType(e.target.value as 'single_use' | 'reusable')}
              className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
            >
              <option value="reusable">Reusable</option>
              <option value="single_use">Single-use</option>
            </select>
          )}
          {mode === 'bulk' && (
            <textarea
              required
              rows={4}
              value={bulkCodesText}
              onChange={(e) => setBulkCodesText(e.target.value)}
              placeholder="One promotional code per line"
              className="rounded-xl border border-white/10 bg-[#08080A] p-3.5 font-mono text-xs text-white outline-none focus:border-[#FF6B00] md:col-span-2"
            />
          )}
          {(mode === 'single' || mode === 'edit') && (
            <select
              value={usageType}
              onChange={(e) => setUsageType(e.target.value as 'single_use' | 'reusable')}
              className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
            >
              <option value="reusable">Reusable promo (public copy)</option>
              <option value="single_use">Single-use (masked until claimed)</option>
            </select>
          )}
          <div className="flex gap-2">
            {usageType === 'reusable' && (
              <input
                type="number"
                min={1}
                value={maxClaims}
                onChange={(e) => setMaxClaims(e.target.value)}
                placeholder="Max claims"
                className="w-32 rounded-xl border border-white/10 bg-[#08080A] px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
              />
            )}
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
            />
          </div>
          <input
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00] md:col-span-2"
          />
          <input
            placeholder="Redemption instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00] md:col-span-2"
          />
          <div className="md:col-span-2">
            <button type="submit" className="rounded-xl bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]">
              Save Promotional Code
            </button>
          </div>
        </form>
      )}

      <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#101014] p-1">
        <button
          type="button"
          onClick={() => setTab('codes')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${tab === 'codes' ? 'bg-[#1D1D25] text-white' : 'text-[#8C8C9C] hover:text-white'}`}
        >
          Promo Codes ({codes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${tab === 'history' ? 'bg-[#1D1D25] text-white' : 'text-[#8C8C9C] hover:text-white'}`}
        >
          Redemption History ({history.length})
        </button>
      </div>

      {tab === 'codes' ? (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.07] text-xs font-medium text-[#8C8C9C]">
                <th className="px-5 py-3.5">Title</th>
                <th className="px-5 py-3.5">Code</th>
                <th className="px-5 py-3.5">Claims</th>
                <th className="px-5 py-3.5">Expires</th>
                <th className="px-5 py-3.5">State</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {codes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-[#8C8C9C]">
                    No promotional codes added yet.
                  </td>
                </tr>
              ) : (
                codes.map((c) => (
                  <tr key={c.id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-white">{c.title}</div>
                      <div className="text-xs text-[#8C8C9C]">{c.usage_type === 'single_use' ? 'Single-use' : 'Reusable'}</div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-white">{c.code}</td>
                    <td className="px-5 py-3.5 text-xs text-[#C4C4D2] tabular-nums">
                      {c.claim_count} / {c.max_claims}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#8C8C9C]">{formatShortDate(c.expires_at)}</td>
                    <td className="px-5 py-3.5 text-xs">
                      {c.is_expired ? (
                        <span className="text-rose-400">Expired</span>
                      ) : c.is_enabled ? (
                        <span className="text-emerald-400">Active</span>
                      ) : (
                        <span className="text-[#8C8C9C]">Disabled</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          title="Edit promotional code"
                          className="text-white/50 hover:text-white"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminApi.patch(`/api/admin/redeem-codes/${c.id}`, { isEnabled: !c.is_enabled });
                            load();
                            onChanged();
                          }}
                        >
                          {c.is_enabled ? <ToggleRight className="h-5 w-5 text-emerald-400" /> : <ToggleLeft className="h-5 w-5 text-[#8C8C9C]" />}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminApi.del(`/api/admin/redeem-codes/${c.id}`);
                            load();
                            onChanged();
                          }}
                          className="text-white/40 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.07] text-xs font-medium text-[#8C8C9C]">
                <th className="px-5 py-3.5">Member</th>
                <th className="px-5 py-3.5">Promotion</th>
                <th className="px-5 py-3.5">Code</th>
                <th className="px-5 py-3.5">Claimed At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-12 text-center text-sm text-[#8C8C9C]">
                    No redemptions recorded yet.
                  </td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.public_id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-white">{h.username}</div>
                      <div className="font-mono text-xs text-[#8C8C9C]">{h.user_public_id}</div>
                    </td>
                    <td className="px-5 py-3.5 text-[#C4C4D2]">{h.title}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-white">{h.code_snapshot}</td>
                    <td className="px-5 py-3.5 text-xs text-[#8C8C9C] tabular-nums">{formatDateTime(h.created_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
