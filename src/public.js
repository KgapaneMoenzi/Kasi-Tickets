import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { q } from './db.js';
import { listEvents } from './events.js';
import { createOrder, markOrderPaid, getOrderTickets, getOrder, bankDetails, failOrder } from './orders.js';
import { activeMethods, isDemo, startCardCheckout } from './payments.js';
import { HttpError, isUuid, text, int, phone } from './util.js';

const r = Router();
const orderLimit = rateLimit({ windowMs: 10 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });

// Category and area lists for the filter chips and dropdown
r.get('/meta', async (_req, res) => {
  const [c, a] = await Promise.all([
    q('SELECT id, name FROM categories ORDER BY name'),
    q('SELECT id, name FROM areas ORDER BY name'),
  ]);
  res.json({ categories: c.rows, areas: a.rows, feeCents: Number(process.env.FEE_CENTS ?? 600), paymentsMode: isDemo() ? 'demo' : 'live', methods: activeMethods() });
});

r.get('/events', async (req, res) => {
  const { category, area, q: search } = req.query;
  res.json(await listEvents({
    category: typeof category === 'string' ? category : undefined,
    area: typeof area === 'string' ? area : undefined,
    search: typeof search === 'string' && search.trim() ? search.trim().slice(0, 80) : undefined,
  }));
});

r.get('/events/:id', async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Event not found.');
  const [ev] = await listEvents({ id: req.params.id });
  if (!ev) throw new HttpError(404, 'Event not found.');
  res.json(ev);
});


// Step 1: reserve tickets. Holds them for 15 minutes while the buyer pays.
r.post('/orders', orderLimit, async (req, res) => {
  const b = req.body ?? {};
  if (!isUuid(b.eventId)) throw new HttpError(400, 'eventId is invalid.');
  if (!Array.isArray(b.items) || !b.items.length) throw new HttpError(400, 'Choose at least one ticket.');

  const merged = new Map();
  for (const it of b.items) {
    if (!isUuid(it?.ticketTypeId)) throw new HttpError(400, 'ticketTypeId is invalid.');
    const qty = int(it.qty, 'Quantity', { min: 1, max: 8 });
    merged.set(it.ticketTypeId, (merged.get(it.ticketTypeId) ?? 0) + qty);
  }
  const items = [...merged].map(([ticketTypeId, qty]) => ({ ticketTypeId, qty }));
  if (items.reduce((a, i) => a + i.qty, 0) > 8) throw new HttpError(400, 'You can buy at most 8 tickets per order.');

  const paymentMethod = activeMethods().includes(b.paymentMethod) ? b.paymentMethod : (() => { throw new HttpError(400, 'Choose a payment method.'); })();
  const order = await createOrder({
    eventId: b.eventId, items,
    buyerName: text(b.buyerName, 'Name', { min: 2, max: 80 }),
    buyerPhone: phone(b.buyerPhone),
    paymentMethod,
  });
  if (order.reference) order.bank = bankDetails();
  if (!isDemo() && paymentMethod === 'Card' && order.status === 'pending') {
    try { order.checkoutUrl = await startCardCheckout({ orderId: order.orderId, totalCents: order.totalCents, eventId: b.eventId }); }
    catch (e) { await failOrder(order.orderId); throw e; } // put the tickets back on sale
  }
  res.status(201).json(order);
});

// Step 2 (demo only): pretend the payment went through.
// In live mode this route is disabled; the payment provider's webhook will call markOrderPaid instead.
r.post('/orders/:id/pay', orderLimit, async (req, res) => {
  if (process.env.PAYMENTS_MODE !== 'demo') throw new HttpError(403, 'Demo payments are switched off.');
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Order not found.');
  res.json(await markOrderPaid(req.params.id, 'demo'));
});

r.get('/orders/:id', async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Order not found.');
  res.json(await getOrder(req.params.id));
});

// The order id is a long random value, so it acts as the buyer's private link to their tickets.
r.get('/orders/:id/tickets', async (req, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(404, 'Order not found.');
  const { rows } = await getOrderTickets(req.params.id);
  if (!rows.length) throw new HttpError(404, 'No tickets yet. If you just paid, wait a moment and try again.');
  res.json(rows);
});

export default r;
