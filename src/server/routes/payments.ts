import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { payments } from '../../db/schema.ts';
import { AuthRequest, requireAuth, requireVerifiedEmail } from '../../middleware/auth.ts';
import { computeSubscriptionEntitlement, getEffectiveSubscription } from '../helpers/analytics.ts';
import { createPaymentCheckoutForUser } from '../helpers/billingService.ts';
import { isAdminUser, parsePositiveIntId } from '../helpers/dbPermissions.ts';
import { createAuditedRateLimiter } from '../helpers/securityAudit.ts';
import { createPaddleCheckoutForUser, isPaddlePayment, reconcilePaymentWithPaddle } from '../services/paddle.ts';
import { reconcilePaymentWithPaymob } from '../services/paymob.ts';
import { checkImmediateAccessConsent } from '../helpers/checkoutConsent.ts';
import { getPaddleConfig } from '../services/paddleConfig.ts';
import {
  cancelPaddleSubscriptionForUser,
  createPaddlePortalLinkForUser,
  createPaddleSubscriptionCheckoutForUser,
  resumePaddleSubscriptionForUser,
} from '../services/paddleSubscriptions.ts';
import { getClientIp } from '../middleware/rateLimit.ts';
import { ensureDeviceId, hashDeviceId } from '../helpers/deviceId.ts';

const router = Router();

const checkoutLimiter = createAuditedRateLimiter({
  bucket: 'billing:checkout',
  windowMs: 5 * 60_000,
  maxAttempts: 15,
  message: 'Too many checkout attempts. Please wait a few minutes before trying again.',
});

const statusLimiter = createAuditedRateLimiter({
  bucket: 'billing:action',
  shared: false, // runs on (almost) every request: this instance's own counters only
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
    // 'paymob' (EGP, Egypt; the default) or 'paddle' (USD card checkout for everyone else).
    provider: z.enum(['paymob', 'paddle']).optional(),
    immediateAccessConsent: z.boolean().optional(),
  })
  .strict();

