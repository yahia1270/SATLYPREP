import crypto from 'crypto';
import type { Request } from 'express';
import { and, count, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  checkoutOrders,
  discountCodes,
  discountRedemptions,
  payments,
  rushSettings,
  subscriptions,
} from '../../db/schema.ts';
import {
  normalizeMonthlyPriceEgp,
  resolveSubscriptionPlan,
  type BillingType,
} from '../../lib/subscriptionPlans.ts';
import { getEffectiveSubscription } from './analytics.ts';
import { evaluateDiscountCodeForPlan, reserveDiscountRedemption } from './discounts.ts';
import { logSecurityEvent } from './securityAudit.ts';
import { RECURRING_BILLING_ENABLED } from './recurringBilling.ts';
import {
  cancelPaymobRemoteSubscription,
  createPaymobUnifiedIntention,
  ensurePaymobSubscriptionPlan,
  PaymobApiError,
  recordSubscriptionHistoryEntry,
  resolvePublicAppOrigin,
  validatePaymobEnv,
} from '../services/paymob.ts';

export async function getConfiguredMonthlyPriceEgp(): Promise<number> {
  const [settings] = await db
    .select({ monthlyPriceEgp: rushSettings.monthlyPriceEgp })
    .from(rushSettings)
    .limit(1);
  return normalizeMonthlyPriceEgp(settings?.monthlyPriceEgp);
}

export interface CreateCheckoutParams {
  req: Request;
  user: {
    id: number;
    email: string;
    displayName: string;
  };
  planId: string;
  billingType?: BillingType;
  discountCode?: string;
  idempotencyKey?: string;
  endpointLabel: string;
  /**
   * When the buyer ticked "start my access now" at checkout (the step that ends the EU/UK
   * 14-day cancellation right once access starts). Saved on the checkout order as proof.
   */
  immediateAccessConsentAt?: Date | null;
}

export type CreateCheckoutResult =
  | {
      ok: true;
      activatedDirectly: true;
      message: string;
      paymentId: number | null;
    }
  | {
      ok: true;
      activatedDirectly: false;
      paymentId: number;
      specialReference: string;
      checkoutUrl: string;
      clientSecret: string;
      billingType: BillingType;
      planId: string;
      amountCents: number;
      currency: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
    };

