import crypto from 'node:crypto';
import { GoogleGenAI, Type, type FunctionDeclaration, type Content } from '@google/genai';
import { db } from '../db.ts';
import {
  detectLanguageFromText,
  normalizeForSpeech,
  type DetectedLang,
} from '../../src/lib/speechNormalization.ts';
import { estimateCycleMetrics } from '../../src/lib/emergencyUtils.ts';
import type { CycleRecord } from '../../src/lib/types.ts';

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

export function getGeminiModelName(): string {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  const banned = new Set([
    'gemini-1.5-flash',
    'gemini-1.5-pro',
    'gemini-pro',
    'gemini-2.0-flash',
    'gemini-2.0-pro',
    'gemini-2.0-flash-thinking',
  ]);
  if (!configured || banned.has(configured)) {
    return 'gemini-4-hydrogen';
  }
  return configured;
}

let cachedKey = '';
let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

function getClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI } | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (!cachedAi || !cachedTtsAi || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return { ai: cachedAi, ttsAi: cachedTtsAi };
}

export function getGeminiStatus(): {
  configured: boolean;
  model: string;
  status: 'Connected' | 'Not Configured' | 'API Error';
} {
  const configured = Boolean(getGeminiApiKey());
  return {
    configured,
    model: getGeminiModelName(),
    status: configured ? 'Connected' : 'Not Configured',
  };
}

const HEALTH_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'getUserProfile',
    description: 'Retrieve the authenticated user profile details (name, language, blood group, allergies, medical conditions).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getHealthSummary',
    description: 'Retrieve latest available health measurements across heart rate, SpO2, temperature, steps, sleep, and stress.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getHeartRateHistory',
    description: 'Retrieve recent recorded heart rate readings for the authenticated user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Number of records to return (max 20).' },
      },
    },
  },
  {
    name: 'getSpO2History',
    description: 'Retrieve recent blood oxygen saturation (SpO2) readings for the authenticated user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Number of records to return (max 20).' },
      },
    },
  },
  {
    name: 'getTemperatureHistory',
    description: 'Retrieve recent body temperature readings for the authenticated user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Number of records to return (max 20).' },
      },
    },
  },
  {
    name: 'getActivitySummary',
    description: 'Retrieve recorded daily step counts and activity logs.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getSleepSummary',
    description: 'Retrieve recorded sleep duration measurements.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getMedicineSchedule',
    description: 'Retrieve active medicine schedules entered by the user or authorized caregiver.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getMedicineHistory',
    description: 'Retrieve recent taken, skipped, and missed medicine logs.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getCycleSenseSummary',
    description: 'Retrieve CycleSense menstrual cycle history and estimated next window.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getMoodHistory',
    description: 'Retrieve MindCare mood check-in history (excluding private journal text unless summary requested).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getSmartwatchStatus',
    description: 'Retrieve PULSEORA WATCH connection status, battery level, and last sync timestamp.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getEmergencyStatus',
    description: 'Retrieve current SHAKTI emergency status, active SOS events, and trusted contact count.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'getNotifications',
    description: 'Retrieve recent in-app notifications and unread count.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'generateHealthReport',
    description: 'Compile a summary snapshot of stored health records over a specified number of days.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.INTEGER, description: 'Lookback window in days (e.g. 7 or 30).' },
      },
    },
  },
  {
    name: 'createWellnessReminder',
    description: 'Create an in-app wellness reminder notification for hydration, breathing, or rest.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short reminder title.' },
        message: { type: Type.STRING, description: 'Reminder detail.' },
      },
      required: ['title', 'message'],
    },
  },
  {
    name: 'createMedicineReminder',
    description: 'Create an in-app medicine reminder notification based strictly on an existing medicine schedule without changing dosage.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        medicineName: { type: Type.STRING, description: 'Name of existing medicine.' },
        reminderNote: { type: Type.STRING, description: 'Short reminder text.' },
      },
      required: ['medicineName', 'reminderNote'],
    },
  },
  {
    name: 'translateText',
    description: 'Prepare text translation metadata between English, Kannada, Hindi, or Tulu.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING, description: 'Source text to translate.' },
        targetLanguage: { type: Type.STRING, description: 'Target language name (Kannada, English, Hindi, Tulu).' },
      },
      required: ['text', 'targetLanguage'],
    },
  },
];

