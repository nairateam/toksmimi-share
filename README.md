# Toksmimi Products

Turns product photos into **draft** WooCommerce listings for Toksmimi Foods.

1. In WhatsApp, select photos → **Share** → **Toksmimi Products** (Android, once the app is installed).
   On iPhone, or for photos already in the gallery, use **Add photos**.
2. Each photo is prepared on the phone: upright, centred on white, 1200 × 1200 WebP.
3. Gemini drafts the title (in the store's "Brand Product – Size" style), descriptions, category and
   shipping weight. It only states what's on the pack: no invented ingredients or allergens.
4. You check it, add the **price**, and tap **Create draft**. Nothing is visible in the shop until it's
   published in WordPress.

The app also warns about duplicate photos (and can combine them into one product with several
images), products that already exist in the store, and items that need a manual check
(skin-lightening products, alcohol, unclear labels).

## Setup

```bash
pnpm install
cp .env.example .env.local   # fill it in (see the comments)
pnpm dev                     # http://localhost:3000
```

- **WordPress application password:** WP admin → Users → Profile → Application Passwords. It can be
  revoked at any time and only works over HTTPS.
- **Gemini key:** free at https://aistudio.google.com/apikey. The free tier has rate limits; the app
  drafts one photo at a time and waits when the limit is reached.

## Deploy (Vercel)

Import the repository in Vercel and add the variables from `.env.example`. Sharing from WhatsApp
needs the HTTPS address: open it in Chrome on Android → ⋮ → **Install app**, then it appears in the
share menu.

## How it fits together

| Path | What it does |
| --- | --- |
| `public/sw.js` | Service worker: receives shared photos (`POST /share`) and keeps them on the phone |
| `src/app/manifest.ts` | Installable app + `share_target` |
| `src/components/workbench.tsx` | The review screen; work is saved on the phone (IndexedDB) |
| `src/lib/client/images.ts` | Resizing, WebP, duplicate fingerprints, price from a message |
| `src/app/api/describe` | Photo → Gemini → suggested listing |
| `src/app/api/match` | Finds existing products with the same name |
| `src/app/api/create` | Uploads images, creates the draft product |
| `src/proxy.ts`, `src/lib/auth.ts` | Passcode login (signed cookie, 30 days) |

Store credentials and the Gemini key stay on the server; the phone only ever talks to this app.

## If the store refuses the login

Open **/check** in the app: it tests the connection step by step and says what to fix.

Some hosts (Toksmimi's LiteSpeed server included) remove the `Authorization` header before WordPress
sees it, even with the usual `.htaccess` rule. The app therefore also sends its login as
`X-Toksmimi-Auth`, and the small plugin in `wordpress/toksmimi-app-login/` hands that to WordPress,
which checks it like any application password (for API requests only).

Install it once: zip the `toksmimi-app-login` folder, then WP admin → Plugins → Add New →
Upload Plugin → Install → Activate. Use forward-slash paths in the zip, e.g.
`tar -a -cf toksmimi-app-login.zip toksmimi-app-login` on Windows.
