import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Admin access code + mandatory administrator 2FA. DB-backed parts need a DISPOSABLE Postgres
// (DATABASE_URL): they replace the single admin_gate_settings row. Never run against production.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';
process.env.TWO_FACTOR_ENCRYPTION_KEY ||= 'test-only-two-factor-key-of-32-chars!!';

const run = crypto.randomBytes(4).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const createdUids: string[] = [];
let base = '';
let server: http.Server | null = null;

/** The old built-in hash, read from git history (it is no longer in the working tree). */
function legacyDefaultHashFromHistory(): string | null {
  try {
    const src = execFileSync('git', ['show', 'bea4b79:src/db/seed.ts'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return /INITIAL_ADMIN_GATE_CODE_HASH =\s*'([^']+)'/.exec(src)?.[1] ?? null;
  } catch {
    return null;
  }
}

function totpNow(secretB32: string, base32Decode: (s: string) => Buffer): string {
  const key = base32Decode(secretB32);
  const msg = Buffer.alloc(8);
  let counter = Math.floor(Date.now() / 1000 / 30);
  for (let i = 7; i >= 0; i--) {
    msg[i] = counter & 0xff;
    counter = Math.floor(counter / 256);
  }
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 0x0f;
  const code = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1_000_000).padStart(6, '0');
}

async function dbx() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function setGateRow(codeHash: string | null) {
  const { db, adminGateSettings } = await dbx();
  await db.delete(adminGateSettings);
  if (codeHash) await db.insert(adminGateSettings).values({ codeHash });
}

async function makeAdmin(label: string, twoFactor = false) {
  const { db, users, eq } = await dbx();
  const { getOrCreateUser } = await import('../../db/users.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
  const [row] = await db.update(users).set({ role: 'admin', twoFactorEnabled: twoFactor }).where(eq(users.id, u.id)).returning();
  return row;
}

async function session(userId: number, opts: Record<string, unknown>) {
  const { createDbSession } = await import('./sessions.ts');
  return createDbSession({ userId, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true, ...opts });
}

async function call(p: string, cookie: string, method = 'GET', body?: unknown) {
  const res = await fetch(base + p, {
    method,
    headers: withCsrf({
      'User-Agent': UA,
      'X-Requested-With': 'XMLHttpRequest',
      Cookie: cookie,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    }),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const newCookie = (res.headers.getSetCookie?.() ?? [])
    .map((c) => /^satly_session=([^;]+)/.exec(c)?.[1])
    .find((v) => v);
  return { status: res.status, json, newCookie: newCookie ? `satly_session=${newCookie}` : null };
}

before(async () => {
  if (!hasDb) return;
  const express = (await import('express')).default;
  const { requireAuth, requireAdmin } = await import('../../middleware/auth.ts');
  const authRouter = (await import('../routes/auth.ts')).default;
  const app = express();
  app.set('trust proxy', ['loopback']);
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.get('/api/admin-area', requireAuth, requireAdmin, (_req, res) => res.json({ ok: true }));
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, inArray } = await dbx();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  await setGateRow(null).catch(() => {});
});

test('no bcrypt hash is hard-coded anywhere in src/ or server.ts', () => {
  const files: string[] = ['server.ts'];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(ts|tsx)$/.test(e.name)) files.push(f);
    }
  };
  walk('src');
  for (const f of files) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/, `${f} contains a bcrypt hash`);
  }
});

test('validateAdminAccessCode enforces the access code policy', async () => {
  const { validateAdminAccessCode } = await import('./adminGateConfig.ts');
  for (const bad of ['', '123456', '12345678', 'short1!', 'has space 1', 'x'.repeat(65), 'tab\there1']) {
    assert.equal(validateAdminAccessCode(bad).ok, false, `${JSON.stringify(bad)} should be rejected`);
  }
  for (const good of ['abcdefgh', 'Gate-Code-2026', 'S3cure!Admin', 'x'.repeat(64)]) {
    assert.equal(validateAdminAccessCode(good).ok, true, `${good} should be accepted`);
  }
});

test('isLegacyDefaultGateHash recognizes only the old committed default', async (t) => {
  const { isLegacyDefaultGateHash } = await import('./adminGateConfig.ts');
  const bcrypt = (await import('bcryptjs')).default;
  assert.equal(isLegacyDefaultGateHash(await bcrypt.hash('Some-New-Code-1', 4)), false);
  assert.equal(isLegacyDefaultGateHash(''), false);
  const legacy = legacyDefaultHashFromHistory();
  if (!legacy) return t.skip('git history unavailable');
  assert.equal(isLegacyDefaultGateHash(legacy), true);
});

