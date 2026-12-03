import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'pulseora.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'patient',
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY,
      phone TEXT NOT NULL DEFAULT '',
      date_of_birth TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT '',
      allergies TEXT NOT NULL DEFAULT '',
      medical_conditions TEXT NOT NULL DEFAULT '',
      emergency_notes TEXT NOT NULL DEFAULT '',
      preferred_language TEXT NOT NULL DEFAULT 'en',
      theme TEXT NOT NULL DEFAULT 'light',
      accessibility_large_text INTEGER NOT NULL DEFAULT 0,
      accessibility_high_contrast INTEGER NOT NULL DEFAULT 0,
      sos_countdown_seconds INTEGER NOT NULL DEFAULT 5,
      photo_data_url TEXT NOT NULL DEFAULT '',
      notification_preferences_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trusted_contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      country_code TEXT NOT NULL,
      mobile_number TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL DEFAULT '',
      relationship TEXT NOT NULL,
      priority_order INTEGER NOT NULL DEFAULT 1,
      preferred_method TEXT NOT NULL DEFAULT 'Both',
      is_active INTEGER NOT NULL DEFAULT 1,
      verified INTEGER NOT NULL DEFAULT 0,
      consent_given INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS emergency_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      idempotency_key TEXT,
      source_module TEXT NOT NULL DEFAULT 'SHAKTI',
      status TEXT NOT NULL DEFAULT 'Active',
      initial_latitude REAL,
      initial_longitude REAL,
      location_available INTEGER NOT NULL DEFAULT 0,
      maps_url TEXT,
      triggered_at TEXT NOT NULL,
      resolved_at TEXT,
      resolution_note TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS location_sharing_sessions (
      id TEXT PRIMARY KEY,
      emergency_id TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_latitude REAL,
      last_longitude REAL,
      last_accuracy_meters REAL,
      last_updated_at TEXT,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      FOREIGN KEY (emergency_id) REFERENCES emergency_events(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS location_sharing_tokens (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      emergency_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      raw_token_preview TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES location_sharing_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (emergency_id) REFERENCES emergency_events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS emergency_locations (
      id TEXT PRIMARY KEY,
      emergency_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracy_meters REAL,
      captured_at TEXT NOT NULL,
      FOREIGN KEY (emergency_id) REFERENCES emergency_events(id) ON DELETE CASCADE,
      FOREIGN KEY (session_id) REFERENCES location_sharing_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sms_logs (
      id TEXT PRIMARY KEY,
      emergency_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      contact_id TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_message_id TEXT,
      provider_response_json TEXT,
      status TEXT NOT NULL,
      error_message TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (emergency_id) REFERENCES emergency_events(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS whatsapp_logs (
      id TEXT PRIMARY KEY,
      emergency_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      contact_id TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      recipient_phone TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_message_id TEXT,
      provider_response_json TEXT,
      status TEXT NOT NULL,
      error_message TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (emergency_id) REFERENCES emergency_events(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS provider_delivery_receipts (
      id TEXT PRIMARY KEY,
      channel TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_message_id TEXT NOT NULL,
      status TEXT NOT NULL,
      raw_payload_json TEXT NOT NULL,
      received_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS safe_passage_journeys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      destination TEXT NOT NULL,
      expected_arrival_at TEXT NOT NULL,
      share_with_contacts INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Active',
      notes TEXT NOT NULL DEFAULT '',
      started_at TEXT NOT NULL,
      checked_in_at TEXT,
      escalated_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS medicine_schedules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      profile_label TEXT NOT NULL DEFAULT 'Self',
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      schedule_time TEXT NOT NULL,
      frequency TEXT NOT NULL DEFAULT 'Daily',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL DEFAULT '',
      prescribing_doctor TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS medicine_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      schedule_id TEXT NOT NULL,
      medicine_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      status TEXT NOT NULL,
      logged_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (schedule_id) REFERENCES medicine_schedules(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS health_measurements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      metric_type TEXT NOT NULL,
      value_number REAL,
      value_text TEXT NOT NULL,
      unit TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wearable_devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      device_name TEXT NOT NULL,
      device_type TEXT NOT NULL DEFAULT 'BLE Smartwatch',
      connection_status TEXT NOT NULL DEFAULT 'Not Connected',
      battery_level INTEGER,
      watch_face TEXT NOT NULL DEFAULT 'Classic Digital',
      enabled_widgets_json TEXT NOT NULL DEFAULT '["heart_rate","spo2","steps","shakti"]',
      sos_shortcut_enabled INTEGER NOT NULL DEFAULT 1,
      notifications_enabled INTEGER NOT NULL DEFAULT 1,
      last_synced_at TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS device_sync_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      status TEXT NOT NULL,
      readings_synced INTEGER NOT NULL DEFAULT 0,
      message TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'auto',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      written_text TEXT NOT NULL,
      spoken_text TEXT NOT NULL DEFAULT '',
      tools_used_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS voice_preferences (
      user_id TEXT PRIMARY KEY,
      language TEXT NOT NULL DEFAULT 'auto',
      voice_name TEXT NOT NULL DEFAULT 'Kore',
      tone TEXT NOT NULL DEFAULT 'Warm supportive',
      speech_speed REAL NOT NULL DEFAULT 1.0,
      auto_play INTEGER NOT NULL DEFAULT 0,
      text_only_mode INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cycle_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      symptoms_json TEXT NOT NULL DEFAULT '[]',
      mood TEXT NOT NULL DEFAULT '',
      flow_intensity TEXT NOT NULL DEFAULT 'Moderate',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS mood_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      mood_label TEXT NOT NULL,
      mood_score INTEGER NOT NULL,
      journal_title TEXT NOT NULL DEFAULT '',
      journal_entry TEXT NOT NULL DEFAULT '',
      is_private INTEGER NOT NULL DEFAULT 1,
      recorded_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      module TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      is_private INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_connections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      member_name TEXT NOT NULL,
      member_email TEXT NOT NULL,
      relationship TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_permissions (
      connection_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      health_summary INTEGER NOT NULL DEFAULT 0,
      medicine_adherence INTEGER NOT NULL DEFAULT 0,
      emergency_alerts INTEGER NOT NULL DEFAULT 1,
      shared_reports INTEGER NOT NULL DEFAULT 0,
      cycle_data INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (connection_id) REFERENCES family_connections(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS doctor_connections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      doctor_name TEXT NOT NULL,
      specialty TEXT NOT NULL,
      clinic_name TEXT NOT NULL DEFAULT '',
      registration_number TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'User-Provided',
      consent_status TEXT NOT NULL DEFAULT 'Pending',
      shared_report_ids_json TEXT NOT NULL DEFAULT '[]',
      doctor_notes TEXT NOT NULL DEFAULT '',
      next_appointment_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS health_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      report_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      summary_text TEXT NOT NULL,
      metrics_snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      delivery_channel TEXT NOT NULL DEFAULT 'In-App',
      delivery_status TEXT NOT NULL DEFAULT 'Delivered In-App',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_trusted_contacts_user ON trusted_contacts(user_id, priority_order);
    CREATE INDEX IF NOT EXISTS idx_emergency_events_user ON emergency_events(user_id, triggered_at DESC);
    CREATE INDEX IF NOT EXISTS idx_emergency_locations_event ON emergency_locations(emergency_id, captured_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sms_logs_event ON sms_logs(emergency_id);
    CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_event ON whatsapp_logs(emergency_id);
    CREATE INDEX IF NOT EXISTS idx_medicine_schedules_user ON medicine_schedules(user_id);
    CREATE INDEX IF NOT EXISTS idx_health_measurements_user ON health_measurements(user_id, metric_type, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cycle_records_user ON cycle_records(user_id, start_date DESC);
    CREATE INDEX IF NOT EXISTS idx_mood_records_user ON mood_records(user_id, recorded_at DESC);
  `);
}
