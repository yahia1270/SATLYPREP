import { sql } from 'drizzle-orm';
import { db } from './index.ts';

let schemaPromise: Promise<void> | null = null;

/**
 * Ensures additive columns exist on live databases (such as Neon) before app queries select them.
 */
export async function ensureSchemaColumns(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "hint" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_image_url" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_guide_text" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_guide_media_url" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_guide_media_type" text;`);
      await db.execute(
        sql`ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "firebase_auth_time" bigint;`
      );
      await db.execute(sql`ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "device_id_hash" text;`);
      await db.execute(sql`ALTER TABLE "trial_claims" ADD COLUMN IF NOT EXISTS "device_id_hash" text;`);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "trial_claims_device_id_idx" ON "trial_claims" ("device_id_hash", "created_at");`
      );
      await db.execute(
        sql`ALTER TABLE "referrals" ADD COLUMN IF NOT EXISTS "referrer_reward_held" boolean DEFAULT false NOT NULL;`
      );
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
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "auth_tickets" (
          "id" serial PRIMARY KEY NOT NULL,
          "kind" text NOT NULL,
          "ticket_hash" text NOT NULL,
          "email" text NOT NULL,
          "ip_address" text DEFAULT '' NOT NULL,
          "risk_score" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "expires_at" timestamp NOT NULL,
          "consumed_at" timestamp
        );
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "auth_tickets_hash_idx" ON "auth_tickets" ("ticket_hash");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "auth_tickets_expires_idx" ON "auth_tickets" ("expires_at");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "desmos_guide_media" (
          "id" serial PRIMARY KEY NOT NULL,
          "mime_type" text NOT NULL,
          "media_kind" text NOT NULL,
          "data_base64" text NOT NULL,
          "alt_text" text DEFAULT '' NOT NULL,
          "uploaded_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        );
      `);
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}
