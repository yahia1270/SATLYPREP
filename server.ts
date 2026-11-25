import express from 'express';
import path from 'path';
import * as dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import questionBankRoutes from './src/server/routes/questionBank.ts';
import rushRoutes from './src/server/routes/rush.ts';
import examsRoutes from './src/server/routes/exams.ts';
import adminRoutes from './src/server/routes/admin.ts';
import accountRoutes from './src/server/routes/account.ts';
import authRoutes from './src/server/routes/auth.ts';
import paymentsRoutes from './src/server/routes/payments.ts';
import subscriptionsRoutes from './src/server/routes/subscriptions.ts';
import webhooksRoutes from './src/server/routes/webhooks.ts';
import { studentGradesRouter } from './src/server/routes/studentGrades.ts';
import { resolveTrustProxyConfig } from './src/server/middleware/rateLimit.ts';
import { validatePaymobEnv } from './src/server/services/paymob.ts';
import {
  apiErrorHandler,
  corsPolicyMiddleware,
  csrfProtectionMiddleware,
  enforceHttpsInProduction,
  globalApiDdosLimiter,
  registerProcessErrorMonitoring,
  securityHeadersMiddleware,
  wafGuardMiddleware,
} from './src/server/middleware/serverSecurity.ts';

dotenv.config();
registerProcessErrorMonitoring();

async function startServer() {
  validatePaymobEnv({
    log: true,
    strict: process.env.PAYMOB_STRICT_ENV === 'true',
  });

  const app = express();
  const PORT = 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxyConfig());
  app.use(enforceHttpsInProduction);
  app.use(securityHeadersMiddleware);
  app.use('/api', corsPolicyMiddleware);
  app.use('/api', csrfProtectionMiddleware);
  app.use(
    ['/api/admin/questions/import', '/api/admin/questions/import-preview'],
    express.json({ limit: '50mb' })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', (req, res, next) => {
    if (
      req.path === '/health' ||
      req.path === '/desmos/calculator.js' ||
      req.path === '/webhooks/paymob' ||
      req.path === '/account/billing/paymob/callback'
    ) {
      return next();
    }
    return globalApiDdosLimiter(req, res, next);
  });
  app.use('/api', wafGuardMiddleware);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'SatlyPrep' });
  });

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/question-bank', questionBankRoutes);
  app.use('/api/rush', rushRoutes);
  app.use('/api/exams', examsRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/subscriptions', subscriptionsRoutes);
  app.use('/api/webhooks', webhooksRoutes);
  app.use('/api/student-grades', studentGradesRouter);

  // Same-origin cached Desmos API proxy so third-party blockers/redirects don't break the calculator
  let cachedDesmosJs: { body: Buffer; fetchedAt: number } | null = null;
  let pendingDesmosFetch: Promise<Buffer> | null = null;

  const DEFAULT_DESMOS_API_KEY = 'dcb31709b452b1cf9dc26972add0fda6';

  const fetchDesmosBundle = async (): Promise<Buffer> => {
    const envKey = (
      process.env.VITE_DESMOS_API_KEY ||
      process.env.DESMOS_API_KEY ||
      ''
    ).trim();
    const isValidKeyFormat = /^[a-z0-9_-]{16,}$/i.test(envKey);
    const candidateKeys = isValidKeyFormat && envKey !== DEFAULT_DESMOS_API_KEY
      ? [envKey, DEFAULT_DESMOS_API_KEY]
      : [DEFAULT_DESMOS_API_KEY];
    const versions = ['v1.12', 'v1.11', 'v1.9'];
    let lastError = 'Unable to fetch Desmos bundle';

    for (const apiKey of candidateKeys) {
      for (const version of versions) {
        try {
          const upstream = await fetch(
            `https://www.desmos.com/api/${version}/calculator.js?apiKey=${encodeURIComponent(
              apiKey
            )}`,
            {
              redirect: 'follow',
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                Accept: '*/*',
              },
            }
          );
          if (!upstream.ok) {
            lastError = `Desmos upstream HTTP ${upstream.status}`;
            continue;
          }
          const arrBuf = await upstream.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          if (buf.length > 100_000 && buf.includes('GraphingCalculator')) {
            return buf;
          }
          lastError = 'Desmos upstream returned unexpected payload';
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Desmos upstream error';
        }
      }
    }
    throw new Error(lastError);
  };

  app.get('/api/desmos/calculator.js', async (_req, res) => {
    try {
      const now = Date.now();
      const maxAgeMs = 6 * 60 * 60 * 1000;
      if (!cachedDesmosJs || now - cachedDesmosJs.fetchedAt > maxAgeMs) {
        if (!pendingDesmosFetch) {
          pendingDesmosFetch = fetchDesmosBundle().finally(() => {
            pendingDesmosFetch = null;
          });
        }
        const body = await pendingDesmosFetch;
        cachedDesmosJs = { body, fetchedAt: Date.now() };
      }

      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.send(cachedDesmosJs.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Desmos proxy failed';
      res.status(502).type('text/plain').send(`// ${msg}`);
    }
  });

  // JSON 404 for unmatched /api/* routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized API error handler (logs unexpected 5xx errors without leaking stack traces)
  app.use('/api', apiErrorHandler);

  // Vite middleware in development, static assets in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SatlyPrep server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
