import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { query, tx } from '../db.js';
import { auth, setSession, clearSession, SESSION_STILL_VALID } from '../auth.js';
import { fail } from '../errors.js';
import { BARANGAYS, TRADES, LIMITS } from '../config.js';
import { checkLimit, hit, clear, clientIp } from '../limits.js';

const r = Router();

r.post('/register', async (req, res) => {
  const { role, name, password, barangay, trade } = req.body || {};
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!['customer', 'worker'].includes(role)) fail(400, 'Choose whether you are a customer or a worker.');
  if (!String(name || '').trim()) fail(400, 'Enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  if (!password || password.length < 8) fail(400, 'Your password needs at least 8 characters.');
  if (!BARANGAYS.includes(barangay)) fail(400, 'Choose your barangay.');
  if (role === 'worker' && !TRADES.includes(trade)) fail(400, 'Choose your trade.');

  const hash = await bcrypt.hash(password, 10);
  const user = await tx(async (c) => {
    const taken = await c.query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (taken.rowCount) fail(409, 'That email already has an account. Try logging in.');
    const { rows } = await c.query(
      `INSERT INTO users (email, password_hash, role, name, barangay) VALUES ($1, $2, $3, $4, $5) RETURNING id, role`,
      [email, hash, role, String(name).trim(), barangay],
    );
    if (role === 'worker') {
      await c.query('INSERT INTO worker_profiles (user_id, trade) VALUES ($1, $2)', [rows[0].id, trade]);
    }
    return rows[0];
  });
  setSession(res, user);
  res.status(201).json({ ok: true });
});

// Checks email + password, with limits on wrong guesses (per email and per IP; see LIMITS in config.js).
// The limits count the typed email whether or not it has an account, so they reveal nothing.
// `allowed(user)` = whether this login page accepts the account; a wrong page counts as a wrong guess.
async function checkPassword(req, allowed = () => true) {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const ip = clientIp(req);
  await checkLimit('login-email', email, LIMITS.loginPerEmail);
  await checkLimit('login-ip', ip, LIMITS.loginPerIp);
  const { rows } = await query('SELECT id, role, active, password_hash FROM users WHERE email = $1', [email]);
  const ok = rows[0] && (await bcrypt.compare(String(req.body?.password || ''), rows[0].password_hash)) && allowed(rows[0]);
  if (!ok) {
    await hit('login-email', email);
    await hit('login-ip', ip);
    fail(401, 'Wrong email or password.');
  }
  if (!rows[0].active) fail(403, 'This account was turned off. Ask another admin if you need it back.');
  await clear('login-email', email);
  return rows[0];
}

// Customers and workers
r.post('/login', async (req, res) => {
  const user = await checkPassword(req);
  if (user.role === 'admin') fail(403, 'Admin accounts log in at the admin page (/admin).');
  setSession(res, user);
  res.json({ ok: true });
});

// Admins only. Other accounts get the same answer as a wrong password, so this page
// doesn't confirm which emails belong to customers or workers.
r.post('/admin-login', async (req, res) => {
  const user = await checkPassword(req, (u) => u.role === 'admin');
  setSession(res, user);
  res.json({ ok: true });
});

/* ---------- passwords ---------- */

// Change your own password (any account). This browser stays logged in; every other login of the account ends.
r.post('/password', auth(), async (req, res) => {
  const current = String(req.body?.current || '');
  const next = String(req.body?.next || '');
  if (next.length < 8) fail(400, 'Your new password needs at least 8 characters.');
  if (next === current) fail(400, 'Choose a password that is different from your current one.');
  await checkLimit('password-change', req.user.id, LIMITS.passwordChange);
  const { rows } = await query('SELECT id, role, password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(current, rows[0].password_hash))) {
    await hit('password-change', req.user.id);
    fail(400, 'Your current password is wrong.');
  }
  await clear('password-change', req.user.id);
  await query('UPDATE users SET password_hash = $2, password_changed_at = NOW() WHERE id = $1',
    [req.user.id, await bcrypt.hash(next, 10)]);
  setSession(res, rows[0]);
  res.json({ ok: true });
});

const RESET_MINUTES = 30;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const demoTools = () => process.env.NODE_ENV !== 'production';

// Forgot password: makes a one-time reset link. The answer is the same whether or not the email has an
// account, so this page can't be used to find out who is registered.
// No email service is set up yet: the link is printed in the server log, and in development it is also
// returned to the page (like the simulated PayMongo checkout). Plug a mail service into sendResetLink().
r.post('/forgot', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  // Every request counts (whether or not the email has an account), so nobody's inbox can be flooded.
  const ip = clientIp(req);
  await checkLimit('reset-email', email, LIMITS.resetPerEmail);
  await checkLimit('reset-ip', ip, LIMITS.resetPerIp);
  await hit('reset-email', email);
  await hit('reset-ip', ip);
  const { rows } = await query('SELECT id, role FROM users WHERE email = $1 AND active', [email]);
  let devLink = null;
  if (rows[0]) {
    const token = crypto.randomBytes(32).toString('base64url');
    await query('DELETE FROM password_resets WHERE user_id = $1', [rows[0].id]); // only the newest link works
    await query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + make_interval(mins => $3))`,
      [rows[0].id, sha256(token), RESET_MINUTES],
    );
    const link = `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password?token=${token}`;
    sendResetLink(email, link);
    if (demoTools()) devLink = link;
  }
  res.json({ ok: true, minutes: RESET_MINUTES, devLink });
});

function sendResetLink(email, link) {
  console.log(`[password reset] ${email}: ${link}`);
}

// Set a new password with the link. One use only; it also logs the account out everywhere.
r.post('/reset', async (req, res) => {
  const token = String(req.body?.token || '');
  const next = String(req.body?.password || '');
  if (next.length < 8) fail(400, 'Your new password needs at least 8 characters.');
  const user = await tx(async (c) => {
    const { rows } = await c.query(
      `DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > NOW() RETURNING user_id`, [sha256(token)]);
    if (!rows[0]) fail(400, 'This reset link is invalid or has expired. Ask for a new one.');
    const u = (await c.query(
      `UPDATE users SET password_hash = $2, password_changed_at = NOW() WHERE id = $1 AND active RETURNING role`,
      [rows[0].user_id, await bcrypt.hash(next, 10)],
    )).rows[0];
    if (!u) fail(400, 'This account was turned off. Please contact HandyHub.');
    return u;
  });
  res.json({ ok: true, role: user.role });
});

r.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

r.get('/me', auth(), async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.email, u.role, u.name, u.barangay, u.photo, u.strikes, u.restricted,
            wp.trade, wp.status AS worker_status, wp.wallet_balance, wp.jobs_done
       FROM users u LEFT JOIN worker_profiles wp ON wp.user_id = u.id
      WHERE u.id = $1 AND u.active AND ${SESSION_STILL_VALID(2)}`,
    [req.user.id, req.user.iat],
  );
  if (!rows[0]) {
    clearSession(res);
    fail(401, 'Please log in.');
  }
  res.json(rows[0]);
});

export default r;
