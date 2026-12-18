import type { PaddleConfig } from './paddleConfig.ts';

/** Paddle Billing API calls (authenticated, with a timeout). No database imports. */

export class PaddleApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
  }
}

export type FetchLike = typeof fetch;

export const PADDLE_UNAVAILABLE_MESSAGE =
  'Card checkout is unavailable right now. For payment issues, contact satlysupport@gmail.com.';

export async function paddleRequest(
  cfg: PaddleConfig,
  path: string,
  init: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {},
  fetchImpl: FetchLike = fetch
): Promise<Record<string, unknown>> {
  const resp = await fetchImpl(`${cfg.apiBaseUrl}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Paddle-Version': '1',
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const err = (data.error && typeof data.error === 'object' ? data.error : {}) as Record<string, unknown>;
    // Paddle's error code only (never echo the request, which carries the API key header).
    console.error(`[PADDLE] ${init.method ?? 'GET'} ${path.split('?')[0]} failed: HTTP ${resp.status} ${String(err.code || '')}`);
    throw new PaddleApiError(PADDLE_UNAVAILABLE_MESSAGE, 502, 'PADDLE_API_ERROR');
  }
  return data;
}

export function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
