import { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../auth.js';
import { fail } from '../errors.js';
import { RULES, RATING_SQL, BUSY_STATUSES, isNewWorker } from '../config.js';
import { imageUpload, issuePhotoUpload, videoUpload, publicUrl } from '../upload.js';
import { markPaid, settle, refundNoShow } from '../money.js';
import { releaseExpiredJobs } from '../autoRelease.js';
import { paymongoEnabled, createCheckout, isCheckoutPaid } from '../paymongo.js';

const r = Router();
const HOUR = 3600 * 1000;

/* ---------- helpers ---------- */

async function loadJob(db, id, user, { lock = false } = {}) {
  const { rows } = await db.query(`SELECT * FROM jobs WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [Number(id) || 0]);
  const job = rows[0];
  const mine = job && (user.role === 'admin'
    || (user.role === 'customer' && job.customer_id === user.id)
    || (user.role === 'worker' && job.worker_id === user.id));
  if (!mine) fail(404, 'Job not found.');
  return job;
}

// Change status only if the job is still in one of the expected states.
async function move(db, id, from, to, extraSql = '', extraParams = []) {
  const { rows } = await db.query(
    `UPDATE jobs SET status = $2${extraSql} WHERE id = $1 AND status = ANY($3) RETURNING *`,
    [id, to, from, ...extraParams],
  );
  if (!rows[0]) fail(409, 'This job has already moved on. Refresh the page and try again.');
  return rows[0];
}

async function workerSummary(workerId) {
  const { rows } = await query(
    `SELECT wp.jobs_done, wp.status,
            COALESCE((SELECT ${RATING_SQL} FROM reviews WHERE worker_id = $1), 0)::float AS rating
       FROM worker_profiles wp WHERE wp.user_id = $1`,
    [workerId],
  );
  if (!rows[0]) fail(404, 'Worker not found.');
  return { ...rows[0], is_new: isNewWorker(rows[0].jobs_done, rows[0].rating) };
}

// How far the arrival deadline may move: from (normal − arriveEarlierMaxHours) to (normal + arriveLaterMaxHours),
// where normal = payment time + noShowAfterHours.
function arriveWindow(paidAt) {
  if (!paidAt) return null;
  const normal = new Date(paidAt).getTime() + RULES.noShowAfterHours * HOUR;
  return { min: new Date(normal - RULES.arriveEarlierMaxHours * HOUR), max: new Date(normal + RULES.arriveLaterMaxHours * HOUR) };
}

async function paidAt(db, jobId) {
  const { rows } = await db.query(
    `SELECT MIN(created_at) AS paid_at FROM ledger_entries WHERE job_id = $1 AND kind = 'payment_in'`, [jobId]);
  return rows[0]?.paid_at || null;
}

const manila = (d) => new Date(d).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

// Reads a new arrival deadline from the request and checks it against the allowed window.
function readDeadline(raw, win) {
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) fail(400, 'Choose a date and time.');
  if (at < win.min || at > win.max) {
    fail(400, `Choose a time between ${manila(win.min)} and ${manila(win.max)}.`);
  }
  return at;
}

// Demo time travel is for development and presentations only.
const demoTools = () => process.env.NODE_ENV !== 'production';

// One job at a time: true if the worker has no other job between "agreed" and the after photo.
// Inside tx() it also locks the worker's profile row, so two customers can't book them at the same moment.
async function workerFree(db, workerId, exceptJobId = 0) {
  await db.query('SELECT 1 FROM worker_profiles WHERE user_id = $1 FOR UPDATE', [workerId]);
  const { rowCount } = await db.query(
    'SELECT 1 FROM jobs WHERE worker_id = $1 AND status = ANY($2) AND id <> $3 LIMIT 1',
    [workerId, BUSY_STATUSES, exceptJobId],
  );
  return rowCount === 0;
}

const releaseAt = (job) => (job.done_at ? new Date(new Date(job.done_at).getTime() + RULES.autoReleaseHours * HOUR) : null);

/* ---------- list ---------- */

r.get('/', auth('customer', 'worker'), async (req, res) => {
  const { rows } = await query(
    `SELECT j.*, cu.name AS customer_name, cu.barangay AS customer_barangay,
            wu.name AS worker_name, wp.trade,
            -- Profile picture of the other side of the job. Workers' pictures are public; a customer's picture
            -- is shown to the worker only once the job is booked (price agreed), not on open requests.
            CASE WHEN $2 = 'customer' THEN wu.photo
                 WHEN j.status IN ('requested', 'quoted', 'declined') THEN NULL
                 ELSE cu.photo END AS other_photo,
            d.reason AS dispute_reason, d.video_path AS dispute_video, d.worker_reply,
            d.worker_reply_photo, d.created_at AS disputed_at,
            (SELECT MIN(le.created_at) FROM ledger_entries le WHERE le.job_id = j.id AND le.kind = 'payment_in') AS paid_at,
            COALESCE((SELECT json_agg(json_build_object('id', m.id, 'body', m.body, 'created_at', m.created_at,
                                                        'admin_name', mu.name) ORDER BY m.id)
                        FROM dispute_messages m JOIN users mu ON mu.id = m.admin_id
                       WHERE m.job_id = j.id AND m.audience IN ('both', $2)), '[]') AS admin_messages,
            wp.jobs_done AS worker_jobs_done,
            COALESCE((SELECT ${RATING_SQL} FROM reviews WHERE worker_id = j.worker_id), 0)::float AS worker_rating,
            (SELECT COUNT(*)::int FROM job_messages jm WHERE jm.job_id = j.id) AS message_count,
            (SELECT jm.price FROM job_messages jm WHERE jm.job_id = j.id AND jm.sender_id = j.customer_id
                AND jm.kind = 'offer' AND jm.offer_status = 'open') AS counter_price,
            (SELECT jm.proposed_at FROM job_messages jm WHERE jm.job_id = j.id
                AND jm.kind = 'time' AND jm.offer_status = 'open') AS time_request_at,
            EXISTS (SELECT 1 FROM jobs bj WHERE bj.worker_id = j.worker_id AND bj.id <> j.id
                     AND bj.status = ANY($3)) AS worker_booked_elsewhere,
            EXISTS (SELECT 1 FROM reviews rv WHERE rv.job_id = j.id) AS reviewed,
            -- Customers only: the decision on a worker's appeal against their review (once decided)
            (SELECT json_build_object('status', ra.status, 'note', ra.customer_note, 'decided_at', ra.decided_at,
                                      'admin_name', au.name)
               FROM reviews rv JOIN review_appeals ra ON ra.review_id = rv.id JOIN users au ON au.id = ra.admin_id
              WHERE rv.job_id = j.id AND ra.status <> 'pending' AND $2 = 'customer') AS appeal_decision,
            EXISTS (SELECT 1 FROM vouches v WHERE v.worker_id = j.worker_id
                     AND v.customer_id = j.customer_id AND v.barangay = cu.barangay) AS vouched
       FROM jobs j
       JOIN users cu ON cu.id = j.customer_id
       JOIN users wu ON wu.id = j.worker_id
       JOIN worker_profiles wp ON wp.user_id = j.worker_id
       LEFT JOIN disputes d ON d.job_id = j.id
      WHERE ${req.user.role === 'customer' ? 'j.customer_id' : 'j.worker_id'} = $1
      ORDER BY (j.status IN ('released', 'refunded', 'split', 'declined')), j.created_at DESC`,
    [req.user.id, req.user.role, BUSY_STATUSES],
  );
  let workerIsNew = null;
  if (req.user.role === 'worker') workerIsNew = (await workerSummary(req.user.id)).is_new;
  res.json({
    serverTime: new Date(),
    rules: {
      newWorkerCap: RULES.newWorkerCap, minPrice: RULES.minPrice, autoReleaseHours: RULES.autoReleaseHours,
      demoTools: demoTools(), simBackMaxHours: RULES.simBackMaxHours, simForwardMaxHours: RULES.simForwardMaxHours,
    },
    workerIsNew,
    jobs: rows.map(({ worker_jobs_done, worker_rating, ...j }) => ({
      ...j,
      release_at: releaseAt(j),
      no_show_at: j.arrive_by,
      arrive_window: arriveWindow(j.paid_at),
      worker_is_new: isNewWorker(worker_jobs_done, worker_rating), // the customer's offer must fit the cap
    })),
  });
});

/* ---------- customer: request a repair (photo required) ---------- */

r.post('/', auth('customer'), issuePhotoUpload.single('photo'), async (req, res) => {
  const { rows: me } = await query('SELECT restricted FROM users WHERE id = $1', [req.user.id]);
  if (me[0]?.restricted) fail(403, 'New bookings are paused on your account until an admin reviews it.');
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();
  if (!title) fail(400, 'Say what needs fixing.');
  if (!req.file) fail(400, 'Add a photo of the problem so the worker can estimate the price.');
  const worker = await workerSummary(Number(req.body.workerId) || 0);
  if (worker.status !== 'verified') fail(400, 'This worker can’t take jobs yet.');
  if (!(await workerFree({ query }, Number(req.body.workerId)))) {
    fail(409, 'This worker is booked on another job right now. You can send a request when they finish it.');
  }
  const { rows } = await query(
    `INSERT INTO jobs (customer_id, worker_id, title, description, issue_photo)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.user.id, Number(req.body.workerId), title.slice(0, 80), description.slice(0, 500), publicUrl(req.file)],
  );
  res.status(201).json(rows[0]);
});

