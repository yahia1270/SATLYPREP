// Firebase Storage security rules tests (storage.rules), run against the local Storage emulator.
// No real Firebase project is touched (project id "demo-satly").
//
// One-time setup in a scratch folder (keeps the app's dependencies unchanged):
//   npm i firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10
//   cp <repo>/scripts/storage-rules.test.mjs <repo>/storage.rules .
//   echo '{"storage":{"rules":"storage.rules"},"emulators":{"storage":{"port":9199}}}' > firebase.json
// Run (needs JDK 11+):
//   npx firebase emulators:exec --only storage --project demo-satly "node storage-rules.test.mjs"
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test, { after, before } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteObject,
  getBytes,
  getMetadata,
  list,
  listAll,
  ref,
  updateMetadata,
  uploadBytes,
} from 'firebase/storage';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-satly',
    storage: { rules: fs.readFileSync('storage.rules', 'utf8'), host: '127.0.0.1', port: 9199 },
  });
});
after(async () => env?.cleanup());

const img = (kb = 10) => new Uint8Array(kb * 1024);
const meta = (contentType) => ({ contentType });
const as = (uid, token) => env.authenticatedContext(uid, token).storage();
const anon = () => env.unauthenticatedContext().storage();
const adminTok = { email: 'admin@example.com', email_verified: true, admin: true };
const studentTok = { email: 'student@example.com', email_verified: true };
const goodName = () =>
  `desmos-guides/m-alg-001-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;

async function seed(path) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), path), img(), meta('image/webp'));
  });
}

test('signed-out visitors cannot upload', async () => {
  await assertFails(uploadBytes(ref(anon(), goodName()), img(), meta('image/webp')));
});

test('a regular signed-in student cannot upload', async () => {
  await assertFails(uploadBytes(ref(as('student1', studentTok), goodName()), img(), meta('image/webp')));
});

test('the old email allow-list no longer grants upload rights', async () => {
  const s = as('legacy', { email: 'ahmedphamouda@gmail.com', email_verified: true });
  await assertFails(uploadBytes(ref(s, goodName()), img(), meta('image/webp')));
});

test('admin: false and non-boolean claim values do not authorise', async () => {
  for (const claim of [false, 'true', 1, null]) {
    const s = as('x', { ...studentTok, admin: claim });
    await assertFails(uploadBytes(ref(s, goodName()), img(), meta('image/webp')));
  }
});

test('an unverified email with the admin claim cannot upload', async () => {
  const s = as('unverified', { email: 'admin@example.com', email_verified: false, admin: true });
  await assertFails(uploadBytes(ref(s, goodName()), img(), meta('image/webp')));
  const missing = as('noflag', { email: 'admin@example.com', admin: true });
  await assertFails(uploadBytes(ref(missing, goodName()), img(), meta('image/webp')));
});

test('a verified admin-claim account can upload images and videos within the limits', async () => {
  const s = as('admin1', adminTok);
  await assertSucceeds(uploadBytes(ref(s, goodName()), img(), meta('image/webp')));
  await assertSucceeds(uploadBytes(ref(s, goodName()), img(), meta('image/png')));
  await assertSucceeds(uploadBytes(ref(s, goodName().replace('.webp', '.mp4')), img(2048), meta('video/mp4')));
});

test('admins cannot overwrite, delete or edit metadata of existing guides', async () => {
  const s = as('admin1', adminTok);
  const existing = goodName();
  await seed(existing);
  await assertFails(uploadBytes(ref(s, existing), img(), meta('image/webp')));
  await assertFails(deleteObject(ref(s, existing)));
  await assertFails(updateMetadata(ref(s, existing), { cacheControl: 'no-store' }));
});

test('admins cannot upload wrong types, sizes, names or paths', async () => {
  const s = as('admin1', adminTok);
  await assertFails(uploadBytes(ref(s, goodName()), img(), meta('text/html')));
  await assertFails(uploadBytes(ref(s, goodName()), img(), meta('image/svg+xml')));
  await assertFails(uploadBytes(ref(s, goodName()), img(3 * 1024), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, goodName().replace('.webp', '.mp4')), img(21 * 1024), meta('video/mp4')));
  await assertFails(uploadBytes(ref(s, 'desmos-guides/../evil.webp'), img(), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'desmos-guides/Bad Name!.webp'), img(), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'desmos-guides/UPPER.webp'), img(), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'desmos-guides/nested/dir/file.webp'), img(), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'other/file.webp'), img(), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'file.webp'), img(), meta('image/webp')));
});

test('nobody, admins included, can list the guides folder', async () => {
  await seed(goodName());
  await assertFails(listAll(ref(anon(), 'desmos-guides')));
  await assertFails(listAll(ref(as('student1', studentTok), 'desmos-guides')));
  await assertFails(listAll(ref(as('admin1', adminTok), 'desmos-guides')));
  await assertFails(list(ref(as('admin1', adminTok), 'desmos-guides'), { maxResults: 1 }));
  await assertFails(listAll(ref(as('admin1', adminTok), '')));
});

test('premium/guide media is not publicly readable by path; only admins read metadata', async () => {
  const path = goodName();
  await seed(path);
  await assertFails(getBytes(ref(anon(), path)));
  await assertFails(getMetadata(ref(anon(), path)));
  await assertFails(getBytes(ref(as('student1', studentTok), path)));
  await assertFails(getMetadata(ref(as('student1', studentTok), path)));
  await assertSucceeds(getMetadata(ref(as('admin1', adminTok), path)));
});

test('every other path is fully denied, including for admins', async () => {
  const s = as('admin1', adminTok);
  await seed('private/secret.webp');
  await assertFails(getBytes(ref(anon(), 'private/secret.webp')));
  await assertFails(getBytes(ref(s, 'private/secret.webp')));
  await assertFails(uploadBytes(ref(s, 'private/new.webp'), img(), meta('image/webp')));
});
