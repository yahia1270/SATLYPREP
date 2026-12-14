// Removes query-string secrets (Paymob ?hmac=, tokens, codes) from security_audit_logs.endpoint
// rows written before endpoints were redacted (see docs/security/LOG_REDACTION.md).
// DRY RUN by default: only counts affected rows. Pass --apply to rewrite them.
// Prints counts only, never endpoints or secret values. Take a Neon branch/backup first.
//
//   DATABASE_URL=... npx tsx scripts/redact-logged-url-secrets.ts           # dry run
//   DATABASE_URL=... npx tsx scripts/redact-logged-url-secrets.ts --apply   # rewrite
import '../src/server/loadEnv.ts';
import { pool } from '../src/db/index.ts';
import { redactStoredAuditEndpoints } from '../src/server/helpers/logRedaction.ts';

const apply = process.argv.includes('--apply');
const result = await redactStoredAuditEndpoints({ apply });
console.log(
  apply
    ? `Redacted secrets from ${result.redacted} security_audit_logs row(s).`
    : `DRY RUN: ${result.rowsWithSecret} security_audit_logs row(s) still hold a secret in the endpoint. Re-run with --apply to remove it.`
);
await pool.end().catch(() => {});
