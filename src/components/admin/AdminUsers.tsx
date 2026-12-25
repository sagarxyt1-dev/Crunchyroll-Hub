import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Eye, RotateCcw, Search, X } from 'lucide-react';
import { adminApi, ApiError, formatDateTime } from '../../lib/api';
import { useToast } from '../ToastContext';

interface AdminUserRow {
  id: number;
  public_id: string;
  username: string;
  email: string;
  daily_used_count: number;
  custom_daily_limit: number | null;
  effective_daily_limit: number;
  total_generations: number;
  total_redemptions: number;
  reward_points: number;
  is_blocked: number;
  created_at: string;
  last_active_at: string;
}

interface UserActivityResponse {
  user: { id: number; public_id: string; username: string; email: string };
  generations: Array<{ public_id: string; reward_title: string; category_name: string | null; created_at: string }>;
  redemptions: Array<{ public_id: string; title: string; usage_type: string; created_at: string }>;
  logs: Array<{ action: string; details: string | null; ip_address: string | null; created_at: string }>;
}

export function AdminUsers() {
  const { notify } = useToast();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [defaultLimit, setDefaultLimit] = useState(5);
  const [search, setSearch] = useState('');
  const [activityModal, setActivityModal] = useState<UserActivityResponse | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await adminApi.get<{ users: AdminUserRow[]; defaultDailyLimit: number }>(
        `/api/admin/users?q=${encodeURIComponent(search)}`
      );
      setUsers(res.users);
      setDefaultLimit(res.defaultDailyLimit);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load users.', 'error');
    }
  }, [search, notify]);

  useEffect(() => {
    const t = window.setTimeout(load, 160);
    return () => window.clearTimeout(t);
  }, [load]);

  const handleToggleBlock = async (u: AdminUserRow) => {
    try {
      await adminApi.patch(`/api/admin/users/${u.id}`, {
        isBlocked: !u.is_blocked,
        blockedReason: !u.is_blocked ? 'Blocked by administrator' : null,
      });
      notify(`${u.username} ${u.is_blocked ? 'unblocked' : 'blocked'}.`, 'info');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Action failed.', 'error');
    }
  };

  const handleResetLimit = async (u: AdminUserRow) => {
    try {
      await adminApi.patch(`/api/admin/users/${u.id}`, { resetDailyUsage: true });
      notify(`Reset today's usage counter for ${u.username}.`, 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Reset failed.', 'error');
    }
  };

  const handleUpdateLimit = async (u: AdminUserRow, rawVal: string) => {
    try {
      await adminApi.patch(`/api/admin/users/${u.id}`, {
        customDailyLimit: rawVal === '' ? null : Number(rawVal),
      });
      notify(`Updated daily limit for ${u.username}.`, 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Limit update failed.', 'error');
    }
  };

  const openActivity = async (u: AdminUserRow) => {
    try {
      const res = await adminApi.get<UserActivityResponse>(`/api/admin/users/${u.id}/activity`);
      setActivityModal(res);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load user activity.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            User Management
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            Search registered members by ID, email, or username. Default daily limit: {defaultLimit}.
          </p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by User ID, email..."
            className="w-full rounded-xl border border-white/10 bg-[#101014] py-2 pl-10 pr-4 text-sm text-white outline-none focus:border-[#FF6B00]"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/[0.07] text-xs font-medium text-[#8C8C9C]">
              <th className="px-5 py-3.5">Member</th>
              <th className="px-5 py-3.5">Daily Usage</th>
              <th className="px-5 py-3.5">Custom Limit</th>
              <th className="px-5 py-3.5">Activity</th>
              <th className="px-5 py-3.5">Status</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center text-sm text-[#8C8C9C]">
                  No registered users found.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-white">{u.username}</div>
                    <div className="text-xs text-[#8C8C9C]">
                      <span className="font-mono text-[#FF8224]">{u.public_id}</span> · {u.email}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-white tabular-nums">
                    {u.daily_used_count} / {u.effective_daily_limit}
                  </td>
                  <td className="px-5 py-3.5">
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      defaultValue={u.custom_daily_limit ?? ''}
                      placeholder={String(defaultLimit)}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if ((v === '' ? null : Number(v)) !== u.custom_daily_limit) {
                          handleUpdateLimit(u, v);
                        }
                      }}
                      className="w-20 rounded-lg border border-white/10 bg-[#08080A] px-2.5 py-1 font-mono text-xs text-white outline-none focus:border-[#FF6B00]"
                    />
                  </td>
                  <td className="px-5 py-3.5 text-xs text-[#C4C4D2] tabular-nums">
                    {u.total_generations} gens · {u.total_redemptions} claims
                  </td>
                  <td className="px-5 py-3.5 text-xs">
                    {u.is_blocked ? (
                      <span className="text-rose-400">Blocked</span>
                    ) : (
                      <span className="text-emerald-400">Active</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openActivity(u)}
                        title="View activity"
                        className="rounded-lg bg-white/[0.06] p-1.5 text-white/75 hover:bg-white/[0.12] hover:text-white"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetLimit(u)}
                        title="Reset today's usage"
                        className="rounded-lg bg-white/[0.06] p-1.5 text-white/75 hover:bg-white/[0.12] hover:text-white"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBlock(u)}
                        title={u.is_blocked ? 'Unblock user' : 'Block user'}
                        className={`rounded-lg p-1.5 ${
                          u.is_blocked
                            ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                            : 'bg-rose-500/15 text-rose-400 hover:bg-rose-500/25'
                        }`}
                      >
                        {u.is_blocked ? <CheckCircle2 className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* User Activity Modal */}
      {activityModal && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/10 bg-[#111116] p-6">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold text-white">
                  {activityModal.user.username}
                </h2>
                <p className="font-mono text-xs text-[#FF8224]">{activityModal.user.public_id}</p>
              </div>
              <button type="button" onClick={() => setActivityModal(null)} className="text-white/50 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-sm">
              <div>
                <div className="mb-2 text-xs font-medium text-[#8C8C9C]">
                  Recent Generations ({activityModal.generations.length})
                </div>
                {activityModal.generations.length === 0 ? (
                  <p className="text-xs text-[#6E6E7C]">None recorded.</p>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07]">
                    {activityModal.generations.map((g) => (
                      <div key={g.public_id} className="flex justify-between px-3.5 py-2 text-xs">
                        <span className="text-white">{g.reward_title}</span>
                        <span className="text-[#8C8C9C] tabular-nums">{formatDateTime(g.created_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 text-xs font-medium text-[#8C8C9C]">
                  Recent Logs ({activityModal.logs.length})
                </div>
                <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07]">
                  {activityModal.logs.map((l, idx) => (
                    <div key={idx} className="flex justify-between px-3.5 py-2 text-xs">
                      <span className="font-mono text-[#FF8224]">{l.action}</span>
                      <span className="text-[#8C8C9C] tabular-nums">{formatDateTime(l.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
