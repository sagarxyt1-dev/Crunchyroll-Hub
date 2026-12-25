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

export function AdminInventory({ onChanged }: { onChanged: () => void }) {
  const { notify } = useToast();
  const [rewards, setRewards] = useState<AdminRewardRow[]>([]);
  const [categories, setCategories] = useState<RewardCategory[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeModal, setActiveModal] = useState<'none' | 'add' | 'edit' | 'bulk' | 'csv' | 'categories'>('none');
  const [editingId, setEditingId] = useState<number | null>(null);

  // Single add form
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [usageType, setUsageType] = useState<'single_use' | 'reusable'>('single_use');
  const [maxUses, setMaxUses] = useState('10');
  const [expiresAt, setExpiresAt] = useState('');

  // Bulk / CSV
  const [bulkCodesText, setBulkCodesText] = useState('');
  const [csvText, setCsvText] = useState('title,code,category,usage_type,max_uses,expires_at,description,instructions\n');
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  const load = useCallback(async () => {
    try {
      const [rw, ct] = await Promise.all([
        adminApi.get<{ rewards: AdminRewardRow[] }>(
          `/api/admin/rewards?q=${encodeURIComponent(search)}&status=${statusFilter}`
        ),
        adminApi.get<{ categories: RewardCategory[] }>('/api/admin/categories'),
      ]);
      setRewards(rw.rewards);
      setCategories(ct.categories);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load inventory.', 'error');
    }
  }, [search, statusFilter, notify]);

  useEffect(() => {
    const t = window.setTimeout(load, 160);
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
        notify('Reward details updated.', 'success');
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
        notify('Reward added to inventory.', 'success');
      }
      resetForm();
      setEditingId(null);
      setActiveModal('none');
      load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to save reward.', 'error');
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
      notify(
        `Added ${res.added} codes (${res.skippedDuplicates} duplicates skipped).`,
        'success'
      );
      resetForm();
      setActiveModal('none');
      load();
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
      load();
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
      load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Update failed.', 'error');
    }
  };

  const handleDelete = async (r: AdminRewardRow) => {
    try {
      await adminApi.del(`/api/admin/rewards/${r.id}`);
      notify(`Removed "${r.title}".`, 'info');
      load();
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
        `Cleanup complete: ${res.rewardsDisabled} reward(s) and ${res.redeemsDisabled} promo code(s) disabled.`,
        'info'
      );
      load();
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
      load();
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to create category.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            Reward Inventory
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            Manage authorized reward codes, duplicate checks, categories, and CSV exports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveModal('add')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6B00] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#FF8224] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" /> Add Reward
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('bulk')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#14141A] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.08] whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5" /> Bulk Upload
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
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, code, or ID..."
            className="w-full rounded-xl border border-white/10 bg-[#101014] py-2 pl-10 pr-4 text-sm text-white outline-none focus:border-[#FF6B00]"
          />
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#101014] p-1 border border-white/[0.08]">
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

      {/* Inline Action Panels */}
      {activeModal !== 'none' && (
        <div className="rounded-2xl border border-[#FF6B00]/35 bg-[#121218] p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white">
              {activeModal === 'add'
                ? 'Add Single Reward'
                : activeModal === 'edit'
                ? 'Edit Reward Details'
                : activeModal === 'bulk'
                ? 'Bulk Upload Authorized Codes'
                : activeModal === 'csv'
                ? 'Import Inventory from CSV'
                : 'Manage Reward Categories'}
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
                placeholder="Reward title (e.g. Mega Fan 14-Day Pass)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
              />
              <input
                required
                disabled={activeModal === 'edit'}
                placeholder="Authorized code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#FF6B00] disabled:opacity-50"
              />
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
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
                  className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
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
                    className="w-28 rounded-xl border border-white/10 bg-[#08080A] px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
                  />
                )}
              </div>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
              />
              <input
                placeholder="Short description (optional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
              />
              <input
                placeholder="Redemption instructions (optional)"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00] md:col-span-2"
              />
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="rounded-xl bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
                >
                  Save Reward Code
                </button>
              </div>
            </form>
          )}

          {activeModal === 'bulk' && (
            <form onSubmit={handleBulkAdd} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <input
                required
                placeholder="Batch reward title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
              />
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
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
                placeholder="Paste one authorized code per line (duplicates are automatically skipped)"
                className="rounded-xl border border-white/10 bg-[#08080A] p-3.5 font-mono text-xs text-white outline-none focus:border-[#FF6B00] md:col-span-2"
              />
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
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
                className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3.5 font-mono text-xs text-white outline-none focus:border-[#FF6B00]"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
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
                  className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#FF6B00]"
                />
                <input
                  placeholder="Description (optional)"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#FF6B00]"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#FF6B00] px-4 py-2 text-sm font-semibold text-white hover:bg-[#FF8224]"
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
                        {c.reward_count ?? 0} rewards
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminApi.del(`/api/admin/categories/${c.id}`);
                        load();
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

      {/* Inventory Table */}
      <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.07] text-xs font-medium text-[#8C8C9C]">
              <th className="px-5 py-3.5">Reward</th>
              <th className="px-5 py-3.5">Code</th>
              <th className="px-5 py-3.5">Usage</th>
              <th className="px-5 py-3.5">Expiry</th>
              <th className="px-5 py-3.5">State</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rewards.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center text-sm text-[#8C8C9C]">
                  No reward codes match your view. Use “Add Reward” or “Bulk Upload” to stock inventory.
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
                  <td className="px-5 py-3.5 text-xs">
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
                        title="Edit reward"
                        className="text-white/50 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(r)}
                        title={r.is_enabled ? 'Disable reward' : 'Enable reward'}
                        className="text-white/60 hover:text-[#FF8224]"
                      >
                        {r.is_enabled ? <ToggleRight className="h-5 w-5 text-emerald-400" /> : <ToggleLeft className="h-5 w-5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r)}
                        title="Delete reward"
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
    </div>
  );
}
