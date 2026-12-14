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

// ---------------------------------------------------------------------------------------------
// Content Security Policy: no inline scripts in production, a stricter report-only policy, and
// the report endpoint.
// ---------------------------------------------------------------------------------------------

function directive(csp: string, name: string): string {
  return new RegExp(`(?:^|; )${name} ([^;]*)`).exec(csp)?.[1] ?? '';
}

test('production CSP refuses inline scripts and reports violations', async () => {
  await withEnv({ NODE_ENV: 'production', CSP_ALLOW_INLINE_SCRIPTS: undefined }, async () => {
    const base = await listen(makeApp());
    const r = await fetch(base + '/');
    const csp = r.headers.get('content-security-policy') || '';
    const scripts = directive(csp, 'script-src');
    assert.ok(scripts.startsWith("'self'"), scripts);
    assert.doesNotMatch(scripts, /'unsafe-inline'/, 'inline <script> must be refused');
    for (const host of ['https://apis.google.com', 'https://challenges.cloudflare.com', 'https://www.desmos.com']) {
      assert.ok(scripts.includes(host), `script-src keeps ${host}`);
    }
    assert.match(csp, /report-uri \/api\/csp-report/);
    assert.match(csp, /object-src 'none'/);

    const ro = r.headers.get('content-security-policy-report-only') || '';
    const roScripts = directive(ro, 'script-src');
    assert.doesNotMatch(roScripts, /'unsafe-inline'|'unsafe-eval'/, 'report-only target drops inline and eval');
    const roConnect = directive(ro, 'connect-src');
    assert.ok(roConnect.startsWith("'self'"));
    assert.doesNotMatch(roConnect, /(^| )(https:|wss:)( |$)/, 'report-only connect-src names hosts, not whole schemes');
    assert.match(ro, /frame-ancestors 'self'/);
    assert.match(ro, /report-uri \/api\/csp-report/);
  });
});

test('CSP_ALLOW_INLINE_SCRIPTS=true and the Vite dev server allow inline scripts again', async () => {
  await withEnv({ NODE_ENV: 'production', CSP_ALLOW_INLINE_SCRIPTS: 'true' }, async () => {
    const base = await listen(makeApp());
    const csp = (await fetch(base + '/')).headers.get('content-security-policy') || '';
    assert.match(directive(csp, 'script-src'), /'unsafe-inline'/);
  });
  await withEnv({ NODE_ENV: 'development', CSP_ALLOW_INLINE_SCRIPTS: undefined }, async () => {
    const base = await listen(makeApp());
    const r = await fetch(base + '/');
    assert.match(directive(r.headers.get('content-security-policy') || '', 'script-src'), /'unsafe-inline'/);
    assert.equal(r.headers.get('content-security-policy-report-only'), null, 'no report noise from local dev');
  });
});

test('Neon realtime URL is allowed in the report-only connect-src', async () => {
  await withEnv({ NODE_ENV: 'production', NEON_REALTIME_URL: 'wss://rt.example.neon.tech/v1?x=1' }, async () => {
    const base = await listen(makeApp());
    const ro = (await fetch(base + '/')).headers.get('content-security-policy-report-only') || '';
    assert.match(directive(ro, 'connect-src'), /https:\/\/rt\.example\.neon\.tech wss:\/\/rt\.example\.neon\.tech/);
  });
});

test('index.html has no inline script, so the enforced CSP does not break the page', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0);
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /\bsrc=/, `inline <script> found: ${body.slice(0, 60)}`);
    assert.equal(body.trim(), '');
  }
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, 'no inline event handlers');
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'public', 'theme-init.js')));
});

test('CSP reports are parsed without paths or tokens and accepted with 204', async () => {
  const { parseCspReports, createCspReportRouter } = await import('./contentSecurityPolicy.ts');
  const classic = parseCspReports({
    'csp-report': {
      'document-uri': 'https://satlyprep.com/dashboard?token=secret',
      'violated-directive': 'script-src-elem',
      'effective-directive': 'script-src-elem',
      'blocked-uri': 'https://cdn.evil.example/x.js?session=abc',
      disposition: 'enforce',
      'line-number': 12,
    },
  });
  assert.deepEqual(classic, [
    { disposition: 'enforce', directive: 'script-src-elem', blocked: 'https://cdn.evil.example', page: '/dashboard', sourceFile: '', line: 12 },
  ]);
  const modern = parseCspReports([
    { type: 'csp-violation', body: { documentURL: 'https://satlyprep.com/', effectiveDirective: 'script-src', blockedURL: 'eval', disposition: 'report' } },
    { type: 'deprecation', body: {} },
  ]);
  assert.equal(modern.length, 1);
  assert.equal(modern[0].blocked, 'eval');
  assert.equal(modern[0].disposition, 'report');
  assert.deepEqual(parseCspReports('nonsense'), []);

  const app = express();
  app.use(createCspReportRouter());
  const base = await listen(app);
  for (const type of ['application/csp-report', 'application/reports+json']) {
    const r = await fetch(base + '/api/csp-report', { method: 'POST', headers: { 'Content-Type': type }, body: '{"csp-report":{}}' });
    assert.equal(r.status, 204, type);
  }
});

test('a real browser blocks injected inline script but runs the app\'s own files', async (t) => {
  let chromium: typeof import('playwright').chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    return t.skip('playwright not available');
  }
  const base = await withEnv({ NODE_ENV: 'production', CSP_ALLOW_INLINE_SCRIPTS: undefined }, async () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'satly-csp-'));
    tmp.push(dist);
    fs.mkdirSync(path.join(dist, 'assets'));
    fs.writeFileSync(
      path.join(dist, 'index.html'),
      '<!doctype html><html><head><script src="/theme-init.js"></script></head><body>' +
        '<div id="root"></div><img src="x" onerror="window.__handler=1">' +
        '<script>window.__inline = 1</script><script type="module" src="/assets/app.js"></script></body></html>'
    );
    fs.copyFileSync(path.resolve(process.cwd(), 'public', 'theme-init.js'), path.join(dist, 'theme-init.js'));
    fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'document.getElementById("root").textContent = "APP RAN";');
    const app = express();
    app.use((req, res, next) => securityHeadersMiddleware(req, res, next));
    mountProductionFrontend(app, dist);
    return listen(app);
  });
  const executablePath = fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
  const browser = await chromium.launch({ args: ['--no-sandbox'], ...(executablePath ? { executablePath } : {}) });
  try {
    const page = await browser.newPage({ colorScheme: 'dark' });
    await page.goto(base + '/', { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const state = await page.evaluate(() => ({
      root: document.getElementById('root')?.textContent,
      inline: (window as unknown as { __inline?: number }).__inline,
      handler: (window as unknown as { __handler?: number }).__handler,
      dark: document.documentElement.classList.contains('dark'),
    }));
    assert.equal(state.root, 'APP RAN', 'the app bundle still runs');
    assert.equal(state.inline, undefined, 'inline <script> was blocked');
    assert.equal(state.handler, undefined, 'inline event handler was blocked');
    assert.equal(state.dark, true, 'theme-init.js still applies dark mode');
  } finally {
    await browser.close();
  }
});
