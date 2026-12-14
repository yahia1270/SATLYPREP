import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Student "report a question" endpoint and admin per-question accuracy stats.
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
  const { db, questions, answerChoices } = await mods();
  const [q] = await db
    .insert(questions)
    .values({
      code: `QS-${run}-${label}`,
      subjectId,
      domainId,
      topicId,
      difficulty: 'medium',
      promptText: `Stats test ${label}?`,
      correctChoice: 'A',
      explanation: 'Because A.',
      isPremium: false,
      ...extra,
    })
    .returning();
  await db.insert(answerChoices).values(['A', 'B', 'C', 'D'].map((l) => ({ questionId: q.id, label: l, choiceText: `${l} ${label}` })));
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

async function post(cookie: string, path: string, body: unknown) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: withCsrf({ 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie, 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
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
  const qb = (await import('../routes/questionBank.ts')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/question-bank', qb);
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

test('report a question: reason must be a known code, one open report per student, Premium gate kept', { skip }, async () => {
  const { db, reportedQuestions, eq, and } = await mods();
  const q = await makeQuestion('rep');
  const premiumQ = await makeQuestion('prem', { isPremium: true });
  const s = await student('reporter');

  const bad = await post(s.cookie, `/api/question-bank/report/${q.id}`, { reason: 'I just do not like it' });
  assert.equal(bad.status, 400);
  const tooLong = await post(s.cookie, `/api/question-bank/report/${q.id}`, { reason: 'other', details: 'x'.repeat(1001) });
  assert.equal(tooLong.status, 400);

  const first = await post(s.cookie, `/api/question-bank/report/${q.id}`, { reason: 'wrong_answer_key', details: 'I think C is right' });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.updated, false);
  const second = await post(s.cookie, `/api/question-bank/report/${q.id}`, { reason: 'difficulty_label' });
  assert.equal(second.json.updated, true);
  const rows = await db
    .select()
    .from(reportedQuestions)
    .where(and(eq(reportedQuestions.userId, s.user.id), eq(reportedQuestions.questionId, q.id)));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].reason, 'difficulty_label');
  assert.equal(rows[0].details, null);

  // Free student cannot use reports to probe Premium questions (unchanged gating).
  const prem = await post(s.cookie, `/api/question-bank/report/${premiumQ.id}`, { reason: 'other' });
  assert.equal(prem.status, 403);
  assert.equal((await post('', `/api/question-bank/report/${q.id}`, { reason: 'other' })).status, 401);
});

test('report endpoint is rate limited per student', { skip }, async () => {
  const s = await student('spammer');
  const targets = [];
  for (let i = 0; i < 12; i++) targets.push(await makeQuestion(`spam${i}`));
  const statuses: number[] = [];
  for (const t of targets) statuses.push((await post(s.cookie, `/api/question-bank/report/${t.id}`, { reason: 'other' })).status);
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(200));
  assert.equal(statuses[10], 429);
});

test('question stats: first attempts only, admins excluded, wrong key and difficulty flags', { skip }, async () => {
  const { db, questionAttempts, users, eq } = await mods();
  const { getQuestionStats } = await import('./questionStats.ts');
  const wrongKey = await makeQuestion('wk', { difficulty: 'easy' });
  const tooEasy = await makeQuestion('easy', { difficulty: 'hard' });

  const students = [];
  for (let i = 0; i < 12; i++) students.push(await student(`st${i}`));
  const admin = await student('admin');
  await db.update(users).set({ role: 'admin' }).where(eq(users.id, admin.user.id));

  const t0 = Date.now() - 3_600_000;
  const values = [];
  students.forEach((st, i) => {
    // 10 of 12 students pick C on a question keyed A, then retry and get it right.
    const first = i < 10 ? 'C' : 'A';
    values.push({ userId: st.user.id, questionId: wrongKey.id, selectedChoice: first, isCorrect: first === 'A', timeSpentMs: 40_000, createdAt: new Date(t0) });
    values.push({ userId: st.user.id, questionId: wrongKey.id, selectedChoice: 'A', isCorrect: true, timeSpentMs: 5_000, createdAt: new Date(t0 + 60_000) });
    values.push({ userId: st.user.id, questionId: tooEasy.id, selectedChoice: 'A', isCorrect: true, timeSpentMs: 30_000, createdAt: new Date(t0) });
  });
  // Admin testing the question many times must not change the numbers.
  for (let i = 0; i < 5; i++) {
    values.push({ userId: admin.user.id, questionId: wrongKey.id, selectedChoice: 'A', isCorrect: true, timeSpentMs: 10_000, createdAt: new Date(t0 + i) });
  }
  await db.insert(questionAttempts).values(values);

  const res = await getQuestionStats({ questionIds: [wrongKey.id, tooEasy.id], minAttempts: 1 });
  const wk = res.rows.find((r) => r.questionId === wrongKey.id)!;
  assert.equal(wk.attempts, 12, 'one first attempt per student, admin excluded');
  assert.equal(wk.correct, 2);
  assert.equal(wk.accuracyPct, 17);
  assert.deepEqual(wk.choiceCounts, { A: 2, B: 0, C: 10, D: 0 });
  assert.equal(wk.topWrongAnswer, 'C');
  assert.equal(wk.avgTimeSec, 40);
  assert.ok(wk.flags.includes('possible_wrong_key'));
  assert.ok(wk.flags.includes('harder_than_label'));
  assert.equal(res.rows[0].questionId, wrongKey.id, 'most urgent first');

  const easy = res.rows.find((r) => r.questionId === tooEasy.id)!;
  assert.equal(easy.accuracyPct, 100);
  assert.deepEqual(easy.flags, ['easier_than_label']);
  assert.equal(easy.suggestedDifficulty, 'easy');

  const onlyWrongKeys = await getQuestionStats({ questionIds: [wrongKey.id, tooEasy.id], flag: 'possible_wrong_key' });
  assert.deepEqual(onlyWrongKeys.rows.map((r) => r.questionId), [wrongKey.id]);
  const strict = await getQuestionStats({ questionIds: [wrongKey.id, tooEasy.id], minAttempts: 13 });
  assert.equal(strict.rows.length, 0);
  assert.equal((await getQuestionStats({ questionIds: [] })).rows.length, 0);
});
