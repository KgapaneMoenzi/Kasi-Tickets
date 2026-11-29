import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { q } from './db.js';
import { HttpError } from './util.js';

const { ADMIN_PASSWORD, JWT_SECRET } = process.env;
if (!ADMIN_PASSWORD || !JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('Set ADMIN_PASSWORD and a JWT_SECRET of at least 32 characters in .env');
  process.exit(1);
}

// --- Main (super) admin: one password from the server settings
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
export const checkPassword = (candidate) => crypto.timingSafeEqual(sha(candidate ?? ''), sha(ADMIN_PASSWORD));

// --- Organiser passwords: scrypt (built into Node), random salt per password
const scrypt = (pw, salt) => new Promise((ok, no) =>
  crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await scrypt(pw, salt)).toString('base64')}`;
}

export async function verifyPassword(pw, stored) {
  const [type, s, h] = String(stored).split('$');
  if (type !== 'scrypt' || !s || !h) return false;
  const got = await scrypt(pw, Buffer.from(s, 'base64'));
  const want = Buffer.from(h, 'base64');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

// --- Tokens and role checks
export const signToken = (user) =>
  jwt.sign(user.role === 'admin' ? { role: 'admin' } : { role: 'organiser', sub: user.id }, JWT_SECRET, { expiresIn: '12h' });

/** Any logged-in staff member. Organisers are re-checked in the database, so suspending one works at once. */
export async function requireUser(req, _res, next) {
  try {
    const p = jwt.verify((req.headers.authorization || '').replace(/^Bearer /i, ''), JWT_SECRET);
    if (p.role === 'admin') { req.user = { role: 'admin' }; return next(); }
    if (p.role === 'organiser' && p.sub) {
      const { rows } = await q('SELECT id, name, status FROM organisers WHERE id = $1', [p.sub]);
      if (rows.length && rows[0].status === 'active') {
        req.user = { role: 'organiser', id: rows[0].id, name: rows[0].name };
        return next();
      }
    }
  } catch { /* fall through to 401 */ }
  next(new HttpError(401, 'Login required.'));
}

export const requireSuper = (req, _res, next) =>
  req.user?.role === 'admin' ? next() : next(new HttpError(403, 'Only the main admin can do this.'));