export async function createPaymentCheckoutForUser(
  params: CreateCheckoutParams
): Promise<CreateCheckoutResult> {
  const { user, planId, billingType, discountCode } = params;
  const monthlyPriceEgp = await getConfiguredMonthlyPriceEgp();
  const now = new Date();

  if (billingType === 'recurring' && !RECURRING_BILLING_ENABLED) {
    return {
      ok: false,
      status: 400,
      error: 'Recurring subscriptions are currently disabled. Please select a one-time pass.',
      code: 'RECURRING_DISABLED',
    };
  }

  const resolvedPlan = resolveSubscriptionPlan(planId, now, monthlyPriceEgp, billingType);
  if (!resolvedPlan && String(planId || '').trim().startsWith('exam:')) {
    return {
      ok: false,
      status: 400,
      error:
        'Registration for this SAT date has closed, so its Exam Pass is no longer available. Please choose an upcoming exam date or a duration pass.',
      code: 'EXAM_PLAN_EXPIRED',
    };
  }
  if (!resolvedPlan) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid subscription plan. Please choose a valid plan option.',
      code: 'INVALID_PLAN',
    };
  }

  let finalAmountCents = resolvedPlan.amountCents;
  let finalPriceEgp = resolvedPlan.priceEgp;
  let discountAmountEgp = 0;
  let appliedDiscount: typeof discountCodes.$inferSelect | null = null;

  if (discountCode && discountCode.trim()) {
    if (resolvedPlan.billingType === 'recurring') {
      return {
        ok: false,
        status: 400,
        error:
          'Promo codes currently apply to One-Time passes only. Switch to One-Time Payment to redeem a discount code.',
        code: 'DISCOUNT_ONE_TIME_ONLY',
      };
    }

    const evalResult = await evaluateDiscountCodeForPlan({
      codeRaw: discountCode,
      userId: user.id,
      plan: resolvedPlan,
    });
    if (!evalResult.ok) {
      return { ok: false, status: evalResult.status, error: evalResult.error };
    }
    appliedDiscount = evalResult.discount;
    finalAmountCents = evalResult.pricing.finalAmountCents;
    finalPriceEgp = evalResult.pricing.finalPriceEgp;
    discountAmountEgp = evalResult.pricing.discountAmountEgp;
  }

  // Direct 100% off promo activation without external payment gateway
  if (finalAmountCents === 0 && appliedDiscount) {
    const periodEnd =
      resolvedPlan.kind === 'exam'
        ? resolvedPlan.expiresAt
        : new Date(now.getTime() + resolvedPlan.durationDays * 24 * 60 * 60 * 1000);

    let createdPaymentId: number | null = null;
    try {
      await db.transaction(async (tx) => {
        // Same lock order as every payment path: the student's subscription row before the code row.
        await tx.select({ id: subscriptions.id }).from(subscriptions).where(eq(subscriptions.userId, user.id)).for('update');
        const promoRef = `promo-${appliedDiscount!.code}-${user.id}-${Date.now()}`;
        // Atomic, row-locked reservation enforcing per-student and global limits (V-13).
        const reservation = await reserveDiscountRedemption(tx, {
          discountCodeId: appliedDiscount!.id,
          userId: user.id,
          status: 'redeemed',
          values: {
            codeUsed: appliedDiscount!.code,
            planKey: resolvedPlan.key,
            originalPriceEgp: resolvedPlan.priceEgp,
            discountAmountEgp,
            finalPriceEgp: 0,
            merchantOrderId: promoRef,
          },
          now,
        });
        if (!reservation.ok) {
          throw new Error(
            reservation.code === 'DISCOUNT_USER_LIMIT_REACHED' ? 'DISCOUNT_USER_LIMIT_REACHED' : 'DISCOUNT_LIMIT_REACHED'
          );
        }
        await tx
          .update(discountCodes)
          .set({ usedCount: sql`${discountCodes.usedCount} + 1`, updatedAt: now })
          .where(eq(discountCodes.id, appliedDiscount!.id));

        const [updatedSub] = await tx
          .insert(subscriptions)
          .values({
            userId: user.id,
            plan: 'premium',
            planId: resolvedPlan.key,
            billingType: 'one_time',
            status: 'active',
            provider: 'discount',
            autoRenew: false,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: false,
            cancelledAt: null,
            gracePeriodEndsAt: null,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: subscriptions.userId,
            set: {
              plan: 'premium',
              planId: resolvedPlan.key,
              billingType: 'one_time',
              status: 'active',
              provider: 'discount',
              autoRenew: false,
              currentPeriodStart: now,
              currentPeriodEnd: periodEnd,
              cancelAtPeriodEnd: false,
              cancelledAt: null,
              gracePeriodEndsAt: null,
              updatedAt: now,
            },
          })
          .returning();

        const [promoPayment] = await tx
          .insert(payments)
          .values({
            userId: user.id,
            subscriptionId: updatedSub?.id ?? null,
            planId: resolvedPlan.key,
            billingType: 'one_time',
            amountCents: 0,
            currency: 'EGP',
            status: 'succeeded',
            paymentMethod: 'promo',
            description: `${resolvedPlan.label} (100% Discount: ${appliedDiscount!.code})`,
            externalInvoiceId: promoRef,
            specialReference: promoRef,
            paidAt: now,
          })
          .returning();
        createdPaymentId = promoPayment?.id ?? null;


        if (updatedSub) {
          await recordSubscriptionHistoryEntry(tx, {
            userId: user.id,
            subscriptionId: updatedSub.id,
            paymentId: createdPaymentId,
            planId: resolvedPlan.key,
            billingType: 'one_time',
            status: 'active',
            eventType: 'activated',
            startsAt: now,
            expiresAt: periodEnd,
            details: { provider: 'discount', code: appliedDiscount!.code },
          });
        }
      });
    } catch (txErr) {
      if (txErr instanceof Error && txErr.message === 'DISCOUNT_LIMIT_REACHED') {
        return {
          ok: false,
          status: 400,
          error: 'This discount code has reached its usage limit.',
        };
      }
      if (txErr instanceof Error && txErr.message === 'DISCOUNT_USER_LIMIT_REACHED') {
        return {
          ok: false,
          status: 400,
          error: 'You have already redeemed this discount code the maximum allowed times.',
        };
      }
      throw txErr;
    }

    return {
      ok: true,
      activatedDirectly: true,
      message: `${resolvedPlan.label} activated with 100% discount code ${appliedDiscount.code}!`,
      paymentId: createdPaymentId,
    };
  }

  const env = validatePaymobEnv();
  if (!env.unifiedCheckoutConfigured) {
    return {
      ok: false,
      status: 503,
      error:
        'Online checkout is unavailable. For payment issues, contact satlysupport@gmail.com.',
      code: 'PAYMOB_NOT_CONFIGURED',
    };
  }

  const configuredSecretKey = process.env.PAYMOB_SECRET_KEY?.trim() || '';
  const configuredPublicKey = process.env.PAYMOB_PUBLIC_KEY?.trim() || '';
  const secretMode = configuredSecretKey.includes('_live_')
    ? 'Live'
    : configuredSecretKey.includes('_test_')
    ? 'Test'
    : null;
  const publicMode = configuredPublicKey.includes('_live_')
    ? 'Live'
    : configuredPublicKey.includes('_test_')
    ? 'Test'
    : null;
  if (secretMode && publicMode && secretMode !== publicMode) {
    return {
      ok: false,
      status: 400,
      error: `Paymob credentials mode mismatch: PAYMOB_SECRET_KEY is in ${secretMode} mode (${configuredSecretKey.slice(0, 11)}...), but PAYMOB_PUBLIC_KEY is in ${publicMode} mode (${configuredPublicKey.slice(0, 11)}...). In AI Studio Environment Variables, ensure both keys and PAYMOB_INTEGRATION_ID belong to the same mode (either all Test or all Live).`,
      code: 'PAYMOB_MODE_MISMATCH',
    };
  }

  if (resolvedPlan.billingType === 'recurring' && !env.recurringConfigured) {
    return {
      ok: false,
      status: 503,
      error:
        'Recurring billing is unavailable. For payment issues, contact satlysupport@gmail.com.',
      code: 'PAYMOB_RECURRING_NOT_CONFIGURED',
    };
  }

  const ts = Date.now();
  const nonce = crypto.randomBytes(5).toString('hex');
  const specialReference =
    resolvedPlan.billingType === 'recurring'
      ? `satlyr-${user.id}-${resolvedPlan.durationDays}-${ts}${nonce}`
      : resolvedPlan.kind === 'exam' && resolvedPlan.examDate
      ? `satlye-${user.id}-${resolvedPlan.examDate.replace(/-/g, '')}-${ts}${nonce}`
      : `satlyd-${user.id}-${resolvedPlan.durationDays}-${ts}${nonce}`;

  const itemDescription = appliedDiscount
    ? `${resolvedPlan.description} (Promo: ${appliedDiscount.code})`
    : resolvedPlan.description;

  const appOrigin = resolvePublicAppOrigin(params.req);
  const notificationUrl = `${appOrigin}/api/webhooks/paymob`;

  // Server-side Idempotency: Reuse recent unexpired pending checkout session for identical user, plan & amount
  const activePendingCutoff = new Date(now.getTime() - 15 * 60_000);
  const [existingPending] = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.userId, user.id),
        eq(payments.planId, resolvedPlan.key),
        eq(payments.amountCents, finalAmountCents),
        eq(payments.status, 'pending'),
        sql`${payments.createdAt} > ${activePendingCutoff}`
      )
    )
    .orderBy(desc(payments.id))
    .limit(1);

  if (
    existingPending &&
    existingPending.paymobIntentionId &&
    existingPending.externalInvoiceId
  ) {
    const publicKey = process.env.PAYMOB_PUBLIC_KEY?.trim() || '';
    const checkoutUrl = `${env.baseUrl}/unifiedcheckout/?publicKey=${encodeURIComponent(
      publicKey
    )}&clientSecret=${encodeURIComponent(existingPending.externalInvoiceId)}`;

    // The buyer ticked the "start access now" box again for this checkout: record it on the
    // reused order if it was opened before the box existed.
    if (params.immediateAccessConsentAt && existingPending.specialReference) {
      await db
        .update(checkoutOrders)
        .set({ immediateAccessConsentAt: params.immediateAccessConsentAt, updatedAt: new Date() })
        .where(
          and(
            eq(checkoutOrders.merchantOrderId, existingPending.specialReference),
            isNull(checkoutOrders.immediateAccessConsentAt)
          )
        );
    }

    return {
      ok: true,
      activatedDirectly: false,
      paymentId: existingPending.id,
      specialReference: existingPending.specialReference || '',
      checkoutUrl,
      clientSecret: existingPending.externalInvoiceId,
      billingType: resolvedPlan.billingType,
      planId: resolvedPlan.key,
      amountCents: finalAmountCents,
      currency: env.currency,
    };
  }

  // Reserve the discount BEFORE anything is created at Paymob: if the code's limits are reached
  // (including by checkouts still in progress) no payment is started (V-13).
  let reservedRedemptionId: number | null = null;
  if (appliedDiscount) {
    const reservation = await db.transaction((tx) =>
      reserveDiscountRedemption(tx, {
        discountCodeId: appliedDiscount!.id,
        userId: user.id,
        status: 'pending',
        values: {
          codeUsed: appliedDiscount!.code,
          planKey: resolvedPlan.key,
          originalPriceEgp: resolvedPlan.priceEgp,
          discountAmountEgp,
          finalPriceEgp,
          merchantOrderId: specialReference,
        },
        now,
      })
    );
    if (!reservation.ok) {
      return { ok: false, status: reservation.status, error: reservation.error, code: reservation.code };
    }
    reservedRedemptionId = reservation.redemption.id;
  }

  // Create server-authored pending payment row first so redirection_url carries the exact numeric payment ID (without query params Paymob might append '?' to)
  const [pendingPayment] = await db
    .insert(payments)
    .values({
      userId: user.id,
      planId: resolvedPlan.key,
      billingType: resolvedPlan.billingType,
      amountCents: finalAmountCents,
      currency: env.currency,
      status: 'pending',
      paymentMethod: 'paymob',
      description: itemDescription,
      specialReference,
    })
    .returning();

  const redirectionUrl = `${appOrigin}/payment-result/${pendingPayment.id}`;

  try {
    let paymobPlanId: string | undefined;
    if (resolvedPlan.billingType === 'recurring') {
      const ensured = await ensurePaymobSubscriptionPlan({
        plan: resolvedPlan,
        amountCents: finalAmountCents,
        currency: env.currency,
        webhookUrl: notificationUrl,
      });
      paymobPlanId = ensured.paymobPlanId;
    }

    const intention = await createPaymobUnifiedIntention({
      amountCents: finalAmountCents,
      currency: env.currency,
      itemName: resolvedPlan.label,
      itemDescription,
      userEmail: user.email,
      userDisplayName: user.displayName,
      specialReference,
      notificationUrl,
      redirectionUrl,
      billingType: resolvedPlan.billingType,
      subscriptionPlanId: paymobPlanId,
      extras: {
        paymentId: pendingPayment.id,
        userId: user.id,
        planId: resolvedPlan.key,
        billingType: resolvedPlan.billingType,
        ...(paymobPlanId ? { subscription_plan_id: paymobPlanId } : {}),
      },
    });

    await db
      .update(payments)
      .set({
        paymobIntentionId: intention.intentionId || null,
        paymobOrderId: intention.paymobOrderId || null,
        externalInvoiceId: intention.clientSecret || null,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, pendingPayment.id));

    await db.insert(checkoutOrders).values({
      merchantOrderId: specialReference,
      paymobOrderId: intention.paymobOrderId,
      userId: user.id,
      planKey: resolvedPlan.key,
      planKind: resolvedPlan.kind,
      planLabel: resolvedPlan.label,
      durationDays: resolvedPlan.durationDays,
      examDate: resolvedPlan.examDate ?? null,
      expectedAmountCents: finalAmountCents,
      currency: env.currency,
      discountCodeId: appliedDiscount?.id ?? null,
      discountCodeUsed: appliedDiscount?.code ?? null,
      discountAmountEgp,
      status: 'pending',
      immediateAccessConsentAt: params.immediateAccessConsentAt ?? null,
    });


    if (paymobPlanId) {
      // Save pending Paymob Plan ID reference on subscription metadata only if user does not have a conflicting active recurring plan
      await db
        .update(subscriptions)
        .set({
          paymobPlanId,
          updatedAt: new Date(),
        })
        .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.plan, 'free')));
    }

    void logSecurityEvent({
      eventType: 'CHECKOUT_INITIATED',
      severity: 'info',
      req: params.req,
      userId: user.id,
      endpoint: params.endpointLabel,
      details: {
        paymentId: pendingPayment.id,
        specialReference,
        planId: resolvedPlan.key,
        billingType: resolvedPlan.billingType,
        expectedAmountCents: finalAmountCents,
        currency: env.currency,
      },
    });

    return {
      ok: true,
      activatedDirectly: false,
      paymentId: pendingPayment.id,
      specialReference,
      checkoutUrl: intention.checkoutUrl,
      clientSecret: intention.clientSecret,
      billingType: resolvedPlan.billingType,
      planId: resolvedPlan.key,
      amountCents: finalAmountCents,
      currency: env.currency,
    };
  } catch (err) {
    // Mark pending payment failed cleanly if intention creation fails
    await db
      .update(payments)
      .set({
        status: 'failed',
        updatedAt: new Date(),
      })
      .where(eq(payments.id, pendingPayment.id));
    if (reservedRedemptionId) {
      // Nothing can be paid: release the discount reservation.
      await db
        .update(discountRedemptions)
        .set({ status: 'canceled' })
        .where(eq(discountRedemptions.id, reservedRedemptionId));
    }

    if (err instanceof PaymobApiError) {
      return {
        ok: false,
        status: err.status,
        error: err.message,
        code: err.code,
      };
    }
    throw err;
  }
}

