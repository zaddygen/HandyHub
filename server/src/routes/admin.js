import { Router } from 'express';
import path from 'node:path';
import { query, tx } from '../db.js';
import bcrypt from 'bcryptjs';
import { auth } from '../auth.js';
import { fail } from '../errors.js';
import { RULES, RATING_SQL } from '../config.js';
import { PRIVATE_DIR } from '../upload.js';
import { settle } from '../money.js';

const r = Router();
// auth() also checks that the account is still on and the login is newer than the last password change.
r.use(auth('admin'));

/* ---------- worker verification ---------- */

r.get('/pending-workers', async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.barangay, u.created_at, wp.trade, wp.cert_name, wp.quiz_score,
            wp.id_doc, wp.cert_doc, wp.cert_status,
            COALESCE((SELECT json_agg(p.path ORDER BY p.id) FROM worker_photos p WHERE p.worker_id = u.id), '[]') AS photos
       FROM users u JOIN worker_profiles wp ON wp.user_id = u.id
      WHERE wp.status = 'pending' ORDER BY u.created_at`,
  );
  // Verified workers who uploaded a certificate later
  const certs = await query(
    `SELECT u.id, u.name, u.email, u.barangay, wp.trade, wp.cert_name, wp.cert_doc
       FROM users u JOIN worker_profiles wp ON wp.user_id = u.id
      WHERE wp.status = 'verified' AND wp.cert_status = 'pending' ORDER BY u.name`,
  );
  res.json({
    rules: { quizPass: RULES.quizPass, minPastPhotos: RULES.minPastPhotos },
    // The certificate is optional, so it isn't part of "ready".
    workers: rows.map((w) => ({
      ...w,
      ready: Boolean(w.id_doc && (w.quiz_score ?? 0) >= RULES.quizPass && w.photos.length >= RULES.minPastPhotos),
    })),
    certificates: certs.rows,
  });
});

// ID and certificate files are private: only admins can open them.
r.get('/files/:name', (req, res) => {
  const name = path.basename(req.params.name);
  res.sendFile(path.join(PRIVATE_DIR, name), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'File not found.' });
  });
});

r.post('/workers/:id/approve', async (req, res) => {
  const { rows } = await query(
    `SELECT wp.*, (SELECT COUNT(*)::int FROM worker_photos p WHERE p.worker_id = wp.user_id) AS photos
       FROM worker_profiles wp WHERE wp.user_id = $1`,
    [Number(req.params.id) || 0],
  );
  const w = rows[0];
  if (!w) fail(404, 'Worker not found.');
  if (w.status !== 'pending') fail(409, 'This worker was already reviewed.');
  if (!w.id_doc) fail(400, 'The government ID is required.');
  if ((w.quiz_score ?? 0) < RULES.quizPass) fail(400, 'The worker hasn’t passed the skill quiz yet.');
  if (w.photos < RULES.minPastPhotos) fail(400, `At least ${RULES.minPastPhotos} past-work photos are required.`);
  // If a certificate was uploaded, the admin also says whether it's genuine (certValid) → TESDA badge or not.
  const certStatus = w.cert_doc ? (req.body?.certValid ? 'verified' : 'rejected') : null;
  await query(`UPDATE worker_profiles SET status = 'verified', cert_status = $2 WHERE user_id = $1`, [w.user_id, certStatus]);
  res.json({ ok: true, certStatus });
});

// A certificate uploaded after approval: valid → "TESDA certified" badge.
r.post('/workers/:id/cert', async (req, res) => {
  const { rowCount } = await query(
    `UPDATE worker_profiles SET cert_status = $2 WHERE user_id = $1 AND cert_status = 'pending' AND cert_doc IS NOT NULL`,
    [Number(req.params.id) || 0, req.body?.valid ? 'verified' : 'rejected'],
  );
  if (!rowCount) fail(409, 'This certificate was already checked.');
  res.json({ ok: true });
});

r.post('/workers/:id/reject', async (req, res) => {
  const { rowCount } = await query(
    `UPDATE worker_profiles SET status = 'rejected', rejected_reason = 'admin', rejected_at = NOW(), reapply_sim_hours = 0 WHERE user_id = $1 AND status = 'pending'`,
    [Number(req.params.id) || 0],
  );
  if (!rowCount) fail(409, 'This worker was already reviewed.');
  res.json({ ok: true });
});

/* ---------- disputes ---------- */

r.get('/disputes', async (req, res) => {
  const { rows } = await query(
    `SELECT j.*, d.reason, d.video_path, d.created_at AS disputed_at, d.worker_reply, d.worker_reply_photo, d.replied_at,
            d.assigned_admin_id, au.name AS assigned_admin_name,
            cu.name AS customer_name, cu.barangay AS customer_barangay, cu.strikes AS customer_strikes,
            wu.name AS worker_name, wp.trade,
            COALESCE((SELECT json_agg(json_build_object('id', m.id, 'audience', m.audience, 'body', m.body,
                                                       'created_at', m.created_at, 'admin_name', mu.name) ORDER BY m.id)
                        FROM dispute_messages m JOIN users mu ON mu.id = m.admin_id
                       WHERE m.job_id = j.id), '[]') AS messages
       FROM jobs j
       JOIN disputes d ON d.job_id = j.id
       JOIN users cu ON cu.id = j.customer_id
       JOIN users wu ON wu.id = j.worker_id
       JOIN worker_profiles wp ON wp.user_id = j.worker_id
       LEFT JOIN users au ON au.id = d.assigned_admin_id
      WHERE j.status = 'disputed' ORDER BY d.created_at`,
  );
  res.json({ me: req.user.id, rules: { strikeWarn: RULES.strikeWarn, strikeLimit: RULES.strikeLimit }, disputes: rows });
});

// Take a dispute ("I'll handle this"), or let go of it. Taking one another admin holds is allowed,
// for when someone is away; the page asks first.
r.post('/disputes/:jobId/assign', async (req, res) => {
  const to = req.body?.release ? null : req.user.id;
  const { rowCount } = await query(
    `UPDATE disputes d SET assigned_admin_id = $2
       FROM jobs j WHERE d.job_id = j.id AND j.id = $1 AND j.status = 'disputed'`,
    [Number(req.params.jobId) || 0, to],
  );
  if (!rowCount) fail(409, 'This dispute is already decided.');
  res.json({ ok: true });
});

// A message to the customer, the worker, or both, shown on their job card.
r.post('/disputes/:jobId/messages', async (req, res) => {
  const audience = req.body?.audience;
  const body = String(req.body?.body || '').trim();
  if (!['both', 'customer', 'worker'].includes(audience)) fail(400, 'Choose who should see the message.');
  if (body.length < 2) fail(400, 'Write a message first.');
  const { rows } = await query(
    `INSERT INTO dispute_messages (job_id, admin_id, audience, body)
     SELECT d.job_id, $2, $3, $4 FROM disputes d JOIN jobs j ON j.id = d.job_id
      WHERE d.job_id = $1 AND j.status = 'disputed'
     RETURNING id`,
    [Number(req.params.jobId) || 0, req.user.id, audience, body.slice(0, 1000)],
  );
  if (!rows[0]) fail(409, 'This dispute is already decided, so messages are closed.');
  res.status(201).json({ ok: true });
});

// outcome: 'worker' (work was done correctly), 'refund', or 'split' with workerShare as a percent
r.post('/disputes/:jobId/decide', async (req, res) => {
  const { outcome } = req.body || {};
  if (!['worker', 'refund', 'split'].includes(outcome)) fail(400, 'Choose a decision.');
  const result = await tx(async (c) => {
    const job = (await c.query('SELECT * FROM jobs WHERE id = $1 FOR UPDATE', [Number(req.params.jobId) || 0])).rows[0];
    if (!job) fail(404, 'Job not found.');
    if (job.status !== 'disputed') fail(409, 'This dispute is already decided.');
    let workerAmount = job.price;
    if (outcome === 'refund') workerAmount = 0;
    if (outcome === 'split') {
      const pct = Math.min(99, Math.max(1, Math.round(Number(req.body.workerShare) || 50)));
      workerAmount = Math.round((job.price * pct) / 100);
    }
    const note = outcome === 'worker' ? 'Admin ruled the work was done correctly' : outcome === 'split' ? 'Admin split the payment' : 'Admin refunded the customer';
    await settle(c, job, workerAmount, note);
    await c.query('UPDATE jobs SET ruling = $2 WHERE id = $1', [job.id, outcome]);
    await c.query('UPDATE disputes SET worker_share = $2, decided_at = NOW(), decided_by = $3 WHERE job_id = $1',
      [job.id, workerAmount, req.user.id]);
    let customer = null;
    if (outcome === 'worker') {
      // A rejected complaint counts against the customer.
      customer = (await c.query(
        `UPDATE users SET strikes = strikes + 1, restricted = (strikes + 1 >= $2) OR restricted
          WHERE id = $1 RETURNING strikes, restricted`,
        [job.customer_id, RULES.strikeLimit],
      )).rows[0];
    }
    return { workerAmount, refund: job.price - workerAmount, customer };
  });
  res.json(result);
});

/* ---------- review appeals ---------- */

r.get('/appeals', async (req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.reason, a.created_at AS appealed_at,
            rv.stars, rv.comment, rv.created_at AS reviewed_at, rv.no_show, rv.half_weight,
            j.id AS job_id, j.title, j.price, j.status, j.ruling, j.issue_photo,
            j.before_photo, j.before_at, j.after_photo, j.after_at,
            cu.name AS customer_name, cu.barangay AS customer_barangay,
            wu.name AS worker_name, wp.trade,
            (SELECT ${RATING_SQL} FROM reviews x WHERE x.worker_id = rv.worker_id)::float AS rating_now,
            (SELECT ${RATING_SQL} FROM reviews x WHERE x.worker_id = rv.worker_id AND x.id <> rv.id)::float AS rating_without
       FROM review_appeals a
       JOIN reviews rv ON rv.id = a.review_id
       JOIN jobs j ON j.id = rv.job_id
       JOIN users cu ON cu.id = rv.customer_id
       JOIN users wu ON wu.id = rv.worker_id
       JOIN worker_profiles wp ON wp.user_id = rv.worker_id
      WHERE a.status = 'pending' ORDER BY a.created_at`,
  );
  res.json({ appeals: rows });
});

