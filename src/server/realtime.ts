import { createRealtime } from '@neon/realtime/server';
import { drizzleAdapter } from '@neon/realtime-drizzle';

let instance: ReturnType<typeof createRealtime> | undefined;

/** Lazily created so the server still boots when Neon Realtime is not configured. */
export function getRealtime() {
  const secret = process.env.NEON_REALTIME_SECRET;
  if (!secret) return null;
  instance ??= createRealtime({ secret, db: 'neondb', adapter: drizzleAdapter() });
  return instance;
}
