import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PAGE_ROUTES,
  hashRouteForPath,
  isInPageHash,
  isKnownPagePath,
  resolveLocation,
} from './siteRoutes.ts';

test('known page paths are only the home page and the payment return page', () => {
  for (const p of ['/', '/index.html', '/payment-result', '/payment-result/', '/payment-result/17']) {
    assert.equal(isKnownPagePath(p), true, p);
  }
  for (const p of ['/x', '/subscribe', '/payment-result/abc', '/payment-result/1/2', '/index.htm']) {
    assert.equal(isKnownPagePath(p), false, p);
  }
});

test('resolveLocation shows the screen named in the hash', () => {
  for (const r of PAGE_ROUTES) {
    if (r === 'payment-result') continue;
    assert.equal(resolveLocation('/', `#${r}`), r);
  }
  assert.equal(resolveLocation('/payment-result/9', ''), 'payment-result');
  assert.equal(resolveLocation('/payment-result', '#dashboard'), 'payment-result');
});

test('resolveLocation: no hash or an in-page hash is the dashboard, unknown names are not found', () => {
  assert.equal(resolveLocation('/', ''), 'dashboard');
  assert.equal(resolveLocation('/', '#'), 'dashboard');
  assert.equal(resolveLocation('/', '#menu'), 'dashboard');
  assert.equal(resolveLocation('/', '#main-content'), 'dashboard');
  assert.equal(resolveLocation('/', '#no-such-screen'), 'not-found');
  assert.equal(resolveLocation('/', '#vocabulary/unknown'), 'not-found');
  assert.equal(resolveLocation('/old/link', ''), 'not-found');
  assert.equal(resolveLocation('/old/link', '#dashboard'), 'not-found');
});

test('isInPageHash only matches hashes that do not name a screen', () => {
  assert.equal(isInPageHash(''), true);
  assert.equal(isInPageHash('#main-content'), true);
  assert.equal(isInPageHash('#menu'), true);
  assert.equal(isInPageHash('#dashboard'), false);
  assert.equal(isInPageHash('#whatever'), false);
});

test('hashRouteForPath maps a typed screen name to its screen', () => {
  assert.equal(hashRouteForPath('/subscribe'), 'subscribe');
  assert.equal(hashRouteForPath('/Subscribe/'), 'subscribe');
  assert.equal(hashRouteForPath('/vocabulary/learn'), 'vocabulary/learn');
  assert.equal(hashRouteForPath('/'), null);
  assert.equal(hashRouteForPath('/payment-result'), null);
  assert.equal(hashRouteForPath('/not-a-screen'), null);
  assert.equal(hashRouteForPath('/vocabulary/learn/extra'), null);
});
