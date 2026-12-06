import { getDatabaseConnectionInfo } from '../db/index.ts';

/**
 * Public body of GET /api/health. Deliberately minimal: whether the app is up and whether a
 * database is configured. No hostnames, database names, providers or pooling details (final audit
 * F-05): those are visible in the server's own startup log for operators.
 */
export function buildHealthPayload(
  info: { configured: boolean } = getDatabaseConnectionInfo()
): { status: 'ok' | 'degraded'; app: 'SatlyPrep' } {
  return { status: info.configured ? 'ok' : 'degraded', app: 'SatlyPrep' };
}
