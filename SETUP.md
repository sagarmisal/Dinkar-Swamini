# Dinkar & Swamini — site setup

A static site with a small API. No build step, one dependency, and **no
environment variables to configure by hand**.

```
index.html    the public website
admin.html    the manager — photos, contact details, password
api/          serverless functions; the only code that touches storage
scripts/      local dev server (emulates storage on disk)
```

## How it works

Everything that changes — the photos, the WhatsApp number, the password — lives
in a single **private Vercel Blob store**, not in this repository. Nobody needs
to touch git, a token, or a config file to update the site.

```
browser ──password──▶ /api/login     scrypt-verify against the stored hash
        ◀──cookie─── HttpOnly, Secure, SameSite=Strict, 8h

browser ──photo────▶ /api/upload     verify cookie → fixed slot table → store
visitor ───────────▶ /api/photo      public; resolves paths from the same table
```

Credentials and photos share one store because the SDK reads a single
`BLOB_STORE_ID`, which Vercel injects automatically — a second store would have
to be wired up by hand, which is exactly what this design avoids. It is safe
because **`api/photo.js` never accepts a path from the caller**. It looks up a
slot key in a fixed table with `Object.hasOwn` and builds the path itself, so
there is no input that can walk it to `admin/auth.json`.

Credentials are never long-lived: connected projects authenticate with OIDC
tokens that Vercel rotates on every deployment. There is no secret to leak and
nothing to renew.

## One-time deployment setup

1. **Create the Blob store.** Project → **Storage** → **Create Database** →
   **Blob** → set access to **Private**.
2. **Connect it to the project.** Store → **Projects** tab → **Connect to
   Project**. Vercel adds `BLOB_STORE_ID` and the OIDC token itself.
3. **Deploy**, then open `https://your-site/admin.html`. It will ask you to
   choose a password. That is the whole setup.

Nothing else to configure. No tokens to copy, no variables to paste.

## Day-to-day use — no developer needed

Open `/admin.html` on any phone or computer and sign in:

- **Photos** — pick a photo, drag it inside the frame to choose what shows,
  upload. The new photo replaces the old one. Live in about a minute.
- **Contact** — WhatsApp number, email, YouTube video ID. Changing these
  changes them for every visitor.
- **Password** — change it yourself. Doing so signs out every other device.

### If the password is forgotten

Open the Vercel dashboard → **Storage** → your Blob store → delete
`admin/auth.json`. The next visit to `/admin.html` shows the first-run screen
again and a new password can be set. No developer, no email, no support ticket.

## Running locally

```bash
npm install
npm run dev
```

- Site: <http://localhost:4173/>
- Manager: <http://localhost:4173/admin.html>

Storage is emulated on disk under `.local-store/` (git-ignored), so the whole
flow works offline and never touches the real store. Delete that folder to
replay first-run setup.

## Before announcing the link

- [ ] **Move the project to the Vercel Pro plan.** Vercel's fair-use policy
      restricts Hobby to *non-commercial personal use only*, and explicitly
      counts "advertising the sale of a product or service" and "receiving
      payment to create, update, or host the site" as commercial. A site
      advertising paid performances qualifies. On Hobby the deployment can be
      paused — see <https://vercel.com/docs/limits/fair-use-guidelines>.
- [ ] Blob store created, set to **Private**, and connected to the project
- [ ] Password chosen at `/admin.html`, and written down somewhere safe
- [ ] All eleven photos uploaded, including the WhatsApp share picture
- [ ] `og:url` and `og:image` in `index.html` point at the real production
      domain (currently `https://dinkar-swamini.vercel.app`)
- [ ] Share preview checked at <https://developers.facebook.com/tools/debug/>
- [ ] Signed in to `/admin.html` on a phone and uploaded one photo end to end
