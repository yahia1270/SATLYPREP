// One-time bootstrap of the Firebase `admin` claim for ONE explicitly named Firebase UID.
//
//   npx tsx scripts/admin-claims-bootstrap.ts --uid <firebaseUid>           # validate only
//   npx tsx scripts/admin-claims-bootstrap.ts --uid <firebaseUid> --write --confirm satlyprep
//
// Never promotes anybody: the PostgreSQL user must already be an administrator with a verified
// email, and the Firebase account must exist with the same verified email.
import '../src/server/loadEnv.ts';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { createDefaultAdminClaimDeps } from '../src/server/helpers/adminClaims.ts';
import { BootstrapRefusal, bootstrapAdminClaim } from '../src/server/helpers/adminClaimsTools.ts';

const args = process.argv.slice(2);
const val = (flag: string) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const uid = val('--uid');
const write = args.includes('--write');

async function main() {
  if (!uid) {
    console.error('Usage: --uid <firebaseUid> [--write --confirm <projectId>]');
    process.exitCode = 2;
    return;
  }
  if (write && val('--confirm') !== firebaseConfig.projectId) {
    console.error(`Refusing to write: pass --confirm ${firebaseConfig.projectId}`);
    process.exitCode = 2;
    return;
  }
  const base = createDefaultAdminClaimDeps();
  const result = await bootstrapAdminClaim(
    {
      async loadDbUserByUid(u) {
        const [row] = await db
          .select({
            id: users.id,
            uid: users.uid,
            email: users.email,
            role: users.role,
            emailVerified: users.emailVerified,
          })
          .from(users)
          .where(eq(users.uid, u))
          .limit(1);
        return row ?? null;
      },
      getFirebaseUser: base.getFirebaseUser,
      setCustomClaims: base.setCustomClaims,
      audit: base.audit,
    },
    { uid, write }
  );
  if (result.wrote) console.log(`Admin claim granted to PostgreSQL user ${result.userId}. The user must refresh their ID token.`);
  else if (result.alreadyHadClaim) console.log('Claim already present. Nothing changed.');
  else console.log(`Validation passed for PostgreSQL user ${result.userId}. Nothing written (add --write --confirm).`);
}

main()
  .catch((err) => {
    if (err instanceof BootstrapRefusal) console.error(err.message);
    else console.error('Bootstrap failed:', (err as { code?: string })?.code ?? 'unknown error');
    process.exitCode = 1;
  })
  .finally(() => pool.end());
