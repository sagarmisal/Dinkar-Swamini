import { sessionCookie, methodGuard, guarded } from './_lib.js';

export default guarded('logout', async (req, res) => {
  if (!methodGuard(req, res, 'POST')) return;
  res.setHeader('Set-Cookie', sessionCookie('', 0));
  res.status(200).json({ ok: true });
});
