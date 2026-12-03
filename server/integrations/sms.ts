import crypto from 'node:crypto';
import { db } from '../db.ts';
import type { DeliveryStatus } from '../../src/lib/types.ts';

export interface SmsConfigStatus {
  configured: boolean;
  provider: string | null;
  status: DeliveryStatus;
  details: string;
}

export function getSmsConfigStatus(): SmsConfigStatus {
  const provider = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
  const apiKey = (process.env.SMS_API_KEY || '').trim();
  const authToken = (process.env.SMS_AUTH_TOKEN || '').trim();
  const senderId = (process.env.SMS_SENDER_ID || '').trim();

  if (!provider || !apiKey) {
    return {
      configured: false,
      provider: provider || null,
      status: 'Not Configured',
      details: 'SMS provider credentials (SMS_PROVIDER, SMS_API_KEY) are not configured on the server.',
    };
  }

  if (provider === 'twilio' && (!authToken || !senderId)) {
    return {
      configured: false,
      provider: 'twilio',
      status: 'Not Configured',
      details: 'Twilio requires SMS_API_KEY (Account SID), SMS_AUTH_TOKEN, and SMS_SENDER_ID (From number).',
    };
  }

  if (provider === 'exotel' && (!authToken || !senderId)) {
    return {
      configured: false,
      provider: 'exotel',
      status: 'Not Configured',
      details: 'Exotel requires SMS_API_KEY, SMS_AUTH_TOKEN, and SMS_SENDER_ID.',
    };
  }

  return {
    configured: true,
    provider,
    status: 'Pending',
    details: `Configured with ${provider.toUpperCase()} provider.`,
  };
}

export interface SendSmsInput {
  emergencyId: string;
  userId: string;
  contactId: string;
  contactName: string;
  recipientPhone: string;
  messageBody: string;
  personName: string;
  mapsUrl: string | null;
}

export interface SendSmsResult {
  logId: string;
  status: DeliveryStatus;
  provider: string;
  providerMessageId: string | null;
  errorMessage: string | null;
}

