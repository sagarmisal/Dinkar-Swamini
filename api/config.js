import { isAuthed, readSettings, PHONE_RE, EMAIL_RE, YT_RE, SETTINGS_PATH,
         fail, methodGuard, guarded } from './_lib.js';
import { putJson } from './_store.js';

// GET is public — index.html reads the live phone number, email and video ID.
// POST is the admin saving them.
export default guarded('config', async (req, res) => {
  if (!methodGuard(req, res, 'GET', 'POST')) return;

  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400');
    return res.status(200).json({ ok: true, ...(await readSettings()) });
  }

  if (!(await isAuthed(req))) return fail(res, 401, 'Not signed in.');

  const phone   = String(req.body?.phone   ?? '').trim().replace(/[\s+()-]/g, '');
  const email   = String(req.body?.email   ?? '').trim();
  const youtube = String(req.body?.youtube ?? '').trim();

  if (!PHONE_RE.test(phone)) {
    return fail(res, 400, 'The WhatsApp number should be 10–15 digits including the country code, like 919922855154.');
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return fail(res, 400, 'That email address does not look right.');
  }
  if (youtube && !YT_RE.test(youtube)) {
    return fail(res, 400, 'The YouTube Video ID is the 11 characters after "v=" in the video link.');
  }

  await putJson(SETTINGS_PATH, { phone, email, youtube });
  res.status(200).json({ ok: true });
});