// outcome: 'kept' (review stays and counts), 'not_counted' (stays visible, left out of the rating),
// 'removed' (hidden and not counted, for fake or abusive reviews)
r.post('/appeals/:id/decide', async (req, res) => {
  const { outcome } = req.body || {};
  if (!['kept', 'not_counted', 'removed'].includes(outcome)) fail(400, 'Choose a decision.');
  const text = (v) => String(v || '').trim().slice(0, 500) || null;
  await tx(async (c) => {
    const { rows } = await c.query(
      `UPDATE review_appeals SET status = $2, admin_id = $3, admin_note = $4, customer_note = $5, decided_at = NOW()
        WHERE id = $1 AND status = 'pending' RETURNING review_id`,
      [Number(req.params.id) || 0, outcome, req.user.id, text(req.body?.note), text(req.body?.customerNote)],
    );
    if (!rows[0]) fail(409, 'This appeal was already decided.');
    if (outcome !== 'kept') {
      await c.query('UPDATE reviews SET excluded = TRUE, hidden = $2 WHERE id = $1', [rows[0].review_id, outcome === 'removed']);
    }
  });
  res.json({ ok: true });
});

/* ---------- customers ---------- */

r.get('/customers', async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.barangay, u.strikes, u.restricted,
            (SELECT COUNT(*)::int FROM jobs j WHERE j.customer_id = u.id) AS jobs
       FROM users u WHERE u.role = 'customer'
      ORDER BY u.restricted DESC, u.strikes DESC, u.name`,
  );
  res.json({ rules: { strikeWarn: RULES.strikeWarn, strikeLimit: RULES.strikeLimit }, customers: rows });
});

r.post('/customers/:id/lift', async (req, res) => {
  // Bookings resume; the customer stays on warning.
  const { rowCount } = await query(
    `UPDATE users SET restricted = FALSE, strikes = LEAST(strikes, $2) WHERE id = $1 AND role = 'customer'`,
    [Number(req.params.id) || 0, RULES.strikeWarn],
  );
  if (!rowCount) fail(404, 'Customer not found.');
  res.json({ ok: true });
});

/* ---------- admin accounts ---------- */

r.get('/admins', async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.active, u.created_at,
            (SELECT COUNT(*)::int FROM disputes d JOIN jobs j ON j.id = d.job_id
              WHERE d.assigned_admin_id = u.id AND j.status = 'disputed') AS open_disputes,
            (SELECT COUNT(*)::int FROM disputes d WHERE d.decided_by = u.id) AS decided
       FROM users u WHERE u.role = 'admin'
      ORDER BY u.active DESC, u.name`,
  );
  res.json({ me: req.user.id, admins: rows });
});