export async function dispatchEmergencySms(input: SendSmsInput): Promise<SendSmsResult> {
  const logId = `sms_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const cfg = getSmsConfigStatus();

  if (!cfg.configured || !cfg.provider) {
    db.prepare(
      `INSERT INTO sms_logs (
        id, emergency_id, user_id, contact_id, contact_name, recipient_phone,
        provider, provider_message_id, provider_response_json, status, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      logId,
      input.emergencyId,
      input.userId,
      input.contactId,
      input.contactName,
      input.recipientPhone,
      cfg.provider || 'unconfigured',
      null,
      JSON.stringify({ reason: cfg.details }),
      'Not Configured',
      cfg.details,
      now,
      now
    );

    return {
      logId,
      status: 'Not Configured',
      provider: cfg.provider || 'unconfigured',
      providerMessageId: null,
      errorMessage: cfg.details,
    };
  }

  const provider = cfg.provider;
  const apiKey = process.env.SMS_API_KEY!.trim();
  const authToken = (process.env.SMS_AUTH_TOKEN || '').trim();
  const senderId = (process.env.SMS_SENDER_ID || '').trim();
  const templateId = (process.env.SMS_TEMPLATE_ID || '').trim();
  const customApiUrl = (process.env.SMS_API_URL || '').trim();

  let status: DeliveryStatus = 'Pending';
  let providerMessageId: string | null = null;
  let providerResponse: unknown = null;
  let errorMessage: string | null = null;

  try {
    if (provider === 'msg91') {
      const mobileDigits = input.recipientPhone.replace(/[^\d]/g, '');
      const url = customApiUrl || 'https://control.msg91.com/api/v5/flow/';
      const payload = templateId
        ? {
            template_id: templateId,
            sender: senderId || 'PULSRA',
            short_url: '0',
            mobiles: mobileDigits,
            name: input.personName,
            emergency_id: input.emergencyId,
            location: input.mapsUrl || 'Location unavailable',
          }
        : {
            sender: senderId || 'PULSRA',
            route: '4',
            country: mobileDigits.startsWith('91') ? '91' : '0',
            sms: [{ message: input.messageBody, to: [mobileDigits] }],
          };

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          authkey: apiKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = await resp.json().catch(() => ({ rawStatus: resp.status }));
      providerResponse = json;
      if (resp.ok && (json as Record<string, unknown>).type !== 'error') {
        status = 'Submitted';
        providerMessageId =
          String((json as Record<string, unknown>).request_id || (json as Record<string, unknown>).message || '') ||
          null;
      } else {
        status = 'Failed';
        errorMessage = String((json as Record<string, unknown>).message || `MSG91 returned HTTP ${resp.status}`);
      }
    } else if (provider === 'twilio') {
      const accountSid = apiKey;
      const url =
        customApiUrl || `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
      const bodyParams = new URLSearchParams({
        To: input.recipientPhone,
        From: senderId,
        Body: input.messageBody,
      });
      const baseUrl = (process.env.APP_BASE_URL || process.env.APP_URL || '').trim();
      if (baseUrl) {
        bodyParams.set('StatusCallback', `${baseUrl.replace(/\/$/, '')}/api/webhooks/sms/twilio`);
      }

      const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
      });
      const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      providerResponse = json;
      if (resp.ok && json.sid) {
        // Twilio initial queued/accepted state is Submitted until webhook confirms sent/delivered
        status = 'Submitted';
        providerMessageId = String(json.sid);
      } else {
        status = 'Failed';
        errorMessage = String(json.message || `Twilio returned HTTP ${resp.status}`);
      }
    } else if (provider === 'exotel') {
      const sid = apiKey;
      const url =
        customApiUrl ||
        `https://api.exotel.com/v1/Accounts/${encodeURIComponent(sid)}/Sms/send.json`;
      const bodyParams = new URLSearchParams({
        From: senderId,
        To: input.recipientPhone,
        Body: input.messageBody,
      });
      if (templateId) bodyParams.set('DltTemplateId', templateId);
      const authHeader = Buffer.from(`${sid}:${authToken}`).toString('base64');
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: bodyParams.toString(),
      });
      const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      providerResponse = json;
      const smsMessage = json.SMSMessage as Record<string, unknown> | undefined;
      if (resp.ok && smsMessage?.Sid) {
        status = 'Submitted';
        providerMessageId = String(smsMessage.Sid);
      } else {
        status = 'Failed';
        errorMessage = String(json.RestException || `Exotel returned HTTP ${resp.status}`);
      }
    } else {
      status = 'Failed';
      errorMessage = `Unsupported SMS_PROVIDER: ${provider}`;
    }
  } catch (err) {
    status = 'Failed';
    errorMessage = err instanceof Error ? err.message : 'Network error calling SMS provider';
    providerResponse = { error: errorMessage };
  }

  const updatedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO sms_logs (
      id, emergency_id, user_id, contact_id, contact_name, recipient_phone,
      provider, provider_message_id, provider_response_json, status, error_message, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    logId,
    input.emergencyId,
    input.userId,
    input.contactId,
    input.contactName,
    input.recipientPhone,
    provider,
    providerMessageId,
    JSON.stringify(providerResponse),
    status,
    errorMessage,
    now,
    updatedAt
  );

  return {
    logId,
    status,
    provider,
    providerMessageId,
    errorMessage,
  };
}

export function mapProviderStatus(rawStatus: string): DeliveryStatus {
  const normalized = rawStatus.trim().toLowerCase();
  if (normalized === 'delivered' || normalized === 'dlvrd') return 'Delivered';
  if (normalized === 'sent' || normalized === 'sending') return 'Sent';
  if (normalized === 'queued' || normalized === 'accepted' || normalized === 'submitted') return 'Submitted';
  if (normalized === 'failed' || normalized === 'undelivered' || normalized === 'rejected') return 'Failed';
  return 'Unknown';
}

export function processSmsDeliveryReceipt(
  provider: string,
  providerMessageId: string,
  rawStatus: string,
  rawPayload: unknown
): { updated: boolean; mappedStatus: DeliveryStatus } {
  const mappedStatus = mapProviderStatus(rawStatus);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO provider_delivery_receipts (id, channel, provider, provider_message_id, status, raw_payload_json, received_at)
     VALUES (?, 'SMS', ?, ?, ?, ?, ?)`
  ).run(
    `rcp_${crypto.randomUUID()}`,
    provider,
    providerMessageId,
    mappedStatus,
    JSON.stringify(rawPayload),
    now
  );

  const info = db
    .prepare(
      `UPDATE sms_logs
       SET status = ?, updated_at = ?
       WHERE provider_message_id = ?`
    )
    .run(mappedStatus, now, providerMessageId);

  return { updated: info.changes > 0, mappedStatus };
}
