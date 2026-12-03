import React, { useEffect, useState } from 'react';
import { Sparkles, Lock, Wind, Trash2 } from 'lucide-react';
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiRequest } from '../api/client';
import type { MoodRecord } from '../lib/types';

interface MindCareModuleProps {
  moods: MoodRecord[];
  onRefresh: () => Promise<void>;
}

const MOOD_LABELS = ['Calm', 'Grateful', 'Focused', 'Tired', 'Anxious', 'Stressed', 'Hopeful'];

export function MindCareModule({ moods, onRefresh }: MindCareModuleProps) {
  const [moodLabel, setMoodLabel] = useState('Calm');
  const [moodScore, setMoodScore] = useState(7);
  const [journalTitle, setJournalTitle] = useState('');
  const [journalEntry, setJournalEntry] = useState('');
  const [saving, setSaving] = useState(false);

  // Interactive 4-7-8 Breathing Timer
  const [breathingActive, setBreathingActive] = useState(false);
  const [breathPhase, setBreathPhase] = useState<'Inhale (4s)' | 'Hold (7s)' | 'Exhale (8s)'>('Inhale (4s)');
  const [secondsLeft, setSecondsLeft] = useState(4);

  useEffect(() => {
    if (!breathingActive) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        if (breathPhase === 'Inhale (4s)') {
          setBreathPhase('Hold (7s)');
          return 7;
        }
        if (breathPhase === 'Hold (7s)') {
          setBreathPhase('Exhale (8s)');
          return 8;
        }
        setBreathPhase('Inhale (4s)');
        return 4;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [breathingActive, breathPhase]);

  async function handleSubmitMood(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/mindcare/moods', {
        method: 'POST',
        body: JSON.stringify({ moodLabel, moodScore, journalTitle, journalEntry }),
      });
      setJournalTitle('');
      setJournalEntry('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMood(id: string) {
    await apiRequest(`/api/mindcare/moods/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  const chartData = [...moods]
    .slice(0, 14)
    .reverse()
    .map((m) => ({
      date: new Date(m.recordedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      score: m.moodScore,
    }));

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-[#123C3A] dark:text-[#DCECE5]" />
            <span>MindCare Mental Wellness</span>
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Daily mood check-ins, strictly private journaling, breathing exercises, and grounding support.
          </p>
        </div>
        <span className="text-xs text-[#788783] flex items-center gap-1">
          <Lock className="w-3.5 h-3.5" /> Journals remain private to your account
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Daily Mood & Private Journal</h2>
            <form onSubmit={handleSubmitMood} className="space-y-3.5">
              <div>
                <p className="text-xs font-semibold mb-1.5">Current Feeling</p>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_LABELS.map((lbl) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setMoodLabel(lbl)}
                      className={`px-3 py-1.5 rounded-lg text-xs border ${
                        moodLabel === lbl
                          ? 'bg-[#123C3A] text-white border-[#123C3A]'
                          : 'border-[#344442]/20 dark:border-[#24423E]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="mc-score" className="block text-xs font-semibold mb-1">
                  Wellness Score: <span className="font-mono-tabular">{moodScore}/10</span>
                </label>
                <input
                  id="mc-score"
                  type="range"
                  min={1}
                  max={10}
                  value={moodScore}
                  onChange={(e) => setMoodScore(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <div>
                <label htmlFor="mc-title" className="block text-xs font-semibold mb-1">Journal Title (Optional)</label>
                <input
                  id="mc-title"
                  type="text"
                  value={journalTitle}
                  onChange={(e) => setJournalTitle(e.target.value)}
                  placeholder="Today's reflection"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="mc-entry" className="block text-xs font-semibold mb-1">Private Journal Entry</label>
                <textarea
                  id="mc-entry"
                  rows={3}
                  value={journalEntry}
                  onChange={(e) => setJournalEntry(e.target.value)}
                  placeholder="Write freely..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
              >
                {saving ? 'Saving...' : 'Save Check-In'}
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Wind className="w-4 h-4 text-[#123C3A] dark:text-[#DCECE5]" />
              <span>Guided 4-7-8 Breathing & Grounding</span>
            </h2>
            <div className="p-5 rounded-xl bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] text-center space-y-2">
              <p className="text-xs font-semibold text-[#788783] dark:text-[#96ACA8]">
                {breathingActive ? breathPhase : 'Ready for calm breathing'}
              </p>
              <p className="font-mono-tabular text-4xl font-bold text-[#123C3A] dark:text-[#DCECE5]">
                {breathingActive ? `${secondsLeft}s` : '4·7·8'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setBreathingActive((a) => !a);
                  setBreathPhase('Inhale (4s)');
                  setSecondsLeft(4);
                }}
                className="px-4 py-2 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
              >
                {breathingActive ? 'Stop Exercise' : 'Start Guided Breathing'}
              </button>
            </div>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
              <strong>5-4-3-2-1 Grounding:</strong> Name 5 things you see, 4 you can touch, 3 you hear, 2 you smell, and 1 you taste.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
            <h2 className="font-display text-base font-semibold">Mood Score Trend</h2>
            {chartData.length > 0 ? (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                    <YAxis domain={[1, 10]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="score" stroke="#123C3A" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Log mood check-ins to visualize your personal trend.</p>
            )}
          </div>

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
            <h2 className="font-display text-base font-semibold">Mood & Journal History ({moods.length})</h2>
            {moods.length === 0 ? (
              <p className="text-xs text-[#788783] dark:text-[#96ACA8]">No check-ins recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
                {moods.map((m) => (
                  <div key={m.id} className="py-3 flex justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <p className="text-sm font-semibold">
                        {m.moodLabel} · <span className="font-mono-tabular">{m.moodScore}/10</span>
                      </p>
                      {m.journalTitle && <p className="font-semibold">{m.journalTitle}</p>}
                      {m.journalEntry && <p className="text-[#788783] dark:text-[#96ACA8] whitespace-pre-wrap">{m.journalEntry}</p>}
                      <p className="font-mono-tabular text-[11px] text-[#788783]">{new Date(m.recordedAt).toLocaleString()}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete mood entry ${m.recordedAt}`}
                      onClick={() => handleDeleteMood(m.id)}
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
