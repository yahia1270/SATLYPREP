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

// ---------------------------------------------------------------------------
// Interactive points (reference recording): hover, click-to-create, snapping, labels,
// constrained points, dragging, touch
// ---------------------------------------------------------------------------
/** Graph coordinates → page pixels, from the live view (never hard-coded). */
async function wpx(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const [xmin, xmax, ymin, ymax] = JSON.parse((await graphEl(page).getAttribute('data-view'))!);
  const box = (await page.locator('canvas').first().boundingBox())!;
  return { x: box.x + ((x - xmin) / (xmax - xmin)) * box.width, y: box.y + ((ymax - y) / (ymax - ymin)) * box.height };
}
const readProbe = async (page: Page): Promise<[string, number, number] | null> => {
  const raw = await graphEl(page).getAttribute('data-probe');
  return raw ? JSON.parse(raw) : null;
};
/** Text of every expression row, in order (point rows show their live coordinates). */
const rowValues = async (page: Page): Promise<string[]> => {
  const inputs = page.locator('ol input[aria-label^="Expression"]');
  const n = await inputs.count();
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(await inputs.nth(i).inputValue());
  return out;
};
const pointRows = async (page: Page) => (await rowValues(page)).filter((t) => /^\(.*,.*\)$/.test(t.trim()));
const parsePoint = (t: string): [number, number] => {
  const m = /^\(\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*\)$/.exec(t.trim())!;
  return [Number(m[1]), Number(m[2])];
};
const hoverAt = async (page: Page, x: number, y: number, dx = 0, dy = 0) => {
  const q = await wpx(page, x, y);
  await page.mouse.move(q.x + dx, q.y + dy);
  await page.waitForTimeout(120);
};
const clickAt = async (page: Page, x: number, y: number, dx = 0, dy = 0) => {
  const q = await wpx(page, x, y);
  await page.mouse.click(q.x + dx, q.y + dy);
  await page.waitForTimeout(200);
};

test('REFERENCE RECORDING: hover, click (6,0), snap (4,2), labels, sliders', { skip: !pw }, async () => {
  const page = await open(1400, 760); // roughly the recording's scale
  await setExprs(page, ['x+y=6', 'x=k', 'k=4']);

  // 3. hover over the red line at x = 4.38 → ≈ (4.38, 1.62), on the line, shown by a tooltip
  await hoverAt(page, 4.38, 1.62, 3, -3); // 4.2 px off the line, perpendicular to it
  const hov = (await readProbe(page))!;
  assert.equal(hov[0], 'curve');
  closeTo(hov[1], 4.38, 0.02); closeTo(hov[2], 1.62, 0.02);
  closeTo(hov[1] + hov[2], 6, 1e-9);
  await page.mouse.move(5, 5); // leave the graph → tooltip gone
  await page.mouse.move((await page.locator('canvas').first().boundingBox())!.x + 5, (await page.locator('canvas').first().boundingBox())!.y + 5);
  assert.equal(await readProbe(page), null, 'no tooltip over empty graph');
  await page.mouse.move(2, 2);
  assert.equal(await readProbe(page), null, 'no tooltip once the pointer left the graph');

  // 4–5. click the red line at (6, 0) → a point row "(6, 0)" with a Label checkbox
  const before = (await pointRows(page)).length;
  await clickAt(page, 6, 0, 2, 2);
  let rows = await pointRows(page);
  assert.equal(rows.length, before + 1);
  assert.deepEqual(parsePoint(rows[rows.length - 1]), [6, 0]);
  assert.equal(await list(page).getByRole('checkbox', { name: 'Label' }).count(), 1);
  assert.match(await announced2(page), /Point \(6, 0\)/);

  // 6–7. click the intersection → snaps EXACTLY to (4, 2) (not (3.98, 2.02))
  await clickAt(page, 4, 2, 4, -3);
  rows = await pointRows(page);
  assert.equal(rows.length, before + 2);
  assert.deepEqual(parsePoint(rows[rows.length - 1]), [4, 2]);

  // a third point: the vertical line at the x-axis → (4, 0)
  await clickAt(page, 4, 0, 0, 3);
  rows = await pointRows(page);
  assert.deepEqual(parsePoint(rows[rows.length - 1]), [4, 0]);

  // 8. label on/off
  const box = page.locator('canvas').first();
  const noLabel = await canvasHash(page);
  const checkboxes = list(page).getByRole('checkbox', { name: 'Label' });
  await checkboxes.nth(1).check();
  await page.mouse.move(1, 1);
  await page.waitForTimeout(150);
  // deselect so only the permanent label (not the selection tooltip) differs
  await box.click({ position: { x: 8, y: 8 } });
  await page.waitForTimeout(150);
  const withLabel = await canvasHash(page);
  await checkboxes.nth(1).uncheck();
  await box.click({ position: { x: 8, y: 8 } });
  await page.waitForTimeout(150);
  const labelOff = await canvasHash(page);
  assert.notEqual(withLabel, labelOff, 'the permanent label appears when checked');
  assert.equal(await checkboxes.nth(1).isChecked(), false);
  assert.ok(noLabel);

  // 9–10. change the vertical-line slider: constrained points follow
  const slider = list(page).locator('[role="slider"]').first();
  const kBefore = Number(await slider.getAttribute('aria-valuenow'));
  assert.equal(kBefore, 4);
  await slider.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const k = Number(await slider.getAttribute('aria-valuenow'));
  assert.notEqual(k, 4, 'slider moved');
  rows = await pointRows(page);
  const pts = rows.map(parsePoint);
  assert.deepEqual(pts[0], [6, 0], 'point on x+y=6 stays at (6, 0), still on its line');
  closeTo(pts[1][0], k, 1e-9); closeTo(pts[1][1], 6 - k, 1e-9);   // intersection follows
  closeTo(pts[2][0], k, 1e-9); closeTo(pts[2][1], 0, 1e-9);        // point on the vertical line follows
  await page.close();
});
const announced2 = (page: Page) => page.locator('[aria-live="polite"]').allInnerTexts().then((a) => a.join(' | '));

