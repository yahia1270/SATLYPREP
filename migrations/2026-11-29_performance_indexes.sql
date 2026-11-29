-- Speeds up the hottest queries (login check, answer checking, daily limits, question lists).
-- Indexes only; safe to run more than once. The server also runs these at startup (see
-- src/db/ensureIndexes.ts), so running this by hand is optional.
CREATE INDEX IF NOT EXISTS "user_sessions_user_idx" ON "user_sessions" ("user_id", "expires_at");
CREATE INDEX IF NOT EXISTS "practice_sessions_user_started_idx" ON "practice_sessions" ("user_id", "started_at");
CREATE INDEX IF NOT EXISTS "question_attempts_user_created_idx" ON "question_attempts" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "question_attempts_session_user_idx" ON "question_attempts" ("session_id", "user_id");
CREATE INDEX IF NOT EXISTS "question_attempts_user_question_idx" ON "question_attempts" ("user_id", "question_id");
CREATE INDEX IF NOT EXISTS "rush_sessions_user_started_idx" ON "rush_sessions" ("user_id", "started_at");
CREATE INDEX IF NOT EXISTS "rush_session_answers_session_idx" ON "rush_session_answers" ("rush_session_id");
CREATE INDEX IF NOT EXISTS "questions_subject_published_idx" ON "questions" ("subject_id", "is_published");
CREATE INDEX IF NOT EXISTS "questions_topic_idx" ON "questions" ("topic_id");
CREATE INDEX IF NOT EXISTS "exam_attempts_user_status_idx" ON "exam_attempts" ("user_id", "status");
