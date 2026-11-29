import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalizeEmail,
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
