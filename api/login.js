import { readAuth, verifyPassword, createSession, sessionCookie,
         SESSION_TTL_MS, fail, methodGuard, guarded } from './_lib.js';

// Best-effort throttle. Serverless instances are not shared, so this slows a
// brute force rather than stopping one — scrypt (~100ms per attempt) is what
// makes online guessing impractical.
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const MAX_TRACKED_IPS = 5000;

function throttled(ip) {
  const now = Date.now();
  const rec = attempts.get(ip);
  if (!rec || now - rec.first > WINDOW_MS) {
    if (attempts.size >= MAX_TRACKED_IPS) {
      for (const [k, v] of attempts) if (now - v.first > WINDOW_MS) attempts.delete(k);
      if (attempts.size >= MAX_TRACKED_IPS) attempts.clear();
    }
    attempts.set(ip, { first: now, count: 1 });
    return false;
  }
  rec.count += 1;
  return rec.count > MAX_ATTEMPTS;
}

export default guarded('login', async (req, res) => {
  if (!methodGuard(req, res, 'POST')) return;

  const rec = await readAuth();
  if (!rec?.passwordHash) return fail(res, 409, 'This site has not been set up yet.');

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (throttled(ip)) {
    console.warn('[login] throttled', ip);
    return fail(res, 429, 'Too many attempts. Please wait 15 minutes and try again.');
  }

  if (!verifyPassword(req.body?.password, rec.passwordHash)) {
    console.warn('[login] failed attempt from', ip);
    return fail(res, 401, 'Incorrect password.');
  }

  attempts.delete(ip);
  res.setHeader('Set-Cookie', sessionCookie(createSession(rec.sessionSecret), Math.floor(SESSION_TTL_MS / 1000)));
  res.status(200).json({ ok: true });
});