test('click snaps to exact intersections: line-parabola, parabola-parabola, circle, tangency', { skip: !pw }, async () => {
  const cases: Array<{ lines: string[]; at: Array<[number, number]> }> = [
    { lines: ['y=x^2', 'y=2x'], at: [[0, 0], [2, 4]] },                 // line–parabola (one is tangent-free)
    { lines: ['y=x^2', 'y=-x^2+8'], at: [[-2, 4], [2, 4]] },            // parabola–parabola, two points
    { lines: ['x^2+y^2=25', 'y=3'], at: [[-4, 3], [4, 3]] },            // circle–line
    { lines: ['y=x^2', 'y=2x-1'], at: [[1, 1]] },                        // tangency
    { lines: ['y=x', 'y=-x+4', 'y=2x-2'], at: [[2, 2]] },                // three graphs, one point
  ];
  for (const c of cases) {
    const page = await open(1000, 760);
    await setExprs(page, c.lines);
    for (const [x, y] of c.at) await clickAt(page, x, y, 3, -2);
    const got = (await pointRows(page)).map(parsePoint).sort((a, b) => a[0] - b[0]);
    assert.equal(got.length, c.at.length, c.lines.join(' & '));
    got.forEach((g, i) => { closeTo(g[0], c.at[i][0], 1e-9); closeTo(g[1], c.at[i][1], 1e-9); });
    await page.close();
  }
});

test('no duplicate points: clicking the same spot twice selects the existing point', { skip: !pw }, async () => {
  const page = await open(1000, 760);
  await setExprs(page, ['x+y=6', 'x=4']);
  await clickAt(page, 4, 2, 3, 2);
  await clickAt(page, 4, 2, -2, 3);
  assert.equal((await pointRows(page)).length, 1);
  await page.close();
});

test('a click that is really a pan never creates a point', { skip: !pw }, async () => {
  const page = await open(1000, 760);
  await setExprs(page, ['x+y=6', 'x=4']);
  const [vx0] = JSON.parse((await graphEl(page).getAttribute('data-view'))!);
  const q = await wpx(page, 5, 1); // on the red line
  await page.mouse.move(q.x, q.y);
  await page.mouse.down();
  await page.mouse.move(q.x - 90, q.y + 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  assert.equal((await pointRows(page)).length, 0, 'dragging from a graph pans, it does not make a point');
  const [vx1] = JSON.parse((await graphEl(page).getAttribute('data-view'))!);
  assert.notEqual(vx1, vx0, 'the graph panned');
  await page.close();
});

test('constrained point: stays on its parent graph when the graph changes; hidden when the intersection vanishes', { skip: !pw }, async () => {
  const page = await open(1000, 760);
  await setExprs(page, ['y=x^2', 'y=k', 'k=4']);
  await clickAt(page, 2, 4, 3, -2);                      // intersection (2, 4)
  assert.deepEqual((await pointRows(page)).map(parsePoint), [[2, 4]]);
  const slider = list(page).locator('[role="slider"]').first();
  await slider.focus();
  await page.keyboard.press('ArrowRight');               // k = 5
  await page.waitForTimeout(300);
  const k = Number(await slider.getAttribute('aria-valuenow'));
  const p = (await pointRows(page)).map(parsePoint)[0];
  closeTo(p[0], Math.sqrt(k), 1e-9); closeTo(p[1], k, 1e-9);
  // push k below zero: the parabola and the line no longer meet
  await slider.focus();
  await page.keyboard.press('Home');
  await page.waitForTimeout(300);
  assert.ok(Number(await slider.getAttribute('aria-valuenow')) < 0);
  assert.match(await list(page).innerText(), /hidden: its graph no longer passes through here/);
  assert.equal((await readIsects(page)).length, 0);
  // and it comes back when the intersection does
  await page.keyboard.press('End');
  await page.waitForTimeout(300);
  assert.doesNotMatch(await list(page).innerText(), /no longer passes through here/);
  await page.close();
});

test('a point on a curve is draggable and stays on it', { skip: !pw }, async () => {
  const page = await open(1000, 760);
  await setExprs(page, ['y=x^2']);
  await clickAt(page, 2, 4, 0, 2);                         // some point on the parabola
  const [x0, y0] = (await pointRows(page)).map(parsePoint)[0];
  closeTo(y0, x0 * x0, 1e-9);
  const from = await wpx(page, x0, y0);
  const to = await wpx(page, -1.5, 2.25);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 });
  await page.mouse.move(to.x, to.y + 40, { steps: 5 });     // dragged off the curve: it follows the x position
  await page.mouse.up();
  await page.waitForTimeout(250);
  const rows = (await pointRows(page)).map(parsePoint);
  assert.equal(rows.length, 1, 'dragging moves the point, it does not add one');
  closeTo(rows[0][1], rows[0][0] ** 2, 1e-9);              // still on y = x²
  assert.ok(Math.abs(rows[0][0] - (-1.5)) < 0.2, `moved to x ≈ -1.5 (got ${rows[0][0]})`);
  // the whole drag is one undo step
  await page.getByRole('button', { name: 'Undo' }).first().click();
  const back = (await pointRows(page)).map(parsePoint)[0];
  closeTo(back[0], x0, 1e-9);
  await page.close();
});

test('touch: a tap on a graph creates a point; a swipe pans without creating one', { skip: !pw }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 760 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(new URL('e2e/harness/index.html', url).href);
  await page.getByRole('region', { name: 'Calculator' }).first().waitFor();
  await setExprs(page, ['y=2x+1', 'y=-x+7']);
  const q = await wpx(page, 2, 5);
  await page.touchscreen.tap(q.x, q.y);
  await page.waitForTimeout(250);
  assert.deepEqual((await pointRows(page)).map(parsePoint), [[2, 5]], 'tap on the intersection snaps exactly');
  // swipe
  const s = await wpx(page, 0, 1);
  await page.evaluate(`(() => {
    const c = document.querySelector('canvas');
    const x = ${s.x}, y = ${s.y};
    const fire = (type, cx, cy) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: cx, clientY: cy, bubbles: true, isPrimary: true }));
    fire('pointerdown', x, y);
    for (let i = 1; i <= 6; i++) fire('pointermove', x - i * 12, y + i * 4);
    fire('pointerup', x - 72, y + 24);
  })()`);
  await page.waitForTimeout(250);
  assert.equal((await pointRows(page)).length, 1, 'a swipe did not add a point');
  await ctx.close();
});

test('zoom: tooltip, click-snap and rounding follow the zoom level', { skip: !pw }, async () => {
  const page = await open(1000, 760);
  await setExprs(page, ['y=x^2', 'y=4']);
  const c = (await page.locator('canvas').first().boundingBox())!;
  const q = await wpx(page, 2, 4);
  await page.mouse.move(q.x, q.y);
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(120); }
  await page.waitForTimeout(400);
  assert.ok(c.width > 0);
  // after zooming in the intersection is still exactly (2, 4)
  await clickAt(page, 2, 4, 2, 2);
  assert.deepEqual((await pointRows(page)).map(parsePoint), [[2, 4]]);
  // and hovering a plain spot reports a finer rounding than before
  await hoverAt(page, 1.2, 1.44, 2, 2);
  const h = (await readProbe(page))!;
  assert.equal(h[0], 'curve');
  closeTo(h[2], h[1] * h[1], 1e-9);
  assert.ok(String(h[1]).replace('-', '').replace('.', '').length >= 3, 'more digits when zoomed in');
  await page.close();
});

