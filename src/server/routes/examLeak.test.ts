import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { withCsrf } from '../testing/csrf.ts';

// Full-length exams reuse question-bank questions. While a student has an exam attempt in
// progress, no question-bank / FLASH endpoint may reveal answers to that exam's questions.
// Needs a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';

const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
let examId = 0;
let moduleId = 0;
let examQIds: number[] = [];
let otherQIds: number[] = [];

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function makeQuestion(label: string, subjectId: number, domainId: number, topicId: number) {
  const { db, questions, answerChoices } = await mods();
  const [q] = await db
    .insert(questions)
    .values({
      code: `T-${run}-${label}`,
      subjectId,
      domainId,
      topicId,
      difficulty: 'medium',
      promptText: `Test question ${label}?`,
      correctChoice: 'C',
      explanation: `Because C (${label}).`,
      isPublished: true,
      approvalStatus: 'approved',
      isPremium: false,
    })
    .returning();
  await db.insert(answerChoices).values(
    ['A', 'B', 'C', 'D'].map((l) => ({ questionId: q.id, label: l, choiceText: `${l} for ${label}`, wrongExplanation: l === 'C' ? null : `not ${l}` }))
  );
  return q.id;
}

async function student(label: string) {
  const { db, subscriptions, eq } = await mods();
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('../helpers/sessions.ts');
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  const u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
  // Premium so daily free-plan limits don't interfere with the assertions.
  await db
    .update(subscriptions)
    .set({ plan: 'premium', status: 'active', provider: 'admin', currentPeriodEnd: new Date(Date.now() + 86_400_000) })
    .where(eq(subscriptions.userId, u.id));
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true });
  return { user: u, cookie: `satly_session=${s.rawToken}` };
}

async function call(cookie: string, path: string, body?: unknown, method?: string) {
  const res = await fetch(base + path, {
    method: method || (body !== undefined ? 'POST' : 'GET'),
    headers: withCsrf({
      'User-Agent': UA,
      'X-Requested-With': 'XMLHttpRequest',
      Cookie: cookie,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    }),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

const startExam = (cookie: string, forceNew = false) =>
  call(cookie, `/api/exams/${examId}/start`, { practiceMode: 'modules', selectedModuleIds: [moduleId], forceNew });

async function finishExam(cookie: string, attemptId: number) {
  for (const qid of examQIds) {
    await call(cookie, `/api/exams/attempts/${attemptId}/answer`, { moduleId, questionId: qid, selectedChoice: 'C' });
  }
  return call(cookie, `/api/exams/attempts/${attemptId}/submit-module`, {});
}

before(async () => {
  if (!hasDb) return;
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { db, subjects, domains, topics, exams, examModules, examQuestions, eq } = await mods();
  const [subj] = await db.select().from(subjects).where(eq(subjects.slug, 'reading-writing'));
  const [dom] = await db.select().from(domains).where(eq(domains.subjectId, subj.id)).limit(1);
  const [top] = await db.select().from(topics).where(eq(topics.domainId, dom.id)).limit(1);
  for (let i = 0; i < 3; i++) examQIds.push(await makeQuestion(`exam${i}`, subj.id, dom.id, top.id));
  for (let i = 0; i < 3; i++) otherQIds.push(await makeQuestion(`other${i}`, subj.id, dom.id, top.id));

  const [exam] = await db
    .insert(exams)
    .values({ slug: `test-exam-${run}`, title: 'Test exam', description: 'test', isPublished: true, isPremium: false })
    .returning();
  examId = exam.id;
  const [mod] = await db
    .insert(examModules)
    .values({ examId, section: 'reading-writing', moduleNumber: 1, variant: 'base', title: 'RW 1', durationMinutes: 32, questionCount: examQIds.length })
    .returning();
  moduleId = mod.id;
  await db.insert(examQuestions).values(examQIds.map((questionId, i) => ({ moduleId, questionId, questionOrder: i + 1 })));

  const express = (await import('express')).default;
  const qb = (await import('./questionBank.ts')).default;
  const rush = (await import('./rush.ts')).default;
  const examsRouter = (await import('./exams.ts')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/question-bank', qb);
  app.use('/api/rush', rush);
  app.use('/api/exams', examsRouter);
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
  const all = [...examQIds, ...otherQIds];
  if (all.length) await db.delete(questions).where(inArray(questions.id, all)).catch(() => {});
  // Close the pool so this file ends as soon as its tests do (open sockets keep Node running).
  const { pool } = await import('../../db/index.ts');
  await pool.end().catch(() => {});
});

// ---------------- attacks ----------------

test('cannot open the live exam\'s questions in a practice session and reveal them', { skip }, async () => {
  const s = await student('custom');
  const exam = await startExam(s.cookie);
  assert.equal(exam.status, 200, JSON.stringify(exam.json));
  const servedIds = (exam.json.questions as Array<{ id: number }>).map((q) => q.id);
  assert.deepEqual([...servedIds].sort(), [...examQIds].sort(), 'exam payload exposes the question ids');

  const p = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'custom', questionIds: servedIds });
  assert.equal(p.status, 403, JSON.stringify(p.json).slice(0, 200));
  assert.equal(p.json.code, 'EXAM_QUESTION_LOCKED');
});

test('a practice session opened before the exam cannot reveal, grade or explain exam questions during it', { skip }, async () => {
  const s = await student('preexisting');
  const p = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'custom', questionIds: [examQIds[0], otherQIds[0]] });
  assert.equal(p.status, 200, JSON.stringify(p.json).slice(0, 200));
  const sessionId = p.json.session.id;
  assert.equal((await startExam(s.cookie)).status, 200);

  const reveal = await call(s.cookie, `/api/question-bank/practice/${sessionId}/reveal`, { questionId: examQIds[0] });
  assert.equal(reveal.status, 403, JSON.stringify(reveal.json));
  assert.equal(reveal.json.correctChoice, undefined);
  for (const choice of ['A', 'B', 'C', 'D']) {
    const sub = await call(s.cookie, `/api/question-bank/practice/${sessionId}/submit`, { questionId: examQIds[0], selectedChoice: choice });
    assert.equal(sub.status, 403, `brute-forcing ${choice}: ${JSON.stringify(sub.json)}`);
    assert.equal(sub.json.isCorrect, undefined);
  }
  const expl = await call(s.cookie, `/api/question-bank/questions/${examQIds[0]}/explanation`);
  assert.equal(expl.status, 403);
  const guide = await call(s.cookie, `/api/question-bank/questions/${examQIds[0]}/desmos-guide`);
  assert.equal(guide.status, 403);

  // The non-exam question in the same session still works normally.
  const okReveal = await call(s.cookie, `/api/question-bank/practice/${sessionId}/reveal`, { questionId: otherQIds[0] });
  assert.equal(okReveal.status, 200);
  assert.equal(okReveal.json.correctChoice, 'C');
});

