import type { ExchangeRates } from '../../lib/currency.ts';

// Free, keyless daily rates. The request carries no user data. Its terms require a visible credit.
const SOURCE_URL = 'https://open.er-api.com/v6/latest/EGP';
const TTL_MS = 12 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;

let cached: ExchangeRates | null = null;
let nextFetchAt = 0;
let pending: Promise<ExchangeRates | null> | null = null;

/** Latest rates per 1 EGP; keeps serving the last good copy if the source is unreachable. */
export function getExchangeRates(): Promise<ExchangeRates | null> {
  if (Date.now() < nextFetchAt) return Promise.resolve(cached);
  pending ??= (async () => {
    try {
      const res = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { result?: string; rates?: ExchangeRates };
      if (data.result !== 'success' || !data.rates) throw new Error('Unexpected response');
      cached = data.rates;
      nextFetchAt = Date.now() + TTL_MS;
    } catch (error) {
      console.warn('[RATES] Could not refresh exchange rates:', error);
      nextFetchAt = Date.now() + RETRY_MS;
    } finally {
      pending = null;
    }
    return cached;
  })();
  return pending;
}