/* ---------- quote ---------- */

// Checks a price from either side against the minimum and the new-worker cap.
async function checkPrice(raw, workerId, who) {
  const price = Math.round(Number(raw));
  if (!(price >= RULES.minPrice)) fail(400, `Enter a price of at least ₱${RULES.minPrice}.`);
  const worker = await workerSummary(workerId);
  if (worker.is_new && price > RULES.newWorkerCap) {
    fail(400, who === 'worker'
      ? `New workers can only quote up to ₱${RULES.newWorkerCap.toLocaleString()} for now.`
      : `This worker is new and can only take jobs up to ₱${RULES.newWorkerCap.toLocaleString()} for now.`);
  }
  return price;
}

// Adds a chat line. A new offer replaces any offer still waiting for an answer.
// Price offers and time requests are separate: a new one only replaces an open one of the same kind.
async function say(db, jobId, senderId, kind, body, price = null, proposedAt = null) {
  const proposal = kind === 'offer' || kind === 'time';
  if (proposal) {
    await db.query(`UPDATE job_messages SET offer_status = 'replaced' WHERE job_id = $1 AND kind = $2 AND offer_status = 'open'`, [jobId, kind]);
  }
  await db.query(
    `INSERT INTO job_messages (job_id, sender_id, kind, body, price, proposed_at, offer_status) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [jobId, senderId, kind, body || null, price, proposedAt, proposal ? 'open' : null],
  );
}

// Closes a worker's time request that is still open (e.g. the worker arrived, or the job was cancelled).
const closeTimeRequests = (db, jobId) =>
  db.query(`UPDATE job_messages SET offer_status = 'replaced' WHERE job_id = $1 AND kind = 'time' AND offer_status = 'open'`, [jobId]);

const note = (v) => String(v || '').trim().slice(0, 300);
const pesos = (n) => `₱${n.toLocaleString('en-PH')}`;

// The worker's quote. They can send a new one while the customer hasn't accepted yet
// (for example after talking in the chat, or instead of accepting a counter-offer).
r.post('/:id/quote', auth('worker'), async (req, res) => {
  const price = await checkPrice(req.body?.price, req.user.id, 'worker');
  res.json(await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    const updated = await move(c, job.id, ['requested', 'quoted'], 'quoted', ', price = $4', [price]);
    await say(c, job.id, req.user.id, 'offer', note(req.body?.note), price);
    return updated;
  }));
});

r.post('/:id/decline', auth('worker'), async (req, res) => {
  const job = await loadJob({ query }, req.params.id, req.user);
  res.json(await move({ query }, job.id, ['requested'], 'declined', ', closed_at = NOW()'));
});

r.post('/:id/accept-quote', auth('customer'), async (req, res) => {
  res.json(await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (!(await workerFree(c, job.worker_id, job.id))) {
      fail(409, 'This worker is booked on another job right now. You can accept when they finish it.');
    }
    const updated = await move(c, job.id, ['quoted'], 'agreed');
    await c.query(`UPDATE job_messages SET offer_status = CASE WHEN sender_id = $2 THEN 'accepted' ELSE 'replaced' END
                    WHERE job_id = $1 AND kind = 'offer' AND offer_status = 'open'`, [job.id, job.worker_id]);
    await say(c, job.id, req.user.id, 'event', `Accepted the quote of ${pesos(job.price)}.`);
    return updated;
  }));
});

r.post('/:id/decline-quote', auth('customer'), async (req, res) => {
  res.json(await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    const updated = await move(c, job.id, ['quoted'], 'declined', ', closed_at = NOW()');
    await c.query(`UPDATE job_messages SET offer_status = 'declined' WHERE job_id = $1 AND kind = 'offer' AND offer_status = 'open'`, [job.id]);
    await say(c, job.id, req.user.id, 'event', 'Declined the quote. The job is closed.');
    return updated;
  }));
});

/* ---------- renegotiating the price ---------- */

// Customer: offer a different price instead of accepting the quote.
r.post('/:id/counter', auth('customer'), async (req, res) => {
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (job.status !== 'quoted') fail(409, 'You can offer a price after the worker sends a quote, and before you accept it.');
    const price = await checkPrice(req.body?.price, job.worker_id, 'customer');
    if (price === job.price) fail(400, 'That is the same as the quote. Tap “Accept quote” instead.');
    await say(c, job.id, req.user.id, 'offer', note(req.body?.note), price);
  });
  res.json({ ok: true });
});

// Worker: answer the customer's counter-offer. Accepting agrees the job at that price.
r.post('/:id/counter/:answer', auth('worker'), async (req, res) => {
  const { answer } = req.params;
  if (!['accept', 'decline'].includes(answer)) fail(404, 'Not found.');
  res.json(await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    const offer = (await c.query(
      `SELECT * FROM job_messages WHERE job_id = $1 AND sender_id = $2 AND kind = 'offer' AND offer_status = 'open' FOR UPDATE`,
      [job.id, job.customer_id],
    )).rows[0];
    if (!offer || job.status !== 'quoted') fail(409, 'There is no offer waiting for your answer. Refresh the page.');
    if (answer === 'decline') {
      await c.query(`UPDATE job_messages SET offer_status = 'declined' WHERE id = $1`, [offer.id]);
      await say(c, job.id, req.user.id, 'event', `Declined the offer of ${pesos(offer.price)}. The quote stays at ${pesos(job.price)}.`);
      return job;
    }
    await checkPrice(offer.price, job.worker_id, 'worker'); // the worker may no longer be "new", or may have become new
    if (!(await workerFree(c, job.worker_id, job.id))) {
      fail(409, 'You’re booked on another job. Finish it before agreeing to a new one.');
    }
    const updated = await move(c, job.id, ['quoted'], 'agreed', ', price = $4', [offer.price]);
    await c.query(`UPDATE job_messages SET offer_status = 'accepted' WHERE id = $1`, [offer.id]);
    await say(c, job.id, req.user.id, 'event', `Accepted the offer of ${pesos(offer.price)}.`);
    return updated;
  }));
});

/* ---------- chat between customer and worker ---------- */

// Chat is open until the work is finished; after that it stays readable (the admin uses it in disputes).
const CHAT_OPEN = ['requested', 'quoted', 'agreed', 'escrow', 'working'];

r.get('/:id/messages', auth('customer', 'worker', 'admin'), async (req, res) => {
  const job = await loadJob({ query }, req.params.id, req.user);
  const { rows } = await query(
    `SELECT m.id, m.kind, m.body, m.price, m.proposed_at, m.offer_status, m.created_at,
            CASE WHEN m.sender_id = $2 THEN 'customer' ELSE 'worker' END AS sender
       FROM job_messages m WHERE m.job_id = $1 ORDER BY m.id`,
    [job.id, job.customer_id],
  );
  res.json({ open: CHAT_OPEN.includes(job.status), status: job.status, messages: rows });
});

r.post('/:id/messages', auth('customer', 'worker'), async (req, res) => {
  const body = String(req.body?.body || '').trim();
  if (!body) fail(400, 'Write a message first.');
  const job = await loadJob({ query }, req.params.id, req.user);
  if (!CHAT_OPEN.includes(job.status)) fail(409, 'The chat for this job is closed.');
  await say({ query }, job.id, req.user.id, 'text', body.slice(0, RULES.chatMaxLength));
  res.status(201).json({ ok: true });
});

/* ---------- cancel a booking before payment ---------- */

// Either side can back out of an agreed job that isn't paid yet, so an unpaid booking doesn't keep the worker busy.
r.post('/:id/cancel-booking', auth('customer', 'worker'), async (req, res) => {
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    await move(c, job.id, ['agreed'], 'declined', ', closed_at = NOW()');
    await say(c, job.id, req.user.id, 'event', 'Cancelled the booking before payment. The job is closed.');
  });
  res.json({ ok: true });
});

/* ---------- payment into escrow ---------- */

const PAY_BUSY = 'This worker is booked on another job right now, so this job can’t be paid yet. Try again when they finish it.';

r.post('/:id/checkout', auth('customer'), async (req, res) => {
  const job = await loadJob({ query }, req.params.id, req.user);
  if (job.status !== 'agreed') fail(409, 'This job isn’t waiting for payment.');
  if (!(await workerFree({ query }, job.worker_id, job.id))) fail(409, PAY_BUSY);
  if (!paymongoEnabled()) return res.json({ mock: true });
  const session = await createCheckout(job);
  await query('UPDATE jobs SET checkout_id = $2 WHERE id = $1', [job.id, session.id]);
  res.json({ url: session.url });
});

// Simulated checkout, only available when no PayMongo key is set.
r.post('/:id/mock-pay', auth('customer'), async (req, res) => {
  if (paymongoEnabled()) fail(400, 'Use the PayMongo checkout.');
  const job = await loadJob({ query }, req.params.id, req.user);
  if (!(await workerFree({ query }, job.worker_id, job.id))) fail(409, PAY_BUSY);
  const ok = await markPaid(job.id, `mock_${Date.now().toString(36)}`);
  if (!ok) fail(409, 'This job isn’t waiting for payment.');
  res.json({ ok: true });
});

// Called by the "payment success" page after PayMongo redirects back.
r.post('/:id/confirm-payment', auth('customer'), async (req, res) => {
  let job = await loadJob({ query }, req.params.id, req.user);
  if (job.status === 'agreed' && paymongoEnabled() && job.checkout_id && (await isCheckoutPaid(job.checkout_id))) {
    await markPaid(job.id, job.checkout_id);
    job = await loadJob({ query }, req.params.id, req.user);
  }
  res.json({ status: job.status });
});

/* ---------- live-camera photos (worker) ---------- */

r.post('/:id/photo/:kind', auth('worker'), imageUpload.single('photo'), async (req, res) => {
  const kind = req.params.kind;
  if (!['before', 'after'].includes(kind)) fail(404, 'Not found.');
  const job = await loadJob({ query }, req.params.id, req.user);
  if (!req.file) fail(400, 'Take a photo first.');
  const lat = Number(req.body.lat), lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) fail(400, 'Turn on location so the photo can be stamped with GPS.');
  // The server's clock stamps the photo, not the phone's.
  const updated = kind === 'before'
    ? await move({ query }, job.id, ['escrow'], 'working',
      ', before_photo = $4, before_lat = $5, before_lng = $6, before_at = NOW()', [publicUrl(req.file), lat, lng])
    : await move({ query }, job.id, ['working'], 'review',
      ', after_photo = $4, after_lat = $5, after_lng = $6, after_at = NOW(), done_at = NOW()', [publicUrl(req.file), lat, lng]);
  res.json(updated);
});

/* ---------- customer: approve, or report with video ---------- */

r.post('/:id/approve', auth('customer'), async (req, res) => {
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (job.status !== 'review') fail(409, 'This job isn’t waiting for your approval.');
    await settle(c, job, job.price, 'Approved by customer');
  });
  res.json({ ok: true });
});

r.post('/:id/dispute', auth('customer'), videoUpload.single('video'), async (req, res) => {
  const reason = String(req.body.reason || '').trim();
  if (reason.length < 5) fail(400, 'Describe the problem in a few words.');
  // Photos are easy to edit, so a report without a video is rejected automatically.
  if (!req.file) fail(422, 'Report rejected automatically: video proof is required. The payment was not frozen.');
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (job.status !== 'review') fail(409, 'You can only report a job while it is waiting for your approval.');
    if (Date.now() > releaseAt(job).getTime()) fail(409, 'The approval window has ended.');
    await move(c, job.id, ['review'], 'disputed');
    await c.query(`INSERT INTO disputes (job_id, reason, video_path) VALUES ($1, $2, $3)`, [job.id, reason.slice(0, 500), publicUrl(req.file)]);
  });
  res.json({ ok: true });
});

/* ---------- worker: reply to a complaint ---------- */

r.post('/:id/reply', auth('worker'), imageUpload.single('photo'), async (req, res) => {
  const text = String(req.body.text || '').trim();
  if (text.length < 5) fail(400, 'Write a short explanation for the admin.');
  const job = await loadJob({ query }, req.params.id, req.user);
  const { rowCount } = await query(
    `UPDATE disputes d SET worker_reply = $2, worker_reply_photo = $3, replied_at = NOW()
       FROM jobs j WHERE d.job_id = j.id AND j.id = $1 AND j.status = 'disputed' AND d.worker_reply IS NULL`,
    [job.id, text.slice(0, 500), publicUrl(req.file)],
  );
  if (!rowCount) fail(409, 'You already replied, or this dispute is closed.');
  res.json({ ok: true });
});

/* ---------- customer: the worker never came ---------- */

const WAITING_FOR_WORKER = 'You can only do this while the job is paid and the worker hasn’t arrived yet.';

// Allowed once the arrival deadline (arrive_by) has passed with no before photo (the worker's proof of arrival).
r.post('/:id/no-show', auth('customer'), async (req, res) => {
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (job.status !== 'escrow' || job.before_photo) fail(409, 'You can only cancel a paid job before the worker has arrived.');
    if (!job.arrive_by) fail(409, 'We couldn’t find the payment for this job. Please contact an admin.');
    if (Date.now() < new Date(job.arrive_by).getTime()) {
      fail(409, `The worker has until ${manila(job.arrive_by)} to arrive. You can cancel after that.`);
    }
    await refundNoShow(c, job);
    await closeTimeRequests(c, job.id);
    await say(c, job.id, req.user.id, 'event', `Cancelled: the worker didn’t show up. ${pesos(job.price)} refunded in full.`);
  });
  res.json({ ok: true });
});

/* ---------- adjusting the arrival deadline ---------- */

// Customer: move the deadline (earlier or later, within the allowed window). It protects their money, so they decide.
r.post('/:id/arrive-by', auth('customer'), async (req, res) => {
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (job.status !== 'escrow' || job.before_photo) fail(409, WAITING_FOR_WORKER);
    const win = arriveWindow(await paidAt(c, job.id));
    if (!win) fail(409, 'We couldn’t find the payment for this job. Please contact an admin.');
    const at = readDeadline(req.body?.at, win);
    await c.query('UPDATE jobs SET arrive_by = $2 WHERE id = $1', [job.id, at]);
    await closeTimeRequests(c, job.id);
    await say(c, job.id, req.user.id, 'event', `Changed the arrival deadline to ${manila(at)}.`);
  });
  res.json({ ok: true });
});

// Worker: ask for a later deadline. Nothing changes until the customer accepts.
r.post('/:id/time-request', auth('worker'), async (req, res) => {
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (job.status !== 'escrow' || job.before_photo) fail(409, WAITING_FOR_WORKER);
    const win = arriveWindow(await paidAt(c, job.id));
    if (!win) fail(409, 'We couldn’t find the payment for this job. Please contact an admin.');
    const at = readDeadline(req.body?.at, win);
    if (at <= new Date(job.arrive_by)) fail(400, `Ask for a time later than the current deadline (${manila(job.arrive_by)}).`);
    await say(c, job.id, req.user.id, 'time', note(req.body?.note), null, at);
  });
  res.json({ ok: true });
});

r.post('/:id/time-request/:answer', auth('customer'), async (req, res) => {
  const { answer } = req.params;
  if (!['accept', 'decline'].includes(answer)) fail(404, 'Not found.');
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    const ask = (await c.query(
      `SELECT * FROM job_messages WHERE job_id = $1 AND kind = 'time' AND offer_status = 'open' FOR UPDATE`, [job.id],
    )).rows[0];
    if (!ask || job.status !== 'escrow' || job.before_photo) fail(409, 'There is no request waiting for your answer. Refresh the page.');
    if (answer === 'decline') {
      await c.query(`UPDATE job_messages SET offer_status = 'declined' WHERE id = $1`, [ask.id]);
      await say(c, job.id, req.user.id, 'event', `Declined the request for more time. The deadline stays at ${manila(job.arrive_by)}.`);
      return;
    }
    const at = readDeadline(ask.proposed_at, arriveWindow(await paidAt(c, job.id)));
    await c.query('UPDATE jobs SET arrive_by = $2 WHERE id = $1', [job.id, at]);
    await c.query(`UPDATE job_messages SET offer_status = 'accepted' WHERE id = $1`, [ask.id]);
    await say(c, job.id, req.user.id, 'event', `Gave more time: the worker must arrive by ${manila(at)}.`);
  });
  res.json({ ok: true });
});

/* ---------- demo: time travel for one job (development only) ---------- */

// Moving the clock forward by h hours = making every time on this job h hours older, so the normal
// rules (no-show deadline, 48-hour auto-release) behave as if that time had really passed.
r.post('/:id/simulate', auth('customer', 'worker'), async (req, res) => {
  if (!demoTools()) fail(404, 'Not found.');
  await tx(async (c) => {
    const job = await loadJob(c, req.params.id, req.user, { lock: true });
    if (['released', 'refunded', 'split', 'declined'].includes(job.status)) fail(409, 'This job is closed, so its clock can’t be moved.');
    const current = Number(job.sim_shift_hours);
    const delta = req.body?.reset ? -current : Number(req.body?.hours);
    if (!Number.isFinite(delta) || delta === 0) fail(400, 'Choose how far to move the clock.');
    const next = current + delta;
    if (next < -RULES.simBackMaxHours || next > RULES.simForwardMaxHours) {
      fail(400, `The demo clock can go back up to ${RULES.simBackMaxHours} hours and forward up to ${RULES.simForwardMaxHours} hours.`);
    }
    const secs = delta * 3600;
    const shift = (col) => `${col} = ${col} - make_interval(secs => $2)`;
    await c.query(
      `UPDATE jobs SET ${['created_at', 'before_at', 'after_at', 'done_at', 'closed_at', 'arrive_by'].map(shift).join(', ')},
              sim_shift_hours = $3 WHERE id = $1`,
      [job.id, secs, next],
    );
    await c.query(`UPDATE ledger_entries SET ${shift('created_at')} WHERE job_id = $1`, [job.id, secs]);
    await c.query(`UPDATE job_messages SET ${shift('created_at')}, ${shift('proposed_at')} WHERE job_id = $1`, [job.id, secs]);
    await c.query(`UPDATE disputes SET ${shift('created_at')}, ${shift('replied_at')}, ${shift('decided_at')} WHERE job_id = $1`, [job.id, secs]);
    await c.query(`UPDATE dispute_messages SET ${shift('created_at')} WHERE job_id = $1`, [job.id, secs]);
  });
  await releaseExpiredJobs(); // a job moved past its 48-hour approval window pays out right away
  res.json({ ok: true });
});

/* ---------- reviews and vouches (only after a paid, finished job) ---------- */

r.post('/:id/review', auth('customer'), async (req, res) => {
  const job = await loadJob({ query }, req.params.id, req.user);
  // Paid and finished, or paid and cancelled because the worker never came (a "didn't show up" review).
  if (!['released', 'split'].includes(job.status) && !job.no_show) fail(403, 'You can rate a worker after the job is finished and paid.');
  const stars = Math.round(Number(req.body?.stars));
  if (!(stars >= 1 && stars <= 5)) fail(400, 'Choose 1 to 5 stars.');
  const { rows: me } = await query('SELECT barangay FROM users WHERE id = $1', [req.user.id]);
  const { rowCount } = await query(
    `INSERT INTO reviews (job_id, worker_id, customer_id, barangay, stars, comment, half_weight, no_show)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (job_id) DO NOTHING`,
    [job.id, job.worker_id, req.user.id, me[0].barangay, stars, String(req.body?.comment || '').trim().slice(0, 300) || null, job.ruling === 'worker', job.no_show],
  );
  if (!rowCount) fail(409, 'You already rated this job.');
  res.json({ ok: true, halfWeight: job.ruling === 'worker' });
});

r.post('/:id/vouch', auth('customer'), async (req, res) => {
  const job = await loadJob({ query }, req.params.id, req.user);
  if (!['released', 'split'].includes(job.status)) fail(403, 'You can vouch after the job is finished and paid.');
  const { rows: me } = await query('SELECT barangay FROM users WHERE id = $1', [req.user.id]);
  const barangay = me[0].barangay;
  const ins = await query(
    `INSERT INTO vouches (worker_id, customer_id, barangay) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [job.worker_id, req.user.id, barangay],
  );
  const { rows } = await query(
    `SELECT COUNT(DISTINCT customer_id)::int AS n FROM vouches WHERE worker_id = $1 AND barangay = $2`,
    [job.worker_id, barangay],
  );
  res.json({ added: ins.rowCount > 0, count: rows[0].n, trusted: rows[0].n >= RULES.trustVouches, barangay });
});

export default r;
