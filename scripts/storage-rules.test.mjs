// Firebase Storage security rules tests (storage.rules), run against the local Storage emulator.
// No real Firebase project is touched (project id "demo-satly").
//
// One-time setup in a scratch folder (keeps the app's dependencies unchanged):
//   npm i firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10
//   cp <repo>/scripts/storage-rules.test.mjs <repo>/storage.rules .
//   echo '{"storage":{"rules":"storage.rules"},"emulators":{"storage":{"port":9199}}}' > firebase.json
// Run:
//   npx firebase emulators:exec --only storage --project demo-satly "node storage-rules.test.mjs"
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test, { after, before } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, listAll, ref, uploadBytes } from 'firebase/storage';

const ADMIN_EMAIL = 'ahmedphamouda@gmail.com'; // listed in storage.rules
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
const goodName = () => `desmos-guides/m-alg-001-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;

async function seed(path) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), path), img(), meta('image/webp'));
  });
}

test('anyone can read published Desmos guides', async () => {
  const path = goodName();
  await seed(path);
  await assertSucceeds(getBytes(ref(env.unauthenticatedContext().storage(), path)));
});

test('signed-out visitors cannot upload', async () => {
  await assertFails(uploadBytes(ref(env.unauthenticatedContext().storage(), goodName()), img(), meta('image/webp')));
});

test('a regular signed-in student cannot upload', async () => {
  const s = as('student1', { email: 'student@example.com', email_verified: true });
  await assertFails(uploadBytes(ref(s, goodName()), img(), meta('image/webp')));
});

test('an unverified address claiming the admin email cannot upload', async () => {
  const s = as('fake-admin', { email: ADMIN_EMAIL, email_verified: false });
  await assertFails(uploadBytes(ref(s, goodName()), img(), meta('image/webp')));
});

test('a verified administrator can upload images and videos within the size limits', async () => {
  const s = as('admin1', { email: ADMIN_EMAIL, email_verified: true });
  await assertSucceeds(uploadBytes(ref(s, goodName()), img(), meta('image/webp')));
  await assertSucceeds(uploadBytes(ref(s, goodName().replace('.webp', '.mp4')), img(2048), meta('video/mp4')));
});

test('an account with the admin custom claim can upload', async () => {
  const s = as('admin2', { email: 'other-admin@example.com', email_verified: true, admin: true });
  await assertSucceeds(uploadBytes(ref(s, goodName()), img(), meta('image/png')));
});

test('admins cannot overwrite or delete existing guides, or upload wrong types/sizes/paths', async () => {
  const s = as('admin1', { email: ADMIN_EMAIL, email_verified: true });
  const existing = goodName();
  await seed(existing);
  await assertFails(uploadBytes(ref(s, existing), img(), meta('image/webp')));
  await assertFails(deleteObject(ref(s, existing)));
  await assertFails(uploadBytes(ref(s, goodName()), img(), meta('text/html')));
  await assertFails(uploadBytes(ref(s, goodName()), img(3 * 1024), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'desmos-guides/../evil.webp'), img(), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'desmos-guides/Bad Name!.webp'), img(), meta('image/webp')));
  await assertFails(uploadBytes(ref(s, 'other/file.webp'), img(), meta('image/webp')));
});

test('nobody can list the guides folder (no file-name enumeration); direct reads still work', async () => {
  const path = goodName();
  await seed(path);
  await assertFails(listAll(ref(env.unauthenticatedContext().storage(), 'desmos-guides')));
  await assertFails(listAll(ref(as('student1', { email: 'student@example.com', email_verified: true }), 'desmos-guides')));
  await assertSucceeds(getBytes(ref(env.unauthenticatedContext().storage(), path)));
});
