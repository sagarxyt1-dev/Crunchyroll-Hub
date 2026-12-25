import React, { useCallback, useEffect, useState } from 'react';
import {
  BellPlus,
  DatabaseBackup,
  Plus,
  Save,
  ShieldPlus,
  Trash2,
  Upload,
} from 'lucide-react';
import { adminApi, ApiError, formatDateTime } from '../../lib/api';
import type { AdminProfile, AnnouncementItem, FaqItem } from '../../types';
import { useToast } from '../ToastContext';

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
      return JSON.parse(settings.homepage_sections || '{"hero":true,"stats":true,"recent_rewards":true,"announcements":true,"faq":true}');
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
      notify('Website settings saved and synced live.', 'success');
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
        <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
          Website Management
        </h1>
        <p className="mt-1 text-sm text-[#9A9AA8]">
          Changes saved here reflect immediately on the public user dashboard.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Website Name</label>
            <input value={settings.site_name || ''} onChange={(e) => setVal('site_name', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Support Username</label>
            <input value={settings.support_username || ''} onChange={(e) => setVal('support_username', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Tagline</label>
            <input value={settings.site_tagline || ''} onChange={(e) => setVal('site_tagline', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Custom Logo URL (optional)</label>
            <input value={settings.logo_url || ''} onChange={(e) => setVal('logo_url', e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Custom Favicon URL (optional)</label>
            <input value={settings.favicon_url || ''} onChange={(e) => setVal('favicon_url', e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Top Announcement Banner (leave blank to hide)</label>
            <input value={settings.announcement_banner || ''} onChange={(e) => setVal('announcement_banner', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Support Contact URL</label>
            <input value={settings.support_url || ''} onChange={(e) => setVal('support_url', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Generator Animation (ms)</label>
            <input type="number" min={800} max={8000} value={settings.generator_animation_ms || '2600'} onChange={(e) => setVal('generator_animation_ms', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Default Daily Limit</label>
            <input type="number" min={0} max={500} value={settings.default_daily_limit || '5'} onChange={(e) => setVal('default_daily_limit', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Low Stock Alert Threshold</label>
            <input type="number" min={1} max={1000} value={settings.low_stock_threshold || '5'} onChange={(e) => setVal('low_stock_threshold', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-[#FF6B00]" />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 border-t border-white/[0.07] pt-5 text-sm text-[#C4C4D2]">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={settings.maintenance_mode === 'true'}
              onChange={(e) => setVal('maintenance_mode', e.target.checked ? 'true' : 'false')}
              className="accent-[#FF6B00]"
            />
            Maintenance Mode
          </label>
          {['hero', 'stats', 'recent_rewards', 'announcements', 'faq'].map((sec) => (
            <label key={sec} className="inline-flex cursor-pointer items-center gap-2 capitalize">
              <input
                type="checkbox"
                checked={Boolean(homepageSections[sec])}
                onChange={() => toggleSection(sec)}
                className="accent-[#FF6B00]"
              />
              Show {sec.replace('_', ' ')}
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Terms & Conditions</label>
            <textarea rows={4} value={settings.terms_content || ''} onChange={(e) => setVal('terms_content', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-xs text-white outline-none focus:border-[#FF6B00]" />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#9A9AA8]">Privacy Policy</label>
            <textarea rows={4} value={settings.privacy_content || ''} onChange={(e) => setVal('privacy_content', e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-xs text-white outline-none focus:border-[#FF6B00]" />
          </div>
        </div>

        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224] disabled:opacity-60">
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Broadcast User Notification */}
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
          <input required placeholder="Notification title" value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} className="flex-1 rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#FF6B00]" />
          <input required placeholder="Message" value={notifMsg} onChange={(e) => setNotifMsg(e.target.value)} className="flex-[2] rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#FF6B00]" />
          <button type="submit" className="rounded-xl bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-[#FF6B00]">Send</button>
        </form>
      </div>

      {/* Announcements & FAQs */}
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
            <input required placeholder="Announcement title" value={newAnnTitle} onChange={(e) => setNewAnnTitle(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#FF6B00]" />
            <textarea required rows={2} placeholder="Message" value={newAnnMsg} onChange={(e) => setNewAnnMsg(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-sm text-white outline-none focus:border-[#FF6B00]" />
            <div className="flex gap-2">
              <select value={newAnnTone} onChange={(e) => setNewAnnTone(e.target.value as 'info' | 'promo' | 'warning')} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white">
                <option value="info">Info</option>
                <option value="promo">Drop Update</option>
                <option value="warning">Warning</option>
              </select>
              <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white">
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
            <input required placeholder="Question" value={newFaqQ} onChange={(e) => setNewFaqQ(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] px-3.5 py-2 text-sm text-white outline-none focus:border-[#FF6B00]" />
            <textarea required rows={2} placeholder="Answer" value={newFaqA} onChange={(e) => setNewFaqA(e.target.value)} className="w-full rounded-xl border border-white/10 bg-[#08080A] p-3 text-sm text-white outline-none focus:border-[#FF6B00]" />
            <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-white">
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

export function AdminLogsAndSecurity({ admin }: { admin: AdminProfile }) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'audit' | 'errors' | 'admins' | 'backup'>('audit');
  const [filterActor, setFilterActor] = useState('all');
  const [activityLogs, setActivityLogs] = useState<Array<{ id: number; actor_type: string; actor_label: string; action: string; details: string | null; ip_address: string | null; created_at: string }>>([]);
  const [errorLogs, setErrorLogs] = useState<Array<{ id: number; source: string; message: string; path: string | null; created_at: string }>>([]);
  const [adminsList, setAdminsList] = useState<Array<{ id: number; public_id: string; username: string; email: string; role: string; last_login_at: string | null }>>([]);

  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'super_admin' | 'manager' | 'moderator'>('moderator');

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
    loadLogs();
    loadAdmins();
  }, [loadLogs, loadAdmins]);

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = JSON.parse(text);
      await adminApi.post('/api/admin/system/restore', { backup });
      notify('Database backup restored successfully.', 'success');
      loadLogs();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Invalid backup JSON file.', 'error');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-white md:text-3xl">
          Logs, Roles & Database
        </h1>
        <p className="mt-1 text-sm text-[#9A9AA8]">
          Audit history, error logging, role-based administrators, and SQLite backup tools.
        </p>
      </div>

      <div className="inline-flex flex-wrap rounded-xl border border-white/[0.08] bg-[#101014] p-1">
        {[
          { id: 'audit', label: 'Audit Logs' },
          { id: 'errors', label: `Error Logs (${errorLogs.length})` },
          ...(admin.role === 'super_admin'
            ? [
                { id: 'admins', label: 'Admin Roles (RBAC)' },
                { id: 'backup', label: 'Backup & Restore' },
              ]
            : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as 'audit' | 'errors' | 'admins' | 'backup')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${tab === t.id ? 'bg-[#1D1D25] text-white' : 'text-[#8C8C9C] hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'audit' && (
        <div className="space-y-3">
          <div className="flex gap-2">
            {['all', 'admin', 'user', 'system'].map((t) => (
              <button key={t} type="button" onClick={() => setFilterActor(t)} className={`rounded-lg px-3 py-1.5 text-xs capitalize ${filterActor === t ? 'bg-[#FF6B00] text-white' : 'bg-white/[0.05] text-[#9A9AA8]'}`}>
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
                  <th className="px-4 py-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {activityLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-white">{l.actor_label}</td>
                    <td className="px-4 py-2.5 font-mono text-[#FF8224]">{l.action}</td>
                    <td className="px-4 py-2.5 text-[#9A9AA8]">{l.details || '—'}</td>
                    <td className="px-4 py-2.5 text-[#6E6E7C] tabular-nums">{formatDateTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'errors' && (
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

      {tab === 'admins' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await adminApi.post('/api/admin/admins', { username: newUsername, email: newEmail, password: newPassword, role: newRole });
                setNewUsername('');
                setNewEmail('');
                setNewPassword('');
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
            <input required type="password" minLength={10} placeholder="Password (10+)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white" />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'super_admin' | 'manager' | 'moderator')} className="rounded-xl border border-white/10 bg-[#08080A] px-3 py-2 text-xs text-white">
              <option value="moderator">Moderator</option>
              <option value="manager">Manager</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <button type="submit" className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B00] px-3 py-2 text-xs font-semibold text-white">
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
                  <button type="button" onClick={async () => { await adminApi.del(`/api/admin/admins/${a.id}`); loadAdmins(); }} className="text-white/40 hover:text-rose-400">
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
              Download a JSON snapshot of categories, rewards, promo codes, settings, announcements, FAQs, and history.
            </p>
            <button
              type="button"
              onClick={() =>
                adminApi
                  .download('/api/admin/system/backup', `crunchyroll-hub-backup-${new Date().toISOString().slice(0, 10)}.json`)
                  .catch((err) => notify(err.message, 'error'))
              }
              className="mt-5 rounded-xl bg-[#FF6B00] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#FF8224]"
            >
              Download Backup JSON
            </button>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#101014] p-6">
            <Upload className="h-6 w-6 text-[#FF8224]" />
            <h2 className="mt-3 font-display text-lg font-semibold text-white">Restore Backup</h2>
            <p className="mt-1.5 text-sm text-[#9A9AA8]">
              Upload a previously exported backup JSON file to safely merge records back into SQLite without wiping active admins.
            </p>
            <label className="mt-5 inline-block cursor-pointer rounded-xl border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white hover:bg-white/[0.12]">
              Select Backup JSON
              <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
