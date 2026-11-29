import 'dotenv/config';
import { registerWebhook } from './payments.js';

// Run once after your site is online: npm run yoco:webhook
const site = process.env.PUBLIC_URL;
if (!process.env.YOCO_SECRET_KEY || !site) {
  console.error('Set YOCO_SECRET_KEY and PUBLIC_URL (your https website address) in .env first.');
  process.exit(1);
}
const url = `${site.replace(/\/$/, '')}/api/payments/yoco/webhook`;
const w = await registerWebhook(url);
console.log(`Webhook registered for ${url}`);
console.log('Copy this secret into .env as YOCO_WEBHOOK_SECRET. Yoco shows it only once:');
console.log(w.secret);
