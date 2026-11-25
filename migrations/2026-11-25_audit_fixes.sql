-- SatlyPrep audit fixes (2026-11-25)
-- Adds three NEW tables only. No existing table or column is changed and no data is deleted.
-- Safe to run more than once. Equivalent to `npx drizzle-kit push` with src/db/schema.ts.
--
-- Until this runs, the app keeps working with safe fallbacks:
--   * app_settings missing                → "Require 2FA for sensitive admin actions" is treated as ON
--   * question_diagrams missing           → diagram upload returns "run the migration"
--   * student_grade_verifications missing → every result is shown as not verified

CREATE TABLE IF NOT EXISTS "app_settings" (
  "key" text PRIMARY KEY NOT NULL,
  "value_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_by_email" text,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "question_diagrams" (
  "id" serial PRIMARY KEY NOT NULL,
  "mime_type" text NOT NULL,
  "image_data_base64" text NOT NULL,
  "alt_text" text DEFAULT '' NOT NULL,
  "uploaded_by_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "student_grade_verifications" (
  "grade_image_id" integer PRIMARY KEY NOT NULL
    REFERENCES "student_grade_images"("id") ON DELETE CASCADE,
  "is_verified_platform_student" boolean DEFAULT false NOT NULL,
  "confirmed_by_email" text,
  "confirmed_at" timestamp
);
