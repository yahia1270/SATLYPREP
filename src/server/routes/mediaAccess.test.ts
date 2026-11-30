import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';

// Media endpoints: question diagrams and Desmos solution media. Access must follow the access
// rules of the question that uses the file. Needs a DISPOSABLE Postgres (DATABASE_URL).
const hasDb = Boolean(process.env.DATABASE_URL);
const skip = hasDb ? false : 'DATABASE_URL not set (needs a disposable test database)';
const run = crypto.randomBytes(3).toString('hex');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8ff1f0003030200efa37a9b0000000049454e44ae426082', 'hex');

let base = '';
let server: http.Server | null = null;
const createdUids: string[] = [];
const qIds: number[] = [];
const ids = { dPublic: 0, dPremium: 0, dDraft: 0, dOrphan: 0, dInPrompt: 0, mPublic: 0, mPremium: 0, mOrphan: 0 };
let publicQ = 0;
let examId = 0;
const cookies = { free: '', premium: '', admin: '', examTaker: '' };

async function mods() {
  const { db } = await import('../../db/index.ts');
  const schema = await import('../../db/schema.ts');
  const orm = await import('drizzle-orm');
  return { db, ...schema, ...orm };
}

async function account(label: string, kind: 'free' | 'premium' | 'admin') {
  const { getOrCreateUser } = await import('../../db/users.ts');
  const { createDbSession } = await import('../helpers/sessions.ts');
  const { db, users, subscriptions, eq } = await mods();
  const uid = `test-${run}-${label}`;
  createdUids.push(uid);
  let u = await getOrCreateUser({ uid, email: `${label}.${run}@example.com`, emailVerified: true });
  [u] = await db.update(users).set({ role: kind === 'admin' ? 'admin' : 'student', twoFactorEnabled: kind === 'admin' }).where(eq(users.id, u.id)).returning();
  if (kind === 'premium') {
    await db.update(subscriptions).set({ plan: 'premium', status: 'active', provider: 'admin', currentPeriodEnd: new Date(Date.now() + 86_400_000) }).where(eq(subscriptions.userId, u.id));
  }
  const s = await createDbSession({ userId: u.id, userAgent: UA, ipAddress: '127.0.0.1', emailLoginVerified: true, twoFactorVerified: kind === 'admin', adminGateVerified: kind === 'admin' });
  return { user: u, cookie: `satly_session=${s.rawToken}` };
}

async function get(path: string, cookie = '', headers: Record<string, string> = {}) {
  const res = await fetch(base + path, { headers: { 'User-Agent': UA, ...(cookie ? { Cookie: cookie } : {}), ...headers } });
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, cache: res.headers.get('cache-control') || '', type: res.headers.get('content-type') || '', body };
}

before(async () => {
  if (!hasDb) return;
  const { ensureSeeded } = await import('../../db/seed.ts');
  await ensureSeeded();
  const { db, subjects, domains, topics, questions, questionDiagrams, desmosGuideMedia, exams, examModules, examQuestions, eq } = await mods();
  const [subj] = await db.select().from(subjects).where(eq(subjects.slug, 'math'));
  const [dom] = await db.select().from(domains).where(eq(domains.subjectId, subj.id)).limit(1);
  const [top] = await db.select().from(topics).where(eq(topics.domainId, dom.id)).limit(1);
  const diagram = async () => (await db.insert(questionDiagrams).values({ mimeType: 'image/png', imageDataBase64: PNG.toString('base64'), altText: 'fig' }).returning())[0].id;
  const media = async () => (await db.insert(desmosGuideMedia).values({ mimeType: 'video/mp4', mediaKind: 'video', dataBase64: Buffer.alloc(4096, 7).toString('base64') }).returning())[0].id;
  for (const k of ['dPublic', 'dPremium', 'dDraft', 'dOrphan', 'dInPrompt'] as const) ids[k] = await diagram();
  for (const k of ['mPublic', 'mPremium', 'mOrphan'] as const) ids[k] = await media();
  const q = async (label: string, v: Record<string, unknown>) => {
    const [row] = await db.insert(questions).values({
      code: `MA-${run}-${label}`, subjectId: subj.id, domainId: dom.id, topicId: top.id, difficulty: 'medium',
      promptText: `Q ${label}`, correctChoice: 'A', explanation: 'A.', isPublished: true, approvalStatus: 'approved', isPremium: false, ...v,
    } as never).returning();
    qIds.push(row.id);
    return row.id;
  };
  publicQ = await q('public', { diagramUrl: `/api/question-bank/diagrams/${ids.dPublic}?alt=fig`, desmosGuideMediaUrl: `/api/question-bank/desmos-media/${ids.mPublic}?kind=video` });
  await q('premium', { isPremium: true, diagramUrl: `/api/question-bank/diagrams/${ids.dPremium}?alt=fig`, desmosGuideMediaUrl: `/api/question-bank/desmos-media/${ids.mPremium}?kind=video` });
  await q('draft', { isPublished: false, approvalStatus: 'waiting', diagramUrl: `/api/question-bank/diagrams/${ids.dDraft}` });
  await q('inprompt', { promptText: `See the figure ![fig](/api/question-bank/diagrams/${ids.dInPrompt}?alt=x) below.` });

  const [exam] = await db.insert(exams).values({ slug: `media-exam-${run}`, title: 'Media exam', description: 'm', isPublished: true, isPremium: false }).returning();
  examId = exam.id;
  const [mod] = await db.insert(examModules).values({ examId, section: 'math', moduleNumber: 1, variant: 'base', title: 'M1', durationMinutes: 35, questionCount: 1 }).returning();
  await db.insert(examQuestions).values({ moduleId: mod.id, questionId: publicQ, questionOrder: 1 });

  cookies.free = (await account('free', 'free')).cookie;
  cookies.premium = (await account('premium', 'premium')).cookie;
  cookies.admin = (await account('admin', 'admin')).cookie;
  cookies.examTaker = (await account('examtaker', 'free')).cookie;

  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/question-bank', (await import('./questionBank.ts')).default);
  app.use('/api/exams', (await import('./exams.ts')).default);
  server = http.createServer(app);
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const start = await fetch(`${base}/api/exams/${examId}/start`, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest', Cookie: cookies.examTaker, 'Content-Type': 'application/json' },
    body: JSON.stringify({ practiceMode: 'modules', selectedModuleIds: [mod.id] }),
  });
  assert.equal(start.status, 200);
});

