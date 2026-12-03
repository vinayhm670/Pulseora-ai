import React, { useState } from 'react';
import {
  Watch,
  Bluetooth,
  BluetoothOff,
  RefreshCw,
  ShieldAlert,
  HeartPulse,
  Droplets,
  Thermometer,
  Footprints,
  Moon,
  Activity,
  Bell,
  Bot,
  Navigation,
  CalendarHeart,
  Settings as SettingsIcon,
  Home,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type { HealthMeasurement, NavModuleId, WearableDevice } from '../lib/types';

interface WatchModuleProps {
  wearable: WearableDevice | null;
  syncHistory: Array<{ id: string; status: string; readings_synced: number; message: string; synced_at: string }>;
  measurements: HealthMeasurement[];
  onRefresh: () => Promise<void>;
  onTriggerSos: () => void;
  onNavigate: (tab: NavModuleId) => void;
}

const WATCH_FACES: WearableDevice['watchFace'][] = [
  'Classic Digital',
  'Health Monitor',
  'Activity Tracker',
  'Emergency Watch Face',
];

const WATCH_APPS = [
  { id: 'Home', label: 'Home', icon: Home },
  { id: 'Heart Rate', label: 'Heart Rate', icon: HeartPulse },
  { id: 'SpO2', label: 'SpO2', icon: Droplets },
  { id: 'Temperature', label: 'Temperature', icon: Thermometer },
  { id: 'Activity', label: 'Activity', icon: Footprints },
  { id: 'Sleep', label: 'Sleep', icon: Moon },
  { id: 'Stress', label: 'Stress', icon: Activity },
  { id: 'Notifications', label: 'Notifications', icon: Bell },
  { id: 'PULSEORA AI', label: 'PULSEORA AI', icon: Bot },
  { id: 'SHAKTI SOS', label: 'SHAKTI SOS', icon: ShieldAlert },
  { id: 'Safe Passage', label: 'Safe Passage', icon: Navigation },
  { id: 'CycleSense', label: 'CycleSense', icon: CalendarHeart },
  { id: 'Settings', label: 'Settings', icon: SettingsIcon },
] as const;

export function WatchModule({
  wearable,
  syncHistory,
  measurements,
  onRefresh,
  onTriggerSos,
  onNavigate,
}: WatchModuleProps) {
  const [activeWatchApp, setActiveWatchApp] = useState<string>('Home');
  const [designPreviewMode, setDesignPreviewMode] = useState(false);
  const [bleStatusMsg, setBleStatusMsg] = useState<string | null>(null);
  const [manualType, setManualType] = useState<HealthMeasurement['metricType']>('heart_rate');
  const [manualValue, setManualValue] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const isConnected = wearable?.connectionStatus === 'Connected';

  const latest = (type: HealthMeasurement['metricType']) =>
    measurements.find((m) => m.metricType === type) || null;

  async function updateWatchConfig(patch: Partial<WearableDevice>) {
    await apiRequest('/api/watch', {
      method: 'PUT',
      body: JSON.stringify({
        deviceName: wearable?.deviceName || 'PULSEORA Watch',
        connectionStatus: patch.connectionStatus ?? wearable?.connectionStatus ?? 'Not Connected',
        batteryLevel: patch.batteryLevel !== undefined ? patch.batteryLevel : wearable?.batteryLevel,
        watchFace: patch.watchFace ?? wearable?.watchFace ?? 'Classic Digital',
        enabledWidgets: patch.enabledWidgets ?? wearable?.enabledWidgets ?? ['heart_rate', 'spo2', 'steps', 'shakti'],
        sosShortcutEnabled: patch.sosShortcutEnabled ?? wearable?.sosShortcutEnabled ?? true,
        notificationsEnabled: patch.notificationsEnabled ?? wearable?.notificationsEnabled ?? true,
      }),
    });
    await onRefresh();
  }

  async function handleConnectBluetooth() {
    setBleStatusMsg(null);
    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: unknown) => Promise<{
          name?: string;
          gatt?: {
            connect: () => Promise<{
              getPrimaryService: (svc: string) => Promise<{
                getCharacteristic: (char: string) => Promise<{
                  readValue: () => Promise<DataView>;
                }>;
              }>;
            }>;
          };
        }>;
      };
    };

    if (!nav.bluetooth) {
      await updateWatchConfig({ connectionStatus: 'Permission Required' });
      setBleStatusMsg(
        'Web Bluetooth is unavailable in this browser or OS context. Use Chrome/Edge over HTTPS or a native mobile companion bridge to pair a physical BLE smartwatch.'
      );
      return;
    }

    try {
      await updateWatchConfig({ connectionStatus: 'Connecting' });
      const device = await nav.bluetooth.requestDevice({
        filters: [{ services: ['heart_rate'] }],
        optionalServices: ['battery_service', 'device_information'],
      });
      const server = await device.gatt?.connect();
      let battery: number | null = null;
      try {
        const batterySvc = await server?.getPrimaryService('battery_service');
        const batteryChar = await batterySvc?.getCharacteristic('battery_level');
        const val = await batteryChar?.readValue();
        if (val) battery = val.getUint8(0);
      } catch {
        // Optional battery service not exposed
      }

      await updateWatchConfig({
        deviceName: device.name || 'BLE Smartwatch',
        connectionStatus: 'Connected',
        batteryLevel: battery,
      });
      setBleStatusMsg(`Connected to physical BLE device "${device.name || 'Smartwatch'}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bluetooth pairing cancelled or failed.';
      await updateWatchConfig({ connectionStatus: msg.toLowerCase().includes('permission') ? 'Permission Required' : 'Not Connected' });
      setBleStatusMsg(`Device connection did not complete: ${msg}`);
    }
  }

  async function handleDisconnect() {
    await updateWatchConfig({ connectionStatus: 'Not Connected', batteryLevel: null });
    setBleStatusMsg('Smartwatch disconnected.');
  }

  async function handleSyncNow() {
    setBleStatusMsg(null);
    try {
      const res = await apiRequest<{ readingsSynced: number }>('/api/watch/sync', {
        method: 'POST',
        body: JSON.stringify({ readings: [] }),
      });
      await onRefresh();
      setBleStatusMsg(`Sync completed (${res.readingsSynced} new GATT readings).`);
    } catch (err) {
      setBleStatusMsg(err instanceof Error ? err.message : 'Sync failed.');
    }
  }

  async function handleLogManualReading(e: React.FormEvent) {
    e.preventDefault();
    setManualError(null);
    const num = Number(manualValue);
    if (!manualValue.trim() || !Number.isFinite(num)) {
      setManualError('Enter a valid numeric measurement.');
      return;
    }
    const unitMap: Record<HealthMeasurement['metricType'], string> = {
      heart_rate: 'BPM',
      spo2: '%',
      temperature: '°C',
      steps: 'steps',
      sleep_hours: 'hrs',
      stress: '/100',
      blood_pressure: 'mmHg',
    };
    await apiRequest('/api/health/measurements', {
      method: 'POST',
      body: JSON.stringify({
        metricType: manualType,
        valueNumber: num,
        valueText: String(num),
        unit: unitMap[manualType],
        source: 'manual',
      }),
    });
    setManualValue('');
    await onRefresh();
  }

  const watchFace = wearable?.watchFace || 'Classic Digital';
  const hr = latest('heart_rate');
  const spo2 = latest('spo2');
  const temp = latest('temperature');
  const steps = latest('steps');
  const sleep = latest('sleep_hours');
  const stress = latest('stress');

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
            <Watch className="w-6 h-6" />
            <span>PULSEORA WATCH Ecosystem</span>
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Status: <strong className="text-[#344442] dark:text-[#E8EFED]">{wearable?.connectionStatus || 'Not Connected'}</strong>
            {wearable?.batteryLevel !== null && wearable?.batteryLevel !== undefined ? ` · Battery ${wearable.batteryLevel}%` : ''}
            {wearable?.lastSyncedAt ? ` · Last Synced ${new Date(wearable.lastSyncedAt).toLocaleString()}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          {!isConnected ? (
            <button
              type="button"
              onClick={handleConnectBluetooth}
              className="px-4 py-2.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-2"
            >
              <Bluetooth className="w-4 h-4" />
              <span>Pair BLE Smartwatch</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSyncNow}
                className="px-4 py-2.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Sync Now</span>
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-4 py-2.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1.5"
              >
                <BluetoothOff className="w-4 h-4" />
                <span>Disconnect</span>
              </button>
            </>
          )}
        </div>
      </div>

      {!isConnected && (
        <div role="status" className="bg-white dark:bg-[#132624] rounded-xl border border-[#E9B96E]/50 p-4 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="font-medium">
            No smartwatch connected. Connect a supported device to view live health readings.
          </p>
          <label className="flex items-center gap-2 text-xs text-[#788783] dark:text-[#96ACA8] cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={designPreviewMode}
              onChange={(e) => setDesignPreviewMode(e.target.checked)}
            />
            <span>Preview Watch UI Layout Only (Sample UI, Not Real Readings)</span>
          </label>
        </div>
      )}

      {bleStatusMsg && (
        <div role="status" className="p-3.5 rounded-xl bg-[#DCECE5]/60 dark:bg-[#19312E] text-xs">
          {bleStatusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Realistic Watch Hardware Screen */}
        <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-col items-center space-y-5">
          <div className="w-full flex items-center justify-between text-xs text-[#788783] dark:text-[#96ACA8]">
            <span>{designPreviewMode && !isConnected ? 'UI PREVIEW MODE (NOT REAL DATA)' : 'WATCH DISPLAY'}</span>
            <span className="font-mono-tabular">{watchFace}</span>
          </div>

          {/* Watch Bezel */}
          <div className="w-72 h-80 rounded-[44px] bg-[#16202A] border-[6px] border-[#334155] p-5 text-white flex flex-col justify-between shadow-lg relative">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-300">
              <span>{isConnected ? 'BLE ON' : designPreviewMode ? 'UI PREVIEW' : 'OFFLINE'}</span>
              <span>{new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
            </div>

            {activeWatchApp === 'Home' ? (
              <div className="my-auto text-center space-y-2">
                {watchFace === 'Emergency Watch Face' ? (
                  <div className="space-y-3">
                    <p className="text-xs text-[#F49D97] font-semibold">SHAKTI QUICK ACCESS</p>
                    <button
                      type="button"
                      onClick={onTriggerSos}
                      className="w-24 h-24 mx-auto rounded-full bg-[#C24139] hover:bg-[#A6352E] text-white font-bold text-lg flex items-center justify-center shadow"
                    >
                      SOS
                    </button>
                    <p className="text-[11px] text-slate-300">Tap to open emergency confirmation</p>
                  </div>
                ) : (
                  <>
                    <p className="font-mono-tabular text-4xl font-bold tracking-tight">
                      {new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}
                    </p>
                    <p className="text-xs text-[#DCECE5]">
                      {new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                    </p>
                    <div className="pt-2 grid grid-cols-2 gap-2 text-xs font-mono-tabular border-t border-white/10">
                      <div>
                        <span className="text-[10px] text-slate-400 block">HR</span>
                        <span>{hr ? `${hr.valueText} BPM` : designPreviewMode ? 'Sample --' : 'No data'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">SpO2</span>
                        <span>{spo2 ? `${spo2.valueText}%` : designPreviewMode ? 'Sample --' : 'No data'}</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="my-auto space-y-2 text-center">
                <p className="text-xs font-semibold text-[#DCECE5]">{activeWatchApp}</p>
                {activeWatchApp === 'Heart Rate' && (
                  <p className="font-mono-tabular text-2xl font-bold">{hr ? `${hr.valueText} BPM` : 'No reading'}</p>
                )}
                {activeWatchApp === 'SpO2' && (
                  <p className="font-mono-tabular text-2xl font-bold">{spo2 ? `${spo2.valueText}%` : 'No reading'}</p>
                )}
                {activeWatchApp === 'Temperature' && (
                  <p className="font-mono-tabular text-2xl font-bold">{temp ? `${temp.valueText} ${temp.unit}` : 'No reading'}</p>
                )}
                {activeWatchApp === 'Activity' && (
                  <p className="font-mono-tabular text-2xl font-bold">{steps ? `${steps.valueText} steps` : 'No reading'}</p>
                )}
                {activeWatchApp === 'Sleep' && (
                  <p className="font-mono-tabular text-2xl font-bold">{sleep ? `${sleep.valueText} hrs` : 'No reading'}</p>
                )}
                {activeWatchApp === 'Stress' && (
                  <p className="font-mono-tabular text-2xl font-bold">{stress ? `${stress.valueText}/100` : 'No reading'}</p>
                )}
                {activeWatchApp === 'SHAKTI SOS' && (
                  <button
                    type="button"
                    onClick={onTriggerSos}
                    className="px-4 py-2 rounded-full bg-[#C24139] text-white text-xs font-bold"
                  >
                    Trigger SHAKTI SOS
                  </button>
                )}
                {['Notifications', 'PULSEORA AI', 'Safe Passage', 'CycleSense', 'Settings'].includes(activeWatchApp) && (
                  <button
                    type="button"
                    onClick={() => {
                      const map: Record<string, NavModuleId> = {
                        Notifications: 'notifications',
                        'PULSEORA AI': 'ai-companion',
                        'Safe Passage': 'shakti',
                        CycleSense: 'cyclesense',
                        Settings: 'settings',
                      };
                      onNavigate(map[activeWatchApp] || 'overview');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
                  >
                    Open {activeWatchApp}
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <button type="button" onClick={() => setActiveWatchApp('Home')} className="hover:text-white">
                Home
              </button>
              <button type="button" onClick={onTriggerSos} className="text-[#F49D97] hover:underline">
                SOS Shortcut
              </button>
            </div>
          </div>

          {/* Watch Face Selector */}
          <div className="w-full space-y-2">
            <p className="text-xs font-semibold">Watch Face Selection</p>
            <div className="grid grid-cols-2 gap-2">
              {WATCH_FACES.map((face) => (
                <button
                  key={face}
                  type="button"
                  onClick={() => updateWatchConfig({ watchFace: face })}
                  className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-colors ${
                    watchFace === face
                      ? 'bg-[#123C3A] text-white border-[#123C3A]'
                      : 'border-[#344442]/15 dark:border-[#24423E] hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]'
                  }`}
                >
                  {face}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* App Launcher, Settings, Manual Logger & Sync History */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">Watch App Launcher</h2>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {WATCH_APPS.map((app) => {
                const Icon = app.icon;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setActiveWatchApp(app.id)}
                    className={`p-3 rounded-xl border text-xs font-medium flex flex-col items-center gap-1.5 transition-colors ${
                      activeWatchApp === app.id
                        ? 'bg-[#DCECE5] dark:bg-[#19312E] border-[#123C3A] text-[#123C3A] dark:text-[#DCECE5]'
                        : 'border-[#344442]/10 dark:border-[#24423E] hover:bg-[#F5F2EA]/70 dark:hover:bg-[#0D1B1A]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="truncate w-full text-center">{app.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">Log Personal Measurement (Manual Entry)</h2>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
              Record verified measurements from a home oximeter, thermometer, or blood pressure cuff.
            </p>
            {manualError && <p className="text-xs text-[#B43D35]">{manualError}</p>}
            <form onSubmit={handleLogManualReading} className="flex flex-wrap gap-3">
              <select
                aria-label="Metric type"
                value={manualType}
                onChange={(e) => setManualType(e.target.value as HealthMeasurement['metricType'])}
                className="px-3 py-2 text-xs rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              >
                <option value="heart_rate">Heart Rate (BPM)</option>
                <option value="spo2">SpO2 (%)</option>
                <option value="temperature">Temperature (°C)</option>
                <option value="steps">Steps</option>
                <option value="sleep_hours">Sleep (hours)</option>
                <option value="stress">Stress (0-100)</option>
              </select>
              <input
                type="number"
                step="0.1"
                aria-label="Measurement value"
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
                placeholder="Measured value"
                className="flex-1 min-w-[140px] px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#123C3A] text-white text-xs font-semibold">
                Save Reading
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
            <h2 className="font-display text-base font-semibold">Watch Sync History</h2>
            {syncHistory.length === 0 ? (
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">No device sync events recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E] text-xs">
                {syncHistory.map((h) => (
                  <div key={h.id} className="py-2 flex justify-between gap-2">
                    <span>{h.message}</span>
                    <span className="font-mono-tabular text-[#788783]">{new Date(h.synced_at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
