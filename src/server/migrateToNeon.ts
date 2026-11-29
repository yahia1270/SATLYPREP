<<<<<<< Updated upstream
import { Pool } from 'pg';
import { createPool } from '../db/index.ts';

interface ColumnInfo {
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: string;
  column_default: string | null;
}

function formatColumnDefinition(col: ColumnInfo): string {
  const colName = `"${col.column_name}"`;
  const isSerial =
    Boolean(col.column_default && col.column_default.includes('nextval('));

  if (isSerial) {
    return `${colName} ${col.udt_name === 'int8' ? 'BIGSERIAL' : 'SERIAL'}`;
  }

  let type = col.data_type.toUpperCase();
  if (col.udt_name === 'jsonb') type = 'JSONB';
  else if (col.udt_name === 'json') type = 'JSON';
  else if (col.udt_name === 'bool') type = 'BOOLEAN';
  else if (col.udt_name === 'int4') type = 'INTEGER';
  else if (col.udt_name === 'int8') type = 'BIGINT';
  else if (col.udt_name === 'int2') type = 'SMALLINT';
  else if (col.udt_name === 'text') type = 'TEXT';
  else if (col.udt_name === 'timestamp') type = 'TIMESTAMP';
  else if (col.udt_name === 'timestamptz') type = 'TIMESTAMPTZ';
  else if (col.udt_name === 'date') type = 'DATE';
  else if (col.udt_name === 'float8') type = 'DOUBLE PRECISION';
  else if (col.udt_name === 'float4') type = 'REAL';
  else if (col.udt_name === 'numeric') type = 'NUMERIC';

  let def = `${colName} ${type}`;
  if (col.is_nullable === 'NO') {
    def += ' NOT NULL';
  }
  if (col.column_default && !col.column_default.includes('nextval(')) {
    def += ` DEFAULT ${col.column_default}`;
  }
  return def;
}

function serializeValueForPostgres(val: unknown, udtName?: string): unknown {
  if (val === null || val === undefined) return null;
  // Arrays and JSON objects must be JSON stringified for JSON/JSONB columns to prevent node-postgres from converting arrays to Postgres ARRAY syntax "{...}"
  if (
    udtName === 'json' ||
    udtName === 'jsonb' ||
    Array.isArray(val) ||
    (typeof val === 'object' && !(val instanceof Date) && !Buffer.isBuffer(val))
  ) {
    return JSON.stringify(val);
  }
  return val;
}

async function resolveSourcePool(): Promise<{ pool: Pool; dbName: string; isCustom: boolean }> {
  const preferredName =
    process.env.SOURCE_DB_NAME?.trim() || 'cloud_sql_production_database';

  try {
    const candidatePool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: preferredName,
      max: 5,
      connectionTimeoutMillis: 10000,
    });
    // Check connection & verify questions exist
    const testRes = await candidatePool.query(
      `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'questions';`
    );
    if (Number(testRes.rows[0].count) > 0) {
      console.info(`[NEON MIGRATION] Connected to live source database "${preferredName}".`);
      return { pool: candidatePool, dbName: preferredName, isCustom: true };
    }
    await candidatePool.end().catch(() => {});
  } catch (err) {
    console.warn(
      `[NEON MIGRATION] Notice: Could not connect to "${preferredName}", checking primary pool:`,
      err instanceof Error ? err.message : err
    );
  }

  return {
    pool: createPool(),
    dbName: process.env.SQL_DB_NAME || 'default',
    isCustom: false,
  };
}

/**
 * Copies all public tables, records, indexes, and auto-increment sequences
 * from Cloud SQL PostgreSQL into Neon PostgreSQL.
 *
 * Configured via NEON_MIGRATION_URL environment variable.
 * Idempotent: once executed, records completion in _neon_migration_log.
 */
