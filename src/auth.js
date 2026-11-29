import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { HttpError } from './util.js';

const { ADMIN_PASSWORD, JWT_SECRET } = process.env;
if (!ADMIN_PASSWORD || !JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('Set ADMIN_PASSWORD and a JWT_SECRET of at least 32 characters in .env');
  process.exit(1);
}

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();

export function checkPassword(candidate) {
  return crypto.timingSafeEqual(hash(candidate ?? ''), hash(ADMIN_PASSWORD));
}

export const signToken = () => jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '12h' });

export function requireAdmin(req, _res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /i, '');
  try {
    const p = jwt.verify(token, JWT_SECRET);
    if (p.role !== 'admin') throw new Error('role');
    next();
  } catch {
    next(new HttpError(401, 'Admin login required.'));
  }
}
