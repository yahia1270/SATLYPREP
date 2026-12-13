-- SAT Vocabulary Learning System schema migration.
-- Also applied idempotently at startup via src/db/ensureSchema.ts.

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

CREATE INDEX IF NOT EXISTS "vocab_words_pub_order_idx" ON "vocab_words" ("is_published", "sort_order");
CREATE INDEX IF NOT EXISTS "vocab_words_difficulty_idx" ON "vocab_words" ("difficulty");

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

CREATE INDEX IF NOT EXISTS "vocab_questions_word_type_idx" ON "vocab_questions" ("word_id", "question_type");
CREATE INDEX IF NOT EXISTS "vocab_questions_type_pub_idx" ON "vocab_questions" ("question_type", "is_published");

CREATE TABLE IF NOT EXISTS "vocab_choices" (
  "id" serial PRIMARY KEY NOT NULL,
  "question_id" integer NOT NULL REFERENCES "vocab_questions"("id") ON DELETE CASCADE,
  "label" text NOT NULL,
  "choice_text" text NOT NULL,
  "explanation" text DEFAULT '' NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "vocab_choices_q_label_idx" ON "vocab_choices" ("question_id", "label");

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

CREATE UNIQUE INDEX IF NOT EXISTS "vocab_student_progress_user_word_idx" ON "vocab_student_progress" ("user_id", "word_id");
CREATE INDEX IF NOT EXISTS "vocab_student_progress_user_status_idx" ON "vocab_student_progress" ("user_id", "status");
CREATE INDEX IF NOT EXISTS "vocab_student_progress_user_due_idx" ON "vocab_student_progress" ("user_id", "next_review_at");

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

CREATE INDEX IF NOT EXISTS "vocab_flashcard_reviews_user_date_idx" ON "vocab_flashcard_reviews" ("user_id", "reviewed_at");
CREATE INDEX IF NOT EXISTS "vocab_flashcard_reviews_user_word_idx" ON "vocab_flashcard_reviews" ("user_id", "word_id");

CREATE TABLE IF NOT EXISTS "vocab_collections" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "vocab_collections_user_name_idx" ON "vocab_collections" ("user_id", lower("name"));

CREATE TABLE IF NOT EXISTS "vocab_saved_words" (
  "id" serial PRIMARY KEY NOT NULL,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "word_id" integer NOT NULL REFERENCES "vocab_words"("id") ON DELETE CASCADE,
  "collection_id" integer REFERENCES "vocab_collections"("id") ON DELETE SET NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "vocab_saved_words_user_word_idx" ON "vocab_saved_words" ("user_id", "word_id");
CREATE INDEX IF NOT EXISTS "vocab_saved_words_user_col_idx" ON "vocab_saved_words" ("user_id", "collection_id");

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

CREATE INDEX IF NOT EXISTS "vocab_sessions_user_type_status_idx" ON "vocab_sessions" ("user_id", "session_type", "status");
CREATE INDEX IF NOT EXISTS "vocab_sessions_user_started_idx" ON "vocab_sessions" ("user_id", "started_at");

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

CREATE UNIQUE INDEX IF NOT EXISTS "vocab_attempts_session_question_idx" ON "vocab_attempts" ("session_id", "question_id");
CREATE INDEX IF NOT EXISTS "vocab_attempts_user_created_idx" ON "vocab_attempts" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "vocab_attempts_user_word_idx" ON "vocab_attempts" ("user_id", "word_id");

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

CREATE INDEX IF NOT EXISTS "vocab_matching_rounds_user_date_idx" ON "vocab_matching_rounds" ("user_id", "completed_at");

CREATE TABLE IF NOT EXISTS "vocab_user_settings" (
  "user_id" integer PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "daily_goal" integer DEFAULT 10 NOT NULL,
  "preferred_language" text DEFAULT 'ar' NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
