import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID.test(v);

export function text(v, name, { min = 1, max = 200, optional = false } = {}) {
  if (v == null || v === '') {
    if (optional) return null;
    throw new HttpError(400, `${name} is required.`);
  }
  if (typeof v !== 'string') throw new HttpError(400, `${name} must be text.`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw new HttpError(400, `${name} must be ${min} to ${max} characters.`);
  return s;
}

export function int(v, name, { min = 0, max = 10_000_000 } = {}) {
  if (!Number.isInteger(v) || v < min || v > max) throw new HttpError(400, `${name} must be a whole number from ${min} to ${max}.`);
  return v;
}

/** Accepts 0821234567 or +27821234567, returns +27821234567 */
export function phone(v) {
  const s = text(v, 'Phone number', { max: 20 }).replace(/[\s-]/g, '');
  if (!/^(\+27|0)\d{9}$/.test(s)) throw new HttpError(400, 'Enter a valid South African number, like 0821234567.');
  return s.startsWith('0') ? '+27' + s.slice(1) : s;
}

// No 0/O/1/I to avoid mix-ups when a gate guard types a code in by hand.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function ticketCode() {
  const b = crypto.randomBytes(10);
  let s = '';
  for (const x of b) s += ALPHABET[x % ALPHABET.length];
  return `KT-${s.slice(0, 5)}-${s.slice(5)}`;
}
