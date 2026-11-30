// Operator recovery: reset two-factor authentication for an administrator who lost both their
// authenticator app and backup codes. Requires DATABASE_URL for the target database.
//
//   npx tsx scripts/reset-admin-2fa.ts --email admin@example.com --confirm
//
// Effects: disables the admin's 2FA, revokes all of their sessions, writes an
// ADMIN_2FA_RESET_BY_OPERATOR security log entry. Verify the person's identity out of band first.
import '../src/server/loadEnv.ts';
import { resetAdminTwoFactor } from '../src/server/helpers/adminGateConfig.ts';
import { pool } from '../src/db/index.ts';

const args = process.argv.slice(2);
const email = args[args.indexOf('--email') + 1];
if (!args.includes('--email') || !email || email.startsWith('--') || !args.includes('--confirm')) {
  console.error('Usage: npx tsx scripts/reset-admin-2fa.ts --email <admin email> --confirm');
  process.exit(2);
}

const result = await resetAdminTwoFactor(email);
if (result.ok) {
  console.log(`2FA reset for administrator #${result.userId}. All of their sessions were revoked.`);
} else {
  console.error(`Not reset: ${result.reason}`);
}
await pool.end().catch(() => {});
process.exit(result.ok ? 0 : 1);
