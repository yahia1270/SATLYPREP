// Runs scripts/storage-rules.test.mjs and scripts/firestore-rules.test.mjs against the Firebase
// Storage and Firestore emulators (needs JDK 11+).
// Installs the emulator tooling in a temp folder, so the app's dependencies stay unchanged.
//   node scripts/ci-storage-rules.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'storage-rules-'));
const sh = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: true });

fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'rules-test', private: true, type: 'module' }));
fs.writeFileSync(
  path.join(dir, 'firebase.json'),
  JSON.stringify({
    storage: { rules: 'storage.rules' },
    firestore: { rules: 'firestore.rules' },
    emulators: { storage: { port: 9199 }, firestore: { port: 8080 }, ui: { enabled: false } },
  })
);
fs.copyFileSync(path.join(repo, 'storage.rules'), path.join(dir, 'storage.rules'));
fs.copyFileSync(path.join(repo, 'scripts/storage-rules.test.mjs'), path.join(dir, 'storage-rules.test.mjs'));
fs.copyFileSync(path.join(repo, 'firestore.rules'), path.join(dir, 'firestore.rules'));
fs.copyFileSync(path.join(repo, 'scripts/firestore-rules.test.mjs'), path.join(dir, 'firestore-rules.test.mjs'));

let r = sh('npm', ['i', 'firebase-tools@13', '@firebase/rules-unit-testing@3', 'firebase@10', '--no-audit', '--no-fund'], dir);
if (r.status !== 0) process.exit(r.status ?? 1);
r = sh(
  'npx',
  [
    'firebase', 'emulators:exec', '--only', 'storage,firestore', '--project', 'demo-satly',
    '"node --test storage-rules.test.mjs firestore-rules.test.mjs"',
  ],
  dir
);
process.exit(r.status ?? 1);
