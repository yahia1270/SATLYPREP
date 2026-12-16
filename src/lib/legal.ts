/**
 * Version of the Terms & Conditions and Privacy Policy. Bump this (YYYY-MM-DD) whenever either
 * document changes materially: every signed-in user is then asked to accept again (or delete
 * their account) before continuing.
 */
export const LEGAL_DOCUMENTS_VERSION = '2026-11-29';
export const LEGAL_EFFECTIVE_DATE_LABEL = 'November 29, 2026';
export const LEGAL_CONTACT_EMAIL = 'satlysupport@gmail.com';

/**
 * Refund windows, in calendar days from purchase. They repeat what Terms section 5 and the refund
 * policy in Account Settings already say; change all three together (a Terms change also needs a
 * new LEGAL_DOCUMENTS_VERSION).
 */
export const REFUND_WINDOW_DAYS = {
  oneMonth: 3,
  examPass: 5,
  multiMonth: 14,
} as const;

/**
 * How soon support usually answers, shown on the Contact page. SatlyPrep is online only, so the
 * Contact page lists email and no phone number or office address.
 */
export const SUPPORT_RESPONSE_TIME = 'a few hours';

/** sessionStorage key: the visitor ticked "I agree" on the sign-up form before the account existed. */
export const PENDING_LEGAL_ACCEPT_KEY = 'satly_pending_legal_accept';

export interface LegalStatus {
  requiredVersion: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
  needsAcceptance: boolean;
}
