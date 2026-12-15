/**
 * Color consistency checks that run in CI over every .tsx file under src/. They read the source,
 * so they need no browser or database:
 *  - the brand colors are used through their Tailwind names (bg-slate-900, text-blue-600,
 *    bg-brand-mist ...), never typed again as hex values like bg-[#0B1F3B], so a change to the
 *    palette in src/index.css reaches every screen,
 *  - purple accents use the brand violet (violet-*), not Tailwind's stock purple-* scale.
 *
 * Left out on purpose: the graphing calculator (src/components/calculator/) keeps its own greys and
 * the full-length test screen keeps its exam-style blues, because both copy the look students see
 * on test day. Gradient stops (from-/via-/to-) on the subject cards are artwork and may use any hue.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : walk(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

const EXEMPT = [/[\\/]components[\\/]calculator[\\/]/, /[\\/]FullLengthTestsPage\.tsx$/];
const files = walk(SRC).filter((f) => !EXEMPT.some((re) => re.test(f)));
const rel = (f: string) => path.relative(ROOT, f);
const lineOf = (src: string, index: number) => src.slice(0, index).split('\n').length;

// Hex values that already have a Tailwind name in src/index.css (@theme).
const BRAND_HEX: Record<string, string> = {
  '0B1F3B': 'slate-900',
  '163056': 'slate-800',
  '071426': 'slate-950',
  F4F7FC: 'slate-50',
  '2563EB': 'blue-600',
  '60A5FA': 'blue-400',
  '10B981': 'emerald-500',
  F59E0B: 'amber-500',
  EF4444: 'red-500',
  '8B5CF6': 'violet-500',
  E9EFF8: 'brand-mist',
  D4DFEE: 'brand-mist-border',
};

test('the screens were found', () => {
  assert.ok(files.length > 50, `only ${files.length} .tsx files found under src/`);
});

test('the palette in src/index.css defines every brand color this test names', () => {
  const css = fs.readFileSync(path.join(SRC, 'index.css'), 'utf8').toUpperCase();
  for (const hex of Object.keys(BRAND_HEX)) {
    assert.ok(css.includes(`#${hex.toUpperCase()}`), `#${hex} is missing from src/index.css`);
  }
});

test('brand colors are used by name, never typed as hex in a class', () => {
  const offenders: string[] = [];
  const re = /(?<![\w-])(?:[a-z]+:)*[a-z]+-\[#([0-9a-fA-F]{6})\]/g;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(re)) {
      const name = BRAND_HEX[m[1].toUpperCase()];
      if (name) offenders.push(`${rel(f)}:${lineOf(src, m.index ?? 0)} ${m[0]} -> use ${name}`);
    }
  }
  assert.deepEqual(offenders, [], `Use the Tailwind name instead of the hex value:\n${offenders.join('\n')}`);
});

test('purple accents use the brand violet, not stock purple', () => {
  const offenders: string[] = [];
  const re = /(?<![\w-])(?:[a-z]+:)*([a-z]+(?:-[a-z]+)*)-purple-\d+/g;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(re)) {
      if (['from', 'via', 'to'].includes(m[1])) continue;
      offenders.push(`${rel(f)}:${lineOf(src, m.index ?? 0)} ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, [], `Use violet-* instead:\n${offenders.join('\n')}`);
});
