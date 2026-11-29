import crypto from 'node:crypto';
import { q, tx, pool } from './db.js';
import { HttpError, ticketCode } from './util.js';

const FEE_CENTS = Number(process.env.FEE_CENTS ?? 600);
const HOLD_MINUTES = 15;
const EFT_HOLD_HOURS = Number(process.env.EFT_HOLD_HOURS ?? 12); // bank transfers need longer

/**
 * Reserve tickets and create a pending order, all in one transaction.
 * The UPDATE ... WHERE sold + qty <= capacity is atomic, so two buyers can never
 * take the last ticket at the same time.
 */
export function createOrder({ eventId, items, buyerName, buyerPhone, paymentMethod }) {
  return tx(async (c) => {
    const ev = await c.query(
      `SELECT id FROM events
       WHERE id = $1 AND status = 'published' AND starts_at > now() - interval '3 hours'`,
      [eventId]
    );
    if (!ev.rowCount) throw new HttpError(404, 'This event is not on sale.');

    // Lock ticket types in a fixed order so concurrent orders cannot deadlock.
    const sorted = [...items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
    const lines = [];
    let subtotal = 0, paidCount = 0;
    for (const it of sorted) {
      const r = await c.query(
        `UPDATE ticket_types SET sold = sold + $3
         WHERE id = $1 AND event_id = $2 AND sold + $3 <= capacity
         RETURNING id, name, price_cents`,
        [it.ticketTypeId, eventId, it.qty]
      );
      if (!r.rowCount) throw new HttpError(409, 'Not enough tickets left for one of the types you chose.');
      const t = r.rows[0];
      lines.push({ ...t, qty: it.qty });
      subtotal += t.price_cents * it.qty;
      if (t.price_cents > 0) paidCount += it.qty;
    }

    const fee = paidCount * FEE_CENTS;
    const total = subtotal + fee;
    const free = total === 0;

    // Bank transfers get a short unique reference like KT482913 for the buyer to use
    let reference = null;
    if (paymentMethod === 'Bank transfer' && !free) {
      for (let i = 0; i < 8 && !reference; i++) {
        const r = 'KT' + String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
        if (!(await c.query('SELECT 1 FROM orders WHERE reference = $1', [r])).rowCount) reference = r;
      }
    }
    const o = await c.query(
      `INSERT INTO orders (buyer_name, buyer_phone, payment_method, subtotal_cents, fee_cents, total_cents, status, reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, status`,
      [buyerName, buyerPhone, paymentMethod, subtotal, fee, total, free ? 'paid' : 'pending', reference]
    );
    const order = o.rows[0];

    for (const l of lines)
      for (let i = 0; i < l.qty; i++)
        await c.query(
          `INSERT INTO tickets (code, order_id, ticket_type_id, status) VALUES ($1,$2,$3,$4)`,
          [ticketCode(), order.id, l.id, free ? 'valid' : 'reserved']
        );

    return {
      orderId: order.id, status: order.status, reference,
      subtotalCents: subtotal, feeCents: fee, totalCents: total,
      holdMinutes: free ? null : reference ? EFT_HOLD_HOURS * 60 : HOLD_MINUTES,
    };
  });
}

/**
 * Call this when a payment is confirmed (demo button now, PayFast/Peach webhook later).
 * Safe to call twice for the same order.
 */
export function markOrderPaid(orderId, paymentRef = null) {
  return tx(async (c) => {
    const r = await c.query(
      `UPDATE orders SET status = 'paid', payment_ref = $2
       WHERE id = $1 AND status = 'pending' RETURNING id`,
      [orderId, paymentRef]
    );
    if (r.rowCount) {
      await c.query(`UPDATE tickets SET status = 'valid' WHERE order_id = $1 AND status = 'reserved'`, [orderId]);
      return { status: 'paid' };
    }
    const cur = await c.query(`SELECT status FROM orders WHERE id = $1 FOR UPDATE`, [orderId]);
    if (!cur.rowCount) throw new HttpError(404, 'Order not found.');
    if (cur.rows[0].status === 'paid') return { status: 'paid' };
    if (cur.rows[0].status !== 'failed') throw new HttpError(409, 'This order cannot be confirmed.');
    // Money arrived after the hold expired: take the tickets back if any are still free
    const need = await c.query(
      `SELECT ticket_type_id, count(*)::int AS n FROM tickets WHERE order_id = $1 AND status = 'void' GROUP BY 1`, [orderId]);
    for (const r of need.rows) {
      const u = await c.query(
        `UPDATE ticket_types SET sold = sold + $2 WHERE id = $1 AND sold + $2 <= capacity`, [r.ticket_type_id, r.n]);
      if (!u.rowCount) throw new HttpError(409, 'Paid after the hold expired and the tickets sold out. Refund this buyer.');
    }
    await c.query(`UPDATE tickets SET status = 'valid' WHERE order_id = $1 AND status = 'void'`, [orderId]);
    await c.query(`UPDATE orders SET status = 'paid', payment_ref = $2 WHERE id = $1`, [orderId, paymentRef]);
    return { status: 'paid', revived: true };
  });
}

/** Release tickets held by orders that were never paid. */
export async function expirePending() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const exp = await c.query(
      `UPDATE orders SET status = 'failed'
       WHERE status = 'pending' AND created_at < now() -
         CASE WHEN payment_method = 'Bank transfer' THEN make_interval(hours => $2) ELSE make_interval(mins => $1) END
       RETURNING id`,
      [HOLD_MINUTES, EFT_HOLD_HOURS]
    );
    if (exp.rowCount) {
      const ids = exp.rows.map((r) => r.id);
      await c.query(
        `UPDATE ticket_types tt SET sold = tt.sold - x.n
         FROM (SELECT ticket_type_id, count(*)::int AS n FROM tickets
               WHERE order_id = ANY($1) AND status = 'reserved' GROUP BY ticket_type_id) x
         WHERE tt.id = x.ticket_type_id`, [ids]);
      await c.query(`UPDATE tickets SET status = 'void' WHERE order_id = ANY($1) AND status = 'reserved'`, [ids]);
    }
    await c.query('COMMIT');
    return exp.rowCount;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export const getOrderTickets = (orderId) => q(
  `SELECT o.status AS "orderStatus", o.buyer_name AS "buyerName",
          t.code, t.status, tt.name AS "ticketType",
          e.id AS "eventId", e.title, e.featuring, e.venue, e.starts_at AS "startsAt"
   FROM orders o
   JOIN tickets t ON t.order_id = o.id
   JOIN ticket_types tt ON tt.id = t.ticket_type_id
   JOIN events e ON e.id = tt.event_id
   WHERE o.id = $1 AND t.status IN ('valid','used')
   ORDER BY t.code`, [orderId]);

export const bankDetails = () => ({
  bank: process.env.BANK_NAME || 'Capitec',
  accountName: process.env.BANK_ACCOUNT_NAME || '',
  accountNumber: process.env.BANK_ACCOUNT_NUMBER || '',
  accountType: process.env.BANK_ACCOUNT_TYPE || '',
  branchCode: process.env.BANK_BRANCH_CODE || '470010',
});

const TITLE = `(SELECT e.title FROM tickets t JOIN ticket_types tt ON tt.id = t.ticket_type_id
                 JOIN events e ON e.id = tt.event_id WHERE t.order_id = o.id LIMIT 1)`;
const QTY = `(SELECT count(*)::int FROM tickets WHERE order_id = o.id)`;

/** One order, for the buyer's "My tickets" page. The order id is their private link. */
export async function getOrder(id) {
  const { rows } = await q(
    `SELECT o.status, o.reference, o.payment_method AS "paymentMethod", o.total_cents AS "totalCents",
            o.created_at AS "createdAt", o.checkout_url AS "checkoutUrl", ${TITLE} AS title, ${QTY} AS qty
     FROM orders o WHERE o.id = $1`, [id]);
  if (!rows.length) throw new HttpError(404, 'Order not found.');
  const o = rows[0];
  if (o.status !== 'pending') delete o.checkoutUrl;
  if (o.status === 'pending' && o.reference) {
    o.bank = bankDetails();
    o.expiresAt = new Date(new Date(o.createdAt).getTime() + EFT_HOLD_HOURS * 3_600_000);
  }
  return o;
}

/** Bank transfer orders waiting for money (plus ones that expired in the last 3 days) */
export const listPendingOrders = async () => (await q(
  `SELECT o.id, o.reference, o.buyer_name AS "buyerName", o.buyer_phone AS "buyerPhone",
          o.total_cents AS "totalCents", o.status, o.created_at AS "createdAt", (o.payment_ref IS NOT NULL) AS paid, ${TITLE} AS title, ${QTY} AS qty
   FROM orders o
   WHERE (o.payment_method = 'Bank transfer'
          AND (o.status = 'pending' OR (o.status = 'failed' AND o.created_at > now() - interval '3 days')))
      OR (o.status = 'failed' AND o.payment_ref IS NOT NULL)
   ORDER BY o.created_at`)).rows;

/**
 * Match statement lines (reference + amount received) to orders.
 * apply=false only reports what would happen. apply=true confirms the payments.
 */
export async function matchStatement(rows, apply) {
  const out = [], seen = new Set();
  for (const r of rows) {
    if (seen.has(r.reference)) continue;
    seen.add(r.reference);
    const base = { reference: r.reference, amountCents: r.amountCents };
    const f = await q(`SELECT id, status, total_cents AS total, buyer_name AS "buyerName" FROM orders WHERE reference = $1`, [r.reference]);
    if (!f.rowCount) { out.push({ ...base, result: 'not_found' }); continue; }
    const o = f.rows[0];
    Object.assign(base, { buyerName: o.buyerName, expectedCents: o.total });
    if (o.status === 'paid') { out.push({ ...base, result: 'already_paid' }); continue; }
    if (o.status === 'refunded') { out.push({ ...base, result: 'refunded' }); continue; }
    if (r.amountCents < o.total) { out.push({ ...base, result: 'wrong_amount' }); continue; }
    if (!apply) { out.push({ ...base, result: o.status === 'failed' ? 'ok_late' : 'ok' }); continue; }
    try { await markOrderPaid(o.id, 'statement'); out.push({ ...base, result: 'confirmed' }); }
    catch (e) {
      if (e instanceof HttpError) { out.push({ ...base, result: 'sold_out', message: e.message }); continue; }
      throw e;
    }
  }
  return out;
}

/** Cancel one unpaid order and put its tickets back on sale (used when the card checkout cannot be created) */
export async function failOrder(orderId) {
  await tx(async (c) => {
    const r = await c.query(`UPDATE orders SET status = 'failed' WHERE id = $1 AND status = 'pending' RETURNING id`, [orderId]);
    if (!r.rowCount) return;
    await c.query(
      `UPDATE ticket_types tt SET sold = tt.sold - x.n
       FROM (SELECT ticket_type_id, count(*)::int AS n FROM tickets
             WHERE order_id = $1 AND status = 'reserved' GROUP BY ticket_type_id) x
       WHERE tt.id = x.ticket_type_id`, [orderId]);
    await c.query(`UPDATE tickets SET status = 'void' WHERE order_id = $1 AND status = 'reserved'`, [orderId]);
  });
}