r.post('/admins', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!name) fail(400, 'Enter the admin’s name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  if (password.length < 8) fail(400, 'The starting password needs at least 8 characters.');
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await query(
    `INSERT INTO users (email, password_hash, role, name) VALUES ($1, $2, 'admin', $3)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [email, hash, name],
  );
  if (!rows[0]) fail(409, 'That email already has an account.');
  res.status(201).json({ ok: true });
});

// Turning an admin off keeps their name on past messages and decisions; their open disputes go back to the queue.
r.post('/admins/:id/deactivate', async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (id === req.user.id) fail(400, 'You can’t turn off your own account.');
  await tx(async (c) => {
    // Lock the admin rows so two admins can't turn each other off at the same moment.
    const { rows } = await c.query(`SELECT id FROM users WHERE role = 'admin' AND active FOR UPDATE`);
    if (!rows.some((a) => a.id === req.user.id)) fail(401, 'This admin account was turned off.');
    if (!rows.some((a) => a.id === id)) fail(404, 'Admin not found, or already turned off.');
    await c.query('UPDATE users SET active = FALSE WHERE id = $1', [id]);
    await c.query(
      `UPDATE disputes d SET assigned_admin_id = NULL FROM jobs j
        WHERE d.job_id = j.id AND d.assigned_admin_id = $1 AND j.status = 'disputed'`,
      [id],
    );
  });
  res.json({ ok: true });
});

r.post('/admins/:id/reactivate', async (req, res) => {
  const { rowCount } = await query(
    `UPDATE users SET active = TRUE WHERE id = $1 AND role = 'admin' AND NOT active`,
    [Number(req.params.id) || 0],
  );
  if (!rowCount) fail(404, 'Admin not found, or already active.');
  res.json({ ok: true });
});

/* ---------- overview ---------- */

r.get('/overview', async (req, res) => {
  const [money, statuses, workers, ledger] = await Promise.all([
    query(`SELECT
             COALESCE((SELECT SUM(price) FROM jobs WHERE status IN ('escrow', 'working', 'review', 'disputed')), 0)::int AS held,
             COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE kind = 'release'), 0)::int AS released,
             COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE kind = 'refund'), 0)::int AS refunded`),
    query(`SELECT status, COUNT(*)::int AS n FROM jobs GROUP BY status ORDER BY n DESC`),
    query(`SELECT status, COUNT(*)::int AS n FROM worker_profiles GROUP BY status`),
    query(`SELECT id, job_id, kind, amount, note, created_at FROM ledger_entries ORDER BY created_at DESC, id DESC LIMIT 25`),
  ]);
  res.json({ money: money.rows[0], jobs: statuses.rows, workers: workers.rows, ledger: ledger.rows });
});

export default r;
