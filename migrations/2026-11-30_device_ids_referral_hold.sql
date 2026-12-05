-- P2-2: server-issued device id (hashed) for trial/referral abuse signals, and referral holds.
-- Additive only. Also applied automatically at startup by src/db/ensureSchema.ts.
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "device_id_hash" text;
ALTER TABLE "trial_claims" ADD COLUMN IF NOT EXISTS "device_id_hash" text;
CREATE INDEX IF NOT EXISTS "trial_claims_device_id_idx" ON "trial_claims" ("device_id_hash", "created_at");
ALTER TABLE "referrals" ADD COLUMN IF NOT EXISTS "referrer_reward_held" boolean DEFAULT false NOT NULL;
