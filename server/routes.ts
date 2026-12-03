import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { db } from './db.ts';
import {
  clearSessionCookie,
  createSession,
  extractRequestToken,
  generateSecureToken,
  hashPassword,
  hashToken,
  logAudit,
  rateLimit,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import {
  buildGoogleMapsUrl,
  estimateCycleMetrics,
  formatEmergencyAlertMessage,
  isLocationStale,
  validateAndNormalizePhone,
} from '../src/lib/emergencyUtils.ts';
import { dispatchEmergencySms, getSmsConfigStatus, processSmsDeliveryReceipt } from './integrations/sms.ts';
import {
  dispatchEmergencyWhatsApp,
  getWhatsAppConfigStatus,
  processWhatsAppWebhookPayload,
} from './integrations/whatsapp.ts';
import {
  generateNaturalSpeech,
  getGeminiStatus,
  runGeminiCompanionTurn,
  transcribeUserAudio,
} from './integrations/gemini.ts';
import type { CycleRecord, DeliveryStatus, UserRole } from '../src/lib/types.ts';

function getAppBaseUrl(req: Request): string {
  const configured = (process.env.APP_BASE_URL || process.env.APP_URL || '').trim();
  if (configured) return configured.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function summarizeChannelStatus(statuses: DeliveryStatus[]): DeliveryStatus {
  if (statuses.length === 0) return 'Not Configured';
  if (statuses.includes('Delivered')) return 'Delivered';
  if (statuses.includes('Sent')) return 'Sent';
  if (statuses.includes('Submitted')) return 'Submitted';
  if (statuses.includes('Pending')) return 'Pending';
  if (statuses.every((s) => s === 'Not Configured')) return 'Not Configured';
  if (statuses.includes('Failed')) return 'Failed';
  return 'Unknown';
}

function createInAppNotification(
  userId: string,
  category: string,
  title: string,
  message: string,
  deliveryChannel: 'In-App' | 'SMS' | 'WhatsApp' = 'In-App',
  deliveryStatus = 'Delivered In-App'
): void {
  db.prepare(
    `INSERT INTO notifications (id, user_id, category, title, message, delivery_channel, delivery_status, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(`ntf_${crypto.randomUUID()}`, userId, category, title, message, deliveryChannel, deliveryStatus, new Date().toISOString());
}

export function registerApiRoutes(app: Express): void {
  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'pulseora-api', timestamp: new Date().toISOString() });
  });

  // Integration statuses (never leaks secrets)
  app.get('/api/integrations/status', requireAuth, (_req, res) => {
    const gemini = getGeminiStatus();
    const sms = getSmsConfigStatus();
    const whatsapp = getWhatsAppConfigStatus();
    res.json({
      gemini,
      sms: { configured: sms.configured, provider: sms.provider, status: sms.status, details: sms.details },
      whatsapp: { configured: whatsapp.configured, provider: whatsapp.provider, status: whatsapp.status, details: whatsapp.details },
      tts: { provider: gemini.configured ? 'gemini-3.8-flash-lite-tts' : 'browser-fallback', configured: gemini.configured },
      stt: { provider: gemini.configured ? 'gemini-3.5-transcribe' : 'browser-fallback', configured: gemini.configured },
      database: { engine: 'sqlite-wal', status: 'Connected' },
    });
  });

  // ==================== AUTHENTICATION ====================
  const registerSchema = z.object({
    email: z.string().email().max(160),
    password: z.string().min(8).max(128),
    fullName: z.string().trim().min(2).max(100),
    role: z.enum(['patient', 'caregiver', 'family', 'doctor']).optional(),
    preferredLanguage: z.enum(['en', 'kn', 'hi']).optional(),
  });

  app.post('/api/auth/register', rateLimit('auth-register', 15, 60_000), (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const passwordHash = hashPassword(parsed.data.password);
    const role: UserRole = parsed.data.role || 'patient';
    const lang = parsed.data.preferredLanguage || 'en';

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, email, password_hash, full_name, role, email_verified, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(userId, email, passwordHash, parsed.data.fullName, role, now, now);

      db.prepare(
        `INSERT INTO profiles (
          user_id, preferred_language, theme, sos_countdown_seconds, notification_preferences_json, updated_at
        ) VALUES (?, ?, 'light', 5, ?, ?)`
      ).run(
        userId,
        lang,
        JSON.stringify({
          emergencySms: true,
          emergencyWhatsapp: true,
          medicineReminders: true,
          cycleReminders: true,
          wellnessReminders: true,
          familyAlerts: true,
        }),
        now
      );

      db.prepare(
        `INSERT INTO voice_preferences (user_id, language, voice_name, tone, speech_speed, auto_play, text_only_mode, updated_at)
         VALUES (?, ?, 'Kore', 'Warm supportive', 1.0, 0, 0, ?)`
      ).run(userId, lang, now);

      db.prepare(
        `INSERT INTO wearable_devices (id, user_id, device_name, device_type, connection_status, watch_face, enabled_widgets_json, updated_at)
         VALUES (?, ?, 'PULSEORA Watch', 'BLE Smartwatch', 'Not Connected', 'Classic Digital', ?, ?)`
      ).run(`dev_${crypto.randomUUID()}`, userId, JSON.stringify(['heart_rate', 'spo2', 'steps', 'shakti']), now);
    });
    tx();

    const session = createSession(userId);
    setSessionCookie(req, res, session.rawToken, session.expiresAt);
    logAudit(userId, 'USER_REGISTER', 'user', userId, { role });

    res.status(201).json({
      token: session.rawToken,
      user: {
        id: userId,
        email,
        fullName: parsed.data.fullName,
        role,
        preferredLanguage: lang,
        theme: 'light',
      },
    });
  });

  const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });

  app.post('/api/auth/login', rateLimit('auth-login', 20, 60_000), (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const userRow = db
      .prepare(`SELECT id, email, password_hash, full_name, role FROM users WHERE email = ?`)
      .get(email) as
      | { id: string; email: string; password_hash: string; full_name: string; role: UserRole }
      | undefined;

    if (!userRow || !verifyPassword(parsed.data.password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const profileRow = db
      .prepare(`SELECT preferred_language, theme FROM profiles WHERE user_id = ?`)
      .get(userRow.id) as { preferred_language: 'en' | 'kn' | 'hi'; theme: 'light' | 'dark' } | undefined;

    const session = createSession(userRow.id);
    setSessionCookie(req, res, session.rawToken, session.expiresAt);
    logAudit(userRow.id, 'USER_LOGIN', 'user', userRow.id);

    res.json({
      token: session.rawToken,
      user: {
        id: userRow.id,
        email: userRow.email,
        fullName: userRow.full_name,
        role: userRow.role,
        preferredLanguage: profileRow?.preferred_language || 'en',
        theme: profileRow?.theme || 'light',
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.user) {
      db.prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ?`).run(new Date().toISOString(), req.user.sessionId);
      logAudit(req.user.id, 'USER_LOGOUT', 'session', req.user.sessionId);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', (req, res) => {
    const { token } = extractRequestToken(req);
    if (!token) {
      res.json({ authenticated: false, user: null });
      return;
    }
    const tokenHash = hashToken(token);
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.role, s.expires_at, s.revoked_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | { id: string; email: string; full_name: string; role: UserRole; expires_at: string; revoked_at: string | null }
      | undefined;

    if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
      res.json({ authenticated: false, user: null });
      return;
    }

    const profileRow = db
      .prepare(`SELECT preferred_language, theme FROM profiles WHERE user_id = ?`)
      .get(row.id) as { preferred_language: 'en' | 'kn' | 'hi'; theme: 'light' | 'dark' } | undefined;

    res.json({
      authenticated: true,
      user: {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
        preferredLanguage: profileRow?.preferred_language || 'en',
        theme: profileRow?.theme || 'light',
      },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const profileRow = db
      .prepare(`SELECT preferred_language, theme FROM profiles WHERE user_id = ?`)
      .get(userId) as { preferred_language: 'en' | 'kn' | 'hi'; theme: 'light' | 'dark' } | undefined;
    res.json({
      user: {
        id: req.user!.id,
        email: req.user!.email,
        fullName: req.user!.fullName,
        role: req.user!.role,
        preferredLanguage: profileRow?.preferred_language || 'en',
        theme: profileRow?.theme || 'light',
      },
    });
  });

  app.post('/api/auth/reset-request', rateLimit('auth-reset', 10, 60_000), (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }
    const user = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email) as { id: string } | undefined;
    // Never reveal account existence publicly; generate token only if user exists
    if (user) {
      const rawToken = generateSecureToken(24);
      const tokenHash = hashToken(rawToken);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 60_000).toISOString();
      db.prepare(
        `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(`rst_${crypto.randomUUID()}`, user.id, tokenHash, expiresAt, now.toISOString());
      logAudit(user.id, 'PASSWORD_RESET_REQUESTED', 'user', user.id);
    }
    res.json({
      ok: true,
      message: 'If an account matches this email, a password reset instruction has been recorded. Configure an email delivery provider in server settings to dispatch external reset links.',
    });
  });

  app.get('/api/auth/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const data = {
      exportedAt: new Date().toISOString(),
      user: db.prepare(`SELECT id, email, full_name, role, created_at FROM users WHERE id = ?`).get(userId),
      profile: db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId),
      trustedContacts: db.prepare(`SELECT * FROM trusted_contacts WHERE user_id = ?`).all(userId),
      emergencyEvents: db.prepare(`SELECT * FROM emergency_events WHERE user_id = ?`).all(userId),
      medicineSchedules: db.prepare(`SELECT * FROM medicine_schedules WHERE user_id = ?`).all(userId),
      healthMeasurements: db.prepare(`SELECT * FROM health_measurements WHERE user_id = ?`).all(userId),
      cycleRecords: db.prepare(`SELECT * FROM cycle_records WHERE user_id = ?`).all(userId),
      moodRecords: db.prepare(`SELECT * FROM mood_records WHERE user_id = ?`).all(userId),
      healthReports: db.prepare(`SELECT * FROM health_reports WHERE user_id = ?`).all(userId),
    };
    logAudit(userId, 'USER_DATA_EXPORT', 'user', userId);
    res.json(data);
  });

  app.delete('/api/auth/account', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    logAudit(userId, 'USER_ACCOUNT_DELETED', 'user', userId);
    db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // ==================== PROFILE ====================
  app.get('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const u = db.prepare(`SELECT id, email, full_name, role FROM users WHERE id = ?`).get(userId) as {
      id: string;
      email: string;
      full_name: string;
      role: string;
    };
    const p = db.prepare(`SELECT * FROM profiles WHERE user_id = ?`).get(userId) as Record<string, unknown> | undefined;
    res.json({
      userId: u.id,
      email: u.email,
      fullName: u.full_name,
      role: u.role,
      phone: String(p?.phone || ''),
      dateOfBirth: String(p?.date_of_birth || ''),
      gender: String(p?.gender || ''),
      bloodGroup: String(p?.blood_group || ''),
      allergies: String(p?.allergies || ''),
      medicalConditions: String(p?.medical_conditions || ''),
      emergencyNotes: String(p?.emergency_notes || ''),
      preferredLanguage: (p?.preferred_language as 'en' | 'kn' | 'hi') || 'en',
      theme: (p?.theme as 'light' | 'dark') || 'light',
      accessibilityLargeText: Boolean(p?.accessibility_large_text),
      accessibilityHighContrast: Boolean(p?.accessibility_high_contrast),
      sosCountdownSeconds: Number(p?.sos_countdown_seconds || 5),
      photoDataUrl: String(p?.photo_data_url || ''),
      notificationPreferences: JSON.parse(String(p?.notification_preferences_json || '{}')),
    });
  });

  app.put('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const body = req.body || {};
    const now = new Date().toISOString();

    if (typeof body.fullName === 'string' && body.fullName.trim().length >= 2) {
      db.prepare(`UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?`).run(
        body.fullName.trim().slice(0, 100),
        now,
        userId
      );
    }

    const countdown = Math.min(30, Math.max(0, Number(body.sosCountdownSeconds ?? 5)));
    const theme = body.theme === 'dark' ? 'dark' : 'light';
    const lang = ['en', 'kn', 'hi'].includes(body.preferredLanguage) ? body.preferredLanguage : 'en';
    const photo =
      typeof body.photoDataUrl === 'string' && body.photoDataUrl.startsWith('data:image/') && body.photoDataUrl.length < 300_000
        ? body.photoDataUrl
        : '';

    db.prepare(
      `UPDATE profiles SET
        phone = ?, date_of_birth = ?, gender = ?, blood_group = ?, allergies = ?,
        medical_conditions = ?, emergency_notes = ?, preferred_language = ?, theme = ?,
        accessibility_large_text = ?, accessibility_high_contrast = ?, sos_countdown_seconds = ?,
        photo_data_url = CASE WHEN ? != '' THEN ? ELSE photo_data_url END,
        notification_preferences_json = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      String(body.phone || '').slice(0, 30),
      String(body.dateOfBirth || '').slice(0, 20),
      String(body.gender || '').slice(0, 40),
      String(body.bloodGroup || '').slice(0, 15),
      String(body.allergies || '').slice(0, 300),
      String(body.medicalConditions || '').slice(0, 300),
      String(body.emergencyNotes || '').slice(0, 500),
      lang,
      theme,
      body.accessibilityLargeText ? 1 : 0,
      body.accessibilityHighContrast ? 1 : 0,
      countdown,
      photo,
      photo,
      JSON.stringify(body.notificationPreferences || {}),
      now,
      userId
    );

    logAudit(userId, 'PROFILE_UPDATED', 'profile', userId);
    res.json({ ok: true });
  });

  // ==================== SHAKTI TRUSTED CONTACTS ====================
  const contactSchema = z.object({
    fullName: z.string().trim().min(2).max(100),
    countryCode: z.string().trim().min(1).max(6),
    mobileNumber: z.string().trim().min(6).max(20),
    whatsappNumber: z.string().trim().max(24).optional().default(''),
    relationship: z.string().trim().min(1).max(60),
    priorityOrder: z.number().int().min(1).max(20).optional().default(1),
    preferredMethod: z.enum(['SMS', 'WhatsApp', 'Both']).optional().default('Both'),
    isActive: z.boolean().optional().default(true),
    consentGiven: z.boolean().refine((v) => v === true, {
      message: 'Confirm contact consent before saving for emergency notifications.',
    }),
    notes: z.string().max(300).optional().default(''),
  });

  app.get('/api/shakti/contacts', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, user_id, full_name, country_code, mobile_number, whatsapp_number, relationship,
                priority_order, preferred_method, is_active, verified, consent_given, notes, created_at, updated_at
         FROM trusted_contacts WHERE user_id = ? ORDER BY priority_order ASC, created_at ASC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        fullName: r.full_name,
        countryCode: r.country_code,
        mobileNumber: r.mobile_number,
        whatsappNumber: r.whatsapp_number,
        relationship: r.relationship,
        priorityOrder: r.priority_order,
        preferredMethod: r.preferred_method,
        isActive: Boolean(r.is_active),
        verified: Boolean(r.verified),
        consentGiven: Boolean(r.consent_given),
        notes: r.notes,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }))
    );
  });

  app.post('/api/shakti/contacts', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contact details.' });
      return;
    }

    const phoneCheck = validateAndNormalizePhone(parsed.data.countryCode, parsed.data.mobileNumber);
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error || 'Invalid mobile number.' });
      return;
    }

    let waNormalized = phoneCheck.e164;
    if (parsed.data.whatsappNumber.trim()) {
      const waRaw = parsed.data.whatsappNumber.trim();
      const waCheck = waRaw.startsWith('+')
        ? validateAndNormalizePhone(waRaw.slice(0, 3), waRaw.slice(3))
        : validateAndNormalizePhone(phoneCheck.normalizedCountryCode, waRaw);
      if (!waCheck.valid) {
        res.status(400).json({ error: `WhatsApp number invalid: ${waCheck.error}` });
        return;
      }
      waNormalized = waCheck.e164;
    }

    // Duplicate check for authenticated user
    const dup = db
      .prepare(
        `SELECT id FROM trusted_contacts
         WHERE user_id = ? AND country_code = ? AND mobile_number = ?`
      )
      .get(req.user!.id, phoneCheck.normalizedCountryCode, phoneCheck.normalizedNumber);
    if (dup) {
      res.status(409).json({ error: 'A trusted contact with this mobile number already exists.' });
      return;
    }

    const id = `cnt_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO trusted_contacts (
        id, user_id, full_name, country_code, mobile_number, whatsapp_number, relationship,
        priority_order, preferred_method, is_active, verified, consent_given, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      parsed.data.fullName,
      phoneCheck.normalizedCountryCode,
      phoneCheck.normalizedNumber,
      waNormalized,
      parsed.data.relationship,
      parsed.data.priorityOrder,
      parsed.data.preferredMethod,
      parsed.data.isActive ? 1 : 0,
      parsed.data.consentGiven ? 1 : 0,
      parsed.data.notes,
      now,
      now
    );

    logAudit(req.user!.id, 'TRUSTED_CONTACT_ADDED', 'trusted_contact', id);
    // Important rule: adding a contact NEVER sends an automatic SOS or WhatsApp message
    res.status(201).json({
      id,
      userId: req.user!.id,
      fullName: parsed.data.fullName,
      countryCode: phoneCheck.normalizedCountryCode,
      mobileNumber: phoneCheck.normalizedNumber,
      whatsappNumber: waNormalized,
      relationship: parsed.data.relationship,
      priorityOrder: parsed.data.priorityOrder,
      preferredMethod: parsed.data.preferredMethod,
      isActive: parsed.data.isActive,
      verified: false,
      consentGiven: parsed.data.consentGiven,
      notes: parsed.data.notes,
      createdAt: now,
      updatedAt: now,
    });
  });

  app.patch('/api/shakti/contacts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const contactId = req.params.id;
    const existing = db
      .prepare(`SELECT * FROM trusted_contacts WHERE id = ? AND user_id = ?`)
      .get(contactId, req.user!.id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Trusted contact not found.' });
      return;
    }

    const body = req.body || {};
    const countryCode = String(body.countryCode ?? existing.country_code);
    const mobileNumber = String(body.mobileNumber ?? existing.mobile_number);
    const phoneCheck = validateAndNormalizePhone(countryCode, mobileNumber);
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error || 'Invalid mobile number.' });
      return;
    }

    const now = new Date().toISOString();
    const fullName = String(body.fullName ?? existing.full_name).trim().slice(0, 100);
    const relationship = String(body.relationship ?? existing.relationship).trim().slice(0, 60);
    const priorityOrder = Math.min(20, Math.max(1, Number(body.priorityOrder ?? existing.priority_order)));
    const preferredMethod = ['SMS', 'WhatsApp', 'Both'].includes(body.preferredMethod)
      ? body.preferredMethod
      : existing.preferred_method;
    const isActive = typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.is_active;
    const verified = typeof body.verified === 'boolean' ? (body.verified ? 1 : 0) : existing.verified;
    const notes = String(body.notes ?? existing.notes).slice(0, 300);
    const whatsappNumber = String(body.whatsappNumber ?? existing.whatsapp_number).trim() || phoneCheck.e164;

    db.prepare(
      `UPDATE trusted_contacts SET
        full_name = ?, country_code = ?, mobile_number = ?, whatsapp_number = ?,
        relationship = ?, priority_order = ?, preferred_method = ?, is_active = ?,
        verified = ?, notes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      fullName,
      phoneCheck.normalizedCountryCode,
      phoneCheck.normalizedNumber,
      whatsappNumber,
      relationship,
      priorityOrder,
      preferredMethod,
      isActive,
      verified,
      notes,
      now,
      contactId,
      req.user!.id
    );

    logAudit(req.user!.id, 'TRUSTED_CONTACT_UPDATED', 'trusted_contact', contactId);
    res.json({ ok: true });
  });

  app.delete('/api/shakti/contacts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const info = db
      .prepare(`DELETE FROM trusted_contacts WHERE id = ? AND user_id = ?`)
      .run(req.params.id, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Trusted contact not found.' });
      return;
    }
    logAudit(req.user!.id, 'TRUSTED_CONTACT_DELETED', 'trusted_contact', req.params.id);
    res.json({ ok: true });
  });

  // ==================== SHAKTI SOS & EMERGENCY EVENTS ====================
  function hydrateEmergencyEvent(eventRow: Record<string, unknown>, baseUrl: string) {
    const eventId = String(eventRow.id);
    const smsRows = db
      .prepare(`SELECT * FROM sms_logs WHERE emergency_id = ? ORDER BY created_at ASC`)
      .all(eventId) as Array<Record<string, unknown>>;
    const waRows = db
      .prepare(`SELECT * FROM whatsapp_logs WHERE emergency_id = ? ORDER BY created_at ASC`)
      .all(eventId) as Array<Record<string, unknown>>;

    const sessionRow = db
      .prepare(`SELECT * FROM location_sharing_sessions WHERE emergency_id = ?`)
      .get(eventId) as Record<string, unknown> | undefined;
    const tokenRow = db
      .prepare(
        `SELECT raw_token_preview, revoked_at, expires_at FROM location_sharing_tokens
         WHERE emergency_id = ? ORDER BY created_at DESC LIMIT 1`
      )
      .get(eventId) as { raw_token_preview: string; revoked_at: string | null; expires_at: string } | undefined;

    const locations = db
      .prepare(`SELECT id, latitude, longitude, accuracy_meters, captured_at FROM emergency_locations WHERE emergency_id = ? ORDER BY captured_at DESC LIMIT 50`)
      .all(eventId) as Array<Record<string, unknown>>;

    const dispatches = [
      ...smsRows.map((s) => ({
        id: String(s.id),
        emergencyId: eventId,
        contactId: String(s.contact_id),
        contactName: String(s.contact_name),
        recipientPhone: String(s.recipient_phone),
        channel: 'SMS' as const,
        provider: String(s.provider),
        providerMessageId: s.provider_message_id ? String(s.provider_message_id) : null,
        status: String(s.status) as DeliveryStatus,
        errorMessage: s.error_message ? String(s.error_message) : null,
        createdAt: String(s.created_at),
        updatedAt: String(s.updated_at),
      })),
      ...waRows.map((w) => ({
        id: String(w.id),
        emergencyId: eventId,
        contactId: String(w.contact_id),
        contactName: String(w.contact_name),
        recipientPhone: String(w.recipient_phone),
        channel: 'WhatsApp' as const,
        provider: String(w.provider),
        providerMessageId: w.provider_message_id ? String(w.provider_message_id) : null,
        status: String(w.status) as DeliveryStatus,
        errorMessage: w.error_message ? String(w.error_message) : null,
        createdAt: String(w.created_at),
        updatedAt: String(w.updated_at),
      })),
    ];

    const smsStatuses = smsRows.map((r) => String(r.status) as DeliveryStatus);
    const waStatuses = waRows.map((r) => String(r.status) as DeliveryStatus);
    const activeToken =
      tokenRow && !tokenRow.revoked_at && Date.parse(tokenRow.expires_at) > Date.now()
        ? tokenRow.raw_token_preview
        : null;

    return {
      id: eventId,
      userId: String(eventRow.user_id),
      sourceModule: String(eventRow.source_module),
      status: String(eventRow.status),
      initialLatitude: eventRow.initial_latitude !== null ? Number(eventRow.initial_latitude) : null,
      initialLongitude: eventRow.initial_longitude !== null ? Number(eventRow.initial_longitude) : null,
      locationAvailable: Boolean(eventRow.location_available),
      mapsUrl: eventRow.maps_url ? String(eventRow.maps_url) : null,
      trackingToken: activeToken,
      trackingUrl: activeToken ? `${baseUrl}/track/${activeToken}` : null,
      sharingActive: Boolean(sessionRow?.is_active),
      lastLocationAt: sessionRow?.last_updated_at ? String(sessionRow.last_updated_at) : null,
      triggeredAt: String(eventRow.triggered_at),
      resolvedAt: eventRow.resolved_at ? String(eventRow.resolved_at) : null,
      resolutionNote: eventRow.resolution_note ? String(eventRow.resolution_note) : null,
      smsSummaryStatus: summarizeChannelStatus(smsStatuses),
      whatsappSummaryStatus: summarizeChannelStatus(waStatuses),
      dispatches,
      locations: locations.map((l) => ({
        id: String(l.id),
        latitude: Number(l.latitude),
        longitude: Number(l.longitude),
        accuracyMeters: l.accuracy_meters !== null ? Number(l.accuracy_meters) : null,
        capturedAt: String(l.captured_at),
      })),
    };
  }

  app.get('/api/shakti/events', requireAuth, (req: AuthenticatedRequest, res) => {
    const baseUrl = getAppBaseUrl(req);
    const rows = db
      .prepare(`SELECT * FROM emergency_events WHERE user_id = ? ORDER BY triggered_at DESC LIMIT 30`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(rows.map((r) => hydrateEmergencyEvent(r, baseUrl)));
  });

  const sosSchema = z.object({
    sourceModule: z.string().max(40).optional().default('SHAKTI'),
    idempotencyKey: z.string().max(80).optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    accuracyMeters: z.number().min(0).max(100000).nullable().optional(),
  });

  app.post('/api/shakti/sos', requireAuth, rateLimit('shakti-sos', 10, 60_000), async (req: AuthenticatedRequest, res) => {
    const parsed = sosSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid SOS payload.' });
      return;
    }

    const userId = req.user!.id;
    const baseUrl = getAppBaseUrl(req);

    // Idempotency protection against accidental double-clicks
    if (parsed.data.idempotencyKey) {
      const existing = db
        .prepare(`SELECT * FROM emergency_events WHERE user_id = ? AND idempotency_key = ?`)
        .get(userId, parsed.data.idempotencyKey) as Record<string, unknown> | undefined;
      if (existing) {
        res.json(hydrateEmergencyEvent(existing, baseUrl));
        return;
      }
    }

    const now = new Date().toISOString();
    const emergencyId = `EMG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const sessionId = `lss_${crypto.randomUUID()}`;
    const rawTrackingToken = generateSecureToken(24);
    const tokenHash = hashToken(rawTrackingToken);
    const trackingExpiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(); // 6h expiry
    const trackingUrl = `${baseUrl}/track/${rawTrackingToken}`;

    const lat = typeof parsed.data.latitude === 'number' ? parsed.data.latitude : null;
    const lng = typeof parsed.data.longitude === 'number' ? parsed.data.longitude : null;
    const mapsUrl = buildGoogleMapsUrl(lat, lng);
    const locationAvailable = Boolean(mapsUrl);

    db.transaction(() => {
      db.prepare(
        `INSERT INTO emergency_events (
          id, user_id, idempotency_key, source_module, status,
          initial_latitude, initial_longitude, location_available, maps_url, triggered_at
        ) VALUES (?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?)`
      ).run(
        emergencyId,
        userId,
        parsed.data.idempotencyKey || null,
        parsed.data.sourceModule,
        lat,
        lng,
        locationAvailable ? 1 : 0,
        mapsUrl,
        now
      );

      db.prepare(
        `INSERT INTO location_sharing_sessions (
          id, emergency_id, user_id, is_active, last_latitude, last_longitude, last_accuracy_meters, last_updated_at, started_at
        ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)`
      ).run(
        sessionId,
        emergencyId,
        userId,
        lat,
        lng,
        parsed.data.accuracyMeters ?? null,
        locationAvailable ? now : null,
        now
      );

      db.prepare(
        `INSERT INTO location_sharing_tokens (
          id, session_id, emergency_id, token_hash, raw_token_preview, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(`lst_${crypto.randomUUID()}`, sessionId, emergencyId, tokenHash, rawTrackingToken, trackingExpiresAt, now);

      if (lat !== null && lng !== null) {
        db.prepare(
          `INSERT INTO emergency_locations (id, emergency_id, session_id, latitude, longitude, accuracy_meters, captured_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(`loc_${crypto.randomUUID()}`, emergencyId, sessionId, lat, lng, parsed.data.accuracyMeters ?? null, now);
      }
    })();

    const activeContacts = db
      .prepare(
        `SELECT * FROM trusted_contacts WHERE user_id = ? AND is_active = 1 ORDER BY priority_order ASC`
      )
      .all(userId) as Array<Record<string, unknown>>;

    const alertMessage = formatEmergencyAlertMessage({
      emergencyId,
      personName: req.user!.fullName,
      latitude: lat,
      longitude: lng,
      capturedAtIso: locationAvailable ? now : null,
      trackingUrl,
    });

    // Dispatch SMS and WhatsApp independently per contact preference
    for (const c of activeContacts) {
      const contactId = String(c.id);
      const contactName = String(c.full_name);
      const method = String(c.preferred_method);
      const smsPhone = `${String(c.country_code)}${String(c.mobile_number)}`;
      const waPhone = String(c.whatsapp_number || smsPhone);

      if (method === 'SMS' || method === 'Both') {
        const smsRes = await dispatchEmergencySms({
          emergencyId,
          userId,
          contactId,
          contactName,
          recipientPhone: smsPhone,
          messageBody: alertMessage,
          personName: req.user!.fullName,
          mapsUrl,
        });
        createInAppNotification(
          userId,
          'SMS',
          `SMS Alert to ${contactName}: ${smsRes.status}`,
          smsRes.errorMessage || `Provider (${smsRes.provider}) status: ${smsRes.status}.`,
          'SMS',
          smsRes.status
        );
      }

      if (method === 'WhatsApp' || method === 'Both') {
        const waRes = await dispatchEmergencyWhatsApp({
          emergencyId,
          userId,
          contactId,
          contactName,
          recipientWhatsappPhone: waPhone,
          messageBody: alertMessage,
          personName: req.user!.fullName,
          mapsUrl,
        });
        createInAppNotification(
          userId,
          'WhatsApp',
          `WhatsApp Alert to ${contactName}: ${waRes.status}`,
          waRes.errorMessage || `Provider (${waRes.provider}) status: ${waRes.status}.`,
          'WhatsApp',
          waRes.status
        );
      }
    }

    createInAppNotification(
      userId,
      'SHAKTI',
      `SOS Activated (${emergencyId})`,
      activeContacts.length === 0
        ? 'Emergency event recorded, but you have 0 active trusted contacts.'
        : `Emergency event ${emergencyId} triggered across ${activeContacts.length} active trusted contact(s).`,
      'In-App',
      'Recorded In-App'
    );

    logAudit(userId, 'SOS_ACTIVATED', 'emergency_event', emergencyId, {
      sourceModule: parsed.data.sourceModule,
      locationAvailable,
      contactsCount: activeContacts.length,
    });

    const createdRow = db.prepare(`SELECT * FROM emergency_events WHERE id = ?`).get(emergencyId) as Record<string, unknown>;
    res.status(201).json(hydrateEmergencyEvent(createdRow, baseUrl));
  });

  app.post('/api/shakti/events/:id/resolve', requireAuth, (req: AuthenticatedRequest, res) => {
    const eventId = req.params.id;
    const row = db
      .prepare(`SELECT * FROM emergency_events WHERE id = ? AND user_id = ?`)
      .get(eventId, req.user!.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Emergency event not found.' });
      return;
    }

    const now = new Date().toISOString();
    const note = String(req.body?.note || 'Marked safe by user').slice(0, 300);

    db.transaction(() => {
      db.prepare(`UPDATE emergency_events SET status = 'Resolved', resolved_at = ?, resolution_note = ? WHERE id = ?`).run(
        now,
        note,
        eventId
      );
      db.prepare(`UPDATE location_sharing_sessions SET is_active = 0, ended_at = ? WHERE emergency_id = ?`).run(now, eventId);
      db.prepare(`UPDATE location_sharing_tokens SET revoked_at = ? WHERE emergency_id = ? AND revoked_at IS NULL`).run(
        now,
        eventId
      );
    })();

    createInAppNotification(
      req.user!.id,
      'Emergency',
      `Emergency Resolved (${eventId})`,
      'Live location sharing has been stopped and the emergency event is marked as resolved.',
      'In-App',
      'Delivered In-App'
    );
    logAudit(req.user!.id, 'SOS_RESOLVED', 'emergency_event', eventId);
    res.json({ ok: true, resolvedAt: now });
  });

  app.post('/api/shakti/events/:id/stop-sharing', requireAuth, (req: AuthenticatedRequest, res) => {
    const eventId = req.params.id;
    const row = db
      .prepare(`SELECT id FROM emergency_events WHERE id = ? AND user_id = ?`)
      .get(eventId, req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Emergency event not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`UPDATE location_sharing_sessions SET is_active = 0, ended_at = ? WHERE emergency_id = ?`).run(now, eventId);
    db.prepare(`UPDATE location_sharing_tokens SET revoked_at = ? WHERE emergency_id = ? AND revoked_at IS NULL`).run(now, eventId);
    logAudit(req.user!.id, 'LIVE_SHARING_STOPPED', 'emergency_event', eventId);
    res.json({ ok: true });
  });

  // Live location update from authenticated user's browser
  app.post('/api/location/update', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      emergencyId: z.string().min(1),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      accuracyMeters: z.number().min(0).max(100000).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid location coordinates.' });
      return;
    }

    const session = db
      .prepare(
        `SELECT lss.id AS session_id, lss.is_active
         FROM location_sharing_sessions lss
         JOIN emergency_events ee ON ee.id = lss.emergency_id
         WHERE lss.emergency_id = ? AND lss.user_id = ? AND ee.status = 'Active'`
      )
      .get(parsed.data.emergencyId, req.user!.id) as { session_id: string; is_active: number } | undefined;

    if (!session || !session.is_active) {
      res.status(400).json({ error: 'Location sharing session is inactive or not found.' });
      return;
    }

    const now = new Date().toISOString();
    const mapsUrl = buildGoogleMapsUrl(parsed.data.latitude, parsed.data.longitude);

    db.transaction(() => {
      db.prepare(
        `INSERT INTO emergency_locations (id, emergency_id, session_id, latitude, longitude, accuracy_meters, captured_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `loc_${crypto.randomUUID()}`,
        parsed.data.emergencyId,
        session.session_id,
        parsed.data.latitude,
        parsed.data.longitude,
        parsed.data.accuracyMeters ?? null,
        now
      );

      db.prepare(
        `UPDATE location_sharing_sessions
         SET last_latitude = ?, last_longitude = ?, last_accuracy_meters = ?, last_updated_at = ?
         WHERE id = ?`
      ).run(
        parsed.data.latitude,
        parsed.data.longitude,
        parsed.data.accuracyMeters ?? null,
        now,
        session.session_id
      );

      db.prepare(
        `UPDATE emergency_events
         SET initial_latitude = COALESCE(initial_latitude, ?),
             initial_longitude = COALESCE(initial_longitude, ?),
             location_available = 1,
             maps_url = COALESCE(maps_url, ?)
         WHERE id = ?`
      ).run(parsed.data.latitude, parsed.data.longitude, mapsUrl, parsed.data.emergencyId);
    })();

    res.json({ ok: true, capturedAt: now, mapsUrl });
  });

  // Authorized tokenized live tracking endpoint for trusted recipients
  app.get('/api/track/:token', rateLimit('track-view', 60, 60_000), (req, res) => {
    const rawToken = String(req.params.token || '').trim();
    if (rawToken.length < 16) {
      res.status(404).json({ error: 'Tracking link is invalid.' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const tokenRow = db
      .prepare(
        `SELECT lst.expires_at, lst.revoked_at,
                lss.is_active AS sharing_active, lss.last_latitude, lss.last_longitude, lss.last_accuracy_meters, lss.last_updated_at,
                ee.id AS emergency_id, ee.status AS emergency_status, ee.triggered_at, ee.resolved_at,
                u.full_name AS person_name
         FROM location_sharing_tokens lst
         JOIN location_sharing_sessions lss ON lss.id = lst.session_id
         JOIN emergency_events ee ON ee.id = lst.emergency_id
         JOIN users u ON u.id = ee.user_id
         WHERE lst.token_hash = ?`
      )
      .get(tokenHash) as Record<string, unknown> | undefined;

    if (!tokenRow) {
      res.status(404).json({ error: 'Tracking session not found.' });
      return;
    }

    if (tokenRow.revoked_at) {
      res.status(410).json({ error: 'This live location sharing session was stopped or revoked by the user.' });
      return;
    }

    if (Date.parse(String(tokenRow.expires_at)) <= Date.now()) {
      res.status(410).json({ error: 'This live tracking link has expired.' });
      return;
    }

    const lastLat = tokenRow.last_latitude !== null ? Number(tokenRow.last_latitude) : null;
    const lastLng = tokenRow.last_longitude !== null ? Number(tokenRow.last_longitude) : null;
    const lastUpdatedAt = tokenRow.last_updated_at ? String(tokenRow.last_updated_at) : null;

    res.json({
      emergencyId: String(tokenRow.emergency_id),
      personName: String(tokenRow.person_name),
      emergencyStatus: String(tokenRow.emergency_status),
      sharingActive: Boolean(tokenRow.sharing_active),
      latitude: lastLat,
      longitude: lastLng,
      accuracyMeters: tokenRow.last_accuracy_meters !== null ? Number(tokenRow.last_accuracy_meters) : null,
      mapsUrl: buildGoogleMapsUrl(lastLat, lastLng),
      lastUpdatedAt,
      isStale: isLocationStale(lastUpdatedAt),
      triggeredAt: String(tokenRow.triggered_at),
      resolvedAt: tokenRow.resolved_at ? String(tokenRow.resolved_at) : null,
      expiresAt: String(tokenRow.expires_at),
    });
  });

  // ==================== SAFE PASSAGE ====================
  app.get('/api/shakti/journeys', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM safe_passage_journeys WHERE user_id = ? ORDER BY started_at DESC LIMIT 20`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        destination: r.destination,
        expectedArrivalAt: r.expected_arrival_at,
        shareWithContacts: Boolean(r.share_with_contacts),
        status: r.status,
        notes: r.notes,
        startedAt: r.started_at,
        checkedInAt: r.checked_in_at,
        escalatedAt: r.escalated_at,
      }))
    );
  });

  app.post('/api/shakti/journeys', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      destination: z.string().trim().min(2).max(200),
      expectedArrivalAt: z.string().min(4).max(60),
      shareWithContacts: z.boolean().optional().default(true),
      notes: z.string().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Safe Passage details.' });
      return;
    }

    const id = `jrn_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO safe_passage_journeys (
        id, user_id, destination, expected_arrival_at, share_with_contacts, status, notes, started_at
      ) VALUES (?, ?, ?, ?, ?, 'Active', ?, ?)`
    ).run(
      id,
      req.user!.id,
      parsed.data.destination,
      parsed.data.expectedArrivalAt,
      parsed.data.shareWithContacts ? 1 : 0,
      parsed.data.notes,
      now
    );

    createInAppNotification(
      req.user!.id,
      'Safe Passage',
      `Safe Passage Started: ${parsed.data.destination}`,
      `Expected arrival set for ${parsed.data.expectedArrivalAt}.`,
      'In-App',
      'Delivered In-App'
    );
    logAudit(req.user!.id, 'SAFE_PASSAGE_STARTED', 'safe_passage_journey', id);
    res.status(201).json({ id, startedAt: now });
  });

  app.post('/api/shakti/journeys/:id/action', requireAuth, (req: AuthenticatedRequest, res) => {
    const journeyId = req.params.id;
    const action = String(req.body?.action || '');
    const existing = db
      .prepare(`SELECT id FROM safe_passage_journeys WHERE id = ? AND user_id = ?`)
      .get(journeyId, req.user!.id);
    if (!existing) {
      res.status(404).json({ error: 'Safe Passage journey not found.' });
      return;
    }

    const now = new Date().toISOString();
    const statusMap: Record<string, string> = {
      safe: 'Safe',
      help: 'Help Requested',
      callback: 'Callback Requested',
      cancel: 'Cancelled',
      overdue: 'Overdue',
    };
    const nextStatus = statusMap[action];
    if (!nextStatus) {
      res.status(400).json({ error: 'Invalid Safe Passage action.' });
      return;
    }

    db.prepare(
      `UPDATE safe_passage_journeys
       SET status = ?,
           checked_in_at = CASE WHEN ? = 'Safe' THEN ? ELSE checked_in_at END,
           escalated_at = CASE WHEN ? IN ('Help Requested','Overdue') THEN ? ELSE escalated_at END
       WHERE id = ? AND user_id = ?`
    ).run(nextStatus, nextStatus, now, nextStatus, now, journeyId, req.user!.id);

    createInAppNotification(
      req.user!.id,
      'Safe Passage',
      `Safe Passage Update: ${nextStatus}`,
      `Journey status updated to ${nextStatus}.`,
      'In-App',
      'Delivered In-App'
    );
    logAudit(req.user!.id, `SAFE_PASSAGE_${action.toUpperCase()}`, 'safe_passage_journey', journeyId);
    res.json({ ok: true, status: nextStatus });
  });

  // ==================== SMS & WHATSAPP WEBHOOKS ====================
  app.post('/api/webhooks/sms/:provider', (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    const body = req.body || {};
    const messageId = String(body.MessageSid || body.SmsSid || body.request_id || body.id || '');
    const rawStatus = String(body.MessageStatus || body.SmsStatus || body.status || body.description || 'unknown');

    if (!messageId) {
      res.status(400).json({ error: 'Missing provider message identifier.' });
      return;
    }

    const result = processSmsDeliveryReceipt(provider, messageId, rawStatus, body);
    res.json({ ok: true, ...result });
  });

  app.get('/api/webhooks/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expectedToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();

    if (mode === 'subscribe' && expectedToken && token === expectedToken) {
      res.status(200).send(String(challenge || ''));
      return;
    }
    res.sendStatus(403);
  });

  app.post('/api/webhooks/whatsapp', (req, res) => {
    const updated = processWhatsAppWebhookPayload(req.body);
    res.json({ ok: true, updated });
  });

  // ==================== AI COMPANION & MULTILINGUAL VOICE ====================
  app.get('/api/ai/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT id, title, language, created_at, updated_at FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20`)
      .all(req.user!.id);
    res.json(rows);
  });

  app.get('/api/ai/conversations/:id/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, role, language, written_text, spoken_text, tools_used_json, created_at
         FROM ai_messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC`
      )
      .all(req.params.id, req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        role: r.role,
        language: r.language,
        writtenText: r.written_text,
        spokenText: r.spoken_text,
        toolsUsed: JSON.parse(String(r.tools_used_json || '[]')),
        createdAt: r.created_at,
      }))
    );
  });

  app.get('/api/ai/voice-preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const row = db.prepare(`SELECT * FROM voice_preferences WHERE user_id = ?`).get(req.user!.id) as
      | Record<string, unknown>
      | undefined;
    res.json({
      language: row?.language || 'auto',
      voiceName: row?.voice_name || 'Kore',
      tone: row?.tone || 'Warm supportive',
      speechSpeed: Number(row?.speech_speed || 1.0),
      autoPlay: Boolean(row?.auto_play),
      textOnlyMode: Boolean(row?.text_only_mode),
    });
  });

  app.put('/api/ai/voice-preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const b = req.body || {};
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO voice_preferences (user_id, language, voice_name, tone, speech_speed, auto_play, text_only_mode, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         language = excluded.language,
         voice_name = excluded.voice_name,
         tone = excluded.tone,
         speech_speed = excluded.speech_speed,
         auto_play = excluded.auto_play,
         text_only_mode = excluded.text_only_mode,
         updated_at = excluded.updated_at`
    ).run(
      req.user!.id,
      ['auto', 'en', 'kn', 'hi'].includes(b.language) ? b.language : 'auto',
      String(b.voiceName || 'Kore'),
      String(b.tone || 'Warm supportive'),
      Math.min(1.5, Math.max(0.7, Number(b.speechSpeed || 1.0))),
      b.autoPlay ? 1 : 0,
      b.textOnlyMode ? 1 : 0,
      now
    );
    res.json({ ok: true });
  });

  app.post('/api/ai/chat', requireAuth, rateLimit('ai-chat', 30, 60_000), async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      message: z.string().trim().min(1).max(4000),
      conversationId: z.string().optional(),
      preferredLanguage: z.enum(['auto', 'en', 'kn', 'hi']).optional(),
      tone: z.string().max(100).optional(),
      voiceMode: z.boolean().optional(),
      spellMode: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid message.' });
      return;
    }

    try {
      const result = await runGeminiCompanionTurn({
        userId: req.user!.id,
        conversationId: parsed.data.conversationId,
        userMessage: parsed.data.message,
        preferredLanguage: parsed.data.preferredLanguage,
        tone: parsed.data.tone,
        voiceMode: parsed.data.voiceMode,
        spellMode: parsed.data.spellMode,
      });
      res.json(result);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Gemini request failed.';
      let msg = raw;
      if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
        msg = 'Gemini AI service is temporarily experiencing high demand. Please retry in a few seconds.';
      } else if (raw.includes('429')) {
        msg = 'Gemini AI rate limit reached temporarily. Please wait a moment and try again.';
      }
      const status = msg.startsWith('GEMINI_NOT_CONFIGURED')
        ? 503
        : msg.startsWith('FORBIDDEN')
          ? 403
          : raw.includes('503') || raw.includes('UNAVAILABLE')
            ? 503
            : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/ai/transcribe', requireAuth, rateLimit('ai-stt', 20, 60_000), async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      audioBase64: z.string().min(10).max(8_000_000),
      mimeType: z.string().max(60).optional().default('audio/webm'),
      hintLanguage: z.enum(['auto', 'en', 'kn', 'hi']).optional().default('auto'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid audio recording payload is required.' });
      return;
    }
    try {
      const result = await transcribeUserAudio(
        parsed.data.audioBase64,
        parsed.data.mimeType,
        parsed.data.hintLanguage
      );
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speech transcription failed.';
      res.status(msg.startsWith('GEMINI_NOT_CONFIGURED') ? 503 : 500).json({ error: msg });
    }
  });

  app.post('/api/ai/tts', requireAuth, rateLimit('ai-tts', 30, 60_000), async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      text: z.string().min(1).max(3000),
      language: z.enum(['en', 'kn', 'hi']).optional().default('en'),
      voiceName: z.string().max(40).optional(),
      tone: z.string().max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid text is required for speech output.' });
      return;
    }
    try {
      const result = await generateNaturalSpeech(parsed.data);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speech generation failed.';
      res.status(msg.startsWith('GEMINI_NOT_CONFIGURED') ? 503 : 500).json({ error: msg });
    }
  });

  // ==================== WATCH & HEALTH MEASUREMENTS ====================
  app.get('/api/watch', requireAuth, (req: AuthenticatedRequest, res) => {
    const device = db
      .prepare(`SELECT * FROM wearable_devices WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`)
      .get(req.user!.id) as Record<string, unknown> | undefined;
    const syncHistory = db
      .prepare(`SELECT * FROM device_sync_history WHERE user_id = ? ORDER BY synced_at DESC LIMIT 15`)
      .all(req.user!.id);

    res.json({
      device: device
        ? {
            id: device.id,
            userId: device.user_id,
            deviceName: device.device_name,
            deviceType: device.device_type,
            connectionStatus: device.connection_status,
            batteryLevel: device.battery_level,
            watchFace: device.watch_face,
            enabledWidgets: JSON.parse(String(device.enabled_widgets_json || '[]')),
            sosShortcutEnabled: Boolean(device.sos_shortcut_enabled),
            notificationsEnabled: Boolean(device.notifications_enabled),
            lastSyncedAt: device.last_synced_at,
          }
        : null,
      syncHistory,
    });
  });

  app.put('/api/watch', requireAuth, (req: AuthenticatedRequest, res) => {
    const b = req.body || {};
    const now = new Date().toISOString();
    const allowedStatuses = new Set([
      'Connected',
      'Connecting',
      'Not Connected',
      'Permission Required',
      'Syncing',
      'Device Error',
    ]);
    const status = allowedStatuses.has(b.connectionStatus) ? b.connectionStatus : 'Not Connected';
    const watchFace = ['Classic Digital', 'Health Monitor', 'Activity Tracker', 'Emergency Watch Face'].includes(b.watchFace)
      ? b.watchFace
      : 'Classic Digital';

    db.prepare(
      `UPDATE wearable_devices SET
        device_name = ?, connection_status = ?, battery_level = ?, watch_face = ?,
        enabled_widgets_json = ?, sos_shortcut_enabled = ?, notifications_enabled = ?,
        last_synced_at = COALESCE(?, last_synced_at), updated_at = ?
       WHERE user_id = ?`
    ).run(
      String(b.deviceName || 'PULSEORA Watch').slice(0, 60),
      status,
      typeof b.batteryLevel === 'number' ? Math.min(100, Math.max(0, b.batteryLevel)) : null,
      watchFace,
      JSON.stringify(Array.isArray(b.enabledWidgets) ? b.enabledWidgets : ['heart_rate', 'spo2', 'steps', 'shakti']),
      b.sosShortcutEnabled === false ? 0 : 1,
      b.notificationsEnabled === false ? 0 : 1,
      b.lastSyncedAt || null,
      now,
      req.user!.id
    );
    res.json({ ok: true });
  });

  app.post('/api/watch/sync', requireAuth, (req: AuthenticatedRequest, res) => {
    const device = db
      .prepare(`SELECT id, connection_status FROM wearable_devices WHERE user_id = ? LIMIT 1`)
      .get(req.user!.id) as { id: string; connection_status: string } | undefined;
    if (!device || device.connection_status !== 'Connected') {
      res.status(400).json({
        error: 'No physical smartwatch connected. Connect a supported Bluetooth GATT device first.',
      });
      return;
    }

    const now = new Date().toISOString();
    const readings = Array.isArray(req.body?.readings) ? req.body.readings : [];
    const insert = db.prepare(
      `INSERT INTO health_measurements (id, user_id, metric_type, value_number, value_text, unit, source, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, 'watch_ble', ?)`
    );

    let inserted = 0;
    db.transaction(() => {
      for (const r of readings) {
        if (!r || typeof r.metricType !== 'string' || typeof r.valueNumber !== 'number') continue;
        insert.run(
          `hm_${crypto.randomUUID()}`,
          req.user!.id,
          r.metricType,
          r.valueNumber,
          String(r.valueNumber),
          String(r.unit || ''),
          now
        );
        inserted += 1;
      }
      db.prepare(`UPDATE wearable_devices SET last_synced_at = ?, updated_at = ? WHERE id = ?`).run(now, now, device.id);
      db.prepare(
        `INSERT INTO device_sync_history (id, user_id, device_id, status, readings_synced, message, synced_at)
         VALUES (?, ?, ?, 'Synced', ?, ?, ?)`
      ).run(
        `syn_${crypto.randomUUID()}`,
        req.user!.id,
        device.id,
        inserted,
        inserted > 0 ? `Synced ${inserted} real sensor reading(s).` : 'Connection verified; no new GATT packets received.',
        now
      );
    })();

    res.json({ ok: true, readingsSynced: inserted, syncedAt: now });
  });

  app.get('/api/health/measurements', requireAuth, (req: AuthenticatedRequest, res) => {
    const metricType = typeof req.query.metricType === 'string' ? req.query.metricType : null;
    const rows = metricType
      ? db
          .prepare(
            `SELECT * FROM health_measurements WHERE user_id = ? AND metric_type = ? ORDER BY recorded_at DESC LIMIT 100`
          )
          .all(req.user!.id, metricType)
      : db
          .prepare(`SELECT * FROM health_measurements WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 200`)
          .all(req.user!.id);

    res.json(
      (rows as Array<Record<string, unknown>>).map((r) => ({
        id: r.id,
        userId: r.user_id,
        metricType: r.metric_type,
        valueNumber: r.value_number,
        valueText: r.value_text,
        unit: r.unit,
        source: r.source,
        recordedAt: r.recorded_at,
      }))
    );
  });

  app.post('/api/health/measurements', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      metricType: z.enum(['heart_rate', 'spo2', 'temperature', 'steps', 'sleep_hours', 'stress', 'blood_pressure']),
      valueNumber: z.number().nullable().optional(),
      valueText: z.string().trim().min(1).max(40),
      unit: z.string().max(20),
      source: z.enum(['watch_ble', 'manual', 'eldercare']).optional().default('manual'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid health measurement input.' });
      return;
    }
    const id = `hm_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO health_measurements (id, user_id, metric_type, value_number, value_text, unit, source, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      parsed.data.metricType,
      parsed.data.valueNumber ?? null,
      parsed.data.valueText,
      parsed.data.unit,
      parsed.data.source,
      now
    );
    res.status(201).json({ id, recordedAt: now });
  });

  // ==================== ELDERCARE MEDICINES ====================
  app.get('/api/medicines/schedules', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM medicine_schedules WHERE user_id = ? ORDER BY schedule_time ASC`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        profileLabel: r.profile_label,
        medicineName: r.medicine_name,
        dosage: r.dosage,
        scheduleTime: r.schedule_time,
        frequency: r.frequency,
        startDate: r.start_date,
        endDate: r.end_date,
        prescribingDoctor: r.prescribing_doctor,
        instructions: r.instructions,
        isActive: Boolean(r.is_active),
        createdAt: r.created_at,
      }))
    );
  });

  app.post('/api/medicines/schedules', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      profileLabel: z.string().trim().min(1).max(60).default('Self'),
      medicineName: z.string().trim().min(1).max(120),
      dosage: z.string().trim().min(1).max(80),
      scheduleTime: z.string().trim().min(1).max(20),
      frequency: z.string().trim().min(1).max(40).default('Daily'),
      startDate: z.string().min(4).max(20),
      endDate: z.string().max(20).optional().default(''),
      prescribingDoctor: z.string().max(100).optional().default(''),
      instructions: z.string().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid medicine schedule.' });
      return;
    }

    const id = `med_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO medicine_schedules (
        id, user_id, profile_label, medicine_name, dosage, schedule_time, frequency,
        start_date, end_date, prescribing_doctor, instructions, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      id,
      req.user!.id,
      parsed.data.profileLabel,
      parsed.data.medicineName,
      parsed.data.dosage,
      parsed.data.scheduleTime,
      parsed.data.frequency,
      parsed.data.startDate,
      parsed.data.endDate,
      parsed.data.prescribingDoctor,
      parsed.data.instructions,
      now
    );
    res.status(201).json({ id, createdAt: now });
  });

  app.delete('/api/medicines/schedules/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const info = db
      .prepare(`DELETE FROM medicine_schedules WHERE id = ? AND user_id = ?`)
      .run(req.params.id, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Medicine schedule not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/medicines/logs', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM medicine_logs WHERE user_id = ? ORDER BY logged_at DESC LIMIT 60`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        scheduleId: r.schedule_id,
        medicineName: r.medicine_name,
        dosage: r.dosage,
        status: r.status,
        loggedAt: r.logged_at,
        note: r.note,
      }))
    );
  });

  app.post('/api/medicines/logs', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      scheduleId: z.string().min(1),
      status: z.enum(['Taken', 'Skipped', 'Missed']),
      note: z.string().max(200).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid medicine log.' });
      return;
    }
    const sched = db
      .prepare(`SELECT id, medicine_name, dosage FROM medicine_schedules WHERE id = ? AND user_id = ?`)
      .get(parsed.data.scheduleId, req.user!.id) as
      | { id: string; medicine_name: string; dosage: string }
      | undefined;
    if (!sched) {
      res.status(404).json({ error: 'Medicine schedule not found.' });
      return;
    }

    const id = `mlg_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO medicine_logs (id, user_id, schedule_id, medicine_name, dosage, status, logged_at, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, sched.id, sched.medicine_name, sched.dosage, parsed.data.status, now, parsed.data.note);

    if (parsed.data.status === 'Missed') {
      createInAppNotification(
        req.user!.id,
        'Medicine',
        `Missed Dose Logged: ${sched.medicine_name}`,
        `Dose (${sched.dosage}) marked missed at ${new Date(now).toLocaleTimeString()}.`,
        'In-App',
        'Delivered In-App'
      );
    }
    res.status(201).json({ id, loggedAt: now });
  });

  // ==================== CYCLESENSE & WOMENCARE ====================
  app.get('/api/cyclesense', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM cycle_records WHERE user_id = ? ORDER BY start_date DESC`)
      .all(req.user!.id) as Array<Record<string, unknown>>;

    const records: CycleRecord[] = rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      startDate: String(r.start_date),
      endDate: r.end_date ? String(r.end_date) : null,
      symptoms: JSON.parse(String(r.symptoms_json || '[]')),
      mood: String(r.mood || ''),
      flowIntensity: (r.flow_intensity as CycleRecord['flowIntensity']) || 'Moderate',
      notes: String(r.notes || ''),
      createdAt: String(r.created_at),
    }));

    res.json({
      records,
      estimate: estimateCycleMetrics(records),
    });
  });

  app.post('/api/cyclesense', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      symptoms: z.array(z.string()).optional().default([]),
      mood: z.string().max(60).optional().default(''),
      flowIntensity: z.enum(['Light', 'Moderate', 'Heavy', 'Spotting']).optional().default('Moderate'),
      notes: z.string().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid period start date (YYYY-MM-DD).' });
      return;
    }

    const id = `cyc_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO cycle_records (id, user_id, start_date, end_date, symptoms_json, mood, flow_intensity, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      parsed.data.startDate,
      parsed.data.endDate ?? null,
      JSON.stringify(parsed.data.symptoms),
      parsed.data.mood,
      parsed.data.flowIntensity,
      parsed.data.notes,
      now
    );
    res.status(201).json({ id, createdAt: now });
  });

  app.delete('/api/cyclesense/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const info = db
      .prepare(`DELETE FROM cycle_records WHERE id = ? AND user_id = ?`)
      .run(req.params.id, req.user!.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Cycle record not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/notes', requireAuth, (req: AuthenticatedRequest, res) => {
    const moduleName = typeof req.query.module === 'string' ? req.query.module : 'womencare';
    const rows = db
      .prepare(`SELECT * FROM user_notes WHERE user_id = ? AND module = ? ORDER BY created_at DESC`)
      .all(req.user!.id, moduleName);
    res.json(rows);
  });

  app.post('/api/notes', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      module: z.string().max(40).default('womencare'),
      title: z.string().trim().min(1).max(120),
      content: z.string().trim().min(1).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Title and note content are required.' });
      return;
    }
    const id = `nte_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO user_notes (id, user_id, module, title, content, is_private, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(id, req.user!.id, parsed.data.module, parsed.data.title, parsed.data.content, now);
    res.status(201).json({ id, createdAt: now });
  });

  app.delete('/api/notes/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`DELETE FROM user_notes WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  // ==================== MINDCARE ====================
  app.get('/api/mindcare/moods', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM mood_records WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 40`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        moodLabel: r.mood_label,
        moodScore: r.mood_score,
        journalTitle: r.journal_title,
        journalEntry: r.journal_entry,
        isPrivate: Boolean(r.is_private),
        recordedAt: r.recorded_at,
      }))
    );
  });

  app.post('/api/mindcare/moods', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      moodLabel: z.string().trim().min(1).max(40),
      moodScore: z.number().int().min(1).max(10),
      journalTitle: z.string().max(120).optional().default(''),
      journalEntry: z.string().max(3000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid mood check-in data is required.' });
      return;
    }
    const id = `md_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO mood_records (id, user_id, mood_label, mood_score, journal_title, journal_entry, is_private, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, req.user!.id, parsed.data.moodLabel, parsed.data.moodScore, parsed.data.journalTitle, parsed.data.journalEntry, now);
    res.status(201).json({ id, recordedAt: now });
  });

  app.delete('/api/mindcare/moods/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`DELETE FROM mood_records WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  // ==================== AI HEALTH REPORTS ====================
  app.get('/api/reports', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM health_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        reportType: r.report_type,
        startDate: r.start_date,
        endDate: r.end_date,
        summaryText: r.summary_text,
        metricsSnapshot: JSON.parse(String(r.metrics_snapshot_json || '{}')),
        createdAt: r.created_at,
      }))
    );
  });

  app.post('/api/reports', requireAuth, async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      reportType: z.enum(['Daily', 'Weekly', 'Monthly', 'Custom']),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid report type and date range.' });
      return;
    }

    const userId = req.user!.id;
    const startIso = `${parsed.data.startDate}T00:00:00.000Z`;
    const endIso = `${parsed.data.endDate}T23:59:59.999Z`;

    const measurements = db
      .prepare(
        `SELECT metric_type, value_number, value_text, unit, source, recorded_at
         FROM health_measurements
         WHERE user_id = ? AND recorded_at >= ? AND recorded_at <= ?
         ORDER BY recorded_at ASC`
      )
      .all(userId, startIso, endIso) as Array<Record<string, unknown>>;

    const medLogs = db
      .prepare(
        `SELECT medicine_name, dosage, status, logged_at FROM medicine_logs
         WHERE user_id = ? AND logged_at >= ? AND logged_at <= ?`
      )
      .all(userId, startIso, endIso) as Array<Record<string, unknown>>;

    const moods = db
      .prepare(
        `SELECT mood_label, mood_score, recorded_at FROM mood_records
         WHERE user_id = ? AND recorded_at >= ? AND recorded_at <= ?`
      )
      .all(userId, startIso, endIso) as Array<Record<string, unknown>>;

    const emergencies = db
      .prepare(
        `SELECT id, status, triggered_at, resolved_at FROM emergency_events
         WHERE user_id = ? AND triggered_at >= ? AND triggered_at <= ?`
      )
      .all(userId, startIso, endIso) as Array<Record<string, unknown>>;

    const syncs = db
      .prepare(
        `SELECT status, readings_synced, synced_at FROM device_sync_history
         WHERE user_id = ? AND synced_at >= ? AND synced_at <= ?`
      )
      .all(userId, startIso, endIso) as Array<Record<string, unknown>>;

    const snapshot = {
      measuredCounts: {
        measurements: measurements.length,
        medicineLogs: medLogs.length,
        moodEntries: moods.length,
        emergencyEvents: emergencies.length,
        deviceSyncs: syncs.length,
      },
      measurements,
      medLogs,
      moods,
      emergencies,
    };

    let summaryText = '';
    const geminiStatus = getGeminiStatus();

    if (geminiStatus.configured) {
      try {
        const aiResult = await runGeminiCompanionTurn({
          userId,
          userMessage: `Generate a non-diagnostic ${parsed.data.reportType} health summary from ${parsed.data.startDate} to ${parsed.data.endDate} using ONLY this exact stored data (do not invent any missing numbers, clearly state which metrics have no recorded data): ${JSON.stringify(snapshot)}`,
          preferredLanguage: 'en',
          voiceMode: false,
        });
        summaryText = aiResult.writtenText;
      } catch (err) {
        summaryText = `AI narrative unavailable (${err instanceof Error ? err.message : 'API error'}). Structured counts from stored records: ${measurements.length} health measurements, ${medLogs.length} medicine logs, ${moods.length} mood entries, ${emergencies.length} emergency events.`;
      }
    } else {
      summaryText = `Structured Summary (${parsed.data.startDate} to ${parsed.data.endDate}): ${measurements.length} stored health measurements, ${medLogs.length} medicine adherence logs, ${moods.length} mood check-ins, and ${emergencies.length} SHAKTI emergency events. Note: Gemini API key is not configured for narrative AI synthesis; only exact stored counts are shown.`;
    }

    const id = `rep_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO health_reports (id, user_id, report_type, start_date, end_date, summary_text, metrics_snapshot_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, userId, parsed.data.reportType, parsed.data.startDate, parsed.data.endDate, summaryText, JSON.stringify(snapshot), now);

    createInAppNotification(
      userId,
      'Reports',
      `${parsed.data.reportType} Health Report Ready`,
      `Compiled from ${measurements.length} stored readings (${parsed.data.startDate} to ${parsed.data.endDate}).`,
      'In-App',
      'Delivered In-App'
    );

    res.status(201).json({
      id,
      userId,
      reportType: parsed.data.reportType,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      summaryText,
      metricsSnapshot: snapshot,
      createdAt: now,
    });
  });

  app.delete('/api/reports/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`DELETE FROM health_reports WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  // ==================== FAMILY CONNECT ====================
  app.get('/api/family', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT fc.*, fp.health_summary, fp.medicine_adherence, fp.emergency_alerts, fp.shared_reports, fp.cycle_data
         FROM family_connections fc
         LEFT JOIN family_permissions fp ON fp.connection_id = fc.id
         WHERE fc.user_id = ? ORDER BY fc.created_at DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        memberName: r.member_name,
        memberEmail: r.member_email,
        relationship: r.relationship,
        status: r.status,
        permissions: {
          healthSummary: Boolean(r.health_summary),
          medicineAdherence: Boolean(r.medicine_adherence),
          emergencyAlerts: Boolean(r.emergency_alerts),
          sharedReports: Boolean(r.shared_reports),
          cycleData: Boolean(r.cycle_data),
        },
        createdAt: r.created_at,
      }))
    );
  });

  app.post('/api/family', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      memberName: z.string().trim().min(2).max(100),
      memberEmail: z.string().email().max(160),
      relationship: z.string().trim().min(1).max(60),
      permissions: z
        .object({
          healthSummary: z.boolean().default(false),
          medicineAdherence: z.boolean().default(false),
          emergencyAlerts: z.boolean().default(true),
          sharedReports: z.boolean().default(false),
          cycleData: z.boolean().default(false),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid family invitation details.' });
      return;
    }

    const id = `fam_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const p = parsed.data.permissions || {
      healthSummary: false,
      medicineAdherence: false,
      emergencyAlerts: true,
      sharedReports: false,
      cycleData: false,
    };

    db.transaction(() => {
      db.prepare(
        `INSERT INTO family_connections (id, user_id, member_name, member_email, relationship, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'Pending', ?)`
      ).run(id, req.user!.id, parsed.data.memberName, parsed.data.memberEmail.toLowerCase(), parsed.data.relationship, now);

      db.prepare(
        `INSERT INTO family_permissions (
          connection_id, user_id, health_summary, medicine_adherence, emergency_alerts, shared_reports, cycle_data, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        req.user!.id,
        p.healthSummary ? 1 : 0,
        p.medicineAdherence ? 1 : 0,
        p.emergencyAlerts ? 1 : 0,
        p.sharedReports ? 1 : 0,
        p.cycleData ? 1 : 0,
        now
      );
    })();

    createInAppNotification(
      req.user!.id,
      'Family',
      `Family Invite Recorded: ${parsed.data.memberName}`,
      `Granular permissions saved with CycleData=${p.cycleData ? 'Allowed' : 'Restricted'}.`,
      'In-App',
      'Delivered In-App'
    );
    res.status(201).json({ id, createdAt: now });
  });

  app.patch('/api/family/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const connId = req.params.id;
    const row = db
      .prepare(`SELECT id FROM family_connections WHERE id = ? AND user_id = ?`)
      .get(connId, req.user!.id);
    if (!row) {
      res.status(404).json({ error: 'Family connection not found.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    if (['Pending', 'Accepted', 'Rejected', 'Revoked'].includes(b.status)) {
      db.prepare(`UPDATE family_connections SET status = ? WHERE id = ? AND user_id = ?`).run(
        b.status,
        connId,
        req.user!.id
      );
    }
    if (b.permissions) {
      db.prepare(
        `UPDATE family_permissions SET
          health_summary = ?, medicine_adherence = ?, emergency_alerts = ?, shared_reports = ?, cycle_data = ?, updated_at = ?
         WHERE connection_id = ? AND user_id = ?`
      ).run(
        b.permissions.healthSummary ? 1 : 0,
        b.permissions.medicineAdherence ? 1 : 0,
        b.permissions.emergencyAlerts ? 1 : 0,
        b.permissions.sharedReports ? 1 : 0,
        b.permissions.cycleData ? 1 : 0,
        now,
        connId,
        req.user!.id
      );
    }
    res.json({ ok: true });
  });

  app.delete('/api/family/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`DELETE FROM family_connections WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  // ==================== DOCTOR CONNECT ====================
  app.get('/api/doctors', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM doctor_connections WHERE user_id = ? ORDER BY created_at DESC`)
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        doctorName: r.doctor_name,
        specialty: r.specialty,
        clinicName: r.clinic_name,
        registrationNumber: r.registration_number,
        verificationStatus: r.verification_status,
        consentStatus: r.consent_status,
        sharedReportIds: JSON.parse(String(r.shared_report_ids_json || '[]')),
        doctorNotes: r.doctor_notes,
        nextAppointmentAt: r.next_appointment_at,
        createdAt: r.created_at,
      }))
    );
  });

  app.post('/api/doctors', requireAuth, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      doctorName: z.string().trim().min(2).max(100),
      specialty: z.string().trim().min(2).max(80),
      clinicName: z.string().max(120).optional().default(''),
      registrationNumber: z.string().max(60).optional().default(''),
      nextAppointmentAt: z.string().max(40).nullable().optional(),
      consentGranted: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid doctor connection request.' });
      return;
    }

    const id = `doc_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    // Never fabricate verification; user-entered doctor profiles are explicitly 'User-Provided' / 'Unverified'
    const verificationStatus = parsed.data.registrationNumber.trim() ? 'User-Provided' : 'Unverified';
    const consentStatus = parsed.data.consentGranted ? 'Granted' : 'Pending';

    db.prepare(
      `INSERT INTO doctor_connections (
        id, user_id, doctor_name, specialty, clinic_name, registration_number,
        verification_status, consent_status, next_appointment_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      parsed.data.doctorName,
      parsed.data.specialty,
      parsed.data.clinicName,
      parsed.data.registrationNumber,
      verificationStatus,
      consentStatus,
      parsed.data.nextAppointmentAt ?? null,
      now
    );

    createInAppNotification(
      req.user!.id,
      'Doctor',
      `Doctor Connection Added: ${parsed.data.doctorName}`,
      `Consent status: ${consentStatus}. Verification status: ${verificationStatus}.`,
      'In-App',
      'Delivered In-App'
    );
    res.status(201).json({ id, createdAt: now });
  });

  app.patch('/api/doctors/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const docId = req.params.id;
    const row = db
      .prepare(`SELECT * FROM doctor_connections WHERE id = ? AND user_id = ?`)
      .get(docId, req.user!.id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Doctor connection not found.' });
      return;
    }

    const b = req.body || {};
    const consentStatus = ['Pending', 'Granted', 'Revoked'].includes(b.consentStatus)
      ? b.consentStatus
      : row.consent_status;
    const sharedReportIds = Array.isArray(b.sharedReportIds)
      ? JSON.stringify(b.sharedReportIds)
      : row.shared_report_ids_json;
    const doctorNotes = typeof b.doctorNotes === 'string' ? b.doctorNotes.slice(0, 1000) : row.doctor_notes;
    const nextAppointmentAt =
      b.nextAppointmentAt !== undefined ? b.nextAppointmentAt : row.next_appointment_at;

    db.prepare(
      `UPDATE doctor_connections SET
        consent_status = ?, shared_report_ids_json = ?, doctor_notes = ?, next_appointment_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(consentStatus, sharedReportIds, doctorNotes, nextAppointmentAt, docId, req.user!.id);

    res.json({ ok: true });
  });

  app.delete('/api/doctors/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`DELETE FROM doctor_connections WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  // ==================== NOTIFICATIONS ====================
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`)
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json(
      rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        category: r.category,
        title: r.title,
        message: r.message,
        deliveryChannel: r.delivery_channel,
        deliveryStatus: r.delivery_status,
        isRead: Boolean(r.is_read),
        createdAt: r.created_at,
      }))
    );
  });

  app.post('/api/notifications/mark-all-read', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
    res.json({ ok: true });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?`).run(
      req.body?.isRead === false ? 0 : 1,
      req.params.id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  app.delete('/api/notifications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`DELETE FROM notifications WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });
}
