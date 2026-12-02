import assert from 'node:assert/strict';
import test from 'node:test';
import { planMediaMigration } from './desmosMediaMigration.ts';

const B = 'satlyprep.firebasestorage.app';
const N = 'desmos-guides/m-alg-001-0123456789abcdef01234567.webp';

test('migration plan rewrites token and signed URLs for our bucket only', () => {
  const plan = planMediaMigration(
    [
      { id: 1, desmosImageUrl: `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(N)}?alt=media&token=t`, desmosGuideMediaUrl: null },
      { id: 2, desmosImageUrl: null, desmosGuideMediaUrl: `https://storage.googleapis.com/${B}/${N}?X-Goog-Signature=abc` },
      { id: 3, desmosImageUrl: `/media/${N}`, desmosGuideMediaUrl: `/media/${N}` },
      { id: 4, desmosImageUrl: 'https://youtu.be/dQw4w9WgXcQ', desmosGuideMediaUrl: null },
      { id: 5, desmosImageUrl: `https://firebasestorage.googleapis.com/v0/b/other/o/${encodeURIComponent(N)}?alt=media&token=t`, desmosGuideMediaUrl: null },
      { id: 6, desmosImageUrl: null, desmosGuideMediaUrl: null },
    ],
    B
  );
  assert.deepEqual(plan.map((p) => [p.id, p.legacyKind]), [
    [1, 'firebase-download-token'],
    [2, 'signed-url'],
  ]);
  assert.equal(plan[0].to.desmosImageUrl, `/media/${N}`);
  assert.equal(plan[0].to.desmosGuideMediaUrl, `/media/${N}`);
  assert.equal(JSON.stringify(plan.map((p) => p.to)).includes('token'), false);
});
