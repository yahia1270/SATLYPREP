import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { paymentEvents } from '../../db/schema.ts';
import { redactWebhookPayloadForStorage } from './recurringBilling.ts';

/**
 * Finds payment_events rows whose stored payload still contains a webhook signature (any `hmac`
 * key at any depth, case-insensitive) and, only when `apply` is true, rewrites the payload without
 * it. Nothing else in the row changes (event_id, type, links and timestamps are kept, so webhook
 * idempotency is unaffected). Never prints or returns signature values.
 */
export async function redactStoredWebhookSignatures(opts: { apply: boolean; batchSize?: number }) {
  const batchSize = Math.min(Math.max(opts.batchSize ?? 500, 1), 5000);
  // Cheap text pre-filter; the exact check is done on the parsed JSON below.
  const hasSignature = sql`${paymentEvents.payload}::text ILIKE '%"hmac"%'`;
  let lastId = 0;
  let matched = 0;
  let redacted = 0;
  for (;;) {
    const rows = await db
      .select({ id: paymentEvents.id, payload: paymentEvents.payload })
      .from(paymentEvents)
      .where(and(gt(paymentEvents.id, lastId), hasSignature))
      .orderBy(asc(paymentEvents.id))
      .limit(batchSize);
    if (rows.length === 0) break;
    for (const row of rows) {
      lastId = row.id;
      const clean = redactWebhookPayloadForStorage(row.payload);
      if (JSON.stringify(clean) === JSON.stringify(row.payload)) continue;
      matched += 1;
      if (opts.apply) {
        await db
          .update(paymentEvents)
          .set({ payload: clean as typeof row.payload })
          .where(eq(paymentEvents.id, row.id));
        redacted += 1;
      }
    }
  }
  return { rowsWithSignature: matched, redacted, applied: opts.apply };
}
