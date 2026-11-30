import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { after } from 'node:test';
import express from 'express';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/index.ts';
import { subscriptions, trialClaims, users } from '../../db/schema.ts';
import { getOrCreateUser } from '../../db/users.ts';
import { canonicalizeEmail } from '../../lib/emailCanonical.ts';
import { requireAuth } from '../../middleware/auth.ts';
import authRouter from '../routes/auth.ts';
import { computeSubscriptionEntitlement, getEffectiveSubscription } from './analytics.ts';
import { evaluateAbuseRiskScore, hashAntiAbuseSignal } from './antiAbuse.ts';
import {
  TRIAL_DURATION_HOURS,
  TRIAL_DURATION_MS,
  activateServerTrialForUser,
  computeTrialWindow,
  evaluateServerTrialEligibility,
  isTrialWindowActive,
} from './trialService.ts';
import { verifyTurnstileToken } from './turnstile.ts';

// The trial and auth-endpoint tests write to the database: they need a DISPOSABLE Postgres
// (DATABASE_URL; scripts/run-tests.mjs only sets it from TEST_DATABASE_URL).
const dbSkip = process.env.DATABASE_URL ? false : 'DATABASE_URL not set (needs a disposable test database)';

const createdUserIds: number[] = [];
const createdClaimCanonicals: string[] = [];

after(async () => {
  if (createdClaimCanonicals.length > 0) {
    await db
      .delete(trialClaims)
      .where(inArray(trialClaims.canonicalEmail, createdClaimCanonicals))
      .catch(() => {});
  }
  if (createdUserIds.length > 0) {
    await db
      .delete(users)
      .where(inArray(users.id, createdUserIds))
      .catch(() => {});
  }
  // Close the pool so this file ends as soon as its tests do (open sockets keep Node running).
  await pool.end().catch(() => {});
});

