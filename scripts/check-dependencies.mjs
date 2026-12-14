// Dependency security gate (V-18). Run before releases / in CI:
//   node scripts/check-dependencies.mjs
// Fails when:
//  0. npm audit could not run at all (fails closed instead of reporting zero),
//  1. npm audit reports any HIGH or CRITICAL advisory (all dependencies, incl. transitive),
//  2. any audit finding remains in the production tree (--omit=dev),
//  3. a second lockfile (bun.lock) resolves key packages differently from package-lock.json,
//  (4. warns, without failing, about direct runtime dependencies never referenced in the code)
//  5. package-lock.json is out of sync with package.json (npm ci --dry-run).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const problems = [];
const npm = (args) => {
  try {
    return execFileSync('npm', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 });
  } catch (e) {
    return e.stdout || '';
  }
};

// 1 + 2. npm audit
for (const [label, extra] of [['all dependencies', []], ['production dependencies', ['--omit=dev']]]) {
  const report = JSON.parse(npm(['audit', '--package-lock-only', '--json', ...extra]) || '{}');
  // Fail closed: if the audit could not run (registry down, network error), npm prints an
  // error object with no counts. Treating that as "0 advisories" would pass the gate silently.
  if (report.error || !report.metadata?.vulnerabilities) {
    problems.push(`${label}: npm audit did not run (${report.message || report.error?.summary || 'no result'}); retry the job`);
    console.log(`npm audit, ${label}: did not run`);
    continue;
  }
  const v = report.metadata.vulnerabilities;
  const names = Object.entries(report.vulnerabilities || {}).map(([n, x]) => `${n} (${x.severity})`);
  console.log(`npm audit, ${label}:`, JSON.stringify(v));
  if ((v.high || 0) + (v.critical || 0) > 0) problems.push(`${label}: high/critical advisories: ${names.join(', ')}`);
  if (extra.length && (v.total || 0) > 0) problems.push(`${label}: advisories in the production tree: ${names.join(', ')}`);
}

// 3. lockfile consistency
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const bunPath = path.join(root, 'bun.lock');
if (fs.existsSync(bunPath)) {
  const bun = fs.readFileSync(bunPath, 'utf8');
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...(pkg.overrides || {}) })) {
    const npmV = lock.packages?.[`node_modules/${name}`]?.version;
    const m = new RegExp(`"${name.replace(/[/.@-]/g, (c) => `\\${c}`)}": \\["${name.replace(/[/.@-]/g, (c) => `\\${c}`)}@([^"]+)"`).exec(bun);
    if (npmV && m && m[1] !== npmV) problems.push(`lockfiles disagree on ${name}: package-lock ${npmV} vs bun.lock ${m[1]} (run \`bun install\` on this branch and commit bun.lock)`);
  }
}

// 4. unused direct runtime dependencies
const sources = [];
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(e.name)) continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.(ts|tsx|mjs|js|css|html)$/.test(e.name)) sources.push(fs.readFileSync(f, 'utf8'));
  }
};
for (const d of ['src', 'scripts', 'e2e']) if (fs.existsSync(path.join(root, d))) walk(path.join(root, d));
for (const f of ['server.ts', 'vite.config.ts', 'index.html', 'neon.ts']) if (fs.existsSync(path.join(root, f))) sources.push(fs.readFileSync(path.join(root, f), 'utf8'));
const corpus = sources.join('\n');
// Needed although never imported directly: react-is is a required peer of recharts.
const KNOWN_INDIRECT = new Set(['react-is']);
for (const name of Object.keys(pkg.dependencies || {})) {
  if (name.startsWith('@types/') || KNOWN_INDIRECT.has(name)) continue;
  if (!corpus.includes(`'${name}`) && !corpus.includes(`"${name}`)) {
    console.warn(`warning: runtime dependency never referenced in code (cleanup candidate): ${name}`);
  }
}

// 5. package-lock in sync with package.json
try {
  execFileSync('npm', ['ci', '--dry-run', '--ignore-scripts'], { cwd: root, stdio: 'pipe' });
} catch {
  problems.push('package-lock.json is out of sync with package.json (npm ci --dry-run failed)');
}

if (problems.length) {
  console.error(`\nDependency check FAILED (${problems.length}):\n - ${problems.join('\n - ')}`);
  process.exit(1);
}
console.log('\nDependency check passed.');
