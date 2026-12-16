import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PAGE_ROUTES } from './siteRoutes.ts';
import { DEFAULT_PAGE_META, PAGE_META_ROUTES, applyPageMeta, pageMetaFor } from './pageMeta.ts';

const root = path.resolve(import.meta.dirname, '../..');

test('every screen has its own title and description', () => {
  for (const route of PAGE_ROUTES) {
    if (route === 'dashboard') continue;
    assert.ok(PAGE_META_ROUTES.includes(route), `no title for #${route} in src/lib/pageMeta.ts`);
  }
});

test('only real screens are listed', () => {
  const known = new Set<string>([...PAGE_ROUTES, 'not-found']);
  for (const route of PAGE_META_ROUTES) assert.ok(known.has(route), `#${route} is not a screen`);
});

test('titles and descriptions fit search and share previews', () => {
  // The home page's text lives in index.html and is checked there, so only the screens are here.
  for (const route of PAGE_META_ROUTES) {
    const meta = pageMetaFor(route);
    assert.ok(meta.title.length <= 60, `title too long for #${route}: ${meta.title}`);
    assert.ok(meta.description.length >= 30 || route === 'admin', `description too short for #${route}`);
    assert.ok(meta.description.length <= 160, `description too long for #${route}`);
  }
});

test('home and unknown screens use the home page text from index.html', () => {
  assert.deepEqual(pageMetaFor('dashboard'), DEFAULT_PAGE_META);
  assert.deepEqual(pageMetaFor('some-new-screen'), DEFAULT_PAGE_META);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(html.includes(`<title>${DEFAULT_PAGE_META.title}</title>`));
  assert.ok(html.includes(`<meta name="description" content="${DEFAULT_PAGE_META.description}" />`));
});

test('applyPageMeta sets the tab title and the description tag', () => {
  const attrs = new Map<string, string>([['name', 'description'], ['content', 'old']]);
  const tag = {
    setAttribute: (k: string, v: string) => attrs.set(k, v),
  };
  const doc = {
    title: '',
    querySelector: () => tag,
  } as unknown as Document;
  applyPageMeta('subscribe', doc);
  assert.equal(doc.title, 'SatlyPrep Pro plans · SatlyPrep');
  assert.match(attrs.get('content') ?? '', /Pro plan/);
});

test('icon set and web app manifest are in place', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const file of ['favicon.ico', 'favicon-32.png', 'apple-touch-icon.png', 'site.webmanifest']) {
    assert.ok(html.includes(`href="/${file}"`), `index.html does not link /${file}`);
    assert.ok(fs.existsSync(path.join(root, 'public', file)), `public/${file} is missing`);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/site.webmanifest'), 'utf8'));
  for (const icon of manifest.icons) {
    assert.ok(fs.existsSync(path.join(root, 'public', icon.src)), `manifest icon ${icon.src} is missing`);
  }
  assert.ok(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable'));
});