async function withSavedEnv(vars: Record<string, string | undefined>, fn: () => Promise<void>) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function createIsolatedServer(app: express.Express) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('Cloudflare Turnstile verification enforces token validity, action matching, replay protection, and safe fallback', async () => {
  await withSavedEnv(
    {
      VITE_TURNSTILE_SITE_KEY: undefined,
      TURNSTILE_SITE_KEY: undefined,
      TURNSTILE_SECRET_KEY: undefined,
    },
    async () => {
      const unconfigured = await verifyTurnstileToken({ token: undefined });
      assert.equal(unconfigured.ok, true);
      assert.equal(unconfigured.bypassed, true);
    }
  );

  await withSavedEnv(
    {
      VITE_TURNSTILE_SITE_KEY: '0x4AAAAAAATESTSITEKEY',
      TURNSTILE_SECRET_KEY: '0x4AAAAAAATESTSECRETKEY',
    },
    async () => {
      const missing = await verifyTurnstileToken({ token: '' });
      assert.equal(missing.ok, false);
      assert.equal(missing.status, 400);
      assert.equal(missing.code, 'TURNSTILE_REQUIRED');

      const mockSuccessFetcher: typeof fetch = async (_url, init) => {
        const body = String(init?.body || '');
        assert.match(body, /secret=0x4AAAAAAATESTSECRETKEY/);
        assert.match(body, /remoteip=203\.0\.113\.10/);
        return new Response(
          JSON.stringify({ success: true, action: 'signup', hostname: 'satlyprep.test' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const validToken = 'valid-turnstile-token-value-123456';
      const passed = await verifyTurnstileToken({
        token: validToken,
        remoteIp: '203.0.113.10',
        expectedAction: 'signup',
        fetcher: mockSuccessFetcher,
      });
      assert.equal(passed.ok, true);

      // Single-use replay protection must block re-submitting the exact same token
      const replayed = await verifyTurnstileToken({
        token: validToken,
        remoteIp: '203.0.113.10',
        expectedAction: 'signup',
        fetcher: mockSuccessFetcher,
      });
      assert.equal(replayed.ok, false);
      assert.equal(replayed.status, 403);
      assert.equal(replayed.code, 'TURNSTILE_REPLAYED');

      // Wrong expectedAction must fail verification
      const actionMismatch = await verifyTurnstileToken({
        token: 'fresh-action-mismatch-token-789012',
        remoteIp: '203.0.113.10',
        expectedAction: 'trial_start',
        fetcher: mockSuccessFetcher,
      });
      assert.equal(actionMismatch.ok, false);
      assert.equal(actionMismatch.status, 403);
      assert.equal(actionMismatch.code, 'TURNSTILE_ACTION_MISMATCH');

      // Cloudflare rejecting token must fail
      const failed = await verifyTurnstileToken({
        token: 'rejected-turnstile-token-345678',
        fetcher: async () =>
          new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
            status: 200,
          }),
      });
      assert.equal(failed.ok, false);
      assert.equal(failed.status, 403);
      assert.equal(failed.code, 'TURNSTILE_FAILED');

      // Upstream error must fail safely (never silently pass)
      const unavailable = await verifyTurnstileToken({
        token: 'upstream-error-token-901234',
        fetcher: async () => new Response('Bad Gateway', { status: 502 }),
      });
      assert.equal(unavailable.ok, false);
      assert.equal(unavailable.status, 502);
      assert.equal(unavailable.code, 'TURNSTILE_UNAVAILABLE');
    }
  );
});

test('Device fingerprinting acts strictly as a supplementary risk signal and never sole-blocks accounts', () => {
  const sharedFp = evaluateAbuseRiskScore({
    email: 'legit.sibling@gmail.com',
    recentSameIpClaims: 0,
    recentSameDeviceClaims: 5,
    hasDeviceFingerprint: true,
  });

  assert.equal(sharedFp.blockedSolelyByDeviceFingerprint, false);
  assert.ok(sharedFp.riskScore > 0);
  assert.ok(sharedFp.riskReasons.includes('shared_device_frequent_supplementary'));

  const hashA = hashAntiAbuseSignal('device', 'fp-12345');
  const hashB = hashAntiAbuseSignal('device', 'fp-12345');
  const hashC = hashAntiAbuseSignal('ip', 'fp-12345');
  assert.ok(hashA && hashA.length === 64);
  assert.equal(hashA, hashB);
  assert.notEqual(hashA, hashC);
  assert.equal(hashAntiAbuseSignal('ip', 'unknown'), null);
});

test('Server-side 72-hour trial window, expiration downgrade, email verification requirement, and anti-duplicate enforcement', { skip: dbSkip }, async () => {
  const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  const rawEmail = `Satly.TestStudent.${uniqueSuffix}+first@gmail.com`;
  const aliasEmail = `satlyteststudent${uniqueSuffix}+secondattempt@googlemail.com`;
  const canonical = canonicalizeEmail(rawEmail);
  assert.equal(canonical, canonicalizeEmail(aliasEmail));
  createdClaimCanonicals.push(canonical);

  // Check pure timing window math first
  const start = new Date('2026-11-01T10:00:00.000Z');
  const win = computeTrialWindow(start);
  assert.equal(TRIAL_DURATION_HOURS, 72);
  assert.equal(win.expiresAt.getTime() - win.startedAt.getTime(), TRIAL_DURATION_MS);
  assert.equal(isTrialWindowActive(win.startedAt, win.expiresAt, start), true);
  assert.equal(
    isTrialWindowActive(win.startedAt, win.expiresAt, new Date(start.getTime() + TRIAL_DURATION_MS - 1)),
    true
  );
  assert.equal(
    isTrialWindowActive(win.startedAt, win.expiresAt, new Date(start.getTime() + TRIAL_DURATION_MS)),
    false
  );

  // 1. Create an UNVERIFIED student user directly in PostgreSQL
  const [unverifiedUser] = await db
    .insert(users)
    .values({
      uid: `test_unverified_${uniqueSuffix}`,
      email: rawEmail.toLowerCase(),
      canonicalEmail: canonical,
      emailVerified: false,
      trialUsed: false,
      displayName: 'Test Unverified Student',
      role: 'student',
    })
    .returning();
  createdUserIds.push(unverifiedUser.id);

  // Must NOT be allowed a trial while emailVerified is false
  const blockedUnverified = await activateServerTrialForUser({
    userId: unverifiedUser.id,
    ipAddress: '198.51.100.12',
    deviceFingerprintHash: 'shared-school-computer-fp',
  });
  assert.equal(blockedUnverified.ok, false);
  assert.equal(blockedUnverified.status, 403);
  assert.equal(blockedUnverified.code, 'EMAIL_NOT_VERIFIED');

  // 2. Verify email and activate 72-hour trial despite shared device fingerprint signal
  await db.update(users).set({ emailVerified: true }).where(eq(users.id, unverifiedUser.id));

  const activatedAt = new Date();
  const activation = await activateServerTrialForUser({
    userId: unverifiedUser.id,
    ipAddress: '198.51.100.12',
    deviceFingerprintHash: 'shared-school-computer-fp',
    now: activatedAt,
  });
  assert.equal(activation.ok, true);
  if (!activation.ok) return;

  const startedMs = new Date(activation.trialStartedAt).getTime();
  const expiresMs = new Date(activation.trialExpiresAt).getTime();
  assert.equal(expiresMs - startedMs, TRIAL_DURATION_MS);

  // Confirm DB timestamps stored on user & trial_claims
  const [persistedUser] = await db.select().from(users).where(eq(users.id, unverifiedUser.id));
  assert.equal(persistedUser.trialUsed, true);
  assert.equal(persistedUser.trialStartedAt?.getTime(), startedMs);
  assert.equal(persistedUser.trialExpiresAt?.getTime(), expiresMs);

  const [persistedClaim] = await db
    .select()
    .from(trialClaims)
    .where(eq(trialClaims.canonicalEmail, canonical));
  assert.ok(persistedClaim);
  assert.equal(persistedClaim.trialStartedAt.getTime(), startedMs);
  assert.equal(persistedClaim.trialExpiresAt.getTime(), expiresMs);

  const activeEntitlement = computeSubscriptionEntitlement(activation.subscription);
  assert.equal(activeEntitlement.isPremium, true);

  // 3. Simulate trial expiration in database (e.g. >72h elapsed; clearing cookies cannot reset it)
  const pastStart = new Date(Date.now() - 80 * 60 * 60 * 1000);
  const pastEnd = new Date(pastStart.getTime() + TRIAL_DURATION_MS);
  await db
    .update(subscriptions)
    .set({ currentPeriodStart: pastStart, currentPeriodEnd: pastEnd })
    .where(eq(subscriptions.userId, unverifiedUser.id));
  await db
    .update(users)
    .set({ trialStartedAt: pastStart, trialExpiresAt: pastEnd })
    .where(eq(users.id, unverifiedUser.id));

  const expiredSub = await getEffectiveSubscription(unverifiedUser.id);
  assert.equal(expiredSub.plan, 'free');
  assert.equal(expiredSub.status, 'expired');
  assert.equal(computeSubscriptionEntitlement(expiredSub).isPremium, false);

  // Re-activating trial on the same account fails
  const secondTrialSameAccount = await activateServerTrialForUser({
    userId: unverifiedUser.id,
  });
  assert.equal(secondTrialSameAccount.ok, false);
  assert.equal(secondTrialSameAccount.code, 'TRIAL_ALREADY_USED');

  // 4. Duplicate registration via Gmail dot/+tag alias on a brand-new account is blocked by canonical trial_claims
  const [aliasUser] = await db
    .insert(users)
    .values({
      uid: `test_alias_${uniqueSuffix}`,
      email: aliasEmail,
      canonicalEmail: canonical,
      emailVerified: true,
      trialUsed: false,
      displayName: 'Alias Account',
      role: 'student',
    })
    .returning();
  createdUserIds.push(aliasUser.id);

  const aliasEligibility = await evaluateServerTrialEligibility({ userId: aliasUser.id });
  assert.equal(aliasEligibility.eligible, false);
  assert.equal(aliasEligibility.code, 'TRIAL_ALREADY_CLAIMED_FOR_EMAIL');

  const aliasAttempt = await activateServerTrialForUser({ userId: aliasUser.id });
  assert.equal(aliasAttempt.ok, false);
  assert.equal(aliasAttempt.code, 'TRIAL_ALREADY_CLAIMED_FOR_EMAIL');

  // 5. Account deletion + re-registration via getOrCreateUser automatically inherits prior trial_claims
  await db.delete(users).where(eq(users.id, unverifiedUser.id));
  await db.delete(users).where(eq(users.id, aliasUser.id));

  const recreatedUser = await getOrCreateUser({
    uid: `test_recreated_${uniqueSuffix}`,
    email: rawEmail,
    emailVerified: true,
    displayName: 'Re-registered Student',
  });
  createdUserIds.push(recreatedUser.id);
  assert.equal(recreatedUser.trialUsed, true);
  assert.ok(recreatedUser.trialStartedAt);
  assert.ok(recreatedUser.trialExpiresAt);

  const recreatedAttempt = await activateServerTrialForUser({ userId: recreatedUser.id });
  assert.equal(recreatedAttempt.ok, false);
});

test('Auth registration and login endpoints enforce Turnstile config privacy, disposable blocking, shared-device leniency, and rate limiting', { skip: dbSkip }, async () => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.get('/api/protected-check', requireAuth, (_req, res) => {
    res.json({ ok: true });
  });

  const srv = await createIsolatedServer(app);
  try {
    await withSavedEnv(
      {
        VITE_TURNSTILE_SITE_KEY: '0x4AAAAAAPUBLICSITEKEY',
        TURNSTILE_SECRET_KEY: '0x4AAAAAPRIVATESECRET',
      },
      async () => {
        // Security config endpoint exposes ONLY site key, never secret
        const cfgRes = await fetch(`${srv.baseUrl}/api/auth/security-config`);
        assert.equal(cfgRes.status, 200);
        const cfgText = await cfgRes.text();
        assert.doesNotMatch(cfgText, /0x4AAAAAPRIVATESECRET/);
        const cfg = JSON.parse(cfgText) as { turnstileEnabled: boolean; turnstileSiteKey: string };
        assert.equal(cfg.turnstileEnabled, true);
        assert.equal(cfg.turnstileSiteKey, '0x4AAAAAAPUBLICSITEKEY');

        // Registration without Turnstile token must fail when Turnstile is enabled
        const noTokenRes = await fetch(`${srv.baseUrl}/api/auth/register-attempt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '198.51.100.77',
          },
          body: JSON.stringify({
            email: `legit.student.${Date.now()}@gmail.com`,
            password: 'Correct-Horse-Battery-9', // register-attempt now enforces the password policy server-side
            deviceFingerprintHash: 'same-device-hash-xyz',
          }),
        });
        assert.equal(noTokenRes.status, 400);
      }
    );

    // Without Turnstile keys configured (local dev), test rate limits & disposable email checks directly
    await withSavedEnv(
      {
        VITE_TURNSTILE_SITE_KEY: undefined,
        TURNSTILE_SITE_KEY: undefined,
        TURNSTILE_SECRET_KEY: undefined,
      },
      async () => {
        // Disposable email blocked immediately
        const disposableRes = await fetch(`${srv.baseUrl}/api/auth/register-attempt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '198.51.100.88',
          },
          body: JSON.stringify({
            email: 'bot@mailinator.com',
            password: 'Correct-Horse-Battery-9', // register-attempt now enforces the password policy server-side
            deviceFingerprintHash: 'fp-shared-classroom-pc',
          }),
        });
        assert.equal(disposableRes.status, 400);
        const disposableBody = (await disposableRes.json()) as { code?: string };
        assert.equal(disposableBody.code, 'DISPOSABLE_EMAIL_NOT_ALLOWED');

        // Unauthenticated / unverified request to protected endpoint is rejected
        const protectedRes = await fetch(`${srv.baseUrl}/api/protected-check`);
        assert.equal(protectedRes.status, 401);

        // Registration rate limiting triggers HTTP 429 after 4 attempts on same email
        const rlEmail = `ratelimit.reg.${Date.now()}@gmail.com`;
        for (let i = 0; i < 4; i++) {
          const r = await fetch(`${srv.baseUrl}/api/auth/register-attempt`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': `198.51.100.${100 + i}`,
            },
            body: JSON.stringify({
              email: rlEmail,
              password: 'Correct-Horse-Battery-9', // register-attempt now enforces the password policy server-side
              deviceFingerprintHash: 'fp-shared-classroom-pc',
            }),
          });
          assert.equal(r.status, 200);
        }
        const regLimited = await fetch(`${srv.baseUrl}/api/auth/register-attempt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '198.51.100.105',
          },
          body: JSON.stringify({
            email: rlEmail,
            password: 'Correct-Horse-Battery-9', // register-attempt now enforces the password policy server-side
            deviceFingerprintHash: 'fp-shared-classroom-pc',
          }),
        });
        assert.equal(regLimited.status, 429);
        assert.ok(regLimited.headers.get('retry-after'));

        // Login rate limiting triggers HTTP 429 after 5 failures (blocked starting on attempt #6 and checks)
        const loginIp = '198.51.100.201';
        const loginEmail = `ratelimit.login.${Date.now()}@gmail.com`;
        for (let i = 0; i < 5; i++) {
          const r = await fetch(`${srv.baseUrl}/api/auth/login-attempt`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': loginIp,
            },
            body: JSON.stringify({ email: loginEmail, action: 'failure' }),
          });
          assert.equal(r.status, 200);
        }
        const sixthFail = await fetch(`${srv.baseUrl}/api/auth/login-attempt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': loginIp,
          },
          body: JSON.stringify({ email: loginEmail, action: 'failure' }),
        });
        assert.equal(sixthFail.status, 429);

        const subsequentCheck = await fetch(`${srv.baseUrl}/api/auth/login-attempt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': loginIp,
          },
          body: JSON.stringify({ email: loginEmail, action: 'check' }),
        });
        assert.equal(subsequentCheck.status, 429);
      }
    );
  } finally {
    await srv.close();
  }
});

test('Frontend source directories never reference TURNSTILE_SECRET_KEY or ANTI_ABUSE_HASH_SECRET', () => {
  const frontendDirs = ['src/components', 'src/pages', 'src/context', 'src/lib', 'src/hooks'];
  const forbidden = ['TURNSTILE_SECRET_KEY', 'ANTI_ABUSE_HASH_SECRET', 'challenges.cloudflare.com/turnstile/v0/siteverify'];

  const walk = (dir: string): string[] => {
    const absDir = path.resolve(process.cwd(), dir);
    if (!fs.existsSync(absDir)) return [];
    const results: string[] = [];
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) results.push(...walk(path.relative(process.cwd(), full)));
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) results.push(full);
    }
    return results;
  };

  for (const dir of frontendDirs) {
    for (const file of walk(dir)) {
      const content = fs.readFileSync(file, 'utf8');
      for (const secretName of forbidden) {
        assert.equal(
          content.includes(secretName),
          false,
          `Frontend file ${file} must not reference ${secretName}`
        );
      }
    }
  }
});
