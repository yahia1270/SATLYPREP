-- Skill tag and expected solving time per question (weak-area and pacing report).
-- Also applied at boot by src/db/ensureSchema.ts.
ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "skill_tag" text;
ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "expected_time_sec" integer;
