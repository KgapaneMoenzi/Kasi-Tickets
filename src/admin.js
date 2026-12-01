import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { q, tx } from './db.js';
import { listEvents } from './events.js';
import { checkPassword, signToken, requireUser, requireSuper, hashPassword, verifyPassword } from './auth.js';
import { HttpError, isUuid, text, int } from './util.js';
import { listPendingOrders, markOrderPaid, matchStatement } from './orders.js';
import { settlements, addAdjustment, recordPayout } from './settlement.js';

const r = Router();
// 10 login attempts per 15 minutes per address. LOGIN_LIMIT exists only so automated tests can raise it.
const loginLimit = rateLimit({ windowMs: 15 * 60_000, limit: Number(process.env.LOGIN_LIMIT ?? 10), standardHeaders: true, legacyHeaders: false });

// Used to keep login timing the same whether or not an email exists
const DUMMY_HASH = await hashPassword(crypto.randomBytes(8).toString('hex'));
const TEMP_CHARS = 'abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRTUVWXYZ2346789';
const tempPassword = () => Array.from(crypto.randomBytes(12), (b) => TEMP_CHARS[b % TEMP_CHARS.length]).join('');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const num = (v, name, min, max) => {
  const n = Number(v);
  if (v === '' || v === null || !Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${name} must be between ${min} and ${max}.`);
  return n;
};

// Main admin logs in with just the password. An organiser logs in with email and password.
r.post('/login', loginLimit, async (req, res) => {
  const b = req.body ?? {};
  if (typeof b.email === 'string' && b.email.trim()) {
    const { rows } = await q('SELECT id, name, password_hash, status FROM organisers WHERE lower(email) = lower($1)', [b.email.trim()]);
    const o = rows[0];
    const good = await verifyPassword(String(b.password ?? ''), o?.password_hash ?? DUMMY_HASH);
    if (!o || !good || o.status !== 'active') throw new HttpError(401, 'Wrong email or password.');
    return res.json({ token: signToken({ role: 'organiser', id: o.id }), role: 'organiser', name: o.name });
  }
  if (!checkPassword(b.password)) throw new HttpError(401, 'Wrong password.');
  res.json({ token: signToken({ role: 'admin' }), role: 'admin' });
});

r.use(requireUser);

r.get('/me', (req, res) => res.json(req.user.role === 'admin'
  ? { role: 'admin', name: 'Admin' }
  : { role: 'organiser', id: req.user.id, name: req.user.name }));

r.post('/password', async (req, res) => {
  if (req.user.role !== 'organiser') throw new HttpError(400, 'The main admin password is set in the server settings.');
  const next = text(req.body?.password, 'New password', { min: 8, max: 100 });
  const { rows } = await q('SELECT password_hash FROM organisers WHERE id = $1', [req.user.id]);
  if (!(await verifyPassword(String(req.body?.current ?? ''), rows[0].password_hash))) throw new HttpError(401, 'Your current password is wrong.');
  await q('UPDATE organisers SET password_hash = $2 WHERE id = $1', [req.user.id, await hashPassword(next)]);
  res.json({ ok: true });
});

/** Organisers may only touch their own events. Anyone else's event looks like it does not exist. */
async function ownsEvent(user, id) {
  if (!isUuid(id)) throw new HttpError(404, 'Event not found.');
  const { rows } = await q('SELECT organiser_id FROM events WHERE id = $1', [id]);
  if (!rows.length || (user.role === 'organiser' && rows[0].organiser_id !== user.id)) throw new HttpError(404, 'Event not found.');
}

// Categories and areas: main admin only
for (const [path, table, label] of [['categories', 'categories', 'Category'], ['areas', 'areas', 'Area']]) {
  r.post(`/${path}`, requireSuper, async (req, res) => {
    const name = text(req.body?.name, `${label} name`, { max: 60 });
    const out = await q(`INSERT INTO ${table} (name) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id, name`, [name]);
    if (!out.rowCount) throw new HttpError(409, `${name} is already on the list.`);
    res.status(201).json(out.rows[0]);
  });
  r.delete(`/${path}/:id`, requireSuper, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(404, `${label} not found.`);
    try {
      const out = await q(`DELETE FROM ${table} WHERE id = $1`, [id]);
      if (!out.rowCount) throw new HttpError(404, `${label} not found.`);
    } catch (e) {
      if (e.code === '23503') throw new HttpError(409, 'Change or delete the events using it first.');
      throw e;
    }
    res.status(204).end();
  });
}

// Organiser accounts: main admin only, invite-only
r.get('/organisers', requireSuper, async (_req, res) => res.json((await q(
  `SELECT o.id, o.name, o.email, o.phone, o.status, o.created_at AS "createdAt",
          o.fee_percent::float AS "feePercent", o.fee_min_cents AS "feeMinCents",
          o.free_events_left AS "freeEvents", o.payout_details AS "payoutDetails",
          (SELECT count(*)::int FROM events e WHERE e.organiser_id = o.id) AS events
   FROM organisers o ORDER BY o.created_at`)).rows));

r.post('/organisers', requireSuper, async (req, res) => {
  const b = req.body ?? {};
  const name = text(b.name, 'Name', { min: 2, max: 80 });
  const email = text(b.email, 'Email', { max: 120 });
  if (!EMAIL.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  const phone = text(b.phone, 'Phone', { optional: true, max: 20 });
  // Default terms: 5% with a R2 minimum per paid ticket, and the first event free
  const pct = b.feePercent == null ? 5 : num(b.feePercent, 'Fee percent', 0, 30);
  const min = b.feeMinCents == null ? 200 : Math.round(num(b.feeMinCents, 'Minimum fee', 0, 10000));
  const free = b.freeEvents == null ? 1 : Math.round(num(b.freeEvents, 'Free events', 0, 50));
  const details = text(b.payoutDetails, 'Payout details', { optional: true, max: 300 });
  const pw = tempPassword();
  try {
    const out = await q(
      `INSERT INTO organisers (name, email, phone, password_hash, fee_percent, fee_min_cents, free_events_left, payout_details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, name, email`,
      [name, email, phone, await hashPassword(pw), pct, min, free, details]);
    res.status(201).json({ ...out.rows[0], tempPassword: pw });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'That email already has an account.');
    throw e;
  }
});

// Suspend or reactivate an organiser, or issue a new temporary password
r.patch('/organisers/:id', requireSuper, async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Organiser not found.');
  const b = req.body ?? {};
  const out = { ok: true };
  if (b.status !== undefined) {
    if (!['active', 'suspended'].includes(b.status)) throw new HttpError(400, 'status must be active or suspended.');
    const u = await q('UPDATE organisers SET status = $2 WHERE id = $1 RETURNING id', [req.params.id, b.status]);
    if (!u.rowCount) throw new HttpError(404, 'Organiser not found.');
  }
  if (b.resetPassword === true) {
    const pw = tempPassword();
    const u = await q('UPDATE organisers SET password_hash = $2 WHERE id = $1 RETURNING id', [req.params.id, await hashPassword(pw)]);
    if (!u.rowCount) throw new HttpError(404, 'Organiser not found.');
    out.tempPassword = pw;
  }
  const sets = [], vals = [req.params.id];
  const add = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
  if (b.feePercent !== undefined) add('fee_percent', num(b.feePercent, 'Fee percent', 0, 30));
  if (b.feeMinCents !== undefined) add('fee_min_cents', Math.round(num(b.feeMinCents, 'Minimum fee', 0, 10000)));
  if (b.freeEvents !== undefined) add('free_events_left', Math.round(num(b.freeEvents, 'Free events', 0, 50)));
  if (b.payoutDetails !== undefined) add('payout_details', text(b.payoutDetails, 'Payout details', { optional: true, max: 300 }));
  if (sets.length) {
    const u = await q(`UPDATE organisers SET ${sets.join(', ')} WHERE id = $1 RETURNING id`, vals);
    if (!u.rowCount) throw new HttpError(404, 'Organiser not found.');
  }
  res.json(out);
});

// Events: the main admin sees all, an organiser sees only their own
r.get('/events', async (req, res) =>
  res.json(await listEvents({ admin: true, organiserId: req.user.role === 'organiser' ? req.user.id : undefined })));

r.post('/events', async (req, res) => {
  const b = req.body ?? {};
  const startsAt = new Date(b.startsAt);
  if (!b.startsAt || Number.isNaN(startsAt.getTime())) throw new HttpError(400, 'startsAt must be a date and time, like 2026-12-05T19:00:00+02:00.');
  if (startsAt <= new Date()) throw new HttpError(400, 'Choose a date in the future.');
  if (!Array.isArray(b.tiers) || b.tiers.length < 1 || b.tiers.length > 10) throw new HttpError(400, 'Add 1 to 10 ticket types.');

  const tiers = b.tiers.map((t, i) => ({
    name: text(t?.name, `Ticket type ${i + 1} name`, { max: 60 }),
    price: int(t?.priceCents, `Ticket type ${i + 1} price`, { max: 5_000_000 }),
    cap: int(t?.capacity, `Ticket type ${i + 1} quantity`, { min: 1, max: 100_000 }),
  }));
  const data = [
    text(b.title, 'Event name', { min: 3, max: 120 }),
    text(b.featuring, 'Featuring', { optional: true, max: 120 }),
    text(b.description, 'Description', { optional: true, max: 1000 }) ?? 'Hosted on Kasi Tickets.',
    int(b.categoryId, 'categoryId', { min: 1 }),
    int(b.areaId, 'areaId', { min: 1 }),
    text(b.venue, 'Venue', { max: 120 }),
    startsAt.toISOString(),
    b.ageLimit == null ? null : int(b.ageLimit, 'Age limit', { min: 0, max: 99 }),
    typeof b.poster === 'string' && b.poster.length <= 250_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.poster) ? b.poster : null,
    // An organiser's events always belong to them. The main admin may assign one.
    req.user.role === 'organiser' ? req.user.id : (isUuid(b.organiserId) ? b.organiserId : null),
  ];

  try {
    const id = await tx(async (c) => {
      // Save the organiser's fee terms on the event, so later changes never alter an old event.
      // An organiser's first event(s) can be free of our fee.
      let terms = [0, 0, false];
      if (data[9]) {
        const t = await c.query('SELECT fee_percent, fee_min_cents, free_events_left FROM organisers WHERE id = $1 FOR UPDATE', [data[9]]);
        if (!t.rowCount) throw new HttpError(400, 'That organiser does not exist.');
        const waived = t.rows[0].free_events_left > 0;
        if (waived) await c.query('UPDATE organisers SET free_events_left = free_events_left - 1 WHERE id = $1', [data[9]]);
        terms = [t.rows[0].fee_percent, t.rows[0].fee_min_cents, waived];
      }
      const e = await c.query(
        `INSERT INTO events (title, featuring, description, category_id, area_id, venue, starts_at, age_limit, poster, organiser_id,
                            fee_percent, fee_min_cents, fee_waived)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, [...data, ...terms]);
      for (const t of tiers)
        await c.query(`INSERT INTO ticket_types (event_id, name, price_cents, capacity) VALUES ($1,$2,$3,$4)`,
          [e.rows[0].id, t.name, t.price, t.cap]);
      return e.rows[0].id;
    });
    res.status(201).json((await listEvents({ admin: true, id }))[0]);
  } catch (e) {
    if (e.code === '23503') throw new HttpError(400, 'That category, area or organiser does not exist.');
    throw e;
  }
});

