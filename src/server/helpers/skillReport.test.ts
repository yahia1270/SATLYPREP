import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';

// Skill tags / expected times: admin import by code, and the student weak-area report endpoint.
// Needs a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
const qIds: number[] = [];
let subjectId = 0;
let domainId = 0;
let topicId = 0;

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function makeQuestion(label: string, extra: Record<string, unknown> = {}) {
  const { db, questions } = await mods();
  const [q] = await db
    .insert(questions)
    .values({
      code: `SK-${run}-${label}`,
      subjectId,
      domainId,
      topicId,
      difficulty: 'medium',
      promptText: `Skill test ${label}?`,
      correctChoice: 'A',
      explanation: 'Because A.',
      isPremium: false,
      ...extra,
    })
    .returning();
  qIds.push(q.id);
  return q;
}

async function student(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('./sessions.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
  return { user: u, cookie: `satly_session=${s.rawToken}` };
}

async function get(cookie: string, path: string) {
  const res = await fetch(base + path, { headers: { 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie } });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

before(async () => {
  if (!hasDb) return;
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { db, subjects, domains, topics, eq } = await mods();
  const [subj] = await db.select().from(subjects).where(eq(subjects.slug, 'math'));
  const [dom] = await db.select().from(domains).where(eq(domains.subjectId, subj.id)).limit(1);
  const [top] = await db.select().from(topics).where(eq(topics.domainId, dom.id)).limit(1);
  subjectId = subj.id;
  domainId = dom.id;
  topicId = top.id;

  const express = (await import('express')).default;
  const account = (await import('../routes/account.ts')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/account', account);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, questions, inArray } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  if (qIds.length) await db.delete(questions).where(inArray(questions.id, qIds)).catch(() => {});
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

test('skill tag import changes only skill tag / expected time, by code, with dry run', { skip }, async () => {
  const { applySkillTagImport } = await import('./skillTagImport.ts');
  const { db, questions, eq } = await mods();
  const q1 = await makeQuestion('imp1');
  const q2 = await makeQuestion('imp2', { skillTag: 'Old tag', expectedTimeSec: 100 });

  const rows = [
    { code: q1.code, skillTag: 'Count the solutions of a linear equation', expectedTimeSec: '80' },
    { code: q2.code, skillTag: '' }, // clear tag, leave time alone
    { code: `SK-${run}-missing`, skillTag: 'Anything' },
    { code: q1.code, skillTag: 'dup' },
    { code: 'bad-tag', skillTag: '<img src=x>' },
    { code: `SK-${run}-x`, expectedTimeSec: '5' },
  ];
  const dry = await applySkillTagImport(rows, { dryRun: true });
  assert.ok(dry.ok);
  if (!dry.ok) return;
  assert.equal(dry.wouldUpdate, 2);
  assert.equal(dry.updated, 0);
  assert.equal(dry.notFoundCount, 1);
  assert.equal(dry.errorCount, 3);
  const [still] = await db.select().from(questions).where(eq(questions.id, q1.id));
  assert.equal(still.skillTag, null, 'dry run writes nothing');

  const applied = await applySkillTagImport(rows, { dryRun: false });
  assert.ok(applied.ok && applied.updated === 2);
  const [a] = await db.select().from(questions).where(eq(questions.id, q1.id));
  const [b] = await db.select().from(questions).where(eq(questions.id, q2.id));
  assert.equal(a.skillTag, 'Count the solutions of a linear equation');
  assert.equal(a.expectedTimeSec, 80);
  assert.equal(a.promptText, q1.promptText);
  assert.equal(a.isPremium, false);
  assert.equal(b.skillTag, null);
  assert.equal(b.expectedTimeSec, 100, 'missing column leaves the value alone');

  const again = await applySkillTagImport(rows, { dryRun: false });
  assert.ok(again.ok && again.updated === 0 && again.unchanged === 2);

  assert.deepEqual(await applySkillTagImport([], { dryRun: true }), { ok: false, error: 'No rows provided.' });
  assert.equal((await applySkillTagImport('nope', { dryRun: true })).ok, false);
});

test('GET /api/account/skill-report returns weak areas and pacing from the student\'s own answers only', { skip }, async () => {
  const { db, questionAttempts } = await mods();
  const weak = await makeQuestion('weak', { skillTag: 'Weak skill', expectedTimeSec: 60 });
  const ok = await makeQuestion('ok', { skillTag: 'Strong skill' });
  const me = await student('me');
  const other = await student('other');

  const rows = [
    ...Array.from({ length: 4 }, () => ({ userId: me.user.id, questionId: weak.id, selectedChoice: 'B', isCorrect: false, timeSpentMs: 150_000 })),
    ...Array.from({ length: 4 }, () => ({ userId: me.user.id, questionId: ok.id, selectedChoice: 'A', isCorrect: true, timeSpentMs: 60_000 })),
    // Another student's answers must never leak into my report.
    ...Array.from({ length: 6 }, () => ({ userId: other.user.id, questionId: ok.id, selectedChoice: 'B', isCorrect: false, timeSpentMs: 10_000 })),
  ];
  await db.insert(questionAttempts).values(rows);

  const res = await get(me.cookie, '/api/account/skill-report?subject=math');
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const report = res.json.report;
  assert.equal(report.totalAttempts, 8);
  assert.equal(report.weakAreas[0].skill, 'Weak skill');
  assert.equal(report.weakAreas[0].mastery, 'weak');
  assert.equal(report.weakAreas[0].pacing, 'slow');
  assert.equal(report.weakAreas[0].expectedTimeSec, 60);
  const strong = report.skills.find((s: { skill: string }) => s.skill === 'Strong skill');
  assert.equal(strong.accuracyPct, 100);
  assert.equal(strong.expectedTimeSec, 95, 'untimed question uses the default math medium pace');

  const rw = await get(me.cookie, '/api/account/skill-report?subject=reading-writing');
  assert.equal(rw.status, 200);
  assert.equal(rw.json.report.totalAttempts, 0);

  assert.equal((await get(me.cookie, '/api/account/skill-report?subject=chemistry')).status, 400);
  assert.equal((await get('', '/api/account/skill-report')).status, 401);
});
