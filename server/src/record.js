import { query } from './db.js';

// A worker's public track record: reviews, plus jobs where the admin upheld the customer's complaint
// (refunded or split). Customer names are never included; the page shows a blurred placeholder.
// forWorker = the worker's own page: also review ids, appeal status and reviews an admin removed.
export async function workerRecord(workerId, { forWorker = false } = {}) {
  const [reviews, disputes, noShows] = await Promise.all([
    query(
      `SELECT r.id, r.stars, r.comment, r.barangay, r.half_weight, r.no_show, r.excluded, r.hidden, r.created_at,
              a.status AS appeal_status, a.admin_note AS appeal_note
         FROM reviews r LEFT JOIN review_appeals a ON a.review_id = r.id
        WHERE r.worker_id = $1 AND ($2 OR NOT r.hidden)
        ORDER BY r.created_at DESC LIMIT 20`,
      [workerId, forWorker],
    ),
    query(
      `SELECT j.title, j.price, j.ruling, d.worker_share, d.reason, d.worker_reply, d.decided_at,
              cu.barangay
         FROM jobs j
         JOIN disputes d ON d.job_id = j.id
         JOIN users cu ON cu.id = j.customer_id
        WHERE j.worker_id = $1 AND j.ruling IN ('refund', 'split')
        ORDER BY d.decided_at DESC LIMIT 20`,
      [workerId],
    ),
    query('SELECT COUNT(*)::int AS n FROM jobs WHERE worker_id = $1 AND no_show', [workerId]),
  ]);
  const list = forWorker
    ? reviews.rows
    // Public profile: no ids and no appeal details, only whether the review still counts.
    : reviews.rows.map(({ id, hidden, appeal_status, appeal_note, ...r }) => r);
  return { reviews: list, upheld: disputes.rows, no_shows: noShows.rows[0].n };
}
