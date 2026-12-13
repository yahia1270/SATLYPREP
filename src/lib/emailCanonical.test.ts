import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalizeEmail,
  DISPOSABLE_EMAIL_MESSAGE,
  disposableDomainCount,
  extractEmailDomain,
  isDisposableEmailDomain,
} from './emailCanonical.ts';

test('canonicalizeEmail normalizes case, whitespace, and googlemail.com alias', () => {
  assert.equal(canonicalizeEmail('  Student.Name@GoogleMail.COM '), 'studentname@gmail.com');
  assert.equal(canonicalizeEmail('Alice+satprep@gmail.com'), 'alice@gmail.com');
  assert.equal(canonicalizeEmail('a.l.i.c.e+trial2@GMAIL.com'), 'alice@gmail.com');
});

test('canonicalizeEmail strips plus tags for major providers while preserving dots on non-Gmail providers', () => {
  assert.equal(canonicalizeEmail('first.last+tag1@outlook.com'), 'first.last@outlook.com');
  assert.equal(canonicalizeEmail('first.last+tag2@hotmail.com'), 'first.last@hotmail.com');
  assert.equal(canonicalizeEmail('first.last+tag3@yahoo.com'), 'first.last@yahoo.com');
  assert.equal(canonicalizeEmail('first.last+tag4@icloud.com'), 'first.last@icloud.com');
  assert.equal(canonicalizeEmail('first.last+tag5@proton.me'), 'first.last@proton.me');
});

test('canonicalizeEmail preserves local part for custom/university domains', () => {
  assert.equal(canonicalizeEmail('Jane.Doe+sat@Stanford.EDU'), 'jane.doe+sat@stanford.edu');
});

test('isDisposableEmailDomain flags temporary email providers and allows real student domains', () => {
  assert.equal(isDisposableEmailDomain('throwaway@mailinator.com'), true);
  assert.equal(isDisposableEmailDomain('temp@10minutemail.com'), true);
  assert.equal(isDisposableEmailDomain('fake@guerrillamail.com'), true);
  assert.equal(isDisposableEmailDomain('spam@YOPMAIL.COM'), true);

  assert.equal(isDisposableEmailDomain('student@gmail.com'), false);
  assert.equal(isDisposableEmailDomain('student@outlook.com'), false);
  assert.equal(isDisposableEmailDomain('student@school.edu.eg'), false);
  assert.equal(extractEmailDomain('invalid-email'), '');
});

test('isDisposableEmailDomain uses the full community list plus our own extras', () => {
  // From the downloaded community list (not in the old hand-written list).
  assert.equal(isDisposableEmailDomain('a@0-mail.com'), true);
  assert.equal(isDisposableEmailDomain('a@dropmail.me'), true);
  // Our own extras.
  assert.equal(isDisposableEmailDomain('a@burnermail.io'), true);
  assert.equal(isDisposableEmailDomain('a@tempmail.com'), true);
  // Subdomains and a trailing dot.
  assert.equal(isDisposableEmailDomain('a@mx.mailinator.com'), true);
  assert.equal(isDisposableEmailDomain('a@sharklasers.com.'), true);
  // Thousands of domains, not a handful.
  assert.ok(disposableDomainCount() > 5000);
});

test('isDisposableEmailDomain never blocks the big real mail providers', () => {
  for (const domain of [
    'gmail.com',
    'googlemail.com',
    'outlook.com',
    'hotmail.com',
    'live.com',
    'yahoo.com',
    'icloud.com',
    'proton.me',
    'aol.com',
    'gmx.com',
    'zoho.com',
    'yandex.com',
    'school.edu.eg',
    'cu.edu.eg',
  ]) {
    assert.equal(isDisposableEmailDomain(`student@${domain}`), false, domain);
  }
  assert.equal(isDisposableEmailDomain('not-an-email'), false);
  assert.equal(isDisposableEmailDomain('a@'), false);
});

test('the disposable-email refusal message tells the student what to do instead', () => {
  assert.match(DISPOSABLE_EMAIL_MESSAGE, /Gmail or Outlook/);
});
