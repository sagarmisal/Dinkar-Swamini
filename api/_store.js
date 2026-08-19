// Storage layer. One private Vercel Blob store holds everything: the admin
// credentials, the site settings, and the photos.
//
// Why one store and not two: the SDK reads BLOB_STORE_ID, which Vercel injects
// automatically when you connect a store. That variable is singular, so a
// second store would have to be wired up by hand — exactly the kind of
// developer step this site is meant to be free of. One store, zero config.
//
// Photos live in a private store but are public content. api/photo.js serves
// them, and it resolves every path from a fixed table — it never accepts a
// path from the caller, so it cannot be walked to the credentials file.

import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';

// Set by scripts/dev-server.mjs so local development needs no Vercel
// credentials and never touches the real store.
const LOCAL_DIR = process.env.LOCAL_BLOB_DIR || null;

export const isLocal = () => Boolean(LOCAL_DIR);

function localPath(pathname) {
  const dest = path.resolve(LOCAL_DIR, pathname);
  if (!dest.startsWith(path.resolve(LOCAL_DIR))) throw new Error('path escape');
  return dest;
}

async function blobSdk() {
  return import('@vercel/blob');
}

/** Drains a web ReadableStream (or a Node stream) into a Buffer. */
async function collect(stream) {
  const chunks = [];
  if (typeof stream?.getReader === 'function') {
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
    }
  } else {
    for await (const c of stream) chunks.push(Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

/** Write bytes or a string. Overwrites whatever is at that pathname. */
export async function putObject(pathname, body, contentType) {
  if (LOCAL_DIR) {
    const dest = localPath(pathname);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, body);
    return { pathname };
  }
  const { put } = await blobSdk();
  return put(pathname, body, {
    access: 'private',
    contentType,
    allowOverwrite: true,       // slots are replaced in place; no history is kept
    addRandomSuffix: false,     // stable pathnames so api/photo.js can find them
    cacheControlMaxAge: 60,
  });
}

/**
 * Returns { body: Buffer, contentType, etag } or null when absent.
 * fresh=true bypasses the CDN cache — needed for the small JSON records, where
 * a read straight after a write must see the new bytes. Photos use the cache.
 */
export async function getObject(pathname, { fresh = false } = {}) {
  if (LOCAL_DIR) {
    const dest = localPath(pathname);
    if (!fss.existsSync(dest)) return null;
    const body = await fs.readFile(dest);
    const stat = await fs.stat(dest);
    return {
      body,
      contentType: pathname.endsWith('.json') ? 'application/json' : 'image/jpeg',
      etag: `"${stat.size}-${Math.floor(stat.mtimeMs)}"`,
    };
  }
  const { get } = await blobSdk();
  // useCache:false — a read straight after a write must see the new bytes, and
  // these objects are small enough that origin reads are cheap.
  const result = await get(pathname, { access: 'private', useCache: !fresh });
  if (!result || result.statusCode !== 200) return null;
  return {
    body: await collect(result.stream),
    contentType: result.blob.contentType,
    etag: result.blob.etag,
  };
}

export async function getJson(pathname, fallback = null) {
  try {
    const obj = await getObject(pathname, { fresh: true });
    if (!obj) return fallback;
    return JSON.parse(obj.body.toString('utf8'));
  } catch {
    return fallback;
  }
}

export async function putJson(pathname, value) {
  const body = JSON.stringify(value, null, 2) + '\n';
  return putObject(pathname, body, 'application/json');
}
