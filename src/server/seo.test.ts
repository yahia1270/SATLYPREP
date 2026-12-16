import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import express from 'express';
import { mountProductionFrontend } from './frontend.ts';
import { buildRobotsTxt, buildSitemapXml, createSeoRouter, SITEMAP_PATHS } from './seo.ts';

const tmpDirs: string[] = [];
after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

function makeDist(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'satly-seo-'));
  tmpDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  fs.writeFileSync(path.join(dir, 'og-image.png'), 'png');
  // A stale file of the same name in the build must not win over the server's answer.
  fs.writeFileSync(path.join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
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

test('robots.txt allows the site, keeps the payment return page out and points at the sitemap', () => {
  const body = buildRobotsTxt('https://satlyprep.com');
  assert.match(body, /^User-agent: \*$/m);
  assert.match(body, /^Allow: \/$/m);
  assert.match(body, /^Disallow: \/payment-result$/m);
  assert.match(body, /^Sitemap: https:\/\/satlyprep\.com\/sitemap\.xml$/m);
  assert.doesNotMatch(body, /^Disallow: \/$/m);
});

test('sitemap lists only public pages, never Admin or signed-in screens', () => {
  const xml = buildSitemapXml('https://satlyprep.com');
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(xml, /<loc>https:\/\/satlyprep\.com\/<\/loc>/);
  for (const p of SITEMAP_PATHS) assert.ok(!p.includes('#'), `${p}: search engines ignore # screens`);
  for (const hidden of ['admin', 'review-bank', 'settings', 'payment-result', 'dashboard', 'saved', '/api']) {
    assert.ok(!xml.includes(hidden), `sitemap must not list ${hidden}`);
  }
});

test('served robots.txt and sitemap.xml use SITE_URL, fall back safely, and beat files in the build', async () => {
  const dist = makeDist();
  const app = express();
  app.use(createSeoRouter({ SITE_URL: 'https://www.satlyprep.com/' }));
  mountProductionFrontend(app, dist);
  const srv = await startApp(app);
  try {
    const robots = await fetch(srv.base + '/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(robots.headers.get('content-type') || '', /text\/plain/);
    const robotsBody = await robots.text();
    assert.match(robotsBody, /Sitemap: https:\/\/www\.satlyprep\.com\/sitemap\.xml/);
    assert.doesNotMatch(robotsBody, /^Disallow: \/$/m);

    const sitemap = await fetch(srv.base + '/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.headers.get('content-type') || '', /xml/);
    assert.match(await sitemap.text(), /<loc>https:\/\/www\.satlyprep\.com\/<\/loc>/);

    // The share image is a public file; the protected-file guard and 404s still work.
    assert.equal((await fetch(srv.base + '/og-image.png')).status, 200);
    assert.equal((await fetch(srv.base + '/.env')).status, 404);
    assert.equal((await fetch(srv.base + '/sitemap.xml.bak')).status, 404);
    const missing = await fetch(srv.base + '/no-such-page');
    assert.equal(missing.status, 404);
  } finally {
    await srv.close();
  }

  const fallback = express();
  fallback.use(createSeoRouter({ SITE_URL: 'javascript:alert(1)' }));
  const srv2 = await startApp(fallback);
  try {
    const body = await (await fetch(srv2.base + '/sitemap.xml')).text();
    assert.match(body, /<loc>https:\/\/satlyprep\.ai\.studio\/<\/loc>/);
  } finally {
    await srv2.close();
  }
});
