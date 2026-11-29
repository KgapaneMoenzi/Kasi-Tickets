import 'dotenv/config';
import { pool, tx } from './db.js';

// Adds sample categories, areas and events so the site is not empty.
// Safe to run twice. Delete the samples from the admin page when you add real events.
const cats = ['Tavern night', 'Lounge and pool', 'Comedy', 'Music', 'Sports', 'Community'];
const areas = ['Mamelodi', 'Soshanguve', 'Atteridgeville', 'Mabopane', 'Pretoria CBD'];

// Next given weekday (0 = Sunday) at a South African hour, plus extra weeks
const when = (dow, hour, weeks = 0) => {
  const d = new Date(); d.setUTCHours(hour - 2, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + ((dow - d.getUTCDay() + 7) % 7 || 7) + weeks * 7);
  return d.toISOString();
};
const note = ' This is a sample event. Delete it in the admin when you add your real ones.';
const events = [
  ['Friday Night Live', 'DJ Lerato', 'Tavern night', 'Mamelodi', 'Mams Tavern', when(5, 20), 18, 'Celebrity night with a full dance floor and bottle service.', [['General', 8000, 200], ['VIP', 20000, 30]]],
  ['Poolside Sundowner', 'Guest DJ', 'Lounge and pool', 'Atteridgeville', 'Blue Lagoon Lounge', when(6, 14), 18, 'Pool, music and cocktails from the afternoon into the evening.', [['Day pass', 12000, 150], ['Cabana for four', 60000, 10]]],
  ['Kasi Comedy Night', 'Five local comics', 'Comedy', 'Soshanguve', 'Soshanguve Community Hall', when(6, 19, 1), null, 'An evening of stand-up from the funniest voices in the area.', [['General', 6000, 250]]],
  ['Amapiano Saturday', 'Special guest', 'Music', 'Pretoria CBD', 'Lapa Gardens', when(6, 19, 2), 18, 'The biggest amapiano night of the month under the open sky.', [['General', 10000, 300], ['VIP', 25000, 40]]],
  ['Township Cup Final', null, 'Sports', 'Mabopane', 'Ga-Rankuwa Stadium', when(0, 13, 1), null, 'The final of the local five-a-side tournament, with food stalls on site.', [['Supporter', 3000, 500]]],
  ['Summer Market Day', null, 'Community', 'Mamelodi', 'Tsamaya Park', when(0, 9, 2), null, 'Local makers, food and live music for the whole family.', [['Adult', 2000, 400]]],
];

await tx(async (c) => {
  for (const n of cats) await c.query('INSERT INTO categories (name) VALUES ($1) ON CONFLICT DO NOTHING', [n]);
  for (const n of areas) await c.query('INSERT INTO areas (name) VALUES ($1) ON CONFLICT DO NOTHING', [n]);
  let added = 0;
  for (const [title, feat, cat, area, venue, at, age, desc, tiers] of events) {
    if ((await c.query('SELECT 1 FROM events WHERE title = $1 AND venue = $2', [title, venue])).rowCount) continue;
    const e = await c.query(
      `INSERT INTO events (title, featuring, description, category_id, area_id, venue, starts_at, age_limit)
       VALUES ($1,$2,$3,(SELECT id FROM categories WHERE name=$4),(SELECT id FROM areas WHERE name=$5),$6,$7,$8) RETURNING id`,
      [title, feat, desc + note, cat, area, venue, at, age]);
    for (const [n, p, cap] of tiers)
      await c.query('INSERT INTO ticket_types (event_id, name, price_cents, capacity) VALUES ($1,$2,$3,$4)', [e.rows[0].id, n, p, cap]);
    added++;
  }
  console.log(`Added ${added} sample event(s).`);
});
await pool.end();
