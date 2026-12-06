import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Response } from 'express';
import { type AuthRequest, requireAdmin } from './auth.ts';
import { isAdminUser } from '../server/helpers/dbPermissions.ts';

// P0-4: an administrator who never enrolled 2FA must not get admin API access or admin data
// powers (drafts, answer keys, media bypass), even with the access code unlocked.

function call(twoFactorEnabled: boolean) {
  const req = {
    dbUser: { id: 1, role: 'admin', twoFactorEnabled },
    dbSession: { id: 1 },
    twoFactorVerified: true,
    adminGateVerified: true,
  } as unknown as AuthRequest;
  let status = 200;
  let code: string | undefined;
  let passed = false;
  const res = {
    status(s: number) {
      status = s;
      return this;
    },
    json(b: { code?: string }) {
      code = b.code;
      return this;
    },
  } as unknown as Response;
  requireAdmin(req, res, (() => {
    passed = true;
  }) as NextFunction);
  return { status, code, passed };
}

test('requireAdmin refuses an unlocked admin without 2FA (was: allowed)', () => {
  assert.deepEqual(call(false), { status: 403, code: 'ADMIN_2FA_REQUIRED', passed: false });
});

test('requireAdmin still admits an admin with verified 2FA and the access code', () => {
  assert.deepEqual(call(true), { status: 200, code: undefined, passed: true });
});

test('isAdminUser: no admin powers without enrolled 2FA (was: allowed)', () => {
  assert.equal(isAdminUser({ role: 'admin', twoFactorEnabled: false }, true, true), false);
  assert.equal(isAdminUser({ role: 'admin', twoFactorEnabled: true }, true, true), true);
});
