import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  discountCodes,
  domains,
  newsAnnouncements,
  rushSettings,
  subjects,
  topics,
} from './schema.ts';
import { DIGITAL_SAT_CURRICULUM } from './curriculum.ts';
import { ensureSchemaColumns } from './ensureSchema.ts';
import { ensureAdminGateConfigured } from '../server/helpers/adminGateConfig.ts';
import { backfillEmptyExamsIfReady } from '../server/helpers/examBuilder.ts';
import { ensureVocabSeeded } from './vocabSeed.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function ensureAdminGateSeeded(): Promise<void> {
  // No built-in default: the code comes only from ADMIN_ACCESS_CODE (see adminGateConfig.ts).
  await ensureAdminGateConfigured();
}

async function ensureDiscountsAndNewsSeeded(): Promise<void> {
  const [{ value: existingDiscountCount }] = await db
    .select({ value: count() })
    .from(discountCodes);

  // Never in production: deleting every code there must not bring back a live 50% code.
  if (Number(existingDiscountCount) === 0 && process.env.NODE_ENV !== 'production') {
    await db.insert(discountCodes).values({
      code: 'WELCOME50',
      description: 'Welcome Sale 50% Off',
      discountType: 'percent',
      discountValue: 50,
      firstPurchaseOnly: true,
      maxUsesPerUser: 1,
      isActive: true,
      startsAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    });
  }

  const [{ value: existingNewsCount }] = await db
    .select({ value: count() })
    .from(newsAnnouncements);

  // Never in production either: this sample advertises the WELCOME50 code above, which production
  // never seeds, so it would promise a discount that doesn't exist. It also came back on every
  // restart after an administrator deleted all news.
  if (Number(existingNewsCount) === 0 && process.env.NODE_ENV !== 'production') {
    await db.insert(newsAnnouncements).values({
      title: 'Welcome Sale 50% off',
      body: 'Unlock unlimited questions, FLASH timed drills, and full-length adaptive tests at 50% off with Pro.',
      badgeLabel: '50% OFF',
      category: 'promo',
      promoCode: 'WELCOME50',
      ctaLabel: 'Get 50% off',
      ctaRoute: 'subscribe',
      targetAudience: 'new_users',
      showToGuests: true,
      showAsPopup: false,
      showOnce: false,
      isActive: true,
      startsAt: new Date(Date.now() - 60_000),
      // Ends with the WELCOME50 code it advertises.
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    });
  }
}

async function runSeed(): Promise<void> {
  await ensureSchemaColumns();
  await ensureAdminGateSeeded();
  await ensureDiscountsAndNewsSeeded();
  await ensureVocabSeeded();

  const [{ value: existingSubjectCount }] = await db
    .select({ value: count() })
    .from(subjects);

  const [{ value: existingRushCount }] = await db
    .select({ value: count() })
    .from(rushSettings);

  if (existingSubjectCount >= DIGITAL_SAT_CURRICULUM.length && existingRushCount > 0) {
    await backfillEmptyExamsIfReady();
    return;
  }

  // 1. Ensure Core Digital SAT Curriculum (Subjects -> Domains -> Topics)
  for (const subjDef of DIGITAL_SAT_CURRICULUM) {
    let [subj] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.slug, subjDef.slug))
      .limit(1);

    if (!subj) {
      [subj] = await db
        .insert(subjects)
        .values({
          slug: subjDef.slug,
          name: subjDef.name,
          description: subjDef.description,
          sortOrder: subjDef.sortOrder,
        })
        .returning();
    }

    for (const domDef of subjDef.domains) {
      let [dom] = await db
        .select()
        .from(domains)
        .where(eq(domains.slug, domDef.slug))
        .limit(1);

      if (!dom) {
        [dom] = await db
          .insert(domains)
          .values({
            subjectId: subj.id,
            slug: domDef.slug,
            name: domDef.name,
            description: domDef.description,
            sortOrder: domDef.sortOrder,
          })
          .returning();
      }

      for (const topDef of domDef.topics) {
        const [top] = await db
          .select()
          .from(topics)
          .where(eq(topics.slug, topDef.slug))
          .limit(1);

        if (!top) {
          await db.insert(topics).values({
            subjectId: subj.id,
            domainId: dom.id,
            slug: topDef.slug,
            name: topDef.name,
            description: topDef.description,
            sortOrder: topDef.sortOrder,
          });
        }
      }
    }
  }

  // 2. Ensure Default Rush / Quota Settings
  if (existingRushCount === 0) {
    await db.insert(rushSettings).values({
      enabled: true,
      allowedTimePresetsJson: [15, 30, 45, 60],
      defaultQuestions: 10,
      freeDailyLimit: 3,
      freeDailyQuestionLimit: 25,
      freeBookmarkLimit: 15,
      monthlyPriceEgp: 250,
    });
  }
}
