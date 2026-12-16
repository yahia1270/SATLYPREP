-- Checkout cancellation step: when the buyer ticked "start my Premium access now" at checkout,
-- accepting that the EU/UK 14-day cancellation right ends once access starts. Null for orders
-- made before this step existed. Additive only. Also applied automatically at startup by
-- src/db/ensureSchema.ts.
ALTER TABLE "checkout_orders" ADD COLUMN IF NOT EXISTS "immediate_access_consent_at" timestamp;