// Publish, hide or cancel an event
r.patch('/events/:id', async (req, res) => {
  await ownsEvent(req.user, req.params.id);
  const status = req.body?.status;
  if (!['draft', 'published', 'cancelled'].includes(status)) throw new HttpError(400, 'status must be draft, published or cancelled.');
  await q(`UPDATE events SET status = $2 WHERE id = $1`, [req.params.id, status]);
  res.json((await listEvents({ admin: true, id: req.params.id }))[0]);
});

// Only events that never sold anything can be deleted. Otherwise cancel them and refund buyers.
r.delete('/events/:id', async (req, res) => {
  await ownsEvent(req.user, req.params.id);
  try {
    const ev = (await q('SELECT fee_waived, organiser_id FROM events WHERE id = $1', [req.params.id])).rows[0];
    await q(`DELETE FROM events WHERE id = $1`, [req.params.id]);
    // Deleting an event that sold nothing gives the organiser their free-event slot back
    if (ev?.fee_waived && ev.organiser_id) await q('UPDATE organisers SET free_events_left = free_events_left + 1 WHERE id = $1', [ev.organiser_id]);
  } catch (e) {
    if (e.code === '23503') throw new HttpError(409, 'This event has tickets. Cancel it instead of deleting it.');
    throw e;
  }
  res.status(204).end();
});

