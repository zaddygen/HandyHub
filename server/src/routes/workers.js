import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { fail } from '../errors.js';
import { RULES, RATING_SQL, COUNTED_REVIEWS_SQL, BUSY_STATUSES, isNewWorker } from '../config.js';
import { workerRecord } from '../record.js';

const r = Router();

// Verified workers with their rating and trust numbers for one barangay ($1).
// Only counts are shared: no customer names or addresses.
const WORKER_CARD = `
  SELECT u.id, u.name, u.barangay AS area, u.photo, wp.trade, wp.jobs_done, wp.quiz_score,
         COALESCE(wp.cert_status = 'verified', FALSE) AS tesda,
         CASE WHEN wp.cert_status = 'verified' THEN wp.cert_name END AS cert_name,
         (SELECT COUNT(*)::int FROM worker_photos p WHERE p.worker_id = u.id) AS past_photos,
         COALESCE(rt.rating, 0)::float AS rating,
         COALESCE(rt.n, 0)::int AS review_count,
         (SELECT COUNT(DISTINCT j.customer_id)::int FROM jobs j JOIN users c ON c.id = j.customer_id
           WHERE j.worker_id = u.id AND j.status IN ('released', 'split') AND c.barangay = $1) AS hires_here,
         (SELECT COUNT(DISTINCT v.customer_id)::int FROM vouches v
           WHERE v.worker_id = u.id AND v.barangay = $1) AS vouches_here,
         EXISTS (SELECT 1 FROM jobs bj WHERE bj.worker_id = u.id
                  AND bj.status IN (${BUSY_STATUSES.map((s) => `'${s}'`).join(', ')})) AS busy
    FROM users u
    JOIN worker_profiles wp ON wp.user_id = u.id
    LEFT JOIN LATERAL (SELECT ${RATING_SQL} AS rating, ${COUNTED_REVIEWS_SQL} AS n FROM reviews WHERE worker_id = u.id) rt ON TRUE
   WHERE wp.status = 'verified'`;

const decorate = (w) => ({
  ...w,
  rating: Math.round(w.rating * 10) / 10,
  is_new: isNewWorker(w.jobs_done, w.rating),
  trusted: w.vouches_here >= RULES.trustVouches,
});

async function myBarangay(req) {
  if (req.query.barangay) return String(req.query.barangay);
  const { rows } = await query('SELECT barangay FROM users WHERE id = $1', [req.user.id]);
  return rows[0]?.barangay || '';
}

r.get('/', auth(), async (req, res) => {
  const barangay = await myBarangay(req);
  const trade = req.query.trade && req.query.trade !== 'All' ? String(req.query.trade) : null;
  const { rows } = await query(
    `${WORKER_CARD} AND ($2::text IS NULL OR wp.trade = $2)
     ORDER BY busy, vouches_here DESC, hires_here DESC, rating DESC, u.name`,
    [barangay, trade],
  );
  res.json({ barangay, workers: rows.map(decorate) });
});

r.get('/:id', auth(), async (req, res) => {
  const barangay = await myBarangay(req);
  const { rows } = await query(`${WORKER_CARD} AND u.id = $2`, [barangay, Number(req.params.id) || 0]);
  if (!rows[0]) fail(404, 'Worker not found.');
  const [record, photos] = await Promise.all([
    workerRecord(rows[0].id),
    query('SELECT path FROM worker_photos WHERE worker_id = $1 ORDER BY id LIMIT 12', [rows[0].id]),
  ]);
  res.json({ barangay, worker: decorate(rows[0]), ...record, photos: photos.rows.map((p) => p.path) });
});

export default r;
