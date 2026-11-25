/**
 * Version of the Terms & Conditions and Privacy Policy. Bump this (YYYY-MM-DD) whenever either
 * document changes materially: every signed-in user is then asked to accept again (or delete
 * their account) before continuing.
 */
export const LEGAL_DOCUMENTS_VERSION = '2026-11-25';
export const LEGAL_EFFECTIVE_DATE_LABEL = 'November 25, 2026';
export const LEGAL_CONTACT_EMAIL = 'satlysupport@gmail.com';

/** sessionStorage key: the visitor ticked "I agree" on the sign-up form before the account existed. */
export const PENDING_LEGAL_ACCEPT_KEY = 'satly_pending_legal_accept';

export interface LegalStatus {
  requiredVersion: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
  needsAcceptance: boolean;
}
