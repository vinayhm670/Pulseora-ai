import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Trash2, Settings as SettingsIcon, Download, ShieldAlert, Server } from 'lucide-react';
import { apiRequest } from '../api/client';
import type {
  AppNotification,
  IntegrationStatuses,
  NavModuleId,
  TrustedContact,
  UserProfile,
} from '../lib/types';

/* ==================== NOTIFICATIONS CENTRE ==================== */
interface NotificationsModuleProps {
  notifications: AppNotification[];
  onRefresh: () => Promise<void>;
}

const CATEGORIES: Array<'All' | AppNotification['category']> = [
  'All',
  'Emergency',
  'SMS',
  'WhatsApp',
  'SHAKTI',
  'Safe Passage',
  'Medicine',
  'Health',
  'Smartwatch',
  'CycleSense',
  'Wellness',
  'Reports',
  'Family',
  'Doctor',
];

export function NotificationsModule({ notifications, onRefresh }: NotificationsModuleProps) {
  const [filter, setFilter] = useState<'All' | AppNotification['category']>('All');

  const filtered =
    filter === 'All' ? notifications : notifications.filter((n) => n.category === filter);

  async function markAllRead() {
    await apiRequest('/api/notifications/mark-all-read', { method: 'POST' });
    await onRefresh();
  }

  async function toggleRead(n: AppNotification) {
    await apiRequest(`/api/notifications/${n.id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({ isRead: !n.isRead }),
    });
    await onRefresh();
  }

  async function deleteNotification(id: string) {
    await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
            <Bell className="w-6 h-6" />
            <span>Notifications Centre</span>
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Displays exact delivery channels (In-App vs SMS vs WhatsApp) and authentic provider statuses.
          </p>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="px-4 py-2 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <CheckCheck className="w-4 h-4" />
          <span>Mark All as Read</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
              filter === cat
                ? 'bg-[#123C3A] text-white border-[#123C3A]'
                : 'bg-white dark:bg-[#132624] border-[#344442]/15 dark:border-[#24423E]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6">
        {filtered.length === 0 ? (
          <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No notifications in this category.</p>
        ) : (
          <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
            {filtered.map((n) => (
              <div key={n.id} className={`py-3.5 flex items-start justify-between gap-3 ${n.isRead ? 'opacity-70' : ''}`}>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#788783] dark:text-[#96ACA8]">
                    <span>{n.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Channel: {n.deliveryChannel}</span>
                    <span aria-hidden="true">·</span>
                    <span>Status: {n.deliveryStatus}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{new Date(n.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-sm font-semibold">{n.title}</p>
                  <p className="text-xs text-[#344442] dark:text-[#DCECE5]">{n.message}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleRead(n)}
                    className="px-2.5 py-1 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs"
                  >
                    {n.isRead ? 'Unread' : 'Read'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete notification ${n.title}`}
                    onClick={() => deleteNotification(n.id)}
                    className="p-1.5 rounded-lg text-[#B43D35] hover:bg-[#D97770]/15"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== SETTINGS ==================== */
interface SettingsModuleProps {
  contacts: TrustedContact[];
  integrations: IntegrationStatuses | null;
  theme: 'light' | 'dark';
  onThemeChange: (t: 'light' | 'dark') => void;
  onNavigate: (tab: NavModuleId) => void;
  onAccountDeleted: () => void;
}

export function SettingsModule({
  contacts,
  integrations,
  theme,
  onThemeChange,
  onNavigate,
  onAccountDeleted,
}: SettingsModuleProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    apiRequest<UserProfile>('/api/profile')
      .then((p) => setProfile(p))
      .catch(() => {});
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      await apiRequest('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });
      onThemeChange(profile.theme);
      setSaveMsg('Settings and profile saved.');
    } finally {
      setSaving(false);
    }
  }

  async function handleExportData() {
    const data = await apiRequest<Record<string, unknown>>('/api/auth/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulseora-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteAccount() {
    await apiRequest('/api/auth/account', { method: 'DELETE' });
    onAccountDeleted();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6">
        <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
          <SettingsIcon className="w-6 h-6" />
          <span>Settings & Profile</span>
        </h1>
        <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
          Manage your personal details, theme, accessibility, emergency contacts, integration health, and data export.
        </p>
      </div>

      {profile && (
        <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Profile & Medical Emergency Details</h2>
            {saveMsg && <p role="status" className="text-xs text-[#123C3A] dark:text-[#DCECE5] bg-[#DCECE5]/50 dark:bg-[#19312E] p-2.5 rounded-lg">{saveMsg}</p>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="set-name" className="block text-xs font-semibold mb-1">Full Name</label>
                <input
                  id="set-name"
                  type="text"
                  value={profile.fullName}
                  onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="set-phone" className="block text-xs font-semibold mb-1">Phone</label>
                <input
                  id="set-phone"
                  type="tel"
                  value={profile.phone}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="set-dob" className="block text-xs font-semibold mb-1">Date of Birth</label>
                <input
                  id="set-dob"
                  type="date"
                  value={profile.dateOfBirth}
                  onChange={(e) => setProfile({ ...profile, dateOfBirth: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="set-gender" className="block text-xs font-semibold mb-1">Gender (Optional)</label>
                <input
                  id="set-gender"
                  type="text"
                  value={profile.gender}
                  onChange={(e) => setProfile({ ...profile, gender: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="set-blood" className="block text-xs font-semibold mb-1">Blood Group</label>
                <input
                  id="set-blood"
                  type="text"
                  value={profile.bloodGroup}
                  onChange={(e) => setProfile({ ...profile, bloodGroup: e.target.value })}
                  placeholder="e.g. O+"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="set-lang" className="block text-xs font-semibold mb-1">Preferred Language</label>
                <select
                  id="set-lang"
                  value={profile.preferredLanguage}
                  onChange={(e) => setProfile({ ...profile, preferredLanguage: e.target.value as 'en' | 'kn' | 'hi' })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                >
                  <option value="en">English</option>
                  <option value="kn">Kannada (ಕನ್ನಡ)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="set-allergies" className="block text-xs font-semibold mb-1">Allergies</label>
              <input
                id="set-allergies"
                type="text"
                value={profile.allergies}
                onChange={(e) => setProfile({ ...profile, allergies: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="set-emerg" className="block text-xs font-semibold mb-1">Emergency Medical Notes</label>
              <textarea
                id="set-emerg"
                rows={2}
                value={profile.emergencyNotes}
                onChange={(e) => setProfile({ ...profile, emergencyNotes: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#344442]/10 dark:border-[#24423E]">
              <div>
                <label htmlFor="set-theme" className="block text-xs font-semibold mb-1">Interface Theme</label>
                <select
                  id="set-theme"
                  value={profile.theme}
                  onChange={(e) => {
                    const nextTheme = e.target.value as 'light' | 'dark';
                    setProfile({ ...profile, theme: nextTheme });
                    onThemeChange(nextTheme);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                >
                  <option value="light">Warm Ivory (Light)</option>
                  <option value="dark">Deep Teal Slate (Dark)</option>
                </select>
              </div>
              <div>
                <label htmlFor="set-countdown" className="block text-xs font-semibold mb-1">SOS Countdown (seconds)</label>
                <input
                  id="set-countdown"
                  type="number"
                  min={1}
                  max={30}
                  value={profile.sosCountdownSeconds}
                  onChange={(e) => setProfile({ ...profile, sosCountdownSeconds: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>

          <div className="lg:col-span-5 space-y-5">
            {/* Settings -> Emergency Contacts */}
            <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#D97770]" />
                  <span>Emergency Contacts</span>
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('shakti')}
                  className="text-xs font-semibold text-[#123C3A] dark:text-[#DCECE5] hover:underline"
                >
                  Add / Edit in SHAKTI
                </button>
              </div>
              {contacts.length === 0 ? (
                <p className="text-xs text-[#788783] dark:text-[#96ACA8]">No emergency contacts saved yet.</p>
              ) : (
                <ul className="divide-y divide-[#344442]/10 dark:divide-[#24423E] text-xs">
                  {contacts.map((c) => (
                    <li key={c.id} className="py-2 flex justify-between">
                      <span>{c.fullName} ({c.relationship})</span>
                      <span className="font-mono-tabular">{c.countryCode} {c.mobileNumber}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Real Integration Configuration Status */}
            <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Server className="w-4 h-4" />
                <span>Server Integration Status</span>
              </h2>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span>Gemini AI ({integrations?.gemini.model || 'gemini-4-hydrogen'})</span>
                  <span className="font-semibold">{integrations?.gemini.status || 'Checking...'}</span>
                </div>
                <div className="flex justify-between">
                  <span>SMS Gateway ({integrations?.sms.provider || 'Unconfigured'})</span>
                  <span className="font-semibold">{integrations?.sms.status || 'Not Configured'}</span>
                </div>
                <div className="flex justify-between">
                  <span>WhatsApp Business Cloud API</span>
                  <span className="font-semibold">{integrations?.whatsapp.status || 'Not Configured'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Database</span>
                  <span className="font-semibold">{integrations?.database.status || 'Connected'}</span>
                </div>
              </div>
            </div>

            {/* Data Export & Deletion */}
            <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
              <h2 className="font-display text-base font-semibold">Privacy, Export & Account Deletion</h2>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleExportData}
                  className="px-4 py-2 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export My Data (JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="px-4 py-2 rounded-lg border border-[#D97770]/40 text-[#B43D35] dark:text-[#F49D97] text-xs font-semibold"
                >
                  Delete Account
                </button>
              </div>
              {confirmDelete && (
                <div className="p-3 rounded-lg bg-[#D97770]/15 text-xs space-y-2">
                  <p>This permanently removes your account and all health records.</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={handleDeleteAccount} className="px-3 py-1.5 rounded bg-[#C24139] text-white font-semibold">
                      Confirm Permanent Delete
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded border border-[#344442]/20">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