// What each venue is owed. Organisers see their own, the main admin sees all and records payouts.
r.get('/settlements', async (req, res) =>
  res.json(await settlements({ organiserId: req.user.role === 'organiser' ? req.user.id : undefined })));

r.post('/events/:id/adjustments', requireSuper, async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Event not found.');
  const amount = int(req.body?.amountCents, 'Amount', { min: -100_000_000, max: 100_000_000 });
  if (amount === 0) throw new HttpError(400, 'Amount cannot be zero.');
  res.status(201).json(await addAdjustment(req.params.id, amount, text(req.body?.note, 'Reason', { max: 200 })));
});

r.post('/events/:id/payout', requireSuper, async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Event not found.');
  res.json(await recordPayout(req.params.id, { early: req.body?.early === true, note: text(req.body?.note, 'Note', { optional: true, max: 200 }) }));
});

// Bank transfer payments: main admin only, because the money lands in the main account
r.get('/orders/pending', requireSuper, async (_req, res) => res.json(await listPendingOrders()));

r.post('/orders/:id/confirm', requireSuper, async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Order not found.');
  res.json(await markOrderPaid(req.params.id, 'manual'));
});

r.post('/payments/import', requireSuper, async (req, res) => {
  const b = req.body ?? {};
  if (!Array.isArray(b.rows) || b.rows.length > 2000) throw new HttpError(400, 'Send up to 2000 rows.');
  const rows = b.rows.map((x) => ({
    reference: text(x?.reference, 'Reference', { max: 12 }).toUpperCase(),
    amountCents: int(x?.amountCents, 'Amount', { max: 100_000_000 }),
  }));
  if (rows.some((x) => !/^KT\d{6}$/.test(x.reference))) throw new HttpError(400, 'A reference in the file is invalid.');
  res.json(await matchStatement(rows, b.apply === true));
});

