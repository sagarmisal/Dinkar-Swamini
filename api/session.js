import { isAuthed, isConfigured, methodGuard, guarded } from './_lib.js';

// Tells admin.html which of three screens to show: first-run setup, sign-in,
// or the panel. Holding no auth state in the browser keeps it honest.
export default guarded('session', async (req, res) => {
  if (!methodGuard(req, res, 'GET')) return;
  res.setHeader('Cache-Control', 'no-store');
  const configured = await isConfigured();
  res.status(200).json({
    ok: true,
    configured,
    authenticated: configured ? await isAuthed(req) : false,
  });
});
