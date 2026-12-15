import nodemailer from 'nodemailer';

export const DEFAULT_SUPPORT_EMAIL = 'satlysupport@gmail.com';

export function normalizeSupportEmail(email?: string | null): string {
  const trimmed = String(email || '').trim().toLowerCase();
  if (!trimmed || !trimmed.includes('@')) {
    return process.env.SUPPORT_EMAIL?.trim().toLowerCase() || DEFAULT_SUPPORT_EMAIL;
  }
  return trimmed;
}

export function maskEmail(email: string): string {
  const norm = normalizeSupportEmail(email);
  const atIdx = norm.indexOf('@');
  if (atIdx === -1) return norm;
  const user = norm.slice(0, atIdx);
  const domain = norm.slice(atIdx + 1);
  if (user.length <= 3) {
    return `${user[0] || '*'}***@${domain}`;
  }
  return `${user.slice(0, 2)}***${user.slice(-1)}@${domain}`;
}

export function getEmailProviderLabel(): string {
  if (process.env.RESEND_API_KEY?.trim()) return 'Resend';
  if (process.env.SENDGRID_API_KEY?.trim()) return 'SendGrid';
  if (process.env.SMTP_HOST?.trim() || process.env.SMTP_USER?.trim()) return 'SMTP';
  if (process.env.EMAIL_WEBHOOK_URL?.trim()) return 'Webhook';
  return 'System Mailer';
}

export function isEmailConfigured(): boolean {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() ||
      process.env.SENDGRID_API_KEY?.trim() ||
      process.env.SMTP_HOST?.trim() ||
      process.env.SMTP_USER?.trim() ||
      process.env.EMAIL_WEBHOOK_URL?.trim()
  );
}

function isPrivateIpOrHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '169.254.169.254'
  ) {
    return true;
  }
  if (/^10\./.test(host)) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  return false;
}

export interface SecurityEmailResult {
  ok: boolean;
  provider: string;
  messageId?: string;
  error?: string;
  code?: string;
}

export async function sendAdminSecurityEmail(params: {
  toEmail?: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<SecurityEmailResult> {
  const targetEmail = normalizeSupportEmail(params.toEmail);
  const configuredFrom = process.env.EMAIL_FROM?.trim() || process.env.SMTP_USER?.trim();
  const fromEmail = configuredFrom || 'SatlyPrep Security <security@satly.app>';

  // 1. Resend API
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    const resendFrom = configuredFrom || 'SatlyPrep Security <onboarding@resend.dev>';
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [targetEmail],
          subject: params.subject,
          text: params.text,
          html: params.html || `<p>${params.text.replace(/\n/g, '<br/>')}</p>`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) {
        return {
          ok: false,
          provider: 'Resend',
          error: data.message || `Resend delivery failed with HTTP ${res.status}.`,
          code: 'EMAIL_SEND_FAILED',
        };
      }
      return { ok: true, provider: 'Resend', messageId: data.id };
    } catch (err) {
      return {
        ok: false,
        provider: 'Resend',
        error: err instanceof Error ? err.message : 'Resend request failed.',
        code: 'EMAIL_SEND_FAILED',
      };
    }
  }

  // 2. SendGrid API
  const sendgridApiKey = process.env.SENDGRID_API_KEY?.trim();
  if (sendgridApiKey) {
    try {
      const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sendgridApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: targetEmail }] }],
          from: { email: fromEmail.replace(/.*<([^>]+)>.*/, '$1').trim() || fromEmail },
          subject: params.subject,
          content: [
            { type: 'text/plain', value: params.text },
            { type: 'text/html', value: params.html || `<p>${params.text.replace(/\n/g, '<br/>')}</p>` },
          ],
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return {
          ok: false,
          provider: 'SendGrid',
          error: txt || `SendGrid delivery failed with HTTP ${res.status}.`,
          code: 'EMAIL_SEND_FAILED',
        };
      }
      return { ok: true, provider: 'SendGrid' };
    } catch (err) {
      return {
        ok: false,
        provider: 'SendGrid',
        error: err instanceof Error ? err.message : 'SendGrid request failed.',
        code: 'EMAIL_SEND_FAILED',
      };
    }
  }

  // 3. Nodemailer SMTP
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpHost = process.env.SMTP_HOST?.trim() || (smtpUser?.endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const port = Number(process.env.SMTP_PORT) || 465;
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: port === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      const info = await transporter.sendMail({
        from: fromEmail,
        to: targetEmail,
        subject: params.subject,
        text: params.text,
        html: params.html || `<p>${params.text.replace(/\n/g, '<br/>')}</p>`,
      });
      return { ok: true, provider: 'SMTP', messageId: info.messageId };
    } catch (err) {
      return {
        ok: false,
        provider: 'SMTP',
        error: err instanceof Error ? err.message : 'SMTP delivery failed.',
        code: 'EMAIL_SEND_FAILED',
      };
    }
  }

  // 4. SSRF-validated HTTPS Webhook
  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const parsed = new URL(webhookUrl);
      if (parsed.protocol !== 'https:') {
        return {
          ok: false,
          provider: 'Webhook',
          error: 'EMAIL_WEBHOOK_URL must use https://.',
          code: 'INVALID_WEBHOOK_URL',
        };
      }
      if (isPrivateIpOrHost(parsed.hostname)) {
        return {
          ok: false,
          provider: 'Webhook',
          error: 'EMAIL_WEBHOOK_URL cannot point to private or internal addresses.',
          code: 'SSRF_BLOCKED',
        };
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.EMAIL_WEBHOOK_AUTH_TOKEN
            ? { Authorization: `Bearer ${process.env.EMAIL_WEBHOOK_AUTH_TOKEN.trim()}` }
            : {}),
        },
        body: JSON.stringify({
          to: targetEmail,
          subject: params.subject,
          text: params.text,
          html: params.html,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          provider: 'Webhook',
          error: `Email webhook returned HTTP ${res.status}.`,
          code: 'EMAIL_SEND_FAILED',
        };
      }
      return { ok: true, provider: 'Webhook' };
    } catch (err) {
      return {
        ok: false,
        provider: 'Webhook',
        error: err instanceof Error ? err.message : 'Email webhook request failed.',
        code: 'EMAIL_SEND_FAILED',
      };
    }
  }

  // 5. System Mailer (Dispatches to server logs so admins are never blocked in development/preview).
  // Never in production: the body can hold a sign-in code, which must not land in Cloud Run logs.
  if (process.env.NODE_ENV === 'production') {
    console.error('[EMAIL] No complete email provider is configured; message to a user was not sent.');
    return {
      ok: false,
      provider: 'System Mailer',
      error: 'Email delivery is not configured.',
      code: 'EMAIL_SEND_FAILED',
    };
  }
  console.log(
    `[SECURITY EMAIL DISPATCH -> ${targetEmail}] Subject: "${params.subject}"\n${params.text}`
  );
  return {
    ok: true,
    provider: 'System Mailer (Logged to Server)',
  };
}

export async function sendTransactionalEmail(params: {
  toEmail: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<SecurityEmailResult> {
  return sendAdminSecurityEmail(params);
}
