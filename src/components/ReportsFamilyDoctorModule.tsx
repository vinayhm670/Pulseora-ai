import React, { useState } from 'react';
import { FileBarChart2, Printer, Trash2, Users, Stethoscope, ShieldCheck, Plus } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiRequest } from '../api/client';
import type { DoctorConnection, FamilyConnection, HealthReport } from '../lib/types';

/* ==================== AI HEALTH REPORTS ==================== */
interface ReportsModuleProps {
  reports: HealthReport[];
  onRefresh: () => Promise<void>;
}

export function ReportsModule({ reports, onRefresh }: ReportsModuleProps) {
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

  const [reportType, setReportType] = useState<HealthReport['reportType']>('Weekly');
  const [startDate, setStartDate] = useState(weekAgo);
  const [endDate, setEndDate] = useState(today);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ reportType, startDate, endDate }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate health report.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleDelete(id: string) {
    await apiRequest(`/api/reports/${id}`, { method: 'DELETE' });
    await onRefresh();
  }

  const activeReport = reports[0] || null;
  const counts = (activeReport?.metricsSnapshot?.measuredCounts as Record<string, number> | undefined) || null;
  const chartData = counts
    ? [
        { metric: 'Vitals', count: counts.measurements || 0 },
        { metric: 'Medicines', count: counts.medicineLogs || 0 },
        { metric: 'Moods', count: counts.moodEntries || 0 },
        { metric: 'SOS', count: counts.emergencyEvents || 0 },
        { metric: 'Syncs', count: counts.deviceSyncs || 0 },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
            <FileBarChart2 className="w-6 h-6" />
            <span>AI Health Reports</span>
          </h1>
          <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
            Compiled exclusively from your actual stored health readings, medicine logs, mood check-ins, and SHAKTI events.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2 rounded-lg border border-[#344442]/20 dark:border-[#24423E] text-xs font-semibold flex items-center gap-1.5 no-print"
        >
          <Printer className="w-4 h-4" />
          <span>Export / Print PDF</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4 no-print">
          <h2 className="font-display text-lg font-semibold">Generate Report</h2>
          {error && <p role="alert" className="text-xs text-[#B43D35]">{error}</p>}
          <form onSubmit={handleGenerate} className="space-y-3.5">
            <div>
              <label htmlFor="rep-type" className="block text-xs font-semibold mb-1">Report Period</label>
              <select
                id="rep-type"
                value={reportType}
                onChange={(e) => setReportType(e.target.value as HealthReport['reportType'])}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              >
                <option value="Daily">Daily Report</option>
                <option value="Weekly">Weekly Report</option>
                <option value="Monthly">Monthly Report</option>
                <option value="Custom">Custom Date Range</option>
              </select>
            </div>
            <div>
              <label htmlFor="rep-start" className="block text-xs font-semibold mb-1">Start Date</label>
              <input
                id="rep-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="rep-end" className="block text-xs font-semibold mb-1">End Date</label>
              <input
                id="rep-end"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <button
              type="submit"
              disabled={generating}
              className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold"
            >
              {generating ? 'Compiling Stored Data...' : 'Compile Health Report'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-8 space-y-5">
          {activeReport && (
            <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    Latest {activeReport.reportType} Report ({activeReport.startDate} to {activeReport.endDate})
                  </h2>
                  <p className="text-xs text-[#788783] dark:text-[#96ACA8] font-mono-tabular">
                    Generated {new Date(activeReport.createdAt).toLocaleString()} · Non-diagnostic summary
                  </p>
                </div>
              </div>

              {chartData.length > 0 && (
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="metric" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#123C3A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <div className="p-4 rounded-xl bg-[#F5F2EA]/70 dark:bg-[#0D1B1A] text-sm whitespace-pre-wrap leading-relaxed">
                {activeReport.summaryText}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-3">
            <h2 className="font-display text-base font-semibold">Report Archive ({reports.length})</h2>
            {reports.length === 0 ? (
              <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No reports generated yet.</p>
            ) : (
              <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
                {reports.map((r) => (
                  <div key={r.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-sm">
                        {r.reportType} · {r.startDate} to {r.endDate}
                      </p>
                      <p className="text-[#788783] dark:text-[#96ACA8] mt-0.5 line-clamp-2">{r.summaryText}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete report ${r.id}`}
                      onClick={() => handleDelete(r.id)}
                      className="p-2 rounded-lg text-[#B43D35] hover:bg-[#D97770]/15 no-print"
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

/* ==================== FAMILY CONNECT ==================== */
interface FamilyConnectModuleProps {
  connections: FamilyConnection[];
  onRefresh: () => Promise<void>;
}

export function FamilyConnectModule({ connections, onRefresh }: FamilyConnectModuleProps) {
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [relationship, setRelationship] = useState('Parent');
  const [healthSummary, setHealthSummary] = useState(false);
  const [medicineAdherence, setMedicineAdherence] = useState(false);
  const [emergencyAlerts, setEmergencyAlerts] = useState(true);
  const [sharedReports, setSharedReports] = useState(false);
  const [cycleData, setCycleData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/family', {
        method: 'POST',
        body: JSON.stringify({
          memberName,
          memberEmail,
          relationship,
          permissions: { healthSummary, medicineAdherence, emergencyAlerts, sharedReports, cycleData },
        }),
      });
      setMemberName('');
      setMemberEmail('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save invitation.');
    }
  }

  async function updateStatus(id: string, status: FamilyConnection['status']) {
    await apiRequest(`/api/family/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await onRefresh();
  }

  async function togglePermission(conn: FamilyConnection, key: keyof FamilyConnection['permissions']) {
    await apiRequest(`/api/family/${conn.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        permissions: { ...conn.permissions, [key]: !conn.permissions[key] },
      }),
    });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6">
        <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
          <Users className="w-6 h-6" />
          <span>Family & Caregiver Connect</span>
        </h1>
        <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
          Granular permission controls. Family members never receive full health records or CycleSense data without explicit opt-in.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Invite Family Member / Caregiver</h2>
          {error && <p role="alert" className="text-xs text-[#B43D35]">{error}</p>}
          <form onSubmit={handleInvite} className="space-y-3">
            <div>
              <label htmlFor="fam-name" className="block text-xs font-semibold mb-1">Full Name</label>
              <input
                id="fam-name"
                type="text"
                required
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="fam-email" className="block text-xs font-semibold mb-1">Email Address</label>
              <input
                id="fam-email"
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="fam-rel" className="block text-xs font-semibold mb-1">Relationship</label>
              <input
                id="fam-rel"
                type="text"
                required
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div className="space-y-2 pt-2 text-xs">
              <p className="font-semibold">Granular Permissions:</p>
              {[
                ['emergencyAlerts', 'Receive SHAKTI Emergency Alerts', emergencyAlerts, setEmergencyAlerts],
                ['healthSummary', 'View Health Summary', healthSummary, setHealthSummary],
                ['medicineAdherence', 'View Medicine Adherence', medicineAdherence, setMedicineAdherence],
                ['sharedReports', 'View Shared Reports', sharedReports, setSharedReports],
                ['cycleData', 'Allow CycleSense Summary (Strict Opt-in)', cycleData, setCycleData],
              ].map(([key, label, val, setter]) => (
                <label key={String(key)} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => (setter as React.Dispatch<React.SetStateAction<boolean>>)(e.target.checked)}
                  />
                  <span>{String(label)}</span>
                </label>
              ))}
            </div>
            <button type="submit" className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold flex items-center justify-center gap-1.5">
              <Plus className="w-4 h-4" />
              <span>Send Invitation</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Connections ({connections.length})</h2>
          {connections.length === 0 ? (
            <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No family or caregiver connections yet.</p>
          ) : (
            <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
              {connections.map((c) => (
                <div key={c.id} className="py-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {c.memberName} · {c.relationship}
                      </p>
                      <p className="text-xs text-[#788783] dark:text-[#96ACA8]">
                        {c.memberEmail} · Status: <strong>{c.status}</strong>
                      </p>
                    </div>
                    <div className="flex gap-1.5 text-xs">
                      {c.status === 'Pending' && (
                        <>
                          <button type="button" onClick={() => updateStatus(c.id, 'Accepted')} className="px-2.5 py-1 rounded bg-[#123C3A] text-white font-semibold">
                            Accept
                          </button>
                          <button type="button" onClick={() => updateStatus(c.id, 'Rejected')} className="px-2.5 py-1 rounded border border-[#344442]/20">
                            Reject
                          </button>
                        </>
                      )}
                      {c.status === 'Accepted' && (
                        <button type="button" onClick={() => updateStatus(c.id, 'Revoked')} className="px-2.5 py-1 rounded border border-[#D97770]/40 text-[#B43D35]">
                          Revoke Access
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {(Object.keys(c.permissions) as Array<keyof FamilyConnection['permissions']>).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => togglePermission(c, k)}
                        className={`px-2 py-1 rounded border ${
                          c.permissions[k]
                            ? 'bg-[#DCECE5] dark:bg-[#19312E] border-[#123C3A]/30 font-semibold'
                            : 'border-[#344442]/15 text-[#788783]'
                        }`}
                      >
                        {k}: {c.permissions[k] ? 'On' : 'Off'}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==================== DOCTOR CONNECT ==================== */
interface DoctorConnectModuleProps {
  doctors: DoctorConnection[];
  reports: HealthReport[];
  onRefresh: () => Promise<void>;
}

export function DoctorConnectModule({ doctors, reports, onRefresh }: DoctorConnectModuleProps) {
  const [doctorName, setDoctorName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [nextAppointmentAt, setNextAppointmentAt] = useState('');
  const [consentGranted, setConsentGranted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAddDoctor(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/doctors', {
        method: 'POST',
        body: JSON.stringify({
          doctorName,
          specialty,
          clinicName,
          registrationNumber,
          nextAppointmentAt: nextAppointmentAt || null,
          consentGranted,
        }),
      });
      setDoctorName('');
      setSpecialty('');
      setClinicName('');
      setRegistrationNumber('');
      setNextAppointmentAt('');
      setConsentGranted(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add doctor connection.');
    }
  }

  async function updateConsent(doc: DoctorConnection, consentStatus: DoctorConnection['consentStatus']) {
    await apiRequest(`/api/doctors/${doc.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ consentStatus }),
    });
    await onRefresh();
  }

  async function shareLatestReport(doc: DoctorConnection) {
    if (reports.length === 0) return;
    const latestId = reports[0].id;
    const nextIds = Array.from(new Set([...doc.sharedReportIds, latestId]));
    await apiRequest(`/api/doctors/${doc.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ sharedReportIds: nextIds }),
    });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6">
        <h1 className="font-display text-2xl font-semibold text-[#123C3A] dark:text-[#DCECE5] flex items-center gap-2.5">
          <Stethoscope className="w-6 h-6" />
          <span>Doctor Connect</span>
        </h1>
        <p className="text-sm text-[#788783] dark:text-[#96ACA8] mt-1">
          Add your physician details, manage explicit patient consent, share selected health reports, and track appointments. No fabricated doctors or verification claims.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Request / Add Doctor Connection</h2>
          {error && <p role="alert" className="text-xs text-[#B43D35]">{error}</p>}
          <form onSubmit={handleAddDoctor} className="space-y-3">
            <div>
              <label htmlFor="doc-name" className="block text-xs font-semibold mb-1">Doctor Name</label>
              <input
                id="doc-name"
                type="text"
                required
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                placeholder="Dr. ..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="doc-spec" className="block text-xs font-semibold mb-1">Specialty</label>
              <input
                id="doc-spec"
                type="text"
                required
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="Cardiology, General Medicine, OB/GYN"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="doc-clinic" className="block text-xs font-semibold mb-1">Clinic / Hospital</label>
              <input
                id="doc-clinic"
                type="text"
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="doc-reg" className="block text-xs font-semibold mb-1">Medical Registration No. (Optional)</label>
              <input
                id="doc-reg"
                type="text"
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <div>
              <label htmlFor="doc-appt" className="block text-xs font-semibold mb-1">Next Appointment</label>
              <input
                id="doc-appt"
                type="datetime-local"
                value={nextAppointmentAt}
                onChange={(e) => setNextAppointmentAt(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#344442]/20 dark:border-[#24423E] bg-[#F5F2EA]/40 dark:bg-[#0D1B1A]"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={consentGranted}
                onChange={(e) => setConsentGranted(e.target.checked)}
              />
              <span>Grant explicit consent to share selected reports</span>
            </label>
            <button type="submit" className="w-full py-2.5 px-4 rounded-lg bg-[#123C3A] text-white text-xs font-semibold">
              Save Doctor Connection
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#132624] rounded-xl border border-[#344442]/10 dark:border-[#24423E] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Your Doctors ({doctors.length})</h2>
          {doctors.length === 0 ? (
            <p className="text-sm text-[#788783] dark:text-[#96ACA8]">No doctor connections added yet.</p>
          ) : (
            <div className="divide-y divide-[#344442]/10 dark:divide-[#24423E]">
              {doctors.map((d) => (
                <div key={d.id} className="py-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {d.doctorName} · {d.specialty}
                      </p>
                      <p className="text-[#788783] dark:text-[#96ACA8]">
                        {d.clinicName || 'Clinic not specified'} · Verification: {d.verificationStatus} · Consent: <strong>{d.consentStatus}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateConsent(d, d.consentStatus === 'Granted' ? 'Revoked' : 'Granted')}
                        className="px-2.5 py-1.5 rounded-lg border border-[#344442]/20 dark:border-[#24423E] font-semibold flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{d.consentStatus === 'Granted' ? 'Revoke Consent' : 'Grant Consent'}</span>
                      </button>
                      {d.consentStatus === 'Granted' && reports.length > 0 && (
                        <button
                          type="button"
                          onClick={() => shareLatestReport(d)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#123C3A] text-white font-semibold"
                        >
                          Share Latest Report ({d.sharedReportIds.length})
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
