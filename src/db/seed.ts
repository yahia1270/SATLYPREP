import bcrypt from 'bcryptjs';
import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminGateSettings,
  discountCodes,
  domains,
  newsAnnouncements,
  rushSettings,
  subjects,
  topics,
} from './schema.ts';
import { DIGITAL_SAT_CURRICULUM } from './curriculum.ts';
import { ensureSchemaColumns } from './ensureSchema.ts';
import { backfillEmptyExamsIfReady } from '../server/helpers/examBuilder.ts';

const INITIAL_ADMIN_GATE_CODE_HASH =
  '$2b$10$XbPnGJ0jA7vJAr.u1v3DeuVPyN3TCCCEtvFlMpR8NmkKfiEU0jyfO';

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
  const [{ value: gateCount }] = await db
    .select({ value: count() })
    .from(adminGateSettings);

  if (Number(gateCount) > 0) return;

  const envCode = process.env.ADMIN_ACCESS_CODE?.trim();
  const codeHash = envCode ? await bcrypt.hash(envCode, 10) : INITIAL_ADMIN_GATE_CODE_HASH;
  const alertPhone = process.env.ADMIN_ALERT_PHONE?.trim() || '0114105591';
  const supportEmail = process.env.SUPPORT_EMAIL?.trim() || 'satlysupport@gmail.com';

  await db.insert(adminGateSettings).values({
    codeHash,
    alertPhone,
    supportEmail,
  });
}

async function ensureDiscountsAndNewsSeeded(): Promise<void> {
  const [{ value: existingDiscountCount }] = await db
    .select({ value: count() })
    .from(discountCodes);

  if (Number(existingDiscountCount) === 0) {
    await db.insert(discountCodes).values({
      code: 'WELCOME50',
      description: 'Black Friday & Welcome Sale 50% Off',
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

  if (Number(existingNewsCount) === 0) {
    await db.insert(newsAnnouncements).values({
      title: 'Black Friday Sale 50% off',
      body: 'Reach your score goal 4× faster with Pro! Unlock unlimited questions, FLASH timed drills, and full-length adaptive tests at 50% off.',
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
      expiresAt: new Date(Date.now() + 6 * 3600 * 1000 + 33 * 60 * 1000 + 51 * 1000),
    });
  }
}

async function runSeed(): Promise<void> {
  await ensureSchemaColumns();
  await ensureAdminGateSeeded();
  await ensureDiscountsAndNewsSeeded();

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
