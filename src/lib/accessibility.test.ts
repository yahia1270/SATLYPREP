/**
 * Accessibility checks that run in CI over the student-facing screens (every .tsx file under
 * src/ except the Admin* screens, which only staff use). They read the source, so they run without
 * a browser or a database:
 *  - every <img> has an alt attribute (alt="" for decorative images),
 *  - every text field, dropdown and text area has a name a screen reader can announce
 *    (a <label htmlFor>, a wrapping <label>, aria-label or aria-labelledby),
 *  - the page declares its language, and translated words carry their own lang,
 *  - dark mode never uses the grey that fails contrast on the dark background.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Tests run from the repository root (npm test / scripts/run-tests.mjs).
const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : walk(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

const studentFiles = walk(SRC).filter((f) => !/[\\/]Admin[^\\/]*\.tsx$/.test(f));

/** Opening JSX tags named `name`, with braces and quoted strings skipped while looking for ">". */
function openingTags(src: string, name: string): Array<{ start: number; text: string }> {
  const out: Array<{ start: number; text: string }> = [];
  const re = new RegExp(`<${name}(?=[\\s/>])`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 0;
    let quote: string | null = null;
    let i = m.index + 1;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === quote) quote = null;
        continue;
      }
      if (depth === 0 && (c === '"' || c === "'")) quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    out.push({ start: m.index, text: src.slice(m.index, i + 1) });
  }
  return out;
}

/** File text with block comments blanked out (line numbers kept), so "<input>" in a comment is ignored. */
const readSource = (f: string) =>
  fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

const lineOf = (src: string, index: number) => src.slice(0, index).split('\n').length;
const rel = (f: string) => path.relative(ROOT, f);

test('the student screens were found', () => {
  assert.ok(studentFiles.length > 40, `only ${studentFiles.length} files found under ${SRC}`);
});

test('every image has alt text', () => {
  const missing: string[] = [];
  for (const f of studentFiles) {
    const src = readSource(f);
    for (const t of openingTags(src, 'img')) {
      if (!/\balt=/.test(t.text)) missing.push(`${rel(f)}:${lineOf(src, t.start)}`);
    }
  }
  assert.deepEqual(missing, [], `<img> without alt (use alt="" for decoration):\n${missing.join('\n')}`);
});

test('every form field has a name a screen reader can announce', () => {
  const missing: string[] = [];
  for (const f of studentFiles) {
    const src = readSource(f);
    const htmlFors = new Set([...src.matchAll(/htmlFor="([^"]+)"/g)].map((m) => m[1]));
    for (const name of ['input', 'select', 'textarea']) {
      for (const t of openingTags(src, name)) {
        if (/type=["'](hidden|submit|button|checkbox|radio)["']/.test(t.text)) continue;
        if (/aria-label(ledby)?=/.test(t.text)) continue;
        const id = /\bid="([^"]+)"/.exec(t.text)?.[1];
        if (id && htmlFors.has(id)) continue;
        if (/\bid=\{/.test(t.text) && /htmlFor=\{/.test(src)) continue;
        // Wrapped in a <label> that is still open at this point.
        const before = src.slice(Math.max(0, t.start - 1500), t.start);
        if (before.lastIndexOf('<label') > before.lastIndexOf('</label>')) continue;
        missing.push(`${rel(f)}:${lineOf(src, t.start)} <${name}>`);
      }
    }
  }
  assert.deepEqual(
    missing,
    [],
    `Form fields without a label (add <label htmlFor> + id, or aria-label):\n${missing.join('\n')}`
  );
});

test('the page declares its language, and translations declare theirs', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<html[^>]*\slang="en"/);
  const translations = fs.readFileSync(path.join(SRC, 'components/vocab/VocabTranslationDisplay.tsx'), 'utf8');
  assert.equal((translations.match(/\blang=\{/g) ?? []).length >= 2, true, 'translated text needs lang={code}');
});

test('dark mode text never uses the low-contrast greys (slate-500/600 on the navy background)', () => {
  const offenders: string[] = [];
  for (const f of studentFiles) {
    const src = readSource(f);
    for (const m of src.matchAll(/(?<![\w-])dark:text-slate-(500|600)(?![\w/-])/g)) {
      offenders.push(`${rel(f)}:${lineOf(src, m.index ?? 0)}`);
    }
  }
  assert.deepEqual(offenders, [], `Use dark:text-slate-400 or lighter:\n${offenders.join('\n')}`);
});

test('the app has a skip link to the main content', () => {
  const layout = fs.readFileSync(path.join(SRC, 'components/SidebarLayout.tsx'), 'utf8');
  assert.match(layout, /Skip to main content/);
  assert.match(layout, /<main\s[^>]*id="main-content"/);
});
