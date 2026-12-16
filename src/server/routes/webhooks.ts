import express, { Router } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { processPaddleWebhook } from '../services/paddle.ts';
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

const paddleWebhookLimiter = createRateLimiter({
  bucket: 'billing:paddle-webhook',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 180,
});

// Paddle signs the exact bytes it sends, so this route reads the raw body itself (server.ts skips the
// JSON parser for it). 256kb is far above any Paddle event for a one-item transaction.
const paddleRawBody = express.raw({ type: () => true, limit: '256kb' });

router.post('/paddle', paddleWebhookLimiter, paddleRawBody, async (req, res) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const result = await processPaddleWebhook({
      rawBody,
      signatureHeader: req.get('paddle-signature'),
      req,
      endpoint: 'POST /api/webhooks/paddle',
    });
    return res.status(result.httpStatus).json(result.body);
  } catch (error) {
    console.error('Error in POST /api/webhooks/paddle:', error);
    // 500 makes Paddle retry later.
    return res.status(500).json({ error: 'Paddle webhook processing failed.' });
  }
});

export default router;
