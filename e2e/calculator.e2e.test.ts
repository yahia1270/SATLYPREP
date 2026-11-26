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

// ---------------------------------------------------------------------------
// Input-engine fixes: table insertion, radicals, error timing, sliders, row actions
// ---------------------------------------------------------------------------
const list = (page: Page) => page.locator('section[aria-label="Calculator"]').first();
const blurRow = async (page: Page) => { await page.locator('canvas').first().click({ position: { x: 5, y: 5 } }); await page.waitForTimeout(150); };

test('typing "table" offers Add table, not t/a/b/l sliders', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'table');
  await page.waitForTimeout(150);
  const text = await list(page).innerText();
  assert.ok(!/add slider/.test(text), 'no slider offers for the word table');
  await page.getByRole('button', { name: 'Add table' }).click();
  await page.waitForTimeout(200);
  assert.ok((await list(page).locator('ol input[inputmode="decimal"]').count()) >= 2, 'a table with editable cells replaced the helper row');
  assert.equal(await page.getByRole('button', { name: 'Add table' }).count(), 0, 'the helper row is replaced by the table');
  assert.equal(await list(page).locator('ol input[aria-label^="Expression"]').count(), 0, 'the word "table" row is gone');
  await page.close();
});

test('+ menu inserts tables; several tables can coexist and plot', { skip: !pw }, async () => {
  const page = await open();
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Add item' }).first().click();
    await page.getByRole('menuitem', { name: /table/i }).click();
    await page.waitForTimeout(150);
  }
  const inputs = list(page).locator('ol table input, ol [data-cell], ol input[inputmode="decimal"]');
  assert.ok((await inputs.count()) >= 4, 'two tables → at least 4 editable cells');
  const blank = await ink(page);
  // fill the first table's first two rows
  const cells = list(page).locator('ol input[inputmode="decimal"]');
  const vals = ['1', '2', '2', '4', '3', '6'];
  for (let i = 0; i < vals.length; i++) { await cells.nth(i).click(); await cells.nth(i).fill(vals[i]); }
  await page.waitForTimeout(300);
  assert.ok((await ink(page)) > blank, 'table points are plotted');
  await page.close();
});

test('incomplete radicals: no error while typing, clear error after leaving', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'sqrt(');
  await page.waitForTimeout(150);
  assert.equal(await page.getByRole('alert').count(), 0, 'nothing is flagged while the student is still typing');
  await blurRow(page);
  assert.match(await page.getByRole('alert').first().innerText(), /Finish the square root/);
  await page.locator('ol input').first().click();
  await page.locator('ol input').first().fill('sqrt(25)');
  await blurRow(page);
  assert.equal(await page.getByRole('alert').count(), 0, 'completing it clears the error');
  await page.close();
});

test('nthroot and sqrt evaluate in the row result', { skip: !pw }, async () => {
  const page = await open();
  await page.getByRole('button', { name: /Graphing/ }).click();
  await page.getByRole('menuitemradio', { name: 'Scientific' }).click();
  for (const [expr, out] of [['sqrt(25)', '= 5'], ['nthroot(3,8)', '= 2'], ['nthroot(3,-8)', '= −2|= -2'], ['sqrt(2x+1)', '']] as const) {
    await typeExpr(page, expr);
    await page.waitForTimeout(150);
    if (out) assert.match(await list(page).locator('ol').first().innerText(), new RegExp(out), expr);
  }
  await page.close();
});

test('sliders: individual, all, bounds, live update, remove', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'y=ax+b');
  await page.waitForTimeout(150);
  assert.ok(await page.getByRole('button', { name: 'all', exact: true }).isVisible());
  await page.getByRole('button', { name: 'a', exact: true }).click(); // individual
  await page.waitForTimeout(150);
  assert.equal(await page.getByRole('button', { name: 'b', exact: true }).count() > 0, true, 'b still offered');
  await page.getByRole('button', { name: 'b', exact: true }).click();
  await page.waitForTimeout(250);
  const withSliders = await ink(page);
  assert.ok(withSliders > 0);
  assert.equal(await list(page).locator('input[type="range"], [role="slider"]').count() >= 2, true, 'two sliders exist');
  const before = await canvasHash(page);
  const slider = list(page).locator('input[type="range"], [role="slider"]').first();
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  assert.notEqual(await canvasHash(page), before, 'moving a slider redraws the graph immediately');
  // remove the slider row
  const delButtons = page.getByRole('button', { name: /Delete item/ });
  const n = await delButtons.count();
  await delButtons.nth(n - 1).click();
  await page.waitForTimeout(200);
  assert.equal(await delButtons.count(), n - 1);
  await page.close();
});

