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
 * Details for the Contact and Refund Policy pages that nothing in the code or Terms settles yet.
 * While a value is null, the page shows a clearly marked "To fill in" placeholder in its place.
 * Payment providers usually want a phone number and an address on the Contact page before they
 * approve live payments.
 */
export const CONTACT_PHONE: string | null = null;
export const BUSINESS_ADDRESS: string | null = null;
export const SUPPORT_RESPONSE_TIME: string | null = null;

/** sessionStorage key: the visitor ticked "I agree" on the sign-up form before the account existed. */
export const PENDING_LEGAL_ACCEPT_KEY = 'satly_pending_legal_accept';

export interface LegalStatus {
  requiredVersion: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
  needsAcceptance: boolean;
}
