import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { payments, subscriptions } from '../../db/schema.ts';
import { AuthRequest, requireAuth } from '../../middleware/auth.ts';
import { computeSubscriptionEntitlement, getEffectiveSubscription } from '../helpers/analytics.ts';
import { createPaymentCheckoutForUser } from '../helpers/billingService.ts';
import { resolveSubscriptionPlan } from '../../lib/subscriptionPlans.ts';
import { isAdminUser, parsePositiveIntId } from '../helpers/dbPermissions.ts';
import { createAuditedRateLimiter } from '../helpers/securityAudit.ts';
import { reconcilePaymentWithPaymob, recordSubscriptionHistoryEntry } from '../services/paymob.ts';

const router = Router();

const checkoutLimiter = createAuditedRateLimiter({
  bucket: 'billing:checkout',
  windowMs: 5 * 60_000,
  maxAttempts: 15,
  message: 'Too many checkout attempts. Please wait a few minutes before trying again.',
});

const statusLimiter = createAuditedRateLimiter({
  bucket: 'billing:action',
  windowMs: 60_000,
  maxAttempts: 60,
});

const createPaymentSchema = z
  .object({
    planId: z.string().trim().min(1).max(40).optional(),
    planKey: z.string().trim().min(1).max(40).optional(),
    billingType: z.enum(['one_time', 'recurring']).optional(),
    discountCode: z.string().trim().max(40).optional(),
    idempotencyKey: z.string().trim().max(100).optional(),
  })
  .strict();

router.post('/create', requireAuth, checkoutLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = createPaymentSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid payment creation request.' });
    }

    const planId = parsed.data.planId || parsed.data.planKey || '1m';
    const user = req.dbUser!;

    const result = await createPaymentCheckoutForUser({
      req,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
      planId,
      billingType: parsed.data.billingType,
      discountCode: parsed.data.discountCode,
      idempotencyKey: parsed.data.idempotencyKey,
      endpointLabel: 'POST /api/payments/create',
    });

    if (!result.ok) {
      return res.status(result.status).json({
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
      });
    }

    if (result.activatedDirectly) {
      return res.json({
        activatedDirectly: true,
        message: result.message,
        paymentId: result.paymentId,
      });
    }

    return res.status(201).json({
      paymentId: result.paymentId,
      specialReference: result.specialReference,
      checkoutUrl: result.checkoutUrl,
      billingType: result.billingType,
      planId: result.planId,
      amountCents: result.amountCents,
      currency: result.currency,
    });
  } catch (error) {
    console.error('Error in POST /api/payments/create:', error);
    return res.status(500).json({ error: 'Failed to create Paymob checkout session.' });
  }
});

router.get('/history', requireAuth, statusLimiter, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rows = await db
      .select({
        id: payments.id,
        planId: payments.planId,
        billingType: payments.billingType,
        amountCents: payments.amountCents,
        currency: payments.currency,
        status: payments.status,
        paymentMethod: payments.paymentMethod,
        description: payments.description,
        externalInvoiceId: payments.externalInvoiceId,
        paymobOrderId: payments.paymobOrderId,
        paymobTransactionId: payments.paymobTransactionId,
        paymobSubscriptionId: payments.paymobSubscriptionId,
        specialReference: payments.specialReference,
        paidAt: payments.paidAt,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.userId, userId))
      .orderBy(desc(payments.createdAt), desc(payments.id))
      .limit(100);

    return res.json({ payments: rows });
  } catch (error) {
    console.error('Error in GET /api/payments/history:', error);
    return res.status(500).json({ error: 'Failed to load payment history.' });
  }
});

