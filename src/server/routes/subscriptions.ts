import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { subscriptionHistory } from '../../db/schema.ts';
import { AuthRequest, requireAuth } from '../../middleware/auth.ts';
import {
  computeSubscriptionEntitlement,
  getEffectiveSubscription,
  getUserDailyUsage,
} from '../helpers/analytics.ts';
import { cancelSubscriptionForUser } from '../helpers/billingService.ts';
import { createAuditedRateLimiter } from '../helpers/securityAudit.ts';

const router = Router();

const subscriptionActionLimiter = createAuditedRateLimiter({
  bucket: 'billing:action',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 40,
});

router.get('/me', requireAuth, subscriptionActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const subscription = await getEffectiveSubscription(userId);
    const { isPremium, inGracePeriod } = computeSubscriptionEntitlement(subscription);
    const usage = await getUserDailyUsage(userId);

    return res.json({
      subscription,
      isPremium,
      inGracePeriod,
      usage,
    });
  } catch (error) {
    console.error('Error in GET /api/subscriptions/me:', error);
    return res.status(500).json({ error: 'Failed to load subscription status.' });
  }
});

router.post('/cancel', requireAuth, subscriptionActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const result = await cancelSubscriptionForUser({
      userId,
      req,
      endpointLabel: 'POST /api/subscriptions/cancel',
    });

    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    return res.json({
      subscription: result.subscription,
      alreadyScheduled: result.alreadyScheduled,
      remoteCanceled: result.remoteCanceled,
    });
  } catch (error) {
    console.error('Error in POST /api/subscriptions/cancel:', error);
    return res.status(500).json({ error: 'Failed to cancel subscription.' });
  }
});

router.get('/history', requireAuth, subscriptionActionLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const history = await db
      .select({
        id: subscriptionHistory.id,
        subscriptionId: subscriptionHistory.subscriptionId,
        paymentId: subscriptionHistory.paymentId,
        planId: subscriptionHistory.planId,
        billingType: subscriptionHistory.billingType,
        status: subscriptionHistory.status,
        eventType: subscriptionHistory.eventType,
        startsAt: subscriptionHistory.startsAt,
        expiresAt: subscriptionHistory.expiresAt,
        detailsJson: subscriptionHistory.detailsJson,
        createdAt: subscriptionHistory.createdAt,
      })
      .from(subscriptionHistory)
      .where(eq(subscriptionHistory.userId, userId))
      .orderBy(desc(subscriptionHistory.createdAt), desc(subscriptionHistory.id))
      .limit(100);

    return res.json({ history });
  } catch (error) {
    console.error('Error in GET /api/subscriptions/history:', error);
    return res.status(500).json({ error: 'Failed to load subscription history.' });
  }
});

export default router;
