import { sql } from 'drizzle-orm';
import { db } from './index.ts';

/**
 * Database-level guards for discount code usage (V-13). The application allocates uses under a
 * row lock on the code; these make the limits hold even if application code is bypassed or buggy.
 *
 * - Slot columns + partial unique indexes: an active redemption (pending/failed/redeemed) occupies a
 *   numbered per-student and global slot, and no two active redemptions can share one.
 * - One active redemption per order/payment (merchant_order_id): a payment can never hold or
 *   consume more than one reservation.
 * - Trigger: inserting an active redemption, or re-activating an expired/released one, locks the
 *   code row and refuses it when the code's global or per-student limit is already occupied.
 *   (A pending → redeemed transition keeps the use it already held and is not re-counted.)
 *
 * Additive and idempotent; mirrored in migrations/2026-11-30_discount_redemption_slots.sql.
 */
export async function ensureDiscountRedemptionGuards(): Promise<void> {
  await db.execute(sql`ALTER TABLE "discount_redemptions" ADD COLUMN IF NOT EXISTS "user_slot" integer;`);
  await db.execute(sql`ALTER TABLE "discount_redemptions" ADD COLUMN IF NOT EXISTS "global_slot" integer;`);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_user_slot_idx"
    ON "discount_redemptions" ("discount_code_id", "user_id", "user_slot")
    WHERE status in ('pending', 'failed', 'redeemed') and user_slot is not null;
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_global_slot_idx"
    ON "discount_redemptions" ("discount_code_id", "global_slot")
    WHERE status in ('pending', 'failed', 'redeemed') and global_slot is not null;
  `);
  try {
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_active_order_idx"
      ON "discount_redemptions" ("merchant_order_id")
      WHERE status in ('pending', 'failed', 'redeemed') and merchant_order_id is not null;
    `);
  } catch (err) {
    // Only possible if historical data already holds two active redemptions for one order.
    console.error(
      '[SECURITY] Could not create discount_redemptions_active_order_idx (duplicate active redemptions for one order?). The application check still applies:',
      err
    );
  }
  await db.transaction(async (tx) => {
    // Serialize concurrent startups (several instances) replacing the function/trigger.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('satly_discount_redemption_limit_guard'))`);
    await tx.execute(sql.raw(`
      CREATE OR REPLACE FUNCTION satly_discount_redemption_limit_guard() RETURNS trigger
      LANGUAGE plpgsql AS $fn$
      DECLARE
        code_max integer;
        code_max_user integer;
        occupied integer;
      BEGIN
        IF NEW.status NOT IN ('pending', 'failed', 'redeemed') THEN
          RETURN NEW;
        END IF;
        IF TG_OP = 'UPDATE'
           AND OLD.status IN ('pending', 'failed', 'redeemed')
           AND OLD.discount_code_id = NEW.discount_code_id
           AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id THEN
          RETURN NEW; -- keeps the use it already holds
        END IF;
        SELECT max_uses, max_uses_per_user INTO code_max, code_max_user
          FROM discount_codes WHERE id = NEW.discount_code_id FOR UPDATE;
        IF code_max IS NOT NULL THEN
          SELECT count(*) INTO occupied FROM discount_redemptions
            WHERE discount_code_id = NEW.discount_code_id
              AND status IN ('pending', 'failed', 'redeemed') AND id <> NEW.id;
          IF occupied >= code_max THEN
            RAISE EXCEPTION 'discount code % usage limit (%) reached', NEW.discount_code_id, code_max
              USING ERRCODE = 'check_violation', CONSTRAINT = 'discount_redemptions_limit_guard';
          END IF;
        END IF;
        IF code_max_user IS NOT NULL AND code_max_user > 0 AND NEW.user_id IS NOT NULL THEN
          SELECT count(*) INTO occupied FROM discount_redemptions
            WHERE discount_code_id = NEW.discount_code_id AND user_id = NEW.user_id
              AND status IN ('pending', 'failed', 'redeemed') AND id <> NEW.id;
          IF occupied >= code_max_user THEN
            RAISE EXCEPTION 'discount code % per-student limit (%) reached', NEW.discount_code_id, code_max_user
              USING ERRCODE = 'check_violation', CONSTRAINT = 'discount_redemptions_limit_guard';
          END IF;
        END IF;
        RETURN NEW;
      END
      $fn$;
    `));
    await tx.execute(sql.raw(`
      CREATE OR REPLACE TRIGGER "discount_redemptions_limit_guard"
      BEFORE INSERT OR UPDATE OF status, discount_code_id, user_id ON "discount_redemptions"
      FOR EACH ROW EXECUTE FUNCTION satly_discount_redemption_limit_guard();
    `));
  });
}
