import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SALE_SETTINGS, isSaleLive, sanitizeSaleSettings } from './saleSettings.ts';

test('sanitizeSaleSettings: missing or junk input falls back to a switched-off sale', () => {
  assert.deepEqual(sanitizeSaleSettings(undefined), DEFAULT_SALE_SETTINGS);
  assert.deepEqual(sanitizeSaleSettings('nope'), DEFAULT_SALE_SETTINGS);
  assert.equal(sanitizeSaleSettings({ enabled: 'true' }).enabled, false, 'only a real true turns it on');
});

test('sanitizeSaleSettings: percent must be a whole number from 1 to 90', () => {
  assert.equal(sanitizeSaleSettings({ percent: 35 }).percent, 35);
  for (const bad of [0, 91, 100, -5, 12.5, '30', NaN]) {
    assert.equal(sanitizeSaleSettings({ percent: bad }).percent, DEFAULT_SALE_SETTINGS.percent, String(bad));
  }
});

test('sanitizeSaleSettings: title is trimmed and capped, audience and dates are cleaned', () => {
  const s = sanitizeSaleSettings({
    title: `  ${'x'.repeat(80)}  `,
    audience: 'admins',
    startsAt: 'not a date',
    endsAt: '2027-01-01T00:00:00Z',
  });
  assert.equal(s.title.length, 60);
  assert.equal(s.audience, 'everyone');
  assert.equal(s.startsAt, null);
  assert.equal(s.endsAt, '2027-01-01T00:00:00.000Z');
  assert.equal(sanitizeSaleSettings({ title: '   ' }).title, 'Sale');
  assert.equal(sanitizeSaleSettings({ audience: 'new_users' }).audience, 'new_users');
});

test('isSaleLive: only while on and inside its window', () => {
  const now = new Date('2026-06-15T12:00:00Z');
  const base = { ...DEFAULT_SALE_SETTINGS, enabled: true };
  assert.equal(isSaleLive({ ...base, enabled: false }, now), false);
  assert.equal(isSaleLive(base, now), true, 'no dates means running until turned off');
  assert.equal(isSaleLive({ ...base, startsAt: '2026-06-16T00:00:00Z' }, now), false, 'not started');
  assert.equal(isSaleLive({ ...base, endsAt: '2026-06-15T12:00:00Z' }, now), false, 'ends exactly now');
  assert.equal(
    isSaleLive({ ...base, startsAt: '2026-06-01T00:00:00Z', endsAt: '2026-07-01T00:00:00Z' }, now),
    true
  );
});
