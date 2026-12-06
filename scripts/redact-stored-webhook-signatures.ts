// Removes stored Paymob webhook signatures (`hmac`) from payment_events.payload (final audit F-01).
// DRY RUN by default: only counts affected rows. Pass --apply to rewrite them.
// Prints counts only, never payloads or signature values. Take a Neon branch/backup first.
//
//   DATABASE_URL=... npx tsx scripts/redact-stored-webhook-signatures.ts           # dry run
//   DATABASE_URL=... npx tsx scripts/redact-stored-webhook-signatures.ts --apply   # rewrite
import '../src/server/loadEnv.ts';
import { pool } from '../src/db/index.ts';
import { redactStoredWebhookSignatures } from '../src/server/helpers/webhookSignatureCleanup.ts';

const apply = process.argv.includes('--apply');
const result = await redactStoredWebhookSignatures({ apply });
console.log(
  apply
    ? `Redacted the signature from ${result.redacted} payment_events row(s).`
    : `DRY RUN: ${result.rowsWithSignature} payment_events row(s) still store a signature. Re-run with --apply to remove it.`
);
await pool.end().catch(() => {});
