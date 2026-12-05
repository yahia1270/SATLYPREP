import test, { after, before } from 'node:test';
import fs from 'node:fs';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-satly', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
after(async () => env?.cleanup());
test('Firestore denies all client reads and writes', async () => {
  for (const ctx of [env.unauthenticatedContext(), env.authenticatedContext('u1', { email: 'a@b.c', email_verified: true, admin: true })]) {
    const fs2 = ctx.firestore();
    await assertFails(getDoc(doc(fs2, 'users/u1')));
    await assertFails(setDoc(doc(fs2, 'users/u1'), { role: 'admin' }));
  }
});
