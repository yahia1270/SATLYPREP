import test from 'node:test';
import assert from 'node:assert/strict';
import { isRouteHidden, sanitizeHiddenTabs } from './uiSettings.ts';

test('sanitizeHiddenTabs filters invalid tab ids and deduplicates', () => {
  assert.deepEqual(sanitizeHiddenTabs(null), []);
  assert.deepEqual(sanitizeHiddenTabs('student-grades'), []);
  assert.deepEqual(
    sanitizeHiddenTabs([
      'student-grades',
      'dashboard',
      'admin',
      'student-grades',
      'rush',
      'subscribe',
      123,
      'unknown-route',
    ]),
    ['student-grades', 'rush', 'subscribe']
  );
});

test('isRouteHidden handles student-grades, subscribe, and nested question-bank routes', () => {
  const hidden = ['student-grades', 'question-bank', 'subscribe'];
  assert.equal(isRouteHidden('student-grades', hidden), true);
  assert.equal(isRouteHidden('subscribe', hidden), true);
  assert.equal(isRouteHidden('question-bank', hidden), true);
  assert.equal(isRouteHidden('question-bank-rw', hidden), true);
  assert.equal(isRouteHidden('question-bank-math', hidden), true);
  assert.equal(isRouteHidden('dashboard', hidden), false);
  assert.equal(isRouteHidden('admin', hidden), false);
  assert.equal(isRouteHidden('student-grades', []), false);
  assert.equal(isRouteHidden('subscribe', []), false);
});
