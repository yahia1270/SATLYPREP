import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DATA_RETENTION_DAYS,
  IMMEDIATE_ACCESS_CONSENT_TEXT,
  LEGAL_DOCUMENTS_VERSION,
  SELLER_DETAILS,
  sellerDetailsFilled,
} from './legal.ts';
import { calculateTimeRemaining } from './promoCountdown.ts';
import {
  checkImmediateAccessConsent,
  IMMEDIATE_ACCESS_CONSENT_REQUIRED,
} from '../server/helpers/checkoutConsent.ts';

// Fixes from the December 16, 2026 legal check.
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

// ---------------- Promo countdown ----------------

test('promo countdown only runs to a real future end date', () => {
  const now = Date.parse('2026-12-16T10:00:00Z');
  assert.equal(calculateTimeRemaining(null, now), null, 'no end date: no countdown');
  assert.equal(calculateTimeRemaining(undefined, now), null);
  assert.equal(calculateTimeRemaining('', now), null);
  assert.equal(calculateTimeRemaining('not a date', now), null);
  assert.equal(calculateTimeRemaining('2026-12-16T09:59:59Z', now), null, 'ended: no countdown');
  assert.equal(calculateTimeRemaining('2026-12-16T10:00:00Z', now), null);
  assert.deepEqual(calculateTimeRemaining('2026-12-17T12:30:15Z', now), { hours: 26, minutes: 30, seconds: 15 });
});

test('the promo banner has no made-up deadline or made-up sale name', () => {
  const banner = read('src/components/TopPromoBanner.tsx');
  assert.doesNotMatch(banner, /setHours\(23/, 'no countdown to midnight');
  assert.doesNotMatch(banner, /Black Friday/);
  assert.doesNotMatch(banner, /'50% off'/, 'no invented discount');
  assert.match(banner, /\{timeLeft && \(/, 'the countdown is only drawn when there is a real end date');
});

// ---------------- Checkout cancellation step ----------------

test('checkout refuses to start without the "start access now" box ticked', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  for (const value of [undefined, null, false, 'true', 1, {}]) {
    const r = checkImmediateAccessConsent(value, now);
    assert.equal(r.ok, false, `value ${JSON.stringify(value)}`);
    if (!r.ok) {
      assert.equal(r.status, 400);
      assert.equal(r.code, IMMEDIATE_ACCESS_CONSENT_REQUIRED);
    }
  }
  const ok = checkImmediateAccessConsent(true, now);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.consentAt.toISOString(), now.toISOString());
});

test('the consent text says what is given up, and the checkout route enforces and saves it', () => {
  assert.match(IMMEDIATE_ACCESS_CONSENT_TEXT, /start right away/);
  assert.match(IMMEDIATE_ACCESS_CONSENT_TEXT, /EU or the UK/);
  assert.match(IMMEDIATE_ACCESS_CONSENT_TEXT, /lose my 14-day right to cancel/);
  const route = read('src/server/routes/payments.ts');
  assert.match(route, /checkImmediateAccessConsent\(/);
  assert.match(route, /immediateAccessConsentAt: consent\.consentAt/);
  const paddleCheckout = read('src/server/services/paddleSubscriptions.ts');
  assert.match(paddleCheckout, /immediateAccessConsentAt: params\.immediateAccessConsentAt \?\? null/);
  assert.match(read('src/db/ensureSchema.ts'), /"immediate_access_consent_at" timestamp/);
});

test('the checkout page shows an unticked box and blocks payment until it is ticked', () => {
  const page = read('src/pages/SubscribePage.tsx');
  assert.match(page, /const \[immediateAccessConsent, setImmediateAccessConsent\] = useState\(false\)/);
  assert.match(page, /IMMEDIATE_ACCESS_CONSENT_TEXT/);
  assert.match(page, /immediateAccessConsent: true/);
  assert.match(page, /disabled=\{checkoutLoading !== null \|\| !selected \|\| !immediateAccessConsent\}/, 'the Subscribe button waits for the box');
  assert.match(page, /disabled=\{checkoutLoading !== null \|\| !immediateAccessConsent\}/, 'the free-trial button waits for the box too');
});

// ---------------- Legal text ----------------

test('the legal documents version was bumped so everyone accepts the new text', () => {
  assert.equal(LEGAL_DOCUMENTS_VERSION, '2026-12-19');
  // Discount codes were replaced by an automatic sale (December 19, 2026).
  assert.doesNotMatch(read('src/pages/LegalDocumentPage.tsx'), /Discount codes/);
});

test('seller details stay unshown placeholders until filled in', () => {
  assert.equal(SELLER_DETAILS.legalName, '', 'placeholder: the owner fills this in');
  assert.equal(SELLER_DETAILS.postalAddress, '', 'placeholder: the owner fills this in');
  assert.equal(sellerDetailsFilled(), false);
  const legal = read('src/pages/LegalDocumentPage.tsx');
  assert.match(legal, /sellerDetailsFilled\(\) \?/);
  assert.doesNotMatch(legal, /available on request/);
  assert.match(legal, /\) : null;/);
});

test('Terms name the governing law and keep consumers’ home-country rights', () => {
  const legal = read('src/pages/LegalDocumentPage.tsx');
  assert.match(legal, /Governing law and disputes/);
  assert.match(legal, /laws of the country where SatlyPrep is operated/);
  assert.doesNotMatch(legal, /Egypt/);
  assert.match(legal, /consumer law of your country/);
  assert.match(legal, /If we stop running SatlyPrep/);
});

test('Privacy Policy names the providers, countries, cookies and retention periods actually used', () => {
  const legal = read('src/pages/LegalDocumentPage.tsx');
  for (const provider of ['Neon', 'Paddle', 'Paymob', 'Resend', 'Cloudflare', 'Desmos', 'Vimeo', 'Loom', 'YouTube', 'Firebase']) {
    assert.match(legal, new RegExp(provider), provider);
  }
  assert.match(legal, /United States/);
  for (const cookie of ['satly_session', 'satly_csrf', 'satly_device']) assert.match(legal, new RegExp(cookie));
  assert.match(legal, /device fingerprint/);
  assert.match(legal, /DATA_RETENTION_DAYS\.securityLogs/);
  assert.match(legal, /DATA_RETENTION_DAYS\.trialRecords/);
  assert.match(legal, /local data\s+protection authority/);
  assert.ok(DATA_RETENTION_DAYS.securityLogs <= 366);
  // The cookie's real lifetime matches what the policy says.
  assert.match(read('src/server/helpers/deviceId.ts'), /400 \* 24 \* 60 \* 60/);
  assert.match(legal, /up to 400 days/);
});

test('Refund Policy explains the EU/UK cancellation right and local consumer rights', () => {
  const legal = read('src/pages/LegalDocumentPage.tsx');
  assert.match(legal, /Your legal right to cancel/);
  assert.match(legal, /rights your local consumer law gives you/);
});

test('the Account Settings refund heading lists all three refund windows', () => {
  assert.match(read('src/pages/AccountSettingsPage.tsx'), /14 Days for Multi-Month \/ 5 Days for Exam Passes \/ 3 Days for 1-Month/);
});
