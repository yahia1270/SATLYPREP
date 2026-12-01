-- Lets a full-length exam module clock freeze while the student is out of full screen.
ALTER TABLE "exam_attempts" ADD COLUMN IF NOT EXISTS "paused_at" timestamp;
