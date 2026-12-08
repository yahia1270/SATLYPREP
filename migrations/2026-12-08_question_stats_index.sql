-- Admin per-question accuracy stats. Also applied at boot by src/db/ensureSchema.ts.
CREATE INDEX IF NOT EXISTS "question_attempts_question_user_created_idx"
  ON "question_attempts" ("question_id", "user_id", "created_at");
