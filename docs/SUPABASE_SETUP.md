# Hilton.zw — Supabase Configuration & Integration Guide

**Project developed by MOrdec Solutions. All credits to MOrdec Software Dev Team.**
© 2026 Hilton.zw. All rights reserved.

---

## 1. Where to Obtain Your Supabase Credentials

Open your Supabase project in the [Supabase Dashboard](https://supabase.com/dashboard):

1. Go to **Project Settings → Data API** to copy:
   - **Project URL** (`https://<your-project-ref>.supabase.co`)
2. Go to **Project Settings → API Keys** to copy:
   - **Publishable API Key** (`sb_publishable_...`) — safe for browser/frontend use and user-scoped RLS backend clients.
   - **Secret API Key** (`sb_secret_...`) — **backend-only secret**. NEVER place this key in `Frontend/`, `VITE_*` variables, Git, or browser code.

---

## 2. Frontend Configuration (`Frontend/.env.local`)

Copy `Frontend/.env.example` to `Frontend/.env.local`:

```bash
cd Frontend
cp .env.example .env.local
```

Set your actual local values in `Frontend/.env.local` (ignored by Git):

```env
VITE_SUPABASE_URL=https://ccacextfgpjmixvaygtk.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_hJQG2I5NTnkEpe-YQ72KUQ_Z2CVogY7
VITE_API_BASE_URL=http://localhost:8787
```

The centralized browser client lives in `Frontend/src/lib/supabase.ts` and powers:
- Student registration (`supabase.auth.signUp`)
- Student login (`supabase.auth.signInWithPassword`)
- Logout (`supabase.auth.signOut`)
- Persistent session restoration (`supabase.auth.getSession`)
- Auth state monitoring (`supabase.auth.onAuthStateChange`)
- Password reset emails (`supabase.auth.resetPasswordForEmail`)

---

## 3. Backend Configuration (`backend/.dev.vars` & Cloudflare Secrets)

### Local Development (`backend/.dev.vars`)

Copy `backend/.dev.vars.example` to `backend/.dev.vars` (ignored by Git):

```bash
cd backend
cp .dev.vars.example .dev.vars
```

Populate:

```env
ENVIRONMENT="development"
SUPABASE_URL="https://<your-project-ref>.supabase.co"
SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
SUPABASE_SECRET_KEY="sb_secret_..."
FRONTEND_URL="https://hilton.zw"
LOCAL_DEV_ORIGIN="http://localhost:5173"
```

### Production Cloudflare Worker Secrets

Set all sensitive keys via Wrangler (never commit them to `wrangler.toml`):

```bash
cd backend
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
```

---

## 4. Database Migrations

Apply all 5 migrations in `supabase/migrations/` in exact numeric order:

1. `202612230001_initial_schema.sql` — creates `profiles`, `courses`, `lessons`, `enrollments`, `lesson_progress`, `video_sessions`, `telegram_access`, constraints, indexes, triggers, `handle_new_user()` signup trigger, and `reorder_course_lessons()` RPC.
2. `202612230002_rls_policies.sql` — enables RLS on all 7 tables and adds non-recursive `is_admin()` and `can_student_access_lesson()` helpers + least-privilege policies.
3. `202612230003_seed_initial_course.sql` — seeds the single initial course and 8 sequential lessons idempotently.
4. `202612230004_forex_course_content.sql` — aligns the seeded course and 8 lessons to the **Forex Trading Foundations** curriculum.
5. `202612230005_supabase_secret_key_compat.sql` — ensures `prevent_profile_role_escalation()` supports both modern `sb_secret_...` Secret API Keys and legacy `service_role` JWTs.

### Applying via Supabase CLI

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

### Or Applying via Supabase SQL Editor

Run each file in `supabase/migrations/` in order from `0001` through `0005` inside **SQL Editor → New Query**.

---

## 5. Supabase Auth Settings & First Admin Account

1. In Supabase Dashboard → **Authentication → Providers → Email**, ensure Email signup/login is enabled.
2. Under **Authentication → URL Configuration**:
   - **Site URL**: `http://localhost:5173` (update to `https://hilton.zw` in production)
   - **Redirect URLs**: add `http://localhost:5173/login` and `https://hilton.zw/login`
3. Register your admin account through `/register` (it will safely start with `role = 'student'`).
4. Promote that account to `admin` in **Supabase SQL Editor**:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE email = 'admin@hilton.zw';
```

---

## 6. Live Connection Verification Checklist

After populating `Frontend/.env.local` and `backend/.dev.vars` and applying migrations:

1. Start the backend: `cd backend && npm run dev`
2. Verify backend health & Supabase connectivity:
   - `curl http://localhost:8787/api/health` → expects `200 OK`
   - `curl http://localhost:8787/api/health/supabase` → expects `200 OK` (`connected: true`)
   - `curl http://localhost:8787/api/public/course` → returns **Forex Trading Foundations** with 8 lessons
3. Start the frontend: `cd Frontend && npm run dev`
4. Open `http://localhost:5173/register`, register a test student, log in at `/login`, confirm `/dashboard` loads real progress, and confirm navigating to `/admin` redirects a student back to `/dashboard` (and `GET /api/admin/overview` returns `403 FORBIDDEN`).
