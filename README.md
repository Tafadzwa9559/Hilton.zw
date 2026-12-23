# Hilton.zw — Forex Trading Education Platform

**Learn the Markets. Understand the Trade.**

Developed by **MOrdec Solutions** — All credits to the **MOrdec Software Dev Team**.

© 2026 Hilton.zw. All rights reserved.

---

## Architecture Overview

| Directory | Role | Stack |
| --- | --- | --- |
| `Frontend/` | Student, Public & Admin Web Application | React, TypeScript, Vite, Tailwind CSS, React Router, Supabase Auth JS |
| `backend/` | REST API & Integrations | Cloudflare Workers, TypeScript, Hono, Zod, Supabase JS, Cloudflare Stream, Telegram Bot API |
| `supabase/migrations/` | PostgreSQL Schema, RLS Policies & Seed | Supabase PostgreSQL |
| `docs/API.md` | Complete REST API Contract | OpenAPI 3.1 (`/openapi.json`) & Swagger UI (`/docs`) |

---

## Running Both Applications Locally

### 1. Apply Supabase Database Migrations

In your Supabase project (via Supabase CLI or SQL Editor), run migrations in numeric order:
1. `supabase/migrations/202612230001_initial_schema.sql`
2. `supabase/migrations/202612230002_rls_policies.sql`
3. `supabase/migrations/202612230003_seed_initial_course.sql`
4. `supabase/migrations/202612230004_forex_course_content.sql`
5. `supabase/migrations/202612230005_supabase_secret_key_compat.sql`

Promote your initial administrator account via the Supabase SQL Editor after registering:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE email = 'admin@hilton.zw';
```

### 2. Configure & Start the Backend (Cloudflare Worker)

```bash
cd backend
cp .dev.vars.example .dev.vars
# Fill in SUPABASE_*, CLOUDFLARE_*, TELEGRAM_*, and FRONTEND_URL values
npm install
npm run dev
```

- Local API URL: `http://localhost:8787`
- Interactive Swagger UI: `http://localhost:8787/docs`
- OpenAPI 3.1 JSON Spec: `http://localhost:8787/openapi.json`

### 3. Configure & Start the Frontend (Vite + React)

```bash
cd Frontend
cp .env.example .env.local
# Fill in VITE_API_BASE_URL, VITE_SUPABASE_URL, and VITE_SUPABASE_PUBLISHABLE_KEY
npm install
npm run dev
```

- Local Frontend URL: `http://localhost:5173`

---

## Verification & Testing

```bash
# Backend TypeScript check + Vitest unit & E2E integration tests
cd backend
npm run typecheck
npm run test

# Frontend TypeScript check + Vite production build
cd ../Frontend
npm run build
```

---

## Production Deployment

### Deploying the Backend (Cloudflare Workers)

```bash
cd backend
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
npx wrangler secret put SUPABASE_SECRET_KEY
npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put CLOUDFLARE_STREAM_API_TOKEN
npx wrangler secret put CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHANNEL_ID
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put FRONTEND_URL
npm run deploy
```

Set `ENVIRONMENT = "production"` for production deployments so CORS strictly allows only `FRONTEND_URL`.

### Deploying the Frontend (Cloudflare Pages / Static Host)

1. Build directory: `Frontend`
2. Build command: `npm run build`
3. Output directory: `Frontend/dist`
4. Configure SPA fallback (`/* -> /index.html`)
5. Set environment variables in your host dashboard:
   - `VITE_API_BASE_URL` = your deployed Cloudflare Worker URL (e.g. `https://api.hilton.zw`)
   - `VITE_SUPABASE_URL` = your Supabase project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = your Supabase Publishable API Key (NEVER `SUPABASE_SECRET_KEY`)

---

## Documentation

- [Supabase Configuration & Setup Guide](docs/SUPABASE_SETUP.md)
- [Backend Setup, Secrets & Integrations](backend/README.md)
- [REST API Contract](docs/API.md)
- Live Swagger UI: `GET /docs` and `GET /openapi.json` on the running backend server
# Hilton.zw
