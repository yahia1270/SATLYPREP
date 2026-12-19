import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import express from 'express';
import {
  createProtectedFileGuard,
  isProtectedPath,
  mountProductionFrontend,
  resolveServerMode,
  typedRouteRedirectTarget,
} from './frontend.ts';

const tmpDirs: string[] = [];
after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

function makeDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'satly-dist-'));
  tmpDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.mkdirSync(path.join(dir, 'diagrams'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  fs.writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dir, 'diagrams', 'm-tvd-001.svg'), '<svg/>');
  fs.writeFileSync(path.join(dir, 'favicon.ico'), 'ico');
  // Simulate sensitive files accidentally present in the build output.
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
  fs.writeFileSync(path.join(dir, 'questions.csv'), 'code,correctChoice');
  return dir;
}

async function startApp(app: express.Express) {
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as { port: number };
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

test('resolveServerMode: production unless --dev is passed and NODE_ENV is not production', () => {
  assert.equal(resolveServerMode(['node', 'server.ts'], {}), 'production');
  // A NODE_ENV=development copied into a deployed .env must NOT enable dev mode.
  assert.equal(resolveServerMode(['node', 'server.ts'], { NODE_ENV: 'development' }), 'production');
  assert.equal(resolveServerMode(['node', 'server.ts', '--dev'], {}), 'development');
  assert.equal(resolveServerMode(['node', 'server.ts', '--dev'], { NODE_ENV: 'development' }), 'development');
  // Explicit production always wins.
  assert.equal(resolveServerMode(['node', 'server.ts', '--dev'], { NODE_ENV: 'production' }), 'production');
});

test('isProtectedPath blocks data, source, config and secrets in both modes', () => {
  const alwaysBlocked = [
    '/data/satlyprep_all_questions_with_gridins.csv',
    '/question-bank-audit/satlyprep_math_question_bank_v5.csv',
    '/question-bank-audit/tools/build.py',
    '/docs/audit/SATlyPrep_Audit_Report.md',
    '/migrations/2026-11-25_audit_fixes.sql',
    '/scripts/copy-old-db-to-neon.mjs',
    '/src/db/seed.ts',
    '/src/server/routes/auth.ts',
    '/src/middleware/auth.ts',
    '/src/lib/firebase-admin.ts',
    '/src/lib/phone.test.ts',
    '/package.json',
    '/package-lock.json',
    '/tsconfig.json',
    '/vite.config.ts',
    '/server.ts',
    '/storage.rules',
    '/.env',
    '/.env.local',
    '/.env.example',
    '/.git/config',
    '/.neon',
    '/test-survey-full-report.pdf',
    '/cloud-sql-proxy.x64.exe',
    '/anything/dump.sql',
    '/backup.zip',
    // Encoding / traversal tricks
    '/%64ata/x.csv',
    '/%2e%65nv',
    '/assets/../data/x.csv',
    '/assets/%2e%2e/package.json',
    '/assets/%252e%252e/server.ts',
    '/DATA/X.CSV',
    '/src\\server\\routes\\auth.ts',
  ];
  for (const mode of ['production', 'development'] as const) {
    for (const p of alwaysBlocked) {
      assert.equal(isProtectedPath(p, mode), true, `${mode}: expected ${p} to be blocked`);
    }
  }
});

test('isProtectedPath keeps public assets and SPA routes reachable', () => {
  const allowed = ['/', '/index.html', '/assets/index-abc123.js', '/assets/vendor-react-x.css',
    '/favicon.ico', '/diagrams/m-tvd-001.svg', '/fonts/stix-two-text-latin-400-normal.woff2',
    '/assets/aistudio/image_ef62aeb1.png', '/subscribe', '/payment-result'];
  for (const p of allowed) {
    assert.equal(isProtectedPath(p, 'production'), false, `production: ${p} should be allowed`);
  }
  // Dev server needs client source and Vite internals.
  for (const p of ['/src/main.tsx', '/src/App.tsx', '/src/components/AuthModal.tsx', '/src/lib/phone.ts',
    '/@vite/client', '/@react-refresh', '/node_modules/.vite/deps/react.js',
    '/node_modules/@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2']) {
    assert.equal(isProtectedPath(p, 'development'), false, `development: ${p} should be allowed`);
  }
  // ...but production never serves raw source.
  assert.equal(isProtectedPath('/src/main.tsx', 'production'), true);
  assert.equal(isProtectedPath('/assets/index.js.map', 'production'), true);
  assert.equal(isProtectedPath('/node_modules/.vite/deps/react.js', 'production'), true);
});

test('production frontend: protected files return 404, public assets and SPA fallback still work', async () => {
  const dist = makeDist();
  const app = express();
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  const { built } = mountProductionFrontend(app, dist);
  assert.equal(built, true);
  const srv = await startApp(app);
  try {
    const expect404 = [
      '/data/satlyprep_all_questions_with_gridins.csv',
      '/src/db/seed.ts',
      '/src/server/routes/auth.ts',
      '/package.json',
      '/.env',
      '/questions.csv',
      '/assets/%2e%2e/.env',
      '/src/main.tsx',
    ];
    for (const p of expect404) {
      const r = await fetch(srv.base + p);
      const body = await r.text();
      assert.equal(r.status, 404, `${p} should be 404 (got ${r.status})`);
      assert.ok(!body.includes('SECRET') && !body.includes('correctChoice'), `${p} leaked content`);
    }
    const js = await fetch(srv.base + '/assets/index-abc123.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('cache-control') || '', /immutable/);
    assert.equal((await fetch(srv.base + '/diagrams/m-tvd-001.svg')).status, 200);
    assert.equal((await fetch(srv.base + '/favicon.ico')).status, 200);
    const home = await fetch(srv.base + '/');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /id="root"/);
    const spaRoute = await fetch(srv.base + '/subscribe');
    assert.equal(spaRoute.status, 200);
    assert.match(await spaRoute.text(), /id="root"/);
    assert.equal((await fetch(srv.base + '/api/health')).status, 200);
  } finally {
    await srv.close();
  }
});

test('production frontend: unknown pages get a real 404 with the app, known pages get 200', async () => {
  const dist = makeDist();
  const app = express();
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  mountProductionFrontend(app, dist);
  const srv = await startApp(app);
  try {
    for (const p of ['/', '/index.html', '/?billing=pending_verification', '/payment-result', '/payment-result/42', '/payment-result/42?success=true']) {
      const r = await fetch(srv.base + p);
      assert.equal(r.status, 200, `${p} should be 200 (got ${r.status})`);
      assert.match(await r.text(), /id="root"/);
    }

    // Unknown page paths: 404 status, but the app's HTML so the "page not found" screen shows.
    for (const p of ['/no-such-page', '/old/link', '/payment-result/abc', '/dashboard/extra']) {
      const r = await fetch(srv.base + p);
      assert.equal(r.status, 404, `${p} should be 404 (got ${r.status})`);
      assert.match(await r.text(), /id="root"/, `${p} should still show the app`);
      assert.equal(r.headers.get('cache-control'), 'no-cache');
    }

    // The legal pages are real addresses whose HTML already holds the document's text.
    for (const [p, heading] of [
      ['/terms', 'Terms &amp; Conditions'],
      ['/privacy', 'Privacy Policy'],
      ['/refund-policy', 'Refund Policy'],
      ['/contact', 'Contact Us'],
      ['/Terms/', 'Terms &amp; Conditions'],
    ] as const) {
      const r = await fetch(srv.base + p, { redirect: 'manual' });
      assert.equal(r.status, 200, `${p} should be 200 (got ${r.status})`);
      const body = await r.text();
      assert.match(body, /<div id="root"><div/, `${p} should carry pre-rendered text`);
      assert.ok(body.includes(`<h1`) && body.includes(heading), `${p} should show ${heading}`);
      for (const link of ['/terms', '/privacy', '/refund-policy']) {
        assert.ok(body.includes(`href="${link}"`), `${p} should link ${link}`);
      }
    }

    // A screen name typed as a path redirects to the screen.
    const typed = await fetch(srv.base + '/vocabulary/learn', { redirect: 'manual' });
    assert.equal(typed.status, 302);
    assert.equal(typed.headers.get('location'), '/#vocabulary/learn');
    const upper = await fetch(srv.base + '/Settings/', { redirect: 'manual' });
    assert.equal(upper.headers.get('location'), '/#settings');

    // Missing files are a plain 404, never the page HTML (which would break as JS or CSS).
    for (const p of ['/assets/index-old123.js', '/assets/missing.css', '/robots.txt', '/diagrams/none.svg']) {
      const r = await fetch(srv.base + p);
      const body = await r.text();
      assert.equal(r.status, 404, `${p} should be 404 (got ${r.status})`);
      assert.ok(!body.includes('id="root"'), `${p} should not get the app HTML`);
    }

    // Unknown API paths stay JSON 404s.
    const api = await fetch(srv.base + '/api/does-not-exist');
    assert.equal(api.status, 404);
    assert.match(api.headers.get('content-type') || '', /json/);
  } finally {
    await srv.close();
  }
});

test('production frontend without a build fails closed (503) instead of serving the repo', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'satly-nodist-'));
  tmpDirs.push(empty);
  const app = express();
  const origError = console.error;
  console.error = () => {};
  const { built } = mountProductionFrontend(app, empty);
  console.error = origError;
  assert.equal(built, false);
  const srv = await startApp(app);
  try {
    const page = await fetch(srv.base + '/');
    assert.equal(page.status, 503);
    assert.match(page.headers.get('content-type') || '', /html/);
    assert.equal(page.headers.get('retry-after'), '30');
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const body = await page.text();
    assert.match(body, /We'll be right back/);
    assert.doesNotMatch(body, /<script/i);
    const file = await fetch(srv.base + '/assets/old-chunk.js');
    assert.equal(file.status, 503);
    assert.match(file.headers.get('content-type') || '', /text\/plain/);
    assert.equal((await fetch(srv.base + '/data/x.csv')).status, 404);
  } finally {
    await srv.close();
  }
});

