// Reconciles Firebase `admin` custom claims with PostgreSQL administrators.
//
//   npx tsx scripts/admin-claims-reconcile.ts                 # dry run (default): report only
//   npx tsx scripts/admin-claims-reconcile.ts --apply --confirm satlyprep
//
// Real changes need BOTH --apply and --confirm <Firebase project id>. Output lists ids/uids only
// (no emails). Uses the same credentials as the server (Application Default Credentials).
import '../src/server/loadEnv.ts';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { createDefaultAdminClaimDeps } from '../src/server/helpers/adminClaims.ts';
import { reconcileAdminClaims } from '../src/server/helpers/adminClaimsTools.ts';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const confirmIdx = args.indexOf('--confirm');
const confirm = confirmIdx >= 0 ? args[confirmIdx + 1] : undefined;

async function main() {
  if (apply && confirm !== firebaseConfig.projectId) {
    console.error(`Refusing to modify accounts: pass --confirm ${firebaseConfig.projectId}`);
    process.exitCode = 2;
    return;
  }
  const base = createDefaultAdminClaimDeps();
  const report = await reconcileAdminClaims(
    {
      listDbAdmins: () =>
        db
          .select({
            id: users.id,
            uid: users.uid,
            email: users.email,
            role: users.role,
            emailVerified: users.emailVerified,
          })
          .from(users)
          .where(eq(users.role, 'admin')),
      async listFirebaseUsers(pageToken) {
        const res = await adminAuth.listUsers(1000, pageToken);
        return {
          users: res.users.map((u) => ({
            uid: u.uid,
            email: u.email ?? null,
            emailVerified: u.emailVerified,
            disabled: u.disabled,
            customClaims: (u.customClaims as Record<string, unknown> | undefined) ?? null,
          })),
          nextPageToken: res.pageToken,
        };
      },
      getFirebaseUser: base.getFirebaseUser,
      setCustomClaims: base.setCustomClaims,
      revokeRefreshTokens: base.revokeRefreshTokens,
      audit: base.audit,
    },
    { apply }
  );
  console.log(JSON.stringify(report, null, 2));
  if (!apply) console.log('\nDRY RUN: nothing was changed. Re-run with --apply --confirm <projectId>.');
}

main()
  .catch((err) => {
    console.error('Reconciliation failed:', (err as { code?: string })?.code ?? 'unknown error');
    process.exitCode = 1;
  })
  .finally(() => pool.end());
