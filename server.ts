// Must be the first import: ES imports are hoisted, so src/db/index.ts (which builds the Postgres
// pool at import time) and the Paymob/Firebase modules would otherwise read process.env before
// dotenv.config() had run, and every .env value (SQL_*, PAYMOB_*, ADMIN_*) would be ignored.
import 'dotenv/config';
import express from 'express';
import path from 'path';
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
import { initTwoFactorKey } from './src/server/helpers/totp.ts';
<<<<<<< Updated upstream
import { migrateToNeonOnce } from './src/server/migrateToNeon.ts';
=======
import { migrateToNeonOnce } from './src/server/migrateToNeon.ts'; // TEMPORARY
>>>>>>> Stashed changes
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

registerProcessErrorMonitoring();

async function startServer() {
  await initTwoFactorKey();
<<<<<<< Updated upstream
  await migrateToNeonOnce();
=======
  await migrateToNeonOnce(); // TEMPORARY: no-op unless NEON_MIGRATION_URL is set
>>>>>>> Stashed changes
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
