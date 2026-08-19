import { resolveSlot, fail, methodGuard, guarded } from './_lib.js';
import { getObject } from './_store.js';

// Public. Serves one photo from the private store.
//
// The pathname is resolved from the fixed SLOTS table, never from the query
// string, so this endpoint cannot be walked to admin/auth.json. That property
// is what allows credentials and photos to share a single store.
export default guarded('photo', async (req, res) => {
  if (!methodGuard(req, res, 'GET', 'HEAD')) return;

  const target = resolveSlot(req.query?.slot);
  if (!target) return fail(res, 404, 'Unknown photo.');

  let obj = null;
  try {
    obj = await getObject(target.file);
  } catch (err) {
    // Storage unreachable — most often the Blob store has not been connected
    // to the project yet. That is a setup state, not a visitor-facing error:
    // answer as "no photo" so the public page degrades to its placeholders
    // instead of throwing 500s at every image. Logged so it stays diagnosable.
    console.error('[photo] storage unavailable:', err.message);
  }

  if (!obj) {
    // The page hides broken images, so a plain 404 is the right answer.
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30');
    return fail(res, 404, 'No photo yet.');
  }

  // Browser revalidates every time; the CDN absorbs the traffic for 60s. A
  // replaced photo is therefore visible within about a minute.
  res.setHeader('Content-Type', obj.contentType || 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (obj.etag) res.setHeader('ETag', obj.etag);

  if (obj.etag && req.headers['if-none-match'] === obj.etag) {
    return res.status(304).end();
  }
  res.status(200).send(obj.body);
});
