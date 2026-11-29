import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const UNCONFIGURED_DB_ERROR =
  'Neon database is not configured: set DATABASE_URL in AI Studio Secrets (refusing to fall back to Cloud SQL).';

function sanitizeEnvUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return null;
    }
    return cleaned;
  } catch {
    return null;
  }
}

export function getNormalizedDatabaseUrl(): string | null {
  return (
    sanitizeEnvUrl(process.env.DATABASE_URL) ??
    sanitizeEnvUrl(process.env.DATABASE_URL_UNPOOLED)
  );
}

export interface DatabaseConnectionInfo {
  configured: boolean;
  provider: 'neon' | 'postgres' | 'legacy_cloudsql' | 'unconfigured';
  host: string | null;
  database: string | null;
  pooled: boolean;
}

export function getDatabaseConnectionInfo(): DatabaseConnectionInfo {
  const urlStr = getNormalizedDatabaseUrl();
  if (urlStr) {
    const parsed = new URL(urlStr);
    const host = parsed.hostname || null;
    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')) || null;
    const isNeon = Boolean(host && host.endsWith('.neon.tech'));
    const pooled = Boolean(host && host.includes('-pooler.'));
    return {
      configured: true,
      provider: isNeon ? 'neon' : 'postgres',
      host,
      database,
      pooled,
    };
  }

  if (process.env.ALLOW_LEGACY_CLOUDSQL_FALLBACK === 'true' && process.env.SQL_HOST) {
    return {
      configured: true,
      provider: 'legacy_cloudsql',
      host: process.env.SQL_HOST || null,
      database: process.env.SQL_DB_NAME || null,
      pooled: false,
    };
  }

  return {
    configured: false,
    provider: 'unconfigured',
    host: null,
    database: null,
    pooled: false,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = getNormalizedDatabaseUrl();

    if (databaseUrl) {
      const parsed = new URL(databaseUrl);
      const poolConfig: PoolConfig = {
        connectionString: databaseUrl,
        // Neon's pooler (pgbouncer) multiplexes these, so a larger local pool is cheap and
        // keeps parallel queries from queueing. keepAlive stops idle sockets from being dropped,
        // which otherwise costs a fresh TLS handshake on the next request.
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 15000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
      };
      if (parsed.hostname.endsWith('.neon.tech') && !parsed.searchParams.has('sslmode')) {
        poolConfig.ssl = { rejectUnauthorized: true };
      }
      global._postgresPool = new Pool(poolConfig);
    } else if (process.env.ALLOW_LEGACY_CLOUDSQL_FALLBACK === 'true' && process.env.SQL_HOST) {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    } else {
      console.error(`[DB] ${UNCONFIGURED_DB_ERROR}`);
      const unconfiguredPool = new Pool({ max: 1 });
      unconfiguredPool.query = (() =>
        Promise.reject(new Error(UNCONFIGURED_DB_ERROR))) as typeof unconfiguredPool.query;
      unconfiguredPool.connect = (() =>
        Promise.reject(new Error(UNCONFIGURED_DB_ERROR))) as typeof unconfiguredPool.connect;
      global._postgresPool = unconfiguredPool;
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });
