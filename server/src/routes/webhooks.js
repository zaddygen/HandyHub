// PayMongo calls this when a checkout is paid. It needs a public URL (for example with ngrok)
// and the webhook registered in your PayMongo dashboard for checkout_session.payment.paid.
import { query } from '../db.js';
import { markPaid } from '../money.js';
import { verifyWebhook } from '../paymongo.js';

export async function paymongoWebhook(req, res) {
  const raw = req.body?.toString('utf8') || '';
  if (!verifyWebhook(raw, req.get('Paymongo-Signature'))) return res.status(401).json({ error: 'Bad signature' });
  let body;
  try { body = JSON.parse(raw); } catch { return res.status(400).json({ error: 'Bad JSON' }); }

  const event = body.data || {};
  const type = event.attributes?.type || event.type;
  const session = event.attributes?.data || event.data || {};
  if (type === 'checkout_session.payment.paid') {
    const ref = session.attributes?.reference_number || '';
    const fromRef = Number(ref.replace('HH-JOB-', '')) || 0;
    const { rows } = await query('SELECT id FROM jobs WHERE checkout_id = $1 OR id = $2 LIMIT 1', [session.id || '', fromRef]);
    if (rows[0]) await markPaid(rows[0].id, session.id || ref);
  }
  res.json({ received: true });
}
