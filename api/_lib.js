// Shared helpers. Files under /api prefixed with "_" are not routes.

import crypto from 'node:crypto';
import { getJson, putJson } from './_store.js';

// ── STORE LAYOUT ─────────────────────────────────────────────────────────────
export const AUTH_PATH     = 'admin/auth.json';      // password hash + session secret
export const SETTINGS_PATH = 'site/settings.json';   // phone, email, youtube

// Photo slots. api/upload.js and api/photo.js both resolve paths from THIS
// table and never from caller input, which is what keeps admin/auth.json
// unreachable through the public photo endpoint.
export const SLOTS = {
  s01: { file: 'photos/01-hero-bg.jpg',          w: 1920, h: 1080, anchor: 'center' },
  s02: { file: 'photos/02-dinkar-portrait.jpg',  w: 1200, h: 630,  anchor: 'top'    },
  s03: { file: 'photos/03-swamini-portrait.jpg', w: 1200, h: 630,  anchor: 'top'    },
  s04: { file: 'photos/04-together.jpg',         w: 2320, h: 420,  anchor: 'center' },
  s06: { file: 'photos/06-studio.jpg',           w: 1600, h: 1000, anchor: 'center' },
  s07: { file: 'photos/07-gallery-main.jpg',     w: 730,  h: 1130, anchor: 'center' },
  s08: { file: 'photos/08-gallery-2.jpg',        w: 730,  h: 560,  anchor: 'center' },
  s09: { file: 'photos/09-gallery-3.jpg',        w: 730,  h: 560,  anchor: 'center' },
  s10: { file: 'photos/10-gallery-4.jpg',        w: 730,  h: 560,  anchor: 'center' },
  s11: { file: 'photos/11-gallery-5.jpg',        w: 730,  h: 560,  anchor: 'center' },
  sog: { file: 'photos/og-share.jpg',            w: 1200, h: 630,  anchor: 'center' },
};

export function resolveSlot(key) {
  // Object.hasOwn, not a bare lookup: SLOTS['__proto__'] would otherwise return
  // Object.prototype and read as a valid slot.
  return (typeof key === 'string' && Object.hasOwn(SLOTS, key)) ? SLOTS[key] : null;
}

export const DEFAULT_SETTINGS = {
  phone: '919922855154',
  email: 'swaminis88@gmail.com',
  youtube: '',
};

// ── PASSWORD ─────────────────────────────────────────────────────────────────
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const MIN_PASSWORD_LENGTH = 10;

export function hashPassword(password, salt = crypto.randomBytes(16)) {
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(password, salt, 64, SCRYPT).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  let salt, expected;
  try {
    salt = Buffer.from(parts[1], 'hex');
    expected = Buffer.from(parts[2], 'hex');
  } catch { return false; }
  if (!salt.length || !expected.length) return false;
  let actual;
  try { actual = crypto.scryptSync(password, salt, expected.length, SCRYPT); }
  catch { return false; }
  return crypto.timingSafeEqual(actual, expected);
}

// ── ADMIN RECORD ─────────────────────────────────────────────────────────────
// Cached briefly so a burst of authenticated requests does not re-read the
// store each time. Cleared on write so a password change takes effect at once
// on this instance; other warm instances pick it up within the TTL.
let authCache = null;
let authCacheAt = 0;
const AUTH_TTL_MS = 30_000;

export async function readAuth() {
  if (authCache && Date.now() - authCacheAt < AUTH_TTL_MS) return authCache;
  const rec = await getJson(AUTH_PATH, null);
  authCache = rec;
  authCacheAt = Date.now();
  return rec;
}

export async function writeAuth(rec) {
  await putJson(AUTH_PATH, rec);
  authCache = rec;
  authCacheAt = Date.now();
}

/** True once a password has been chosen — drives the first-run setup screen. */
export async function isConfigured() {
  const rec = await readAuth();
  return Boolean(rec?.passwordHash && rec?.sessionSecret);
}

// ── SESSION ──────────────────────────────────────────────────────────────────
export const SESSION_COOKIE = 'ds_session';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export function createSession(secret) {
  const exp = Date.now() + SESSION_TTL_MS;
  const sig = crypto.createHmac('sha256', secret).update(String(exp)).digest('hex');
  return `${exp}.${sig}`;
}

export function verifySession(token, secret) {
  if (typeof token !== 'string' || typeof secret !== 'string') return false;
  const dot = token.indexOf('.');
  if (dot < 1) return false;
  const expStr = token.slice(0, dot);
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp <= Date.now()) return false;
  const want = crypto.createHmac('sha256', secret).update(expStr).digest('hex');
  const a = Buffer.from(token.slice(dot + 1), 'utf8');
  const b = Buffer.from(want, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function sessionCookie(value, maxAgeSec) {
  // HttpOnly  -> unreadable from JavaScript, so XSS cannot exfiltrate it.
  // SameSite=Strict -> not sent cross-site, so /api/upload cannot be CSRF'd.
  return `${SESSION_COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`;
}

export function readCookie(req, name) {
  const raw = req.headers?.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

export async function isAuthed(req) {
  const rec = await readAuth();
  if (!rec?.sessionSecret) return false;
  return verifySession(readCookie(req, SESSION_COOKIE), rec.sessionSecret);
}

export function newSessionSecret() {
  return crypto.randomBytes(32).toString('hex');
}

// ── SETTINGS ─────────────────────────────────────────────────────────────────
export const PHONE_RE = /^[0-9]{10,15}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
export const YT_RE    = /^[A-Za-z0-9_-]{11}$/;

export async function readSettings() {
  const s = await getJson(SETTINGS_PATH, null);
  return { ...DEFAULT_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
}

// ── RESPONSE HELPERS ─────────────────────────────────────────────────────────
export function fail(res, status, message) {
  res.status(status).json({ ok: false, error: message });
}

export function methodGuard(req, res, ...allowed) {
  if (!allowed.includes(req.method)) {
    res.setHeader('Allow', allowed.join(', '));
    fail(res, 405, 'Method not allowed');
    return false;
  }
  return true;
}

/** Wraps a handler so an unexpected throw never leaks internals to the client. */
export function guarded(name, handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      console.error(`[${name}]`, err);
      if (!res.headersSent) fail(res, 500, 'Something went wrong. Please try again.');
    }
  };
}
