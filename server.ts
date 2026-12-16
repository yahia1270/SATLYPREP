// Must be the first import: ES imports are hoisted, so src/db/index.ts (which builds the Postgres
// pool at import time) and the Paymob/Firebase modules would otherwise read process.env before
// dotenv.config() had run, and every .env value (SQL_*, PAYMOB_*, ADMIN_*) would be ignored.
import './src/server/loadEnv.ts';
import express from 'express';
import compression from 'compression';
import path from 'path';
import { createProtectedFileGuard, mountProductionFrontend } from './src/server/frontend.ts';
import { buildHealthPayload } from './src/server/health.ts';
import { createSeoRouter } from './src/server/seo.ts';
import questionBankRoutes from './src/server/routes/questionBank.ts';
import rushRoutes from './src/server/routes/rush.ts';
import examsRoutes from './src/server/routes/exams.ts';
import adminRoutes from './src/server/routes/admin.ts';
import accountRoutes from './src/server/routes/account.ts';
import authRoutes from './src/server/routes/auth.ts';
import paymentsRoutes from './src/server/routes/payments.ts';
import subscriptionsRoutes from './src/server/routes/subscriptions.ts';
import webhooksRoutes from './src/server/routes/webhooks.ts';
import realtimeRoutes from './src/server/routes/realtime.ts';
import { studentGradesRouter } from './src/server/routes/studentGrades.ts';
import vocabRoutes from './src/server/routes/vocab.ts';
import { resolveTrustProxyConfig } from './src/server/middleware/rateLimit.ts';
import { createCspReportRouter } from './src/server/middleware/contentSecurityPolicy.ts';
import { createHiddenTabGuard } from './src/server/middleware/hiddenTabGuard.ts';
import { getHiddenTabs } from './src/server/helpers/uiSettings.ts';
import { validatePaymobEnv } from './src/server/services/paymob.ts';
import { logPaddleConfigStatus } from './src/server/services/paddle.ts';
import { initTwoFactorKey } from './src/server/helpers/totp.ts';
import { isTurnstileConfigured } from './src/server/helpers/turnstile.ts';
import { describeAdminGateConfig, ensureAdminGateConfigured } from './src/server/helpers/adminGateConfig.ts';
import { getDatabaseConnectionInfo, pool } from './src/db/index.ts';
import { ensurePerformanceIndexes } from './src/db/ensureIndexes.ts';
import { ensureSchemaColumns } from './src/db/ensureSchema.ts';
import { scheduleDataRetentionCleanup } from './src/server/helpers/dataRetention.ts';
import { ensureUserEmailUniqueIndex } from './src/db/emailUniqueness.ts';
import { redactUrlForLog } from './src/server/helpers/logRedaction.ts';
import {
  apiErrorHandler,
  corsPolicyMiddleware,
  csrfProtectionMiddleware,
  enforceHttpsInProduction,
  globalApiDdosLimiter,
  registerProcessErrorMonitoring,
  securityHeadersMiddleware,
  apiNoStoreMiddleware,
  wafGuardMiddleware,
} from './src/server/middleware/serverSecurity.ts';

registerProcessErrorMonitoring();