after(async () => {
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  if (!hasDb) return;
  const { db, users, questions, questionDiagrams, desmosGuideMedia, exams, inArray, eq } = await mods();
  if (createdUids.length) await db.delete(users).where(inArray(users.uid, createdUids)).catch(() => {});
  if (examId) await db.delete(exams).where(eq(exams.id, examId)).catch(() => {});
  if (qIds.length) await db.delete(questions).where(inArray(questions.id, qIds)).catch(() => {});
  await db.delete(questionDiagrams).where(inArray(questionDiagrams.id, [ids.dPublic, ids.dPremium, ids.dDraft, ids.dOrphan, ids.dInPrompt])).catch(() => {});
  await db.delete(desmosGuideMedia).where(inArray(desmosGuideMedia.id, [ids.mPublic, ids.mPremium, ids.mOrphan])).catch(() => {});
});

const D = (id: number) => `/api/question-bank/diagrams/${id}`;
const M = (id: number) => `/api/question-bank/desmos-media/${id}`;

test('diagrams of free published questions stay public (guests see these questions)', { skip }, async () => {
  const r = await get(D(ids.dPublic));
  assert.equal(r.status, 200);
  assert.equal(r.type, 'image/png');
  assert.ok(r.body.equals(PNG));
  assert.equal((await get(D(ids.dInPrompt))).status, 200, 'figures embedded in question text are recognised');
});

test('premium question diagrams require Premium and are never publicly cached', { skip }, async () => {
  assert.equal((await get(D(ids.dPremium))).status, 404, 'guest');
  assert.equal((await get(D(ids.dPremium), cookies.free)).status, 404, 'free student');
  const ok = await get(D(ids.dPremium), cookies.premium);
  assert.equal(ok.status, 200);
  assert.match(ok.cache, /private/);
  assert.doesNotMatch(ok.cache, /public/);
});

test('draft and orphaned diagrams are admin-only', { skip }, async () => {
  for (const id of [ids.dDraft, ids.dOrphan]) {
    for (const c of ['', cookies.free, cookies.premium]) assert.equal((await get(D(id), c)).status, 404);
    assert.equal((await get(D(id), cookies.admin)).status, 200);
  }
});

test('enumerating diagram ids as a guest only finds public figures', { skip }, async () => {
  const all = [ids.dPublic, ids.dPremium, ids.dDraft, ids.dOrphan, ids.dInPrompt];
  const found: number[] = [];
  for (let id = Math.min(...all); id <= Math.max(...all); id++) if ((await get(D(id))).status === 200) found.push(id);
  assert.deepEqual(found.sort(), [ids.dPublic, ids.dInPrompt].sort());
});

test('Desmos solution media needs a signed-in student with access to the question', { skip }, async () => {
  assert.equal((await get(M(ids.mPublic))).status, 401, 'guest');
  const ok = await get(M(ids.mPublic), cookies.free);
  assert.equal(ok.status, 200);
  assert.match(ok.cache, /private/);
  const ranged = await get(M(ids.mPublic), cookies.free, { Range: 'bytes=0-99' });
  assert.equal(ranged.status, 206, 'video seeking still works');
  assert.equal(ranged.body.length, 100);
});

test('premium Desmos solutions require Premium; orphaned media is admin-only', { skip }, async () => {
  assert.equal((await get(M(ids.mPremium), cookies.free)).status, 404);
  assert.equal((await get(M(ids.mPremium), cookies.premium)).status, 200);
  for (const c of [cookies.free, cookies.premium]) assert.equal((await get(M(ids.mOrphan), c)).status, 404);
  assert.equal((await get(M(ids.mOrphan), cookies.admin)).status, 200);
});

test('during a live exam the Desmos solution of an exam question is hidden, its diagram is not', { skip }, async () => {
  assert.equal((await get(M(ids.mPublic), cookies.examTaker)).status, 404);
  assert.equal((await get(D(ids.dPublic), cookies.examTaker)).status, 200);
});