router.get('/:id/status', requireAuth, statusLimiter, async (req: AuthRequest, res) => {
  try {
    const paymentId = parsePositiveIntId(req.params.id);
    if (!paymentId) {
      return res.status(400).json({ error: 'Invalid payment ID.' });
    }

    const userId = req.dbUser!.id;
    let [payment] = await db
      .select({
        id: payments.id,
        planId: payments.planId,
        billingType: payments.billingType,
        amountCents: payments.amountCents,
        currency: payments.currency,
        status: payments.status,
        paymentMethod: payments.paymentMethod,
        description: payments.description,
        externalInvoiceId: payments.externalInvoiceId,
        paymobOrderId: payments.paymobOrderId,
        paymobTransactionId: payments.paymobTransactionId,
        paymobSubscriptionId: payments.paymobSubscriptionId,
        specialReference: payments.specialReference,
        paidAt: payments.paidAt,
        createdAt: payments.createdAt,
        updatedAt: payments.updatedAt,
      })
      .from(payments)
      .where(and(eq(payments.id, paymentId), eq(payments.userId, userId)))
      .limit(1);

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found.' });
    }

    // If pending for more than 15 seconds, attempt silent background reconciliation with Paymob
    if (payment.status === 'pending' && Date.now() - new Date(payment.createdAt).getTime() > 15_000) {
      try {
        const recon = await reconcilePaymentWithPaymob(paymentId, req);
        if (recon.status !== 'pending') {
          payment = {
            ...payment,
            status: recon.payment.status,
            paidAt: recon.payment.paidAt,
            paymobTransactionId: recon.payment.paymobTransactionId,
            paymobOrderId: recon.payment.paymobOrderId,
            updatedAt: recon.payment.updatedAt,
          };
        }
      } catch (reconErr) {
        // Non-fatal: continue returning latest local status
      }
    }

    const subscription = await getEffectiveSubscription(userId);
    const { isPremium, inGracePeriod } = computeSubscriptionEntitlement(subscription);

    return res.json({
      payment,
      subscription,
      isPremium,
      inGracePeriod,
    });
  } catch (error) {
    console.error('Error in GET /api/payments/:id/status:', error);
    return res.status(500).json({ error: 'Failed to load payment status.' });
  }
});

router.post('/:id/reconcile', requireAuth, statusLimiter, async (req: AuthRequest, res) => {
  try {
    const paymentId = parsePositiveIntId(req.params.id);
    if (!paymentId) {
      return res.status(400).json({ error: 'Invalid payment ID.' });
    }

    const userId = req.dbUser!.id;
    let [payment] = await db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1);

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found.' });
    }

    if (
      payment.userId !== userId &&
      !isAdminUser(req.dbUser!, req.twoFactorVerified, req.adminGateVerified)
    ) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    if (payment.userId === null) {
      return res.status(410).json({ error: 'This payment belongs to a deleted account.' });
    }

    const forceSimulate = req.query.simulate === 'true' || req.body?.simulate === true;
    let recon;

    if (forceSimulate || payment.externalInvoiceId?.startsWith('sim_') || payment.paymobIntentionId?.startsWith('sim_')) {
      const now = new Date();
      const resolvedPlan = resolveSubscriptionPlan(payment.planId || '1m', now, undefined, payment.billingType as any);
      const periodEnd = resolvedPlan && resolvedPlan.kind === 'exam' && resolvedPlan.examDate
        ? resolvedPlan.expiresAt
        : new Date(now.getTime() + (resolvedPlan?.durationDays || 30) * 24 * 60 * 60 * 1000);

      await db.transaction(async (tx) => {
        await tx
          .update(payments)
          .set({ status: 'succeeded', paidAt: now, paymentMethod: 'sandbox', updatedAt: now })
          .where(eq(payments.id, payment.id));

        const [sub] = await tx
          .insert(subscriptions)
          .values({
            userId: payment.userId!,
            plan: 'premium',
            planId: payment.planId || '1m',
            billingType: payment.billingType,
            status: 'active',
            provider: 'sandbox',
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
              planId: payment.planId || '1m',
              billingType: payment.billingType,
              status: 'active',
              provider: 'sandbox',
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

        if (sub) {
          await recordSubscriptionHistoryEntry(tx, {
            userId: payment.userId!,
            subscriptionId: sub.id,
            paymentId: payment.id,
            planId: payment.planId || '1m',
            billingType: payment.billingType as any,
            status: 'active',
            eventType: 'sandbox_activated',
            startsAt: now,
            expiresAt: periodEnd,
            details: { simulated: true },
          });
        }
      });

      const [updatedPayment] = await db.select().from(payments).where(eq(payments.id, payment.id)).limit(1);
      payment = updatedPayment || payment;
      recon = {
        ok: true,
        status: 'succeeded',
        source: 'sandbox' as const,
        message: 'Payment successfully simulated in Sandbox Test Mode.',
        payment,
      };
    } else {
      recon = await reconcilePaymentWithPaymob(paymentId, req);
      payment = recon.payment;
    }

    const subscription = await getEffectiveSubscription(payment.userId!);
    const { isPremium, inGracePeriod } = computeSubscriptionEntitlement(subscription);

    return res.json({
      ok: recon.ok,
      status: recon.status,
      source: recon.source,
      message: recon.message,
      payment,
      subscription,
      isPremium,
      inGracePeriod,
    });
  } catch (error) {
    console.error('Error in POST /api/payments/:id/reconcile:', error);
    return res.status(500).json({ error: 'Failed to reconcile payment.' });
  }
});

export default router;