export async function migrateToNeonOnce(): Promise<void> {
  const neonUrl = process.env.NEON_MIGRATION_URL?.trim();
  if (!neonUrl) {
    return;
  }

  console.info('====================================================');
  console.info('[NEON MIGRATION] Starting full database migration to Neon...');
  console.info('====================================================');

  const neonPool = new Pool({
    connectionString: neonUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
  });

  const { pool: sourcePool, dbName: sourceDbName, isCustom } = await resolveSourcePool();
  let fkConstraintsToRestore: Array<{
    table_name: string;
    constraint_name: string;
    constraint_def: string;
  }> = [];

  try {
    // 1. Check if already migrated
    try {
      const checkLog = await neonPool.query(
        `SELECT id, status, migrated_at, total_rows FROM _neon_migration_log WHERE status = 'completed' ORDER BY id DESC LIMIT 1;`
      );
      const previousTotalRows = Number(checkLog.rows[0]?.total_rows || 0);
      if (
        checkLog.rows.length > 0 &&
        process.env.FORCE_NEON_MIGRATION !== 'true' &&
        previousTotalRows > 5000
      ) {
        console.info(
          `[NEON MIGRATION] Migration was already completed on ${checkLog.rows[0].migrated_at} (${previousTotalRows} rows). Skipping (set FORCE_NEON_MIGRATION=true to force).`
        );
        await neonPool.end();
        if (isCustom) await sourcePool.end().catch(() => {});
        return;
      }
    } catch {
      // Log table doesn't exist yet
    }

    // 2. Discover all source tables
    const tablesRes = await sourcePool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_type = 'BASE TABLE'
        AND table_name NOT LIKE '_neon%'
      ORDER BY table_name;
    `);

    const tables: string[] = tablesRes.rows.map((r: { table_name: string }) => r.table_name);
    console.info(`[NEON MIGRATION] Found ${tables.length} tables in source database "${sourceDbName}".`);

    // 3. Ensure all tables and columns exist on Neon
    for (const tableName of tables) {
      const existsRes = await neonPool.query(
        `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1;`,
        [tableName]
      );

      const srcColsRes = await sourcePool.query(
        `SELECT column_name, data_type, udt_name, is_nullable, column_default 
         FROM information_schema.columns 
         WHERE table_schema = 'public' AND table_name = $1 
         ORDER BY ordinal_position;`,
        [tableName]
      );

      if (existsRes.rows.length === 0) {
        const pkRes = await sourcePool.query(
          `SELECT kcu.column_name
           FROM information_schema.table_constraints tc
           JOIN information_schema.key_column_usage kcu
             ON tc.constraint_name = kcu.constraint_name
             AND tc.table_schema = kcu.table_schema
           WHERE tc.constraint_type = 'PRIMARY KEY' 
             AND tc.table_schema = 'public' 
             AND tc.table_name = $1;`,
          [tableName]
        );

        const colDefs = (srcColsRes.rows as ColumnInfo[]).map(formatColumnDefinition);
        if (pkRes.rows.length > 0) {
          const pkCols = pkRes.rows
            .map((r: { column_name: string }) => `"${r.column_name}"`)
            .join(', ');
          colDefs.push(`PRIMARY KEY (${pkCols})`);
        }

        const createSql = `CREATE TABLE IF NOT EXISTS "${tableName}" (\n  ${colDefs.join(',\n  ')}\n);`;
        await neonPool.query(createSql);
        console.info(`[NEON MIGRATION] Created missing table "${tableName}" on Neon.`);
      } else {
        // Table exists, check for any missing columns
        const dstColsRes = await neonPool.query(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1;`,
          [tableName]
        );
        const dstColNames = new Set(
          dstColsRes.rows.map((r: { column_name: string }) => r.column_name)
        );

        for (const col of srcColsRes.rows as ColumnInfo[]) {
          if (!dstColNames.has(col.column_name)) {
            const colDef = formatColumnDefinition(col);
            await neonPool.query(
              `ALTER TABLE "${tableName}" ADD COLUMN IF NOT EXISTS ${colDef};`
            );
            console.info(
              `[NEON MIGRATION] Added missing column "${col.column_name}" to "${tableName}" on Neon.`
            );
          }
        }
      }
    }

    // 4. Extract and temporarily remove Foreign Keys on Neon so table insertion order does not trigger constraint violations
    try {
      const fkRes = await neonPool.query(`
        SELECT 
          tc.table_name,
          tc.constraint_name,
          pg_get_constraintdef(c.oid) AS constraint_def
        FROM information_schema.table_constraints tc
        JOIN pg_constraint c ON c.conname = tc.constraint_name
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public';
      `);

      fkConstraintsToRestore = fkRes.rows as Array<{
        table_name: string;
        constraint_name: string;
        constraint_def: string;
      }>;

      for (const fk of fkConstraintsToRestore) {
        await neonPool.query(
          `ALTER TABLE "${fk.table_name}" DROP CONSTRAINT IF EXISTS "${fk.constraint_name}";`
        );
      }
      if (fkConstraintsToRestore.length > 0) {
        console.info(
          `[NEON MIGRATION] Temporarily removed ${fkConstraintsToRestore.length} foreign key constraints for clean data transfer.`
        );
      }
    } catch (fkErr) {
      console.warn('[NEON MIGRATION] Warning while preparing foreign key constraints:', fkErr);
    }

    // 5. Truncate all tables on destination
    for (const tableName of tables) {
      await neonPool.query(`TRUNCATE TABLE "${tableName}" CASCADE;`).catch(() => {});
    }

    // 6. Copy rows table by table
    let totalRowsMigrated = 0;
    const tableStats: Record<string, number> = {};

    for (const tableName of tables) {
      const rowsRes = await sourcePool.query(`SELECT * FROM "${tableName}";`);
      const rows = rowsRes.rows;
      tableStats[tableName] = rows.length;

      if (rows.length === 0) {
        continue;
      }

      const colTypesRes = await neonPool.query(
        `SELECT column_name, udt_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1;`,
        [tableName]
      );
      const colTypeMap: Record<string, string> = {};
      for (const c of colTypesRes.rows as Array<{ column_name: string; udt_name: string }>) {
        colTypeMap[c.column_name] = c.udt_name;
      }

      const colNames = Object.keys(rows[0]);
      const quotedCols = colNames.map((c) => `"${c}"`).join(', ');

      const maxBatchParams = 3000;
      const chunkSize = Math.max(1, Math.floor(maxBatchParams / colNames.length));
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const values: unknown[] = [];
        const rowPlaceholders: string[] = [];

        chunk.forEach((row) => {
          const placeholders: string[] = [];
          colNames.forEach((col) => {
            const rawVal = row[col];
            const udt = colTypeMap[col];
            values.push(serializeValueForPostgres(rawVal, udt));
            placeholders.push(`$${values.length}`);
          });
          rowPlaceholders.push(`(${placeholders.join(', ')})`);
        });

        const insertSql = `INSERT INTO "${tableName}" (${quotedCols}) VALUES ${rowPlaceholders.join(', ')};`;
        await neonPool.query(insertSql, values);
      }

      totalRowsMigrated += rows.length;
      console.info(`[NEON MIGRATION] Copied ${rows.length} rows into "${tableName}".`);
    }

    // 7. Reset all sequences on Neon to match current MAX values
    try {
      await neonPool.query(`
        DO $$
        DECLARE
          r RECORD;
        BEGIN
          FOR r IN
            SELECT s.relname AS sequence_name, t.relname AS table_name, a.attname AS column_name
            FROM pg_class s
            JOIN pg_depend d ON d.objid = s.oid
            JOIN pg_class t ON d.refobjid = t.oid
            JOIN pg_attribute a ON (d.refobjid, d.refobjsubid) = (a.attrelid, a.attnum)
            JOIN pg_namespace n ON n.oid = s.relnamespace
            WHERE s.relkind = 'S' AND n.nspname = 'public'
          LOOP
            EXECUTE format('SELECT setval(%L, COALESCE((SELECT MAX(%I) FROM %I), 1))', r.sequence_name, r.column_name, r.table_name);
          END LOOP;
        END $$;
      `);
      console.info('[NEON MIGRATION] Reset all auto-increment sequences on Neon.');
    } catch (seqErr) {
      console.warn('[NEON MIGRATION] Sequence reset notice:', seqErr);
    }

    // 8. Restore all foreign key constraints on Neon
    if (fkConstraintsToRestore.length > 0) {
      let restoredCount = 0;
      for (const fk of fkConstraintsToRestore) {
        try {
          await neonPool.query(
            `ALTER TABLE "${fk.table_name}" ADD CONSTRAINT "${fk.constraint_name}" ${fk.constraint_def};`
          );
          restoredCount++;
        } catch (addFkErr) {
          console.warn(`[NEON MIGRATION] Notice re-adding FK "${fk.constraint_name}":`, addFkErr);
        }
      }
      console.info(`[NEON MIGRATION] Restored ${restoredCount}/${fkConstraintsToRestore.length} foreign key constraints.`);
    }

    // 9. Sync any missing indexes
    try {
      const idxRes = await sourcePool.query(`
        SELECT indexdef 
        FROM pg_indexes 
        WHERE schemaname = 'public' 
          AND indexname NOT LIKE '%_pkey';
      `);
      for (const row of idxRes.rows as Array<{ indexdef: string }>) {
        const safeIdxDef = row.indexdef
          .replace(/^CREATE UNIQUE INDEX\s+/i, 'CREATE UNIQUE INDEX IF NOT EXISTS ')
          .replace(/^CREATE INDEX\s+/i, 'CREATE INDEX IF NOT EXISTS ');
        await neonPool.query(safeIdxDef).catch(() => {});
      }
      console.info('[NEON MIGRATION] Synchronized table indexes.');
    } catch (idxErr) {
      console.warn('[NEON MIGRATION] Index synchronization notice:', idxErr);
    }

    // 10. Record completion in log table
    await neonPool.query(`
      CREATE TABLE IF NOT EXISTS _neon_migration_log (
        id SERIAL PRIMARY KEY,
        migrated_at TIMESTAMP DEFAULT NOW(),
        tables_count INT,
        total_rows INT,
        status TEXT,
        details JSONB
      );
    `);
    await neonPool.query(
      `INSERT INTO _neon_migration_log (tables_count, total_rows, status, details) VALUES ($1, $2, 'completed', $3);`,
      [tables.length, totalRowsMigrated, JSON.stringify(tableStats)]
    );

    console.info('====================================================');
    console.info(
      `[NEON MIGRATION] Migration complete! Successfully transferred ${tables.length} tables (${totalRowsMigrated} total rows from "${sourceDbName}") to Neon.`
    );
    console.info('====================================================');
  } catch (error) {
    console.error('[NEON MIGRATION] Migration encountered an error:', error);
    if (fkConstraintsToRestore.length > 0) {
      for (const fk of fkConstraintsToRestore) {
        await neonPool
          .query(
            `ALTER TABLE "${fk.table_name}" ADD CONSTRAINT "${fk.constraint_name}" ${fk.constraint_def};`
          )
          .catch(() => {});
      }
    }
    throw error;
  } finally {
    await neonPool.end().catch(() => {});
    if (isCustom) await sourcePool.end().catch(() => {});
=======
// TEMPORARY one-time copy of the old Cloud SQL database into Neon. Remove after the migration.
//
// Runs at server start, only when NEON_MIGRATION_URL is set (Neon's direct, non-pooled URL) and the
// app is connected to the production database. The old database is only read. All Neon writes happen
// in one transaction, and nothing is written if Neon already holds data. Logs contain table names,
// column names and row counts only. Needs the "pg" package and the SQL_* variables the app already has.
import pg from 'pg';

const PRODUCTION_DB = 'cloud_sql_production_database';
// Row the app creates by itself on first start (see helpers/totp.ts). The old database's row wins.
const AUTO_KEY = 'security.twoFactorEncryptionKey';

type Db = Pick<pg.Client, 'query'>;
type Log = (message: string) => void;

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function tableColumns(db: Db, schema: string) {
  // pg_catalog, not information_schema: the latter silently hides tables the user cannot read.
  const { rows } = await db.query(
    `select c.relname t, a.attname col from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0
       and not a.attisdropped and a.attgenerated = ''
     where n.nspname = $1 and c.relkind in ('r', 'p') and not c.relispartition
     order by c.relname, a.attnum`,
    [schema],
  );
  const tables = new Map<string, string[]>();
  for (const { t, col } of rows) {
    if (!tables.has(t)) tables.set(t, []);
    if (col) tables.get(t)!.push(col);
  }
  return tables;
}

const hasRows = async (db: Db, table: string) =>
  (await db.query(`select exists(select 1 from ${table}) e`)).rows[0].e as boolean;

/** Copies every table. Returns false (writing nothing) if the target already holds data. */
export async function copyDatabase(
  source: Db,
  target: Db,
  log: Log,
  sourceSchema = 'public',
  targetSchema = 'public',
): Promise<boolean> {
  const from = (t: string) => `${ident(sourceSchema)}.${ident(t)}`;
  const to = (t: string) => `${ident(targetSchema)}.${ident(t)}`;

  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'); // one consistent snapshot
  await target.query('BEGIN');
  try {
    // Fail loudly instead of copying a filtered subset if row-level security applies.
    await source.query('SET LOCAL row_security = off');
    await target.query('select pg_advisory_xact_lock(727274)');

    const oldTables = await tableColumns(source, sourceSchema);
    const newTables = await tableColumns(target, targetSchema);

    const occupied: string[] = [];
    for (const t of newTables.keys()) {
      if (!(await hasRows(target, to(t)))) continue;
      if (t === 'app_settings') {
        const other = await target.query(
          `select 1 from ${to(t)} where not (key = $1 and updated_by_email = 'system') limit 1`,
          [AUTO_KEY],
        );
        if (!other.rows.length) continue;
      }
      occupied.push(t);
    }
    if (occupied.length) {
      log(`nothing done: Neon already has data in ${occupied.join(', ')}`);
      await target.query('ROLLBACK');
      await source.query('ROLLBACK');
      return false;
    }

    // Anything in the old database that has no home in Neon stops the copy.
    const missing: string[] = [];
    for (const [t, cols] of oldTables) {
      const newCols = newTables.get(t);
      const lost = newCols ? cols.filter((c) => !newCols.includes(c)) : cols;
      if ((!newCols || lost.length) && (await hasRows(source, from(t)))) {
        missing.push(newCols ? `${t} (columns: ${lost.join(', ')})` : `${t} (whole table)`);
      }
    }
    if (missing.length) throw new Error(`SCHEMA: Neon is missing: ${missing.join('; ')}`);

    // Replace the auto-created key only if the old database has its own.
    if (oldTables.has('app_settings') && newTables.has('app_settings')) {
      const old = await source.query(`select 1 from ${from('app_settings')} where key = $1`, [AUTO_KEY]);
      if (old.rows.length) await target.query(`delete from ${to('app_settings')} where key = $1`, [AUTO_KEY]);
    }

    // Parents before children.
    const fks = await target.query(
      `select cl.relname child, pr.relname parent from pg_constraint c
       join pg_class cl on cl.oid = c.conrelid join pg_class pr on pr.oid = c.confrelid
       join pg_namespace n on n.oid = cl.relnamespace where c.contype = 'f' and n.nspname = $1`,
      [targetSchema],
    );
    const order: string[] = [];
    const seen = new Set<string>();
    const visit = (t: string) => {
      if (seen.has(t)) return;
      seen.add(t);
      for (const fk of fks.rows) if (fk.child === t) visit(fk.parent);
      order.push(t);
    };
    [...newTables.keys()].forEach(visit);

    for (const t of order) {
      const oldCols = oldTables.get(t);
      if (!oldCols) {
        log(`${t}: not in the old database, left as is`);
        continue;
      }
      const cols = newTables.get(t)!.filter((c) => oldCols.includes(c));
      if (!cols.length) continue;
      const before = Number((await target.query(`select count(*) n from ${to(t)}`)).rows[0].n);
      // Everything travels as text so Postgres re-parses it exactly (keeps timestamp microseconds).
      await source.query(
        `DECLARE copy_cursor NO SCROLL CURSOR FOR select ${cols.map((c) => `${ident(c)}::text as ${ident(c)}`).join(', ')} from ${from(t)}`,
      );
      let copied = 0;
      for (;;) {
        const { rows } = await source.query('FETCH 200 FROM copy_cursor');
        if (!rows.length) break;
        const params: unknown[] = [];
        const tuples = rows.map(
          (row) => `(${cols.map((c) => `$${params.push(row[c])}`).join(', ')})`,
        );
        await target.query(
          `insert into ${to(t)} (${cols.map(ident).join(', ')}) overriding system value values ${tuples.join(', ')}`,
          params,
        );
        copied += rows.length;
      }
      await source.query('CLOSE copy_cursor');
      const after = Number((await target.query(`select count(*) n from ${to(t)}`)).rows[0].n);
      if (after - before !== copied) throw new Error(`COUNT: ${t} copied ${copied}, Neon gained ${after - before}`);
      log(`${t}: ${copied} rows copied, ${after} in Neon`);
    }

    // Move each sequence past both the copied ids and the old database's last issued value.
    const oldSeqs = await source.query(
      'select sequencename s, last_value v from pg_sequences where schemaname = $1',
      [sourceSchema],
    );
    const seqs = await target.query(
      `select s.relname seq, t.relname tbl, a.attname col from pg_class s
       join pg_namespace n on n.oid = s.relnamespace
       join pg_depend d on d.objid = s.oid and d.deptype in ('a', 'i')
       join pg_class t on t.oid = d.refobjid
       join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
       where s.relkind = 'S' and n.nspname = $1`,
      [targetSchema],
    );
    for (const { seq, tbl, col } of seqs.rows) {
      const oldValue = oldSeqs.rows.find((r) => r.s === seq)?.v ?? 0;
      await target.query(
        `select setval($1::regclass, greatest(coalesce((select max(${ident(col)}) from ${to(tbl)}), 0), $2::bigint) + 1, false)`,
        [to(seq), oldValue],
      );
    }
    log(`${seqs.rows.length} sequences re-synced`);

    await target.query('COMMIT');
    await source.query('ROLLBACK');
    return true;
  } catch (error) {
    await target.query('ROLLBACK').catch(() => {});
    await source.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

/** Safe to call on every start: never throws, and does nothing unless NEON_MIGRATION_URL is set. */
export async function migrateToNeonOnce() {
  const url = process.env.NEON_MIGRATION_URL?.trim();
  if (!url) return;
  const log: Log = (message) => console.log(`[neon-migration] ${message}`);
  if (process.env.DATABASE_URL || process.env.SQL_DB_NAME !== PRODUCTION_DB) {
    log(`skipped: needs SQL_DB_NAME=${PRODUCTION_DB} and no DATABASE_URL`);
    return;
  }

  let source: pg.Client | undefined;
  let target: pg.Client | undefined;
  try {
    source = new pg.Client({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      connectionTimeoutMillis: 15000,
    });
    target = new pg.Client({ connectionString: url, connectionTimeoutMillis: 30000 });
    source.on('error', () => {});
    target.on('error', () => {});
    log('connecting');
    await source.connect();
    await target.connect();
    log('started');
    if (await copyDatabase(source, target, log)) log('SUCCESS: committed to Neon');
  } catch (error) {
    // Postgres messages and details can quote row values, so log only identifiers.
    const e = error as { message?: string; code?: string; table?: string; column?: string; constraint?: string };
    const own = /^(SCHEMA|COUNT):/.test(e.message ?? '');
    log(
      `FAILED, nothing written: ${own ? e.message : `code=${e.code} table=${e.table} column=${e.column} constraint=${e.constraint}`}`,
    );
  } finally {
    await source?.end().catch(() => {});
    await target?.end().catch(() => {});
>>>>>>> Stashed changes
  }
}
