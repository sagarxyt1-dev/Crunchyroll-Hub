import React, { useCallback, useEffect, useState } from 'react';
import {
  BellPlus,
  Cloud,
  DatabaseBackup,
  KeyRound,
  MonitorSmartphone,
  Plus,
  Save,
  ShieldAlert,
  ShieldPlus,
  Trash2,
  Upload,
} from 'lucide-react';
import { adminApi, ApiError, formatDateTime } from '../../lib/api';
import type { AdminProfile, AnnouncementItem, FaqItem } from '../../types';
import { useToast } from '../ToastContext';
import { AdminFirebasePanel } from './AdminFirebase';

export function AdminSettingsView({ onChanged }: { onChanged: () => void }) {
  const { notify } = useToast();
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [saving, setSaving] = useState(false);

  const [newAnnTitle, setNewAnnTitle] = useState('');
  const [newAnnMsg, setNewAnnMsg] = useState('');
  const [newAnnTone, setNewAnnTone] = useState<'info' | 'promo' | 'warning'>('info');
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, a, f] = await Promise.all([
        adminApi.get<{ settings: Record<string, string> }>('/api/admin/settings'),
        adminApi.get<{ announcements: AnnouncementItem[] }>('/api/admin/announcements'),
        adminApi.get<{ faqs: FaqItem[] }>('/api/admin/faqs'),
      ]);
      setSettings(s.settings);
      setAnnouncements(a.announcements);
      setFaqs(f.faqs);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load settings.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const setVal = (key: string, val: string) => setSettings((prev) => ({ ...prev, [key]: val }));

  const homepageSections = (() => {
    try {
      return JSON.parse(
        settings.homepage_sections ||
          '{"hero":true,"stats":true,"recent_rewards":true,"announcements":true,"faq":true}'
      );
    } catch {
      return { hero: true, stats: true, recent_rewards: true, announcements: true, faq: true };
    }
  })();

  const toggleSection = (key: string) => {
    const next = { ...homepageSections, [key]: !homepageSections[key] };
    setVal('homepage_sections', JSON.stringify(next));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminApi.put('/api/admin/settings', { settings });
      notify('Settings saved and synced live.', 'success');
      onChanged();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-[#9A9AA8]">
          Changes saved here reflect immediately on the public platform.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Website Name</label>
            <input value={settings.site_name || ''} onChange={(e) => setVal('site_name', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Support Username</label>
            <input value={settings.support_username || ''} onChange={(e) => setVal('support_username', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Tagline</label>
            <input value={settings.site_tagline || ''} onChange={(e) => setVal('site_tagline', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Custom Logo URL (optional)</label>
            <input value={settings.logo_url || ''} onChange={(e) => setVal('logo_url', e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Custom Favicon URL (optional)</label>
            <input value={settings.favicon_url || ''} onChange={(e) => setVal('favicon_url', e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Top Announcement Banner</label>
            <input value={settings.announcement_banner || ''} onChange={(e) => setVal('announcement_banner', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Support Contact URL</label>
            <input value={settings.support_url || ''} onChange={(e) => setVal('support_url', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Generator Animation (ms)</label>
            <input type="number" min={800} max={8000} value={settings.generator_animation_ms || '2600'} onChange={(e) => setVal('generator_animation_ms', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Default Daily Limit</label>
            <input type="number" min={0} max={500} value={settings.default_daily_limit || '5'} onChange={(e) => setVal('default_daily_limit', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Low Stock Alert Threshold</label>
            <input type="number" min={1} max={1000} value={settings.low_stock_threshold || '5'} onChange={(e) => setVal('low_stock_threshold', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#F47521]" />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 border-t border-white/[0.07] pt-5 text-sm text-[#C4C4D2]">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={settings.maintenance_mode === 'true'}
              onChange={(e) => setVal('maintenance_mode', e.target.checked ? 'true' : 'false')}
              className="accent-[#F47521]"
            />
            Maintenance Mode
          </label>
          {['hero', 'stats', 'recent_rewards', 'announcements', 'faq'].map((sec) => (
            <label key={sec} className="inline-flex cursor-pointer items-center gap-2 capitalize">
              <input
                type="checkbox"
                checked={Boolean(homepageSections[sec])}
                onChange={() => toggleSection(sec)}
                className="accent-[#F47521]"
              />
              Show {sec.replace('_', ' ')}
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Terms & Conditions</label>
            <textarea rows={4} value={settings.terms_content || ''} onChange={(e) => setVal('terms_content', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-xs text-white outline-none focus:border-[#F47521]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Privacy Policy</label>
            <textarea rows={4} value={settings.privacy_content || ''} onChange={(e) => setVal('privacy_content', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-xs text-white outline-none focus:border-[#F47521]" />
          </div>
        </div>

        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224] disabled:opacity-60">
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
        <div className="flex items-center gap-2">
          <BellPlus className="h-4 w-4 text-[#FF8224]" />
          <h2 className="font-display text-lg font-semibold text-white">Broadcast Notification</h2>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await adminApi.post('/api/admin/notifications/broadcast', { title: notifTitle, message: notifMsg, severity: 'info' });
            setNotifTitle('');
            setNotifMsg('');
            notify('Notification sent to all registered users.', 'success');
          }}
          className="mt-4 flex flex-col gap-3 md:flex-row"
        >
          <input required placeholder="Notification title" value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#F47521]" />
          <input required placeholder="Message" value={notifMsg} onChange={(e) => setNotifMsg(e.target.value)} className="flex-[2] rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#F47521]" />
          <button type="submit" className="rounded-xl bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-[#F47521]">Send</button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <h2 className="font-display text-lg font-semibold text-white">Announcements</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adminApi.post('/api/admin/announcements', { title: newAnnTitle, message: newAnnMsg, tone: newAnnTone });
              setNewAnnTitle('');
              setNewAnnMsg('');
              load();
              onChanged();
            }}
            className="space-y-2.5"
          >
            <input required placeholder="Announcement title" value={newAnnTitle} onChange={(e) => setNewAnnTitle(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#F47521]" />
            <textarea required rows={2} placeholder="Message" value={newAnnMsg} onChange={(e) => setNewAnnMsg(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-sm text-white outline-none focus:border-[#F47521]" />
            <div className="flex gap-2">
              <select value={newAnnTone} onChange={(e) => setNewAnnTone(e.target.value as 'info' | 'promo' | 'warning')} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white">
                <option value="info">Info</option>
                <option value="promo">Drop Update</option>
                <option value="warning">Warning</option>
              </select>
              <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-[#F47521] px-4 py-2 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5" /> Publish
              </button>
            </div>
          </form>
          <div className="divide-y divide-white/[0.06]">
            {announcements.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
                <div>
                  <div className="font-medium text-white">{a.title}</div>
                  <div className="text-[#8C8C9C]">{a.message}</div>
                </div>
                <button type="button" onClick={async () => { await adminApi.del(`/api/admin/announcements/${a.id}`); load(); onChanged(); }} className="text-white/40 hover:text-rose-400">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <h2 className="font-display text-lg font-semibold text-white">FAQ Items</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adminApi.post('/api/admin/faqs', { question: newFaqQ, answer: newFaqA });
              setNewFaqQ('');
              setNewFaqA('');
              load();
              onChanged();
            }}
            className="space-y-2.5"
          >
            <input required placeholder="Question" value={newFaqQ} onChange={(e) => setNewFaqQ(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#F47521]" />
            <textarea required rows={2} placeholder="Answer" value={newFaqA} onChange={(e) => setNewFaqA(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-sm text-white outline-none focus:border-[#F47521]" />
            <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-[#F47521] px-4 py-2 text-xs font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Add FAQ
            </button>
          </form>
          <div className="divide-y divide-white/[0.06]">
            {faqs.map((f) => (
              <div key={f.id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
                <div>
                  <div className="font-medium text-white">{f.question}</div>
                  <div className="text-[#8C8C9C]">{f.answer}</div>
                </div>
                <button type="button" onClick={async () => { await adminApi.del(`/api/admin/faqs/${f.id}`); load(); onChanged(); }} className="text-white/40 hover:text-rose-400">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminActivityLogs() {
  const [tab, setTab] = useState<'audit' | 'errors'>('audit');
  const [filterActor, setFilterActor] = useState('all');
  const [activityLogs, setActivityLogs] = useState<
    Array<{ id: number; actor_type: string; actor_label: string; action: string; details: string | null; ip_address: string | null; created_at: string }>
  >([]);
  const [errorLogs, setErrorLogs] = useState<
    Array<{ id: number; source: string; message: string; path: string | null; created_at: string }>
  >([]);

  const loadLogs = useCallback(async () => {
    try {
      const res = await adminApi.get<{ activityLogs: typeof activityLogs; errorLogs: typeof errorLogs }>(
        `/api/admin/logs?actorType=${filterActor}`
      );
      setActivityLogs(res.activityLogs);
      setErrorLogs(res.errorLogs);
    } catch {
      // Ignore
    }
  }, [filterActor]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">Activity Logs</h1>
        <p className="mt-1 text-sm text-[#9A9AA8]">
          Complete server-recorded audit trail of admin actions, user events, and server errors.
        </p>
      </div>

      <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#101014] p-1">
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${tab === 'audit' ? 'bg-[#1D1D25] text-white' : 'text-[#8C8C9C] hover:text-white'}`}
        >
          Audit Logs ({activityLogs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('errors')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${tab === 'errors' ? 'bg-[#1D1D25] text-white' : 'text-[#8C8C9C] hover:text-white'}`}
        >
          Error Logs ({errorLogs.length})
        </button>
      </div>

      {tab === 'audit' ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            {['all', 'admin', 'user', 'system'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterActor(t)}
                className={`rounded-lg px-3 py-1.5 text-xs capitalize ${
                  filterActor === t ? 'bg-[#F47521] text-white' : 'bg-white/[0.05] text-[#9A9AA8]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] text-[#8C8C9C]">
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                  <th className="px-4 py-3">IP</th>
                  <th className="px-4 py-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {activityLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-white">{l.actor_label}</td>
                    <td className="px-4 py-2.5 font-mono text-[#FF8224]">{l.action}</td>
                    <td className="px-4 py-2.5 text-[#9A9AA8]">{l.details || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-[#6E6E7C]">{l.ip_address || '—'}</td>
                    <td className="px-4 py-2.5 text-[#6E6E7C] tabular-nums">{formatDateTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-5">
          {errorLogs.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#8C8C9C]">No server errors logged.</p>
          ) : (
            <div className="divide-y divide-white/[0.06] text-xs">
              {errorLogs.map((e) => (
                <div key={e.id} className="py-3">
                  <div className="flex justify-between">
                    <span className="font-mono text-rose-400">{e.source} · {e.path || ''}</span>
                    <span className="text-[#6E6E7C]">{formatDateTime(e.created_at)}</span>
                  </div>
                  <div className="mt-1 text-[#C4C4D2]">{e.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminSecurity({ admin }: { admin: AdminProfile }) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'password' | 'sessions' | 'attempts' | 'admins' | 'backup' | 'firebase'>('password');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);
  const [envWarning, setEnvWarning] = useState<string | null>(null);

  const [sessions, setSessions] = useState<
    Array<{ id: number; ip_address: string | null; user_agent: string | null; expires_at: string; created_at: string; is_current: boolean }>
  >([]);
  const [attempts, setAttempts] = useState<
    Array<{ id: number; identifier: string; ip_address: string; succeeded: number; created_at: string }>
  >([]);
  const [adminsList, setAdminsList] = useState<
    Array<{ id: number; public_id: string; username: string; email: string; role: string; last_login_at: string | null }>
  >([]);

  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newRole, setNewRole] = useState<'super_admin' | 'manager' | 'moderator'>('moderator');

  const loadSecurity = useCallback(async () => {
    try {
      const [sRes, aRes] = await Promise.all([
        adminApi.get<{ sessions: typeof sessions }>('/api/admin/security/sessions'),
        adminApi.get<{ attempts: typeof attempts }>('/api/admin/security/attempts'),
      ]);
      setSessions(sRes.sessions);
      setAttempts(aRes.attempts);
    } catch {
      // Ignore
    }
  }, []);

  const loadAdmins = useCallback(async () => {
    if (admin.role !== 'super_admin') return;
    try {
      const res = await adminApi.get<{ admins: typeof adminsList }>('/api/admin/admins');
      setAdminsList(res.admins);
    } catch {
      // Ignore
    }
  }, [admin.role]);

  useEffect(() => {
    loadSecurity();
    loadAdmins();
  }, [loadSecurity, loadAdmins]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 10) {
      notify('New password must be at least 10 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('New passwords do not match.', 'error');
      return;
    }
    setChangingPw(true);
    setEnvWarning(null);
    try {
      const res = await adminApi.post<{ ok: boolean; envOverrideWarning: string | null }>(
        '/api/admin/security/change-password',
        { currentPassword, newPassword }
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setEnvWarning(res.envOverrideWarning);
      notify('Admin password updated and other sessions revoked.', 'success');
      loadSecurity();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Unable to change password.', 'error');
    } finally {
      setChangingPw(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = JSON.parse(text);
      await adminApi.post('/api/admin/system/restore', { backup });
      notify('Database backup restored successfully.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Invalid backup JSON file.', 'error');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">Security</h1>
        <p className="mt-1 text-sm text-[#9A9AA8]">
          Password management, active sessions, login attempts audit, admin roles, and backups.
        </p>
      </div>

      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-white/[0.08] bg-[#101014] p-1">
        {[
          { id: 'password', label: 'Change Password' },
          { id: 'sessions', label: `Active Sessions (${sessions.length})` },
          { id: 'attempts', label: 'Login Attempts' },
          ...(admin.role === 'super_admin'
            ? [
                { id: 'admins', label: 'Admin Roles' },
                { id: 'backup', label: 'Backup' },
              ]
            : []),
          { id: 'firebase', label: 'Firebase Sync' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
              tab === t.id ? 'bg-[#1D1D25] text-white' : 'text-[#8C8C9C] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'password' && (
        <div className="max-w-lg rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-[#FF8224]" />
            <h2 className="font-display text-lg font-semibold text-white">Change Admin Password</h2>
          </div>
          <p className="mt-1.5 text-xs text-[#9A9AA8]">
            Updates your salted scrypt password hash on the server and automatically revokes all other active sessions.
          </p>
          {envWarning && (
            <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
              {envWarning}
            </div>
          )}
          <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs text-[#C4C4D2]">Current Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#C4C4D2]">New Password (min 10 chars)</label>
              <input
                type="password"
                required
                minLength={10}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#C4C4D2]">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#F47521]"
              />
            </div>
            <button
              type="submit"
              disabled={changingPw}
              className="rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224] disabled:opacity-60"
            >
              {changingPw ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      )}

      {tab === 'sessions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#9A9AA8]">
              Active administrator sessions expire automatically after 12 hours.
            </p>
            {sessions.length > 1 && (
              <button
                type="button"
                onClick={async () => {
                  await adminApi.post('/api/admin/security/sessions/revoke-others');
                  notify('All other active sessions revoked.', 'success');
                  loadSecurity();
                }}
                className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
              >
                Revoke Other Sessions
              </button>
            )}
          </div>
          <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#101014]">
            {sessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs">
                <div className="flex items-start gap-3">
                  <MonitorSmartphone className="mt-0.5 h-4 w-4 text-[#FF8224]" />
                  <div>
                    <div className="flex items-center gap-2 font-medium text-white">
                      <span>{s.ip_address || 'Unknown IP'}</span>
                      {s.is_current && (
                        <span className="font-mono text-[10px] text-emerald-400">CURRENT</span>
                      )}
                    </div>
                    <div className="mt-0.5 max-w-md truncate text-[#8C8C9C]">
                      {s.user_agent || 'Browser session'}
                    </div>
                    <div className="mt-0.5 text-[#6E6E7C]">
                      Started {formatDateTime(s.created_at)} · Expires {formatDateTime(s.expires_at)}
                    </div>
                  </div>
                </div>
                {!s.is_current && (
                  <button
                    type="button"
                    onClick={async () => {
                      await adminApi.del(`/api/admin/security/sessions/${s.id}`);
                      notify('Session revoked.', 'info');
                      loadSecurity();
                    }}
                    className="rounded-lg border border-white/10 px-3 py-1.5 text-rose-300 hover:bg-rose-500/10"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'attempts' && (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#101014]">
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-5 py-3.5 text-xs text-[#9A9AA8]">
            <ShieldAlert className="h-4 w-4 text-[#FF8224]" />
            <span>IP addresses are locked for 15 minutes after 5 failed admin login attempts.</span>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-[#8C8C9C]">
                <th className="px-5 py-3">Identifier</th>
                <th className="px-5 py-3">IP Address</th>
                <th className="px-5 py-3">Result</th>
                <th className="px-5 py-3">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {attempts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-[#8C8C9C]">
                    No login attempts recorded yet.
                  </td>
                </tr>
              ) : (
                attempts.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-2.5 text-white">{a.identifier}</td>
                    <td className="px-5 py-2.5 font-mono text-[#9A9AA8]">{a.ip_address}</td>
                    <td className="px-5 py-2.5 font-medium">
                      {a.succeeded ? (
                        <span className="text-emerald-400">Success</span>
                      ) : (
                        <span className="text-rose-400">Failed</span>
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-[#6E6E7C] tabular-nums">{formatDateTime(a.created_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'admins' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await adminApi.post('/api/admin/admins', {
                  username: newUsername,
                  email: newEmail,
                  password: newAdminPassword,
                  role: newRole,
                });
                setNewUsername('');
                setNewEmail('');
                setNewAdminPassword('');
                notify('Admin account created.', 'success');
                loadAdmins();
              } catch (err) {
                notify(err instanceof ApiError ? err.message : 'Failed to create admin.', 'error');
              }
            }}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-white/[0.08] bg-[#101014] p-5 md:grid-cols-5"
          >
            <input required placeholder="Username" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white" />
            <input required type="email" placeholder="Email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white" />
            <input required type="password" minLength={10} placeholder="Password (10+)" value={newAdminPassword} onChange={(e) => setNewAdminPassword(e.target.value)} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white" />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'super_admin' | 'manager' | 'moderator')} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white">
              <option value="moderator">Moderator</option>
              <option value="manager">Manager</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <button type="submit" className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#F47521] px-3 py-2 text-xs font-semibold text-white">
              <ShieldPlus className="h-3.5 w-3.5" /> Add Admin
            </button>
          </form>

          <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#101014]">
            {adminsList.map((a) => (
              <div key={a.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                <div>
                  <div className="font-medium text-white">
                    {a.username} <span className="ml-2 font-mono text-xs text-[#FF8224]">{a.role}</span>
                  </div>
                  <div className="text-xs text-[#8C8C9C]">{a.email} · Last login {formatDateTime(a.last_login_at)}</div>
                </div>
                {a.id !== admin.id && (
                  <button
                    type="button"
                    onClick={async () => {
                      await adminApi.del(`/api/admin/admins/${a.id}`);
                      loadAdmins();
                    }}
                    className="text-white/40 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
            <DatabaseBackup className="h-6 w-6 text-[#FF8224]" />
            <h2 className="mt-3 font-display text-lg font-semibold text-white">Export Database Backup</h2>
            <p className="mt-1.5 text-sm text-[#9A9AA8]">
              Download a JSON snapshot of categories, inventory records, promo codes, settings, announcements, and FAQs.
            </p>
            <button
              type="button"
              onClick={() =>
                adminApi
                  .download('/api/admin/system/backup', `crunchyroll-hub-backup-${new Date().toISOString().slice(0, 10)}.json`)
                  .catch((err) => notify(err.message, 'error'))
              }
              className="mt-5 rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
            >
              Download Backup JSON
            </button>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
            <Upload className="h-6 w-6 text-[#FF8224]" />
            <h2 className="mt-3 font-display text-lg font-semibold text-white">Restore Backup (Local SQLite)</h2>
            <p className="mt-1.5 text-sm text-[#9A9AA8]">
              Upload a previously exported backup JSON file to safely merge records without wiping active admins.
            </p>
            <label className="mt-5 inline-block cursor-pointer rounded-xl border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white hover:bg-white/[0.12]">
              Select Backup JSON
              <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
            </label>
          </div>
        </div>
      )}

      {tab === 'firebase' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-[#9A9AA8]">
            <Cloud className="h-4 w-4 text-[#FF8224]" />
            <span>Optional Firestore cloud sync panel.</span>
          </div>
          <AdminFirebasePanel />
        </div>
      )}
    </div>
  );
}
