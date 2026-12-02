/**
 * Runs the media-reference and exam-lock SQL against a real PostgreSQL database.
 * Skipped unless TEST_DATABASE_URL points at a database whose name contains "test".
 * Create the tables first:  DATABASE_URL=<that url> npx drizzle-kit push --force --config src/db/drizzle.config.ts
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

const url = process.env.TEST_DATABASE_URL ?? '';
const enabled = /^postgres(ql)?:\/\//.test(url) && /test/i.test(new URL(url).pathname);

test('media-reference and exam-lock SQL (real PostgreSQL)', { skip: !enabled }, async (t) => {
  process.env.DATABASE_URL = url;
  delete process.env.DATABASE_URL_UNPOOLED;
  const { db, pool } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const { findQuestionsReferencingMedia, loadMediaFile } = await import('./mediaReferences.ts');
  const { getExamLockedQuestionIds } = await import('./dbPermissions.ts');
  const { sql } = await import('drizzle-orm');

  await db.execute(sql`truncate table users, subjects, question_diagrams, desmos_guide_media, exams restart identity cascade`);

  const [subject] = await db.insert(schema.subjects).values({ slug: 's', name: 'S' }).returning();
  const [domain] = await db.insert(schema.domains).values({ subjectId: subject.id, slug: 'd', name: 'D' }).returning();
  const [topic] = await db
    .insert(schema.topics)
    .values({ subjectId: subject.id, domainId: domain.id, slug: 't', name: 'T' })
    .returning();
  const base = {
    subjectId: subject.id,
    domainId: domain.id,
    topicId: topic.id,
    difficulty: 'easy',
    correctChoice: 'A',
    explanation: 'x',
    promptText: 'p',
  };
  const mk = async (code: string, over: Record<string, unknown>) =>
    (await db.insert(schema.questions).values({ ...base, code, ...over } as never).returning())[0];

  const free = await mk('FREE', { diagramUrl: '/api/question-bank/diagrams/1?alt=a', desmosImageUrl: '/api/question-bank/desmos-media/5' });
  const prem = await mk('PREM', { isPremium: true, promptText: 'see ![x](/api/question-bank/diagrams/12)', desmosGuideText: 'video /api/question-bank/desmos-media/6' });
  const draft = await mk('DRAFT', { isPublished: false, diagramUrl: '/api/question-bank/diagrams/1' });
  const viaChoice = await mk('CHOICE', {});
  await db.insert(schema.answerChoices).values({ questionId: viaChoice.id, label: 'A', choiceText: '/api/question-bank/diagrams/2' });
  const viaExplanation = await mk('EXPL', { explanation: 'fig /api/question-bank/diagrams/3?alt=z' });

  const ids = async (kind: 'diagram' | 'desmos', id: number) =>
    (await findQuestionsReferencingMedia(kind, id)).map((q) => q.id).sort((a, b) => a - b);

  await t.test('exact-id matching: /diagrams/1 never matches /diagrams/12', async () => {
    assert.deepEqual(await ids('diagram', 1), [free.id, draft.id].sort((a, b) => a - b));
    assert.deepEqual(await ids('diagram', 12), [prem.id]);
    assert.deepEqual(await ids('diagram', 2), [viaChoice.id]);
    assert.deepEqual(await ids('diagram', 3), [viaExplanation.id]);
    assert.deepEqual(await ids('diagram', 999), []);
  });

  await t.test('shared media returns draft and free references with their flags', async () => {
    const refs = await findQuestionsReferencingMedia('diagram', 1);
    const byId = new Map(refs.map((r) => [r.id, r]));
    assert.equal(byId.get(free.id)?.isPublished, true);
    assert.equal(byId.get(free.id)?.isPremium, false);
    assert.equal(byId.get(draft.id)?.isPublished, false);
  });

  await t.test('desmos references are matched by media URL and guide text, kinds do not cross', async () => {
    assert.deepEqual(await ids('desmos', 5), [free.id]);
    assert.deepEqual(await ids('desmos', 6), [prem.id]);
    assert.deepEqual(await ids('desmos', 1), []);
    assert.deepEqual(await ids('diagram', 5), []);
  });

  await t.test('SQL metacharacters in the id cannot be injected (ids are validated integers)', async () => {
    await assert.rejects(findQuestionsReferencingMedia('diagram', Number.NaN as never));
  });

  await t.test('loadMediaFile returns stored bytes and rejects wrong types', async () => {
    await db.insert(schema.questionDiagrams).values({ id: 1, mimeType: 'image/png', imageDataBase64: Buffer.from('abc').toString('base64') });
    await db.insert(schema.questionDiagrams).values({ id: 2, mimeType: 'text/html', imageDataBase64: 'AAAA' });
    assert.equal((await loadMediaFile('diagram', 1))?.data.toString(), 'abc');
    assert.equal(await loadMediaFile('diagram', 2), null);
    assert.equal(await loadMediaFile('diagram', 77), null);
  });

  await t.test('exam lock: only fresh in-progress attempts of this user lock their exam questions', async () => {
    const [exam] = await db.insert(schema.exams).values({ slug: 'e', title: 'E', description: 'd' }).returning();
    const [mod] = await db
      .insert(schema.examModules)
      .values({ examId: exam.id, section: 'math', moduleNumber: 1, title: 'M', durationMinutes: 35, questionCount: 1 })
      .returning();
    await db.insert(schema.examQuestions).values({ moduleId: mod.id, questionId: free.id, questionOrder: 1 });
    const mkUser = async (n: string) =>
      (await db.insert(schema.users).values({ uid: `uid-${n}`, email: `${n}@example.test` }).returning())[0];
    const [fresh, old, abandoned, done, other] = await Promise.all(
      ['fresh', 'old', 'abandoned', 'done', 'other'].map(mkUser)
    );
    const attempt = (userId: number, status: string, startedAt: Date) =>
      db.insert(schema.examAttempts).values({ userId, examId: exam.id, status, startedAt });
    const now = new Date();
    await attempt(fresh.id, 'in_progress', new Date(now.getTime() - 60 * 60 * 1000));
    await attempt(old.id, 'in_progress', new Date(now.getTime() - 25 * 60 * 60 * 1000));
    await attempt(abandoned.id, 'abandoned', now);
    await attempt(done.id, 'completed', now);

    assert.deepEqual([...(await getExamLockedQuestionIds(fresh.id))], [free.id]);
    assert.equal((await getExamLockedQuestionIds(old.id)).size, 0, 'abandoned-by-age attempt must not lock');
    assert.equal((await getExamLockedQuestionIds(abandoned.id)).size, 0);
    assert.equal((await getExamLockedQuestionIds(done.id)).size, 0);
    assert.equal((await getExamLockedQuestionIds(other.id)).size, 0);
    // The cutoff moves with the clock: the same fresh attempt stops locking after 24 hours.
    assert.equal((await getExamLockedQuestionIds(fresh.id, new Date(now.getTime() + 24 * 3600 * 1000))).size, 0);
  });

  after(async () => {
    await pool.end();
  });
});
void before;
void after;
