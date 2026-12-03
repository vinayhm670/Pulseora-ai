import React, { useState } from 'react';
import { Pill, Plus, ShieldAlert, Trash2, Check, X, Clock } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { MedicineLog, MedicineSchedule, NavModuleId } from '../lib/types';

interface ElderCareModuleProps {
  schedules: MedicineSchedule[];
  logs: MedicineLog[];
  onRefresh: () => Promise<void>;
  onTriggerSos: () => void;
  onNavigate: (tab: NavModuleId) => void;
}

export function ElderCareModule({
  schedules,
  logs,
  onRefresh,
  onTriggerSos,
  onNavigate,
}: ElderCareModuleProps) {
  const [profileLabel, setProfileLabel] = useState('Parent / Elder');
  const [medicineName, setMedicineName] = useState('');
  const [dosage, setDosage] = useState('');
  const [scheduleTime, setScheduleTime] = useState('08:00');
  const [frequency, setFrequency] = useState('Daily');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [prescribingDoctor, setPrescribingDoctor] = useState('');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleAddMedicine(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiRequest('/api/medicines/schedules', {
        method: 'POST',
        body: JSON.stringify({
          profileLabel,
          medicineName,
          dosage,
          scheduleTime,
          frequency,
          startDate,
          endDate,
          prescribingDoctor,
          instructions,
        }),
      });
      setMedicineName('');
      setDosage('');
      setPrescribingDoctor('');
      setInstructions('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add medicine schedule.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogDose(scheduleId: string, status: 'Taken' | 'Skipped' | 'Missed') {
    await apiRequest('/api/medicines/logs', {
      method: 'POST',
      body: JSON.stringify({ scheduleId, status }),
    });
    await onRefresh();
  }

  async function handleDeleteSchedule(id: string) {
    await apiRequest(`/api/medicines/schedules/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
            <Pill className="w-6 h-6" />
            <span>ElderCare & Medicine Management</span>
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Manage prescribed medicine schedules, adherence tracking, caregiver access, and SHAKTI emergency escalation.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('family')}
            className="px-4 py-2.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold"
          >
            Caregiver Permissions
          </button>
          <button
            type="button"
            onClick={onTriggerSos}
            className="px-4 py-2.5 rounded-lg bg-[#C24139] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>ElderCare SOS</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Add Prescribed Medicine</h2>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
            Enter exact dosages as prescribed by a licensed clinician. PULSEORA never alters prescribed dosages automatically.
          </p>
          {error && <p role="alert" className="text-xs text-[#B43D35]">{error}</p>}
          <form onSubmit={handleAddMedicine} className="space-y-3">
            <div>
              <label htmlFor="med-profile" className="block text-xs font-semibold mb-1">Care Profile</label>
              <input
                id="med-profile"
                type="text"
                required
                value={profileLabel}
                onChange={(e) => setProfileLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="med-name" className="block text-xs font-semibold mb-1">Medicine Name</label>
                <input
                  id="med-name"
                  type="text"
                  required
                  value={medicineName}
                  onChange={(e) => setMedicineName(e.target.value)}
                  placeholder="e.g. Metformin"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="med-dose" className="block text-xs font-semibold mb-1">Prescribed Dosage</label>
                <input
                  id="med-dose"
                  type="text"
                  required
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  placeholder="e.g. 500 mg"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="med-time" className="block text-xs font-semibold mb-1">Schedule Time</label>
                <input
                  id="med-time"
                  type="time"
                  required
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="med-freq" className="block text-xs font-semibold mb-1">Frequency</label>
                <select
                  id="med-freq"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                >
                  <option value="Daily">Daily</option>
                  <option value="Twice Daily">Twice Daily</option>
                  <option value="Weekly">Weekly</option>
                  <option value="As Needed">As Needed</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="med-start" className="block text-xs font-semibold mb-1">Start Date</label>
                <input
                  id="med-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="med-end" className="block text-xs font-semibold mb-1">End Date</label>
                <input
                  id="med-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="med-doc" className="block text-xs font-semibold mb-1">Prescribing Doctor</label>
              <input
                id="med-doc"
                type="text"
                value={prescribingDoctor}
                onChange={(e) => setPrescribingDoctor(e.target.value)}
                placeholder="Dr. Name"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="med-inst" className="block text-xs font-semibold mb-1">Instructions</label>
              <input
                id="med-inst"
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g. After breakfast with water"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Medicine Schedule'}</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Active Medicine Schedules ({schedules.length})</h2>
            {schedules.length === 0 ? (
              <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No medicine schedules created yet.</p>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
                {schedules.map((s) => (
                  <div key={s.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 text-xs">
                      <p className="text-sm font-semibold">
                        {s.medicineName} · {s.dosage}
                      </p>
                      <p className="text-[#788783] dark:text-[#96ACA8]">
                        {s.profileLabel} · <span className="font-mono-tabular">{s.scheduleTime}</span> ({s.frequency})
                        {s.prescribingDoctor ? ` · Rx: ${s.prescribingDoctor}` : ''}
                      </p>
                      {s.instructions && <p className="text-[#344442] dark:text-[#DCECE5]">{s.instructions}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLogDose(s.id, 'Taken')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Taken</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLogDose(s.id, 'Skipped')}
                        className="px-2.5 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-medium"
                      >
                        Skip
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLogDose(s.id, 'Missed')}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D97770]/40 text-[#B43D35] dark:text-[#F49D97] text-xs font-medium flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Missed</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${s.medicineName}`}
                        onClick={() => handleDeleteSchedule(s.id)}
                        className="p-1.5 rounded-lg text-[#788783] hover:text-[#B43D35]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Clock className="w-4 h-4" />
              <span>Recent Adherence Log</span>
            </h2>
            {logs.length === 0 ? (
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">No doses logged yet.</p>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E] text-xs">
                {logs.slice(0, 10).map((l) => (
                  <div key={l.id} className="py-2 flex justify-between gap-2">
                    <span>
                      <strong>{l.medicineName}</strong> ({l.dosage}) · {l.status}
                    </span>
                    <span className="font-mono-tabular text-[#788783]">{new Date(l.loggedAt).toLocaleString()}</span>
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
