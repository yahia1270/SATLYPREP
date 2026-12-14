import { Router } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { processPaymobWebhook } from '../services/paymob.ts';

const router = Router();

const paymobWebhookLimiter = createRateLimiter({
  bucket: 'billing:paymob-webhook',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 180,
});

router.post('/paymob', paymobWebhookLimiter, async (req, res) => {
  try {
    const queryHmac = typeof req.query.hmac === 'string' ? req.query.hmac : '';
    const body =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};

    const result = await processPaymobWebhook({
      body,
      queryHmac,
      req,
      endpoint: 'POST /api/webhooks/paymob',
    });

    return res.status(result.httpStatus).json(result.body);
  } catch (error) {
    console.error('Error in POST /api/webhooks/paymob:', error);
    return res.status(500).json({ error: 'Paymob webhook processing failed.' });
  }
});

export default router;
