import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDesmosTargetSize } from './compressDesmosImage.ts';

test('computeDesmosTargetSize preserves images narrower than or equal to maxWidth', () => {
  assert.deepEqual(computeDesmosTargetSize(800, 600, 1200), { width: 800, height: 600 });
  assert.deepEqual(computeDesmosTargetSize(1200, 900, 1200), { width: 1200, height: 900 });
});

test('computeDesmosTargetSize scales down wide screenshots to 1200 px while maintaining aspect ratio', () => {
  // 2400 x 1600 scaled down to 1200 x 800
  const dims = computeDesmosTargetSize(2400, 1600, 1200);
  assert.equal(dims.width, 1200);
  assert.equal(dims.height, 800);

  // 1920 x 1080 scaled down to 1200 x 675
  const dimsHd = computeDesmosTargetSize(1920, 1080, 1200);
  assert.equal(dimsHd.width, 1200);
  assert.equal(dimsHd.height, 675);
});

test('computeDesmosTargetSize scales down to 800 or 1000 px steps cleanly', () => {
  const dims800 = computeDesmosTargetSize(1600, 1200, 800);
  assert.equal(dims800.width, 800);
  assert.equal(dims800.height, 600);

  const dims1000 = computeDesmosTargetSize(2000, 1000, 1000);
  assert.equal(dims1000.width, 1000);
  assert.equal(dims1000.height, 500);
});
