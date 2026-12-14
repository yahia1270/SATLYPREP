-- Ended sign-ins: a Firebase sign-in (user + Firebase auth_time) that was signed out, revoked from
-- the Security page, or ended by a password change. Its Firebase ID/refresh tokens still pass
-- Firebase's own checks, so the server refuses them using this table (see
-- docs/security/SIGN_OUT_TOKENS.md). Additive only. Also applied automatically at startup by
-- src/db/ensureSchema.ts.
CREATE TABLE IF NOT EXISTS "ended_sign_ins" (
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "firebase_auth_time" bigint NOT NULL,
  "reason" text DEFAULT 'logout' NOT NULL,
  "ended_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "ended_sign_ins_pkey" PRIMARY KEY ("user_id", "firebase_auth_time")
);
CREATE INDEX IF NOT EXISTS "ended_sign_ins_ended_at_idx" ON "ended_sign_ins" ("ended_at");