function executeAuthorizedTool(
  userId: string,
  toolName: string,
  args: Record<string, unknown>
): Record<string, unknown> {
  const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));

  switch (toolName) {
    case 'getUserProfile': {
      const user = db
        .prepare(`SELECT id, full_name, email, role FROM users WHERE id = ?`)
        .get(userId) as Record<string, unknown> | undefined;
      const profile = db
        .prepare(
          `SELECT date_of_birth, gender, blood_group, allergies, medical_conditions, preferred_language
           FROM profiles WHERE user_id = ?`
        )
        .get(userId) as Record<string, unknown> | undefined;
      return { user: user || null, profile: profile || null };
    }

    case 'getHealthSummary': {
      const types = ['heart_rate', 'spo2', 'temperature', 'steps', 'sleep_hours', 'stress', 'blood_pressure'];
      const latest: Record<string, unknown> = {};
      for (const t of types) {
        const row = db
          .prepare(
            `SELECT metric_type, value_number, value_text, unit, source, recorded_at
             FROM health_measurements
             WHERE user_id = ? AND metric_type = ?
             ORDER BY recorded_at DESC LIMIT 1`
          )
          .get(userId, t);
        latest[t] = row || null;
      }
      return {
        latestReadings: latest,
        note: 'Only actual recorded measurements are shown. Null means no reading recorded yet.',
      };
    }

    case 'getHeartRateHistory': {
      const rows = db
        .prepare(
          `SELECT value_number, unit, source, recorded_at FROM health_measurements
           WHERE user_id = ? AND metric_type = 'heart_rate' ORDER BY recorded_at DESC LIMIT ?`
        )
        .all(userId, limit);
      return { count: rows.length, readings: rows };
    }

    case 'getSpO2History': {
      const rows = db
        .prepare(
          `SELECT value_number, unit, source, recorded_at FROM health_measurements
           WHERE user_id = ? AND metric_type = 'spo2' ORDER BY recorded_at DESC LIMIT ?`
        )
        .all(userId, limit);
      return { count: rows.length, readings: rows };
    }

    case 'getTemperatureHistory': {
      const rows = db
        .prepare(
          `SELECT value_number, unit, source, recorded_at FROM health_measurements
           WHERE user_id = ? AND metric_type = 'temperature' ORDER BY recorded_at DESC LIMIT ?`
        )
        .all(userId, limit);
      return { count: rows.length, readings: rows };
    }

    case 'getActivitySummary': {
      const rows = db
        .prepare(
          `SELECT value_number, unit, source, recorded_at FROM health_measurements
           WHERE user_id = ? AND metric_type = 'steps' ORDER BY recorded_at DESC LIMIT 14`
        )
        .all(userId);
      return { count: rows.length, stepsRecords: rows };
    }

    case 'getSleepSummary': {
      const rows = db
        .prepare(
          `SELECT value_number, unit, source, recorded_at FROM health_measurements
           WHERE user_id = ? AND metric_type = 'sleep_hours' ORDER BY recorded_at DESC LIMIT 14`
        )
        .all(userId);
      return { count: rows.length, sleepRecords: rows };
    }

    case 'getMedicineSchedule': {
      const rows = db
        .prepare(
          `SELECT id, profile_label, medicine_name, dosage, schedule_time, frequency, prescribing_doctor, instructions, is_active
           FROM medicine_schedules WHERE user_id = ? AND is_active = 1 ORDER BY schedule_time ASC`
        )
        .all(userId);
      return { count: rows.length, schedules: rows };
    }

    case 'getMedicineHistory': {
      const rows = db
        .prepare(
          `SELECT medicine_name, dosage, status, logged_at, note
           FROM medicine_logs WHERE user_id = ? ORDER BY logged_at DESC LIMIT 20`
        )
        .all(userId);
      return { count: rows.length, logs: rows };
    }

    case 'getCycleSenseSummary': {
      const rawRows = db
        .prepare(
          `SELECT id, user_id, start_date, end_date, symptoms_json, mood, flow_intensity, notes, created_at
           FROM cycle_records WHERE user_id = ? ORDER BY start_date DESC LIMIT 12`
        )
        .all(userId) as Array<{
          id: string;
          user_id: string;
          start_date: string;
          end_date: string | null;
          symptoms_json: string;
          mood: string;
          flow_intensity: CycleRecord['flowIntensity'];
          notes: string;
          created_at: string;
        }>;
      const mapped: CycleRecord[] = rawRows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        startDate: r.start_date,
        endDate: r.end_date,
        symptoms: JSON.parse(r.symptoms_json || '[]'),
        mood: r.mood,
        flowIntensity: r.flow_intensity,
        notes: r.notes,
        createdAt: r.created_at,
      }));
      return {
        recordCount: mapped.length,
        estimate: estimateCycleMetrics(mapped),
        latestRecords: mapped.slice(0, 3).map((r) => ({
          startDate: r.startDate,
          endDate: r.endDate,
          flowIntensity: r.flowIntensity,
          symptoms: r.symptoms,
        })),
      };
    }

    case 'getMoodHistory': {
      const rows = db
        .prepare(
          `SELECT mood_label, mood_score, recorded_at FROM mood_records
           WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 14`
        )
        .all(userId);
      return { count: rows.length, moodCheckIns: rows };
    }

    case 'getSmartwatchStatus': {
      const device = db
        .prepare(
          `SELECT device_name, device_type, connection_status, battery_level, watch_face, last_synced_at
           FROM wearable_devices WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1`
        )
        .get(userId);
      return {
        device: device || {
          connection_status: 'Not Connected',
          message: 'No smartwatch connected. Connect a supported device to view live health readings.',
        },
      };
    }

    case 'getEmergencyStatus': {
      const activeEvents = db
        .prepare(
          `SELECT id, source_module, status, location_available, maps_url, triggered_at
           FROM emergency_events WHERE user_id = ? AND status = 'Active' ORDER BY triggered_at DESC`
        )
        .all(userId);
      const trustedCount = db
        .prepare(`SELECT COUNT(*) AS cnt FROM trusted_contacts WHERE user_id = ? AND is_active = 1`)
        .get(userId) as { cnt: number };
      return {
        activeEmergencies: activeEvents,
        activeTrustedContactsCount: trustedCount.cnt,
      };
    }

    case 'getNotifications': {
      const items = db
        .prepare(
          `SELECT category, title, message, delivery_channel, delivery_status, is_read, created_at
           FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`
        )
        .all(userId);
      return { count: items.length, notifications: items };
    }

    case 'generateHealthReport': {
      const days = Math.min(90, Math.max(1, Number(args.days) || 7));
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      const measurements = db
        .prepare(
          `SELECT metric_type, COUNT(*) AS count, AVG(value_number) AS avg_val, MIN(value_number) AS min_val, MAX(value_number) AS max_val
           FROM health_measurements WHERE user_id = ? AND recorded_at >= ? GROUP BY metric_type`
        )
        .all(userId, since);
      const medStats = db
        .prepare(
          `SELECT status, COUNT(*) AS count FROM medicine_logs WHERE user_id = ? AND logged_at >= ? GROUP BY status`
        )
        .all(userId, since);
      return {
        windowDays: days,
        measurementsSummary: measurements,
        medicineAdherenceSummary: medStats,
        note: 'Report uses only actual stored user records; missing metrics are omitted.',
      };
    }

    case 'createWellnessReminder': {
      const title = String(args.title || 'Wellness Reminder').slice(0, 100);
      const message = String(args.message || 'Take a moment for hydration and calm breathing.').slice(0, 300);
      const now = new Date().toISOString();
      const id = `ntf_${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO notifications (id, user_id, category, title, message, delivery_channel, delivery_status, is_read, created_at)
         VALUES (?, ?, 'Wellness', ?, ?, 'In-App', 'Delivered In-App', 0, ?)`
      ).run(id, userId, title, message, now);
      return { created: true, notificationId: id, title, message };
    }

    case 'createMedicineReminder': {
      const medName = String(args.medicineName || '').trim();
      const existing = db
        .prepare(`SELECT id, medicine_name, dosage FROM medicine_schedules WHERE user_id = ? AND LOWER(medicine_name) = LOWER(?)`)
        .get(userId, medName) as { id: string; medicine_name: string; dosage: string } | undefined;

      if (!existing) {
        return {
          created: false,
          reason: 'No matching medicine schedule found. Add the prescribed medicine in ElderCare first; the assistant never invents medicine dosages.',
        };
      }
      const now = new Date().toISOString();
      const id = `ntf_${crypto.randomUUID()}`;
      const note = String(args.reminderNote || `Scheduled reminder for ${existing.medicine_name} (${existing.dosage})`).slice(0, 300);
      db.prepare(
        `INSERT INTO notifications (id, user_id, category, title, message, delivery_channel, delivery_status, is_read, created_at)
         VALUES (?, ?, 'Medicine', ?, ?, 'In-App', 'Delivered In-App', 0, ?)`
      ).run(id, userId, `Medicine Reminder: ${existing.medicine_name}`, note, now);
      return { created: true, notificationId: id, medicineName: existing.medicine_name, dosage: existing.dosage };
    }

    case 'translateText': {
      return {
        sourceText: String(args.text || ''),
        targetLanguage: String(args.targetLanguage || 'English'),
        instruction: 'Translate accurately and naturally into the requested target language.',
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}

export interface ChatTurnInput {
  userId: string;
  conversationId?: string;
  userMessage: string;
  preferredLanguage?: 'auto' | 'en' | 'kn' | 'hi';
  tone?: string;
  voiceMode?: boolean;
  spellMode?: boolean;
}

export interface ChatTurnResult {
  conversationId: string;
  language: DetectedLang;
  writtenText: string;
  spokenText: string;
  toolsUsed: string[];
  model: string;
}

export async function runGeminiCompanionTurn(input: ChatTurnInput): Promise<ChatTurnResult> {
  const clients = getClients();
  if (!clients) {
    throw new Error('GEMINI_NOT_CONFIGURED: Set GEMINI_API_KEY in server secrets to enable PULSEORA AI Companion.');
  }

  const detectedLang: DetectedLang =
    input.preferredLanguage && input.preferredLanguage !== 'auto'
      ? input.preferredLanguage
      : detectLanguageFromText(input.userMessage);

  const langLabel =
    detectedLang === 'kn' ? 'Kannada (ಕನ್ನಡ)' : detectedLang === 'hi' ? 'Hindi (हिन्दी)' : 'English';

  const now = new Date().toISOString();
  let conversationId = input.conversationId;
  if (!conversationId) {
    conversationId = `conv_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO ai_conversations (id, user_id, title, language, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(conversationId, input.userId, input.userMessage.slice(0, 60), detectedLang, now, now);
  } else {
    const owned = db
      .prepare(`SELECT id FROM ai_conversations WHERE id = ? AND user_id = ?`)
      .get(conversationId, input.userId);
    if (!owned) {
      throw new Error('FORBIDDEN: Conversation does not belong to authenticated user.');
    }
    db.prepare(`UPDATE ai_conversations SET updated_at = ? WHERE id = ?`).run(now, conversationId);
  }

  // Load recent conversation history for context-aware follow-up
  const priorRows = db
    .prepare(
      `SELECT role, written_text FROM ai_messages
       WHERE conversation_id = ? AND user_id = ?
       ORDER BY created_at ASC LIMIT 12`
    )
    .all(conversationId, input.userId) as Array<{ role: 'user' | 'assistant'; written_text: string }>;

  const contents: Content[] = priorRows.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.written_text }],
  }));
  contents.push({ role: 'user', parts: [{ text: input.userMessage }] });

  const toneInstruction = input.tone || 'Warm supportive, calm, and clear healthcare assistant';
  const lengthRule = input.voiceMode
    ? 'Keep responses concise and natural for voice playback (2-4 clear sentences unless detailed instructions are needed).'
    : 'Provide clear, well-structured helpful explanations.';

  const systemInstruction = [
    'You are the PULSEORA AI Companion, a helpful, trustworthy personal healthcare and safety assistant.',
    `Reply strictly in ${langLabel} unless the user explicitly asks to translate into another language.`,
    `Tone: ${toneInstruction}. Do not add fake human emotions or claim to be human. Do not repeatedly greet the user in every reply.`,
    lengthRule,
    'Healthcare Safety Rules:',
    '- You are an AI assistant, NOT a doctor. Never make unsupported medical diagnoses or invent prescriptions/dosages.',
    '- When asked about the user’s own health data, medicines, smartwatch, cycle, mood, or emergencies, ALWAYS call the authorized tools first rather than guessing.',
    '- Never fabricate measurements or claim data exists when a tool returns empty/null.',
    '- For potentially life-threatening symptoms (chest pain, difficulty breathing, severe bleeding, unconsciousness, stroke signs), immediately advise contacting local emergency medical services and using SHAKTI SOS if appropriate.',
    '- Require explicit user confirmation before sending external messages or modifying important settings.',
  ].join('\n');

  const primaryModel = getGeminiModelName();
  const fallbackModel = 'gemini-3.1-flash-lite';
  let activeModel = primaryModel;
  const toolsUsed: string[] = [];

  async function callGenerateWithResilience(currContents: Content[]) {
    const modelsToTry = activeModel === fallbackModel ? [fallbackModel] : [activeModel, fallbackModel];

    let lastErr: unknown;
    for (const candidateModel of modelsToTry) {
      const timeoutMs = candidateModel === fallbackModel ? 25000 : 12000;
      try {
        const res = await Promise.race([
          clients!.ai.models.generateContent({
            model: candidateModel,
            contents: currContents,
            config: {
              systemInstruction,
              tools: [{ functionDeclarations: HEALTH_TOOL_DECLARATIONS }],
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('503_TIMEOUT: Upstream Gemini model timed out')), timeoutMs)
          ),
        ]);
        activeModel = candidateModel;
        return res;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient =
          msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429') || msg.includes('TIMEOUT');
        if (!isTransient) throw err;
      }
    }
    throw lastErr;
  }

  let response = await callGenerateWithResilience(contents);

  // Execute tool calling loop (up to 4 hops)
  let hops = 0;
  while (response.functionCalls && response.functionCalls.length > 0 && hops < 4) {
    hops += 1;
    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const functionResponses = response.functionCalls.map((fc) => {
      const toolName = fc.name || 'unknown';
      toolsUsed.push(toolName);
      const result = executeAuthorizedTool(
        input.userId,
        toolName,
        (fc.args as Record<string, unknown>) || {}
      );
      return {
        functionResponse: {
          id: fc.id,
          name: toolName,
          response: result,
        },
      };
    });

    contents.push({
      role: 'user',
      parts: functionResponses,
    });

    response = await callGenerateWithResilience(contents);
  }

  const model = activeModel;
  const writtenText = (response.text || '').trim() || 'I could not generate a response for that request. Please try rephrasing.';
  const replyLang = detectLanguageFromText(writtenText) || detectedLang;
  const spokenText = normalizeForSpeech(writtenText, {
    language: replyLang,
    spellMode: input.spellMode,
  });

  // Persist user & assistant messages
  const userMsgId = `msg_${crypto.randomUUID()}`;
  const aiMsgId = `msg_${crypto.randomUUID()}`;
  const t1 = new Date().toISOString();
  const t2 = new Date(Date.now() + 1).toISOString();

  db.prepare(
    `INSERT INTO ai_messages (id, conversation_id, user_id, role, language, written_text, spoken_text, tools_used_json, created_at)
     VALUES (?, ?, ?, 'user', ?, ?, '', '[]', ?)`
  ).run(userMsgId, conversationId, input.userId, detectedLang, input.userMessage, t1);

  db.prepare(
    `INSERT INTO ai_messages (id, conversation_id, user_id, role, language, written_text, spoken_text, tools_used_json, created_at)
     VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?)`
  ).run(aiMsgId, conversationId, input.userId, replyLang, writtenText, spokenText, JSON.stringify(toolsUsed), t2);

  return {
    conversationId,
    language: replyLang,
    writtenText,
    spokenText,
    toolsUsed,
    model,
  };
}

export async function transcribeUserAudio(
  audioBase64: string,
  mimeType: string,
  hintLanguage: string = 'auto'
): Promise<{ transcript: string; detectedLanguage: DetectedLang }> {
  const clients = getClients();
  if (!clients) {
    throw new Error('GEMINI_NOT_CONFIGURED: Set GEMINI_API_KEY to use server-side speech transcription.');
  }

  const hintText =
    hintLanguage === 'kn'
      ? 'The speaker is likely speaking Kannada. Transcribe accurately in Kannada script.'
      : hintLanguage === 'hi'
        ? 'The speaker is likely speaking Hindi. Transcribe accurately in Devanagari script.'
        : 'Transcribe this audio accurately in its original spoken language (Kannada, Hindi, or English). Return only the exact transcript text without commentary.';

  const response = await clients.ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'audio/webm',
            data: audioBase64,
          },
        },
        { text: hintText },
      ],
    },
  });

  const transcript = (response.text || '').trim();
  const detectedLanguage = detectLanguageFromText(transcript);
  return { transcript, detectedLanguage };
}

export async function generateNaturalSpeech(input: {
  text: string;
  language: DetectedLang;
  voiceName?: string;
  tone?: string;
}): Promise<{ audioBase64: string; mimeType: string; normalizedText: string }> {
  const clients = getClients();
  if (!clients) {
    throw new Error('GEMINI_NOT_CONFIGURED: Set GEMINI_API_KEY to use Gemini natural text-to-speech.');
  }

  const normalizedText = normalizeForSpeech(input.text, { language: input.language });
  if (!normalizedText) {
    throw new Error('EMPTY_TEXT: Nothing to synthesize.');
  }

  const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
  const voiceName = allowedVoices.has(input.voiceName || '') ? input.voiceName! : 'Kore';

  const langHint =
    input.language === 'kn'
      ? 'Speak clearly in natural Kannada.'
      : input.language === 'hi'
        ? 'Speak clearly in natural Hindi.'
        : 'Speak clearly in natural English.';

  const response = await clients.ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: normalizedText,
            speechMetadata: {
              style: `${input.tone || 'Warm, calm, supportive healthcare assistant'}. ${langHint}`,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('TTS_EMPTY_AUDIO: Voice provider did not return audio data.');
  }

  return {
    audioBase64: base64Audio,
    mimeType: 'audio/wav',
    normalizedText,
  };
}