test('bookmarks and mistakes never show answer keys of live exam questions', { skip }, async () => {
  const s = await student('review');
  const p = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'custom', questionIds: [examQIds[1]] });
  const sid = p.json.session.id;
  await call(s.cookie, `/api/question-bank/practice/${sid}/submit`, { questionId: examQIds[1], selectedChoice: 'A' }); // a mistake
  await call(s.cookie, `/api/question-bank/practice/${sid}/reveal`, { questionId: examQIds[1] });
  await call(s.cookie, `/api/question-bank/bookmarks/${examQIds[1]}`, {});
  assert.equal((await startExam(s.cookie)).status, 200);

  const bm = await call(s.cookie, '/api/question-bank/bookmarks');
  const b = (bm.json.bookmarks as any[]).find((x) => x.questionId === examQIds[1]);
  assert.ok(b, 'bookmark still listed');
  assert.equal(b.correctChoice, null);
  assert.equal(b.explanation, null);
  assert.ok((b.choices as any[]).every((c) => c.wrongExplanation === undefined));

  const mk = await call(s.cookie, '/api/question-bank/mistakes');
  const m = (mk.json.mistakes as any[]).find((x) => x.questionId === examQIds[1]);
  assert.ok(m, 'mistake still listed');
  assert.equal(m.correctChoice, null);
  assert.equal(m.explanation, null);
});

