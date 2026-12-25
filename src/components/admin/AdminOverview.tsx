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
import {
  AlertTriangle,
  CheckCheck,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { adminApi, ApiError, formatDateTime } from '../../lib/api';
import { AnimatedCounter } from '../AnimatedCounter';
import { useToast } from '../ToastContext';

interface ActivityRow {
  id: number;
  actor_type: string;
  actor_label: string;
  action: string;
  details: string | null;
  created_at: string;
}

interface AnalyticsData {
  totals: {
    totalUsers: number;
    blockedUsers: number;
    totalGenerations: number;
    totalRewardRecords: number;
    activeRewardRecords?: number;
    disabledRewardRecords?: number;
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
  recentActivity: ActivityRow[];
  recentAdminActions?: ActivityRow[];
  adminAlerts: Array<{
    id: number;
    title: string;
    message: string;
    severity: string;
    is_read: number;
    created_at: string;
  }>;
}

interface SystemStatusData {
  backendStatus: string;
  databaseDriver: string;
  databaseStatus: string;
  databaseLatencyMs: number;
  databaseError?: string | null;
  authStatus: string;
  environment: string;
  checkedAt: string;
}

function useAdminAnalyticsData() {
  const { notify } = useToast();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [sysStatus, setSysStatus] = useState<SystemStatusData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [analyticsRes, statusRes] = await Promise.all([
        adminApi.get<AnalyticsData>('/api/admin/analytics'),
        adminApi.get<SystemStatusData>('/api/admin/system/status').catch(() => null),
      ]);
      setData(analyticsRes);
      setSysStatus(statusRes);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to load dashboard data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, sysStatus, loading, load };
}

export function AdminOverview() {
  const { data, sysStatus, loading, load } = useAdminAnalyticsData();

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
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { totals } = data;
  const activeRecords = totals.activeRewardRecords ?? totals.activeInventory;
  const disabledRecords = totals.disabledRewardRecords ?? 0;
  const recentAdminActions =
    data.recentAdminActions ?? data.recentActivity.filter((r) => r.actor_type === 'admin');
  const unreadAlerts = data.adminAlerts.filter((a) => !a.is_read);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            Overview
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            Live inventory, user counts, backend health, and recent admin activity.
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

      {totals.isLowStock && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-3.5 text-sm text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Low inventory alert: {totals.activeInventory} available code
              {totals.activeInventory === 1 ? '' : 's'} (threshold: {totals.lowStockThreshold}).
            </span>
          </div>
          {unreadAlerts.length > 0 && (
            <button
              type="button"
              onClick={markAlertsRead}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-white"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Acknowledge
            </button>
          )}
        </div>
      )}

      {/* Primary KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Total Records</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={totals.totalRewardRecords} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C] tabular-nums">
            {totals.activeInventory} uses available
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Active Records</div>
          <div className="mt-2 font-display text-3xl font-semibold text-emerald-400">
            <AnimatedCounter value={activeRecords} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C]">Enabled in inventory</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Disabled Records</div>
          <div className="mt-2 font-display text-3xl font-semibold text-amber-400">
            <AnimatedCounter value={disabledRecords} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C]">Paused or expired</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Total Users</div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#FF8224]">
            <AnimatedCounter value={totals.totalUsers} />
          </div>
          <div className="mt-1 text-xs text-[#6E6E7C] tabular-nums">
            {totals.blockedUsers} suspended
          </div>
        </div>
      </div>

      {/* Infrastructure Status Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#8C8C9C]">Database Status</span>
            <Database className="h-4 w-4 text-[#FF8224]" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                sysStatus?.databaseStatus === 'connected' ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            <span className="font-display text-lg font-semibold text-white capitalize">
              {sysStatus ? sysStatus.databaseStatus : 'Checking'}
            </span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#6E6E7C]">
            {sysStatus
              ? `${sysStatus.databaseDriver.toUpperCase()} · ${sysStatus.databaseLatencyMs}ms`
              : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#8C8C9C]">Backend Status</span>
            <Server className="h-4 w-4 text-[#FF8224]" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                sysStatus?.backendStatus === 'operational' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span className="font-display text-lg font-semibold text-white capitalize">
              {sysStatus ? sysStatus.backendStatus : 'Online'}
            </span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#6E6E7C]">
            {sysStatus ? `Env: ${sysStatus.environment}` : 'Express API'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#8C8C9C]">Authentication Status</span>
            <ShieldCheck className="h-4 w-4 text-[#FF8224]" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="font-display text-lg font-semibold text-white">Protected</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#6E6E7C]">
            {sysStatus?.authStatus === 'env_provisioned'
              ? 'Env credentials + scrypt + HttpOnly'
              : 'DB scrypt hashes + HttpOnly'}
          </div>
        </div>
      </div>

      {/* Recent Admin Actions & Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014]">
          <div className="border-b border-white/[0.07] px-6 py-4">
            <h2 className="font-display text-base font-semibold text-white">
              Recent Admin Actions
            </h2>
          </div>
          {recentAdminActions.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#8C8C9C]">
              No admin actions recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {recentAdminActions.slice(0, 8).map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono text-[#FF8224]">{log.action}</span>
                    {log.details && <div className="mt-0.5 truncate text-[#9A9AA8]">{log.details}</div>}
                  </div>
                  <span className="shrink-0 text-[#6E6E7C] tabular-nums">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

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
              {data.recentActivity.slice(0, 8).map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-medium text-white">{log.actor_label}</span>
                    <span className="mx-1.5 text-white/25">·</span>
                    <span className="font-mono text-[#C4C4D2]">{log.action}</span>
                  </div>
                  <span className="shrink-0 text-[#6E6E7C] tabular-nums">
                    {formatDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AdminAnalytics() {
  const { data, loading, load } = useAdminAnalyticsData();

  if (loading && !data) {
    return <div className="h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-[#101014]" />;
  }
  if (!data) return null;

  const { totals } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-[#9A9AA8]">
            14-day trends, category utilization, and generation cadence.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#101014] px-4 py-2 text-xs font-medium text-white hover:bg-white/[0.08]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Total Generations</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={totals.totalGenerations} />
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Redemptions</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={totals.totalRedemptions} />
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Last 7 Days</div>
          <div className="mt-2 font-display text-3xl font-semibold text-[#FF8224]">
            <AnimatedCounter value={totals.weeklyGenCount} />
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          <div className="text-xs text-[#8C8C9C]">Last 30 Days</div>
          <div className="mt-2 font-display text-3xl font-semibold text-white">
            <AnimatedCounter value={totals.monthlyGenCount} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6 lg:col-span-7">
          <h2 className="font-display text-base font-semibold text-white">
            14-Day Platform Activity
          </h2>
          <p className="mt-0.5 text-xs text-[#8C8C9C]">
            Generations and promo redemptions per day.
          </p>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.activitySeries}>
                <defs>
                  <linearGradient id="genGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F47521" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#F47521" stopOpacity={0.0} />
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
                <Area type="monotone" dataKey="generations" name="Generations" stroke="#F47521" fill="url(#genGrad)" strokeWidth={2} />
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
            Available vs. consumed uses.
          </p>
          <div className="mt-5 h-72 w-full">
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
                <Bar dataKey="available" name="Available" fill="#F47521" radius={[6, 6, 0, 0]} />
                <Bar dataKey="used" name="Used" fill="#3F3F4E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
