import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after } from 'node:test';
import { eq, inArray } from 'drizzle-orm';

// Integration tests: they need a disposable Postgres with the app schema (DATABASE_URL).
// Never point DATABASE_URL at production when running tests.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const createdUids: string[] = [];
const run = crypto.randomBytes(4).toString('hex');

async function load() {
  const { db } = await import('./index.ts');
  const { users } = await import('./schema.ts');
  const mod = await import('./users.ts');
  return { db, users, ...mod };
}

function uid(label: string) {
  const id = `test-${run}-${label}`;
  createdUids.push(id);
  return id;
}

after(async () => {
  if (!hasDb || createdUids.length === 0) return;
  const { db, users } = await load();
  await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
});

test('normalizeEmailForMatch trims and lowercases without altering special characters', async () => {
  const { normalizeEmailForMatch } = await import('./users.ts');
  assert.equal(normalizeEmailForMatch('  Ahmed.Ali@Outlook.COM '), 'ahmed.ali@outlook.com');
  assert.equal(normalizeEmailForMatch('a_b%c+tag@x.io'), 'a_b%c+tag@x.io');
});

test('a verified email containing "_" cannot take over an account whose email differs at that position', { skip }, async () => {
  const { db, users, getOrCreateUser } = await load();
  const victimEmail = `ahmed.ali.${run}@outlook.com`;
  const victimUid = uid('victim');
  const victim = await getOrCreateUser({ uid: victimUid, email: victimEmail, emailVerified: true });

  const attackerUid = uid('attacker');
  const attacker = await getOrCreateUser({
    uid: attackerUid,
    email: `ahmed_ali_${run}@outlook.com`,
    emailVerified: true,
  });

  assert.notEqual(attacker.id, victim.id, 'attacker must get a new account, not the victim row');
  const [victimNow] = await db.select().from(users).where(eq(users.id, victim.id));
  assert.equal(victimNow.uid, victimUid, 'victim account must stay bound to the victim UID');
  assert.equal(victimNow.email, victimEmail);
});

test('"%" wildcards and dot/plus/hyphen variants never match another account', { skip }, async () => {
  const { db, users, getOrCreateUser } = await load();
  const targets = [
    `j.doe.${run}@school.edu`,
    `jdoe${run}@school.edu`,
    `first-last.${run}@school.edu`,
    `name+tag.${run}@school.edu`,
    `o'brien.${run}@school.edu`,
  ];
  const targetRows = [];
  for (const [i, email] of targets.entries()) {
    targetRows.push({ email, row: await getOrCreateUser({ uid: uid(`t${i}`), email, emailVerified: true }) });
  }
  const attackerEmails = [
    `%${run}@school.edu`,
    `j%doe.${run}@school.edu`,
    `j_doe.${run}@school.edu`,
    `jdoe.${run}@school.edu`,
    `j.d.o.e.${run}@school.edu`,
    `first_last.${run}@school.edu`,
    `name.${run}@school.edu`,
    `name+tag.${run}@school_edu`,
    `NAME+TAG.${run}@SCHOOL.EDU.`,
    `o_brien.${run}@school.edu`,
    `o'brien.${run}@school.edu' OR '1'='1`,
  ];
  for (const [i, email] of attackerEmails.entries()) {
    const row = await getOrCreateUser({ uid: uid(`a${i}`), email, emailVerified: true });
    for (const t of targetRows) {
      assert.notEqual(row.id, t.row.id, `${email} must not match ${t.email}`);
    }
  }
  for (const t of targetRows) {
    const [now] = await db.select().from(users).where(eq(users.id, t.row.id));
    assert.equal(now.uid, t.row.uid, `${t.email} must keep its owner`);
  }
});

test('legitimate relink still works: same verified address, different case, new Firebase UID', { skip }, async () => {
  const { getOrCreateUser } = await load();
  const original = await getOrCreateUser({
    uid: uid('orig'),
    email: `Student.Name+sat_${run}@Example.com`,
    emailVerified: true,
  });
  const newUid = uid('newprovider');
  const relinked = await getOrCreateUser({
    uid: newUid,
    email: `student.name+sat_${run}@example.com`,
    emailVerified: true,
  });
  assert.equal(relinked.id, original.id, 'same mailbox (case-insensitive) must relink to the same account');
  assert.equal(relinked.uid, newUid);
});

test('unverified email never links to an existing account (preserved behaviour)', { skip }, async () => {
  const { getOrCreateUser } = await load();
  const email = `unverified.${run}@outlook.com`;
  const original = await getOrCreateUser({ uid: uid('uv-orig'), email, emailVerified: true });
  // Never linked to the existing account; since P2-5 it is refused outright (one account per email).
  await assert.rejects(
    getOrCreateUser({ uid: uid('uv-new'), email, emailVerified: false }),
    (err: Error & { code?: string }) => err.code === 'EMAIL_ALREADY_REGISTERED'
  );
  const { db, users, eq: eqOp } = await load().then(async (m) => ({ ...m, eq: (await import('drizzle-orm')).eq }));
  const [still] = await db.select().from(users).where(eqOp(users.id, original.id));
  assert.equal(still.uid, `test-${run}-uv-orig`, 'existing account untouched');
});

test('ban lookup matches the banned address exactly (case-insensitive) and nothing else', { skip }, async () => {
  const { db, users, getOrCreateUser, findBanRecord } = await load();
  const bannedEmail = `banned.user.${run}@outlook.com`;
  const row = await getOrCreateUser({ uid: uid('banned'), email: bannedEmail, emailVerified: true });
  await db.update(users).set({ isBanned: true, banReason: 'test' }).where(eq(users.id, row.id));

  assert.ok(await findBanRecord(null, bannedEmail.toUpperCase()), 'exact address (any case) is banned');
  assert.equal(await findBanRecord(null, `banned_user.${run}@outlook.com`), null, '"_" must not match');
  assert.equal(await findBanRecord(null, `%.${run}@outlook.com`), null, '"%" must not match');
});
