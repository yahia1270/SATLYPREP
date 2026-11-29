import crypto from 'crypto';

const VERIFIED_TOKEN_TTL_MS = 5 * 60 * 1000;
const usedTurnstileTokens = new Map<string, number>();

function pruneUsedTokens(now = Date.now()) {
  if (usedTurnstileTokens.size < 250) return;
  for (const [digest, expiresAt] of usedTurnstileTokens.entries()) {
    if (expiresAt <= now) usedTurnstileTokens.delete(digest);
  }
}

export function getTurnstileSiteKey(): string | null {
  const siteKey =
    process.env.VITE_TURNSTILE_SITE_KEY?.trim() || process.env.TURNSTILE_SITE_KEY?.trim() || '';
  return siteKey || null;
}

export function getTurnstileSecretKey(): string | null {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim() || '';
  return secret || null;
}

export function isTurnstileConfigured(): boolean {
  return Boolean(getTurnstileSiteKey() && getTurnstileSecretKey());
}

export interface TurnstileVerifyResult {
  ok: boolean;
  bypassed?: boolean;
  status?: number;
  code?: string;
  error?: string;
  action?: string;
  hostname?: string;
}

export type TurnstileFetcher = typeof fetch;

export async function verifyTurnstileToken(params: {
  token?: string | null;
  remoteIp?: string | null;
  expectedAction?: string;
  fetcher?: TurnstileFetcher;
}): Promise<TurnstileVerifyResult> {
  const secretKey = getTurnstileSecretKey();
  const siteKey = getTurnstileSiteKey();

  // If Turnstile keys are not configured yet (e.g. fresh local dev), allow without locking out users.
  if (!secretKey || !siteKey) {
    return { ok: true, bypassed: true };
  }

  const rawToken = typeof params.token === 'string' ? params.token.trim() : '';
  if (!rawToken || rawToken.length < 10 || rawToken.length > 4096) {
    return {
      ok: false,
      status: 400,
      code: 'TURNSTILE_REQUIRED',
      error: 'Please complete the human verification check before continuing.',
    };
  }

  const now = Date.now();
  pruneUsedTokens(now);
  const tokenDigest = crypto.createHash('sha256').update(rawToken).digest('hex');
  const seenUntil = usedTurnstileTokens.get(tokenDigest);
  if (seenUntil && seenUntil > now) {
    return {
      ok: false,
      status: 403,
      code: 'TURNSTILE_REPLAYED',
      error: 'Verification check expired or already used. Please complete the check again.',
    };
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secretKey);
    form.set('response', rawToken);
    if (params.remoteIp && params.remoteIp !== 'unknown') {
      form.set('remoteip', params.remoteIp);
    }

    const doFetch = params.fetcher || fetch;
    const response = await doFetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        code: 'TURNSTILE_UNAVAILABLE',
        error: 'Unable to verify Cloudflare Turnstile challenge right now. Please try again.',
      };
    }

    const data = (await response.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      'error-codes'?: string[];
    };

    if (!data.success) {
      return {
        ok: false,
        status: 403,
        code: 'TURNSTILE_FAILED',
        error: 'Human verification failed. Please complete the Cloudflare Turnstile check and try again.',
      };
    }

    if (params.expectedAction && data.action && data.action !== params.expectedAction) {
      return {
        ok: false,
        status: 403,
        code: 'TURNSTILE_ACTION_MISMATCH',
        error: 'Verification token mismatch. Please reload the check and try again.',
      };
    }

    usedTurnstileTokens.set(tokenDigest, now + VERIFIED_TOKEN_TTL_MS);

    return {
      ok: true,
      action: data.action,
      hostname: data.hostname,
    };
  } catch (err) {
    console.error('Cloudflare Turnstile verification request failed:', err);
    return {
      ok: false,
      status: 502,
      code: 'TURNSTILE_UNAVAILABLE',
      error: 'Unable to reach Cloudflare Turnstile verification service. Please try again.',
    };
  }
}
