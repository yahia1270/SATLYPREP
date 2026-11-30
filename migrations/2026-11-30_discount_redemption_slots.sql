-- V-13: database-enforced discount usage limits. Additive only: existing rows keep NULL slots
-- (not covered by the indexes), new redemptions get slots. Also applied at startup (ensureSchema.ts).
ALTER TABLE "discount_redemptions" ADD COLUMN IF NOT EXISTS "user_slot" integer;
ALTER TABLE "discount_redemptions" ADD COLUMN IF NOT EXISTS "global_slot" integer;
CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_user_slot_idx"
  ON "discount_redemptions" ("discount_code_id", "user_id", "user_slot")
  WHERE status in ('pending', 'failed', 'redeemed') and user_slot is not null;
CREATE UNIQUE INDEX IF NOT EXISTS "discount_redemptions_global_slot_idx"
  ON "discount_redemptions" ("discount_code_id", "global_slot")
  WHERE status in ('pending', 'failed', 'redeemed') and global_slot is not null;
