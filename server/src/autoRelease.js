import { query, tx } from './db.js';
import { settle } from './money.js';
import { RULES } from './config.js';

// Every minute: pay the worker for jobs whose approval window passed with no complaint.
export async function releaseExpiredJobs() {
  const { rows } = await query(
    `SELECT id FROM jobs WHERE status = 'review' AND done_at <= NOW() - ($1::numeric * INTERVAL '1 hour')`,
    [RULES.autoReleaseHours],
  );
  for (const { id } of rows) {
    try {
      await tx(async (c) => {
        const job = (await c.query(`SELECT * FROM jobs WHERE id = $1 FOR UPDATE`, [id])).rows[0];
        if (job?.status !== 'review') return;
        await settle(c, job, job.price, `Auto-released: no complaint within ${RULES.autoReleaseHours} hours`);
        console.log(`[auto-release] job #${id} paid to worker`);
      });
    } catch (err) {
      console.error(`[auto-release] job #${id} failed:`, err.message);
    }
  }
}

export function startAutoRelease() {
  releaseExpiredJobs().catch((e) => console.error('[auto-release]', e.message));
  return setInterval(() => releaseExpiredJobs().catch((e) => console.error('[auto-release]', e.message)), 60_000);
}