test('gate config: unconfigured without ADMIN_ACCESS_CODE; invalid codes rejected; valid code seeds', { skip }, async () => {
  const { ensureAdminGateConfigured } = await import('./adminGateConfig.ts');
  const { db, adminGateSettings } = await dbx();
  const bcrypt = (await import('bcryptjs')).default;
  await setGateRow(null);

  assert.deepEqual(await ensureAdminGateConfigured({}), { status: 'unconfigured', action: 'none', envCodeProblem: undefined });
  assert.equal((await db.select().from(adminGateSettings)).length, 0, 'no fallback code may be inserted');

  const weak = await ensureAdminGateConfigured({ ADMIN_ACCESS_CODE: '123456' });
  assert.equal(weak.status, 'unconfigured');
  assert.match(weak.envCodeProblem || '', /rejected/);
  assert.equal((await db.select().from(adminGateSettings)).length, 0);

  const seeded = await ensureAdminGateConfigured({ ADMIN_ACCESS_CODE: 'Seed-Code-2026!' });
  assert.equal(seeded.action, 'seeded');
  const [row] = await db.select().from(adminGateSettings);
  assert.equal(await bcrypt.compare('Seed-Code-2026!', row.codeHash), true);
  assert.equal(row.alertPhone, '', 'no hard-coded phone number is stored');

  // A code changed later from the dashboard is NOT overwritten by the env on restart.
  await db.update(adminGateSettings).set({ codeHash: await bcrypt.hash('Changed-In-UI-1', 4) });
  const again = await ensureAdminGateConfigured({ ADMIN_ACCESS_CODE: 'Seed-Code-2026!' });
  assert.equal(again.action, 'none');
  const [row2] = await db.select().from(adminGateSettings);
  assert.equal(await bcrypt.compare('Changed-In-UI-1', row2.codeHash), true);
});

test('gate config: legacy default is refused until rotated, rotation revokes existing unlocks', { skip }, async (t) => {
  const legacy = legacyDefaultHashFromHistory();
  if (!legacy) return t.skip('git history unavailable');
  const { ensureAdminGateConfigured } = await import('./adminGateConfig.ts');
  const { db, adminGateSettings, userSessions, eq } = await dbx();
  const bcrypt = (await import('bcryptjs')).default;
  await setGateRow(legacy);

  const admin = await makeAdmin('legacy', true);
  const unlocked = await session(admin.id, { twoFactorVerified: true, adminGateVerified: true });

  assert.equal((await ensureAdminGateConfigured({})).status, 'rotation_required');
  // HTTP: unlocks are refused while the public default is in place (fail closed).
  const locked = await session(admin.id, { twoFactorVerified: true });
  const r = await call('/api/auth/admin-gate/verify', `satly_session=${locked.rawToken}`, 'POST', { code: 'whatever-123' });
  assert.equal(r.status, 503, JSON.stringify(r.json));
  assert.equal(r.json.code, 'ADMIN_GATE_NOT_CONFIGURED');

  // Recovery procedure: set ADMIN_ACCESS_CODE and restart.
  const rotated = await ensureAdminGateConfigured({ ADMIN_ACCESS_CODE: 'Rotated-Code-77' });
  assert.equal(rotated.action, 'rotated_legacy_default');
  const [row] = await db.select().from(adminGateSettings);
  assert.equal(await bcrypt.compare('Rotated-Code-77', row.codeHash), true);
  const [s] = await db.select().from(userSessions).where(eq(userSessions.id, unlocked.session.id));
  assert.equal(s.adminGateVerified, false, 'unlocks granted under the old code are revoked');
});

test('gate config: ADMIN_ACCESS_CODE_RESET break-glass replaces a forgotten code exactly once', { skip }, async () => {
  const { ensureAdminGateConfigured } = await import('./adminGateConfig.ts');
  const { db, adminGateSettings } = await dbx();
  const bcrypt = (await import('bcryptjs')).default;
  await setGateRow(await bcrypt.hash('Forgotten-Code-1', 4));
  const env = { ADMIN_ACCESS_CODE: 'Recovery-Code-9', ADMIN_ACCESS_CODE_RESET: 'true' };
  assert.equal((await ensureAdminGateConfigured(env)).action, 'reset_from_env');
  const [row] = await db.select().from(adminGateSettings);
  assert.equal(await bcrypt.compare('Recovery-Code-9', row.codeHash), true);
  // Restart with the flag still set: no rewrite, no repeated revocation.
  assert.equal((await ensureAdminGateConfigured(env)).action, 'none');
  // Invalid code with reset flag: nothing changes.
  assert.equal((await ensureAdminGateConfigured({ ADMIN_ACCESS_CODE: '1234', ADMIN_ACCESS_CODE_RESET: 'true' })).action, 'none');
});

