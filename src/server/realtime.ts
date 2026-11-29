import { createRealtime } from '@neon/realtime/server';
import { drizzleAdapter } from '@neon/realtime-drizzle';
import { getNormalizedDatabaseUrl } from '../db/index.ts';

let instance: ReturnType<typeof createRealtime> | undefined;

/** Lazily created so the server still boots when Neon Realtime is not configured. */
export function getRealtime() {
  const secret = process.env.NEON_REALTIME_SECRET;
  const databaseUrl = getNormalizedDatabaseUrl();
  if (!secret || !databaseUrl) return null;
  // Sealed queries are bound to a database name, so take it from the connection URL.
  const db = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  instance ??= createRealtime({ secret, db, adapter: drizzleAdapter() });
  return instance;
}
