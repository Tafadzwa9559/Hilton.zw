# Hilton.zw Backend API

Production-ready REST API for the **Hilton.zw** online learning platform, built with **Cloudflare Workers**, **TypeScript**, **Hono**, **Supabase (PostgreSQL + Auth + RLS)**, **Cloudflare Stream**, and the **Telegram Bot API**.

The backend is completely decoupled from the existing React frontend in `../Frontend/`.

---

## 1. Architecture Overview

```text
backend/
  src/
    index.ts                  # Hono app assembly & dependency injection factory
    config/
      env.ts                  # Environment validation, CORS origins, thresholds
      supabase.ts             # User-scoped (RLS) and service-role Supabase clients
    middleware/
      auth.ts                 # Bearer token extraction & Supabase Auth verification
      admin.ts                # Server-side administrator role enforcement
      cors.ts                 # Strict origin allow-listing (prod + local dev)
      error-handler.ts        # Centralised JSON error formatting (no prod stack traces)
    routes/
      health.routes.ts        # GET /api/health
      profile.routes.ts       # GET/PATCH /api/profile
      course.routes.ts        # Student course, lessons, progress & enrolment routes
      lesson.routes.ts        # Sequential lesson access & signed playback routes
      progress.routes.ts      # Tracked video session start/heartbeat/complete
      telegram.routes.ts      # Student Telegram status & invite retry/provisioning
      admin.routes.ts         # Administrator-only management APIs
      webhook.routes.ts       # Verified Telegram Bot API webhook
    services/
      auth.service.ts         # Token validation & safe profile updates
      course.service.ts       # Published course reads, enrolment, admin CRUD
      lesson.service.ts       # Sequential lesson unlocking & admin lesson CRUD
      video.service.ts        # Cloudflare Stream direct upload & signed playback
      progress.service.ts     # Server-timed video playback sessions & >=90% gating
      completion.service.ts   # Idempotent course completion + Telegram trigger
      telegram.service.ts     # Single-use invite links, webhook tracking, revocation
    validators/               # Strict Zod schemas
    types/                    # Shared domain & Cloudflare Worker binding types
    utils/                    # AppError hierarchy & consistent JSON response helpers
  tests/                      # Vitest automated test suite (mocked externals)

supabase/
  migrations/
    202612230001_initial_schema.sql
    202612230002_rls_policies.sql
    202612230003_seed_initial_course.sql

docs/
  API.md                      # Complete REST API contract for frontend integration
```

### Security Highlights

- **RLS-First Student Access**: Student reads and profile updates use a user-scoped Supabase client bound to the caller's JWT (`SUPABASE_ANON_KEY` + `Authorization: Bearer <token>`), so PostgreSQL Row Level Security policies are enforced at the database layer.
- **Controlled Service-Role Usage**: The `SUPABASE_SERVICE_ROLE_KEY` client is strictly server-side and used only after explicit authentication and authorization checks (e.g., server-validated lesson progress writes, course completion, Telegram provisioning, and admin routes).
- **Non-Recursive RLS**: `public.is_admin()` and `public.can_student_access_lesson()` are `SECURITY DEFINER` SQL helpers with locked `search_path = public`, preventing recursive policy evaluation.
- **Role Escalation Prevention**: New users always receive `role = 'student'` via the `auth.users` trigger. Student profile updates are restricted by strict Zod schemas (`.strict()`), RLS `WITH CHECK (role = 'student')`, and a database `BEFORE UPDATE` trigger.
- **Sequential Lesson Access**: Enforced on the backend and mirrored in Postgres RLS. Locked lessons never return video IDs, playback URLs, or descriptions.

### Limitations of Browser-Based Video Progress Verification

The backend uses server-created `video_sessions` (with hashed session tokens), server-observed wall-clock elapsed time between heartbeats (capped per heartbeat), revocation of concurrent sessions per lesson, and a server-checked completion threshold (default `>= 90%`).

