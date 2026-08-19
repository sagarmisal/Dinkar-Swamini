import { resolveSlot, isAuthed, fail, methodGuard, guarded } from './_lib.js';
import { putObject } from './_store.js';

const MAX_BYTES = 4 * 1024 * 1024; // Vercel caps the request body around 4.5MB.

export default guarded('upload', async (req, res) => {
  if (!methodGuard(req, res, 'POST')) return;
  if (!(await isAuthed(req))) return fail(res, 401, 'Not signed in.');

  const { slot, data } = req.body || {};
  const target = resolveSlot(slot);
  if (!target) return fail(res, 400, 'Unknown photo slot.');

  if (typeof data !== 'string' || !data) return fail(res, 400, 'No image data received.');

  let bytes;
  try { bytes = Buffer.from(data, 'base64'); }
  catch { return fail(res, 400, 'That image could not be read.'); }

  if (bytes.length < 1024)      return fail(res, 400, 'That file looks empty or damaged.');
  if (bytes.length > MAX_BYTES) return fail(res, 413, 'That photo is too large. Please try a smaller one.');

  // The browser re-encodes every upload to JPEG before sending, so anything
  // without a JPEG signature did not come from our uploader.
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
    return fail(res, 400, 'Only JPEG photos can be uploaded.');
  }

  // Same pathname every time: the new photo replaces the old one outright and
  // no history is kept, which is what was asked for.
  await putObject(target.file, bytes, 'image/jpeg');
  res.status(200).json({ ok: true, slot });
});
