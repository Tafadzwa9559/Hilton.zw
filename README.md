# Hilton.zw — Forex Trading Education Platform

**Learn the Markets. Understand the Trade.**

Developed by **MOrdec Solutions** — All credits to the **MOrdec Software Dev Team**.

© 2026 Hilton.zw. All rights reserved.

---

## Architecture Overview

| Directory | Role | Stack |
| --- | --- | --- |
| `Frontend/` | Student, Public & Admin Web Application | React, TypeScript, Vite, Tailwind CSS, React Router, Supabase Auth JS |
| `backend/` | REST API & Integrations | Cloudflare Workers, TypeScript, Hono, Zod, Supabase JS, Mux Video (Signed Playback), Telegram Bot API |
| `supabase/migrations/` | PostgreSQL Schema, RLS Policies & Seed | Supabase PostgreSQL |
| `docs/API.md` | REST API Contract | OpenAPI 3.1 (`/openapi.json`) & Swagger UI (`/docs`) |

### Core Capabilities

- Strict role separation between Student Portal (`/login`) and Admin Console (`/admin/login`)
- Mandatory two-step account activation (email verification + Super Admin approval) with full audit logging
- Single structured Forex curriculum organized into modules and sequential lessons
- Private Mux Direct Uploads with signed RS256 playback and automatic video duration detection
- Server-tracked video watch progress and compulsory 10-question multiple-choice assessments per lesson
- Automatic PDF course completion certificates with privacy-safe public authenticity verification (`/verify`)
- Private Telegram community access provisioned after verified course completion

---

## Running Both Applications Locally

### 1. Apply Supabase Database Migrations

In your Supabase project SQL Editor, run migrations in numeric order:
1. `supabase/migrations/202612230001_initial_schema.sql`
2. `supabase/migrations/202612230002_rls_policies.sql`
3. `supabase/migrations/202612230003_seed_initial_course.sql`
4. `supabase/migrations/202612230004_forex_course_content.sql`
5. `supabase/migrations/202612230005_supabase_secret_key_compat.sql`
6. `supabase/migrations/202612230006_super_admin_role.sql`
7. `supabase/migrations/202612230007_mux_private_video.sql`
8. `supabase/migrations/202612240001_account_approval.sql`
9. `supabase/migrations/202612240002_certificates_and_student_lifecycle.sql`
10. `supabase/migrations/202612240003_lesson_assessments.sql`

### 2. Configure & Start the Backend (Cloudflare Worker)

```bash
cd backend
cp .dev.vars.example .dev.vars
# Configure SUPABASE_*, MUX_*, TELEGRAM_*, SUPER_ADMIN_SETUP_SECRET, and FRONTEND_URL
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
# Configure VITE_API_BASE_URL, VITE_SUPABASE_URL, and VITE_SUPABASE_PUBLISHABLE_KEY
npm install
npm run dev
```

- Local Frontend URL: `http://localhost:5173`

---

## Verification & Testing

```bash
# Backend TypeScript check + Vitest test suite
cd backend
npm run typecheck
npm run test

# Frontend TypeScript check + Vite production build
cd ../Frontend
npm run typecheck
npm run build
```

---

## Production Deployment

### Backend (Cloudflare Workers)

Configure required Cloudflare Worker secrets (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_SIGNING_KEY_ID`, `MUX_SIGNING_PRIVATE_KEY`, `MUX_WEBHOOK_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_WEBHOOK_SECRET`, `SUPER_ADMIN_SETUP_SECRET`, `FRONTEND_URL`), then run:

```bash
cd backend
npm run deploy
```

### Frontend (Cloudflare Pages / Static Host)

1. Build directory: `Frontend`
2. Build command: `npm run build`
3. Output directory: `Frontend/dist`
4. Configure SPA fallback (`/* -> /index.html`)
5. Configure environment variables: `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`

---

## Documentation

- [Supabase Configuration & Setup Guide](docs/SUPABASE_SETUP.md)
- [Backend Setup, Secrets & Integrations](backend/README.md)
- [REST API Contract](docs/API.md)
