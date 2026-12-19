-- Administrator passkeys (WebAuthn) as a second way to pass admin 2FA, plus single-use challenges.
-- Additive only. Also applied automatically at startup by src/db/ensureSchema.ts.
CREATE TABLE IF NOT EXISTS "admin_passkeys" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "credential_id" text NOT NULL,
  "public_key" text NOT NULL,
  "counter" bigint DEFAULT 0 NOT NULL,
  "transports_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "device_type" text DEFAULT 'singleDevice' NOT NULL,
  "backed_up" boolean DEFAULT false NOT NULL,
  "name" text DEFAULT 'Passkey' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "last_used_at" timestamp
);
CREATE UNIQUE INDEX IF NOT EXISTS "admin_passkeys_credential_id_idx" ON "admin_passkeys" ("credential_id");
CREATE INDEX IF NOT EXISTS "admin_passkeys_user_idx" ON "admin_passkeys" ("user_id");

CREATE TABLE IF NOT EXISTS "webauthn_challenges" (
  "id" serial PRIMARY KEY NOT NULL,
  "session_id" integer NOT NULL REFERENCES "user_sessions"("id") ON DELETE CASCADE,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "purpose" text NOT NULL,
  "challenge" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "expires_at" timestamp NOT NULL
);
CREATE INDEX IF NOT EXISTS "webauthn_challenges_session_idx" ON "webauthn_challenges" ("session_id", "purpose");
CREATE INDEX IF NOT EXISTS "webauthn_challenges_expires_idx" ON "webauthn_challenges" ("expires_at");
