import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { domains, questions, subjects, topics } from '../../db/schema.ts';
import { HAS_DESMOS_GUIDE_SQL } from './questionColumns.ts';

/**
 * In-memory cache of the published question catalog (and the subject/domain/topic taxonomy).
 *
 * Starting a practice session used to read every published question (about 5,500 rows, with
 * explanations) from the database on every request. Under a burst of 100 students that held all
 * 20 pool connections and most requests failed with "timeout exceeded when trying to connect".
 *
 * - Only the columns practice selection needs are cached (no answer key, explanation or hint).
 * - Rows are frozen: callers must copy before sorting or changing them.
 * - Concurrent misses share one query (single flight), so a cold burst costs one DB read.
 * - Entries expire after CATALOG_TTL_MS, so every instance picks up admin edits within that time;
 *   the instance that handles an admin write drops its cache at once (invalidateQuestionCatalog).
 * - Administrators never use this cache: they read the live table.
 */
export const CATALOG_TTL_MS = 60_000;

export const PRACTICE_CATALOG_COLUMNS = {
  id: questions.id,
  code: questions.code,
  subjectId: questions.subjectId,
  domainId: questions.domainId,
  topicId: questions.topicId,
  difficulty: questions.difficulty,
  questionType: questions.questionType,
  passageText: questions.passageText,
  promptText: questions.promptText,
  diagramUrl: questions.diagramUrl,
  isPublished: questions.isPublished,
  approvalStatus: questions.approvalStatus,
  isPremium: questions.isPremium,
  createdAt: questions.createdAt,
  hasDesmosGuide: HAS_DESMOS_GUIDE_SQL,
};

async function loadPublishedCatalog() {
  return db
    .select(PRACTICE_CATALOG_COLUMNS)
    .from(questions)
    .where(and(eq(questions.isPublished, true), eq(questions.approvalStatus, 'approved')));
}

export type CatalogQuestion = Readonly<Awaited<ReturnType<typeof loadPublishedCatalog>>[number]>;

async function loadTaxonomy() {
  const allSubjects = await db.select().from(subjects);
  const allDomains = await db.select().from(domains);
  const allTopics = await db.select().from(topics);
  return { subjects: allSubjects, domains: allDomains, topics: allTopics };
}

export type Taxonomy = Awaited<ReturnType<typeof loadTaxonomy>>;

type Entry<T> = { value: T; expiresAt: number; generation: number };

function createCachedLoader<T>(load: () => Promise<T>, freeze: (value: T) => T) {
  let entry: Entry<T> | null = null;
  let inflight: { promise: Promise<T>; generation: number } | null = null;
  let generation = 0;

  return {
    async get(now: () => number = Date.now): Promise<T> {
      if (entry && entry.generation === generation && entry.expiresAt > now()) return entry.value;
      if (inflight && inflight.generation === generation) return inflight.promise;
      const startedGeneration = generation;
      // eslint-disable-next-line prefer-const
      let promise!: Promise<T>;
      promise = (async () => {
        try {
          const value = freeze(await load());
          // Don't store a result that an invalidation made stale while it was loading.
          if (startedGeneration === generation) {
            entry = { value, expiresAt: now() + CATALOG_TTL_MS, generation: startedGeneration };
          }
          return value;
        } finally {
          if (inflight?.promise === promise) inflight = null;
        }
      })();
      inflight = { promise, generation: startedGeneration };
      return promise;
    },
    invalidate() {
      generation += 1;
      entry = null;
    },
  };
}

const catalogLoader = createCachedLoader(loadPublishedCatalog, (rows) =>
  Object.freeze(rows.map((row) => Object.freeze(row))) as typeof rows
);

const taxonomyLoader = createCachedLoader(loadTaxonomy, (value) => Object.freeze(value));

/** Published + approved questions (practice columns only). Shared and frozen: copy before sorting. */
export function getPublishedQuestionCatalog(): Promise<readonly CatalogQuestion[]> {
  return catalogLoader.get();
}

/** Subjects, domains and topics. Shared and frozen. */
export function getQuestionTaxonomy(): Promise<Taxonomy> {
  return taxonomyLoader.get();
}

/** Drop cached catalog and taxonomy on this instance (call after any admin content write). */
export function invalidateQuestionCatalog(): void {
  catalogLoader.invalidate();
  taxonomyLoader.invalidate();
}

/** Exposed for unit tests only. */
export const __testing = { createCachedLoader };
