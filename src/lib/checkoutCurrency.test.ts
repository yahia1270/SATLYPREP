import test from 'node:test';
import assert from 'node:assert/strict';
import { checkoutCurrencyOptions, resolveCheckoutCurrency } from './checkoutCurrency.ts';

test('visitors outside the EGP region never see the EGP checkout once Paddle is set up', () => {
  assert.deepEqual(checkoutCurrencyOptions('USD', true), ['USD']);
  assert.deepEqual(checkoutCurrencyOptions('EUR', true), ['USD']);
  assert.equal(resolveCheckoutCurrency(['USD'], 'EGP'), 'USD');
});

test('EGP visitors can pick either checkout, EGP by default', () => {
  const options = checkoutCurrencyOptions('EGP', true);
  assert.deepEqual(options, ['EGP', 'USD']);
  assert.equal(resolveCheckoutCurrency(options, null), 'EGP');
  assert.equal(resolveCheckoutCurrency(options, 'USD'), 'USD');
});

test('without Paddle, EGP is the only checkout for everyone', () => {
  assert.deepEqual(checkoutCurrencyOptions('USD', false), ['EGP']);
  assert.equal(resolveCheckoutCurrency(['EGP'], 'USD'), 'EGP');
});