test('admin without 2FA is refused admin access, then can self-enroll after the access code', { skip }, async () => {
  const { ensureAdminGateConfigured } = await import('./adminGateConfig.ts');
  const { base32Decode } = await import('./totp.ts');
  const { isAdminUser } = await import('./dbPermissions.ts');
  await setGateRow(null);
  await ensureAdminGateConfigured({ ADMIN_ACCESS_CODE: 'Enroll-Flow-Code1' });

  const admin = await makeAdmin('no2fa', false);
  assert.equal(isAdminUser(admin, true, true), false, 'admin powers need enrolled 2FA');

  // Before the access code: enrollment refused, admin area refused.
  const s0 = await session(admin.id, { twoFactorVerified: true });
  let cookie = `satly_session=${s0.rawToken}`;
  assert.equal((await call('/api/auth/2fa/setup', cookie, 'POST', {})).json.code, 'ADMIN_GATE_REQUIRED');

  // Wrong then correct access code.
  assert.equal((await call('/api/auth/admin-gate/verify', cookie, 'POST', { code: 'Wrong-Code-0000' })).status, 400);
  const unlock = await call('/api/auth/admin-gate/verify', cookie, 'POST', { code: 'Enroll-Flow-Code1' });
  assert.equal(unlock.status, 200, JSON.stringify(unlock.json));
  cookie = unlock.newCookie!;

  // Unlocked but no 2FA: still no admin access (was: allowed).
  const denied = await call('/api/admin-area', cookie);
  assert.equal(denied.status, 403);
  assert.equal(denied.json.code, 'ADMIN_2FA_REQUIRED');

  // Self-service enrollment.
  const setup = await call('/api/auth/2fa/setup', cookie, 'POST', {});
  assert.equal(setup.status, 200, JSON.stringify(setup.json));
  const code = totpNow(String(setup.json.manualSecret), base32Decode);
  const enable = await call('/api/auth/2fa/enable', cookie, 'POST', { code });
  assert.equal(enable.status, 200, JSON.stringify(enable.json));
  assert.equal((enable.json.backupCodes as unknown[]).length, 8);

  const ok = await call('/api/admin-area', cookie);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
});

test('admin with 2FA enabled but not verified on this session is refused', { skip }, async () => {
  const admin = await makeAdmin('unverified2fa', true);
  const s = await session(admin.id, { twoFactorVerified: false, adminGateVerified: true });
  const r = await call('/api/admin-area', `satly_session=${s.rawToken}`);
  assert.equal(r.status, 403);
  assert.equal(r.json.code, 'TWO_FACTOR_REQUIRED');
});

test('operator recovery script resets a lost authenticator and revokes sessions', { skip }, async () => {
  const { db, users, userSessions, eq, and, isNull } = await dbx();
  const admin = await makeAdmin('lost2fa', true);
  await session(admin.id, { twoFactorVerified: true, adminGateVerified: true });

  const usage = spawnSync('npx', ['tsx', 'scripts/reset-admin-2fa.ts', '--email', admin.email], { encoding: 'utf8', env: process.env });
  assert.equal(usage.status, 2, 'refuses to run without --confirm');

  const res = spawnSync('npx', ['tsx', 'scripts/reset-admin-2fa.ts', '--email', admin.email.toUpperCase(), '--confirm'], {
    encoding: 'utf8',
    env: process.env,
  });
  assert.equal(res.status, 0, res.stderr);
  const [u] = await db.select().from(users).where(eq(users.id, admin.id));
  assert.equal(u.twoFactorEnabled, false);
  assert.equal(u.twoFactorSecretEnc, null);
  const live = await db
    .select()
    .from(userSessions)
    .where(and(eq(userSessions.userId, admin.id), isNull(userSessions.revokedAt)));
  assert.equal(live.length, 0, 'all sessions revoked');

  const student = spawnSync('npx', ['tsx', 'scripts/reset-admin-2fa.ts', '--email', `nobody.${run}@example.com`, '--confirm'], { encoding: 'utf8', env: process.env });
  assert.equal(student.status, 1);
});
