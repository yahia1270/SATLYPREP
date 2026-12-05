-- V-13: database-enforced discount usage limits. Additive only: existing rows keep NULL slots
-- (not covered by the slot indexes), new redemptions get slots. Also applied at startup (src/db/discountGuards.ts).
ALTER TABLE "discount_redemptions" ADD COLUMN IF NOT EXISTS "user_slot" integer;
ALTER TABLE "discount_redemptions" ADD COLUMN IF NOT EXISTS "global_slot" integer;
CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_user_slot_idx"
  ON "discount_redemptions" ("discount_code_id", "user_id", "user_slot")
  WHERE status in ('pending', 'failed', 'redeemed') and user_slot is not null;
CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_global_slot_idx"
  ON "discount_redemptions" ("discount_code_id", "global_slot")
  WHERE status in ('pending', 'failed', 'redeemed') and global_slot is not null;
-- One active redemption per order/payment.
CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_active_order_idx"
  ON "discount_redemptions" ("merchant_order_id")
  WHERE status in ('pending', 'failed', 'redeemed') and merchant_order_id is not null;
-- Final guard: an active redemption can only be inserted (or an expired/released one re-activated)
-- while the code's global and per-student limits have room. Locks the code row to serialize.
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
    RETURN NEW;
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
CREATE OR REPLACE TRIGGER "discount_redemptions_limit_guard"
  BEFORE INSERT OR UPDATE OF status, discount_code_id, user_id ON "discount_redemptions"
  FOR EACH ROW EXECUTE FUNCTION satly_discount_redemption_limit_guard();
