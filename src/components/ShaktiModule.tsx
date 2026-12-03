import React, { useState } from 'react';
import {
  ShieldAlert,
  UserPlus,
  Trash2,
  Edit3,
  CheckCircle2,
  MapPin,
  Radio,
  Copy,
  Navigation,
  PhoneCall,
  History,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type {
  EmergencyEvent,
  IntegrationStatuses,
  SafePassageJourney,
  TrustedContact,
} from '../lib/types';

interface ShaktiModuleProps {
  contacts: TrustedContact[];
  events: EmergencyEvent[];
  journeys: SafePassageJourney[];
  integrations: IntegrationStatuses | null;
  onRefresh: () => Promise<void>;
  onTriggerSos: () => void;
}

export function ShaktiModule({
  contacts,
  events,
  journeys,
  integrations,
  onRefresh,
  onTriggerSos,
}: ShaktiModuleProps) {
  const [subTab, setSubTab] = useState<'trusted' | 'sos' | 'safe-passage' | 'history'>('trusted');

  // Trusted Person Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [mobileNumber, setMobileNumber] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [relationship, setRelationship] = useState('Family');
  const [priorityOrder, setPriorityOrder] = useState(1);
  const [preferredMethod, setPreferredMethod] = useState<'SMS' | 'WhatsApp' | 'Both'>('Both');
  const [isActive, setIsActive] = useState(true);
  const [consentGiven, setConsentGiven] = useState(false);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<TrustedContact | null>(null);

  // Safe Passage form state
  const [destination, setDestination] = useState('');
  const [expectedArrivalAt, setExpectedArrivalAt] = useState('');
  const [shareWithContacts, setShareWithContacts] = useState(true);
  const [journeyNotes, setJourneyNotes] = useState('');
  const [journeyError, setJourneyError] = useState<string | null>(null);

  // History expand
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const activeEmergency = events.find((e) => e.status === 'Active') || null;

  function resetContactForm() {
    setEditingId(null);
    setFullName('');
    setCountryCode('+91');
    setMobileNumber('');
    setWhatsappNumber('');
    setRelationship('Family');
    setPriorityOrder(contacts.length + 1);
    setPreferredMethod('Both');
    setIsActive(true);
    setConsentGiven(false);
    setNotes('');
  }

  function startEditContact(c: TrustedContact) {
    setEditingId(c.id);
    setFullName(c.fullName);
    setCountryCode(c.countryCode);
    setMobileNumber(c.mobileNumber);
    setWhatsappNumber(c.whatsappNumber);
    setRelationship(c.relationship);
    setPriorityOrder(c.priorityOrder);
    setPreferredMethod(c.preferredMethod);
    setIsActive(c.isActive);
    setConsentGiven(c.consentGiven);
    setNotes(c.notes);
    setFormError(null);
    setFormSuccess(null);
    setSubTab('trusted');
  }

  async function handleContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    setSaving(true);

    try {
      if (editingId) {
        await apiRequest(`/api/shakti/contacts/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName,
            countryCode,
            mobileNumber,
            whatsappNumber,
            relationship,
            priorityOrder,
            preferredMethod,
            isActive,
            notes,
          }),
        });
        setFormSuccess(`Updated trusted contact "${fullName}".`);
      } else {
        await apiRequest('/api/shakti/contacts', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            countryCode,
            mobileNumber,
            whatsappNumber,
            relationship,
            priorityOrder,
            preferredMethod,
            isActive,
            consentGiven,
            notes,
          }),
        });
        setFormSuccess(`Saved "${fullName}" to Trusted People. No automatic alert was sent.`);
      }
      resetContactForm();
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save contact.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteContact() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/shakti/contacts/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to delete contact.');
      setDeleteTarget(null);
    }
  }

  async function toggleContactActive(c: TrustedContact) {
    await apiRequest(`/api/shakti/contacts/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    await onRefresh();
  }

  async function toggleContactVerified(c: TrustedContact) {
    await apiRequest(`/api/shakti/contacts/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ verified: !c.verified }),
    });
    await onRefresh();
  }

  async function handleStartJourney(e: React.FormEvent) {
    e.preventDefault();
    setJourneyError(null);
    try {
      await apiRequest('/api/shakti/journeys', {
        method: 'POST',
        body: JSON.stringify({
          destination,
          expectedArrivalAt,
          shareWithContacts,
          notes: journeyNotes,
        }),
      });
      setDestination('');
      setExpectedArrivalAt('');
      setJourneyNotes('');
      await onRefresh();
    } catch (err) {
      setJourneyError(err instanceof Error ? err.message : 'Failed to start Safe Passage.');
    }
  }

  async function handleJourneyAction(journeyId: string, action: 'safe' | 'help' | 'callback' | 'cancel' | 'overdue') {
    await apiRequest(`/api/shakti/journeys/${journeyId}/action`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    await onRefresh();
  }

  async function handleResolveActive() {
    if (!activeEmergency) return;
    await apiRequest(`/api/shakti/events/${activeEmergency.id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ note: 'Resolved from SHAKTI console' }),
    });
    await onRefresh();
  }

  async function handleStopSharing() {
    if (!activeEmergency) return;
    await apiRequest(`/api/shakti/events/${activeEmergency.id}/stop-sharing`, { method: 'POST' });
    await onRefresh();
  }

  function copyTrackingLink(url: string) {
    navigator.clipboard?.writeText(url);
    setCopiedToken(true);
    window.setTimeout(() => setCopiedToken(false), 2500);
  }

  return (
    <div className="space-y-6">
      {/* Header & SOS Primary CTA */}
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-[#D97770]" />
            <span>SHAKTI Emergency Safety</span>
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Trusted contacts, real SMS & WhatsApp alerts, GPS emergency links, live location sharing, and Safe Passage.
          </p>
          <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-2">
            SMS Provider: <strong className="text-[#344442] dark:text-[#E8EFED]">{integrations?.sms.status || 'Not Configured'}</strong>
            {' · '}
            WhatsApp Business: <strong className="text-[#344442] dark:text-[#E8EFED]">{integrations?.whatsapp.status || 'Not Configured'}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={onTriggerSos}
          className="px-6 py-3.5 rounded-xl bg-[#C24139] hover:bg-[#A6352E] text-white font-semibold text-sm flex items-center gap-2.5 shrink-0 whitespace-nowrap"
        >
          <ShieldAlert className="w-5 h-5" />
          <span>{activeEmergency ? `Manage Active SOS (${activeEmergency.id})` : 'Activate SHAKTI SOS'}</span>
        </button>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-[#132624] border border-[#344442]/10 dark:border-[#24423E] rounded-xl w-fit">
        {(
          [
            ['trusted', `Trusted People (${contacts.length})`],
            ['sos', 'SOS & Live Location'],
            ['safe-passage', `Safe Passage (${journeys.filter((j) => j.status === 'Active').length})`],
            ['history', `Emergency History (${events.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subTab === id
                ? 'bg-[#123C3A] text-white'
                : 'text-[#788783] dark:text-[#96ACA8] hover:text-[#344442] dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: TRUSTED PEOPLE */}
      {subTab === 'trusted' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2">
              <UserPlus className="w-4 h-4" />
              <span>{editingId ? 'Edit Trusted Person' : 'SHAKTI → Trusted People'}</span>
            </h2>
            <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
              Adding a contact stores them securely in your database. No automatic SOS or WhatsApp message is sent when adding or editing a contact.
            </p>

            {formError && (
              <div role="alert" className="p-3 rounded-lg bg-[#D97770]/15 text-xs text-[#9E352E] dark:text-[#F4B4AF]">
                {formError}
              </div>
            )}
            {formSuccess && (
              <div role="status" className="p-3 rounded-lg bg-[#DCECE5]/70 dark:bg-[#19312E] text-xs text-[#123C3A] dark:text-[#DCECE5]">
                {formSuccess}
              </div>
            )}

            <form onSubmit={handleContactSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="tp-name" className="block text-xs font-semibold mb-1">Full Name</label>
                <input
                  id="tp-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contact full name"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="tp-code" className="block text-xs font-semibold mb-1">Country Code</label>
                  <input
                    id="tp-code"
                    type="text"
                    required
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    placeholder="+91"
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="tp-mobile" className="block text-xs font-semibold mb-1">Mobile Number</label>
                  <input
                    id="tp-mobile"
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tp-wa" className="block text-xs font-semibold mb-1">
                  WhatsApp Number <span className="font-normal text-[#788783]">(if different)</span>
                </label>
                <input
                  id="tp-wa"
                  type="tel"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="Leave blank to use mobile number"
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tp-rel" className="block text-xs font-semibold mb-1">Relationship</label>
                  <input
                    id="tp-rel"
                    type="text"
                    required
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    placeholder="Mother, Spouse, Friend"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                  />
                </div>
                <div>
                  <label htmlFor="tp-prio" className="block text-xs font-semibold mb-1">Priority Order</label>
                  <input
                    id="tp-prio"
                    type="number"
                    min={1}
                    max={20}
                    value={priorityOrder}
                    onChange={(e) => setPriorityOrder(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tp-method" className="block text-xs font-semibold mb-1">Notification Channel</label>
                  <select
                    id="tp-method"
                    value={preferredMethod}
                    onChange={(e) => setPreferredMethod(e.target.value as 'SMS' | 'WhatsApp' | 'Both')}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                  >
                    <option value="Both">SMS & WhatsApp</option>
                    <option value="SMS">SMS Only</option>
                    <option value="WhatsApp">WhatsApp Only</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="rounded border-[#344442]/30"
                    />
                    <span>Contact Active</span>
                  </label>
                </div>
              </div>

              <div>
                <label htmlFor="tp-notes" className="block text-xs font-semibold mb-1">Optional Notes</label>
                <input
                  id="tp-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional medical or local instructions"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>

              {!editingId && (
                <label className="flex items-start gap-2 text-xs text-[#344442] dark:text-[#DCECE5] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={consentGiven}
                    onChange={(e) => setConsentGiven(e.target.checked)}
                    className="mt-0.5 rounded border-[#344442]/30"
                  />
                  <span>
                    I confirm this contact has consented to receive SOS emergency alerts and location links from PULSEORA.
                  </span>
                </label>
              )}

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#123C3A] hover:bg-[#194E4B] text-white text-xs font-semibold"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Trusted Person'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetContactForm}
                    className="py-2.5 px-4 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#123C3A] dark:text-[#DCECE5]">
              Saved Trusted Contacts
            </h2>

            {contacts.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] text-center space-y-2">
                <p className="text-sm font-medium">No trusted people added yet.</p>
                <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
                  Use the form on the left to add family members, caregivers, or friends who should receive SOS alerts.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
                {contacts.map((c) => (
                  <div key={c.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <span>#{c.priorityOrder}</span>
                        <span>{c.fullName}</span>
                        <span className="text-xs font-normal text-[#788783] dark:text-[#96ACA8]">
                          · {c.relationship} · {c.preferredMethod} · {c.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-xs font-mono-tabular text-[#788783] dark:text-[#96ACA8]">
                        Mobile: {c.countryCode} {c.mobileNumber} · WhatsApp: {c.whatsappNumber || `${c.countryCode}${c.mobileNumber}`}
                      </p>
                      {c.notes && <p className="text-xs text-[#788783] dark:text-[#96ACA8]">Notes: {c.notes}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleContactVerified(c)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-xs font-medium"
                      >
                        {c.verified ? 'Verified' : 'Mark Verified'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleContactActive(c)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#344442]/15 dark:border-[#24423E] text-xs font-medium"
                      >
                        {c.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${c.fullName}`}
                        onClick={() => startEditContact(c)}
                        className="p-2 rounded-lg border border-[#344442]/15 dark:border-[#24423E] hover:bg-[#F5F2EA] dark:hover:bg-[#19312E]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${c.fullName}`}
                        onClick={() => setDeleteTarget(c)}
                        className="p-2 rounded-lg border border-[#D97770]/30 text-[#B43D35] dark:text-[#F49D97] hover:bg-[#D97770]/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: SOS & LIVE LOCATION */}
      {subTab === 'sos' && (
        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-5">
          {activeEmergency ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#344442]/10 dark:border-[#24423E] pb-4">
                <div>
                  <p className="text-xs font-mono-tabular text-[#C24139] dark:text-[#F49D97] font-semibold">
                    ACTIVE EMERGENCY SESSION · {activeEmergency.id}
                  </p>
                  <h2 className="font-display text-xl font-semibold mt-1">
                    Triggered at {new Date(activeEmergency.triggeredAt).toLocaleString()}
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={handleResolveActive}
                    className="px-4 py-2 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>I'm Safe · Resolve Emergency</span>
                  </button>
                  {activeEmergency.sharingActive && (
                    <button
                      type="button"
                      onClick={handleStopSharing}
                      className="px-4 py-2 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold"
                    >
                      Stop Live Sharing
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-xl bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] space-y-2">
                  <p className="font-semibold flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#123C3A] dark:text-[#DCECE5]" />
                    <span>Captured GPS & Map Link</span>
                  </p>
                  {activeEmergency.mapsUrl ? (
                    <a
                      href={activeEmergency.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-mono-tabular text-[#123C3A] dark:text-[#DCECE5] underline break-all"
                    >
                      {activeEmergency.mapsUrl}
                    </a>
                  ) : (
                    <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
                      Location unavailable at SOS activation. Alerts were dispatched without delaying for GPS.
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] space-y-2">
                  <p className="font-semibold flex items-center gap-2">
                    <Radio className="w-4 h-4 text-[#D97770]" />
                    <span>Continuous Live Location Sharing</span>
                  </p>
                  <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
                    Status: {activeEmergency.sharingActive ? 'Active while browser tab remains open' : 'Stopped'}
                  </p>
                  {activeEmergency.trackingUrl && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => copyTrackingLink(activeEmergency.trackingUrl!)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#132624] border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedToken ? 'Copied Link' : 'Copy Secure Tracking Link'}</span>
                      </button>
                      <a
                        href={`/track/${activeEmergency.trackingToken}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
                      >
                        Open Live Tracking View
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 text-center space-y-3">
              <p className="font-display text-lg font-semibold">No active SOS emergency right now.</p>
              <p className="text-sm text-[#788783] dark:text-[#96ACA8] max-w-lg mx-auto">
                Press "Activate SHAKTI SOS" above for a configurable cancellation countdown, real SMS & WhatsApp alerts to your active trusted people, and tokenized live location sharing.
              </p>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: SAFE PASSAGE */}
      {subTab === 'safe-passage' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Navigation className="w-4 h-4 text-[#123C3A] dark:text-[#DCECE5]" />
              <span>Start Safe Passage Journey</span>
            </h2>
            {journeyError && (
              <p role="alert" className="text-xs text-[#B43D35] dark:text-[#F49D97]">{journeyError}</p>
            )}
            <form onSubmit={handleStartJourney} className="space-y-3.5">
              <div>
                <label htmlFor="sp-dest" className="block text-xs font-semibold mb-1">Destination</label>
                <input
                  id="sp-dest"
                  type="text"
                  required
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="e.g. Home via Indiranagar Metro"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="sp-eta" className="block text-xs font-semibold mb-1">Expected Arrival Time</label>
                <input
                  id="sp-eta"
                  type="datetime-local"
                  required
                  value={expectedArrivalAt}
                  onChange={(e) => setExpectedArrivalAt(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <div>
                <label htmlFor="sp-notes" className="block text-xs font-semibold mb-1">Journey Notes</label>
                <input
                  id="sp-notes"
                  type="text"
                  value={journeyNotes}
                  onChange={(e) => setJourneyNotes(e.target.value)}
                  placeholder="Cab number or route note"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareWithContacts}
                  onChange={(e) => setShareWithContacts(e.target.checked)}
                />
                <span>Allow escalation reminders to trusted contacts if check-in is missed</span>
              </label>
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
              >
                Start Safe Passage
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold">Journeys & Check-Ins</h2>
            {journeys.length === 0 ? (
              <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No Safe Passage journeys started yet.</p>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
                {journeys.map((j) => (
                  <div key={j.id} className="py-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{j.destination}</p>
                        <p className="text-xs text-[#788783] dark:text-[#96ACA8] font-mono-tabular">
                          ETA: {j.expectedArrivalAt} · Status: {j.status}
                        </p>
                      </div>
                      {j.status === 'Active' && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleJourneyAction(j.id, 'safe')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
                          >
                            Check In Safe
                          </button>
                          <button
                            type="button"
                            onClick={() => handleJourneyAction(j.id, 'callback')}
                            className="px-2.5 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1"
                          >
                            <PhoneCall className="w-3 h-3" />
                            <span>Callback</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleJourneyAction(j.id, 'help')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#C24139] text-white text-xs font-semibold"
                          >
                            Request Help
                          </button>
                          <button
                            type="button"
                            onClick={() => handleJourneyAction(j.id, 'cancel')}
                            className="px-2.5 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: EMERGENCY HISTORY */}
      {subTab === 'history' && (
        <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold flex items-center gap-2">
            <History className="w-4 h-4" />
            <span>SHAKTI Emergency History</span>
          </h2>
          {events.length === 0 ? (
            <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No emergency events recorded.</p>
          ) : (
            <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
              {events.map((ev) => {
                const expanded = expandedEventId === ev.id;
                return (
                  <div key={ev.id} className="py-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold font-mono-tabular">
                          {ev.id} · {ev.status}
                        </p>
                        <p className="text-xs text-[#788783] dark:text-[#96ACA8] font-mono-tabular">
                          Triggered: {new Date(ev.triggeredAt).toLocaleString()}
                          {ev.resolvedAt ? ` · Resolved: ${new Date(ev.resolvedAt).toLocaleString()}` : ''}
                        </p>
                        <p className="text-xs text-[#788783] dark:text-[#96ACA8] mt-0.5">
                          SMS: {ev.smsSummaryStatus} · WhatsApp: {ev.whatsappSummaryStatus} · GPS: {ev.locationAvailable ? 'Captured' : 'Unavailable'} · Live Sharing: {ev.sharingActive ? 'Active' : 'Ended'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedEventId(expanded ? null : ev.id)}
                        className="px-3 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1"
                      >
                        <span>{expanded ? 'Hide Details' : 'Inspect Event'}</span>
                        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {expanded && (
                      <div className="p-4 rounded-xl bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] space-y-2 text-xs">
                        <p>
                          <strong>Source Module:</strong> {ev.sourceModule}
                        </p>
                        <p>
                          <strong>Maps Link:</strong>{' '}
                          {ev.mapsUrl ? (
                            <a href={ev.mapsUrl} target="_blank" rel="noopener noreferrer" className="underline font-mono-tabular">
                              {ev.mapsUrl}
                            </a>
                          ) : (
                            'Location unavailable'
                          )}
                        </p>
                        {ev.resolutionNote && (
                          <p>
                            <strong>Resolution Note:</strong> {ev.resolutionNote}
                          </p>
                        )}
                        <div className="pt-2">
                          <p className="font-semibold mb-1.5">Provider Dispatch Records ({ev.dispatches.length}):</p>
                          {ev.dispatches.length === 0 ? (
                            <p className="text-[#788783]">No active contacts at time of activation.</p>
                          ) : (
                            <div className="space-y-1.5">
                              {ev.dispatches.map((d) => (
                                <div key={d.id} className="p-2 rounded bg-white dark:bg-[#132624] border border-[#344442]/10 dark:border-[#24423E] flex flex-wrap justify-between gap-2">
                                  <span>
                                    {d.contactName} ({d.recipientPhone}) · {d.channel} via {d.provider}
                                    {d.providerMessageId ? ` · ID: ${d.providerMessageId}` : ''}
                                  </span>
                                  <span className="font-semibold">{d.status}</span>
                                  {d.errorMessage && <p className="w-full text-[#B43D35] dark:text-[#F49D97]">{d.errorMessage}</p>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Delete Trusted Contact Confirmation Dialog */}
      {deleteTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/15 dark:border-[#24423E] max-w-sm w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold">Delete Trusted Contact?</h3>
            <p className="text-sm text-[#788783] dark:text-[#96ACA8]">
              Remove <strong>{deleteTarget.fullName}</strong> ({deleteTarget.countryCode} {deleteTarget.mobileNumber}) from SHAKTI emergency alerts?
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteContact}
                className="px-4 py-2 rounded-lg bg-[#C24139] text-white text-xs font-semibold"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