export async function cancelSubscriptionForUser(params: {
  userId: number;
  req?: Request;
  endpointLabel: string;
}) {
  const sub = await getEffectiveSubscription(params.userId);
  if (
    sub.plan !== 'premium' ||
    (sub.status !== 'active' && sub.status !== 'trialing' && sub.status !== 'past_due')
  ) {
    return {
      ok: false as const,
      status: 400,
      error: 'No active Premium subscription to cancel.',
    };
  }

  if (sub.cancelAtPeriodEnd && !sub.autoRenew) {
    return {
      ok: true as const,
      subscription: sub,
      alreadyScheduled: true,
      remoteCanceled: false,
    };
  }

  // Auto-renewing Paddle plan: cancel at Paddle (renewals stop; access lasts to the end of the period).
  if (sub.provider === 'paddle' && sub.billingType === 'recurring' && 'externalSubscriptionId' in sub && sub.externalSubscriptionId) {
    const { cancelPaddleSubscriptionForUser } = await import('../services/paddleSubscriptions.ts');
    const paddleRes = await cancelPaddleSubscriptionForUser(params.userId);
    if (!paddleRes.ok) {
      return {
        ok: false as const,
        status: paddleRes.status === 400 ? 400 : 502,
        error:
          paddleRes.status === 400
            ? paddleRes.error
            : 'Unable to cancel recurring billing. For payment issues, contact satlysupport@gmail.com.',
      };
    }
    void logSecurityEvent({
      eventType: 'SUBSCRIPTION_CANCEL_SCHEDULED',
      severity: 'info',
      req: params.req,
      userId: params.userId,
      endpoint: params.endpointLabel,
      details: { provider: 'paddle', billingType: 'recurring', remoteCanceled: true },
    });
    return {
      ok: true as const,
      subscription: await getEffectiveSubscription(params.userId),
      alreadyScheduled: paddleRes.value.alreadyScheduled,
      remoteCanceled: !paddleRes.value.alreadyScheduled,
    };
  }

  let remoteCanceled = false;
  if (sub.billingType === 'recurring' && sub.paymobSubscriptionId) {
    const remoteRes = await cancelPaymobRemoteSubscription(sub.paymobSubscriptionId);
    if (!remoteRes.ok) {
      return {
        ok: false as const,
        status: 502,
        error: 'Unable to cancel recurring billing. For payment issues, contact satlysupport@gmail.com.',
      };
    }
    remoteCanceled = true;
  }

  const now = new Date();
  const [updated] = await db
    .update(subscriptions)
    .set({
      autoRenew: false,
      cancelAtPeriodEnd: true,
      cancelledAt: now,
      updatedAt: now,
    })
    .where(eq(subscriptions.userId, params.userId))
    .returning();

  if (updated) {
    await recordSubscriptionHistoryEntry(db, {
      userId: params.userId,
      subscriptionId: updated.id,
      planId: updated.planId || updated.provider || 'premium',
      billingType: updated.billingType === 'recurring' ? 'recurring' : 'one_time',
      status: updated.status,
      eventType: 'cancel_scheduled',
      startsAt: updated.currentPeriodStart,
      expiresAt: updated.currentPeriodEnd,
      details: {
        provider: updated.provider,
        remoteCanceled,
        paymobSubscriptionId: updated.paymobSubscriptionId,
      },
    });
  }

  void logSecurityEvent({
    eventType: 'SUBSCRIPTION_CANCEL_SCHEDULED',
    severity: 'info',
    req: params.req,
    userId: params.userId,
    endpoint: params.endpointLabel,
    details: {
      provider: sub.provider,
      billingType: sub.billingType,
      remoteCanceled,
      currentPeriodEnd: sub.currentPeriodEnd,
    },
  });

  const effective = await getEffectiveSubscription(params.userId);
  return {
    ok: true as const,
    subscription: effective,
    alreadyScheduled: false,
    remoteCanceled,
  };
}
