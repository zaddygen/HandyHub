import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { fail } from '../errors.js';
import fs from 'node:fs';
import path from 'node:path';
import { RULES, RATING_SQL, COUNTED_REVIEWS_SQL, BARANGAYS, isNewWorker } from '../config.js';
import { workerRecord } from '../record.js';
import { imageUpload, publicUrl, PUBLIC_DIR } from '../upload.js';

const r = Router();

/* ---------- profile: barangay and picture ---------- */

r.patch('/profile', auth('customer', 'worker'), async (req, res) => {
  const barangay = String(req.body?.barangay || '');
  if (!BARANGAYS.includes(barangay)) fail(400, 'Choose your barangay.');
  await query('UPDATE users SET barangay = $2 WHERE id = $1', [req.user.id, barangay]);
  res.json({ ok: true });
});

// Deletes a replaced or removed picture from disk (only our own public uploads).
function removeOldPhoto(url) {
  if (!url?.startsWith('/uploads/public/')) return;
  fs.unlink(path.join(PUBLIC_DIR, path.basename(url)), () => {});
}

r.post('/photo', auth('customer', 'worker'), imageUpload.single('photo'), async (req, res) => {
  if (!req.file) fail(400, 'Choose a photo first.');
  const { rows } = await query(
    `UPDATE users u SET photo = $2 FROM (SELECT photo FROM users WHERE id = $1) old
      WHERE u.id = $1 RETURNING old.photo AS old_photo, u.photo`,
    [req.user.id, publicUrl(req.file)],
  );
  removeOldPhoto(rows[0]?.old_photo);
  res.json({ photo: rows[0].photo });
});

r.delete('/photo', auth('customer', 'worker'), async (req, res) => {
  const { rows } = await query(
    `UPDATE users u SET photo = NULL FROM (SELECT photo FROM users WHERE id = $1) old WHERE u.id = $1 RETURNING old.photo AS old_photo`,
    [req.user.id],
  );
  removeOldPhoto(rows[0]?.old_photo);
  res.json({ ok: true });
});

// Worker wallet, job-size limit and barangay trust badges
r.get('/wallet', auth('worker'), async (req, res) => {
  const id = req.user.id;
  const [prof, trust, ledger, record] = await Promise.all([
    query(
      `SELECT wp.wallet_balance, wp.jobs_done, wp.cert_status, wp.cert_name,
              COALESCE((SELECT ${RATING_SQL} FROM reviews WHERE worker_id = $1), 0)::float AS rating,
              (SELECT ${COUNTED_REVIEWS_SQL}::int FROM reviews WHERE worker_id = $1) AS review_count,
              (SELECT COUNT(*)::int FROM reviews WHERE worker_id = $1 AND half_weight AND NOT excluded) AS half_weight_reviews
         FROM worker_profiles wp WHERE wp.user_id = $1`,
      [id],
    ),
    query(
      `SELECT b.barangay,
              (SELECT COUNT(DISTINCT j.customer_id)::int FROM jobs j JOIN users c ON c.id = j.customer_id
                WHERE j.worker_id = $1 AND j.status IN ('released', 'split') AND c.barangay = b.barangay) AS hires,
              (SELECT COUNT(DISTINCT v.customer_id)::int FROM vouches v WHERE v.worker_id = $1 AND v.barangay = b.barangay) AS vouches
         FROM (SELECT c.barangay FROM jobs j JOIN users c ON c.id = j.customer_id
                WHERE j.worker_id = $1 AND j.status IN ('released', 'split')
               UNION SELECT barangay FROM vouches WHERE worker_id = $1) b
        ORDER BY 3 DESC, 2 DESC`,
      [id],
    ),
    query(
      `SELECT l.job_id, l.amount, l.note, l.created_at FROM ledger_entries l JOIN jobs j ON j.id = l.job_id
        WHERE j.worker_id = $1 AND l.kind = 'release' ORDER BY l.created_at DESC LIMIT 20`,
      [id],
    ),
    workerRecord(id, { forWorker: true }),
  ]);
  const p = prof.rows[0];
  res.json({
    ...p,
    rating: Math.round(p.rating * 10) / 10,
    is_new: isNewWorker(p.jobs_done, p.rating),
    rules: {
      newWorkerCap: RULES.newWorkerCap, newWorkerMinJobs: RULES.newWorkerMinJobs, newWorkerMinRating: RULES.newWorkerMinRating,
      trustVouches: RULES.trustVouches, appealMaxStars: RULES.appealMaxStars, appealDays: RULES.appealDays,
    },
    barangays: trust.rows.map((b) => ({ ...b, trusted: b.vouches >= RULES.trustVouches })),
    payouts: ledger.rows,
    ...record,
  });
});

// Worker: appeal a low review. An admin decides; until then the review still counts.
r.post('/reviews/:id/appeal', auth('worker'), async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 10) fail(400, 'Explain in a sentence or two why this review is unfair.');
  const { rows } = await query('SELECT * FROM reviews WHERE id = $1 AND worker_id = $2', [Number(req.params.id) || 0, req.user.id]);
  const review = rows[0];
  if (!review) fail(404, 'Review not found.');
  if (review.stars > RULES.appealMaxStars) fail(400, `You can appeal reviews with ${RULES.appealMaxStars} stars or fewer.`);
  if (Date.now() - new Date(review.created_at).getTime() > RULES.appealDays * 24 * 3600e3) {
    fail(400, `Appeals must be sent within ${RULES.appealDays} days of the review.`);
  }
  const ins = await query(
    `INSERT INTO review_appeals (review_id, worker_id, reason) VALUES ($1, $2, $3) ON CONFLICT (review_id) DO NOTHING`,
    [review.id, req.user.id, reason.slice(0, 1000)],
  );
  if (!ins.rowCount) fail(409, 'You already appealed this review.');
  res.status(201).json({ ok: true });
});

export default r;
