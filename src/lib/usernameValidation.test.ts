import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeInitialDisplayName, validateDisplayName } from './usernameValidation.ts';

test('allows normal student names without false positives', () => {
  const safeNames = [
    'Ahmed',
    'Mohamed Ali',
    'Cassidy',
    'Hassan',
    'Devin',
    'Michelle',
    'Maya Lin',
    'StudyKing2026',
    'Alex_T',
  ];
  for (const name of safeNames) {
    const res = validateDisplayName(name, { isAdmin: false });
    assert.equal(res.valid, true, `Expected "${name}" to be valid, got: ${res.error}`);
  }
});

test('blocks admin-like usernames for non-admins including obfuscations', () => {
  const adminLike = [
    'ADMIN',
    'Admin',
    '4dm1n',
    'a.d.m.i.n',
    'a d m i n',
    'SuperAdmin',
    'SATLY Moderator',
    'Head_Mod',
    'Site Owner',
    'Founder',
    'SATLY Official',
    'Staff Member',
    'Dev Team',
    'SysAdmin',
    'Support',
  ];
  for (const name of adminLike) {
    const res = validateDisplayName(name, { isAdmin: false });
    assert.equal(res.valid, false, `Expected "${name}" to be blocked for students`);
    assert.equal(res.reason, 'admin_impersonation');
  }
});

test('allows admin-like usernames for actual admins', () => {
  const adminNames = ['ADMIN', 'SATLY Admin', 'Founder', 'Head Moderator'];
  for (const name of adminNames) {
    const res = validateDisplayName(name, { isAdmin: true });
    assert.equal(res.valid, true, `Expected "${name}" to be valid for admins`);
  }
});

test('blocks bad/profane usernames for both students and admins', () => {
  const badNames = [
    'fuck',
    'f.u.c.k',
    'f u c k',
    'b1tch',
    'a s s h o l e',
    'n1gger',
    'shithead',
    'dumb ass',
  ];
  for (const name of badNames) {
    assert.equal(validateDisplayName(name, { isAdmin: false }).valid, false);
    assert.equal(validateDisplayName(name, { isAdmin: true }).valid, false);
  }
});

test('sanitizes restricted initial names on sign-up', () => {
  assert.equal(
    sanitizeInitialDisplayName('SATLY Admin', { isAdmin: false, memberNumber: 12 }),
    'Student #12'
  );
  assert.equal(
    sanitizeInitialDisplayName('ADMIN', { isAdmin: true, memberNumber: 1 }),
    'ADMIN'
  );
  assert.equal(
    sanitizeInitialDisplayName('Sarah K', { isAdmin: false, memberNumber: 13 }),
    'Sarah K'
  );
});
