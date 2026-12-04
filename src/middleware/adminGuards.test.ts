import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Response } from 'express';
import { type AuthRequest, requireAdmin } from './auth.ts';
import { isAdminUser } from '../server/helpers/dbPermissions.ts';
import { checkStrictAdminContext } from '../server/helpers/desmosMediaAccess.ts';

// Regression guard for the admin protections that PR #51 relies on (admin API, media uploads,
// draft/answer access). Security ports must keep these passing, changing only what a finding
// explicitly tightens.

type Ctx = {
  role?: 'admin' | 'student';
  twoFactorEnabled?: boolean;
  session?: boolean;
  twoFactorVerified?: boolean;
  adminGateVerified?: boolean;
};

function makeReq(c: Ctx | null): AuthRequest {
  const req = {} as AuthRequest;
  if (c) {
    req.dbUser = { id: 7, role: c.role ?? 'admin', twoFactorEnabled: c.twoFactorEnabled ?? false } as AuthRequest['dbUser'];
    req.dbSession = (c.session ?? true) ? ({ id: 1 } as AuthRequest['dbSession']) : undefined;
    req.twoFactorVerified = c.twoFactorVerified ?? false;
    req.adminGateVerified = c.adminGateVerified ?? false;
  }
  return req;
}

function runRequireAdmin(c: Ctx | null) {
  let status = 200;
  let body: { code?: string } | undefined;
  let passed = false;
  const res = {
    status(s: number) {
      status = s;
      return this;
    },
    json(b: { code?: string }) {
      body = b;
      return this;
    },
  } as unknown as Response;
  requireAdmin(makeReq(c), res, (() => {
    passed = true;
  }) as NextFunction);
  return { status, code: body?.code, passed };
}

const fullAdmin: Ctx = { twoFactorEnabled: true, twoFactorVerified: true, adminGateVerified: true };

test('requireAdmin: fully verified administrator passes', () => {
  assert.deepEqual(runRequireAdmin(fullAdmin), { status: 200, code: undefined, passed: true });
});

test('requireAdmin: anonymous and non-admin users are refused', () => {
  assert.equal(runRequireAdmin(null).status, 401);
  const s = runRequireAdmin({ ...fullAdmin, role: 'student' });
  assert.equal(s.status, 403);
  assert.equal(s.passed, false);
});

test('requireAdmin: enrolled 2FA must be verified on this session', () => {
  const r = runRequireAdmin({ ...fullAdmin, twoFactorVerified: false });
  assert.deepEqual([r.status, r.code, r.passed], [403, 'TWO_FACTOR_REQUIRED', false]);
});

test('requireAdmin: the access code must be verified on a real session', () => {
  const noGate = runRequireAdmin({ ...fullAdmin, adminGateVerified: false });
  assert.deepEqual([noGate.status, noGate.code, noGate.passed], [403, 'ADMIN_GATE_REQUIRED', false]);
  const noSession = runRequireAdmin({ ...fullAdmin, session: false });
  assert.equal(noSession.status, 403);
  assert.equal(noSession.passed, false);
});

test('isAdminUser: admin powers need role, verified 2FA (when enrolled) and the access code', () => {
  const admin = { role: 'admin', twoFactorEnabled: true };
  assert.equal(isAdminUser(admin, true, true), true);
  assert.equal(isAdminUser(admin, false, true), false);
  assert.equal(isAdminUser(admin, true, false), false);
  assert.equal(isAdminUser({ role: 'student', twoFactorEnabled: true }, true, true), false);
  assert.equal(isAdminUser(null, true, true), false);
});

test('media uploads: 2FA is mandatory and verified, plus session and access code', () => {
  const ctx = (c: Ctx) => makeReq(c) as unknown as Parameters<typeof checkStrictAdminContext>[0];
  assert.equal(checkStrictAdminContext(ctx(fullAdmin)).ok, true);
  const cases: Array<[Ctx, string]> = [
    [{ ...fullAdmin, twoFactorEnabled: false }, 'TWO_FACTOR_REQUIRED'],
    [{ ...fullAdmin, twoFactorVerified: false }, 'TWO_FACTOR_REQUIRED'],
    [{ ...fullAdmin, adminGateVerified: false }, 'ADMIN_GATE_REQUIRED'],
    [{ ...fullAdmin, session: false }, 'SESSION_REQUIRED'],
    [{ ...fullAdmin, role: 'student' }, 'ADMIN_REQUIRED'],
  ];
  for (const [c, code] of cases) {
    const d = checkStrictAdminContext(ctx(c));
    assert.equal(d.ok, false);
    if (!d.ok) assert.equal(d.code, code);
  }
});
