import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { q } from './db.js';
import { HttpError } from './util.js';
import { expirePending } from './orders.js';
import publicRoutes from './public.js';
import adminRoutes from './admin.js';
import { yocoWebhook, activeMethods } from './payments.js';

const app = express();
app.set('trust proxy', 1); // correct client IPs behind Render, Railway, Fly, etc.
// upgrade-insecure-requests is switched off so the site also works on http://localhost
app.use(helmet({ contentSecurityPolicy: { useDefaults: true, directives: { 'upgrade-insecure-requests': null } } }));

const origins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: origins.length ? origins : false }));
// Yoco's signature covers the exact bytes it sent, so this route reads the raw body before JSON parsing
app.post('/api/payments/yoco/webhook', express.raw({ type: '*/*', limit: '100kb' }), yocoWebhook);
app.use(express.json({ limit: '400kb' }));

app.get('/api/health', async (_req, res) => {
  await q('SELECT 1');
  res.json({ ok: true });
});
app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);
// The website itself (public/index.html) is served from the same address as the API
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '../public')));
app.use((_req, _res, next) => next(new HttpError(404, 'Not found.')));

app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
  if (err.code === '23514') return res.status(409).json({ error: 'Not enough tickets left.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`Kasi Tickets API listening on port ${port}`);
  console.log('Payment methods offered:', activeMethods().join(', ') || 'NONE (set up Yoco or your bank details in .env)');
  if (process.env.YOCO_SECRET_KEY && !process.env.YOCO_WEBHOOK_SECRET) console.warn('YOCO_WEBHOOK_SECRET is not set, so card payments cannot be confirmed yet. Run: npm run yoco:webhook');
});

// Free up tickets held by unpaid orders. Needs a server that stays running (not serverless).
setInterval(() => expirePending().catch((e) => console.error('expirePending failed:', e.message)), 60_000);
