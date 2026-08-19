import { isAuthed, isConfigured, AUTH_PATH, methodGuard, guarded } from './_lib.js';
import { getObject } from './_store.js';

// Tells admin.html which of three screens to show: first-run setup, sign-in,
// or the panel. Holding no auth state in the browser keeps it honest.
//
// `storage` distinguishes "store connected but empty" from "store not
// connected yet", which are otherwise indistinguishable during setup. It
// reveals nothing beyond what `configured` already does.
export default guarded('session', async (req, res) => {
  if (!methodGuard(req, res, 'GET')) return;
  res.setHeader('Cache-Control', 'no-store');

  let storage = 'ok';
  try {
    await getObject(AUTH_PATH, { fresh: true });   // null when absent, throws when unreachable
  } catch (err) {
    console.error('[session] storage unavailable:', err.message);
    storage = 'unavailable';
  }

  const configured = storage === 'ok' && await isConfigured();
  res.status(200).json({
    ok: true,
    storage,
    configured,
    authenticated: configured ? await isAuthed(req) : false,
  });
});