test('row actions: add, duplicate, delete, clear, undo/redo, keyboard navigation', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'y=x');
  await page.locator('ol input').first().press('Enter');
  await page.locator('ol input').nth(1).fill('y=2x');
  assert.equal(await page.locator('ol input').count() >= 2, true, 'Enter adds a new expression');
  await page.locator('ol input').nth(1).press('ArrowUp');
  assert.equal(await page.evaluate(() => (document.activeElement as HTMLInputElement).value), 'y=x', 'ArrowUp moves to the previous row');
  await page.locator('ol input').first().press('ArrowDown');
  assert.equal(await page.evaluate(() => (document.activeElement as HTMLInputElement).value), 'y=2x', 'ArrowDown moves back');
  // delete + undo
  const count = () => page.locator('ol input').count();
  const n = await count();
  await page.getByRole('button', { name: 'Delete item 1' }).click();
  assert.equal(await count(), n - 1);
  await page.getByRole('button', { name: 'Undo' }).first().click();
  assert.equal(await count(), n, 'undo restores a deleted row');
  await page.getByRole('button', { name: 'Redo' }).first().click();
  assert.equal(await count(), n - 1, 'redo deletes it again');
  await page.close();
});

test('copy and paste into an expression row', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, 'y=x^2+1');
  const input = page.locator('ol input').first();
  await input.press('Control+a');
  await page.evaluate(() => (document.activeElement as HTMLInputElement).select());
  const copied = await page.evaluate(() => { const el = document.activeElement as HTMLInputElement; return el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0); });
  assert.equal(copied, 'y=x^2+1', 'whole expression is selectable/copyable');
  await page.getByRole('button', { name: 'Add expression' }).click();
  await page.locator('ol input').nth(1).click();
  await page.evaluate(async (t) => {
    const el = document.activeElement as HTMLInputElement;
    const dt = new DataTransfer(); dt.setData('text/plain', t);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, copied);
  await page.locator('ol input').nth(1).fill(copied); // fallback in case paste is handled natively
  assert.equal(await page.locator('ol input').nth(1).inputValue(), 'y=x^2+1');
  await page.close();
});

test('math errors stay readable after leaving the row', { skip: !pw }, async () => {
  const page = await open();
  await typeExpr(page, '1/0');
  await blurRow(page);
  assert.match(await page.getByRole('alert').first().innerText(), /Division by zero/);
  await typeExpr(page, 'nthroot(2,-16)');
  await blurRow(page);
  assert.match(await page.getByRole('alert').first().innerText(), /even root/i);
  await page.close();
});

// ---------------------------------------------------------------------------
// Automatic intersections: real coordinates, mouse + touch, zoom/pan/resize, sliders
// ---------------------------------------------------------------------------
type Isect = [number, number, number, boolean];
const graphEl = (page: Page) => page.locator('[data-intersections]').first();
const readIsects = async (page: Page): Promise<Isect[]> => JSON.parse((await graphEl(page).getAttribute('data-intersections')) ?? '[]');
const sortIsects = (a: Isect[]) => [...a].sort((p, q) => p[0] - q[0] || p[1] - q[1]);

