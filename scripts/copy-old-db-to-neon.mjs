// One-off: copy all data from the old Postgres into Neon (schema must already exist: drizzle-kit push).
// Usage (PowerShell), from the project folder:
//   $env:OLD_DATABASE_URL = "postgresql://USER:PASSWORD@HOST:5432/DBNAME"   # old DB
//   node scripts/copy-old-db-to-neon.mjs --yes     # target = DATABASE_URL_UNPOOLED from .env.local
// WARNING: empties every table in Neon's public schema first, then copies. Re-runnable.
// Set OLD_DB_SSL=1 if the old database requires SSL.
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ path: ['.env.local', '.env'] });
const oldUrl = process.env.OLD_DATABASE_URL;
const newUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!oldUrl || !newUrl) throw new Error('Set OLD_DATABASE_URL, and DATABASE_URL_UNPOOLED in .env.local');
if (!process.argv.includes('--yes')) throw new Error('Pass --yes to confirm: this empties all Neon public tables first.');

const oldDb = new pg.Client({
  connectionString: oldUrl,
  ssl: process.env.OLD_DB_SSL === '1' ? { rejectUnauthorized: false } : undefined,
});
const newDb = new pg.Client({ connectionString: newUrl });
await oldDb.connect();
await newDb.connect();

const q = (c, text, params) => c.query(text, params).then((r) => r.rows);
const listTables = `select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'`;
const tablesNew = (await q(newDb, listTables)).map((r) => r.table_name);
const tablesOld = new Set((await q(oldDb, listTables)).map((r) => r.table_name));

// FK-safe order: parents before children.
const fks = await q(
  newDb,
  `select cl.relname child, pr.relname parent from pg_constraint c
   join pg_class cl on cl.oid=c.conrelid join pg_class pr on pr.oid=c.confrelid
   join pg_namespace n on n.oid=cl.relnamespace where c.contype='f' and n.nspname='public'`,
);
const deps = new Map(tablesNew.map((t) => [t, new Set()]));
for (const { child, parent } of fks) if (child !== parent && deps.has(child)) deps.get(child).add(parent);
const order = [];
const seen = new Set();
const visit = (t) => {
  if (seen.has(t)) return;
  seen.add(t);
  for (const p of deps.get(t) ?? []) visit(p);
  order.push(t);
};
tablesNew.forEach(visit);

await newDb.query(`TRUNCATE ${tablesNew.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);

for (const t of order) {
  if (!tablesOld.has(t)) {
    console.log(`skip ${t} (not in old DB)`);
    continue;
  }
  const colsNew = await q(
    newDb,
    `select column_name, data_type from information_schema.columns where table_schema='public' and table_name=$1`,
    [t],
  );
  const colsOld = new Set(
    (await q(oldDb, `select column_name from information_schema.columns where table_schema='public' and table_name=$1`, [t])).map(
      (r) => r.column_name,
    ),
  );
  const cols = colsNew.filter((c) => colsOld.has(c.column_name));
  if (!cols.length) continue;
  const rows = (await oldDb.query(`select ${cols.map((c) => `"${c.column_name}"`).join(', ')} from "${t}"`)).rows;
  const isJson = cols.map((c) => c.data_type === 'json' || c.data_type === 'jsonb');
  const per = 500;
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per);
    const params = [];
    const tuples = chunk.map(
      (row) =>
        `(${cols
          .map((c, j) => {
            const v = row[c.column_name];
            params.push(isJson[j] && v !== null ? JSON.stringify(v) : v);
            return `$${params.length}`;
          })
          .join(', ')})`,
    );
    await newDb.query(
      `insert into "${t}" (${cols.map((c) => `"${c.column_name}"`).join(', ')}) values ${tuples.join(', ')}`,
      params,
    );
  }
  console.log(`${t}: ${rows.length} rows`);
}

// Re-sync serial/identity sequences.
const seqs = await q(
  newDb,
  `select s.relname seq, t.relname tbl, a.attname col from pg_class s
   join pg_depend d on d.objid=s.oid join pg_class t on t.oid=d.refobjid
   join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid where s.relkind='S'`,
);
for (const { seq, tbl, col } of seqs) {
  await newDb.query(`select setval('"${seq}"', coalesce((select max("${col}") from "${tbl}"), 0) + 1, false)`);
}
console.log('done');
await oldDb.end();
await newDb.end();
