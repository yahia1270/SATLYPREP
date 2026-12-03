import assert from 'node:assert/strict';
import test from 'node:test';
import {
  type AdminClaimDeps,
  type ClaimAuditEvent,
  type ClaimDbUser,
  type ClaimFirebaseUser,
  _resetAdminClaimRetriesForTests,
  _resetSelfHealForTests,
  computeNextClaims,
  maybeSelfHealAdminClaim,
  scheduleAdminClaimSync,
  syncAdminClaimWith,
} from './adminClaims.ts';
import {
  BootstrapRefusal,
  bootstrapAdminClaim,
  reconcileAdminClaims,
} from './adminClaimsTools.ts';

function makeWorld(db: ClaimDbUser[], fb: ClaimFirebaseUser[]) {
  const claims = new Map(fb.map((u) => [u.uid, { ...(u.customClaims ?? {}) }]));
  const revoked: string[] = [];
  const audits: ClaimAuditEvent[] = [];
  const writes: Array<{ uid: string; claims: Record<string, unknown> | null }> = [];
  const state = { failSet: false, failGet: false };
  const getFb = async (uid: string) => {
    if (state.failGet) {
      throw Object.assign(new Error('boom secret@x.com'), { code: 'auth/internal-error' });
    }
    const u = fb.find((x) => x.uid === uid);
    return u ? { ...u, customClaims: claims.get(uid) ?? null } : null;
  };
  const deps: AdminClaimDeps = {
    loadDbUser: async (id) => db.find((u) => u.id === id) ?? null,
    getFirebaseUser: getFb,
    setCustomClaims: async (uid, c) => {
      if (state.failSet) throw Object.assign(new Error('nope'), { code: 'auth/quota' });
      writes.push({ uid, claims: c });
      claims.set(uid, c ?? {});
    },
    revokeRefreshTokens: async (uid) => {
      revoked.push(uid);
    },
    audit: async (e) => {
      audits.push(e);
    },
  };
  return { deps, claims, revoked, audits, writes, state, getFb };
}

const admin: ClaimDbUser = {
  id: 1,
  uid: 'uidAdmin1',
  email: 'A@x.com',
  role: 'admin',
  emailVerified: true,
};
const student: ClaimDbUser = {
  id: 2,
  uid: 'uidStud01',
  email: 's@x.com',
  role: 'student',
  emailVerified: true,
};
const fbAdmin = (o: Partial<ClaimFirebaseUser> = {}): ClaimFirebaseUser => ({
  uid: 'uidAdmin1',
  email: 'a@x.com',
  emailVerified: true,
  customClaims: null,
  ...o,
});
const fbStudent = (o: Partial<ClaimFirebaseUser> = {}): ClaimFirebaseUser => ({
  uid: 'uidStud01',
  email: 's@x.com',
  emailVerified: true,
  customClaims: null,
  ...o,
});

test('computeNextClaims keeps unrelated claims and removes admin key on revoke', () => {
  assert.deepEqual(computeNextClaims({ plan: 'x' }, true), { plan: 'x', admin: true });
  assert.deepEqual(computeNextClaims({ plan: 'x', admin: true }, false), { plan: 'x' });
  assert.deepEqual(computeNextClaims(null, false), {});
});

test('admin receives the claim; unrelated claims survive', async () => {
  const w = makeWorld([admin], [fbAdmin({ customClaims: { beta: 1 } })]);
  const r = await syncAdminClaimWith(w.deps, 1, 't');
  assert.equal(r.status, 'granted');
  assert.deepEqual(w.claims.get('uidAdmin1'), { beta: 1, admin: true });
  assert.equal(w.audits[0].eventType, 'ADMIN_CLAIM_GRANTED');
  assert.equal(w.revoked.length, 0);
});

test('student never receives the claim', async () => {
  const w = makeWorld([student], [fbStudent()]);
  const r = await syncAdminClaimWith(w.deps, 2);
  assert.equal(r.status, 'unchanged');
  assert.equal(w.writes.length, 0);
});

test('demotion removes the claim, keeps other claims, revokes refresh tokens', async () => {
  const demoted = { ...admin, role: 'student' };
  const w = makeWorld([demoted], [fbAdmin({ customClaims: { admin: true, beta: 1 } })]);
  const r = await syncAdminClaimWith(w.deps, 1);
  assert.equal(r.status, 'revoked');
  assert.deepEqual(w.claims.get('uidAdmin1'), { beta: 1 });
  assert.deepEqual(w.revoked, ['uidAdmin1']);
});

