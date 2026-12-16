/**
 * Checkout cancellation step.
 *
 * Premium access starts the moment payment succeeds. Under EU and UK consumer law a buyer of
 * digital content has 14 days to cancel unless they expressly ask for it to start right away and
 * accept that the cancellation right then ends. The checkout page asks for that with an unticked
 * box; the server refuses to start a checkout without it and stores when it was given.
 */
export { IMMEDIATE_ACCESS_CONSENT_TEXT } from '../../lib/legal.ts';

export const IMMEDIATE_ACCESS_CONSENT_REQUIRED = 'IMMEDIATE_ACCESS_CONSENT_REQUIRED';

export const IMMEDIATE_ACCESS_CONSENT_ERROR =
  'Please tick the box to confirm you want your Premium access to start right away.';

export type ImmediateAccessConsentCheck =
  | { ok: true; consentAt: Date }
  | { ok: false; status: 400; error: string; code: typeof IMMEDIATE_ACCESS_CONSENT_REQUIRED };

export function checkImmediateAccessConsent(
  value: unknown,
  now: Date = new Date()
): ImmediateAccessConsentCheck {
  if (value === true) return { ok: true, consentAt: now };
  return {
    ok: false,
    status: 400,
    error: IMMEDIATE_ACCESS_CONSENT_ERROR,
    code: IMMEDIATE_ACCESS_CONSENT_REQUIRED,
  };
}
