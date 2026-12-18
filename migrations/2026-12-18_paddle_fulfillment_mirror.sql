-- Paddle fulfillment mirror: the price, product and scheduled change of each Paddle plan, and a
-- table of Paddle customers kept in step by signed customer.* webhooks. Additive only. Also
-- applied automatically at startup by src/db/ensureSchema.ts.
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "external_price_id" text;
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "external_product_id" text;
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "scheduled_change_action" text;
ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "scheduled_change_at" timestamp;

CREATE TABLE IF NOT EXISTS "paddle_customers" (
  "customer_id" text PRIMARY KEY NOT NULL,
  "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "email" text,
  "status" text,
  "paddle_updated_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "paddle_customers_user_id_idx" ON "paddle_customers" ("user_id");
