import React, { useState } from 'react';
import { CalendarHeart, HeartHandshake, Lock, ShieldAlert, Trash2, Plus } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { CycleEstimate, CycleRecord, NavModuleId } from '../lib/types';

interface UserNote {
  id: string;
  title: string;
  content: string;
  created_at: string;
}

interface WomenCareModuleProps {
  notes: UserNote[];
  cycleEstimate: CycleEstimate | null;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: NavModuleId) => void;
  onTriggerSos: () => void;
}

export function WomenCareModule({
  notes,
  cycleEstimate,
  onRefresh,
  onNavigate,
  onTriggerSos,
}: WomenCareModuleProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      await apiRequest('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ module: 'womencare', title, content }),
      });
      setTitle('');
      setContent('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteNote(id: string) {
    await apiRequest(`/api/notes/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
            <HeartHandshake className="w-6 h-6 text-[#D97770]" />
            <span>WomenCare</span>
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Privacy-first women's wellness space, CycleSense integration, and personal health records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('cyclesense')}
            className="px-4 py-2.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <CalendarHeart className="w-4 h-4" />
            <span>Open CycleSense</span>
          </button>
          <button
            type="button"
            onClick={onTriggerSos}
            className="px-4 py-2.5 rounded-lg bg-[#C24139] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>SHAKTI SOS</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Private Health Note</h2>
            <span className="text-xs text-[#788783] flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" /> Private to you
            </span>
          </div>
          <form onSubmit={handleAddNote} className="space-y-3">
            <div>
              <label htmlFor="wc-title" className="block text-xs font-semibold mb-1">Topic / Symptom Title</label>
              <input
                id="wc-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Iron supplement follow-up"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="wc-content" className="block text-xs font-semibold mb-1">Notes</label>
              <textarea
                id="wc-content"
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Record personal symptoms, questions for your gynecologist, or wellness observations..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Private Note'}</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
            <h2 className="font-display text-base font-semibold">CycleSense Status & Educational Guidance</h2>
            <p className="text-sm">
              {cycleEstimate?.hasEnoughData
                ? `${cycleEstimate.currentEstimatedPhase} · Estimated next period: ${cycleEstimate.estimatedNextPeriodStart}`
                : 'No cycle records logged yet.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs text-[#788783] dark:text-[#96ACA8]">
              <div className="p-3.5 rounded-lg bg-[#F5F2EA]/70 dark:bg-[#0D1B1A]">
                <p className="font-semibold text-[#344442] dark:text-[#DCECE5]">Iron & Hydration</p>
                <p className="mt-1">Balanced iron-rich meals, vitamin C pairing, and steady hydration support energy across menstrual phases.</p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F5F2EA]/70 dark:bg-[#0D1B1A]">
                <p className="font-semibold text-[#344442] dark:text-[#DCECE5]">When to Consult a Clinician</p>
                <p className="mt-1">Seek medical evaluation for unusually heavy bleeding, severe pelvic pain, or sudden cycle irregularity.</p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
            <h2 className="font-display text-base font-semibold">Saved Private Notes</h2>
            {notes.length === 0 ? (
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">No private notes saved yet.</p>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
                {notes.map((n) => (
                  <div key={n.id} className="py-3 flex justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">{n.title}</p>
                      <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-1 whitespace-pre-wrap">{n.content}</p>
                      <p className="text-[11px] font-mono-tabular text-[#788783] mt-1">
                        {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete note ${n.title}`}
                      onClick={() => handleDeleteNote(n.id)}
                      className="p-2 h-fit rounded-lg text-[#B43D35] hover:bg-[#D97770]/15"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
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

interface CycleSenseModuleProps {
  records: CycleRecord[];
  estimate: CycleEstimate | null;
  onRefresh: () => Promise<void>;
}

const COMMON_SYMPTOMS = ['Cramps', 'Fatigue', 'Headache', 'Bloating', 'Backache', 'Mood Shift', 'Tender Breasts'];

export function CycleSenseModule({ records, estimate, onRefresh }: CycleSenseModuleProps) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [flowIntensity, setFlowIntensity] = useState<CycleRecord['flowIntensity']>('Moderate');
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [mood, setMood] = useState('Calm');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function toggleSymptom(s: string) {
    setSymptoms((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  }

  async function handleSaveRecord(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiRequest('/api/cyclesense', {
        method: 'POST',
        body: JSON.stringify({
          startDate,
          endDate: endDate || null,
          flowIntensity,
          symptoms,
          mood,
          notes,
        }),
      });
      setStartDate('');
      setEndDate('');
      setSymptoms([]);
      setNotes('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save cycle record.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    await apiRequest(`/api/cyclesense/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
              <CalendarHeart className="w-6 h-6 text-[#D97770]" />
              <span>CycleSense</span>
            </h1>
            <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
              Strictly private menstrual cycle log. Never shared with family or doctors without your explicit consent.
            </p>
          </div>
          <span className="text-xs font-medium text-[#788783] dark:text-[#96ACA8] flex items-center gap-1">
            <Lock className="w-3.5 h-3.5" /> Encrypted User Isolation
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#344442]/10 dark:border-[#24423E] text-sm">
          <div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Estimated Phase</p>
            <p className="font-semibold mt-0.5">{estimate?.currentEstimatedPhase || 'No logged data'}</p>
          </div>
          <div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Estimated Next Period Window</p>
            <p className="font-semibold font-mono-tabular mt-0.5">
              {estimate?.estimatedWindowRange || 'Unavailable'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Average Cycle / Duration</p>
            <p className="font-semibold font-mono-tabular mt-0.5">
              {estimate?.averageCycleLengthDays ? `${estimate.averageCycleLengthDays}d cycle` : 'Need 2+ cycles'}
              {' · '}
              {estimate?.averagePeriodDurationDays ? `${estimate.averagePeriodDurationDays}d period` : 'Log end date'}
            </p>
          </div>
        </div>

        <p className="text-xs text-[#9C6B19] dark:text-[#E9B96E] bg-[#E9B96E]/15 p-3 rounded-lg">
          {estimate?.uncertaintyNote || 'Predictions are statistical estimates based on your logged records, not guaranteed dates.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Log Period & Symptoms</h2>
          {error && <p role="alert" className="text-xs text-[#B43D35]">{error}</p>}
          <form onSubmit={handleSaveRecord} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cs-start" className="block text-xs font-semibold mb-1">Period Start Date</label>
                <input
                  id="cs-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="cs-end" className="block text-xs font-semibold mb-1">Period End Date</label>
                <input
                  id="cs-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cs-flow" className="block text-xs font-semibold mb-1">Flow Intensity</label>
                <select
                  id="cs-flow"
                  value={flowIntensity}
                  onChange={(e) => setFlowIntensity(e.target.value as CycleRecord['flowIntensity'])}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                >
                  <option value="Spotting">Spotting</option>
                  <option value="Light">Light</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Heavy">Heavy</option>
                </select>
              </div>
              <div>
                <label htmlFor="cs-mood" className="block text-xs font-semibold mb-1">Mood</label>
                <input
                  id="cs-mood"
                  type="text"
                  value={mood}
                  onChange={(e) => setMood(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold mb-1.5">Symptoms</p>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_SYMPTOMS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => toggleSymptom(sym)}
                    className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                      symptoms.includes(sym)
                        ? 'bg-[#123C3A] text-white border-[#123C3A]'
                        : 'border-[#344442]/20 dark:border-[#24423E]'
                    }`}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="cs-notes" className="block text-xs font-semibold mb-1">Personal Notes</label>
              <textarea
                id="cs-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : 'Save Cycle Log'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Cycle History ({records.length})</h2>
          {records.length === 0 ? (
            <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No cycle entries logged yet.</p>
          ) : (
            <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
              {records.map((r) => (
                <div key={r.id} className="py-3.5 flex justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <p className="text-sm font-semibold font-mono-tabular">
                      {r.startDate} {r.endDate ? `to ${r.endDate}` : '(ongoing / end date not logged)'}
                    </p>
                    <p className="text-[#788783] dark:text-[#96ACA8]">
                      Flow: {r.flowIntensity} · Mood: {r.mood || 'Not specified'}
                    </p>
                    {r.symptoms.length > 0 && (
                      <p className="text-[#344442] dark:text-[#DCECE5]">Symptoms: {r.symptoms.join(', ')}</p>
                    )}
                    {r.notes && <p className="text-[#788783] dark:text-[#96ACA8]">Note: {r.notes}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete cycle record ${r.startDate}`}
                    onClick={() => handleDelete(r.id)}
                    className="p-2 h-fit rounded-lg text-[#B43D35] hover:bg-[#D97770]/15"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
