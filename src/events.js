import { q } from './db.js';

/**
 * Shared event query. Public callers only see published, upcoming events with
 * remaining counts. Admin callers see every status plus sold and capacity.
 */
export async function listEvents({ admin = false, id = null, category, area, search, organiserId } = {}) {
  const where = [], p = [];
  const param = (v) => { p.push(v); return '$' + p.length; };

  if (!admin) where.push(`e.status = 'published' AND e.starts_at > now() - interval '3 hours'`);
  if (id) where.push(`e.id = ${param(id)}`);
  if (organiserId) where.push(`e.organiser_id = ${param(organiserId)}`);
  if (category) where.push(`c.name = ${param(category)}`);
  if (area) where.push(`a.name = ${param(area)}`);
  if (search) {
    const s = param(`%${search}%`);
    where.push(`(e.title ILIKE ${s} OR e.featuring ILIKE ${s} OR e.venue ILIKE ${s})`);
  }

  const adminFields = admin ? `, 'capacity', t.capacity, 'sold', t.sold` : '';
  const { rows } = await q(`
    SELECT e.id, e.title, e.featuring, e.description, e.venue,
           e.starts_at AS "startsAt", e.age_limit AS "ageLimit", e.status, e.poster, org.name AS organiser,
           c.id AS "categoryId", c.name AS category, a.id AS "areaId", a.name AS area,
           json_agg(json_build_object(
             'id', t.id, 'name', t.name, 'priceCents', t.price_cents,
             'remaining', t.capacity - t.sold ${adminFields}
           ) ORDER BY t.price_cents, t.name) AS tiers
    FROM events e
    JOIN categories c ON c.id = e.category_id
    JOIN areas a ON a.id = e.area_id
    LEFT JOIN organisers org ON org.id = e.organiser_id
    JOIN ticket_types t ON t.event_id = e.id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    GROUP BY e.id, c.id, a.id, org.id
    ORDER BY e.starts_at`, p);
  return rows;
}
