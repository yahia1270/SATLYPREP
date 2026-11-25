-- Keep payment records when a student deletes their account (tax/accounting retention).
-- Changes the user foreign key on payments, checkout_orders and discount_redemptions from
-- ON DELETE CASCADE to ON DELETE SET NULL. No rows are changed or deleted. Safe to re-run.
DO $$
DECLARE
  t text;
  c record;
BEGIN
  FOREACH t IN ARRAY ARRAY['payments', 'checkout_orders', 'discount_redemptions'] LOOP
    -- drop the existing FK(s) on <table>.user_id, whatever they're called
    FOR c IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
      WHERE con.contype = 'f' AND rel.relname = t AND att.attname = 'user_id'
    LOOP
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, c.conname);
    END LOOP;
    EXECUTE format('ALTER TABLE %I ALTER COLUMN user_id DROP NOT NULL', t);
    EXECUTE format(
      'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL',
      t, t || '_user_id_users_id_fk'
    );
  END LOOP;
END $$;
