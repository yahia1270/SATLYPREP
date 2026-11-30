-- P2-5: one account per email address (case-insensitive).
-- Safe for existing data: if duplicates exist, nothing is changed and a NOTICE reports how many
-- groups must be resolved first (see scripts/audit-duplicate-emails.ts). Re-run afterwards.
-- The server also applies this automatically at startup (src/db/emailUniqueness.ts).
DO $$
DECLARE dup_groups integer;
BEGIN
  SELECT count(*) INTO dup_groups FROM (
    SELECT 1 FROM users GROUP BY lower(email) HAVING count(*) > 1
  ) d;
  IF dup_groups > 0 THEN
    RAISE NOTICE 'users_email_lower_unique_idx NOT created: % duplicate email group(s) must be resolved first', dup_groups;
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique_idx ON users (lower(email));
  END IF;
END $$;