test('development guard blocks protected paths before a permissive dev server', async () => {
  const app = express();
  app.use(createProtectedFileGuard('development'));
  // Stand-in for Vite: would happily serve any requested path.
  app.use((req, res) => res.status(200).send(`served ${req.path}`));
  const srv = await startApp(app);
  try {
    for (const p of ['/data/satlyprep_all_questions_with_gridins.csv', '/src/db/seed.ts', '/src/server/routes/auth.ts', '/.env', '/package.json']) {
      assert.equal((await fetch(srv.base + p)).status, 404, `${p} should be blocked in dev`);
    }
    // The SPA imports the public Firebase web config; Vite requests it as ?import in dev.
    for (const p of ['/src/main.tsx', '/src/App.tsx', '/@vite/client', '/firebase-applet-config.json?import']) {
      assert.equal((await fetch(srv.base + p)).status, 200, `${p} should reach the dev server`);
    }
  } finally {
    await srv.close();
  }
});

test('typedRouteRedirectTarget keeps only a valid Paddle payment link id on /subscribe', () => {
  assert.equal(typedRouteRedirectTarget('subscribe', {}), '/#subscribe');
  assert.equal(typedRouteRedirectTarget('subscribe', { _ptxn: 'txn_01abcdefghijk' }), '/?_ptxn=txn_01abcdefghijk#subscribe');
  assert.equal(typedRouteRedirectTarget('subscribe', { _ptxn: 'txn_01abc"><script>' }), '/#subscribe');
  assert.equal(typedRouteRedirectTarget('subscribe', { _ptxn: ['txn_01abcdefghijk', 'txn_01bbbbbbbbbbb'] }), '/#subscribe');
  assert.equal(typedRouteRedirectTarget('terms', { _ptxn: 'txn_01abcdefghijk' }), '/#terms');
});
