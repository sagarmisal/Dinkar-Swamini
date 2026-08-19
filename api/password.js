import { isAuthed, readAuth, writeAuth, verifyPassword, hashPassword, newSessionSecret,
         createSession, sessionCookie, SESSION_TTL_MS, MIN_PASSWORD_LENGTH,
         fail, methodGuard, guarded } from './_lib.js';

// Lets the owner change their own password without any developer involvement.
export default guarded('password', async (req, res) => {
  if (!methodGuard(req, res, 'POST')) return;
  if (!(await isAuthed(req))) return fail(res, 401, 'Not signed in.');

  const rec = await readAuth();
  const { currentPassword, newPassword } = req.body || {};

  // Requiring the current password means a borrowed unlocked session cannot be
  // used to lock the real owner out.
  if (!verifyPassword(currentPassword, rec.passwordHash)) {
    return fail(res, 401, 'Your current password is not correct.');
  }
  if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH) {
    return fail(res, 400, `Your new password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (newPassword === currentPassword) {
    return fail(res, 400, 'Your new password must be different from the current one.');
  }

  // Rotating the session secret signs out every other device.
  const sessionSecret = newSessionSecret();
  await writeAuth({
    ...rec,
    passwordHash: hashPassword(newPassword),
    sessionSecret,
    updatedAt: new Date().toISOString(),
  });

  res.setHeader('Set-Cookie', sessionCookie(createSession(sessionSecret), Math.floor(SESSION_TTL_MS / 1000)));
  res.status(200).json({ ok: true });
});
