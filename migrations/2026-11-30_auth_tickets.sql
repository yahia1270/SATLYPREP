-- P1-2: single-use tickets proving a sign-in/registration passed the server-side checks.
-- Additive only. Also applied automatically at startup by src/db/ensureSchema.ts.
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
CREATE UNIQUE INDEX IF NOT EXISTS "auth_tickets_hash_idx" ON "auth_tickets" ("ticket_hash");
CREATE INDEX IF NOT EXISTS "auth_tickets_expires_idx" ON "auth_tickets" ("expires_at");