async function startServer() {
  const dbInfo = getDatabaseConnectionInfo();
  if (dbInfo.configured) {
    console.log(
      `[DB] Active database: ${dbInfo.provider.toUpperCase()} (host=${dbInfo.host}, db=${dbInfo.database}, pooled=${dbInfo.pooled})`
    );
    await ensureSchemaColumns();
    // Deletes records older than the retention periods stated in the Privacy Policy.
    scheduleDataRetentionCleanup();
    // Admin access code: never a built-in default. If missing (or still the old public default),
    // admin unlocks are refused while the rest of the site keeps working.
    try {
      for (const line of describeAdminGateConfig(await ensureAdminGateConfigured())) {
        console[line.level](line.message);
      }
    } catch (err) {
      console.error('[SECURITY] Could not verify administrator access code configuration:', err);
    }
    // One account per email (unique index on lower(email)); only built when data has no duplicates.
    try {
      const emailIndex = await ensureUserEmailUniqueIndex();
      if (!emailIndex.indexPresent) {
        console.error(
          `[SECURITY] ${emailIndex.duplicateGroups} group(s) of accounts share an email address, so the unique email index was not created. Run "npx tsx scripts/audit-duplicate-emails.ts" and resolve them.`
        );
      } else if (emailIndex.created) {
        console.log('[SECURITY] Unique email index created (users_email_lower_unique_idx).');
      }
    } catch (err) {
      console.error('[SECURITY] Could not verify the unique email index:', err);
    }
  } else {
    console.error(
      '[DB] ERROR: DATABASE_URL is not set. Add your Neon PostgreSQL connection string as DATABASE_URL in AI Studio Secrets so all live and dev writes go to Neon.'
    );
  }

  if (dbInfo.configured) void ensurePerformanceIndexes();
  if (dbInfo.configured) {
    // Latency probe: each API call makes several sequential DB round trips, so a high number
    // here (server and database in different regions, or a sleeping Neon compute) explains slow saves.
    void (async () => {
      try {
        const samples: number[] = [];
        for (let i = 0; i < 4; i++) {
          const t0 = performance.now();
          await pool.query('SELECT 1');
          samples.push(Math.round(performance.now() - t0));
        }
        console.log(
          `[DB] Round-trip latency (ms): first=${samples[0]} (cold), then ${samples.slice(1).join(', ')}.` +
            ` Warm values above ~50ms mean the database is far from this server.`
        );
      } catch (err) {
        console.error('[DB] Latency probe failed:', err);
      }
    })();
  }
  await initTwoFactorKey();
  if (process.env.NODE_ENV === 'production' && !isTurnstileConfigured()) {
    console.warn(
      '[SECURITY] Cloudflare Turnstile is not configured (VITE_TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY): sign-in and sign-up bot checks are skipped. Rate limits and auth tickets still apply.'
    );
  }
  validatePaymobEnv({
    log: true,
    strict: process.env.PAYMOB_STRICT_ENV === 'true',
  });
  logPaddleConfigStatus();

  if (dbInfo.provider === 'neon' && !dbInfo.pooled) {
    console.warn(
      `[DB] DATABASE_URL points at a non-pooled Neon host (${dbInfo.host}). Use the "-pooler" connection string to avoid slow connection setup under load.`
    );
  }

  const app = express();
  const PORT = 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxyConfig());
  app.use(compression());
  app.use(enforceHttpsInProduction);
  app.use(securityHeadersMiddleware);
  // Timing: visible as "Server-Timing" in the browser's Network tab; slow calls are also logged.
  app.use('/api', (req, res, next) => {
    const start = performance.now();
    const originalWriteHead = res.writeHead.bind(res);
    res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
      if (!res.headersSent) {
        res.setHeader('Server-Timing', `app;dur=${(performance.now() - start).toFixed(0)}`);
      }
      return originalWriteHead(...args);
    }) as typeof res.writeHead;
    res.on('finish', () => {
      const ms = performance.now() - start;
      if (ms > 800) console.warn(`[SLOW] ${req.method} ${redactUrlForLog(req.originalUrl)} ${res.statusCode} ${ms.toFixed(0)}ms`);
    });
    next();
  });
  app.use('/api', apiNoStoreMiddleware);
  app.use('/api', corsPolicyMiddleware);
  app.use('/api', csrfProtectionMiddleware);
  // Rate limit before any body is read, so oversized or repeated bodies are counted and refused
  // without being parsed first.
  app.use('/api', (req, res, next) => {
    if (
      req.path === '/health' ||
      req.path === '/webhooks/paymob' ||
      req.path === '/webhooks/paddle' ||
      req.path === '/account/billing/paymob/callback'
    ) {
      return next();
    }
    return globalApiDdosLimiter(req, res, next);
  });
  // The two question-import routes take bodies up to 50mb. That parser is mounted inside the admin
  // router, after requireAuth/requireAdmin, so a signed-out caller can't make the server read 50mb.
  const largeBodyAdminPaths = new Set(['/api/admin/questions/import', '/api/admin/questions/import-preview']);
  // The Paddle webhook checks its signature over the raw body, so its route reads the body itself.
  const rawBodyPaths = new Set(['/api/webhooks/paddle']);
  const defaultJsonParser = express.json({ limit: '5mb' });
  app.use((req, res, next) =>
    largeBodyAdminPaths.has(req.path) || rawBodyPaths.has(req.path) ? next() : defaultJsonParser(req, res, next)
  );
  app.use('/api', wafGuardMiddleware);
  // Browsers post Content Security Policy violation reports here (logged as CSP_VIOLATION).
  app.use(createCspReportRouter());

  // Health check
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildHealthPayload());
  });

  app.use('/api', (_req, res, next) => {
    if (!getDatabaseConnectionInfo().configured) {
      return res.status(503).json({
        error:
          'Neon database is not configured yet. Add DATABASE_URL to AI Studio Secrets and redeploy so live updates write to Neon.',
      });
    }
    next();
  });

  // Tabs an administrator hid in Admin are refused on the server too, not only in the browser.
  app.use('/api', createHiddenTabGuard({ getHiddenTabs }));

  // API Routes
  app.use('/api/realtime', realtimeRoutes);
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
  app.use('/api/vocab', vocabRoutes);

  // JSON 404 for unmatched /api/* routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized API error handler (logs unexpected 5xx errors without leaking stack traces)
  app.use('/api', apiErrorHandler);

  // robots.txt and sitemap.xml, with absolute links built from SITE_URL (docs/SEO.md).
  app.use(createSeoRouter());

  // Vite dev server ONLY for `npm run dev` (see resolveServerMode); built assets otherwise.
  if (process.env.NODE_ENV === 'development') {
    // Even in dev, never let Vite serve CSVs, server source, env/config files or internal data.
    app.use(createProtectedFileGuard('development'));
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    mountProductionFrontend(app, path.resolve(process.cwd(), 'dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SatlyPrep server running on http://0.0.0.0:${PORT} (mode=${process.env.NODE_ENV})`);
  });
}

startServer();
