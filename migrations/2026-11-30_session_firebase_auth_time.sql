-- P0-3: bind server sessions to the Firebase sign-in event that created them.
-- Additive and nullable: existing sessions keep working through their HttpOnly cookie.
-- Also applied automatically at startup by src/db/ensureSchema.ts.
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "firebase_auth_time" bigint;
