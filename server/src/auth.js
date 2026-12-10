import jwt from 'jsonwebtoken';
import { query } from './db.js';

const COOKIE = 'hh_token';

// Admin sessions are shorter: a forgotten admin login on a shared computer can move money.
const SESSION_HOURS = { admin: 12, default: 7 * 24 };

export function setSession(res, user) {
  const hours = SESSION_HOURS[user.role] || SESSION_HOURS.default;
  const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: `${hours}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: hours * 3600 * 1000,
  });
}

// SQL condition: the login token (issued at req.user.iat, in seconds) is newer than the last password change.
// Use it with the users table as "u" and pass req.user.iat as the given parameter number.
export const SESSION_STILL_VALID = (param) =>
  `(u.password_changed_at IS NULL OR date_trunc('second', u.password_changed_at) <= to_timestamp($${param}))`;

export function clearSession(res) {
  res.clearCookie(COOKIE);
}

// auth() = any logged-in user; auth('admin') = admins only, etc.
// Besides the signed cookie, the database is checked on every request: a turned-off account, or a login
// from before the last password change (e.g. on another phone), is logged out right away.
export const auth = (...roles) => async (req, res, next) => {
  const token = req.cookies?.[COOKIE];
  if (!token) return res.status(401).json({ error: 'Please log in.' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Your session expired. Please log in again.' });
  }
  if (roles.length && !roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Your account type can’t do this.' });
  }
  const { rows } = await query(
    `SELECT u.active, ${SESSION_STILL_VALID(2)} AS current FROM users u WHERE u.id = $1`,
    [req.user.id, req.user.iat],
  );
  if (!rows[0]?.active) {
    clearSession(res);
    return res.status(401).json({ error: 'This account was turned off. Please contact HandyHub.' });
  }
  if (!rows[0].current) {
    clearSession(res);
    return res.status(401).json({ error: 'Your password was changed. Please log in again.' });
  }
  next();
};
