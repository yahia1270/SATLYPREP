import net from 'net';

const DEFAULT_ADMIN_ALERT_PHONE = '0114105591';

export function getConfiguredAlertPhone(): string {
  return process.env.ADMIN_ALERT_PHONE?.trim() || DEFAULT_ADMIN_ALERT_PHONE;
}

export function normalizeSmsRecipientE164(rawPhone: string): string {
  const cleaned = rawPhone.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return '+20114105591';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('00')) return `+${cleaned.slice(2)}`;
  if (cleaned.startsWith('01') && cleaned.length >= 10 && cleaned.length <= 11) {
    return `+20${cleaned.slice(1)}`;
  }
  if (cleaned.startsWith('20')) return `+${cleaned}`;
  return `+${cleaned}`;
}

export function maskPhoneNumber(rawPhone: string): string {
  const clean = rawPhone.trim();
  if (clean.length <= 5) return '***';
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

function isDisallowedWebhookHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80:')
    ) {
      return true;
    }
  }
  return false;
}

function getTwilioConfig() {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim() || '';
  const token = process.env.TWILIO_AUTH_TOKEN?.trim() || '';
  const from = process.env.TWILIO_FROM_NUMBER?.trim() || '';
  if (sid && token && from) {
    return { sid, token, from };
  }
  return null;
}

function getSmsWebhookConfig(): { url: string; authToken: string } | null {
  const rawUrl = process.env.SMS_WEBHOOK_URL?.trim() || '';
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (isDisallowedWebhookHost(parsed.hostname)) {
      return null;
    }
    return {
      url: parsed.toString(),
      authToken: process.env.SMS_WEBHOOK_AUTH_TOKEN?.trim() || '',
    };
  } catch {
    return null;
  }
}

export function isSmsConfigured(): boolean {
  return Boolean(getTwilioConfig() || getSmsWebhookConfig());
}

export function getSmsProviderLabel(): string {
  if (getTwilioConfig()) return 'Twilio SMS';
  if (getSmsWebhookConfig()) return 'SMS Gateway Webhook';
  return 'Not Configured';
}

export async function sendTransactionalSms(params: {
  message: string;
  toPhone: string;
}): Promise<{ ok: true; provider: string; to: string } | { ok: false; code: string; error: string }> {
  const rawTarget = params.toPhone.trim();
  const toE164 = normalizeSmsRecipientE164(rawTarget);

  const twilio = getTwilioConfig();
  if (twilio) {
    try {
      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
        twilio.sid
      )}/Messages.json`;
      const body = new URLSearchParams({
        To: toE164,
        From: twilio.from,
        Body: params.message,
      });
      const basicAuth = Buffer.from(`${twilio.sid}:${twilio.token}`).toString('base64');
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        const msg =
          typeof errPayload?.message === 'string'
            ? errPayload.message
            : `Twilio SMS failed with status ${res.status}.`;
        return { ok: false, code: 'SMS_DELIVERY_FAILED', error: msg };
      }
      return { ok: true, provider: 'Twilio SMS', to: toE164 };
    } catch (error) {
      return {
        ok: false,
        code: 'SMS_DELIVERY_FAILED',
        error: error instanceof Error ? error.message : 'Unable to reach Twilio SMS service.',
      };
    }
  }

  const webhook = getSmsWebhookConfig();
  if (webhook) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (webhook.authToken) {
        headers.Authorization = `Bearer ${webhook.authToken}`;
      }
      const res = await fetch(webhook.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to: toE164,
          rawPhone: rawTarget,
          message: params.message,
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          code: 'SMS_DELIVERY_FAILED',
          error: `SMS webhook returned HTTP ${res.status}.`,
        };
      }
      return { ok: true, provider: 'SMS Gateway Webhook', to: toE164 };
    } catch (error) {
      return {
        ok: false,
        code: 'SMS_DELIVERY_FAILED',
        error: error instanceof Error ? error.message : 'Unable to reach SMS gateway webhook.',
      };
    }
  }

  return {
    ok: false,
    code: 'SMS_NOT_CONFIGURED',
    error: `SMS delivery to ${maskPhoneNumber(rawTarget)} requires configuring TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER (or SMS_WEBHOOK_URL) in Settings -> Secrets.`,
  };
}

export async function sendAdminSecuritySms(params: {
  message: string;
  toPhone?: string;
}): Promise<{ ok: true; provider: string; to: string } | { ok: false; code: string; error: string }> {
  return sendTransactionalSms({
    message: params.message,
    toPhone: params.toPhone?.trim() || getConfiguredAlertPhone(),
  });
}
