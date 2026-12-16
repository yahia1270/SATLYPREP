import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SITE_URL, resolveSiteUrl } from './siteUrl.ts';

test('resolveSiteUrl falls back to the current address when nothing is set', () => {
  assert.equal(DEFAULT_SITE_URL, 'https://satlyprep.ai.studio');
  for (const v of [undefined, null, '', '   ']) assert.equal(resolveSiteUrl(v), DEFAULT_SITE_URL);
});

test('resolveSiteUrl keeps a clean https origin and drops a trailing slash', () => {
  assert.equal(resolveSiteUrl('https://satlyprep.com'), 'https://satlyprep.com');
  assert.equal(resolveSiteUrl(' https://www.satlyprep.com/ '), 'https://www.satlyprep.com');
  assert.equal(resolveSiteUrl('HTTPS://SatlyPrep.com'), 'https://satlyprep.com');
  assert.equal(resolveSiteUrl('http://localhost:3000'), 'http://localhost:3000');
});

test('resolveSiteUrl ignores unsafe or malformed values', () => {
  for (const v of [
    'satlyprep.com',
    'http://satlyprep.com',
    'javascript:alert(1)',
    'https://satlyprep.com/path',
    'https://satlyprep.com/?x=1',
    'https://satlyprep.com/#top',
    'https://user:pw@satlyprep.com',
    'ftp://satlyprep.com',
    'not a url',
  ]) {
    assert.equal(resolveSiteUrl(v), DEFAULT_SITE_URL, v);
  }
});
