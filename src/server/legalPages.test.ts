import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { legalDocForPath, renderLegalPageHtml } from './legalPages.tsx';

const INDEX = fs.readFileSync('index.html', 'utf8').replaceAll('__SITE_URL__', 'https://satlyprep.com');

test('legalDocForPath knows the four legal addresses and nothing else', () => {
  assert.equal(legalDocForPath('/terms'), 'terms');
  assert.equal(legalDocForPath('/Privacy/'), 'privacy');
  assert.equal(legalDocForPath('/refund-policy'), 'refund-policy');
  assert.equal(legalDocForPath('/contact'), 'contact');
  for (const p of ['/', '/dashboard', '/terms/extra', '/constructor', '/__proto__']) {
    assert.equal(legalDocForPath(p), null, p);
  }
});

test('the home page HTML links the Terms, Privacy Policy and Refund Policy without JavaScript', () => {
  const root = /<div id="root">([\s\S]*?)<\/div>/.exec(INDEX)?.[1] ?? '';
  for (const link of ['/terms', '/privacy', '/refund-policy', '/contact']) {
    assert.ok(root.includes(`href="${link}"`), `home links ${link} outside <noscript>`);
  }
});

test('each legal page carries its full text, its own title and canonical address', () => {
  const terms = renderLegalPageHtml(INDEX, 'terms');
  assert.match(terms, /<title>Terms &amp; Conditions — SatlyPrep<\/title>/);
  assert.match(terms, /<link rel="canonical" href="https:\/\/satlyprep\.com\/terms" \/>/);
  assert.match(terms, /<meta property="og:url" content="https:\/\/satlyprep\.com\/terms" \/>/);
  assert.match(terms, /Agreement to these Terms/);
  assert.ok(!terms.includes('Digital SAT practice in one place</h1>'), 'home fallback replaced');
  assert.match(terms, /<script type="module"/, 'the app still starts');

  const refund = renderLegalPageHtml(INDEX, 'refund-policy');
  assert.match(refund, /<title>Refund Policy — SatlyPrep<\/title>/);
  assert.match(refund, /calendar days/);

  const privacy = renderLegalPageHtml(INDEX, 'privacy');
  assert.match(privacy, /<title>Privacy Policy — SatlyPrep<\/title>/);
});
