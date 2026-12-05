// Read-only: lists groups of accounts that share an email address (case-insensitive), so an
// operator can merge or remove duplicates before the unique email index can be created.
// Prints user ids, sign-up dates and last activity only — never email addresses.
//
//   DATABASE_URL=... npx tsx scripts/audit-duplicate-emails.ts
import '../src/server/loadEnv.ts';
import { inArray } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import { findDuplicateEmailGroups } from '../src/db/emailUniqueness.ts';

const report = await findDuplicateEmailGroups();
console.log(`${report.groups} duplicate group(s), ${report.accounts} account(s) involved.`);
for (const ids of report.userIdGroups) {
  const rows = await db
    .select({ id: users.id, role: users.role, createdAt: users.createdAt, updatedAt: users.updatedAt, emailVerified: users.emailVerified })
    .from(users)
    .where(inArray(users.id, ids));
  console.log(
    ' - ' +
      rows
        .map((r) => `#${r.id} (${r.role}, verified=${r.emailVerified}, created ${r.createdAt.toISOString().slice(0, 10)}, updated ${r.updatedAt.toISOString().slice(0, 10)})`)
        .join('  |  ')
  );
}
await pool.end().catch(() => {});
