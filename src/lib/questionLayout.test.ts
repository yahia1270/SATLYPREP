import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passageLayout } from './questionLayout.ts';

test('math with a passage stays in one column', () => {
  assert.equal(passageLayout({ isMath: true, passageText: '$9p = q + 5r$' }), 'inline');
});

test('reading and writing with a passage uses the side-by-side panes', () => {
  assert.equal(passageLayout({ isMath: false, passageText: 'A short passage.' }), 'split');
});

test('no passage, or only spaces, means no passage area', () => {
  assert.equal(passageLayout({ isMath: true, passageText: null }), 'none');
  assert.equal(passageLayout({ isMath: false, passageText: '   ' }), 'none');
  assert.equal(passageLayout({ isMath: false, passageText: undefined }), 'none');
});
