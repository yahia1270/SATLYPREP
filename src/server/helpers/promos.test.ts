import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after } from 'node:test';
import { DEFAULT_SALE_SETTINGS, type SaleSettings } from '../../lib/saleSettings.ts';

// Needs a DISPOSABLE Postgres (DATABASE_URL); skipped otherwise. The sale is passed in directly,
// so no site-wide sale is ever switched on while other test files run.
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(4).toString('hex');
const createdUids: string[] = [];
const live: SaleSettings = { ...DEFAULT_SALE_SETTINGS, enabled: true, percent: 30, title: 'Test Sale' };

async function makeUser(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const uid = `test-promo-${run}-${label}`;
  createdUids.push(uid);
  return getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
}

after(async () => {
  if (!hasDb) return;
  const { db, pool } = await import('../../db/index.ts');
  const { users, payments } = await import('../../db/schema.ts');
  const { inArray } = await import('drizzle-orm');
  const rows = await db.select({ id: users.id }).from(users).where(inArray(users.uid, createdUids));
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.delete(payments).where(inArray(payments.userId, ids)).catch(() => {});
    await db.delete(users).where(inArray(users.id, ids)).catch(() => {});
  }
  await pool.end().catch(() => {});
});

test('a live sale is offered to visitors and unpaid students, with its percent and title', { skip }, async () => {
  const { getActivePromoForUser } = await import('./promos.ts');
  const guest = await getActivePromoForUser({ user: null, isPremium: false, isNewUser: false }, live);
  assert.equal(guest?.discountPercent, 30);
  assert.equal(guest?.title, 'Test Sale');
  assert.equal(guest?.badgeLabel, '30% OFF');
  assert.equal(guest?.ctaRoute, 'subscribe');
  assert.equal('code' in (guest ?? {}), false, 'no discount code is sent');

  const u = await makeUser('unpaid');
  const p = await getActivePromoForUser({ user: u, isPremium: false, isNewUser: false }, live);
  assert.equal(p?.discountPercent, 30);
});

test('no sale for Pro members, when switched off, outside its window, or after a payment', { skip }, async () => {
  const { getActivePromoForUser } = await import('./promos.ts');
  const u = await makeUser('blocked');
  const base = { user: u, isPremium: false, isNewUser: true };
  assert.equal(await getActivePromoForUser({ ...base, isPremium: true }, live), null);
  assert.equal(await getActivePromoForUser(base, { ...live, enabled: false }), null);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
  assert.equal(await getActivePromoForUser(base, { ...live, startsAt: tomorrow }), null);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString();
  assert.equal(await getActivePromoForUser(base, { ...live, endsAt: yesterday }), null);

  const { db } = await import('../../db/index.ts');
  const { payments } = await import('../../db/schema.ts');
  await db.insert(payments).values({
    userId: u.id,
    amountCents: 1000,
    currency: 'USD',
    status: 'succeeded',
    description: 'test payment',
  });
  assert.equal(await getActivePromoForUser(base, live), null, 'first payment only');
});

test('a new-students sale skips older accounts but still shows to signed-out visitors', { skip }, async () => {
  const { getActivePromoForUser } = await import('./promos.ts');
  const newOnly: SaleSettings = { ...live, audience: 'new_users' };
  const u = await makeUser('old');
  assert.equal(await getActivePromoForUser({ user: u, isPremium: false, isNewUser: false }, newOnly), null);
  const fresh = await getActivePromoForUser({ user: u, isPremium: false, isNewUser: true }, newOnly);
  assert.equal(fresh?.targetAudience, 'new_users');
  assert.ok(await getActivePromoForUser({ user: null, isPremium: false, isNewUser: false }, newOnly));
});

test('sale settings are stored cleaned and read back', { skip }, async () => {
  const { getSaleSettings, setSaleSettings } = await import('./saleSettings.ts');
  // Stays switched off, so other test files never see a sale.
  const saved = await setSaleSettings({ enabled: false, percent: 45, title: '  Spring  ', audience: 'new_users' }, 'admin@example.com');
  assert.deepEqual(saved, { ...DEFAULT_SALE_SETTINGS, percent: 45, title: 'Spring', audience: 'new_users' });
  assert.deepEqual(await getSaleSettings(), saved);
});