router.post('/create', requireAuth, requireVerifiedEmail, checkoutLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = createPaymentSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid payment creation request.' });
    }

    const planId = parsed.data.planId || parsed.data.planKey || '1m';
    const user = req.dbUser!;

    // Both checkouts need the buyer's request for immediate access (cancellation step).
    const consent = checkImmediateAccessConsent(parsed.data.immediateAccessConsent);
    if (!consent.ok) {
      return res.status(consent.status).json({ error: consent.error, code: consent.code });
    }

    if (parsed.data.provider === 'paddle' && getPaddleConfig().mode === 'subscription') {
      // USD checkout sells the auto-renewing plans (1, 3, 6 or 12 months).
      const sub = await createPaddleSubscriptionCheckoutForUser({
        req,
        user: { id: user.id, email: user.email },
        planId,
        discountCode: parsed.data.discountCode,
        immediateAccessConsentAt: consent.consentAt,
        ipAddress: getClientIp(req),
        deviceIdHash: hashDeviceId(ensureDeviceId(req, res)),
        endpointLabel: 'POST /api/payments/create',
      });
      if (!sub.ok) {
        return res.status(sub.status).json({ error: sub.error, ...(sub.code ? { code: sub.code } : {}) });
      }
      return res.status(201).json({
        provider: 'paddle',
        paymentId: sub.paymentId,
        specialReference: sub.specialReference,
        paddleTransactionId: sub.transactionId,
        billingType: 'recurring',
        planId: sub.planId,
        amountCents: sub.amountCents,
        currency: sub.currency,
        trialDays: sub.trialDays,
      });
    }

    if (parsed.data.provider === 'paddle') {
      if (parsed.data.billingType === 'recurring') {
        return res.status(400).json({
          error: 'Recurring subscriptions are currently disabled. Please select a one-time pass.',
          code: 'RECURRING_DISABLED',
        });
      }
      const paddle = await createPaddleCheckoutForUser({
        req,
        user: { id: user.id, email: user.email, displayName: user.displayName },
        planId,
        discountCode: parsed.data.discountCode,
        immediateAccessConsentAt: consent.consentAt,
        endpointLabel: 'POST /api/payments/create',
      });
      if (!paddle.ok) {
        return res.status(paddle.status).json({ error: paddle.error, ...(paddle.code ? { code: paddle.code } : {}) });
      }
      return res.status(201).json({
        provider: 'paddle',
        paymentId: paddle.paymentId,
        specialReference: paddle.specialReference,
        paddleTransactionId: paddle.transactionId,
        billingType: 'one_time',
        planId: paddle.planId,
        amountCents: paddle.amountCents,
        currency: paddle.currency,
      });
    }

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
      immediateAccessConsentAt: consent.consentAt,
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
    return res.status(500).json({ error: 'Failed to start checkout. For payment issues, contact satlysupport@gmail.com.' });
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

    // If pending for more than 15 seconds, attempt silent background reconciliation with the
    // provider that took the payment (Paymob, or Paddle for USD checkouts).
    if (payment.status === 'pending' && Date.now() - new Date(payment.createdAt).getTime() > 15_000) {
      try {
        const recon = isPaddlePayment(payment)
          ? await reconcilePaymentWithPaddle(paymentId, req)
          : await reconcilePaymentWithPaymob(paymentId, req);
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

    // Reconciliation must only ever happen through the verified provider flow (Paymob, or Paddle's
    // authenticated API for USD checkouts).
    // (No sandbox/simulate shortcut: that path previously let any user self-activate Premium.)
    if (isPaddlePayment(payment)) {
      const paddleRecon = await reconcilePaymentWithPaddle(paymentId, req);
      const paddleSub = await getEffectiveSubscription(payment.userId!);
      const paddleEnt = computeSubscriptionEntitlement(paddleSub);
      return res.json({
        ok: true,
        status: paddleRecon.status,
        source: paddleRecon.source,
        message:
          paddleRecon.status === 'succeeded'
            ? 'Payment confirmed.'
            : 'Payment is pending confirmation. For payment issues, contact satlysupport@gmail.com.',
        payment: paddleRecon.payment,
        subscription: paddleSub,
        isPremium: paddleEnt.isPremium,
        inGracePeriod: paddleEnt.inGracePeriod,
      });
    }
    const recon = await reconcilePaymentWithPaymob(paymentId, req);
    payment = recon.payment;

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

// Auto-renewing Paddle plans: stop renewing, keep renewing, or open Paddle's billing portal.
router.post('/paddle/cancel', requireAuth, statusLimiter, async (req: AuthRequest, res) => {
  try {
    const result = await cancelPaddleSubscriptionForUser(req.dbUser!.id);
    if (!result.ok) return res.status(result.status).json({ error: result.error, ...(result.code ? { code: result.code } : {}) });
    const subscription = await getEffectiveSubscription(req.dbUser!.id);
    return res.json({ subscription, alreadyScheduled: result.value.alreadyScheduled });
  } catch (error) {
    console.error('Error in POST /api/payments/paddle/cancel:', error);
    return res.status(500).json({ error: 'Failed to cancel the plan.' });
  }
});

router.post('/paddle/resume', requireAuth, statusLimiter, async (req: AuthRequest, res) => {
  try {
    const result = await resumePaddleSubscriptionForUser(req.dbUser!.id);
    if (!result.ok) return res.status(result.status).json({ error: result.error, ...(result.code ? { code: result.code } : {}) });
    const subscription = await getEffectiveSubscription(req.dbUser!.id);
    return res.json({ subscription, resumed: result.value.resumed });
  } catch (error) {
    console.error('Error in POST /api/payments/paddle/resume:', error);
    return res.status(500).json({ error: 'Failed to keep the plan.' });
  }
});

router.post('/paddle/portal', requireAuth, statusLimiter, async (req: AuthRequest, res) => {
  try {
    const result = await createPaddlePortalLinkForUser(req.dbUser!.id);
    if (!result.ok) return res.status(result.status).json({ error: result.error, ...(result.code ? { code: result.code } : {}) });
    return res.json({ url: result.value.url });
  } catch (error) {
    console.error('Error in POST /api/payments/paddle/portal:', error);
    return res.status(500).json({ error: 'Failed to open billing management.' });
  }
});

export default router;
