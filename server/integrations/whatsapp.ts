import crypto from 'node:crypto';
import { db } from '../db.ts';
import type { DeliveryStatus } from '../../src/lib/types.ts';

export interface WhatsAppConfigStatus {
  configured: boolean;
  provider: string | null;
  status: DeliveryStatus;
  details: string;
}

export function getWhatsAppConfigStatus(): WhatsAppConfigStatus {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const provider = (process.env.WHATSAPP_PROVIDER || 'meta_cloud').trim();

  if (!token || !phoneNumberId) {
    return {
      configured: false,
      provider: null,
      status: 'Not Configured',
      details:
        'WhatsApp Business Cloud API credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are not configured on the server.',
    };
  }

  return {
    configured: true,
    provider,
    status: 'Pending',
    details: 'Configured with Meta WhatsApp Business Cloud API.',
  };
}

export interface SendWhatsAppInput {
  emergencyId: string;
  userId: string;
  contactId: string;
  contactName: string;
  recipientWhatsappPhone: string;
  messageBody: string;
  personName: string;
  mapsUrl: string | null;
}

export interface SendWhatsAppResult {
  logId: string;
  status: DeliveryStatus;
  provider: string;
  providerMessageId: string | null;
  errorMessage: string | null;
}

export async function dispatchEmergencyWhatsApp(input: SendWhatsAppInput): Promise<SendWhatsAppResult> {
  const logId = `wa_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const cfg = getWhatsAppConfigStatus();

  if (!cfg.configured) {
    db.prepare(
      `INSERT INTO whatsapp_logs (
        id, emergency_id, user_id, contact_id, contact_name, recipient_phone,
        provider, provider_message_id, provider_response_json, status, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      logId,
      input.emergencyId,
      input.userId,
      input.contactId,
      input.contactName,
      input.recipientWhatsappPhone,
      'unconfigured',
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
      provider: 'unconfigured',
      providerMessageId: null,
      errorMessage: cfg.details,
    };
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN!.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();
  const templateName = (process.env.WHATSAPP_TEMPLATE_NAME || '').trim();
  const templateLang = (process.env.WHATSAPP_TEMPLATE_LANG || 'en').trim();

  const toDigits = input.recipientWhatsappPhone.replace(/[^\d]/g, '');
  const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;

  const bodyPayload = templateName
    ? {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toDigits,
        type: 'template',
        template: {
          name: templateName,
          language: { code: templateLang },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: input.personName },
                { type: 'text', text: input.mapsUrl || 'Location unavailable' },
                { type: 'text', text: input.emergencyId },
              ],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toDigits,
        type: 'text',
        text: {
          preview_url: true,
          body: input.messageBody,
        },
      };

  let status: DeliveryStatus = 'Pending';
  let providerMessageId: string | null = null;
  let providerResponse: unknown = null;
  let errorMessage: string | null = null;

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    });

    const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    providerResponse = json;

    const messages = json.messages as Array<{ id?: string; message_status?: string }> | undefined;
    if (resp.ok && Array.isArray(messages) && messages[0]?.id) {
      // Never mark Delivered until Meta webhook confirms delivery
      status = 'Submitted';
      providerMessageId = messages[0].id;
    } else {
      const errObj = json.error as Record<string, unknown> | undefined;
      status = 'Failed';
      errorMessage = String(errObj?.message || `WhatsApp Cloud API returned HTTP ${resp.status}`);
    }
  } catch (err) {
    status = 'Failed';
    errorMessage = err instanceof Error ? err.message : 'Network error calling WhatsApp Business API';
    providerResponse = { error: errorMessage };
  }

  const updatedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO whatsapp_logs (
      id, emergency_id, user_id, contact_id, contact_name, recipient_phone,
      provider, provider_message_id, provider_response_json, status, error_message, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    logId,
    input.emergencyId,
    input.userId,
    input.contactId,
    input.contactName,
    input.recipientWhatsappPhone,
    cfg.provider || 'meta_cloud',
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
    provider: cfg.provider || 'meta_cloud',
    providerMessageId,
    errorMessage,
  };
}

export function mapWhatsAppStatus(rawStatus: string): DeliveryStatus {
  const s = rawStatus.trim().toLowerCase();
  if (s === 'delivered' || s === 'read') return 'Delivered';
  if (s === 'sent') return 'Sent';
  if (s === 'accepted' || s === 'queued') return 'Submitted';
  if (s === 'failed') return 'Failed';
  return 'Unknown';
}

export function processWhatsAppWebhookPayload(payload: unknown): number {
  const root = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: Array<{
            id?: string;
            status?: string;
            errors?: Array<{ message?: string; title?: string }>;
          }>;
        };
      }>;
    }>;
  };

  let updatedCount = 0;
  const now = new Date().toISOString();

  for (const entry of root?.entry || []) {
    for (const change of entry?.changes || []) {
      for (const statusItem of change?.value?.statuses || []) {
        if (!statusItem.id || !statusItem.status) continue;
        const mapped = mapWhatsAppStatus(statusItem.status);
        const errText = statusItem.errors?.[0]?.message || statusItem.errors?.[0]?.title || null;

        db.prepare(
          `INSERT INTO provider_delivery_receipts (id, channel, provider, provider_message_id, status, raw_payload_json, received_at)
           VALUES (?, 'WhatsApp', 'meta_cloud', ?, ?, ?, ?)`
        ).run(
          `rcp_${crypto.randomUUID()}`,
          statusItem.id,
          mapped,
          JSON.stringify(statusItem),
          now
        );

        const info = db
          .prepare(
            `UPDATE whatsapp_logs
             SET status = ?, error_message = COALESCE(?, error_message), updated_at = ?
             WHERE provider_message_id = ?`
          )
          .run(mapped, errText, now, statusItem.id);

        if (info.changes > 0) updatedCount += info.changes;
      }
    }
  }

  return updatedCount;
}
