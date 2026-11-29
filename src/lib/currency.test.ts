import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCurrency, formatPrice, localizePriceText } from './currency.ts';

const rates = { USD: 0.02, JPY: 3 };

test('detectCurrency prefers time zone, then language region, then USD', () => {
  assert.equal(detectCurrency('Africa/Cairo', ['en-US']), 'EGP');
  assert.equal(detectCurrency('Asia/Riyadh', ['en-US']), 'SAR');
  assert.equal(detectCurrency('Etc/UTC', ['en', 'en-GB']), 'GBP');
  assert.equal(detectCurrency(undefined, ['fr']), 'USD');
});

test('formatPrice converts, and falls back to the exact EGP amount', () => {
  assert.equal(formatPrice(500, 'USD', rates), '≈ $10.00');
  assert.equal(formatPrice(500, 'JPY', rates), '≈ ¥1,500');
  assert.equal(formatPrice(0, 'USD', rates), '$0');
  assert.equal(formatPrice(1500, 'EGP', rates), '1,500 EGP');
  assert.equal(formatPrice(500, 'USD', null), '500 EGP');
  assert.equal(formatPrice(500, 'XYZ', rates), '500 EGP');
});

test('localizePriceText converts amounts inside server text', () => {
  assert.equal(localizePriceText('1,000 egp off', 'USD', rates), '≈ $20.00 off');
  assert.equal(localizePriceText('50% off', 'USD', rates), '50% off');
});
