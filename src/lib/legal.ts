/**
 * Version of the Terms & Conditions and Privacy Policy. Bump this (YYYY-MM-DD) whenever either
 * document changes materially: every signed-in user is then asked to accept again (or delete
 * their account) before continuing.
 */
export const LEGAL_DOCUMENTS_VERSION = '2026-12-16';
export const LEGAL_EFFECTIVE_DATE_LABEL = 'December 16, 2026';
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

/**
 * Who sells SatlyPrep. Consumer law (Egypt's Consumer Protection Law, EU and UK distance-selling
 * rules) requires the seller's legal name and a postal address to be shown before purchase.
 *
 * PLACEHOLDERS: these are left empty on purpose until the owner fills them in. Each line is shown
 * in the Terms, Refund Policy and Contact page only once it has a value; until then the documents
 * say the details are available on request by email.
 */
export const SELLER_DETAILS = {
  /** Legal name of the person or company that sells SatlyPrep, e.g. a registered company name. */
  legalName: '',
  /** Postal address for legal notices (not a visiting address). */
  postalAddress: '',
  /** Commercial registration or tax number, if any. */
  registrationNumber: '',
} as const;

export function sellerDetailsFilled(): boolean {
  return Boolean(SELLER_DETAILS.legalName.trim() && SELLER_DETAILS.postalAddress.trim());
}

/**
 * How long records are kept, in days. The Privacy Policy repeats these and the cleanup job in
 * src/server/helpers/dataRetention.ts enforces them; change both together.
 */
export const DATA_RETENTION_DAYS = {
  /** Security and abuse log entries (IP address, email at the time, endpoint). */
  securityLogs: 365,
  /** Free-trial records (hashed email, phone, device and network signals) used to stop repeat trials. */
  trialRecords: 730,
} as const;

/**
 * Checkout cancellation step. Premium starts as soon as payment succeeds; EU and UK buyers of
 * digital content lose their 14-day cancellation right only if they expressly ask for access to
 * start right away. The checkout page shows this text next to an unticked box, and the server
 * (src/server/helpers/checkoutConsent.ts) refuses a checkout without it.
 */
export const IMMEDIATE_ACCESS_CONSENT_TEXT =
  'I want my Premium access to start right away. If I live in the EU or the UK, I understand that I lose my 14-day right to cancel once access starts. Refunds then follow the Refund Policy.';

/** sessionStorage key: the visitor ticked "I agree" on the sign-up form before the account existed. */
export const PENDING_LEGAL_ACCEPT_KEY = 'satly_pending_legal_accept';

export interface LegalStatus {
  requiredVersion: string;
  acceptedVersion: string | null;
  acceptedAt: string | null;
  needsAcceptance: boolean;
}