Even with these anti-tampering controls, browser-based video verification has inherent limitations:
- A server cannot prove a human is physically watching the screen (e.g., a muted tab left playing in real time will still accrue legitimate wall-clock duration).
- Client playback players can pause/buffer; therefore a small jitter allowance is used and progress is bounded by real elapsed wall time rather than trusting client-reported seek positions.

---

## 2. Installation & Local Development

### Prerequisites

- Node.js 20+
- npm 10+
- A Supabase project
- A Cloudflare account with Stream enabled (for video features)
- A Telegram bot and private channel (for community access features)

### Install Dependencies

```bash
cd backend
npm install
```

### Configure Local Environment Variables

Copy `.dev.vars.example` to `.dev.vars` and fill in your credentials:

```bash
cp .dev.vars.example .dev.vars
```

Required variables:

| Variable | Required | Description |
| --- | --- | --- |
| `ENVIRONMENT` | No | `development` (default) or `production` |
| `SUPABASE_URL` | Yes | Your Supabase project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase Publishable API Key (`sb_publishable_...`, used for RLS user-scoped clients) |
| `SUPABASE_SECRET_KEY` | Yes | Supabase Secret API Key (`sb_secret_...`, server-side secret only) |
| `CLOUDFLARE_ACCOUNT_ID` | Yes | Cloudflare account ID |
| `CLOUDFLARE_STREAM_API_TOKEN` | Yes | Cloudflare API token with **Stream:Edit** permission |
| `CLOUDFLARE_STREAM_SIGNING_KEY_ID` | No | Optional Stream signing key ID for local RS256 JWT signing |
| `CLOUDFLARE_STREAM_SIGNING_KEY_PEM` | No | Optional base64 PKCS#8 private key for local RS256 signing |
| `CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN` | No | Customer Stream delivery domain (e.g. `customer-xxx.cloudflarestream.com`) |
| `TELEGRAM_BOT_TOKEN` | Yes | Telegram bot token from `@BotFather` |
| `TELEGRAM_CHANNEL_ID` | Yes | Private Telegram channel ID (e.g. `-1001234567890`) |
| `TELEGRAM_WEBHOOK_SECRET` | Yes | Long random string matching `secret_token` set in `setWebhook` |
| `FRONTEND_URL` | Yes | Production frontend origin (e.g. `https://hilton.zw`) |
| `LOCAL_DEV_ORIGIN` | No | Local frontend origin in non-production (default `http://localhost:5173`) |

### Development Commands

```bash
npm run dev        # Start local Cloudflare Worker via Wrangler
npm run typecheck  # Run TypeScript strict type checks
npm run test       # Run Vitest unit & integration suite
npm run test:watch # Watch mode for Vitest
npm run deploy     # Deploy Worker to Cloudflare
```

---

## 3. Supabase Project Setup & Migrations

