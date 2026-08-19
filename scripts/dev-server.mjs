#!/usr/bin/env node
// Local dev server: serves the static site and runs the /api functions in
// process, with a request/response shim matching Vercel's Node signature.
// No Vercel account, no credentials, no deploy.
//
//   node scripts/dev-server.mjs
//
// Blob storage is emulated on disk under .local-store/ (git-ignored), so the
// whole flow — first-run setup, sign-in, uploads, settings — works offline and
// never touches the real store.

import http from 'node:http';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 4173);

// Emulate the Blob store on disk. api/_store.js switches to filesystem mode
// whenever LOCAL_BLOB_DIR is set.
process.env.LOCAL_BLOB_DIR ??= path.join(ROOT, '.local-store');
fss.mkdirSync(process.env.LOCAL_BLOB_DIR, { recursive: true });

const TYPES = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.txt':'text/plain; charset=utf-8', '.ico':'image/x-icon',
};

function shimResponse(res) {
  let code = 200;
  return Object.assign(res, {
    status(c) { code = c; return this; },
    json(obj) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.writeHead(code);
      res.end(JSON.stringify(obj));
    },
    send(body) {
      res.writeHead(code);
      res.end(body);
    },
    // status().end() must still apply the code — the raw Node end() would
    // silently send 200, which hid a working 304 path during testing.
    end(body) {
      if (!res.headersSent) res.writeHead(code);
      return http.ServerResponse.prototype.end.call(res, body);
    },
  });
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 8 * 1024 * 1024) throw new Error('body too large');
    chunks.push(c);
  }
  if (!chunks.length) return undefined;
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return JSON.parse(raw); } catch { return raw; }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // ── API ──
  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, '');
    const file = path.join(ROOT, 'api', `${name}.js`);
    if (!name || name.startsWith('_') || !fss.existsSync(file)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    }
    try {
      // Cache-bust so edits to the handlers take effect without a restart.
      const mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
      req.body = await readBody(req);
      req.query = Object.fromEntries(url.searchParams);   // Vercel populates this
      await mod.default(req, shimResponse(res));
    } catch (err) {
      console.error(`[api/${name}]`, err);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Server error (see terminal)' }));
    }
    return;
  }

  // ── STATIC ──
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' ) rel = '/index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end('Forbidden'); }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Site   http://localhost:${PORT}/`);
  console.log(`  Admin  http://localhost:${PORT}/admin.html`);
  console.log(`  Store  ${process.env.LOCAL_BLOB_DIR} (local emulation)\n`);
});
