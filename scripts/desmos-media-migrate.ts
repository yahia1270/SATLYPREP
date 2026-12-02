// Migrates Desmos guide media away from permanent Firebase download-token URLs.
//
//   npx tsx scripts/desmos-media-migrate.ts                      # dry run: report only (default)
//   npx tsx scripts/desmos-media-migrate.ts --rewrite-db --confirm satlyprep
//   npx tsx scripts/desmos-media-migrate.ts --revoke-tokens --confirm satlyprep
//
// Order (see docs/security/ADMIN_CLAIMS.md): 1) deploy the signed-URL backend, 2) --rewrite-db,
// 3) wait for old browser tabs to reload (cached guides live <= 5 min), 4) --revoke-tokens.
// Revoking tokens invalidates every previously issued download-token URL, which is irreversible
// for those URLs. The report prints question ids and object names only.
import '../src/server/loadEnv.ts';
import { eq } from 'drizzle-orm';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { db, pool } from '../src/db/index.ts';
import { questions } from '../src/db/schema.ts';
import { planMediaMigration } from '../src/server/helpers/desmosMediaMigration.ts';
import { DESMOS_PREFIX } from '../src/server/helpers/desmosMediaRefs.ts';
import { configuredMediaBucketName, getMediaStorage } from '../src/server/services/mediaStorage.ts';

const args = process.argv.slice(2);
const rewriteDb = args.includes('--rewrite-db');
const revokeTokens = args.includes('--revoke-tokens');
const confirmIdx = args.indexOf('--confirm');
const confirmed = confirmIdx >= 0 && args[confirmIdx + 1] === firebaseConfig.projectId;

async function main() {
  if ((rewriteDb || revokeTokens) && !confirmed) {
    console.error(`Refusing to change anything: add --confirm ${firebaseConfig.projectId}`);
    process.exitCode = 2;
    return;
  }
  const bucket = configuredMediaBucketName();
  const rows = await db
    .select({
      id: questions.id,
      desmosImageUrl: questions.desmosImageUrl,
      desmosGuideMediaUrl: questions.desmosGuideMediaUrl,
    })
    .from(questions);
  const plan = planMediaMigration(rows, bucket);
  console.log(
    JSON.stringify(
      {
        bucket,
        questionsScanned: rows.length,
        legacyUrlsToRewrite: plan.length,
        byKind: plan.reduce<Record<string, number>>((acc, p) => {
          acc[p.legacyKind] = (acc[p.legacyKind] ?? 0) + 1;
          return acc;
        }, {}),
        questionIds: plan.map((p) => p.id),
        dryRun: !rewriteDb && !revokeTokens,
      },
      null,
      2
    )
  );

  if (rewriteDb) {
    for (const p of plan) {
      await db.update(questions).set(p.to).where(eq(questions.id, p.id));
    }
    console.log(`Rewrote ${plan.length} question(s) to internal /media/ references.`);
  }

  if (revokeTokens) {
    const storage = await getMediaStorage();
    // List every object under desmos-guides/ through the Admin SDK and clear its token metadata.
    const { getStorage } = await import('firebase-admin/storage');
    const [files] = await getStorage().bucket(bucket).getFiles({ prefix: DESMOS_PREFIX });
    let cleared = 0;
    for (const f of files) {
      await storage.clearDownloadTokens(f.name);
      cleared += 1;
    }
    console.log(`Cleared download tokens on ${cleared} object(s).`);
  }
  if (!rewriteDb && !revokeTokens) console.log('\nDRY RUN: nothing was changed.');
}

main()
  .catch((err) => {
    console.error('Migration failed:', (err as { code?: string })?.code ?? 'unknown error');
    process.exitCode = 1;
  })
  .finally(() => pool.end());
