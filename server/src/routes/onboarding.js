// Worker verification: ID + certificate, past-work photos and the skill quiz.
import { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../auth.js';
import { fail } from '../errors.js';
import { RULES } from '../config.js';
import { docUpload, imageUpload, publicUrl } from '../upload.js';
import { drawQuiz, publicQuestions, score } from '../quiz.js';

const r = Router();
r.use(auth('worker'));

async function profile(id) {
  const { rows } = await query(
    `SELECT wp.status, wp.trade, wp.cert_name, wp.quiz_score, wp.cert_status, wp.rejected_reason, wp.quiz_questions,
            wp.reapply_sim_hours::float AS sim_shift_hours,
            wp.rejected_at + make_interval(hours => ${Number(RULES.reapplyWaitHours)}) AS reapply_at,
            wp.id_doc IS NOT NULL AS has_id, wp.cert_doc IS NOT NULL AS has_cert,
            (SELECT COUNT(*)::int FROM worker_photos p WHERE p.worker_id = wp.user_id) AS past_photos
       FROM worker_profiles wp WHERE wp.user_id = $1`,
    [id],
  );
  if (!rows[0]) fail(404, 'Worker profile not found.');
  return rows[0];
}

async function requirePending(id) {
  const p = await profile(id);
  if (p.status === 'rejected') fail(409, 'Your application was rejected. Tap “Apply again” to start over with new quiz questions.');
  if (p.status !== 'pending') fail(409, 'Your verification is already finished.');
  return p;
}

r.get('/', async (req, res) => {
  const { quiz_questions, ...p } = await profile(req.user.id);
  res.json({
    ...p,
    quiz_passed: (p.quiz_score ?? 0) >= RULES.quizPass,
    rules: {
      quizPass: RULES.quizPass, quizTotal: RULES.quizQuestions, minPastPhotos: RULES.minPastPhotos, newWorkerCap: RULES.newWorkerCap,
      demoTools: demoTools(), simBackMaxHours: RULES.simBackMaxHours, simForwardMaxHours: RULES.simForwardMaxHours,
    },
  });
});

// Demo time travel for the re-apply wait (development only): moves the rejection time back or forward,
// so "Apply again" can be tested without waiting a day. Same limits as the job demo clock.
const demoTools = () => process.env.NODE_ENV !== 'production';

r.post('/simulate', async (req, res) => {
  if (!demoTools()) fail(404, 'Not found.');
  const p = await profile(req.user.id);
  if (p.status !== 'rejected' || !p.reapply_at) fail(409, 'The demo clock works while you are waiting to apply again.');
  const current = Number(p.sim_shift_hours);
  const delta = req.body?.reset ? -current : Number(req.body?.hours);
  if (!Number.isFinite(delta) || delta === 0) fail(400, 'Choose how far to move the clock.');
  const next = current + delta;
  if (next < -RULES.simBackMaxHours || next > RULES.simForwardMaxHours) {
    fail(400, `The demo clock can go back up to ${RULES.simBackMaxHours} hours and forward up to ${RULES.simForwardMaxHours} hours.`);
  }
  // Moving the clock forward by h = the rejection happened h hours earlier.
  await query(
    `UPDATE worker_profiles SET rejected_at = rejected_at - make_interval(secs => $2), reapply_sim_hours = $3 WHERE user_id = $1`,
    [req.user.id, delta * 3600, next],
  );
  res.json({ ok: true });
});

// A rejected worker can apply again: uploaded files and photos are kept, the quiz starts over with new questions.
// The wait (reapplyWaitHours) keeps workers from failing on purpose to see more of the 10 questions.
r.post('/reapply', async (req, res) => {
  const p = await profile(req.user.id);
  if (p.status !== 'rejected') fail(409, 'Only a rejected application can be sent again.');
  if (p.reapply_at && Date.now() < new Date(p.reapply_at).getTime()) {
    const when = new Date(p.reapply_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
    fail(409, `You can apply again ${RULES.reapplyWaitHours} hours after the rejection, from ${when}.`);
  }
  const { rowCount } = await query(
    `UPDATE worker_profiles SET status = 'pending', rejected_reason = NULL, rejected_at = NULL, reapply_sim_hours = 0,
            quiz_score = NULL, quiz_questions = NULL
      WHERE user_id = $1 AND status = 'rejected'
        AND (rejected_at IS NULL OR rejected_at <= NOW() - make_interval(hours => $2))`,
    [req.user.id, RULES.reapplyWaitHours],
  );
  if (!rowCount) fail(409, 'You can’t apply again yet. Refresh the page.');
  res.json({ ok: true });
});

r.post('/docs', docUpload.fields([{ name: 'idDoc', maxCount: 1 }, { name: 'certDoc', maxCount: 1 }]), async (req, res) => {
  await requirePending(req.user.id);
  const id = req.files?.idDoc?.[0], cert = req.files?.certDoc?.[0];
  const certName = String(req.body.certName || '').trim();
  if (!id && !cert && !certName) fail(400, 'Choose at least one file to upload.');
  await query(
    `UPDATE worker_profiles SET id_doc = COALESCE($2, id_doc), cert_doc = COALESCE($3, cert_doc),
            cert_name = COALESCE(NULLIF($4, ''), cert_name),
            cert_status = CASE WHEN $3::text IS NOT NULL THEN 'pending' ELSE cert_status END
      WHERE user_id = $1`,
    [req.user.id, id?.filename || null, cert?.filename || null, certName.slice(0, 120)],
  );
  res.json(await profile(req.user.id));
});

// The certificate is optional. A verified worker can add one later (or replace a rejected one);
// an admin checks it before the "TESDA certified" badge appears.
r.post('/cert', docUpload.single('certDoc'), async (req, res) => {
  const p = await profile(req.user.id);
  if (p.status === 'rejected') fail(409, 'Your application was not approved.');
  if (p.cert_status === 'verified') fail(409, 'Your certificate is already verified.');
  if (!req.file) fail(400, 'Choose the certificate file (photo or PDF).');
  const certName = String(req.body.certName || '').trim();
  if (!certName) fail(400, 'Enter the certificate name, e.g. TESDA NC II · Plumbing.');
  await query(
    `UPDATE worker_profiles SET cert_doc = $2, cert_name = $3, cert_status = 'pending' WHERE user_id = $1`,
    [req.user.id, req.file.filename, certName.slice(0, 120)],
  );
  res.json(await profile(req.user.id));
});

r.post('/photos', imageUpload.array('photos', 10), async (req, res) => {
  await requirePending(req.user.id);
  if (!req.files?.length) fail(400, 'Choose at least one photo.');
  for (const f of req.files) {
    await query('INSERT INTO worker_photos (worker_id, path) VALUES ($1, $2)', [req.user.id, publicUrl(f)]);
  }
  res.json(await profile(req.user.id));
});

// The questions for this attempt. They're drawn once and saved, so reloading the page shows the same set.
r.get('/quiz', async (req, res) => {
  const p = await requirePending(req.user.id);
  if ((p.quiz_score ?? 0) >= RULES.quizPass) fail(409, 'You already passed the skill quiz.');
  let ids = p.quiz_questions;
  if (!ids?.length) {
    ids = drawQuiz(p.trade);
    await query('UPDATE worker_profiles SET quiz_questions = $2 WHERE user_id = $1', [req.user.id, ids]);
  }
  res.json({ trade: p.trade, pass: RULES.quizPass, reapplyWaitHours: RULES.reapplyWaitHours, questions: publicQuestions(p.trade, ids) });
});

// One try per application: below quizPass the application is rejected automatically.
r.post('/quiz', async (req, res) => {
  const answers = req.body?.answers;
  const result = await tx(async (c) => {
    const p = (await c.query('SELECT * FROM worker_profiles WHERE user_id = $1 FOR UPDATE', [req.user.id])).rows[0];
    if (p?.status === 'rejected') fail(409, 'Your application was rejected. Tap “Apply again” to start over with new quiz questions.');
    if (p?.status !== 'pending') fail(409, 'Your verification is already finished.');
    const ids = p.quiz_questions;
    if (!ids?.length) fail(409, 'Open the quiz again to get your questions.');
    if (!Array.isArray(answers) || answers.length !== ids.length || answers.some((a) => a === null || a === undefined)) {
      fail(400, 'Answer every question.');
    }
    const s = score(p.trade, ids, answers);
    const passed = s >= RULES.quizPass;
    await c.query(
      `UPDATE worker_profiles SET quiz_score = $2, quiz_questions = NULL,
              status = CASE WHEN $3 THEN status ELSE 'rejected' END,
              rejected_reason = CASE WHEN $3 THEN rejected_reason ELSE 'quiz' END,
              rejected_at = CASE WHEN $3 THEN rejected_at ELSE NOW() END,
              reapply_sim_hours = CASE WHEN $3 THEN reapply_sim_hours ELSE 0 END
        WHERE user_id = $1`,
      [req.user.id, s, passed],
    );
    return { score: s, total: ids.length, passed, rejected: !passed };
  });
  res.json(result);
});

export default r;