test('unverified or disabled accounts cannot become admin uploaders', async () => {
  const cases: Array<[ClaimDbUser, ClaimFirebaseUser]> = [
    [{ ...admin, emailVerified: false }, fbAdmin()],
    [admin, fbAdmin({ emailVerified: false })],
    [admin, fbAdmin({ disabled: true })],
  ];
  for (const [dbUser, fb] of cases) {
    const w = makeWorld([dbUser], [fb]);
    await syncAdminClaimWith(w.deps, 1);
    assert.equal(w.claims.get('uidAdmin1')?.admin, undefined);
  }
});

test('an existing claim is revoked when the Firebase email differs from PostgreSQL', async () => {
  const w = makeWorld([admin], [fbAdmin({ email: 'other@x.com', customClaims: { admin: true } })]);
  const r = await syncAdminClaimWith(w.deps, 1);
  assert.equal(r.status, 'identity_mismatch');
  assert.equal(w.claims.get('uidAdmin1')?.admin, undefined);
});

test('missing Firebase account and missing user are handled without error', async () => {
  const w = makeWorld([admin], []);
  assert.equal((await syncAdminClaimWith(w.deps, 1)).status, 'no_firebase_account');
  assert.equal((await syncAdminClaimWith(w.deps, 99)).status, 'user_not_found');
});

test('Firebase failures never throw, report inconsistency, and log no sensitive data', async () => {
  const w = makeWorld([admin], [fbAdmin()]);
  w.state.failSet = true;
  const r = await syncAdminClaimWith(w.deps, 1, 'src');
  assert.deepEqual(r, { status: 'failed', consistent: false });
  const ev = w.audits.at(-1)!;
  assert.equal(ev.eventType, 'ADMIN_CLAIM_SYNC_FAILED');
  assert.equal(JSON.stringify(ev).includes('@'), false);
  w.state.failGet = true;
  assert.equal((await syncAdminClaimWith(w.deps, 1)).status, 'failed');
});

test('retry schedule converges after a transient failure and dedupes', async () => {
  _resetAdminClaimRetriesForTests();
  const w = makeWorld([admin], [fbAdmin()]);
  w.state.failSet = true;
  const done = new Promise<string>((resolve) =>
    scheduleAdminClaimSync(1, 't', {
      deps: w.deps,
      delaysMs: [20, 20, 20],
      onDone: (r) => resolve(r.status),
    })
  );
  scheduleAdminClaimSync(1, 'dup', { deps: w.deps, delaysMs: [5] }); // ignored while pending
  setTimeout(() => {
    w.state.failSet = false;
  }, 10);
  // Retry timers are unref()'d so they never hold a server process open. Keep this test's event
  // loop alive while it waits, or Node ends the file early and cancels this and every later test.
  const keepAlive = setInterval(() => {}, 1_000);
  try {
    assert.equal(await done, 'granted');
  } finally {
    clearInterval(keepAlive);
  }
  assert.equal(w.claims.get('uidAdmin1')?.admin, true);
});

test('self-heal triggers only on drift and respects the cooldown', () => {
  _resetSelfHealForTests();
  const calls: number[] = [];
  const sched = (id: number) => {
    calls.push(id);
  };
  const a = { id: 1, role: 'admin', emailVerified: true };
  assert.equal(maybeSelfHealAdminClaim(a, { admin: true }, 1, sched), false);
  assert.equal(maybeSelfHealAdminClaim(a, {}, 1000, sched), true);
  assert.equal(maybeSelfHealAdminClaim(a, {}, 2000, sched), false);
  const s = { id: 2, role: 'student', emailVerified: true };
  assert.equal(maybeSelfHealAdminClaim(s, { admin: true }, 3000, sched), true);
  assert.deepEqual(calls, [1, 2]);
});

function bootstrapDeps(w: ReturnType<typeof makeWorld>, dbUsers: ClaimDbUser[]) {
  return {
    loadDbUserByUid: async (u: string) => dbUsers.find((x) => x.uid === u) ?? null,
    getFirebaseUser: w.getFb,
    setCustomClaims: w.deps.setCustomClaims,
    audit: w.deps.audit,
  };
}

