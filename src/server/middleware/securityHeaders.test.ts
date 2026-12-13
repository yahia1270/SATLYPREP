import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import express from 'express';
import { securityHeadersMiddleware } from './serverSecurity.ts';
import { mountProductionFrontend } from '../frontend.ts';

const tmp: string[] = [];
const servers: http.Server[] = [];
after(async () => {
  for (const s of servers) await new Promise<void>((r) => s.close(() => r()));
  for (const d of tmp) fs.rmSync(d, { recursive: true, force: true });
});

function makeApp() {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'satly-hdr-'));
  tmp.push(dist);
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><body><div id="root">SATLY APP</div></body></html>');
  fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log(1)');
  const app = express();
  app.use(securityHeadersMiddleware);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  mountProductionFrontend(app, dist);
  return app;
}

async function listen(app: express.Express | http.RequestListener) {
  const s = http.createServer(app as http.RequestListener);
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
  return `http://127.0.0.1:${(s.address() as { port: number }).port}`;
}

async function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T>) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

const MAJOR_PATHS = ['/', '/subscribe', '/payment-result/12', '/dashboard', '/admin', '/assets/app.js', '/api/health'];

test('every major page, asset and API response forbids framing by other sites', async () => {
  await withEnv({ FRAME_ANCESTORS: undefined, APP_URL: undefined }, async () => {
    const base = await listen(makeApp());
    for (const p of MAJOR_PATHS) {
      const r = await fetch(base + p);
      const csp = r.headers.get('content-security-policy') || '';
      assert.match(csp, /frame-ancestors 'self'(;|$)/, `${p}: CSP frame-ancestors`);
      assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN', `${p}: X-Frame-Options`);
      assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups', `${p}: COOP (keeps Google sign-in popup working)`);
    }
  });
});

test('third-party integrations the app embeds stay allowed', async () => {
  const base = await listen(makeApp());
  const csp = (await fetch(base + '/')).headers.get('content-security-policy') || '';
  for (const origin of ['https://accept.paymob.com', 'https://challenges.cloudflare.com', 'https://www.desmos.com', 'https://accounts.google.com', 'https://www.youtube.com']) {
    assert.match(csp, new RegExp(`frame-src[^;]*${origin.replace(/\./g, '\\.')}`), `frame-src keeps ${origin}`);
  }
  assert.match(csp, /form-action[^;]*https:\/\/accept\.paymob\.com/, 'Paymob checkout form posts still allowed');
});

test('FRAME_ANCESTORS can allow a trusted https embedder; unsafe values are ignored', async () => {
  await withEnv({ FRAME_ANCESTORS: 'https://aistudio.google.com, *, http://evil.example, javascript:alert(1), https://*.example.org' }, async () => {
    const base = await listen(makeApp());
    const r = await fetch(base + '/');
    const csp = r.headers.get('content-security-policy') || '';
    const fa = /frame-ancestors ([^;]*)/.exec(csp)?.[1] || '';
    assert.equal(fa, "'self' https://aistudio.google.com https://*.example.org");
    // X-Frame-Options cannot name other origins; modern browsers use the CSP directive instead.
    assert.equal(r.headers.get('x-frame-options'), null);
  });
});

test('AI Studio preview hosts automatically allow aistudio embedders while custom domains forbid framing', async () => {
  await withEnv(
    { FRAME_ANCESTORS: undefined, APP_URL: 'https://ais-dev-example-123.europe-west2.run.app' },
    async () => {
      const base = await listen(makeApp());
      const r = await fetch(base + '/');
      const csp = r.headers.get('content-security-policy') || '';
      const fa = /frame-ancestors ([^;]*)/.exec(csp)?.[1] || '';
      assert.equal(fa, "'self' https://aistudio.google.com https://*.usercontent.goog");
      assert.equal(r.headers.get('x-frame-options'), null);
    }
  );

  await withEnv(
    { FRAME_ANCESTORS: undefined, APP_URL: 'https://satlyprep.com' },
    async () => {
      const base = await listen(makeApp());
      const r = await fetch(base + '/');
      const csp = r.headers.get('content-security-policy') || '';
      const fa = /frame-ancestors ([^;]*)/.exec(csp)?.[1] || '';
      assert.equal(fa, "'self'");
      assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    }
  );
});

test('a real browser refuses to render the app inside another site\'s iframe', async (t) => {
  let chromium: typeof import('playwright').chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    return t.skip('playwright not available');
  }
  const appBase = await withEnv({ FRAME_ANCESTORS: undefined, APP_URL: undefined }, async () => listen(makeApp()));
  const attacker = await listen((_req: http.IncomingMessage, res: http.ServerResponse) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><iframe id="f" src="${appBase}/subscribe" width="400" height="300"></iframe>`);
  });
  const executablePath = fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
  const browser = await chromium.launch({ args: ['--no-sandbox'], ...(executablePath ? { executablePath } : {}) });
  try {
    const page = await browser.newPage();
    // Attacker origin (different port = different origin): the framed app must not render.
    await page.goto(attacker, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const framed = page.frames().find((f) => f !== page.mainFrame());
    const framedText = framed ? await framed.evaluate(() => document.body?.innerText || '').catch(() => '') : '';
    assert.ok(!framedText.includes('SATLY APP'), 'app content rendered inside a cross-origin frame');

    // Same-origin framing (e.g. the app's own previews) still works, and top-level loads work.
    await page.goto(appBase + '/', { waitUntil: 'load' });
    assert.match(await page.content(), /SATLY APP/);
    await page.setContent('');
    await page.goto(appBase + '/assets/app.js');
    await page.evaluate((src) => {
      const f = document.createElement('iframe');
      f.src = src;
      document.body.appendChild(f);
    }, appBase + '/dashboard');
    await page.waitForTimeout(500);
    const same = page.frames().find((f) => f !== page.mainFrame());
    assert.match(await same!.evaluate(() => document.body.innerText), /SATLY APP/);
  } finally {
    await browser.close();
  }
});
