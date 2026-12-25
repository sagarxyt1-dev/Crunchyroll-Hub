import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileUp,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Wand2,
} from 'lucide-react';
import { adminApi, ApiError, formatShortDate } from '../../lib/api';
import type { RewardCategory } from '../../types';
import { useToast } from '../ToastContext';
import { AdminRedeem } from './AdminRedeem';

interface AdminRewardRow {
  id: number;
  public_id: string;
  title: string;
  description: string | null;
  category_id: number | null;
  category_name: string | null;
  code: string;
  redeem_instructions: string | null;
  usage_type: 'single_use' | 'reusable';
  max_uses: number;
  used_count: number;
  remaining_uses: number;
  is_enabled: number;
  is_expired: boolean;
  is_depleted: boolean;
  expires_at: string | null;
}

interface InventoryStats {
  total: number;
  active: number;
  disabled: number;
  depleted: number;
  expired: number;
}

export function AdminInventory({ onChanged }: { onChanged: () => void }) {
  const { notify } = useToast();
  const [section, setSection] = useState<'records' | 'redeem'>('records');
  const [rewards, setRewards] = useState<AdminRewardRow[]>([]);
  const [stats, setStats] = useState<InventoryStats>({
    total: 0,
    active: 0,
    disabled: 0,
    depleted: 0,
    expired: 0,
  });
  const [categories, setCategories] = useState<RewardCategory[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeModal, setActiveModal] = useState<'none' | 'add' | 'edit' | 'bulk' | 'csv' | 'categories'>('none');
  const [editingId, setEditingId] = useState<number | null>(null);

  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [usageType, setUsageType] = useState<'single_use' | 'reusable'>('single_use');
  const [maxUses, setMaxUses] = useState('10');
  const [expiresAt, setExpiresAt] = useState('');

  const [bulkCodesText, setBulkCodesText] = useState('');
  const [csvText, setCsvText] = useState('title,code,category,usage_type,max_uses,expires_at,description,instructions\n');
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  const load = useCallback(async () => {
    try {
      const [rw, ct] = await Promise.all([
        adminApi.get<{ rewards: AdminRewardRow[]; stats?: InventoryStats }>(
          `/api/admin/rewards?q=${encodeURIComponent(search)}&status=${statusFilter}`
        ),
        adminApi.get<{ categories: RewardCategory[] }>('/api/admin/categories'),
      ]);
      setRewards(rw.rewards);
      if (rw.stats) {
        setStats(rw.stats);
      } else {
        setStats({
          total: rw.rewards.length,
          active: rw.rewards.filter((r) => Boolean(r.is_enabled) && !r.is_expired && !r.is_depleted).length,
          disabled: rw.rewards.filter((r) => !r.is_enabled).length,
          depleted: rw.rewards.filter((r) => r.is_depleted).length,
          expired: rw.rewards.filter((r) => r.is_expired).length,
        });
      }
      setCategories(ct.categories);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load inventory.', 'error');
    }
  }, [search, statusFilter, notify]);

  useEffect(() => {
    const t = window.setTimeout(load, 140);
    return () => window.clearTimeout(t);
  }, [load]);

  const resetForm = () => {
    setTitle('');
    setCode('');
    setDescription('');
    setInstructions('');
    setUsageType('single_use');
    setMaxUses('10');
    setExpiresAt('');
    setBulkCodesText('');
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (activeModal === 'edit' && editingId !== null) {
        await adminApi.patch(`/api/admin/rewards/${editingId}`, {
          title,
          description,
          redeemInstructions: instructions,
          categoryId: categoryId || null,
          usageType,
          maxUses: usageType === 'reusable' ? Number(maxUses) : 1,
          expiresAt: expiresAt || null,
        });
        notify('Record updated.', 'success');
      } else {
        await adminApi.post('/api/admin/rewards', {
          title,
          code,
          description,
          redeemInstructions: instructions,
          categoryId: categoryId || null,
          usageType,
          maxUses: usageType === 'reusable' ? Number(maxUses) : 1,
          expiresAt: expiresAt || null,
        });
        notify('Record added to inventory.', 'success');
      }
      resetForm();
      setEditingId(null);
      setActiveModal('none');
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to save record.', 'error');
    }
  };

  const openEdit = (r: AdminRewardRow) => {
    setEditingId(r.id);
    setTitle(r.title);
    setCode(r.code);
    setDescription(r.description || '');
    setInstructions(r.redeem_instructions || '');
    setCategoryId(r.category_id ? String(r.category_id) : '');
    setUsageType(r.usage_type);
    setMaxUses(String(r.max_uses));
    setExpiresAt(r.expires_at ? r.expires_at.slice(0, 10) : '');
    setActiveModal('edit');
  };

  const handleBulkAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminApi.post<{ added: number; skippedDuplicates: number }>(
        '/api/admin/rewards/bulk',
        {
          title,
          description,
          redeemInstructions: instructions,
          categoryId: categoryId || null,
          usageType,
          maxUses: usageType === 'reusable' ? Number(maxUses) : 1,
          expiresAt: expiresAt || null,
          codesText: bulkCodesText,
        }
      );
      notify(`Added ${res.added} record(s) (${res.skippedDuplicates} duplicates skipped).`, 'success');
      resetForm();
      setActiveModal('none');
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Bulk import failed.', 'error');
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminApi.post<{ added: number; skipped: number }>(
        '/api/admin/rewards/import-csv',
        { csvText }
      );
      notify(`CSV imported: ${res.added} added, ${res.skipped} skipped.`, 'success');
      setActiveModal('none');
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'CSV import failed.', 'error');
    }
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleToggle = async (r: AdminRewardRow) => {
    try {
      await adminApi.patch(`/api/admin/rewards/${r.id}`, { isEnabled: !r.is_enabled });
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Update failed.', 'error');
    }
  };

  const handleDelete = async (r: AdminRewardRow) => {
    try {
      await adminApi.del(`/api/admin/rewards/${r.id}`);
      notify(`Removed "${r.title}".`, 'info');
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleCleanup = async () => {
    try {
      const res = await adminApi.post<{ rewardsDisabled: number; redeemsDisabled: number }>(
        '/api/admin/rewards/cleanup-expired'
      );
      notify(
        `Cleanup complete: ${res.rewardsDisabled} record(s) and ${res.redeemsDisabled} promo code(s) disabled.`,
        'info'
      );
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Cleanup failed.', 'error');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.post('/api/admin/categories', { name: newCatName, description: newCatDesc });
      setNewCatName('');
      setNewCatDesc('');
      notify('Category created.', 'success');
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to create category.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            Inventory Management
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            Add, edit, search, bulk import/export CSV records, and manage promotional redeem codes.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#101014] p-1">
          <button
            type="button"
            onClick={() => setSection('records')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
              section === 'records' ? 'bg-[#F47521] text-white' : 'text-[#8C8C9C] hover:text-white'
            }`}
          >
            Inventory Records
          </button>
          <button
            type="button"
            onClick={() => setSection('redeem')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
              section === 'redeem' ? 'bg-[#F47521] text-white' : 'text-[#8C8C9C] hover:text-white'
            }`}
          >
            Promo Redeem Codes
          </button>
        </div>
      </div>

      {section === 'redeem' ? (
        <AdminRedeem onChanged={onChanged} />
      ) : (
        <>
          {/* Inventory Statistics Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Total', value: stats.total, color: 'text-white' },
              { label: 'Active', value: stats.active, color: 'text-emerald-400' },
              { label: 'Disabled', value: stats.disabled, color: 'text-[#9A9AA8]' },
              { label: 'Depleted', value: stats.depleted, color: 'text-amber-400' },
              { label: 'Expired', value: stats.expired, color: 'text-rose-400' },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-white/[0.08] bg-[#101014] px-4 py-3.5">
                <div className="text-[11px] font-medium text-[#8C8C9C]">{s.label}</div>
                <div className={`mt-1 font-display text-2xl font-semibold tabular-nums ${s.color}`}>
                  {s.value}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setEditingId(null);
                setActiveModal('add');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F47521] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF8224] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Add Record
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('bulk')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5" /> Bulk Add
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08] whitespace-nowrap"
            >
              <FileUp className="h-3.5 w-3.5" /> Import CSV
            </button>
            <button
              type="button"
              onClick={() =>
                adminApi
                  .download('/api/admin/rewards/export-csv', 'crunchyroll-hub-inventory.csv')
                  .catch((err) => notify(err.message, 'error'))
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('categories')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08] whitespace-nowrap"
            >
              <FolderPlus className="h-3.5 w-3.5" /> Categories
            </button>
            <button
              type="button"
              onClick={handleCleanup}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-[#FFB076] hover:bg-white/[0.08] whitespace-nowrap"
            >
              <Wand2 className="h-3.5 w-3.5" /> Clean Expired
            </button>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, code, category, or ID..."
                className="w-full rounded-xl border border-white/10 bg-[#101014] py-2 pl-10 pr-4 text-sm text-white outline-none focus:border-[#F47521]"
              />
            </div>
            <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.08] bg-[#101014] p-1">
              {['all', 'available', 'disabled', 'depleted', 'expired'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    statusFilter === st ? 'bg-[#1F1F29] text-white' : 'text-[#8C8C9C] hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {activeModal !== 'none' && (
            <div className="rounded-2xl border border-[#F47521]/35 bg-[#121218] p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-white">
                  {activeModal === 'add'
                    ? 'Add Record'
                    : activeModal === 'edit'
                    ? 'Edit Record'
                    : activeModal === 'bulk'
                    ? 'Bulk Add Records'
                    : activeModal === 'csv'
                    ? 'Import CSV'
                    : 'Manage Categories'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setActiveModal('none');
                    setEditingId(null);
                  }}
                  className="text-xs text-[#9A9AA8] hover:text-white"
                >
                  Close
                </button>
              </div>

              {(activeModal === 'add' || activeModal === 'edit') && (
                <form onSubmit={handleAddSingle} className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <input
                    required
                    placeholder="Record title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                  />
                  <input
                    required
                    disabled={activeModal === 'edit'}
                    placeholder="Authorized code / identifier"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#F47521] disabled:opacity-50"
                  />
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                  >
                    <option value="">Select category (optional)</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <select
                      value={usageType}
                      onChange={(e) => setUsageType(e.target.value as 'single_use' | 'reusable')}
                      className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                    >
                      <option value="single_use">Single-use</option>
                      <option value="reusable">Reusable</option>
                    </select>
                    {usageType === 'reusable' && (
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={maxUses}
                        onChange={(e) => setMaxUses(e.target.value)}
                        placeholder="Max uses"
                        className="w-28 rounded-xl border border-white/10 bg-[#08080A] px-3 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                      />
                    )}
                  </div>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                  />
                  <input
                    placeholder="Short description (optional)"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                  />
                  <input
                    placeholder="Redemption instructions (optional)"
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521] md:col-span-2"
                  />
                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      className="rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
                    >
                      Save Record
                    </button>
                  </div>
                </form>
              )}

              {activeModal === 'bulk' && (
                <form onSubmit={handleBulkAdd} className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <input
                    required
                    placeholder="Batch title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                  />
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                  >
                    <option value="">Select category (optional)</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <textarea
                    required
                    rows={5}
                    value={bulkCodesText}
                    onChange={(e) => setBulkCodesText(e.target.value)}
                    placeholder="Paste one authorized record per line (duplicates skipped)"
                    className="rounded-xl border border-white/10 bg-[#08080A] p-3.5 font-mono text-xs text-white outline-none focus:border-[#F47521] md:col-span-2"
                  />
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
                  >
                    Import Batch
                  </button>
                </form>
              )}

              {activeModal === 'csv' && (
                <form onSubmit={handleCsvImport} className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleCsvFile}
                      className="text-xs text-[#C4C4D2] file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white"
                    />
                    <span className="text-xs text-[#8C8C9C]">
                      Required headers: <code className="font-mono text-white">title,code</code>
                    </span>
                  </div>
                  <textarea
                    rows={6}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3.5 font-mono text-xs text-white outline-none focus:border-[#F47521]"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
                  >
                    Import CSV Rows
                  </button>
                </form>
              )}

              {activeModal === 'categories' && (
                <div className="space-y-4">
                  <form onSubmit={handleAddCategory} className="flex flex-col gap-3 sm:flex-row">
                    <input
                      required
                      placeholder="New category name"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#F47521]"
                    />
                    <input
                      placeholder="Description (optional)"
                      value={newCatDesc}
                      onChange={(e) => setNewCatDesc(e.target.value)}
                      className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#F47521]"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-[#F47521] px-4 py-2 text-sm font-semibold text-white hover:bg-[#FF8224]"
                    >
                      Add
                    </button>
                  </form>
                  <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07]">
                    {categories.map((c) => (
                      <div key={c.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                        <div>
                          <span className="font-medium text-white">{c.name}</span>
                          <span className="ml-2 text-xs text-[#8C8C9C]">
                            {c.reward_count ?? 0} records
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminApi.del(`/api/admin/categories/${c.id}`);
                            await load();
                            onChanged();
                          }}
                          className="text-white/40 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.07] text-xs font-medium text-[#8C8C9C]">
                  <th className="px-5 py-3.5">Record</th>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Usage</th>
                  <th className="px-5 py-3.5">Expiry</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rewards.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-[#8C8C9C]">
                      No inventory records match your filter. Use “Add Record” or “Bulk Add” to add items.
                    </td>
                  </tr>
                ) : (
                  rewards.map((r) => (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-white">{r.title}</div>
                        <div className="text-xs text-[#8C8C9C]">
                          {r.category_name || 'General'} · <span className="font-mono">{r.public_id}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-white">{r.code}</td>
                      <td className="px-5 py-3.5 text-xs text-[#C4C4D2] tabular-nums">
                        {r.used_count} / {r.max_uses} ({r.usage_type === 'reusable' ? 'Reusable' : 'Single'})
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#8C8C9C]">{formatShortDate(r.expires_at)}</td>
                      <td className="px-5 py-3.5 text-xs font-medium">
                        {r.is_expired ? (
                          <span className="text-rose-400">Expired</span>
                        ) : r.is_depleted ? (
                          <span className="text-amber-400">Depleted</span>
                        ) : r.is_enabled ? (
                          <span className="text-emerald-400">Active</span>
                        ) : (
                          <span className="text-[#8C8C9C]">Disabled</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            title="Edit record"
                            className="text-white/50 hover:text-white"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggle(r)}
                            title={r.is_enabled ? 'Disable record' : 'Enable record'}
                            className="text-white/60 hover:text-[#FF8224]"
                          >
                            {r.is_enabled ? (
                              <ToggleRight className="h-5 w-5 text-emerald-400" />
                            ) : (
                              <ToggleLeft className="h-5 w-5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(r)}
                            title="Delete record"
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
        </>
      )}
    </div>
  );
}
