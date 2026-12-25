# Crunchyroll Hub — Secure Full-Stack Platform & Private Admin Console

Full-stack Crunchyroll Hub web application built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Express.js**, **PostgreSQL (`pg`)** for production/Vercel deployments, and optional **Firebase Firestore** sync.

## Security Architecture

- **Private Admin Route (`/admin`)**: All public admin links have been removed from the homepage sidebar and footer. Accessing `/admin` requires server-side authentication.
- **Password Security**: Salted `crypto.scrypt` password hashing with timing-safe verification (`crypto.timingSafeEqual`). No hardcoded credentials and no public admin registration.
- **Session & Cookie Security**:
  - Session tokens stored exclusively as SHA-256 hashes in the database with automatic expiration (12h admin / 7d user).
  - `HttpOnly` cookies (`SameSite=None; Secure; Partitioned` over HTTPS) paired with per-session CSRF token validation on all mutations.
  - Cookie-based and Bearer-token logout both revoke the session server-side in the database.
- **Brute-Force & Abuse Protection**: Sliding-window rate limiting across `/api/*` and automatic 15-minute IP lockout after 5 failed admin login attempts.
- **Strict CORS Policy**: Credentialed requests are restricted to an explicit allowlist (`request host`, `https://crunchyrollhub.vercel.app`, `APP_URL`, `VERCEL_URL`, and `ALLOWED_ORIGINS`) — never `*`.
- **Database Security**: Parameterized SQL queries everywhere, atomic transactions (`SELECT ... FOR UPDATE SKIP LOCKED` on PostgreSQL), and CSV formula-injection protection on exports.

## Database Modes

- **Production / Vercel (`DATABASE_URL` set)**: Uses managed **PostgreSQL** (Neon or Supabase PostgreSQL) via `pg.Pool` (`server/vercelApp.ts` bundled to `api/index.js` — zero SQLite dependency and zero filesystem writes on Vercel). Tables and default settings (`@ruhiiiii00` support) initialize automatically on first request.
- **Vercel without `DATABASE_URL`**: Returns a clean HTTP `503` JSON response explaining that `DATABASE_URL` must be configured instead of writing ephemeral SQLite files.
- **Local Development (`DATABASE_URL` unset, non-Vercel)**: Uses local SQLite (`./data/crunchyroll_hub.sqlite`) automatically.

## Required Vercel Environment Variables

In **Vercel → Project Settings → Environment Variables**, configure:

1. `DATABASE_URL` — Connection string from **Neon** (`https://neon.tech`) or **Supabase PostgreSQL** (`https://supabase.com`).
2. `ADMIN_USERNAME` — Owner admin username (e.g., `owner`).
3. `ADMIN_EMAIL` — Owner admin email address.
4. `ADMIN_PASSWORD` — Strong unique admin password (12+ chars).
5. `SESSION_SECRET` — Random 32+ character secret string.
6. `ALLOWED_ORIGINS` — `https://crunchyrollhub.vercel.app` (add custom domains comma-separated).
7. `APP_URL` — `https://crunchyrollhub.vercel.app`.

Then redeploy on Vercel.

## Deploy to Vercel

1. Push this repository to GitHub and import it in **Vercel**.
2. Keep build command `npm run build`, install command `npm install`, output directory `dist`.
3. Add the required Environment Variables listed above.
4. Trigger a deploy and visit `https://crunchyrollhub.vercel.app/admin` to sign in with your configured `ADMIN_USERNAME` and `ADMIN_PASSWORD`.
5. For Google Sign-In, add `crunchyrollhub.vercel.app` under [Firebase Authentication → Settings → Authorized domains](https://console.firebase.google.com/project/gen-lang-client-0131846143/authentication/settings).

## Admin Dashboard Sections

Navigate directly to `/admin` (no public links):
1. **Overview** — Total/active/disabled records, total users, Database status, Backend status, Authentication status, recent admin actions, and recent activity.
2. **Inventory** — Add, edit, delete, search, filter, toggle status, bulk add, import/export CSV, manage categories, inventory stats strip, and Promo Redeem Codes tab.
3. **Users** — Search members, inspect activity, suspend/unsuspend accounts, customize daily limits.
4. **Analytics** — 14-day activity chart, category utilization chart, 24h/7d/30d metrics.
5. **Activity Logs** — Filterable audit trail (admin/user/system) and server error logs.
6. **Settings** — Branding, Telegram support (`@ruhiiiii00`), maintenance mode, daily limits, announcements, FAQs, broadcast notifications.
7. **Security** — Change admin password, view & revoke active sessions, login attempts audit, RBAC admin accounts, backup/restore, optional Firebase sync.
8. **Logout** — Revokes session in DB and clears HttpOnly cookie.

## Local Development

```bash
npm install
cp .env.example .env
npm run dev
```

## Verification

- Type-check: `npm run lint`
- Production build (Vite + `server.js` + pure PostgreSQL `api/index.js`): `npm run build`
