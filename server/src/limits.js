// Attempt limits (login, password reset, password change), kept in the database so a server restart
// doesn't reset them. Each attempt is a row; a limit counts the rows in the last few minutes.
import { query } from './db.js';
import { fail } from './errors.js';

// Throws 429 "Too many attempts" if `key` already has `max` attempts of this kind in the window.
export async function checkLimit(kind, key, { max, minutes }) {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS n, MIN(created_at) AS oldest FROM auth_attempts
      WHERE kind = $1 AND key = $2 AND created_at > NOW() - make_interval(mins => $3)`,
    [kind, String(key), minutes],
  );
  if (rows[0].n >= max) {
    const freeAt = new Date(rows[0].oldest).getTime() + minutes * 60e3;
    const wait = Math.max(1, Math.ceil((freeAt - Date.now()) / 60e3));
    fail(429, `Too many attempts. Please try again in ${wait} minute${wait > 1 ? 's' : ''}.`);
  }
}

// Records one attempt. Old rows (over a day) are cleaned up along the way.
export async function hit(kind, key) {
  await query('INSERT INTO auth_attempts (kind, key) VALUES ($1, $2)', [kind, String(key)]);
  if (Math.random() < 0.05) await query(`DELETE FROM auth_attempts WHERE created_at < NOW() - INTERVAL '1 day'`);
}

// Forgets the attempts for a key (e.g. after a successful login).
export const clear = (kind, key) => query('DELETE FROM auth_attempts WHERE kind = $1 AND key = $2', [kind, String(key)]);

// The visitor's IP address. Behind the Vite dev proxy (or a reverse proxy) this comes from
// X-Forwarded-For; see "trust proxy" in index.js.
export const clientIp = (req) => req.ip || 'unknown';
