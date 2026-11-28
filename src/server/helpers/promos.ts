import { and, count, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  appSettings,
  discountCodes,
  discountRedemptions,
  newsAnnouncements,
  payments,
} from '../../db/schema.ts';
import {
  DEFAULT_MONTHLY_PRICE_EGP,
  normalizeMonthlyPriceEgp,
} from '../../lib/subscriptionPlans.ts';
import { normalizeDiscountCode } from '../../lib/discountCodes.ts';
import type { ActivePromoDTO } from '../../lib/promoTypes.ts';

interface PromoCandidate {
  announcementId?: number;
  discountCodeId: number;
  code: string;
  title: string;
  badgeLabel: string;
  body: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  maxDiscountEgp: number | null;
  effectiveDiscountPercent: number;
  savedAmountEgp: number;
  formattedDiscount: string;
  expiresAt: Date | null;
  startsAt: Date | null;
  ctaLabel: string;
  ctaRoute: string;
  targetAudience: string;
}

export async function getActivePromoForUser(params: {
  user: { id: number; email: string; role: string; createdAt: Date | string } | null;
  isPremium: boolean;
  isNewUser: boolean;
}): Promise<ActivePromoDTO | null> {
  // 1. If user is already premium, do not show upgrade promo prompts
  if (params.isPremium) {
    return null;
  }

  const now = new Date();

  // Load configured monthly price for comparing percent vs fixed discounts
  let monthlyPrice = DEFAULT_MONTHLY_PRICE_EGP;
  try {
    const [cfgRow] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, 'rush.settings'))
      .limit(1);
    const parsed = cfgRow?.valueJson as { monthlyPriceEgp?: unknown } | undefined;
    monthlyPrice = normalizeMonthlyPriceEgp(parsed?.monthlyPriceEgp);
  } catch {
    monthlyPrice = DEFAULT_MONTHLY_PRICE_EGP;
  }

  // 2. Fetch all active discount codes that have started and not expired
  const allCodes = await db
    .select()
    .from(discountCodes)
    .where(eq(discountCodes.isActive, true));

  const validCodes = allCodes.filter((c) => {
    if (c.startsAt && new Date(c.startsAt).getTime() > now.getTime()) return false;
    if (c.expiresAt && new Date(c.expiresAt).getTime() < now.getTime()) return false;
    if (c.maxUses !== null && c.maxUses !== undefined && c.usedCount >= c.maxUses) return false;
    return true;
  });

  if (validCodes.length === 0) {
    return null;
  }

  const codesMap = new Map<string, typeof validCodes[0]>();
  for (const c of validCodes) {
    codesMap.set(c.code.toUpperCase(), c);
  }

  // 3. Fetch all active announcements (category = promo or promoCode is present)
  const announcements = await db
    .select()
    .from(newsAnnouncements)
    .where(eq(newsAnnouncements.isActive, true))
    .orderBy(desc(newsAnnouncements.createdAt));

  const activeAnnouncements = announcements.filter((a) => {
    if (a.startsAt && new Date(a.startsAt).getTime() > now.getTime()) return false;
    if (a.expiresAt && new Date(a.expiresAt).getTime() < now.getTime()) return false;
    return Boolean(a.promoCode && a.promoCode.trim());
  });

  // Pre-fetch user redemptions and prior payments if logged in
  let hasPaidBefore = false;
  const userRedemptionsMap = new Map<number, number>();

  if (params.user) {
    const [priorPayment] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.userId, params.user.id), eq(payments.status, 'succeeded')))
      .limit(1);
    hasPaidBefore = Boolean(priorPayment);

    const redemptions = await db
      .select({ discountCodeId: discountRedemptions.discountCodeId })
      .from(discountRedemptions)
      .where(
        and(
          eq(discountRedemptions.userId, params.user.id),
          eq(discountRedemptions.status, 'redeemed')
        )
      );

    for (const r of redemptions) {
      userRedemptionsMap.set(r.discountCodeId, (userRedemptionsMap.get(r.discountCodeId) || 0) + 1);
    }
  }

  const candidates: PromoCandidate[] = [];

  // 4. Evaluate announcements that pair with valid discount codes
  for (const ann of activeAnnouncements) {
    const rawCode = ann.promoCode?.trim().toUpperCase();
    if (!rawCode) continue;
    const cleanCode = normalizeDiscountCode(rawCode);
    const codeObj = codesMap.get(cleanCode);
    if (!codeObj) continue;

    // Check announcement audience targeting
    const aud = ann.targetAudience;
    if (aud === 'specific_users') {
      if (!params.user) continue;
      const targetUserIds = Array.isArray(ann.targetUserIdsJson) ? ann.targetUserIdsJson : [];
      if (!targetUserIds.includes(params.user.id)) continue;
    } else if (aud === 'new_users') {
      // Must be a verified new user (or guest if showToGuests is enabled)
      if (params.user) {
        if (!params.isNewUser) continue;
      } else {
        if (!ann.showToGuests) continue;
      }
    } else if (aud === 'premium_users') {
      // User is not premium, so skip premium-only promos
      continue;
    } else if (aud === 'free_users' || aud === 'all') {
      if (!params.user && !ann.showToGuests) continue;
    }

    // Check discount code submission constraints: first purchase only cannot be redeemed by prior purchasers
    if (codeObj.firstPurchaseOnly && hasPaidBefore) {
      continue;
    }

    if (
      params.user &&
      codeObj.maxUsesPerUser !== null &&
      codeObj.maxUsesPerUser !== undefined &&
      codeObj.maxUsesPerUser > 0
    ) {
      const redemptions = userRedemptionsMap.get(codeObj.id) || 0;
      if (redemptions >= codeObj.maxUsesPerUser) {
        continue;
      }
    }

    // Calculate discount power
    const isPercent = codeObj.discountType === 'percent';
    let effectivePct = 0;
    let savedEgp = 0;

    if (isPercent) {
      effectivePct = codeObj.discountValue;
      savedEgp = Math.round((monthlyPrice * effectivePct) / 100);
      if (codeObj.maxDiscountEgp) {
        savedEgp = Math.min(savedEgp, codeObj.maxDiscountEgp);
        effectivePct = Math.round((savedEgp / monthlyPrice) * 100);
      }
    } else {
      savedEgp = Math.min(codeObj.discountValue, monthlyPrice);
      effectivePct = Math.round((savedEgp / monthlyPrice) * 100);
    }

    const formattedDiscount = isPercent
      ? `${codeObj.discountValue}% Off`
      : `${codeObj.discountValue} EGP Off`;

    candidates.push({
      announcementId: ann.id,
      discountCodeId: codeObj.id,
      code: codeObj.code,
      title: ann.title || `${formattedDiscount} SatlyPrep Pro`,
      badgeLabel: ann.badgeLabel || `${codeObj.discountValue}% OFF`,
      body: ann.body,
      discountType: isPercent ? 'percent' : 'fixed',
      discountValue: codeObj.discountValue,
      maxDiscountEgp: codeObj.maxDiscountEgp,
      effectiveDiscountPercent: effectivePct,
      savedAmountEgp: savedEgp,
      formattedDiscount,
      expiresAt: ann.expiresAt || codeObj.expiresAt || null,
      startsAt: ann.startsAt || codeObj.startsAt || null,
      ctaLabel: ann.ctaLabel || `Get ${formattedDiscount}`,
      ctaRoute: ann.ctaRoute || 'subscribe',
      targetAudience: ann.targetAudience,
    });
  }

  // 5. Also evaluate direct discount codes that might not have an announcement
  for (const codeObj of validCodes) {
    // If code was already included via an announcement, skip
    if (candidates.some((c) => c.discountCodeId === codeObj.id)) {
      continue;
    }

    // Check first purchase constraint
    if (codeObj.firstPurchaseOnly) {
      if (hasPaidBefore) continue;
      // If code is specifically for first purchase and user is not new or already paid
      if (params.user && !params.isNewUser && hasPaidBefore) continue;
    }

    // Check user redemptions
    if (
      params.user &&
      codeObj.maxUsesPerUser !== null &&
      codeObj.maxUsesPerUser !== undefined &&
      codeObj.maxUsesPerUser > 0
    ) {
      const redemptions = userRedemptionsMap.get(codeObj.id) || 0;
      if (redemptions >= codeObj.maxUsesPerUser) {
        continue;
      }
    }

    const isPercent = codeObj.discountType === 'percent';
    let effectivePct = 0;
    let savedEgp = 0;

    if (isPercent) {
      effectivePct = codeObj.discountValue;
      savedEgp = Math.round((monthlyPrice * effectivePct) / 100);
      if (codeObj.maxDiscountEgp) {
        savedEgp = Math.min(savedEgp, codeObj.maxDiscountEgp);
        effectivePct = Math.round((savedEgp / monthlyPrice) * 100);
      }
    } else {
      savedEgp = Math.min(codeObj.discountValue, monthlyPrice);
      effectivePct = Math.round((savedEgp / monthlyPrice) * 100);
    }

    const formattedDiscount = isPercent
      ? `${codeObj.discountValue}% Off`
      : `${codeObj.discountValue} EGP Off`;

    candidates.push({
      discountCodeId: codeObj.id,
      code: codeObj.code,
      title: codeObj.description || `${formattedDiscount} SatlyPrep Pro`,
      badgeLabel: `${codeObj.discountValue}% OFF`,
      body: codeObj.description || `Special limited-time ${formattedDiscount} discount on SatlyPrep Pro passes.`,
      discountType: isPercent ? 'percent' : 'fixed',
      discountValue: codeObj.discountValue,
      maxDiscountEgp: codeObj.maxDiscountEgp,
      effectiveDiscountPercent: effectivePct,
      savedAmountEgp: savedEgp,
      formattedDiscount,
      expiresAt: codeObj.expiresAt || null,
      startsAt: codeObj.startsAt || null,
      ctaLabel: `Get ${formattedDiscount}`,
      ctaRoute: 'subscribe',
      targetAudience: codeObj.firstPurchaseOnly ? 'new_users' : 'all',
    });
  }

  if (candidates.length === 0) {
    return null;
  }

  // 6. Sort candidates to pick the one with the HIGHEST discount!
  // Higher effective discount percent first, then higher saved amount in EGP, then closer expiration
  candidates.sort((a, b) => {
    if (b.effectiveDiscountPercent !== a.effectiveDiscountPercent) {
      return b.effectiveDiscountPercent - a.effectiveDiscountPercent;
    }
    if (b.savedAmountEgp !== a.savedAmountEgp) {
      return b.savedAmountEgp - a.savedAmountEgp;
    }
    // Prefer sooner expiration if discount is equal to create urgency
    if (a.expiresAt && b.expiresAt) {
      return a.expiresAt.getTime() - b.expiresAt.getTime();
    }
    if (a.expiresAt && !b.expiresAt) return -1;
    if (!a.expiresAt && b.expiresAt) return 1;
    return b.discountCodeId - a.discountCodeId;
  });

  const best = candidates[0];

  return {
    id: best.announcementId || best.discountCodeId,
    code: best.code,
    title: best.title,
    badgeLabel: best.badgeLabel,
    discountType: best.discountType,
    discountValue: best.discountValue,
    discountPercent: best.effectiveDiscountPercent,
    savedAmountEgp: best.savedAmountEgp,
    formattedDiscount: best.formattedDiscount,
    expiresAt: best.expiresAt ? best.expiresAt.toISOString() : null,
    startsAt: best.startsAt ? best.startsAt.toISOString() : null,
    ctaLabel: best.ctaLabel,
    ctaRoute: best.ctaRoute,
    body: best.body,
    targetAudience: best.targetAudience,
  };
}
