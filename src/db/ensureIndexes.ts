import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pool } from './index.ts';

/**
 * Applies migrations/2026-11-29_performance_indexes.sql in the background at startup.
 * Every statement is CREATE INDEX IF NOT EXISTS, so it is a no-op once the indexes exist,
 * and a failure never blocks the server.
 */
export async function ensurePerformanceIndexes(): Promise<void> {
  try {
    const file = path.resolve(process.cwd(), 'migrations', '2026-11-29_performance_indexes.sql');
    const sqlText = await readFile(file, 'utf8');
    const statements = sqlText
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const statement of statements) {
      await pool.query(statement);
    }
    console.log(`[DB] Performance indexes ensured (${statements.length}).`);
  } catch (error) {
    console.warn('[DB] Could not ensure performance indexes (non-fatal):', error);
  }
}
