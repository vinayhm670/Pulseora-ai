import type { CycleEstimate, CycleRecord } from './types';

export interface PhoneValidationResult {
  valid: boolean;
  normalizedCountryCode: string;
  normalizedNumber: string;
  e164: string;
  error?: string;
}

export function validateAndNormalizePhone(
  countryCode: string,
  phoneNumber: string
): PhoneValidationResult {
  const ccClean = countryCode.trim().replace(/\s+/g, '');
  const ccWithPlus = ccClean.startsWith('+') ? ccClean : `+${ccClean}`;

  if (!/^\+\d{1,4}$/.test(ccWithPlus)) {
    return {
      valid: false,
      normalizedCountryCode: ccWithPlus,
      normalizedNumber: '',
      e164: '',
      error: 'Enter a valid country calling code (e.g. +91 or +1).',
    };
  }

  const digits = phoneNumber.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      normalizedCountryCode: ccWithPlus,
      normalizedNumber: digits,
      e164: '',
      error: 'Mobile number must contain 7 to 15 digits.',
    };
  }

  // Strip leading zero if user typed national prefix with country code
  const trimmedDigits = digits.length > 10 && digits.startsWith('0') ? digits.slice(1) : digits;

  return {
    valid: true,
    normalizedCountryCode: ccWithPlus,
    normalizedNumber: trimmedDigits,
    e164: `${ccWithPlus}${trimmedDigits}`,
  };
}

export function buildGoogleMapsUrl(
  latitude: number | null | undefined,
  longitude: number | null | undefined
): string | null {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }
  return `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

export interface EmergencyMessageInput {
  emergencyId: string;
  personName: string;
  latitude: number | null;
  longitude: number | null;
  capturedAtIso: string | null;
  trackingUrl: string | null;
}

export function formatEmergencyAlertMessage(input: EmergencyMessageInput): string {
  const mapsUrl = buildGoogleMapsUrl(input.latitude, input.longitude);
  const locationSection = mapsUrl
    ? `Current emergency location:\n${mapsUrl}`
    : 'Location unavailable. Please contact the person immediately.';

  const trackingSection = input.trackingUrl
    ? `\nLive tracking (authorized access):\n${input.trackingUrl}`
    : '';

  const timestampLine = input.capturedAtIso
    ? `Location captured at: ${input.capturedAtIso}`
    : `Alert triggered at: ${new Date().toISOString()}`;

  return [
    'PULSEORA EMERGENCY ALERT',
    '',
    `Emergency! ${input.personName} has activated SOS through PULSEORA and may need immediate assistance.`,
    '',
    locationSection + trackingSection,
    '',
    'Please contact the person immediately and arrange assistance.',
    '',
    `Emergency ID: ${input.emergencyId}`,
    timestampLine,
  ].join('\n');
}

export function isLocationStale(
  lastUpdatedIso: string | null | undefined,
  nowMs: number = Date.now(),
  thresholdMs: number = 90_000
): boolean {
  if (!lastUpdatedIso) return true;
  const parsed = Date.parse(lastUpdatedIso);
  if (!Number.isFinite(parsed)) return true;
  return nowMs - parsed > thresholdMs;
}

export function estimateCycleMetrics(records: CycleRecord[], referenceDate: Date = new Date()): CycleEstimate {
  if (!records || records.length === 0) {
    return {
      hasEnoughData: false,
      averageCycleLengthDays: null,
      averagePeriodDurationDays: null,
      estimatedNextPeriodStart: null,
      estimatedWindowRange: null,
      currentEstimatedPhase: 'No logged cycle records yet',
      uncertaintyNote: 'Log at least one period start date to calculate estimates.',
    };
  }

  const sorted = [...records].sort((a, b) => a.startDate.localeCompare(b.startDate));

  // Period durations from records that have endDate
  const durations: number[] = [];
  for (const rec of sorted) {
    if (rec.endDate) {
      const start = Date.parse(rec.startDate);
      const end = Date.parse(rec.endDate);
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
        const days = Math.round((end - start) / 86_400_000) + 1;
        if (days >= 1 && days <= 15) durations.push(days);
      }
    }
  }

  const cycleLengths: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(sorted[i - 1].startDate);
    const curr = Date.parse(sorted[i].startDate);
    if (Number.isFinite(prev) && Number.isFinite(curr)) {
      const diff = Math.round((curr - prev) / 86_400_000);
      if (diff >= 18 && diff <= 60) {
        cycleLengths.push(diff);
      }
    }
  }

  const avgCycle =
    cycleLengths.length > 0
      ? Math.round(cycleLengths.reduce((sum, v) => sum + v, 0) / cycleLengths.length)
      : 28;
  const avgDuration =
    durations.length > 0
      ? Math.round(durations.reduce((sum, v) => sum + v, 0) / durations.length)
      : null;

  const latestStartMs = Date.parse(sorted[sorted.length - 1].startDate);
  const nextStartMs = latestStartMs + avgCycle * 86_400_000;
  const nextStartIso = new Date(nextStartMs).toISOString().slice(0, 10);
  const windowEarly = new Date(nextStartMs - 2 * 86_400_000).toISOString().slice(0, 10);
  const windowLate = new Date(nextStartMs + 2 * 86_400_000).toISOString().slice(0, 10);

  const dayOfCycle = Math.max(1, Math.floor((referenceDate.getTime() - latestStartMs) / 86_400_000) + 1);
  let phase = 'Estimated Follicular Phase';
  const periodLen = avgDuration ?? 5;
  if (dayOfCycle <= periodLen) {
    phase = 'Logged / Estimated Menstrual Phase';
  } else if (dayOfCycle >= Math.max(10, avgCycle - 16) && dayOfCycle <= Math.max(14, avgCycle - 12)) {
    phase = 'Estimated Ovulation Window';
  } else if (dayOfCycle > Math.max(14, avgCycle - 12) && dayOfCycle <= avgCycle + 5) {
    phase = 'Estimated Luteal Phase';
  } else if (dayOfCycle > avgCycle + 5) {
    phase = 'Cycle Estimate Overdue — Log New Period if Started';
  }

  const uncertaintyNote =
    cycleLengths.length >= 1
      ? `Estimate based on ${sorted.length} logged cycle(s) (±2 days typical natural variation). Not a medical guarantee.`
      : `Preliminary estimate using ${sorted.length} logged record(s) and a 28-day baseline. Not a medical guarantee; accuracy improves as more cycles are logged.`;

  return {
    hasEnoughData: true,
    averageCycleLengthDays: cycleLengths.length > 0 ? avgCycle : null,
    averagePeriodDurationDays: avgDuration,
    estimatedNextPeriodStart: nextStartIso,
    estimatedWindowRange: `${windowEarly} to ${windowLate}`,
    currentEstimatedPhase: phase,
    uncertaintyNote,
  };
}
