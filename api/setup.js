import { isConfigured, hashPassword, newSessionSecret, writeAuth, createSession,
         sessionCookie, SESSION_TTL_MS, MIN_PASSWORD_LENGTH, fail, methodGuard, guarded } from './_lib.js';

// First run only. Once a password exists this endpoint refuses forever, so it
// cannot be used to take over an already-configured site.
//
// Forgot the password? Delete admin/auth.json from the Vercel dashboard's Blob
// browser and this screen comes back. That is the recovery path — no developer
// and no email needed.
export default guarded('setup', async (req, res) => {
  if (!methodGuard(req, res, 'POST')) return;

  if (await isConfigured()) {
    return fail(res, 409, 'This site is already set up. Please sign in instead.');
  }

  const password = req.body?.password;
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return fail(res, 400, `Please choose a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const sessionSecret = newSessionSecret();
  await writeAuth({
    passwordHash: hashPassword(password),
    sessionSecret,
    createdAt: new Date().toISOString(),
  });

  res.setHeader('Set-Cookie', sessionCookie(createSession(sessionSecret), Math.floor(SESSION_TTL_MS / 1000)));
  res.status(200).json({ ok: true });
});
