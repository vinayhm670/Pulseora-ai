import React from 'react';
import {
  Activity,
  Bell,
  Bot,
  CalendarHeart,
  FileBarChart2,
  Pill,
  ShieldAlert,
  Users,
  Watch,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppNotification,
  CycleEstimate,
  EmergencyEvent,
  HealthMeasurement,
  IntegrationStatuses,
  MedicineSchedule,
  NavModuleId,
  TrustedContact,
  UserSessionInfo,
  WearableDevice,
} from '../lib/types';

interface OverviewModuleProps {
  user: UserSessionInfo;
  integrations: IntegrationStatuses | null;
  wearable: WearableDevice | null;
  measurements: HealthMeasurement[];
  medicines: MedicineSchedule[];
  contacts: TrustedContact[];
  activeEmergency: EmergencyEvent | null;
  cycleEstimate: CycleEstimate | null;
  notifications: AppNotification[];
  onNavigate: (tab: NavModuleId) => void;
  onTriggerSos: () => void;
}

export function OverviewModule({
  user,
  integrations,
  wearable,
  measurements,
  medicines,
  contacts,
  activeEmergency,
  cycleEstimate,
  notifications,
  onNavigate,
  onTriggerSos,
}: OverviewModuleProps) {
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const latestByType = (type: HealthMeasurement['metricType']) =>
    measurements.find((m) => m.metricType === type) || null;

  const latestHr = latestByType('heart_rate');
  const latestSpo2 = latestByType('spo2');
  const latestTemp = latestByType('temperature');
  const latestSteps = latestByType('steps');

  const weeklyActivity = measurements
    .filter((m) => m.metricType === 'steps' && m.valueNumber !== null)
    .slice(0, 7)
    .reverse()
    .map((m) => ({
      date: new Date(m.recordedAt).toLocaleDateString(undefined, { weekday: 'short' }),
      steps: m.valueNumber,
    }));

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeContactsCount = contacts.filter((c) => c.isActive).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6">
        <div>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8] font-mono-tabular">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
            {' · '}
            {new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#123C3A] dark:text-[#DCECE5] mt-1">
            {greeting}, {user.fullName}
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Personal health summary, SHAKTI safety readiness, and connected care updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('ai-companion')}
            className="px-4 py-2.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-2 hover:bg-[#DCECE5]/40 dark:hover:bg-[#19312E] whitespace-nowrap"
          >
            <Bot className="w-4 h-4 text-[#123C3A] dark:text-[#DCECE5]" />
            <span>Ask AI Companion</span>
          </button>
          <button
            type="button"
            onClick={onTriggerSos}
            className="px-4 py-2.5 rounded-lg bg-[#C24139] hover:bg-[#A6352E] text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>{activeEmergency ? 'Active SOS Controls' : 'SHAKTI SOS'}</span>
          </button>
        </div>
      </div>

      {/* Integration & Status Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <div className="flex items-center justify-between text-xs text-[#788783] dark:text-[#96ACA8]">
            <span>PULSEORA WATCH</span>
            <Watch className="w-4 h-4 text-[#123C3A] dark:text-[#DCECE5]" />
          </div>
          <p className="font-display text-lg font-semibold mt-2 text-[#123C3A] dark:text-[#DCECE5]">
            {wearable?.connectionStatus || 'Not Connected'}
          </p>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-1">
            {wearable?.lastSyncedAt
              ? `Last synced ${new Date(wearable.lastSyncedAt).toLocaleString()}`
              : 'No physical watch connected'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <div className="flex items-center justify-between text-xs text-[#788783] dark:text-[#96ACA8]">
            <span>SHAKTI Readiness</span>
            <Users className="w-4 h-4 text-[#D97770]" />
          </div>
          <p className="font-display text-lg font-semibold mt-2 font-mono-tabular">
            {activeContactsCount} Active Contact{activeContactsCount === 1 ? '' : 's'}
          </p>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-1">
            SMS: {integrations?.sms.status || 'Not Configured'} · WA: {integrations?.whatsapp.status || 'Not Configured'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <div className="flex items-center justify-between text-xs text-[#788783] dark:text-[#96ACA8]">
            <span>Medicine Schedules</span>
            <Pill className="w-4 h-4 text-[#243B53] dark:text-[#DCECE5]" />
          </div>
          <p className="font-display text-lg font-semibold mt-2 font-mono-tabular">
            {medicines.filter((m) => m.isActive).length} Scheduled
          </p>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-1">
            {medicines.length > 0
              ? `Next: ${medicines[0].medicineName} (${medicines[0].scheduleTime})`
              : 'No medicines added yet'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <div className="flex items-center justify-between text-xs text-[#788783] dark:text-[#96ACA8]">
            <span>Notifications & AI</span>
            <Bell className="w-4 h-4 text-[#E9B96E]" />
          </div>
          <p className="font-display text-lg font-semibold mt-2 font-mono-tabular">
            {unreadCount} Unread Alert{unreadCount === 1 ? '' : 's'}
          </p>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-1">
            Gemini AI: {integrations?.gemini.status || 'Checking...'}
          </p>
        </div>
      </div>

      {/* Latest Available Readings (Real Data Only) */}
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2">
              <Activity className="w-4 h-4" />
              <span>Latest Recorded Health Readings</span>
            </h2>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
              Displays only real synchronized smartwatch or manually logged entries.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('watch')}
            className="text-xs font-semibold text-[#123C3A] dark:text-[#DCECE5] hover:underline"
          >
            Manage Smartwatch & Readings
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2 border-t border-[#344442]/10 dark:border-[#24423E]">
          <div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Heart Rate</p>
            <p className="font-mono-tabular text-xl font-semibold mt-1">
              {latestHr ? `${latestHr.valueText} ${latestHr.unit}` : 'No reading'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Blood Oxygen (SpO2)</p>
            <p className="font-mono-tabular text-xl font-semibold mt-1">
              {latestSpo2 ? `${latestSpo2.valueText}${latestSpo2.unit}` : 'No reading'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Temperature</p>
            <p className="font-mono-tabular text-xl font-semibold mt-1">
              {latestTemp ? `${latestTemp.valueText} ${latestTemp.unit}` : 'No reading'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Daily Steps</p>
            <p className="font-mono-tabular text-xl font-semibold mt-1">
              {latestSteps ? `${latestSteps.valueText}` : 'No reading'}
            </p>
          </div>
        </div>
      </div>

      {/* Two-Column Activity + Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#123C3A] dark:text-[#DCECE5]">
              Recorded Weekly Activity (Steps)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-1 hover:underline"
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              <span>Open Health Reports</span>
            </button>
          </div>

          {weeklyActivity.length > 0 ? (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyActivity}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="steps" fill="#123C3A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-48 rounded-lg bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] flex flex-col items-center justify-center p-6 text-center">
              <p className="text-sm font-medium">No activity measurements recorded yet.</p>
              <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-1">
                Connect PULSEORA Watch or log daily steps in the Watch / Health module to view trends.
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold flex items-center gap-2">
                <CalendarHeart className="w-4 h-4 text-[#D97770]" />
                <span>CycleSense Summary</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('cyclesense')}
                className="text-xs font-semibold text-[#123C3A] dark:text-[#DCECE5] hover:underline"
              >
                Open
              </button>
            </div>
            <p className="text-sm">
              {cycleEstimate?.hasEnoughData
                ? `${cycleEstimate.currentEstimatedPhase} · Next estimated window: ${cycleEstimate.estimatedWindowRange}`
                : 'No cycle records logged yet. Your data remains strictly private.'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Recent Notifications</h3>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-semibold text-[#123C3A] dark:text-[#DCECE5] hover:underline"
              >
                View All
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">No recent notifications.</p>
            ) : (
              <ul className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
                {notifications.slice(0, 3).map((n) => (
                  <li key={n.id} className="py-2 text-xs">
                    <p className="font-semibold">{n.title}</p>
                    <p className="text-[#788783] dark:text-[#96ACA8] mt-0.5">
                      {n.category} · {n.deliveryChannel} ({n.deliveryStatus})
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
