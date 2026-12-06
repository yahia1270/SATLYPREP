/**
 * Recurring (auto-renewing) billing is OFF.
 *
 * While it is off:
 *  - checkout refuses `billingType: 'recurring'` (billingService.ts), and
 *  - Paymob Subscription Module webhooks are verified, logged and IGNORED: they never create,
 *    extend, suspend or otherwise change a subscription (paymob.ts handleSubscriptionModuleWebhook).
 *
 * Paymob signs subscription webhooks over `${trigger_type}for${subscription_data.id}` only, so
 * every other field (dates, amounts, state, customer email, request id) is attacker-controllable
 * and the same signature repeats every billing cycle. Turning this on is NOT a one-line change:
 * see docs/security/RECURRING_BILLING_WEBHOOKS.md for the verification a new handler must do first.
 */
export const RECURRING_BILLING_ENABLED = false as const;

/** Keys that carry a webhook signature and must never be persisted or echoed. */
const SIGNATURE_KEYS = new Set(['hmac', 'signature', 'x-paymob-signature']);

/**
 * Deep copy of a webhook/inquiry payload with every signature field removed, for storage in
 * payment_events.payload. Depth-limited; non-plain values are kept as-is.
 */
export function redactWebhookPayloadForStorage<T>(payload: T, depth = 0): T {
  if (depth > 12 || payload === null || typeof payload !== 'object') return payload;
  if (Array.isArray(payload)) {
    return payload.map((v) => redactWebhookPayloadForStorage(v, depth + 1)) as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (SIGNATURE_KEYS.has(k.toLowerCase())) continue;
    out[k] = redactWebhookPayloadForStorage(v, depth + 1);
  }
  return out as T;
}