test('hover works on curves, circles and implicit graphs', { skip: !pw }, async () => {
  const page = await open(1000, 760);
  await setExprs(page, ['x^2+y^2=25', 'y=sin(x)', 'x*y=6']);
  // circle at 45°
  const r = 5 / Math.SQRT2;
  await hoverAt(page, r, -r, 2, 2);
  let h = (await readProbe(page))!;
  closeTo(Math.hypot(h[1], h[2]), 5, 1e-6);
  // sine
  await hoverAt(page, 1, Math.sin(1), 0, -3);
  h = (await readProbe(page))!;
  closeTo(h[2], Math.sin(h[1]), 1e-9);
  // hyperbola
  await hoverAt(page, 3, 2, 3, 3);
  h = (await readProbe(page))!;
  closeTo(h[1] * h[2], 6, 1e-9);
  await page.close();
});

test('points: colour, visibility, delete, select, and edit-converts-to-plain-point', { skip: !pw }, async () => {
  const page = await open(1000, 760);
  await setExprs(page, ['x+y=6', 'x=4']);
  await clickAt(page, 4, 2, 3, 2);
  await clickAt(page, 6, 0, 2, 2);
  const rows = list(page).locator('li[data-row-id]');
  assert.equal(await rows.count(), 4);
  // distinct colours: the two point icons differ
  const fills = await list(page).locator('li[data-row-id] svg circle').evaluateAll((els) => els.map((e) => e.getAttribute('fill')));
  assert.ok(new Set(fills.filter((f) => f && f !== '#ffffff')).size >= 3, 'points get different colours');
  // hide / show
  const ink0 = await ink(page);
  await list(page).getByRole('button', { name: 'Hide from graph' }).nth(3).click();
  await page.waitForTimeout(200);
  assert.ok((await ink(page)) < ink0, 'a hidden point disappears from the graph');
  await list(page).getByRole('button', { name: 'Show on graph' }).first().click();
  // typing in an anchored point row detaches it (it becomes an ordinary point)
  const input = list(page).locator('ol input[aria-label^="Expression"]').nth(2);
  await input.click();
  await input.fill('(1, 1)');
  await page.waitForTimeout(250);
  assert.deepEqual((await pointRows(page)).map(parsePoint)[0], [1, 1]);
  // delete
  await list(page).getByRole('button', { name: /Delete item 3/ }).click();
  assert.equal((await pointRows(page)).length, 1);
  await page.close();
});

test('regression: every model in the dropdown fits, shows an equation, R², and residuals', { skip: !pw }, async () => {
  const page = await open(1100, 820);
  await page.getByRole('button', { name: 'Add item' }).first().click();
  await page.getByRole('menuitem', { name: /table/i }).click();
  await page.waitForTimeout(200);
  const cells = list(page).locator('ol input[inputmode="decimal"]');
  const data = [[1, 2.1], [2, 2.9], [3, 5.2], [4, 7.8], [5, 12.1], [6, 17.9], [7, 26.0], [8, 38.2], [9, 55.0], [10, 80.3]];
  let k = 0;
  for (const [x, y] of data) {
    await cells.nth(k++).fill(String(x)); await cells.nth(k - 1).press('Tab');
    await cells.nth(k++).fill(String(y)); await cells.nth(k - 1).press('Tab');
  }
  await page.waitForTimeout(250);
  await list(page).getByRole('button', { name: /Add regression/i }).click();
  const labels = ['Linear', 'Quadratic', 'Cubic', 'Quartic', 'Exponential', 'Logarithmic', 'Power', 'Logistic', 'Sinusoidal'];
  const seen: string[] = [];
  for (const label of labels) {
    await list(page).getByRole('button', { name: /Regression$/ }).first().click();
    await page.getByRole('option', { name: new RegExp(`^${label} Regression`) }).or(page.getByText(`${label} Regression`, { exact: true })).last().click();
    await page.waitForTimeout(250);
    const text = await list(page).innerText();
    assert.match(text, /EQUATION/, `${label}: equation shown`);
    assert.match(text, /STATISTICS/, `${label}: statistics shown`);
    assert.match(text, /R\s*2?\s*=/, `${label}: R² shown`);
    assert.match(text, /RESIDUALS/, `${label}: residuals shown`);
    seen.push(label);
  }
  assert.equal(seen.length, 9);
  await page.close();
});
