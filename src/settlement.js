import { q, tx } from './db.js';
import { HttpError } from './util.js';

const DAY = 86_400_000, SAST = 2 * 3_600_000;

/** The next business day after the event day, in South African time. Public holidays are not considered. */
export function dueAt(startsAt) {
  const s = new Date(new Date(startsAt).getTime() + SAST);
  let d = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()) + DAY;
  const weekday = new Date(d).getUTCDay();
  if (weekday === 6) d += 2 * DAY; else if (weekday === 0) d += DAY;
  return new Date(d - SAST);
}

/**
 * What each organiser's events have earned, what we keep, and what is owed.
 * Only paid orders count. Our fee per paid ticket = the larger of the percentage and the minimum,
 * using the terms saved on the event. Free tickets cost nothing. A cancelled event owes nothing.
 */
export async function settlements({ organiserId, eventId } = {}, db = { query: q }) {
  const p = [], where = ['e.organiser_id IS NOT NULL'];
  if (organiserId) { p.push(organiserId); where.push(`e.organiser_id = $${p.length}`); }
  if (eventId) { p.push(eventId); where.push(`e.id = $${p.length}`); }
  const { rows } = await db.query(`
    SELECT e.id, e.title, e.starts_at AS "startsAt", e.status, e.fee_waived AS "feeWaived",
           e.fee_percent::float AS "feePercent", e.fee_min_cents AS "feeMinCents",
           org.id AS "organiserId", org.name AS organiser, org.payout_details AS "payoutDetails",
           COALESCE(s.tickets, 0) AS tickets, COALESCE(s.gross, 0) AS gross, COALESCE(s.fee, 0) AS fee,
           COALESCE(a.adj, 0) AS adjustments, COALESCE(py.paid, 0) AS paid
    FROM events e
    JOIN organisers org ON org.id = e.organiser_id
    LEFT JOIN LATERAL (
      SELECT count(*) AS tickets, sum(tt.price_cents) AS gross,
             sum(CASE WHEN e.fee_waived OR tt.price_cents = 0 THEN 0
                      ELSE GREATEST(ROUND(tt.price_cents * e.fee_percent / 100.0), e.fee_min_cents) END) AS fee
      FROM tickets t
      JOIN ticket_types tt ON tt.id = t.ticket_type_id
      JOIN orders o ON o.id = t.order_id
      WHERE tt.event_id = e.id AND t.status IN ('valid', 'used') AND o.status = 'paid') s ON true
    LEFT JOIN LATERAL (SELECT sum(amount_cents) AS adj FROM event_adjustments WHERE event_id = e.id) a ON true
    LEFT JOIN LATERAL (SELECT sum(amount_cents) AS paid FROM payouts WHERE event_id = e.id) py ON true
    WHERE ${where.join(' AND ')}
    ORDER BY e.starts_at DESC`, p);

  const ids = rows.map((r) => r.id);
  const adj = ids.length ? (await db.query(
    `SELECT event_id AS "eventId", amount_cents AS "amountCents", note, created_at AS "createdAt"
     FROM event_adjustments WHERE event_id = ANY($1) ORDER BY created_at`, [ids])).rows : [];

  const now = Date.now();
  return rows.map((r) => {
    const cancelled = r.status === 'cancelled';
    const gross = Number(r.gross), fee = cancelled ? 0 : Number(r.fee), adjustments = Number(r.adjustments), paid = Number(r.paid);
    const net = cancelled ? 0 : gross - fee + adjustments;
    const outstanding = net - paid, due = dueAt(r.startsAt);
    const status = cancelled ? 'cancelled'
      : outstanding === 0 && (paid > 0 || now >= due.getTime()) ? 'settled'
      : now < due.getTime() ? 'upcoming' : outstanding > 0 ? 'due' : 'settled';
    const s = new Date(new Date(r.startsAt).getTime() + SAST);
    return {
      id: r.id, title: r.title, organiserId: r.organiserId, organiser: r.organiser, payoutDetails: r.payoutDetails,
      eventDate: s.toISOString().slice(0, 10), dueAt: due.toISOString(), status,
      tickets: Number(r.tickets), grossCents: gross, feeCents: fee, feeWaived: r.feeWaived,
      feePercent: r.feePercent, feeMinCents: r.feeMinCents, adjustmentsCents: adjustments,
      netCents: net, paidCents: paid, outstandingCents: outstanding,
      adjustmentList: adj.filter((x) => x.eventId === r.id),
    };
  });
}

export async function addAdjustment(eventId, amountCents, note) {
  const [s] = await settlements({ eventId });
  if (!s) throw new HttpError(404, 'Event not found, or it has no organiser.');
  await q('INSERT INTO event_adjustments (event_id, amount_cents, note) VALUES ($1,$2,$3)', [eventId, amountCents, note]);
  return (await settlements({ eventId }))[0];
}

/** Record that the venue was paid what is outstanding. A lock stops a double click paying twice. */
export function recordPayout(eventId, { early = false, note = null } = {}) {
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [eventId]);
    const [s] = await settlements({ eventId }, c);
    if (!s) throw new HttpError(404, 'Event not found, or it has no organiser.');
    if (s.status === 'cancelled') throw new HttpError(409, 'This event was cancelled. Nothing is owed to the venue.');
    if (s.outstandingCents <= 0) throw new HttpError(400, 'Nothing to pay for this event.');
    if (s.status === 'upcoming' && !early) throw new HttpError(409, 'This payout is not due yet. Use Pay early to pay sooner.');
    await c.query('INSERT INTO payouts (event_id, amount_cents, note) VALUES ($1,$2,$3)', [eventId, s.outstandingCents, note]);
    return (await settlements({ eventId }, c))[0];
  });
}
