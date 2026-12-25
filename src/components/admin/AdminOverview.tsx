import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCheck, RefreshCw } from 'lucide-react';
import { adminApi, ApiError, formatDateTime } from '../../lib/api';
import { AnimatedCounter } from '../AnimatedCounter';
import { useToast } from '../ToastContext';

interface AnalyticsData {
  totals: {
    totalUsers: number;
    blockedUsers: number;
    totalGenerations: number;
    totalRewardRecords: number;
    totalRedemptions: number;
    activeInventory: number;
    dailyGenCount: number;
    weeklyGenCount: number;
    monthlyGenCount: number;
    lowStockThreshold: number;
    isLowStock: boolean;
  };
  activitySeries: Array<{
    date: string;
    label: string;
    generations: number;
    redemptions: number;
    users: number;
  }>;
  categoryStats: Array<{
    name: string;
    entries: number;
    available: number;
    used: number;
  }>;
  recentActivity: Array<{
    id: number;
    actor_type: string;
    actor_label: string;
    action: string;
    details: string | null;
    created_at: string;
  }>;
  adminAlerts: Array<{
    id: number;
    title: string;
    message: string;
    severity: string;
    is_read: number;
    created_at: string;
  }>;
}

export function AdminOverview() {
  const { notify } = useToast();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi.get<AnalyticsData>('/api/admin/analytics');
      setData(res);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const markAlertsRead = async () => {
    try {
      await adminApi.post('/api/admin/alerts/read-all');
      load();
    } catch {
      // Ignore
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
      </div>
    );
  }

  if (!data) return null;

  const { totals } = data;
  const unreadAlerts = data.adminAlerts.filter((a) => !a.is_read);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            Analytics Overview
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            Live metrics calculated directly from SQLite records.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#101014] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.08]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Low Stock Alert */}
      {totals.isLowStock && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-3.5 text-sm text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Low inventory alert: {totals.activeInventory} available code
              {totals.activeInventory === 1 ? '' : 's'} (threshold: {totals.lowStockThreshold}). Add
              new rewards to keep the generator stocked.
            </span>
          </div>
          {unreadAlerts.length > 0 && (
            <button
              type="button"
              onClick={markAlertsRead}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-white"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Acknowledge alerts
            </button>
          )}
        </div>
      )}

      {/* Primary KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Total Users</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={totals.totalUsers} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C] tabular-nums">
            {totals.blockedUsers} blocked
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Active Inventory</div>
          <div className={`mt-2 font-display text-3xl font-semibold ${totals.isLowStock ? 'text-amber-400' : 'text-[#FF8224]'}`}>
            <AnimatedCounter value={totals.activeInventory} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C] tabular-nums">
            {totals.totalRewardRecords} records
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Total Generations</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={totals.totalGenerations} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C] tabular-nums">
            {totals.dailyGenCount} today
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Redemptions</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={totals.totalRedemptions} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C]">Promo claims</div>
        </div>
        <div className="col-span-2 rounded-2xl border border-white/[0.08] bg-[#101014] p-5 lg:col-span-1">
          <div className="text-xs text-[#8C8C9C]">Activity Cadence</div>
          <div className="mt-2 space-y-1 text-xs tabular-nums text-[#C4C4D2]">
            <div className="flex justify-between">
              <span>24h</span>
              <span className="font-mono text-white">{totals.dailyGenCount}</span>
            </div>
            <div className="flex justify-between">
              <span>7d</span>
              <span className="font-mono text-white">{totals.weeklyGenCount}</span>
            </div>
            <div className="flex justify-between">
              <span>30d</span>
              <span className="font-mono text-white">{totals.monthlyGenCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6 lg:col-span-7">
          <h2 className="font-display text-base font-semibold text-white">
            14-Day Platform Activity
          </h2>
          <p className="mt-0.5 text-xs text-[#8C8C9C]">
            Generations, promo redemptions, and new registrations per day.
          </p>
          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.activitySeries}>
                <defs>
                  <linearGradient id="genGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF6B00" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#FF6B00" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="redGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34D399" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#34D399" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" tick={{ fill: '#8C8C9C', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#8C8C9C', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141419',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Area type="monotone" dataKey="generations" name="Generations" stroke="#FF6B00" fill="url(#genGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="redemptions" name="Redemptions" stroke="#34D399" fill="url(#redGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6 lg:col-span-5">
          <h2 className="font-display text-base font-semibold text-white">
            Inventory by Category
          </h2>
          <p className="mt-0.5 text-xs text-[#8C8C9C]">
            Available vs. consumed reward uses.
          </p>
          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categoryStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="name" tick={{ fill: '#8C8C9C', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#8C8C9C', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141419',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="available" name="Available" fill="#FF6B00" radius={[6, 6, 0, 0]} />
                <Bar dataKey="used" name="Used" fill="#3F3F4E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#101014]">
        <div className="border-b border-white/[0.07] px-6 py-4">
          <h2 className="font-display text-base font-semibold text-white">Recent Activity</h2>
        </div>
        {data.recentActivity.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#8C8C9C]">
            No activity logged yet.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {data.recentActivity.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm">
                <div>
                  <span className="font-medium text-white">{log.actor_label}</span>
                  <span className="mx-2 text-white/25">·</span>
                  <span className="font-mono text-xs text-[#FF8224]">{log.action}</span>
                  {log.details && <span className="ml-2 text-xs text-[#9A9AA8]">{log.details}</span>}
                </div>
                <span className="text-xs text-[#6E6E7C] tabular-nums">{formatDateTime(log.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
