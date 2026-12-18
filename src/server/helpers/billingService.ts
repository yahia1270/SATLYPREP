import type { Request } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { subscriptions } from '../../db/schema.ts';
import { getEffectiveSubscription } from './analytics.ts';
import { logSecurityEvent } from './securityAudit.ts';
import { recordSubscriptionHistoryEntry } from '../services/paymentActivation.ts';

/**
 * Cancelling a student's plan. New plans are sold only through Paddle (see
 * services/paddleSubscriptions.ts); the Paymob checkout that used to live here was removed.
 */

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

  // Nothing renews outside Paddle (old Paymob passes are one-time), so this only stops the
  // local auto-renew flag.
  const remoteCanceled = false;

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
