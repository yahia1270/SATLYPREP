/**
 * Inserts the Reading & Writing question bank straight into the database.
 * Existing question codes are left untouched (safe to re-run).
 *
 * Usage: npm run qb:rw:seed   (requires the SQL_* variables from .env)
 */
import * as dotenv from 'dotenv';
dotenv.config();

const { inArray } = await import('drizzle-orm');
const { db } = await import('./index.ts');
const { ensureSeeded } = await import('./seed.ts');
const { answerChoices, domains, questions, subjects, topics } = await import('./schema.ts');
const { toImportRows, validateBank } = await import('./questionBank/readingWriting/index.ts');

const problems = validateBank();
if (problems.length) {
  console.error('Question bank failed validation:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}

await ensureSeeded();
const rows = toImportRows();
const [allSubjects, allDomains, allTopics] = await Promise.all([
  db.select().from(subjects),
  db.select().from(domains),
  db.select().from(topics),
]);
const subjectId = allSubjects.find((s) => s.slug === 'reading-writing')?.id;
const domainBySlug = new Map(allDomains.map((d) => [d.slug, d.id]));
const topicBySlug = new Map(allTopics.map((t) => [t.slug, t.id]));
if (!subjectId) throw new Error('reading-writing subject missing after seeding curriculum');

const existing = new Set(
  (
    await db
      .select({ code: questions.code })
      .from(questions)
      .where(inArray(questions.code, rows.map((r) => r.code)))
  ).map((r) => r.code)
);

let inserted = 0;
for (const r of rows) {
  if (existing.has(r.code)) continue;
  const domainId = domainBySlug.get(r.domainSlug);
  const topicId = topicBySlug.get(r.topicSlug);
  if (!domainId || !topicId) throw new Error(`Unknown curriculum slug for ${r.code}`);

  await db.transaction(async (tx) => {
    const [q] = await tx
      .insert(questions)
      .values({
        code: r.code,
        subjectId,
        domainId,
        topicId,
        difficulty: r.difficulty,
        passageText: r.passageText || null,
        promptText: r.promptText,
        correctChoice: r.correctChoice,
        explanation: r.explanation,
        isPublished: r.isPublished,
        isPremium: r.isPremium,
        subtopic: r.subtopic || null,
        sourceInfo: r.sourceInfo,
      })
      .returning({ id: questions.id });
    await tx.insert(answerChoices).values(
      (['A', 'B', 'C', 'D'] as const).map((label) => ({
        questionId: q.id,
        label,
        choiceText: r[`choice${label}`],
        wrongExplanation: r[`hint${label}`] || null,
      }))
    );
  });
  inserted++;
}

console.log(`Inserted ${inserted} new question(s); skipped ${rows.length - inserted} existing code(s).`);
process.exit(0);