// Live gate numbers for one event
r.get('/events/:id/stats', async (req, res) => {
  await ownsEvent(req.user, req.params.id);
  const out = await q(
    `SELECT count(*) FILTER (WHERE t.status IN ('valid','used'))::int AS sold,
            count(*) FILTER (WHERE t.status = 'used')::int AS "checkedIn"
     FROM tickets t JOIN ticket_types tt ON tt.id = t.ticket_type_id WHERE tt.event_id = $1`, [req.params.id]);
  res.json(out.rows[0]);
});

// Gate scanner. Marks a valid ticket as used in one atomic step, so a code works once.
r.post('/scan', async (req, res) => {
  const code = text(req.body?.code, 'Ticket code', { max: 30 }).toUpperCase();
  const eventId = req.body?.eventId ?? null;
  if (eventId !== null && !isUuid(eventId)) throw new HttpError(400, 'eventId is invalid.');
  if (req.user.role === 'organiser') {
    if (!eventId) throw new HttpError(400, 'Choose an event first.');
    await ownsEvent(req.user, eventId);
  }

  const ok = await q(
    `UPDATE tickets t SET status = 'used', used_at = now()
     FROM ticket_types tt, orders o
     WHERE t.ticket_type_id = tt.id AND t.order_id = o.id
       AND t.code = $1 AND t.status = 'valid' AND ($2::uuid IS NULL OR tt.event_id = $2::uuid)
     RETURNING t.code, tt.name AS "ticketType", o.buyer_name AS "buyerName"`, [code, eventId]);
  if (ok.rowCount) return res.json({ result: 'ok', ...ok.rows[0] });

  const why = await q(
    `SELECT t.status, t.used_at AS "usedAt", tt.event_id AS "eventId"
     FROM tickets t JOIN ticket_types tt ON tt.id = t.ticket_type_id WHERE t.code = $1`, [code]);
  if (!why.rowCount) return res.json({ result: 'invalid' });
  const w = why.rows[0];
  if (eventId && w.eventId !== eventId) return res.json({ result: 'wrong_event' });
  if (w.status === 'used') return res.json({ result: 'already_used', usedAt: w.usedAt });
  res.json({ result: w.status === 'reserved' ? 'not_paid' : 'void' });
});

export default r;
