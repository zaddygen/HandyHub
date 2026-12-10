// PayMongo Hosted Checkout (test mode).
// Docs: https://docs.paymongo.com/docs/payment-channels-hosted-checkout
// Without PAYMONGO_SECRET_KEY the app uses its own simulated checkout instead.
import crypto from 'node:crypto';
import { HttpError } from './errors.js';

const BASE = 'https://api.paymongo.com/v2';

export const paymongoEnabled = () => Boolean(process.env.PAYMONGO_SECRET_KEY);

const headers = () => ({
  'Content-Type': 'application/json',
  Authorization: 'Basic ' + Buffer.from(`${process.env.PAYMONGO_SECRET_KEY}:`).toString('base64'),
});

export async function createCheckout(job) {
  const client = process.env.CLIENT_URL || 'http://localhost:5173';
  const res = await fetch(`${BASE}/checkout_sessions`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      data: {
        attributes: {
          line_items: [{
            name: `HandyHub job #${job.id}: ${job.title}`.slice(0, 100),
            amount: job.price * 100, // PayMongo uses centavos
            currency: 'PHP',
            quantity: 1,
          }],
          payment_method_types: ['gcash', 'paymaya', 'card'],
          success_url: `${client}/c/payment-success?job=${job.id}`,
          cancel_url: `${client}/c/jobs`,
          reference_number: `HH-JOB-${job.id}`,
          description: 'Held in HandyHub escrow until you approve the work',
        },
      },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `PayMongo error: ${body.errors?.[0]?.detail || res.status}`);
  return { id: body.data.id, url: body.data.attributes.checkout_url };
}

// Used when the customer comes back from checkout, so payments confirm on localhost
// without a public webhook URL. The webhook below stays the source of truth.
// Check these field names against a real test payment in your PayMongo dashboard.
export async function isCheckoutPaid(sessionId) {
  const res = await fetch(`${BASE}/checkout_sessions/${sessionId}`, { headers: headers() });
  if (!res.ok) return false;
  const a = (await res.json()).data?.attributes || {};
  return a.status === 'paid'
    || (a.payments || []).some((p) => p.attributes?.status === 'paid')
    || a.payment_intent?.attributes?.status === 'succeeded';
}

// Checks the Paymongo-Signature header ("t=...,te=...,li=...") when a webhook secret is set.
export function verifyWebhook(rawBody, header) {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
  if (!secret) return true;
  const parts = Object.fromEntries(String(header || '').split(',').map((p) => p.split('=')));
  const expected = crypto.createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex');
  const got = parts.te || parts.li || '';
  return got.length === expected.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}
