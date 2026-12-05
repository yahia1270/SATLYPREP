import { sql } from 'drizzle-orm';
import { db } from './index.ts';

/**
 * One SatlyPrep account per normalized (lower-case) email, enforced by a unique index.
 *
 * Production may already contain duplicates created before this rule existed, so the index is
 * only created when there are none. Otherwise startup reports how many duplicate groups exist
 * (user ids only, never addresses) and the app keeps running; an operator merges/removes the
 * duplicates (scripts/audit-duplicate-emails.ts) and the index is created on the next start.
 */
export const USER_EMAIL_UNIQUE_INDEX = 'users_email_lower_unique_idx';

export async function findDuplicateEmailGroups(): Promise<{
  groups: number;
  accounts: number;
  userIdGroups: number[][];
}> {
  const result = await db.execute(sql`
    SELECT array_agg(id ORDER BY id) AS ids
    FROM users
    GROUP BY lower(email)
    HAVING count(*) > 1
    ORDER BY min(id)
  `);
  const userIdGroups = (result.rows as Array<{ ids: unknown }>).map((r) =>
    (Array.isArray(r.ids) ? r.ids : String(r.ids).replace(/[{}]/g, '').split(',')).map(Number)
  );
  return {
    groups: userIdGroups.length,
    accounts: userIdGroups.reduce((n, g) => n + g.length, 0),
    userIdGroups,
  };
}

async function indexIsPresentAndValid(): Promise<boolean> {
  const result = await db.execute(sql`
    SELECT i.indisvalid AS valid
    FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
    WHERE c.relname = ${USER_EMAIL_UNIQUE_INDEX}
  `);
  const row = result.rows[0] as { valid?: boolean } | undefined;
  return row?.valid === true;
}

export async function ensureUserEmailUniqueIndex(): Promise<{
  indexPresent: boolean;
  created: boolean;
  duplicateGroups: number;
}> {
  if (await indexIsPresentAndValid()) return { indexPresent: true, created: false, duplicateGroups: 0 };

  const dup = await findDuplicateEmailGroups();
  if (dup.groups > 0) return { indexPresent: false, created: false, duplicateGroups: dup.groups };

  try {
    // A failed earlier build can leave an invalid index behind: replace it.
    await db.execute(sql.raw(`DROP INDEX IF EXISTS "${USER_EMAIL_UNIQUE_INDEX}"`));
    await db.execute(
      sql.raw(`CREATE UNIQUE INDEX IF NOT EXISTS "${USER_EMAIL_UNIQUE_INDEX}" ON "users" (lower("email"))`)
    );
  } catch {
    // A duplicate inserted between the check and the build: report it, keep running.
    const again = await findDuplicateEmailGroups();
    return { indexPresent: false, created: false, duplicateGroups: again.groups };
  }
  return { indexPresent: true, created: true, duplicateGroups: 0 };
}

/** Postgres unique violation on the users email index (walks Drizzle's error wrapping). */
export function isUserEmailUniqueViolation(err: unknown): boolean {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur; i += 1) {
    const e = cur as { code?: string; constraint?: string; message?: string; cause?: unknown };
    if (e.code === '23505' && (e.constraint === USER_EMAIL_UNIQUE_INDEX || String(e.message).includes(USER_EMAIL_UNIQUE_INDEX))) {
      return true;
    }
    cur = e.cause;
  }
  return false;
}
