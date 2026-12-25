# Crunchyroll Hub — Reward Generator & Admin Platform

A full-stack reward code generator, promotional code redemption platform, and role-based administration console built with **React**, **TypeScript**, **Tailwind CSS**, **Express.js**, and **SQLite** (`better-sqlite3`).

## Architecture

- **Frontend**: React 19 + Vite + Framer Motion + Recharts + Tailwind CSS v4.
- **Backend**: Express.js (`server.ts`) serving both REST APIs under `/api/*` and the Vite application.
- **Database**: SQLite with WAL mode, foreign keys, automatic schema creation on startup, and zero fake/demo reward codes.
- **Security**:
  - Salted `crypto.scrypt` password hashing with timing-safe verification.
  - Session tokens stored exclusively as SHA-256 hashes in SQLite with expiration.
  - `HttpOnly` cookies (`SameSite=None; Secure; Partitioned` over HTTPS) paired with in-memory `Authorization: Bearer` and per-session CSRF token checks.
  - Origin verification, sliding-window rate limiting, and brute-force admin login lockout (5 failed attempts / 15 min).
  - Parameterized SQL queries across all endpoints and CSV formula-injection neutralization on exports.
  - Single-use reward and promotional codes are never exposed in public API responses.

## Project Structure

```
├── server.ts                  # Express server entry point
├── server/
│   ├── db.ts                  # SQLite schema, initialization, audit logging
│   ├── security.ts            # Hashing, tokens, CSRF, CSV & URL validation
│   ├── middleware.ts          # Session auth, RBAC, rate limiting
│   └── routes/
│       ├── public.ts          # Public config, health, stats, announcements, FAQs
│       ├── auth.ts            # User auth, profile, daily rewards, referrals, history
│       ├── generator.ts       # Transactional rolling reward generator
│       ├── redeem.ts          # Promotional redeem codes & atomic claiming
│       └── admin.ts           # Protected Admin API (inventory, users, analytics, backup)
└── src/
    ├── App.tsx                # SPA shell with desktop sidebar & mobile bottom nav
    ├── types.ts               # Shared TypeScript interfaces
    ├── lib/api.ts             # Typed API client (in-memory tokens)
    └── components/
        ├── GeneratorView.tsx  # Rolling generator chamber
        ├── RedeemView.tsx     # Promotional redeem page
        ├── UserPages.tsx      # Home, History, Profile, Referrals, Legal
        ├── AdminDashboard.tsx # Dedicated admin console shell
        └── admin/             # AdminAuthGate, Overview, Inventory, Redeem, Users, System
```

## Installation & Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. (Optional) Copy `.env.example` to `.env` and configure:
   - `DATABASE_PATH` — Custom SQLite database file path (defaults to `./data/crunchyroll_hub.sqlite`).
   - `ADMIN_EMAIL` / `ADMIN_PASSCODE` — Optional environment-configured Super Admin login override.
   - `SESSION_SECRET` — Optional session secret (uses secure random memory secret if omitted).

3. Run in development:
   ```bash
   npm run dev
   ```
   The SQLite database and tables initialize automatically on first boot at `./data/crunchyroll_hub.sqlite`.

4. Build and run in production:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

## First-Run Admin Setup

If `ADMIN_PASSCODE` is not set in environment variables and no administrator account exists yet, navigating to **`/admin`** displays a one-time **Initialize Admin Account** setup screen where you create the initial `super_admin` credentials. Once claimed, the setup endpoint locks permanently.

Before sharing or deploying publicly, either claim the initial admin account or set `ADMIN_PASSCODE` in your server environment secrets.

## Firebase Firestore & Google Auth

The application is also connected to a provisioned **Firebase Firestore** database (`gen-lang-client-0131846143` / database ID `ai-studio-crunchyrollhub-3e87200d-1d65-44c4-ac9e-e47659c34540`) configured in `/firebase-applet-config.json` with deployed security rules in `/firestore.rules`.

- Members can link their Google account from **Sign In** or **Profile → Firebase Cloud Sync**.
- Administrators can open **`/admin` → Firebase** to sign in with the verified admin Google account, inspect live Firestore collection counts, and sync default platform settings (`@ruhiiiii00` Telegram support) and categories in one click.
- Client-side Firestore operates with security rules (`firestore.rules`); review and harden rules as needed before sharing broadly.

## Deploy to Vercel

This project includes `vercel.json` and bundles the Express API into `api/index.js` during `npm run build`:

1. Push this repository to GitHub and import it in **Vercel**.
2. Keep the default build settings (`npm run build`, output directory `dist`).
3. Add optional environment variables in **Vercel → Settings → Environment Variables**:
   - `ADMIN_EMAIL` (optional Super Admin email override)
   - `ADMIN_PASSCODE` (recommended on Vercel so admin login works reliably across serverless cold starts)
   - `SESSION_SECRET` (random 32+ char string)
4. After deploying, add `crunchyrollhub.vercel.app` in [Firebase Authentication → Settings → Authorized domains](https://console.firebase.google.com/project/gen-lang-client-0131846143/authentication/settings) so Google Sign-In works on `https://crunchyrollhub.vercel.app/`.

> **Important note on storage:** On Vercel serverless functions, the filesystem is read-only except `/tmp`, so the SQLite backend automatically writes to `/tmp/crunchyroll_hub.sqlite`. Data in `/tmp` can reset on cold starts/redeploys—use **Firebase Firestore** (already connected) for permanent cloud storage, or host on a persistent Node.js server/container if you want persistent SQLite data.

## Verification

- Type-check: `npm run lint`
- Production bundle: `npm run build`
