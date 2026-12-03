import test from 'node:test';
import assert from 'node:assert/strict';
import { detectLanguageFromText, normalizeForSpeech } from './speechNormalization';
import {
  buildGoogleMapsUrl,
  estimateCycleMetrics,
  formatEmergencyAlertMessage,
  isLocationStale,
  validateAndNormalizePhone,
} from './emergencyUtils';

test('detectLanguageFromText accurately distinguishes Kannada, Hindi, and English', () => {
  assert.equal(detectLanguageFromText('ನನ್ನ ಆರೋಗ್ಯ ವರದಿ ನೀಡಿ'), 'kn');
  assert.equal(detectLanguageFromText('मेरा स्वास्थ्य डेटा दिखाएं'), 'hi');
  assert.equal(detectLanguageFromText('Show my heart rate summary'), 'en');
});

test('normalizeForSpeech converts technical identifiers, routes, and measurements naturally', () => {
  assert.equal(normalizeForSpeech('user_profile_data'), 'user profile data');
  assert.equal(normalizeForSpeech('Check /settings/profile'), 'Check Open your profile settings.');
  assert.equal(normalizeForSpeech('SpO2: 98%'), 'Your blood oxygen level is 98 percent');
  assert.equal(normalizeForSpeech('Heart rate: 82 BPM'), 'Your heart rate is 82 beats per minute');
  assert.equal(normalizeForSpeech('Set API_KEY in env'), 'Set API key in env');
  assert.equal(normalizeForSpeech('**Important:** Take `medicine` after food'), 'Important: Take medicine after food');
  assert.equal(normalizeForSpeech('user_profile_data', { spellMode: true }), 'user_profile_data');
});

test('normalizeForSpeech preserves Kannada and Hindi scripts cleanly', () => {
  const kn = normalizeForSpeech('**ಸೂಚನೆ:** SpO2: 98%', { language: 'kn' });
  assert.ok(kn.includes('ಸೂಚನೆ:'));
  assert.ok(kn.includes('ಶೇಕಡಾ 98'));

  const hi = normalizeForSpeech('**सूचना:** Heart rate: 76 BPM', { language: 'hi' });
  assert.ok(hi.includes('सूचना:'));
  assert.ok(hi.includes('76 बीट प्रति मिनट'));
});

test('validateAndNormalizePhone validates calling code and digit bounds', () => {
  const ok = validateAndNormalizePhone('+91', '98765 43210');
  assert.equal(ok.valid, true);
  assert.equal(ok.e164, '+919876543210');

  const badCc = validateAndNormalizePhone('abc', '9876543210');
  assert.equal(badCc.valid, false);

  const shortNum = validateAndNormalizePhone('+91', '12345');
  assert.equal(shortNum.valid, false);
});

test('buildGoogleMapsUrl and formatEmergencyAlertMessage handle available and unavailable GPS', () => {
  const url = buildGoogleMapsUrl(12.9715987, 77.5945627);
  assert.equal(url, 'https://www.google.com/maps?q=12.971599,77.594563');
  assert.equal(buildGoogleMapsUrl(null, null), null);
  assert.equal(buildGoogleMapsUrl(999, 10), null);

  const withGps = formatEmergencyAlertMessage({
    emergencyId: 'EMG-1001',
    personName: 'Ananya Rao',
    latitude: 12.9716,
    longitude: 77.5946,
    capturedAtIso: '2026-12-03T08:00:00.000Z',
    trackingUrl: 'https://pulseora.app/track/abc123',
  });
  assert.ok(withGps.includes('https://www.google.com/maps?q=12.971600,77.594600'));
  assert.ok(withGps.includes('https://pulseora.app/track/abc123'));
  assert.ok(withGps.includes('Emergency ID: EMG-1001'));

  const noGps = formatEmergencyAlertMessage({
    emergencyId: 'EMG-1002',
    personName: 'Ananya Rao',
    latitude: null,
    longitude: null,
    capturedAtIso: null,
    trackingUrl: null,
  });
  assert.ok(noGps.includes('Location unavailable. Please contact the person immediately.'));
});

test('isLocationStale detects missing and aged updates', () => {
  const now = Date.parse('2026-12-03T10:00:00.000Z');
  assert.equal(isLocationStale(null, now), true);
  assert.equal(isLocationStale('2026-12-03T09:59:30.000Z', now, 90_000), false);
  assert.equal(isLocationStale('2026-12-03T09:57:00.000Z', now, 90_000), true);
});

test('estimateCycleMetrics handles empty and logged cycle records honestly', () => {
  const empty = estimateCycleMetrics([]);
  assert.equal(empty.hasEnoughData, false);
  assert.equal(empty.estimatedNextPeriodStart, null);

  const est = estimateCycleMetrics(
    [
      {
        id: '1',
        userId: 'u1',
        startDate: '2026-10-01',
        endDate: '2026-10-05',
        symptoms: [],
        mood: 'Calm',
        flowIntensity: 'Moderate',
        notes: '',
        createdAt: '2026-10-01T00:00:00Z',
      },
      {
        id: '2',
        userId: 'u1',
        startDate: '2026-10-29',
        endDate: '2026-11-02',
        symptoms: [],
        mood: 'Calm',
        flowIntensity: 'Moderate',
        notes: '',
        createdAt: '2026-10-29T00:00:00Z',
      },
    ],
    new Date('2026-11-12T00:00:00Z')
  );

  assert.equal(est.hasEnoughData, true);
  assert.equal(est.averageCycleLengthDays, 28);
  assert.equal(est.averagePeriodDurationDays, 5);
  assert.equal(est.estimatedNextPeriodStart, '2026-11-26');
  assert.ok(est.uncertaintyNote.includes('Not a medical guarantee'));
});