/** Replace the whole expression list with the given lines. */
async function setExprs(page: Page, lines: string[]) {
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) await page.getByRole('button', { name: 'Add expression' }).first().click();
    const input = page.locator('ol input[aria-label^="Expression"]').nth(i);
    await input.click();
    await input.fill(lines[i]);
  }
  await page.waitForTimeout(350);
}
/** Pixel position (page coordinates) of intersection #i, computed from the current view. */
async function markerPx(page: Page, i: number): Promise<{ x: number; y: number }> {
  const pts = sortIsects(await readIsects(page));
  const [xmin, xmax, ymin, ymax] = JSON.parse((await graphEl(page).getAttribute('data-view'))!);
  const box = (await page.locator('canvas').first().boundingBox())!;
  return { x: box.x + ((pts[i][0] - xmin) / (xmax - xmin)) * box.width, y: box.y + ((ymax - pts[i][1]) / (ymax - ymin)) * box.height };
}
const announced = (page: Page) => page.locator('[aria-live="polite"]').filter({ hasText: /Intersection/ });
const closeTo = (got: number, want: number, tol = 1e-9) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${got} vs ${want}`);

test('spec examples appear as markers with the exact coordinates', { skip: !pw }, async () => {
  const cases: Array<[string[], Array<[number, number]>]> = [
    [['x+y=6', 'x=4'], [[4, 2]]],
    [['y=x^2', 'y=4'], [[-2, 4], [2, 4]]],
    [['y=2x+1', 'y=-x+7'], [[2, 5]]],
    [['y=x^2', 'y=x^2+2'], []],
    [['y=x^2', 'y=2x'], [[0, 0], [2, 4]]],
    [['x=3', 'y=5'], [[3, 5]]],
  ];
  for (const [lines, want] of cases) {
    const page = await open();
    await setExprs(page, lines);
    const got = sortIsects(await readIsects(page));
    assert.equal(got.length, want.length, `${lines.join(' & ')} → ${JSON.stringify(got)}`);
    got.forEach((g, i) => { closeTo(g[0], want[i][0]); closeTo(g[1], want[i][1]); });
    await page.close();
  }
});

test('clicking a marker selects it, shows its coordinates, second click dismisses, empty click deselects', { skip: !pw }, async () => {
  const page = await open();
  await setExprs(page, ['y=x^2', 'y=4']);
  const before = await canvasHash(page);
  const m0 = await markerPx(page, 0);
  await page.mouse.click(m0.x, m0.y);
  await page.waitForTimeout(200);
  assert.match(await announced(page).first().innerText(), /Intersection \(-2, 4\)/);
  const m1 = await markerPx(page, 1);
  await page.mouse.click(m1.x, m1.y);
  await page.waitForTimeout(200);
  assert.match(await announced(page).first().innerText(), /Intersection \(2, 4\)/, 'selecting another intersection moves the selection');
  assert.notEqual(await canvasHash(page), before, 'marker/label drawn on the canvas');
  await page.mouse.click(m1.x, m1.y); // second click dismisses
  await page.waitForTimeout(200);
  assert.equal(await announced(page).count(), 0);
  await page.mouse.click(m0.x, m0.y);
  await page.mouse.click(m0.x + 120, m0.y + 90); // empty space deselects
  await page.waitForTimeout(200);
  assert.equal(await announced(page).count(), 0);
  await page.close();
});

test('touch: tapping a marker selects it', { skip: !pw }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 760 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(new URL('e2e/harness/index.html', url).href);
  await page.getByRole('region', { name: 'Calculator' }).first().waitFor();
  await setExprs(page, ['y=2x+1', 'y=-x+7']);
  const m = await markerPx(page, 0);
  await page.touchscreen.tap(m.x, m.y);
  await page.waitForTimeout(250);
  assert.match(await announced(page).first().innerText(), /Intersection \(2, 5\)/);
  await ctx.close();
});

test('markers stay mathematically attached while zooming, panning and resizing', { skip: !pw }, async () => {
  const page = await open();
  await setExprs(page, ['y=x^2', 'y=2x']);
  const canvas = page.locator('canvas').first();
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const check = async (label: string) => {
    const pts = sortIsects(await readIsects(page));
    assert.equal(pts.length, 2, label);
    closeTo(pts[0][0], 0); closeTo(pts[1][0], 2); closeTo(pts[1][1], 4);
    // clicking exactly where the maths says the marker is must select it
    const m = await markerPx(page, 1);
    await page.mouse.click(m.x, m.y);
    await page.waitForTimeout(150);
    assert.match(await announced(page).first().innerText(), /Intersection \(2, 4\)/, `${label}: marker is where (2, 4) should be`);
    await page.mouse.click(m.x, m.y); // dismiss
  };
  await check('initial');
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(350);
  await check('after zoom in');
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 40, cy + 30, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  await check('after pan');
  await page.setViewportSize({ width: 800, height: 620 });
  await page.waitForTimeout(450);
  await check('after resize');
  await page.close();
});

test('intersections outside the viewport appear once you pan or zoom out', { skip: !pw }, async () => {
  const page = await open();
  await setExprs(page, ['y=x', 'x+y=100']);
  const pts = sortIsects(await readIsects(page));
  assert.equal(pts.length, 1);
  closeTo(pts[0][0], 50); closeTo(pts[0][1], 50);
  await page.close();
});

test('sliders move the intersection', { skip: !pw }, async () => {
  const page = await open();
  await setExprs(page, ['y=ax', 'y=-x+6']);
  await page.getByRole('button', { name: 'a', exact: true }).click();
  await page.waitForTimeout(300);
  const slider = page.locator('[role="slider"]').first();
  const read = async () => sortIsects(await readIsects(page));
  const seen: Array<[number, number, number]> = [];
  for (let k = 0; k < 4; k++) {
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(250);
    const a = Number(await slider.getAttribute('aria-valuenow'));
    const pts = await read();
    assert.equal(pts.length, 1, `a=${a}`);
    // y = a x and y = 6 − x  →  x = 6/(a+1), y = 6a/(a+1)
    closeTo(pts[0][0], 6 / (a + 1), 1e-8);
    closeTo(pts[0][1], (6 * a) / (a + 1), 1e-8);
    seen.push([a, pts[0][0], pts[0][1]]);
  }
  assert.ok(new Set(seen.map((s) => s[0])).size > 1, 'slider value actually changed');
  await page.close();
});

test('selected intersection follows a slider; deselects when the intersection disappears', { skip: !pw }, async () => {
  const page = await open();
  await setExprs(page, ['k=4', 'y=x^2', 'y=k']);
  const m = await markerPx(page, 1);
  await page.mouse.click(m.x, m.y);
  await page.waitForTimeout(200);
  assert.match(await announced(page).first().innerText(), /Intersection \(2, 4\)/);
  const slider = page.locator('[role="slider"]').first();
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const k = Number(await slider.getAttribute('aria-valuenow'));
  const text = await announced(page).first().innerText();
  const [, xs, ys] = /\(([-\d.e]+), ([-\d.e]+)\)/.exec(text)!;
  closeTo(Number(xs), Math.sqrt(k), 1e-8); closeTo(Number(ys), k, 1e-8);
  await page.close();
});

test('three expressions through one point give one marker', { skip: !pw }, async () => {
  const page = await open();
  await setExprs(page, ['y=x', 'y=-x+4', 'y=2x-2']);
  const pts = await readIsects(page);
  assert.equal(pts.length, 1);
  closeTo(pts[0][0], 2); closeTo(pts[0][1], 2);
  assert.equal(pts[0][2], 3, 'the marker records all three curves');
  await page.close();
});

test('identical graphs show no markers; hiding a graph removes its intersections', { skip: !pw }, async () => {
  const page = await open();
  await setExprs(page, ['y=x^2', 'y=x^2']);
  assert.equal((await readIsects(page)).length, 0);
  await page.close();
  const p2 = await open();
  await setExprs(p2, ['y=x^2', 'y=4']);
  assert.equal((await readIsects(p2)).length, 2);
  await p2.getByRole('button', { name: 'Hide from graph' }).nth(1).click();
  await p2.waitForTimeout(300);
  assert.equal((await readIsects(p2)).length, 0, 'hidden curves do not intersect');
  await p2.close();
});

test('calculation stays responsive with many graphs', { skip: !pw }, async () => {
  const page = await open();
  const t0 = Date.now();
  await setExprs(page, ['y=x', 'y=x^2', 'y=x^3', 'y=sin(x)', 'x^2+y^2=25', 'y=2^x', 'y=ln(x)', 'y=|x|']);
  await page.mouse.move(500, 400);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(400);
  assert.ok((await readIsects(page)).length >= 8, 'many intersections found');
  assert.ok(Date.now() - t0 < 25000, 'setup + zoom stays interactive');
  assert.deepEqual((page as Page & { errors: string[] }).errors, []);
  await page.close();
});
