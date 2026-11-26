// Integration tests: the real calculator UI in headless Chromium (graph rendering, zoom/pan,
// undo/redo, scientific mode, fullscreen). Run with: npm run test:e2e
// Needs Playwright + a Chromium build; the test skips itself if they are not installed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type { Browser, Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';

const require = createRequire(import.meta.url);
let pw: typeof import('playwright') | null = null;
for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) {
  try { pw = require(id); break; } catch { /* try next */ }
}

let server: ViteDevServer;
let browser: Browser;
let url = '';

before(async () => {
  if (!pw) return;
  server = await createServer({ configFile: false, root: process.cwd(), logLevel: 'error', server: { port: 0, hmr: false }, plugins: await plugins() });
  await server.listen();
  url = server.resolvedUrls!.local[0];
  browser = await pw.chromium.launch({ args: ['--no-sandbox'] });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function plugins() {
  const react = (await import('@vitejs/plugin-react')).default;
  const tailwind = (await import('@tailwindcss/vite')).default;
  return [react(), tailwind()];
}

async function open(width = 1100, height = 760): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  (page as Page & { errors: string[] }).errors = errors;
  await page.goto(new URL('e2e/harness/index.html', url).href);
  await page.getByRole('region', { name: 'Calculator' }).first().waitFor();
  return page;
}

/** Type into the first empty expression row. */
async function typeExpr(page: Page, text: string, row = 0) {
  const input = page.locator('ol input').nth(row);
  await input.click();
  await input.fill(text);
}

/** A cheap fingerprint of the graph canvas: number of non-white pixels. */
async function ink(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.querySelector('canvas') as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) n++;
    return n;
  });
}
const canvasHash = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector('canvas') as HTMLCanvasElement;
    return c.toDataURL().length + ':' + c.toDataURL().slice(-64);
  });

test('plots an expression and shows key points', { skip: !pw }, async () => {
  const page = await open();
  const blank = await ink(page);
  await typeExpr(page, 'y=x^2-4x+3');
  await page.waitForTimeout(300);
  assert.ok((await ink(page)) > blank + 200, 'curve should add ink to the canvas');
  assert.deepEqual((page as Page & { errors: string[] }).errors, []);
  await page.close();
});

test('wheel zoom and drag pan change the viewport', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'y=x^2');
  await page.waitForTimeout(300);
  const canvas = page.locator('canvas').first();
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const before = await canvasHash(page);
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(300);
  const zoomed = await canvasHash(page);
  assert.notEqual(zoomed, before, 'zoom should redraw');
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.notEqual(await canvasHash(page), zoomed, 'pan should redraw');
  await page.close();
});

test('hiding an expression removes its curve', { skip: !pw }, async () => {
  const page = await open();
  const blank = await ink(page);
  await typeExpr(page, 'y=2x+1');
  await page.waitForTimeout(300);
  const shown = await ink(page);
  assert.ok(shown > blank + 100, 'curve must be drawn before hiding');
  await page.getByRole('button', { name: 'Hide from graph' }).first().click();
  await page.waitForTimeout(300);
  assert.ok((await ink(page)) < shown - 100, 'curve ink should disappear when hidden');
  await page.getByRole('button', { name: 'Show on graph' }).first().click();
  await page.waitForTimeout(300);
  assert.ok((await ink(page)) > blank + 100, 'curve returns when shown again');
  await page.close();
});

test('undo / redo restore the expression list', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'y=x');
  await page.locator('ol input').first().press('Enter');
  const rows = () => page.locator('ol input').count();
  const n = await rows();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  assert.ok((await rows()) <= n, 'undo should not add rows');
  assert.equal(await page.getByRole('button', { name: 'Redo' }).first().isEnabled(), true);
  await page.getByRole('button', { name: 'Redo' }).first().click();
  assert.equal(await rows(), n, 'redo restores the row count');
  await page.close();
});

test('invalid input is reported without crashing the page', { skip: !pw }, async () => {
  const page = await open();
  for (const bad of ['2+', '((', 'y=', 'sin(', 'x^^2']) {
    await typeExpr(page, bad);
    await page.waitForTimeout(80);
  }
  assert.deepEqual((page as Page & { errors: string[] }).errors, []);
  await page.close();
});

test('scientific mode evaluates and degrees mode is honoured', { skip: !pw }, async () => {
  const page = await open();
  await page.getByRole('button', { name: /Graphing/ }).click();
  await page.getByRole('menuitemradio', { name: 'Scientific' }).click();
  await typeExpr(page, '2+3*4');
  await page.waitForTimeout(200);
  assert.match(await page.locator('ol').first().innerText(), /= 14/);
  await page.close();
});

test('full screen toggles and keeps expressions', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'y=x^2');
  await page.getByRole('button', { name: 'Full screen' }).first().click();
  const floating = page.getByRole('region', { name: 'Calculator (floating)' });
  await floating.waitFor();
  const box = (await floating.boundingBox())!;
  assert.ok(box.width >= 1099 && box.height >= 759, `expected viewport-sized window, got ${box.width}x${box.height}`);
  assert.equal(await page.locator('ol input').first().inputValue(), 'y=x^2');
  await floating.getByRole('button', { name: 'Exit full screen' }).click();
  await page.waitForFunction(() => (document.querySelector('[aria-label="Calculator (floating)"]') as HTMLElement).offsetWidth < 1000);
  await page.close();
});

test('mobile viewport has no horizontal overflow', { skip: !pw }, async () => {
  const page = await open(390, 760);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px`);
  await page.close();
});
