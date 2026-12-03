import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  CalendarHeart,
  FileBarChart2,
  HeartHandshake,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Pill,
  Settings as SettingsIcon,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Sun,
  Users,
  Watch,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { LiveTrackingPage } from './components/LiveTrackingPage';
import { SosFlowModal } from './components/SosFlowModal';
import { OverviewModule } from './components/OverviewModule';
import { ShaktiModule } from './components/ShaktiModule';
import { EmergencyCentreModule } from './components/EmergencyCentreModule';
import { AiCompanionModule } from './components/AiCompanionModule';
import { WatchModule } from './components/WatchModule';
import { CycleSenseModule, WomenCareModule } from './components/WomenCareAndCycleModule';
import { ElderCareModule } from './components/ElderCareModule';
import { MindCareModule } from './components/MindCareModule';
import {
  DoctorConnectModule,
  FamilyConnectModule,
  ReportsModule,
} from './components/ReportsFamilyDoctorModule';
import { NotificationsModule, SettingsModule } from './components/NotificationsAndSettingsModule';
import type {
  AppNotification,
  CycleEstimate,
  CycleRecord,
  DoctorConnection,
  EmergencyEvent,
  FamilyConnection,
  HealthMeasurement,
  HealthReport,
  IntegrationStatuses,
  MedicineLog,
  MedicineSchedule,
  MoodRecord,
  NavModuleId,
  SafePassageJourney,
  TrustedContact,
  UserSessionInfo,
  WearableDevice,
} from './lib/types';

