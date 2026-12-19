import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureDiscountRedemptionGuards } from './discountGuards.ts';

let schemaPromise: Promise<void> | null = null;

/**
 * Ensures additive columns exist on live databases (such as Neon) before app queries select them.
 */
export async function ensureSchemaColumns(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "hint" text;`);
      await db.execute(sql`ALTER TABLE "exam_attempts" ADD COLUMN IF NOT EXISTS "paused_at" timestamp;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_image_url" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_guide_text" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_guide_media_url" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "desmos_guide_media_type" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "skill_tag" text;`);
      await db.execute(sql`ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "expected_time_sec" integer;`);
      await db.execute(
        sql`ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "category" text NOT NULL DEFAULT 'Practice Papers';`
      );
      await db.execute(
        sql`ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "tags_json" jsonb NOT NULL DEFAULT '[]'::jsonb;`
      );
      await db.execute(
        sql`ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "sort_order" integer NOT NULL DEFAULT 0;`
      );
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
        CREATE TABLE IF NOT EXISTS "ended_sign_ins" (
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "firebase_auth_time" bigint NOT NULL,
          "reason" text DEFAULT 'logout' NOT NULL,
          "ended_at" timestamp DEFAULT now() NOT NULL,
          CONSTRAINT "ended_sign_ins_pkey" PRIMARY KEY ("user_id", "firebase_auth_time")
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "ended_sign_ins_ended_at_idx" ON "ended_sign_ins" ("ended_at");`
      );
      await db.execute(sql`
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
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "admin_passkeys_credential_id_idx" ON "admin_passkeys" ("credential_id");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "admin_passkeys_user_idx" ON "admin_passkeys" ("user_id");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "webauthn_challenges" (
          "id" serial PRIMARY KEY NOT NULL,
          "session_id" integer NOT NULL REFERENCES "user_sessions"("id") ON DELETE CASCADE,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "purpose" text NOT NULL,
          "challenge" text NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "expires_at" timestamp NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "webauthn_challenges_session_idx" ON "webauthn_challenges" ("session_id", "purpose");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "webauthn_challenges_expires_idx" ON "webauthn_challenges" ("expires_at");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "rate_limit_buckets" (
          "bucket" text NOT NULL,
          "key_hash" text NOT NULL,
          "hits" bigint[] DEFAULT '{}'::bigint[] NOT NULL,
          "last_allowed" boolean DEFAULT true NOT NULL,
          "expires_at_ms" bigint NOT NULL,
          CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("bucket", "key_hash")
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "rate_limit_buckets_expires_idx" ON "rate_limit_buckets" ("expires_at_ms");`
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
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "question_attempts_question_user_created_idx" ON "question_attempts" ("question_id", "user_id", "created_at");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_words" (
          "id" serial PRIMARY KEY NOT NULL,
          "slug" text NOT NULL UNIQUE,
          "word" text NOT NULL UNIQUE,
          "part_of_speech" text NOT NULL,
          "definition_en" text NOT NULL,
          "translations_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
          "example_sentence" text NOT NULL,
          "synonyms_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "antonyms_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "word_root" text DEFAULT '' NOT NULL,
          "difficulty" text DEFAULT 'core' NOT NULL,
          "sort_order" integer DEFAULT 0 NOT NULL,
          "is_published" boolean DEFAULT true NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_words_pub_order_idx" ON "vocab_words" ("is_published", "sort_order");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_words_difficulty_idx" ON "vocab_words" ("difficulty");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_questions" (
          "id" serial PRIMARY KEY NOT NULL,
          "word_id" integer NOT NULL REFERENCES "vocab_words"("id") ON DELETE CASCADE,
          "code" text NOT NULL UNIQUE,
          "question_type" text NOT NULL,
          "prompt_text" text NOT NULL,
          "passage_text" text,
          "correct_choice" text NOT NULL,
          "explanation" text NOT NULL,
          "is_published" boolean DEFAULT true NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_questions_word_type_idx" ON "vocab_questions" ("word_id", "question_type");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_questions_type_pub_idx" ON "vocab_questions" ("question_type", "is_published");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_choices" (
          "id" serial PRIMARY KEY NOT NULL,
          "question_id" integer NOT NULL REFERENCES "vocab_questions"("id") ON DELETE CASCADE,
          "label" text NOT NULL,
          "choice_text" text NOT NULL,
          "explanation" text DEFAULT '' NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "vocab_choices_q_label_idx" ON "vocab_choices" ("question_id", "label");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_student_progress" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "word_id" integer NOT NULL REFERENCES "vocab_words"("id") ON DELETE CASCADE,
          "status" text DEFAULT 'new' NOT NULL,
          "learned_in_session" boolean DEFAULT false NOT NULL,
          "reviews_count" integer DEFAULT 0 NOT NULL,
          "practice_attempts" integer DEFAULT 0 NOT NULL,
          "correct_count" integer DEFAULT 0 NOT NULL,
          "incorrect_count" integer DEFAULT 0 NOT NULL,
          "consecutive_correct" integer DEFAULT 0 NOT NULL,
          "srs_interval_minutes" integer DEFAULT 0 NOT NULL,
          "srs_ease_factor_pct" integer DEFAULT 250 NOT NULL,
          "last_difficulty_rating" text,
          "last_reviewed_at" timestamp,
          "next_review_at" timestamp,
          "mastered_at" timestamp,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "vocab_student_progress_user_word_idx" ON "vocab_student_progress" ("user_id", "word_id");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_student_progress_user_status_idx" ON "vocab_student_progress" ("user_id", "status");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_student_progress_user_due_idx" ON "vocab_student_progress" ("user_id", "next_review_at");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_flashcard_reviews" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "word_id" integer NOT NULL REFERENCES "vocab_words"("id") ON DELETE CASCADE,
          "rating" text NOT NULL,
          "previous_interval_minutes" integer DEFAULT 0 NOT NULL,
          "next_interval_minutes" integer NOT NULL,
          "scheduled_next_review_at" timestamp NOT NULL,
          "reviewed_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_flashcard_reviews_user_date_idx" ON "vocab_flashcard_reviews" ("user_id", "reviewed_at");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_flashcard_reviews_user_word_idx" ON "vocab_flashcard_reviews" ("user_id", "word_id");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_collections" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "name" text NOT NULL,
          "description" text DEFAULT '' NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "vocab_collections_user_name_idx" ON "vocab_collections" ("user_id", lower("name"));`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_saved_words" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "word_id" integer NOT NULL REFERENCES "vocab_words"("id") ON DELETE CASCADE,
          "collection_id" integer REFERENCES "vocab_collections"("id") ON DELETE SET NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "vocab_saved_words_user_word_idx" ON "vocab_saved_words" ("user_id", "word_id");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_saved_words_user_col_idx" ON "vocab_saved_words" ("user_id", "collection_id");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_sessions" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "session_type" text NOT NULL,
          "quiz_mode" text DEFAULT 'context' NOT NULL,
          "scope" text DEFAULT 'all' NOT NULL,
          "collection_id" integer REFERENCES "vocab_collections"("id") ON DELETE SET NULL,
          "batch_number" integer DEFAULT 1 NOT NULL,
          "word_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "question_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "stage" text DEFAULT 'study' NOT NULL,
          "current_word_index" integer DEFAULT 0 NOT NULL,
          "total_questions" integer DEFAULT 0 NOT NULL,
          "answered_count" integer DEFAULT 0 NOT NULL,
          "correct_count" integer DEFAULT 0 NOT NULL,
          "status" text DEFAULT 'in_progress' NOT NULL,
          "started_at" timestamp DEFAULT now() NOT NULL,
          "completed_at" timestamp
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_sessions_user_type_status_idx" ON "vocab_sessions" ("user_id", "session_type", "status");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_sessions_user_started_idx" ON "vocab_sessions" ("user_id", "started_at");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_attempts" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "session_id" integer NOT NULL REFERENCES "vocab_sessions"("id") ON DELETE CASCADE,
          "question_id" integer NOT NULL REFERENCES "vocab_questions"("id") ON DELETE CASCADE,
          "word_id" integer NOT NULL REFERENCES "vocab_words"("id") ON DELETE CASCADE,
          "question_type" text NOT NULL,
          "selected_choice" text NOT NULL,
          "is_correct" boolean NOT NULL,
          "time_spent_ms" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE UNIQUE INDEX IF NOT EXISTS "vocab_attempts_session_question_idx" ON "vocab_attempts" ("session_id", "question_id");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_attempts_user_created_idx" ON "vocab_attempts" ("user_id", "created_at");`
      );
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_attempts_user_word_idx" ON "vocab_attempts" ("user_id", "word_id");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_matching_rounds" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "match_type" text NOT NULL,
          "pair_count" integer NOT NULL,
          "matched_pairs" integer NOT NULL,
          "mistakes_count" integer DEFAULT 0 NOT NULL,
          "score" integer DEFAULT 0 NOT NULL,
          "accuracy_pct" integer DEFAULT 100 NOT NULL,
          "timed_mode" boolean DEFAULT false NOT NULL,
          "elapsed_seconds" integer DEFAULT 0 NOT NULL,
          "word_ids_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
          "completed_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "vocab_matching_rounds_user_date_idx" ON "vocab_matching_rounds" ("user_id", "completed_at");`
      );
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "vocab_user_settings" (
          "user_id" integer PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "daily_goal" integer DEFAULT 10 NOT NULL,
          "preferred_language" text DEFAULT 'ar' NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      // Legal fixes (2026-12-16): proof that the buyer asked for access to start right away.
      await db.execute(
        sql`ALTER TABLE "checkout_orders" ADD COLUMN IF NOT EXISTS "immediate_access_consent_at" timestamp;`
      );
      // Paddle fulfillment: price, product and scheduled change on each Paddle plan, and the
      // mirrored Paddle customers (migrations/2026-12-18_paddle_fulfillment_mirror.sql).
      await db.execute(sql`ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "external_price_id" text;`);
      await db.execute(sql`ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "external_product_id" text;`);
      await db.execute(sql`ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "scheduled_change_action" text;`);
      await db.execute(sql`ALTER TABLE "subscriptions" ADD COLUMN IF NOT EXISTS "scheduled_change_at" timestamp;`);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "paddle_customers" (
          "customer_id" text PRIMARY KEY NOT NULL,
          "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
          "email" text,
          "status" text,
          "paddle_updated_at" timestamp,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        );
      `);
      await db.execute(
        sql`CREATE INDEX IF NOT EXISTS "paddle_customers_user_id_idx" ON "paddle_customers" ("user_id");`
      );
      await ensureDiscountRedemptionGuards();
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}
