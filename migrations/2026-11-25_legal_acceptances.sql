-- Records each user's acceptance of the Terms & Conditions and Privacy Policy (per version).
-- New table only; safe to run more than once. Until it exists, nobody is asked to accept
-- (acceptance couldn't be saved), so run it before or right after deploying.
CREATE TABLE IF NOT EXISTS "legal_acceptances" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "document_version" text NOT NULL,
  "accepted_at" timestamp DEFAULT now() NOT NULL,
  "ip_address" text DEFAULT '' NOT NULL,
  "user_agent" text DEFAULT '' NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "legal_acceptances_user_version_idx"
  ON "legal_acceptances" ("user_id", "document_version");