test('FLASH never serves, grades or reviews live exam questions', { skip }, async () => {
  const s = await student('flash');
  const flash = (body: Record<string, unknown>) =>
    call(s.cookie, '/api/rush/start', { subjectSlug: 'reading-writing', secondsPerQuestion: 60, ...body });
  const answer = (sid: number, served: Array<{ id: number }>, questionId: number) =>
    call(s.cookie, `/api/rush/${sid}/answer`, {
      questionId,
      questionOrder: served.findIndex((q) => q.id === questionId) + 1,
      selectedChoice: 'C',
      timeSpentMs: 1000,
    });

  // A FLASH session created BEFORE the exam containing two exam questions and one other question.
  const pre = await flash({ questionIds: [examQIds[0], examQIds[1], otherQIds[0]], questionCount: 3 });
  assert.equal(pre.status, 200, JSON.stringify(pre.json).slice(0, 300));
  const preId = pre.json.session.id as number;
  const served = pre.json.questions as Array<{ id: number }>;
  assert.equal((await answer(preId, served, examQIds[0])).status, 200, 'answered before the exam started');

  assert.equal((await startExam(s.cookie)).status, 200);

  // Explicitly requesting exam questions in FLASH is refused...
  const direct = await flash({ questionIds: examQIds, questionCount: examQIds.length });
  assert.equal(direct.status, 403, JSON.stringify(direct.json).slice(0, 300));
  assert.equal(direct.json.code, 'EXAM_QUESTION_LOCKED');
  // ...random FLASH sessions never include them...
  const random = await flash({ questionCount: 20 });
  if (random.status === 200) {
    const ids = (random.json.questions as Array<{ id: number }>).map((q) => q.id);
    assert.ok(!ids.some((id) => examQIds.includes(id)), 'no exam question served');
  }
  // ...the pre-existing session cannot grade an exam question mid-exam...
  const blocked = await answer(preId, served, examQIds[1]);
  assert.equal(blocked.status, 403, JSON.stringify(blocked.json));
  assert.equal(blocked.json.correctChoice, undefined);
  assert.equal(blocked.json.isCorrect, undefined);
  // ...while the non-exam question is graded normally.
  assert.equal((await answer(preId, served, otherQIds[0])).status, 200);

  // Finishing mid-exam: the review hides the exam question's answer key but shows the others.
  assert.equal((await call(s.cookie, `/api/rush/${preId}/finish`, {})).status, 200);
  const review = await call(s.cookie, `/api/rush/${preId}`);
  assert.equal(review.status, 200, JSON.stringify(review.json).slice(0, 300));
  const items = review.json.review as any[];
  const other = items.find((r) => r.questionId === otherQIds[0]);
  assert.equal(other?.correctChoice, 'C', 'non-exam answers are still reviewed normally');
  const examItem = items.find((r) => r.questionId === examQIds[0]);
  assert.ok(examItem, 'the exam question answered before the exam is listed');
  assert.equal(examItem.correctChoice, null);
  assert.equal(examItem.explanation, null);
  assert.equal(examItem.answerLocked, true);
  assert.ok((examItem.choices as any[]).every((c) => !c.wrongExplanation));
});

test('generic practice sessions skip live exam questions instead of failing', { skip }, async () => {
  const s = await student('generic');
  assert.equal((await startExam(s.cookie)).status, 200);
  const p = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'all_topics', subjectSlug: 'reading-writing', quantity: 50 });
  assert.equal(p.status, 200, JSON.stringify(p.json).slice(0, 200));
  const ids = (p.json.questions as Array<{ id: number }>).map((q) => q.id);
  assert.ok(!ids.some((id) => examQIds.includes(id)));
});

// ---------------- legitimate behaviour preserved ----------------

test('after the exam is completed: scoring, results review and practice reveal all work', { skip }, async () => {
  const s = await student('complete');
  const exam = await startExam(s.cookie);
  const attemptId = exam.json.attempt.id;
  const done = await finishExam(s.cookie, attemptId);
  assert.equal(done.status, 200, JSON.stringify(done.json).slice(0, 300));

  const results = await call(s.cookie, `/api/exams/attempts/${attemptId}/results`);
  assert.equal(results.status, 200, JSON.stringify(results.json).slice(0, 300));
  const items = JSON.stringify(results.json);
  assert.match(items, /"correctChoice":"C"/, 'review shows the answer key after completion');

  const p = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'custom', questionIds: [examQIds[2]] });
  assert.equal(p.status, 200);
  const r = await call(s.cookie, `/api/question-bank/practice/${p.json.session.id}/reveal`, { questionId: examQIds[2] });
  assert.equal(r.status, 200);
  assert.equal(r.json.correctChoice, 'C');
});

test('starting the exam over keeps the lock; abandoned attempts do not lock forever', { skip }, async () => {
  const s = await student('restart');
  const first = await startExam(s.cookie);
  const second = await startExam(s.cookie, true);
  assert.notEqual(second.json.attempt.id, first.json.attempt.id);
  const locked = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'custom', questionIds: [examQIds[0]] });
  assert.equal(locked.status, 403, 'still locked while the new attempt runs');
  await finishExam(s.cookie, second.json.attempt.id);
  const unlocked = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'custom', questionIds: [examQIds[0]] });
  assert.equal(unlocked.status, 200, 'the superseded attempt no longer locks practice');
});

test('students without a live exam are unaffected', { skip }, async () => {
  const s = await student('noexam');
  const p = await call(s.cookie, '/api/question-bank/practice/start', { mode: 'custom', questionIds: examQIds });
  assert.equal(p.status, 200);
  const sub = await call(s.cookie, `/api/question-bank/practice/${p.json.session.id}/submit`, { questionId: examQIds[0], selectedChoice: 'C' });
  assert.equal(sub.status, 200);
  assert.equal(sub.json.isCorrect, true);
});
