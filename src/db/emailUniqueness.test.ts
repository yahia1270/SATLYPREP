import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after } from 'node:test';

// One account per normalized (lower-case) email, enforced by the database. Needs a DISPOSABLE
// Postgres (DATABASE_URL): the migration test drops and recreates the unique index.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';
const run = crypto.randomBytes(4).toString('hex');
const createdUids: string[] = [];

async function mods() {
  const { db } = await import('./index.ts');
  const schema = await import('./schema.ts');
  const orm = await import('drizzle-orm');
  const users = await import('./users.ts');
  const uniq = await import('./emailUniqueness.ts').catch(() => null);
  return { db, ...schema, ...orm, ...users, uniq };
}
const uid = (l: string) => {
  const u = `test-${run}-${l}`;
  createdUids.push(u);
  return u;
};

after(async () => {
  if (!hasDb) return;
  const { db, users, inArray } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
});

test('migration: the unique index is created on clean data and exists afterwards', { skip }, async () => {
  const { uniq, db, sql } = await mods();
  assert.ok(uniq, 'emailUniqueness module exists');
  const r = await uniq!.ensureUserEmailUniqueIndex();
  assert.equal(r.indexPresent, true, JSON.stringify(r));
  const rows = await db.execute(sql`select indexdef from pg_indexes where indexname = 'users_email_lower_unique_idx'`);
  assert.match(String((rows.rows[0] as { indexdef?: string })?.indexdef), /UNIQUE.*lower\(email\)/i);
});

test('the database refuses a second account for the same email in any letter case', { skip }, async () => {
  const { db, users, uniq } = await mods();
  await db.insert(users).values({ uid: uid('dbdup1'), email: `Dup.${run}@Example.com`, displayName: 'a', role: 'student' });
  await assert.rejects(
    db.insert(users).values({ uid: uid('dbdup2'), email: `dup.${run}@example.com`, displayName: 'b', role: 'student' }),
    (err: unknown) => uniq!.isUserEmailUniqueViolation(err)
  );
});

test('a different sign-in identity for an existing email gets a clear error, not a duplicate account', { skip }, async () => {
  const { getOrCreateUser, db, users, sql } = await mods();
  const email = `owner.${run}@example.com`;
  await getOrCreateUser({ uid: uid('owner'), email, emailVerified: true });
  await assert.rejects(
    getOrCreateUser({ uid: uid('second'), email: email.toUpperCase(), emailVerified: false }),
    (err: Error & { code?: string }) => err.code === 'EMAIL_ALREADY_REGISTERED'
  );
  const rows = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`);
  assert.equal(rows.length, 1, 'still exactly one account');
});

test('legitimate account linking still works (verified email, new provider UID)', { skip }, async () => {
  const { getOrCreateUser } = await mods();
  const email = `linker.${run}@example.com`;
  const first = await getOrCreateUser({ uid: uid('link-a'), email, emailVerified: true });
  const newUid = uid('link-b');
  const linked = await getOrCreateUser({ uid: newUid, email: `Linker.${run}@Example.com`, emailVerified: true });
  assert.equal(linked.id, first.id);
  assert.equal(linked.uid, newUid);
});

test('an email change that collides with another account is refused cleanly', { skip }, async () => {
  const { getOrCreateUser } = await mods();
  const a = `alpha.${run}@example.com`;
  const b = `beta.${run}@example.com`;
  const uidA = uid('alpha');
  await getOrCreateUser({ uid: uidA, email: a, emailVerified: true });
  await getOrCreateUser({ uid: uid('beta'), email: b, emailVerified: true });
  await assert.rejects(
    getOrCreateUser({ uid: uidA, email: b, emailVerified: true }),
    (err: Error & { code?: string }) => err.code === 'EMAIL_ALREADY_REGISTERED'
  );
});

test('migration is safe with existing duplicates: reports counts, skips the index, app keeps working', { skip }, async () => {
  const { uniq, db, users, sql, inArray, getOrCreateUser } = await mods();
  assert.ok(uniq);
  await db.execute(sql`DROP INDEX IF EXISTS users_email_lower_unique_idx`);
  const dupUids = [uid('legacy1'), uid('legacy2')];
  await db.insert(users).values([
    { uid: dupUids[0], email: `legacy.${run}@example.com`, displayName: 'l1', role: 'student' },
    { uid: dupUids[1], email: `LEGACY.${run}@example.com`, displayName: 'l2', role: 'student' },
  ]);
  const report = await uniq!.findDuplicateEmailGroups();
  assert.ok(report.groups >= 1);
  assert.ok(!JSON.stringify(report).includes('@'), 'report contains no email addresses');

  const r = await uniq!.ensureUserEmailUniqueIndex();
  assert.equal(r.indexPresent, false);
  assert.ok(r.duplicateGroups >= 1);
  // Existing users keep working while the index is pending.
  const ok = await getOrCreateUser({ uid: uid('still-ok'), email: `fine.${run}@example.com`, emailVerified: true });
  assert.ok(ok.id);

  // After the operator resolves the duplicates, the next run creates the index.
  await db.delete(users).where(inArray(users.uid, [dupUids[1]]));
  const r2 = await uniq!.ensureUserEmailUniqueIndex();
  assert.equal(r2.indexPresent, true, JSON.stringify(r2));
});
