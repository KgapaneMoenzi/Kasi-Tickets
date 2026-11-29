import crypto from 'node:crypto';
import { q } from './db.js';
import { HttpError } from './util.js';
import { markOrderPaid } from './orders.js';

// Card payments through Yoco's hosted Checkout. We never see card details.
const BASE = process.env.YOCO_API_BASE || 'https://payments.yoco.com/api';
const UNAVAILABLE = 'Card payments are unavailable right now. Please try again or use bank transfer.';

export const isDemo = () => process.env.PAYMENTS_MODE === 'demo';
export const yocoEnabled = () => !!process.env.YOCO_SECRET_KEY && !!process.env.PUBLIC_URL;
export const eftEnabled = () => !!process.env.BANK_ACCOUNT_NUMBER;

/** Which payment methods buyers are offered, decided by what is configured in .env */
export const activeMethods = () => isDemo()
  ? ['Card', 'Instant EFT', 'Cash voucher', 'Bank transfer']
  : [...(yocoEnabled() ? ['Card'] : []), ...(eftEnabled() ? ['Bank transfer'] : [])];

/** Create a Yoco checkout for an order and remember its id. Returns the page to send the buyer to. */
export async function startCardCheckout({ orderId, totalCents, eventId }) {
  if (totalCents < 200) throw new HttpError(400, 'Card payments need an order of at least R2.');
  const site = process.env.PUBLIC_URL.replace(/\/$/, '');
  let r;
  try {
    r = await fetch(`${BASE}/checkouts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.YOCO_SECRET_KEY}`,
        'Idempotency-Key': `kasi-${orderId}`,
      },
      body: JSON.stringify({
        amount: totalCents, currency: 'ZAR',
        successUrl: `${site}/#tickets`, cancelUrl: `${site}/#event-${eventId}`, failureUrl: `${site}/#tickets`,
        metadata: { orderId },
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    console.error('Yoco unreachable:', e.message);
    throw new HttpError(502, UNAVAILABLE);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id || !j.redirectUrl) {
    console.error('Yoco checkout failed:', r.status, JSON.stringify(j).slice(0, 300));
    throw new HttpError(502, UNAVAILABLE);
  }
  await q('UPDATE orders SET checkout_id = $2, checkout_url = $3 WHERE id = $1', [orderId, j.id, j.redirectUrl]);
  return j.redirectUrl;
}

/** Standard Webhooks check used by Yoco: HMAC-SHA256 over "id.timestamp.body", key = base64 part after whsec_ */
export function verifyWebhook(rawBody, headers, secret, now = Date.now()) {
  const id = headers['webhook-id'], ts = headers['webhook-timestamp'], sig = headers['webhook-signature'];
  if (!id || !ts || !sig || typeof secret !== 'string' || !secret.startsWith('whsec_')) return false;
  if (!Number.isFinite(Number(ts)) || Math.abs(now / 1000 - Number(ts)) > 180) return false; // replay window
  const key = Buffer.from(secret.slice(6), 'base64');
  const expected = crypto.createHmac('sha256', key).update(`${id}.${ts}.`).update(rawBody).digest();
  for (const entry of String(sig).split(' ')) {
    const [version, s] = entry.split(',');
    if (version !== 'v1' || !s) continue;
    const got = Buffer.from(s, 'base64');
    if (got.length === expected.length && crypto.timingSafeEqual(got, expected)) return true;
  }
  return false;
}

/** Express handler for Yoco's payment notifications. Needs the raw request body. */
export async function yocoWebhook(req, res) {
  if (!verifyWebhook(req.body, req.headers, process.env.YOCO_WEBHOOK_SECRET)) {
    return res.status(401).json({ error: 'Bad signature.' });
  }
  let ev;
  try { ev = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Invalid JSON.' }); }

  // Yoco sends events for every payment on the account, so only act on checkouts we created.
  const checkoutId = ev?.payload?.metadata?.checkoutId;
  if (ev?.type === 'payment.succeeded' && typeof checkoutId === 'string') {
    const f = await q('SELECT id, total_cents FROM orders WHERE checkout_id = $1', [checkoutId]);
    if (f.rowCount) {
      const order = f.rows[0], paid = ev.payload.amount;
      if (Number.isInteger(paid) && paid < order.total_cents) {
        console.error(`Yoco payment for order ${order.id} was ${paid} cents, expected ${order.total_cents}. Not confirmed.`);
      } else {
        const ref = 'yoco:' + (ev.payload.id || ev.id || checkoutId);
        try { await markOrderPaid(order.id, ref); }
        catch (e) {
          if (!(e instanceof HttpError)) throw e;
          // Money arrived but the tickets are gone: keep the payment reference so the admin sees "refund needed"
          await q('UPDATE orders SET payment_ref = $2 WHERE id = $1', [order.id, ref]);
          console.error(`REFUND NEEDED for order ${order.id}: ${e.message}`);
        }
      }
    }
  }
  res.sendStatus(200); // always answer 2xx quickly for events we have handled or ignored
}

export async function registerWebhook(url) {
  const r = await fetch(`${BASE}/webhooks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.YOCO_SECRET_KEY}` },
    body: JSON.stringify({ name: 'kasi-tickets', url }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Yoco refused the webhook (${r.status}): ${JSON.stringify(j).slice(0, 300)}`);
  return j;
}