1. Create a new Supabase project at [supabase.com](https://supabase.com).
2. Enable Email/Password authentication under **Authentication → Providers**.
3. Apply the SQL migrations in `supabase/migrations/` in exact numeric order:
   - `202612230001_initial_schema.sql` — tables, constraints, indexes, triggers, signup profile trigger, lesson reorder RPC
   - `202612230002_rls_policies.sql` — non-recursive helpers and Row Level Security policies
   - `202612230003_seed_initial_course.sql` — idempotent initial Hilton.zw course & 8 lessons

Using the Supabase CLI:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Or run each SQL file sequentially in the **Supabase SQL Editor**.

### Promoting the First Administrator

By design, no public endpoint allows creating an admin account. Register your admin user via Supabase Auth first, then promote them via the Supabase SQL Editor (which runs as a privileged DB role):

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE email = 'admin@hilton.zw';
```

---

## 4. Cloudflare Stream Configuration

1. Enable **Cloudflare Stream** in the Cloudflare dashboard.
2. Create a scoped API token (**My Profile → API Tokens → Create Token**) with:
   - `Account → Stream → Edit`
3. Copy your **Account ID**, **API Token**, and **Customer Subdomain** (`customer-<code >.cloudflarestream.com`) into Worker secrets.
4. For signed playback URLs:
   - **Default (zero key management)**: The backend automatically calls Cloudflare Stream's `POST /stream/{videoId}/token` API to issue short-lived (2-hour) signed playback tokens.
   - **Optional high-scale local signing**: Create a Cloudflare Stream signing key pair (`POST /stream/keys`) and set `CLOUDFLARE_STREAM_SIGNING_KEY_ID` and `CLOUDFLARE_STREAM_SIGNING_KEY_PEM` to sign RS256 tokens directly inside the Worker without an extra API hop.

---

## 5. Telegram Bot & Private Channel Configuration

1. Message `@BotFather` on Telegram and run `/newbot` to create your Hilton.zw bot. Save the **Bot Token** (`TELEGRAM_BOT_TOKEN`).
2. Create a **Private Telegram Channel** for course graduates.
3. Add your bot as an **Administrator** of the private channel with these permissions:
   - **Invite Users via Link** (required for `createChatInviteLink` and `revokeChatInviteLink`)
   - **Ban Users** (required to revoke/remove a member when an admin calls `/api/admin/telegram/:studentId/revoke`)
4. Obtain the numeric channel ID (`-100...`) — e.g., forward a channel post to `@userinfobot` or inspect `getUpdates` after posting in the channel.
5. Register your deployed Worker webhook with Telegram, enabling `chat_member` updates and specifying your `TELEGRAM_WEBHOOK_SECRET`:

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<your-worker-domain>/api/webhooks/telegram",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["chat_member"]
  }'
```

---

## 6. Cloudflare Worker Deployment

1. Authenticate Wrangler:

```bash
cd backend
npx wrangler login
```

2. Set all production secrets (never commit them to `wrangler.toml`):

```bash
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

3. Set `ENVIRONMENT = "production"` in `wrangler.toml` (or via a `[env.production]` block) before deploying so CORS restricts access strictly to `FRONTEND_URL` and stack/internal error details are suppressed.

4. Deploy:

```bash
npm run deploy
```

---

## 7. API Documentation & Swagger UI

The Cloudflare Worker serves live OpenAPI 3.1 documentation directly:

- **Swagger UI**: `GET /docs` (e.g. `http://localhost:8787/docs`)
- **OpenAPI 3.1 JSON Spec**: `GET /openapi.json` (e.g. `http://localhost:8787/openapi.json`)

See also the Markdown API reference in [`docs/API.md`](../docs/API.md).

### Migrations Order

Apply all four SQL migrations in `supabase/migrations/`:
1. `202612230001_initial_schema.sql`
2. `202612230002_rls_policies.sql`
3. `202612230003_seed_initial_course.sql`
4. `202612230004_forex_course_content.sql`
5. `202612230005_supabase_secret_key_compat.sql`

---

**Developed by MOrdec Solutions** — All credits to the **MOrdec Software Dev Team**. © 2026 Hilton.zw. All rights reserved.

---

## 8. Testing

Run the automated Vitest suite:

```bash
cd backend
npm run typecheck
npm run test
```

The suite covers:
- Health endpoint & production/development CORS enforcement
- Missing, malformed, and invalid authentication tokens
- Valid student authentication, profile updates, and role-escalation rejection
- Administrator authorization vs student `403 FORBIDDEN` enforcement
- Sequential lesson unlocking and unenrolled/locked access blocks
- Server-timed video session heartbeats, anti-jump caps, and `>= 90%` completion gating
- Course completion idempotency (preventing duplicate completions and duplicate Telegram links)
- Resilient Telegram failure handling (preserving completion + secure retry)
- Telegram webhook `X-Telegram-Bot-Api-Secret-Token` validation, membership join tracking, and admin revocation

> **Note**: Automated tests use in-memory mocks for Supabase, Cloudflare Stream, and Telegram Bot API HTTP calls. External third-party integrations have not been executed against live Supabase, Cloudflare Stream, or Telegram accounts and must be verified once real credentials are configured.
