import { Router } from 'express';
import { asc, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { subjects } from '../../db/schema.ts';
import { getRealtime } from '../realtime.ts';

const router = Router();

// Public curriculum data only (no user data). Returns a sealed live query the client subscribes to
// via NEON_REALTIME_URL; the client cannot read or alter the SQL.
router.post('/subjects/live', async (_req, res) => {
  const realtime = getRealtime();
  if (!realtime) return res.status(503).json({ error: 'Realtime not configured' });
  try {
    const sealed = await realtime.seal({
      query: db
        .select({
          id: subjects.id,
          slug: subjects.slug,
          name: subjects.name,
          description: subjects.description,
          sort_order: sql<number>`${subjects.sortOrder}`.as('sort_order'),
        })
        .from(subjects).orderBy(asc(subjects.sortOrder)),
    });
    res.json({ url: process.env.NEON_REALTIME_URL, sealed });
  } catch (e) {
    console.error('realtime seal failed', e);
    res.status(500).json({ error: 'Failed to seal query' });
  }
});

export default router;
