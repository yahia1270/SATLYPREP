// Firebase Storage security rules tests (storage.rules), run against the local Storage emulator.
// No real Firebase project is touched (project id "demo-satly").
//
// One-time setup in a scratch folder (keeps the app's dependencies unchanged):
//   npm i firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10
//   cp <repo>/scripts/storage-rules.test.mjs <repo>/storage.rules .
//   echo '{"storage":{"rules":"storage.rules"},"emulators":{"storage":{"port":9199}}}' > firebase.json
// Run (needs JDK 11+):
//   npx firebase emulators:exec --only storage --project demo-satly "node storage-rules.test.mjs"
//
// Model: ALL client access is denied. Uploads and reads happen only through backend-issued
// signed URLs, which are governed by IAM and are not evaluated by these rules.
import fs from 'node:fs';
import test, { after, before } from 'node:test';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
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

const callers = {
  anonymous: () => anon(),
  student: () => as('student1', { email: 'student@example.com', email_verified: true }),
  'verified admin-claim account': () =>
    as('admin1', { email: 'admin@example.com', email_verified: true, admin: true }),
  'legacy allow-listed email': () =>
    as('legacy', { email: 'ahmedphamouda@gmail.com', email_verified: true }),
};

const name = () => `desmos-guides/m-alg-001-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;

async function seed(path) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), path), img(), meta('image/webp'));
  });
}

for (const [who, make] of Object.entries(callers)) {
  test(`${who}: cannot upload, overwrite, delete or edit metadata`, async () => {
    const existing = name();
    await seed(existing);
    const s = make();
    await assertFails(uploadBytes(ref(s, name()), img(), meta('image/webp')));
    await assertFails(uploadBytes(ref(s, name()), img(), meta('video/mp4')));
    await assertFails(uploadBytes(ref(s, existing), img(), meta('image/webp')));
    await assertFails(deleteObject(ref(s, existing)));
    await assertFails(updateMetadata(ref(s, existing), { cacheControl: 'no-store' }));
    await assertFails(uploadBytes(ref(s, 'other/file.webp'), img(), meta('image/webp')));
  });

  test(`${who}: cannot read objects or metadata`, async () => {
    const path = name();
    await seed(path);
    const s = make();
    await assertFails(getBytes(ref(s, path)));
    await assertFails(getMetadata(ref(s, path)));
  });

  test(`${who}: cannot list any folder or the bucket root`, async () => {
    await seed(name());
    const s = make();
    await assertFails(listAll(ref(s, 'desmos-guides')));
    await assertFails(list(ref(s, 'desmos-guides'), { maxResults: 1 }));
    await assertFails(listAll(ref(s, '')));
  });
}
