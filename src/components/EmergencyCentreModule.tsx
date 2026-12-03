import React from 'react';
import { ShieldAlert, CheckCircle2, Radio, Users, Navigation, ExternalLink } from 'lucide-react';
import { apiRequest } from '../api/client';
import type {
  EmergencyEvent,
  IntegrationStatuses,
  NavModuleId,
  SafePassageJourney,
  TrustedContact,
} from '../lib/types';

interface EmergencyCentreModuleProps {
  contacts: TrustedContact[];
  events: EmergencyEvent[];
  journeys: SafePassageJourney[];
  integrations: IntegrationStatuses | null;
  onTriggerSos: () => void;
  onNavigate: (tab: NavModuleId) => void;
  onRefresh: () => Promise<void>;
}

export function EmergencyCentreModule({
  contacts,
  events,
  journeys,
  integrations,
  onTriggerSos,
  onNavigate,
  onRefresh,
}: EmergencyCentreModuleProps) {
  const activeEvent = events.find((e) => e.status === 'Active') || null;
  const activeJourneys = journeys.filter((j) => j.status === 'Active');
  const activeContacts = contacts.filter((c) => c.isActive);

  async function resolveActive() {
    if (!activeEvent) return;
    await apiRequest(`/api/shakti/events/${activeEvent.id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ note: 'Resolved via Central Emergency Centre' }),
    });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5]">
            Central Emergency Centre
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Unified command center connecting SHAKTI, WomenCare, ElderCare, PULSEORA WATCH, and Safe Passage.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          {activeEvent && (
            <button
              type="button"
              onClick={resolveActive}
              className="px-4 py-2.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Resolve Active SOS</span>
            </button>
          )}
          <button
            type="button"
            onClick={onTriggerSos}
            className="px-5 py-2.5 rounded-lg bg-[#C24139] hover:bg-[#A6352E] text-white text-xs font-semibold flex items-center gap-2"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>{activeEvent ? 'SOS Controls' : 'Trigger Unified SOS'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Current Status</p>
          <p className={`font-display text-xl font-semibold mt-1.5 ${activeEvent ? 'text-[#C24139] dark:text-[#F49D97]' : 'text-[#123C3A] dark:text-[#DCECE5]'}`}>
            {activeEvent ? `SOS Active (${activeEvent.id})` : 'Nominal · No Active SOS'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Trusted People</p>
          <p className="font-display text-xl font-semibold mt-1.5 font-mono-tabular">
            {activeContacts.length} Active / {contacts.length} Total
          </p>
          <button
            type="button"
            onClick={() => onNavigate('shakti')}
            className="text-xs font-semibold text-[#123C3A] dark:text-[#DCECE5] mt-1 hover:underline"
          >
            Manage in SHAKTI
          </button>
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <p className="text-xs text-[#788783] dark:text-[#96ACA8]">SMS & WhatsApp Gateway</p>
          <p className="text-sm font-semibold mt-1.5">
            SMS: {activeEvent?.smsSummaryStatus || integrations?.sms.status || 'Not Configured'}
          </p>
          <p className="text-sm font-semibold mt-0.5">
            WhatsApp: {activeEvent?.whatsappSummaryStatus || integrations?.whatsapp.status || 'Not Configured'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-5">
          <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Safe Passage Active</p>
          <p className="font-display text-xl font-semibold mt-1.5 font-mono-tabular">
            {activeJourneys.length} Journey{activeJourneys.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-base font-semibold flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#D97770]" />
            <span>Live Location & Recent Dispatches</span>
          </h2>
          {activeEvent ? (
            <div className="space-y-3 text-xs">
              <p>
                Live Sharing: <strong>{activeEvent.sharingActive ? 'Active' : 'Stopped'}</strong>
              </p>
              {activeEvent.trackingUrl && (
                <a
                  href={`/track/${activeEvent.trackingToken}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#123C3A] text-white font-semibold"
                >
                  <span>Open Live Tracking Session</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E] pt-2">
                {activeEvent.dispatches.map((d) => (
                  <div key={d.id} className="py-2 flex justify-between gap-2">
                    <span>{d.contactName} ({d.channel})</span>
                    <span className="font-semibold">{d.status}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-[#788783] dark:text-[#96ACA8]">
              No active SOS location session. All connected modules (WomenCare, ElderCare, Watch, Safe Passage) route directly through this unified backend.
            </p>
          )}
        </div>

        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Users className="w-4 h-4 text-[#123C3A] dark:text-[#DCECE5]" />
              <span>Connected Safety Channels</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('shakti')}
              className="text-xs font-semibold text-[#123C3A] dark:text-[#DCECE5] hover:underline"
            >
              Open SHAKTI History
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('womencare')}
              className="p-3.5 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-left hover:bg-[#F5F2EA]/60 dark:hover:bg-[#19312E]"
            >
              <p className="font-semibold">WomenCare</p>
              <p className="text-[#788783] dark:text-[#96ACA8] mt-0.5">Linked to unified SOS</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('eldercare')}
              className="p-3.5 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-left hover:bg-[#F5F2EA]/60 dark:hover:bg-[#19312E]"
            >
              <p className="font-semibold">ElderCare</p>
              <p className="text-[#788783] dark:text-[#96ACA8] mt-0.5">Caregiver SOS escalation</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('watch')}
              className="p-3.5 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-left hover:bg-[#F5F2EA]/60 dark:hover:bg-[#19312E]"
            >
              <p className="font-semibold">PULSEORA WATCH</p>
              <p className="text-[#788783] dark:text-[#96ACA8] mt-0.5">Watch SOS shortcut</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('shakti')}
              className="p-3.5 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-left hover:bg-[#F5F2EA]/60 dark:hover:bg-[#19312E]"
            >
              <p className="font-semibold flex items-center gap-1">
                <Navigation className="w-3.5 h-3.5" />
                <span>Safe Passage</span>
              </p>
              <p className="text-[#788783] dark:text-[#96ACA8] mt-0.5">{activeJourneys.length} active trip(s)</p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
