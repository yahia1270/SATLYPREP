import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { REFUND_WINDOW_DAYS, SUPPORT_RESPONSE_TIME } from './legal.ts';
import { PAGE_ROUTES, hashRouteForPath, resolveLocation } from './siteRoutes.ts';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

test('refund windows agree in the Terms, the Account Settings refund policy and the Refund Policy page', () => {
  const { oneMonth, examPass, multiMonth } = REFUND_WINDOW_DAYS;
  const legal = read('src/pages/LegalDocumentPage.tsx');
  // Terms section 5 (the accepted legal text) states the windows from the same constants.
  assert.match(
    legal,
    /within \{REFUND_WINDOW_DAYS\.oneMonth\} calendar days of purchase for\s+the 1-month plan, \{REFUND_WINDOW_DAYS\.examPass\} calendar days for exam-date passes and\{' '\}\s+\{REFUND_WINDOW_DAYS\.multiMonth\} calendar days/
  );
  const settings = read('src/pages/AccountSettingsPage.tsx');
  assert.match(settings, new RegExp(`1-Month Plan:.*?${oneMonth} calendar days`));
  assert.match(settings, new RegExp(`Exam Passes:.*?${examPass} calendar days`));
  assert.match(settings, new RegExp(`Multi-Month Passes \\(3, 6, 12 Months\\):.*?${multiMonth} calendar days`));
});

test('Refund Policy and Contact are real screens, reachable by hash and by typed path, and linked in the footer', () => {
  for (const r of ['refund-policy', 'contact'] as const) {
    assert.ok((PAGE_ROUTES as readonly string[]).includes(r), r);
    assert.equal(resolveLocation('/', `#${r}`), r);
    assert.equal(hashRouteForPath(`/${r}`), r);
  }
  const footer = read('src/components/SidebarLayout.tsx');
  for (const r of ['terms', 'privacy', 'refund-policy', 'contact']) {
    assert.match(footer, new RegExp(`href="#${r}"`), `footer links #${r}`);
  }
  const app = read('src/App.tsx');
  assert.match(app, /<LegalDocumentPage doc="refund-policy"/);
  assert.match(app, /<LegalDocumentPage doc="contact"/);
});

test('the Contact page uses the real support email, says it is online only, and has no placeholders left', () => {
  const legal = read('src/pages/LegalDocumentPage.tsx');
  assert.match(legal, /LEGAL_CONTACT_EMAIL/);
  assert.match(legal, /online-only service/);
  assert.equal(SUPPORT_RESPONSE_TIME, 'a few hours');
  assert.doesNotMatch(legal, /To fill in/);
  assert.doesNotMatch(legal, /tel:/);
});
