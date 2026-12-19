import express, { Router } from 'express';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { getClientIp } from '../middleware/rateLimit.ts';
import { logSecurityEvent } from '../helpers/securityAudit.ts';
import { processPaddleWebhook } from '../services/paddle.ts';
import { getPaddleConfig } from '../services/paddleConfig.ts';
import { checkPaddleWebhookIp } from '../services/paddleWebhookIps.ts';

const router = Router();

const paddleWebhookLimiter = createRateLimiter({
  bucket: 'billing:paddle-webhook',
  shared: false, // runs on (almost) every request: this instance's own counters only
  windowMs: 60_000,
  maxAttempts: 180,
});

// Paddle signs the exact bytes it sends, so this route reads the raw body itself (server.ts skips the
// JSON parser for it). 256kb is far above any Paddle event for a one-item transaction.
const paddleRawBody = express.raw({ type: () => true, limit: '256kb' });

/**
 * Only Paddle's published webhook IPs may deliver (fetched from Paddle's /ips endpoint for the
 * configured environment, see paddleWebhookIps.ts). Everything else is refused before the body is
 * read. The signature is still checked afterwards: the IP check is an extra layer, not a substitute.
 */
const paddleIpAllowlist: express.RequestHandler = async (req, res, next) => {
  const cfg = getPaddleConfig();
  // Paddle not set up: processPaddleWebhook answers 404 as if the route did not exist.
  if (!cfg.webhookSecret || !cfg.environment) return next();
  const ip = getClientIp(req);
  const result = await checkPaddleWebhookIp(cfg.environment, ip).catch(() => 'unavailable' as const);
  if (result === 'allowed') return next();
  if (result === 'unavailable') {
    // Paddle retries non-2xx deliveries, so refusing now loses nothing.
    return res.status(503).json({ error: 'Webhook temporarily unavailable.' });
  }
  void logSecurityEvent({
    eventType: 'PAYMENT_WEBHOOK_IP_REJECTED',
    severity: 'alert',
    req,
    endpoint: 'POST /api/webhooks/paddle',
    details: { provider: 'paddle' },
  });
  return res.status(403).json({ error: 'Forbidden.' });
};

router.post('/paddle', paddleWebhookLimiter, paddleIpAllowlist, paddleRawBody, async (req, res) => {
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