const NAV_ITEMS: Array<{ id: NavModuleId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'womencare', label: 'WomenCare', icon: HeartHandshake },
  { id: 'shakti', label: 'SHAKTI Safety', icon: ShieldAlert },
  { id: 'eldercare', label: 'ElderCare', icon: Pill },
  { id: 'watch', label: 'PULSEORA WATCH', icon: Watch },
  { id: 'cyclesense', label: 'CycleSense', icon: CalendarHeart },
  { id: 'mindcare', label: 'MindCare', icon: Sparkles },
  { id: 'ai-companion', label: 'AI Companion', icon: Bot },
  { id: 'reports', label: 'AI Health Reports', icon: FileBarChart2 },
  { id: 'family', label: 'Family Connect', icon: Users },
  { id: 'doctor', label: 'Doctor Connect', icon: Stethoscope },
  { id: 'emergency-centre', label: 'Emergency Centre', icon: Activity },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function App() {
  // Check if path is /track/:token
  const [trackingToken, setTrackingToken] = useState<string | null>(() => {
    const match = window.location.pathname.match(/^\/track\/([a-zA-Z0-9_-]+)$/);
    return match ? match[1] : null;
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = window.localStorage.getItem('pulseora_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [user, setUser] = useState<UserSessionInfo | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavModuleId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Shared domain state
  const [integrations, setIntegrations] = useState<IntegrationStatuses | null>(null);
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [events, setEvents] = useState<EmergencyEvent[]>([]);
  const [journeys, setJourneys] = useState<SafePassageJourney[]>([]);
  const [wearable, setWearable] = useState<WearableDevice | null>(null);
  const [syncHistory, setSyncHistory] = useState<Array<{ id: string; status: string; readings_synced: number; message: string; synced_at: string }>>([]);
  const [measurements, setMeasurements] = useState<HealthMeasurement[]>([]);
  const [medicines, setMedicines] = useState<MedicineSchedule[]>([]);
  const [medicineLogs, setMedicineLogs] = useState<MedicineLog[]>([]);
  const [cycleRecords, setCycleRecords] = useState<CycleRecord[]>([]);
  const [cycleEstimate, setCycleEstimate] = useState<CycleEstimate | null>(null);
  const [womenNotes, setWomenNotes] = useState<Array<{ id: string; title: string; content: string; created_at: string }>>([]);
  const [moods, setMoods] = useState<MoodRecord[]>([]);
  const [reports, setReports] = useState<HealthReport[]>([]);
  const [family, setFamily] = useState<FamilyConnection[]>([]);
  const [doctors, setDoctors] = useState<DoctorConnection[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Global SOS modal state
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [sosSourceModule, setSosSourceModule] = useState('SHAKTI');
  const [sosCountdown, setSosCountdown] = useState(5);

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('pulseora_theme', theme);
  }, [theme]);

  // Verify existing HttpOnly cookie session on initial load without triggering 401 console errors
  useEffect(() => {
    apiRequest<{ authenticated: boolean; user: UserSessionInfo | null }>('/api/auth/session')
      .then((res) => {
        if (res.authenticated && res.user) {
          setUser(res.user);
          if (res.user.theme) setTheme(res.user.theme);
        } else {
          setUser(null);
        }
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  const refreshAllData = useCallback(async () => {
    if (!user) return;
    const [
      intRes,
      cntRes,
      evRes,
      jrnRes,
      watchRes,
      measRes,
      medSchedRes,
      medLogRes,
      cycRes,
      noteRes,
      moodRes,
      repRes,
      famRes,
      docRes,
      ntfRes,
      profRes,
    ] = await Promise.all([
      apiRequest<IntegrationStatuses>('/api/integrations/status').catch(() => null),
      apiRequest<TrustedContact[]>('/api/shakti/contacts').catch(() => []),
      apiRequest<EmergencyEvent[]>('/api/shakti/events').catch(() => []),
      apiRequest<SafePassageJourney[]>('/api/shakti/journeys').catch(() => []),
      apiRequest<{ device: WearableDevice | null; syncHistory: Array<{ id: string; status: string; readings_synced: number; message: string; synced_at: string }> }>('/api/watch').catch(() => ({ device: null, syncHistory: [] })),
      apiRequest<HealthMeasurement[]>('/api/health/measurements').catch(() => []),
      apiRequest<MedicineSchedule[]>('/api/medicines/schedules').catch(() => []),
      apiRequest<MedicineLog[]>('/api/medicines/logs').catch(() => []),
      apiRequest<{ records: CycleRecord[]; estimate: CycleEstimate }>('/api/cyclesense').catch(() => ({ records: [], estimate: null })),
      apiRequest<Array<{ id: string; title: string; content: string; created_at: string }>>('/api/notes?module=womencare').catch(() => []),
      apiRequest<MoodRecord[]>('/api/mindcare/moods').catch(() => []),
      apiRequest<HealthReport[]>('/api/reports').catch(() => []),
      apiRequest<FamilyConnection[]>('/api/family').catch(() => []),
      apiRequest<DoctorConnection[]>('/api/doctors').catch(() => []),
      apiRequest<AppNotification[]>('/api/notifications').catch(() => []),
      apiRequest<{ sosCountdownSeconds: number }>('/api/profile').catch(() => ({ sosCountdownSeconds: 5 })),
    ]);

    if (intRes) setIntegrations(intRes);
    setContacts(cntRes);
    setEvents(evRes);
    setJourneys(jrnRes);
    setWearable(watchRes.device);
    setSyncHistory(watchRes.syncHistory || []);
    setMeasurements(measRes);
    setMedicines(medSchedRes);
    setMedicineLogs(medLogRes);
    setCycleRecords(cycRes.records);
    setCycleEstimate(cycRes.estimate);
    setWomenNotes(noteRes);
    setMoods(moodRes);
    setReports(repRes);
    setFamily(famRes);
    setDoctors(docRes);
    setNotifications(ntfRes);
    setSosCountdown(profRes.sosCountdownSeconds || 5);
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshAllData();
    }
  }, [user, refreshAllData]);

  // Continuous live GPS watchPosition while an emergency sharing session is active
  const activeEmergency = events.find((e) => e.status === 'Active') || null;
  useEffect(() => {
    if (!user || !activeEmergency || !activeEmergency.sharingActive || !('geolocation' in navigator)) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        apiRequest('/api/location/update', {
          method: 'POST',
          body: JSON.stringify({
            emergencyId: activeEmergency.id,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          }),
        }).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 10_000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [user, activeEmergency?.id, activeEmergency?.sharingActive]);

  function openSosFrom(source: string) {
    setSosSourceModule(source);
    setSosModalOpen(true);
  }

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setUser(null);
  }

  if (trackingToken) {
    return (
      <LiveTrackingPage
        token={trackingToken}
        onBackHome={() => {
          window.history.pushState({}, '', '/');
          setTrackingToken(null);
        }}
      />
    );
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F5F2EA] dark:bg-[#0D1B1A] flex items-center justify-center text-sm text-[#788783]">
        Loading PULSEORA...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onAuthenticated={(u) => {
          setUser(u);
          if (u.theme) setTheme(u.theme);
        }}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeNavLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-[#F5F2EA] dark:bg-[#0D1B1A] text-[#344442] dark:text-[#E8EFED] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#132624] border-r border-[#344442]/10 dark:border-[#24423E]">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-[#344442]/10 dark:border-[#24423E]">
          <div className="w-8 h-8 rounded-lg bg-[#123C3A] text-white flex items-center justify-center">
            <HeartPulse className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#123C3A] dark:text-[#DCECE5]">
            PULSEORA
          </span>
        </div>

        <nav aria-label="Primary modules" className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#123C3A] text-white'
                    : 'text-[#344442] dark:text-[#DCECE5] hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="font-mono-tabular text-[11px] font-semibold opacity-90">{unreadCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#344442]/10 dark:border-[#24423E] space-y-2.5">
          <div className="text-xs">
            <p className="font-semibold truncate">{user.fullName}</p>
            <p className="text-[#788783] dark:text-[#96ACA8] truncate">{user.role} · {user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 px-3 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#132624] h-full flex flex-col z-10 border-r border-[#344442]/10 dark:border-[#24423E]">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#344442]/10 dark:border-[#24423E]">
              <span className="font-display text-lg font-bold text-[#123C3A] dark:text-[#DCECE5]">PULSEORA</span>
              <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} className="p-1.5">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2.5 ${
                      activeTab === item.id ? 'bg-[#123C3A] text-white' : 'hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#344442]/10 dark:border-[#24423E]">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2 px-3 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-[#132624] border-b border-[#344442]/10 dark:border-[#24423E] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#344442]/15 dark:border-[#24423E]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium truncate">
              <span className="text-[#788783] dark:text-[#96ACA8]">PULSEORA</span>
              <span className="mx-2 text-[#788783]">/</span>
              <span className="font-semibold text-[#123C3A] dark:text-[#DCECE5]">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              aria-label="Toggle color theme"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="p-2 rounded-lg border border-[#344442]/15 dark:border-[#24423E] hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="px-3 py-2 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              <span className="font-mono-tabular">{unreadCount}</span>
            </button>
            <button
              type="button"
              onClick={() => openSosFrom(activeNavLabel)}
              className="px-3.5 py-2 rounded-lg bg-[#C24139] hover:bg-[#A6352E] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{activeEmergency ? 'Active SOS' : 'SOS'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewModule
              user={user}
              integrations={integrations}
              wearable={wearable}
              measurements={measurements}
              medicines={medicines}
              contacts={contacts}
              activeEmergency={activeEmergency}
              cycleEstimate={cycleEstimate}
              notifications={notifications}
              onNavigate={setActiveTab}
              onTriggerSos={() => openSosFrom('Overview')}
            />
          )}
          {activeTab === 'womencare' && (
            <WomenCareModule
              notes={womenNotes}
              cycleEstimate={cycleEstimate}
              onRefresh={refreshAllData}
              onNavigate={setActiveTab}
              onTriggerSos={() => openSosFrom('WomenCare')}
            />
          )}
          {activeTab === 'shakti' && (
            <ShaktiModule
              contacts={contacts}
              events={events}
              journeys={journeys}
              integrations={integrations}
              onRefresh={refreshAllData}
              onTriggerSos={() => openSosFrom('SHAKTI')}
            />
          )}
          {activeTab === 'eldercare' && (
            <ElderCareModule
              schedules={medicines}
              logs={medicineLogs}
              onRefresh={refreshAllData}
              onTriggerSos={() => openSosFrom('ElderCare')}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'watch' && (
            <WatchModule
              wearable={wearable}
              syncHistory={syncHistory}
              measurements={measurements}
              onRefresh={refreshAllData}
              onTriggerSos={() => openSosFrom('PULSEORA WATCH')}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'cyclesense' && (
            <CycleSenseModule
              records={cycleRecords}
              estimate={cycleEstimate}
              onRefresh={refreshAllData}
            />
          )}
          {activeTab === 'mindcare' && (
            <MindCareModule moods={moods} onRefresh={refreshAllData} />
          )}
          {activeTab === 'ai-companion' && (
            <AiCompanionModule integrations={integrations} />
          )}
          {activeTab === 'reports' && (
            <ReportsModule reports={reports} onRefresh={refreshAllData} />
          )}
          {activeTab === 'family' && (
            <FamilyConnectModule connections={family} onRefresh={refreshAllData} />
          )}
          {activeTab === 'doctor' && (
            <DoctorConnectModule doctors={doctors} reports={reports} onRefresh={refreshAllData} />
          )}
          {activeTab === 'emergency-centre' && (
            <EmergencyCentreModule
              contacts={contacts}
              events={events}
              journeys={journeys}
              integrations={integrations}
              onTriggerSos={() => openSosFrom('Emergency Centre')}
              onNavigate={setActiveTab}
              onRefresh={refreshAllData}
            />
          )}
          {activeTab === 'notifications' && (
            <NotificationsModule notifications={notifications} onRefresh={refreshAllData} />
          )}
          {activeTab === 'settings' && (
            <SettingsModule
              contacts={contacts}
              integrations={integrations}
              theme={theme}
              onThemeChange={setTheme}
              onNavigate={setActiveTab}
              onAccountDeleted={() => {
                setAuthToken(null);
                setUser(null);
              }}
            />
          )}
        </main>
      </div>

      <SosFlowModal
        isOpen={sosModalOpen}
        sourceModule={sosSourceModule}
        countdownSeconds={sosCountdown}
        activeEvent={activeEmergency}
        onClose={() => setSosModalOpen(false)}
        onEmergencyUpdated={() => {
          refreshAllData();
        }}
        onResolved={() => {
          refreshAllData();
        }}
      />
    </div>
  );
}