test('bootstrap refuses non-admin PostgreSQL users and never promotes', async () => {
  const w = makeWorld([student], [fbStudent()]);
  const bd = bootstrapDeps(w, [student]);
  await assert.rejects(bootstrapAdminClaim(bd, { uid: 'uidStud01', write: true }), BootstrapRefusal);
  await assert.rejects(bootstrapAdminClaim(bd, { uid: 'unknown-uid-1', write: true }), BootstrapRefusal);
  await assert.rejects(bootstrapAdminClaim(bd, { uid: 'bad uid!', write: true }), BootstrapRefusal);
  assert.equal(w.writes.length, 0);
});

test('bootstrap: validate-only writes nothing; write grants and audits; mismatches refused', async () => {
  const w = makeWorld([admin], [fbAdmin({ customClaims: { beta: 1 } })]);
  const bd = bootstrapDeps(w, [admin]);
  assert.equal((await bootstrapAdminClaim(bd, { uid: 'uidAdmin1', write: false })).wrote, false);
  assert.equal(w.writes.length, 0);
  assert.equal((await bootstrapAdminClaim(bd, { uid: 'uidAdmin1', write: true })).wrote, true);
  assert.deepEqual(w.claims.get('uidAdmin1'), { beta: 1, admin: true });
  assert.equal(w.audits.at(-1)!.eventType, 'ADMIN_CLAIM_BOOTSTRAP');

  const w2 = makeWorld([admin], [fbAdmin({ email: 'x@y.com' })]);
  await assert.rejects(
    bootstrapAdminClaim(bootstrapDeps(w2, [admin]), { uid: 'uidAdmin1', write: true }),
    BootstrapRefusal
  );
  const w3 = makeWorld([admin], [fbAdmin({ emailVerified: false })]);
  await assert.rejects(
    bootstrapAdminClaim(bootstrapDeps(w3, [admin]), { uid: 'uidAdmin1', write: true }),
    BootstrapRefusal
  );
  const w4 = makeWorld([{ ...admin, emailVerified: false }], [fbAdmin()]);
  await assert.rejects(
    bootstrapAdminClaim(bootstrapDeps(w4, [{ ...admin, emailVerified: false }]), {
      uid: 'uidAdmin1',
      write: true,
    }),
    BootstrapRefusal
  );
});

function reconcileDeps(
  w: ReturnType<typeof makeWorld>,
  dbAdmins: ClaimDbUser[],
  all: ClaimFirebaseUser[],
  pageSize = 1
) {
  return {
    listDbAdmins: async () => dbAdmins,
    listFirebaseUsers: async (token?: string) => {
      const start = token ? Number(token) : 0;
      const slice = all
        .slice(start, start + pageSize)
        .map((u) => ({ ...u, customClaims: w.claims.get(u.uid) ?? null }));
      const next = start + pageSize < all.length ? String(start + pageSize) : undefined;
      return { users: slice, nextPageToken: next };
    },
    getFirebaseUser: w.getFb,
    setCustomClaims: w.deps.setCustomClaims,
    revokeRefreshTokens: w.deps.revokeRefreshTokens,
    audit: w.deps.audit,
  };
}

test('reconcile: dry-run reports drift across pages and changes nothing', async () => {
  const all = [fbAdmin(), fbStudent({ customClaims: { admin: true, beta: 1 } })];
  const w = makeWorld([admin, student], all);
  const rep = await reconcileAdminClaims(reconcileDeps(w, [admin], all), { apply: false });
  assert.equal(rep.firebaseUsersScanned, 2);
  assert.deepEqual(rep.missingClaim.map((m) => m.uid), ['uidAdmin1']);
  assert.deepEqual(rep.unauthorizedClaim.map((m) => m.uid), ['uidStud01']);
  assert.equal(rep.dryRun, true);
  assert.equal(w.writes.length, 0);
  assert.equal(w.revoked.length, 0);
});

test('reconcile apply grants missing, revokes unauthorized, keeps other claims', async () => {
  const all = [fbAdmin(), fbStudent({ customClaims: { admin: true, beta: 1 } })];
  const w = makeWorld([admin, student], all);
  const rep = await reconcileAdminClaims(reconcileDeps(w, [admin], all), { apply: true });
  assert.deepEqual(rep.applied, { granted: 1, revoked: 1, failed: 0 });
  assert.equal(w.claims.get('uidAdmin1')?.admin, true);
  assert.deepEqual(w.claims.get('uidStud01'), { beta: 1 });
  assert.deepEqual(w.revoked, ['uidStud01']);
});
