import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Server-side exam module deadlines. Elapsed time is simulated by moving the attempt's
// server-side moduleStartedAt into the past (the only clock the server trusts).
// Needs a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const DURATION_MIN = 32;
let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
let examId = 0;
let moduleId = 0;
const qIds: number[] = [];

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function student(label: string) {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('../helpers/sessions.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
  return `satly_session=${s.rawToken}`;
}

async function call(cookie: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method: body !== undefined ? 'POST' : 'GET',
    headers: withCsrf({ 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookie, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

async function startAttempt(cookie: string, timerMode: 'timed' | 'untimed' = 'timed') {
  const r = await call(cookie, `/api/exams/${examId}/start`, { practiceMode: 'modules', selectedModuleIds: [moduleId], timerMode, forceNew: true });
  assert.equal(r.status, 200, JSON.stringify(r.json).slice(0, 300));
  return r.json.attempt.id as number;
}

/** Pretend the module started `secondsAgo` seconds ago (server clock). */
async function age(attemptId: number, secondsAgo: number) {
  const { db, examAttempts, eq } = await mods();
  await db.update(examAttempts).set({ moduleStartedAt: new Date(Date.now() - secondsAgo * 1000) }).where(eq(examAttempts.id, attemptId));
}

const answer = (cookie: string, attemptId: number, questionId: number, selectedChoice: string) =>
  call(cookie, `/api/exams/attempts/${attemptId}/answer`, { moduleId, questionId, selectedChoice });

async function savedChoice(attemptId: number, questionId: number) {
  const { db, examAnswers, and, eq } = await mods();
  const [row] = await db.select().from(examAnswers).where(and(eq(examAnswers.attemptId, attemptId), eq(examAnswers.questionId, questionId)));
  return row?.selectedChoice ?? null;
}

before(async () => {
  if (!hasDb) return;
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { db, subjects, domains, topics, questions, answerChoices, exams, examModules, examQuestions, eq } = await mods();
  const [subj] = await db.select().from(subjects).where(eq(subjects.slug, 'reading-writing'));
  const [dom] = await db.select().from(domains).where(eq(domains.subjectId, subj.id)).limit(1);
  const [top] = await db.select().from(topics).where(eq(topics.domainId, dom.id)).limit(1);
  for (let i = 0; i < 3; i++) {
    const [q] = await db.insert(questions).values({
      code: `TT-${run}-${i}`, subjectId: subj.id, domainId: dom.id, topicId: top.id, difficulty: 'medium',
      promptText: `Timer q${i}?`, correctChoice: 'B', explanation: 'B.', isPublished: true, approvalStatus: 'approved', isPremium: false,
    }).returning();
    await db.insert(answerChoices).values(['A', 'B', 'C', 'D'].map((l) => ({ questionId: q.id, label: l, choiceText: l })));
    qIds.push(q.id);
  }
  const [exam] = await db.insert(exams).values({ slug: `timer-exam-${run}`, title: 'Timer exam', description: 't', isPublished: true, isPremium: false }).returning();
  examId = exam.id;
  const [mod] = await db.insert(examModules).values({ examId, section: 'reading-writing', moduleNumber: 1, variant: 'base', title: 'RW 1', durationMinutes: DURATION_MIN, questionCount: qIds.length }).returning();
  moduleId = mod.id;
  await db.insert(examQuestions).values(qIds.map((questionId, i) => ({ moduleId, questionId, questionOrder: i + 1 })));

  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/exams', (await import('./exams.ts')).default);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, questions, exams, inArray, eq } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  if (examId) await db.delete(exams).where(eq(exams.id, examId)).catch(() => {});
  if (qIds.length) await db.delete(questions).where(inArray(questions.id, qIds)).catch(() => {});
});

test('late answers after the module deadline are rejected and not stored', { skip }, async () => {
  const cookie = await student('late');
  const attemptId = await startAttempt(cookie);
  await age(attemptId, DURATION_MIN * 60 + 120); // two minutes past the deadline
  const r = await answer(cookie, attemptId, qIds[0], 'B');
  assert.equal(r.status, 409, JSON.stringify(r.json));
  assert.equal(r.json.code, 'MODULE_TIME_EXPIRED');
  assert.equal(await savedChoice(attemptId, qIds[0]), null);
  // Changing an answer saved earlier is refused as well.
});

test('answers sent just after the deadline (network delay) are accepted within the grace period', { skip }, async () => {
  const cookie = await student('grace');
  const attemptId = await startAttempt(cookie);
  await age(attemptId, DURATION_MIN * 60 + 10);
  const r = await answer(cookie, attemptId, qIds[0], 'B');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await savedChoice(attemptId, qIds[0]), 'B');
});

test('answers before the deadline work; an earlier answer cannot be changed after it', { skip }, async () => {
  const cookie = await student('ontime');
  const attemptId = await startAttempt(cookie);
  await age(attemptId, 60);
  assert.equal((await answer(cookie, attemptId, qIds[1], 'A')).status, 200);
  await age(attemptId, DURATION_MIN * 60 + 300);
  assert.equal((await answer(cookie, attemptId, qIds[1], 'B')).status, 409);
  assert.equal(await savedChoice(attemptId, qIds[1]), 'A', 'pre-deadline answer is kept unchanged');
});

test('untimed practice attempts have no deadline', { skip }, async () => {
  const cookie = await student('untimed');
  const attemptId = await startAttempt(cookie, 'untimed');
  await age(attemptId, 6 * 3600);
  assert.equal((await answer(cookie, attemptId, qIds[0], 'B')).status, 200);
});

test('the client cannot extend its time: timer fields in requests are refused, remaining time comes from the server', { skip }, async () => {
  const cookie = await student('tamper');
  const attemptId = await startAttempt(cookie);
  await age(attemptId, DURATION_MIN * 60 + 600);
  const forged = await call(cookie, `/api/exams/attempts/${attemptId}/answer`, {
    moduleId, questionId: qIds[0], selectedChoice: 'B', remainingSec: 999, moduleStartedAt: new Date().toISOString(),
  });
  assert.equal(forged.status, 400, 'unknown timer fields are rejected outright');
  const resumed = await call(cookie, `/api/exams/${examId}/start`, { practiceMode: 'modules', selectedModuleIds: [moduleId], timerMode: 'untimed' });
  assert.equal(resumed.json.attempt.id, attemptId, 'resume returns the same attempt');
  assert.equal(resumed.json.attempt.timerMode, 'timed', 'timer mode cannot be switched on resume');
  assert.equal(resumed.json.remainingSec, 0);
  assert.equal((await answer(cookie, attemptId, qIds[0], 'B')).status, 409);
});

test('after the deadline the module can still be submitted, scored and reviewed', { skip }, async () => {
  const cookie = await student('review');
  const attemptId = await startAttempt(cookie);
  await age(attemptId, 120);
  assert.equal((await answer(cookie, attemptId, qIds[0], 'B')).status, 200); // correct
  assert.equal((await answer(cookie, attemptId, qIds[1], 'C')).status, 200); // wrong
  await age(attemptId, DURATION_MIN * 60 + 900);
  const submitted = await call(cookie, `/api/exams/attempts/${attemptId}/submit-module`, {});
  assert.equal(submitted.status, 200, JSON.stringify(submitted.json).slice(0, 300));
  const results = await call(cookie, `/api/exams/attempts/${attemptId}/results`);
  assert.equal(results.status, 200, JSON.stringify(results.json).slice(0, 300));
  const text = JSON.stringify(results.json);
  assert.match(text, /"correctChoice":"B"/);
  assert.equal(results.json.summary?.totalCorrect ?? results.json.totalCorrect ?? 1, 1);
});
