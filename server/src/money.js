import { tx } from './db.js';
import { fail } from './errors.js';
import { RULES } from './config.js';

// Customer's payment arrived: move the job into escrow and record it. Safe to call twice.
export async function markPaid(jobId, ref) {
  return tx(async (c) => {
    const { rows } = await c.query(
      // The worker's arrival deadline starts now (see noShowAfterHours).
      `UPDATE jobs SET status = 'escrow', payment_ref = $2, arrive_by = NOW() + make_interval(hours => $3)
        WHERE id = $1 AND status = 'agreed' RETURNING *`,
      [jobId, ref, RULES.noShowAfterHours],
    );
    if (!rows[0]) return false;
    await c.query(
      `INSERT INTO ledger_entries (job_id, kind, amount, note) VALUES ($1, 'payment_in', $2, $3)`,
      [jobId, rows[0].price, `Customer payment held in escrow (${ref})`],
    );
    return true;
  });
}

// The worker never arrived (no before photo): close the job and refund the customer in full.
// Must run inside tx() with the job row locked.
export async function refundNoShow(c, job) {
  const { rowCount } = await c.query(
    `UPDATE jobs SET status = 'refunded', no_show = TRUE, closed_at = NOW()
      WHERE id = $1 AND status = 'escrow' AND before_photo IS NULL AND arrive_by <= NOW()`,
    [job.id],
  );
  if (!rowCount) fail(409, 'The worker has already started this job, so it can’t be cancelled as a no-show.');
  await c.query(
    `INSERT INTO ledger_entries (job_id, kind, amount, note) VALUES ($1, 'refund', $2, $3)`,
    [job.id, job.price, 'Worker didn’t show up: full refund to customer'],
  );
}

// Pay out a job that is in review or disputed. Must run inside tx() with the job row locked.
// workerAmount = what the worker gets; the rest goes back to the customer.
export async function settle(c, job, workerAmount, note) {
  const refund = job.price - workerAmount;
  const status = workerAmount === job.price ? 'released' : workerAmount === 0 ? 'refunded' : 'split';
  const { rowCount } = await c.query(
    `UPDATE jobs SET status = $2, closed_at = NOW() WHERE id = $1 AND status IN ('review', 'disputed')`,
    [job.id, status],
  );
  if (!rowCount) fail(409, 'This job has already been settled.');

  if (workerAmount > 0) {
    await c.query(
      `UPDATE worker_profiles SET wallet_balance = wallet_balance + $2, jobs_done = jobs_done + 1 WHERE user_id = $1`,
      [job.worker_id, workerAmount],
    );
    await c.query(
      `INSERT INTO ledger_entries (job_id, kind, amount, note) VALUES ($1, 'release', $2, $3)`,
      [job.id, workerAmount, note],
    );
  }
  if (refund > 0) {
    // In the sandbox this is only recorded in the ledger. With live payments you would
    // also call PayMongo's refund API here.
    await c.query(
      `INSERT INTO ledger_entries (job_id, kind, amount, note) VALUES ($1, 'refund', $2, $3)`,
      [job.id, refund, 'Refund to customer'],
    );
  }
  return status;
}
