import { Router } from 'express';
import { count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { newsAnnouncements, newsDismissals } from '../../db/schema.ts';
import { normalizeDiscountCode } from '../../lib/discountCodes.ts';
import type { NewsAnnouncementDTO } from '../../lib/newsTypes.ts';
import { AuthRequest } from '../../middleware/auth.ts';
import { parsePositiveIntId } from '../helpers/dbPermissions.ts';

const router = Router();

const newsPayloadSchema = z.object({
  title: z.string().trim().min(2, 'Headline title is required.').max(160),
  body: z.string().trim().max(2000).default(''),
  badgeLabel: z.string().trim().min(1).max(40).default('News'),
  category: z.enum(['promo', 'news', 'update', 'alert']).default('promo'),
  promoCode: z.string().trim().max(40).nullable().optional(),
  ctaLabel: z.string().trim().max(60).nullable().optional(),
  ctaRoute: z
    .enum(['none', 'subscribe', 'settings', 'question-bank', 'rush', 'tests', 'referral', 'planner'])
    .default('none'),
  targetAudience: z.enum(['all', 'new_users', 'free_users', 'premium_users']).default('all'),
  showToGuests: z.boolean().default(true),
  showAsPopup: z.boolean().default(true),
  showOnce: z.boolean().default(true),
  isActive: z.boolean().default(true),
  startsAt: z.string().trim().nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
});

const newsPatchSchema = newsPayloadSchema.partial();

function parseOptionalDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function serializeNewsRow(
  row: typeof newsAnnouncements.$inferSelect,
  dismissalCount = 0
): NewsAnnouncementDTO {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    badgeLabel: row.badgeLabel,
    category: row.category as NewsAnnouncementDTO['category'],
    promoCode: row.promoCode ?? null,
    ctaLabel: row.ctaLabel ?? null,
    ctaRoute: (row.ctaRoute || 'none') as NewsAnnouncementDTO['ctaRoute'],
    targetAudience: (row.targetAudience || 'all') as NewsAnnouncementDTO['targetAudience'],
    showToGuests: Boolean(row.showToGuests),
    showAsPopup: Boolean(row.showAsPopup),
    showOnce: Boolean(row.showOnce),
    isActive: Boolean(row.isActive),
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    dismissalCount,
  };
}

router.get('/', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(newsAnnouncements)
      .orderBy(desc(newsAnnouncements.createdAt), desc(newsAnnouncements.id));

    const dismissalCounts = await db
      .select({
        newsId: newsDismissals.newsId,
        total: count(),
      })
      .from(newsDismissals)
      .groupBy(newsDismissals.newsId);

    const countMap = new Map(dismissalCounts.map((r) => [r.newsId, Number(r.total)]));
    res.json({
      news: rows.map((row) => serializeNewsRow(row, countMap.get(row.id) ?? 0)),
    });
  } catch (error) {
    console.error('Error loading admin news:', error);
    res.status(500).json({ error: 'Failed to load news & promotional popups.' });
  }
});

router.post('/', async (req: AuthRequest, res) => {
  try {
    const parsed = newsPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid announcement payload.',
      });
    }

    const d = parsed.data;
    const startsAt = parseOptionalDate(d.startsAt);
    const expiresAt = parseOptionalDate(d.expiresAt);
    if (startsAt && expiresAt && expiresAt.getTime() <= startsAt.getTime()) {
      return res.status(400).json({ error: 'Expiration time must be after the start time.' });
    }

    const cleanPromo = d.promoCode ? normalizeDiscountCode(d.promoCode) : null;
    const now = new Date();
    const [created] = await db
      .insert(newsAnnouncements)
      .values({
        title: d.title,
        body: d.body,
        badgeLabel: d.badgeLabel,
        category: d.category,
        promoCode: cleanPromo || null,
        ctaLabel: d.ctaLabel?.trim() || null,
        ctaRoute: d.ctaRoute,
        targetAudience: d.targetAudience,
        showToGuests: d.showToGuests,
        showAsPopup: d.showAsPopup,
        showOnce: d.showOnce,
        isActive: d.isActive,
        startsAt,
        expiresAt,
        createdByUserId: req.dbUser?.id ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    res.status(201).json({ item: serializeNewsRow(created, 0) });
  } catch (error) {
    console.error('Error creating admin news:', error);
    res.status(500).json({ error: 'Failed to create announcement.' });
  }
});

router.patch('/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid announcement ID.' });

    const parsed = newsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid announcement update.',
      });
    }

    const [existing] = await db
      .select()
      .from(newsAnnouncements)
      .where(eq(newsAnnouncements.id, id))
      .limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Announcement not found.' });
    }

    const d = parsed.data;
    const nextStartsAt = d.startsAt !== undefined ? parseOptionalDate(d.startsAt) : existing.startsAt;
    const nextExpiresAt =
      d.expiresAt !== undefined ? parseOptionalDate(d.expiresAt) : existing.expiresAt;
    if (nextStartsAt && nextExpiresAt && nextExpiresAt.getTime() <= nextStartsAt.getTime()) {
      return res.status(400).json({ error: 'Expiration time must be after the start time.' });
    }

    const updateSet: Partial<typeof newsAnnouncements.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (d.title !== undefined) updateSet.title = d.title;
    if (d.body !== undefined) updateSet.body = d.body;
    if (d.badgeLabel !== undefined) updateSet.badgeLabel = d.badgeLabel;
    if (d.category !== undefined) updateSet.category = d.category;
    if (d.promoCode !== undefined) {
      updateSet.promoCode = d.promoCode ? normalizeDiscountCode(d.promoCode) : null;
    }
    if (d.ctaLabel !== undefined) updateSet.ctaLabel = d.ctaLabel?.trim() || null;
    if (d.ctaRoute !== undefined) updateSet.ctaRoute = d.ctaRoute;
    if (d.targetAudience !== undefined) updateSet.targetAudience = d.targetAudience;
    if (d.showToGuests !== undefined) updateSet.showToGuests = d.showToGuests;
    if (d.showAsPopup !== undefined) updateSet.showAsPopup = d.showAsPopup;
    if (d.showOnce !== undefined) updateSet.showOnce = d.showOnce;
    if (d.isActive !== undefined) updateSet.isActive = d.isActive;
    if (d.startsAt !== undefined) updateSet.startsAt = nextStartsAt;
    if (d.expiresAt !== undefined) updateSet.expiresAt = nextExpiresAt;

    const [updated] = await db
      .update(newsAnnouncements)
      .set(updateSet)
      .where(eq(newsAnnouncements.id, id))
      .returning();

    res.json({ item: serializeNewsRow(updated) });
  } catch (error) {
    console.error('Error updating admin news:', error);
    res.status(500).json({ error: 'Failed to update announcement.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid announcement ID.' });

    const [deleted] = await db
      .delete(newsAnnouncements)
      .where(eq(newsAnnouncements.id, id))
      .returning({ id: newsAnnouncements.id });

    if (!deleted) {
      return res.status(404).json({ error: 'Announcement not found.' });
    }
    res.json({ deleted: true, id: deleted.id });
  } catch (error) {
    console.error('Error deleting admin news:', error);
    res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

export default router;
