# Hilton.zw REST API Contract

This document defines the HTTP API contract between the **Hilton.zw** Cloudflare Workers backend (`backend/`) and the existing React frontend (`Frontend/`).

---

## 1. Conventions

### Base URL
- **Local Development**: `http://localhost:8787` (default `wrangler dev`)
- **Production**: Your deployed Cloudflare Worker URL or custom domain (e.g. `https://api.hilton.zw`)

### Authentication
All protected endpoints require a valid Supabase Auth JWT issued to the signed-in user:

```http
Authorization: Bearer <supabase_access_token>
```

### Standard Response Envelope

**Success**:
```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {}
}
```

**Error**:
```json
{
  "success": false,
  "message": "Human-readable error summary",
  "error": {
    "code": "UNAUTHORIZED"
  }
}
```

### Common Error Codes

| HTTP Status | Error Code | Meaning |
| --- | --- | --- |
| `400` | `BAD_REQUEST` / `VALIDATION_ERROR` | Malformed JSON or failed Zod schema validation |
| `400` | `PROGRESS_THRESHOLD_NOT_MET` | Student attempted completion before reaching required watch threshold (`>= 90%`) |
| `401` | `UNAUTHORIZED` | Missing, invalid, or expired Supabase access token |
| `401` | `INVALID_SESSION` | Video playback session token invalid, mismatched, or expired |
| `401` | `INVALID_WEBHOOK_SECRET` | Telegram webhook secret header mismatch |
| `403` | `FORBIDDEN` | Insufficient permissions (e.g. student accessing admin endpoint or ineligible Telegram request) |
| `403` | `ENROLLMENT_REQUIRED` | Student is not actively enrolled in the requested course |
| `403` | `LESSON_LOCKED` | Preceding sequential lesson(s) have not been completed |
| `404` | `NOT_FOUND` | Requested course, lesson, student, or endpoint not found |
| `409` | `CONFLICT` | Duplicate active enrolment or duplicate lesson `sequence_number` |
| `502` | `EXTERNAL_SERVICE_ERROR` | Upstream Cloudflare Stream or Telegram Bot API error |
| `500` | `INTERNAL_ERROR` / `CONFIGURATION_ERROR` | Unexpected server error or missing Worker secret |

---

## 2. Documentation, Health & Public Catalog

### `GET /docs`
Interactive Swagger UI rendered directly from `/openapi.json`.

### `GET /openapi.json`
OpenAPI 3.1.0 JSON specification covering all routes, request schemas, response envelopes, and security schemes (`BearerAuth` and `TelegramWebhookSecret`).

### `GET /api/health`
Public endpoint to verify Worker availability.

### `GET /api/public/course`
Public read-only endpoint for the Landing Page returning the single published Forex course (`id`, `title`, `description`, `thumbnail_url`, `lesson_count`, and lesson titles/durations outline). Never exposes `video_id` or private student records.

**Response `200 OK` (`/api/health`)**:
```json
{
  "success": true,
  "message": "Hilton.zw API is healthy",
  "data": {
    "status": "ok",
    "service": "hilton-zw-api",
    "environment": "development",
    "timestamp": "2026-12-23T12:00:00.000Z"
  }
}
```

---

## 3. Profile Endpoints (Authenticated)

### `GET /api/profile`
Returns the authenticated user's profile.

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Profile retrieved successfully",
  "data": {
    "id": "11111111-1111-4111-8111-111111111111",
    "full_name": "Tendai Moyo",
    "email": "tendai.moyo@example.co.zw",
    "phone_number": "+263 77 412 8890",
    "role": "student",
    "created_at": "2026-12-23T10:00:00.000Z",
    "updated_at": "2026-12-23T10:00:00.000Z"
  }
}
```

### `PATCH /api/profile`
Updates permitted student profile fields (`full_name`, `phone_number`). Sending `role`, `email`, or `id` is rejected with `400 VALIDATION_ERROR`.

**Request Body**:
```json
{
  "full_name": "Tendai M. Moyo",
  "phone_number": "+263 77 412 8890"
}
```

**Response `200 OK`**: Returns updated `Profile`.

---

## 4. Course & Enrolment Endpoints (Authenticated)

### `GET /api/courses`
Lists all published courses.

### `GET /api/courses/:courseId`
Retrieves details for a single published course (`404` if draft or missing).

### `GET /api/courses/:courseId/enrollment`
Returns the authenticated student's enrolment record for `courseId`, or `data: null` if not enrolled.

### `POST /api/courses/:courseId/enrollment`
Idempotently enrols the authenticated student in a published course. Returns `201 Created` on first enrolment or `200 OK` if already enrolled.

**Response `201 Created`**:
```json
{
  "success": true,
  "message": "Enrolled in course successfully",
  "data": {
    "id": "77777777-7777-4777-8777-777777777771",
    "student_id": "11111111-1111-4111-8111-111111111111",
    "course_id": "10000000-0000-4000-8000-000000000001",
    "status": "active",
    "enrolled_at": "2026-12-23T10:05:00.000Z",
    "completed_at": null
  }
}
```

### `GET /api/courses/:courseId/lessons`
Returns ordered published lessons for an enrolled student (`403 ENROLLMENT_REQUIRED` if not enrolled). Each lesson carries a server-computed `status`: `"completed"`, `"unlocked"`, or `"locked"`. Locked lessons have `description: null` and never expose video identifiers.

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Course lessons retrieved successfully",
  "data": [
    {
      "id": "20000000-0000-4000-8000-000000000001",
      "course_id": "10000000-0000-4000-8000-000000000001",
      "title": "Welcome & Setting Up Your Learning Plan",
      "description": "Understand how Hilton.zw lessons are structured...",
      "duration_seconds": 720,
      "sequence_number": 1,
      "status": "completed",
      "progress_percentage": 100,
      "watched_seconds": 720,
      "completed": true,
      "completed_at": "2026-12-23T10:20:00.000Z"
    },
    {
      "id": "20000000-0000-4000-8000-000000000002",
      "course_id": "10000000-0000-4000-8000-000000000001",
      "title": "Core Digital Productivity Systems",
      "description": "Learn how to organise files...",
      "duration_seconds": 1080,
      "sequence_number": 2,
      "status": "unlocked",
      "progress_percentage": 25,
      "watched_seconds": 270,
      "completed": false,
      "completed_at": null
    },
    {
      "id": "20000000-0000-4000-8000-000000000003",
      "course_id": "10000000-0000-4000-8000-000000000001",
      "title": "Clear Professional Writing & Communication",
      "description": null,
      "duration_seconds": 1320,
      "sequence_number": 3,
      "status": "locked",
      "progress_percentage": 0,
      "watched_seconds": 0,
      "completed": false,
      "completed_at": null
    }
  ]
}
```

### `GET /api/courses/:courseId/progress`
Returns high-level course progress summary for the Student Dashboard.

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Course progress retrieved successfully",
  "data": {
    "course_id": "10000000-0000-4000-8000-000000000001",
    "enrollment_status": "active",
    "total_lessons": 8,
    "completed_lessons": 3,
    "progress_percentage": 38,
    "next_lesson_id": "20000000-0000-4000-8000-000000000004",
    "course_completed": false,
    "completed_at": null
  }
}
```

---

## 5. Lesson & Playback Endpoints (Authenticated)

### `GET /api/lessons/:lessonId`
Returns detailed lesson metadata and student progress if sequentially authorized (`403 LESSON_LOCKED` if locked).

### `GET /api/lessons/:lessonId/playback`
Generates short-lived signed Cloudflare Stream playback URLs for an authorized student (`403 LESSON_LOCKED` if locked).

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Authorised playback URL generated successfully",
  "data": {
    "lesson_id": "20000000-0000-4000-8000-000000000001",
    "course_id": "10000000-0000-4000-8000-000000000001",
    "duration_seconds": 720,
    "playback": {
      "provider": "cloudflare_stream",
      "video_id": "stream-video-uid",
      "signed": true,
      "playback_url": "https://customer-xxx.cloudflarestream.com/<signed-token>/manifest/video.m3u8",
      "iframe_url": "https://customer-xxx.cloudflarestream.com/<signed-token>/iframe",
      "thumbnail_url": "https://customer-xxx.cloudflarestream.com/<signed-token>/thumbnails/thumbnail.jpg",
      "expires_at": "2026-12-23T14:00:00.000Z"
    }
  }
}
```

---

## 6. Video Progress Tracking Endpoints (Authenticated)

Frontend playback integration flow:
1. Call `POST /api/progress/start` when the student starts playing an unlocked lesson. Store `session_id` and `session_token` in memory.
2. While video is actively playing, call `POST /api/progress/heartbeat` every **15–30 seconds**.
3. Once `eligible_for_completion` is `true` (`>= 90%` verified watch time), call `POST /api/progress/complete`.

### `POST /api/progress/start`
**Request Body**:
```json
{
  "lesson_id": "20000000-0000-4000-8000-000000000001"
}
```

**Response `201 Created`**:
```json
{
  "success": true,
  "message": "Video playback session started",
  "data": {
    "session_id": "88888888-8888-4888-8888-888888888888",
    "session_token": "64-hex-char-one-time-session-secret",
    "lesson_id": "20000000-0000-4000-8000-000000000001",
    "duration_seconds": 720,
    "watched_seconds": 0,
    "progress_percentage": 0,
    "required_completion_percentage": 90
  }
}
```

### `POST /api/progress/heartbeat`
**Request Body**:
```json
{
  "session_id": "88888888-8888-4888-8888-888888888888",
  "session_token": "64-hex-char-one-time-session-secret",
  "current_time_seconds": 30,
  "playback_rate": 1.0
}
```

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Playback heartbeat recorded",
  "data": {
    "session_id": "88888888-8888-4888-8888-888888888888",
    "lesson_id": "20000000-0000-4000-8000-000000000001",
    "credited_seconds": 30,
    "watched_seconds": 30,
    "duration_seconds": 720,
    "progress_percentage": 4.17,
    "eligible_for_completion": false,
    "required_completion_percentage": 90
  }
}
```

### `POST /api/progress/complete`
Independently validates server-recorded watch time (`>= 90%`). On the final lesson, idempotently marks the course completed and triggers Telegram invite provisioning.

**Request Body**:
```json
{
  "lesson_id": "20000000-0000-4000-8000-000000000008",
  "session_id": "88888888-8888-4888-8888-888888888888",
  "session_token": "64-hex-char-one-time-session-secret"
}
```

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Lesson completed successfully",
  "data": {
    "lesson_id": "20000000-0000-4000-8000-000000000008",
    "completed": true,
    "progress_percentage": 95.5,
    "watched_seconds": 860,
    "completed_at": "2026-12-23T12:30:00.000Z",
    "course_completion": {
      "course_id": "10000000-0000-4000-8000-000000000001",
      "course_completed": true,
      "already_completed": false,
      "completed_lessons": 8,
      "total_lessons": 8,
      "completed_at": "2026-12-23T12:30:00.000Z",
      "telegram_access": {
        "id": "99999999-9999-4999-8999-999999999999",
        "student_id": "11111111-1111-4111-8111-111111111111",
        "course_id": "10000000-0000-4000-8000-000000000001",
        "telegram_user_id": null,
        "invitation_link": "https://t.me/+singleUseExampleLink",
        "invitation_status": "issued",
        "granted_at": "2026-12-23T12:30:00.000Z",
        "expires_at": "2026-12-24T12:30:00.000Z",
        "joined_at": null,
        "revoked_at": null,
        "created_at": "2026-12-23T12:30:00.000Z"
      }
    }
  }
}
```

---

## 7. Telegram Community Endpoints (Authenticated)

### `GET /api/telegram/:courseId`
Returns the student's Telegram access status for `courseId` (or `{ course_id, invitation_status: "locked", invitation_link: null }` before completion).

### `POST /api/telegram/provision`
Requests or retries single-use Telegram invitation generation after verified course completion (`403 FORBIDDEN` if course is incomplete or access was revoked).

**Request Body**:
```json
{
  "course_id": "10000000-0000-4000-8000-000000000001"
}
```

---

## 8. Telegram Webhook Endpoint

### `POST /api/webhooks/telegram`
- **Authentication**: Header `X-Telegram-Bot-Api-Secret-Token` matching `TELEGRAM_WEBHOOK_SECRET`.
- Processes Telegram `chat_member` updates to transition matching `invitation_link` records from `issued` to `joined` (storing `telegram_user_id` and `joined_at`) and records member departures/kicks.

---

## 9. Administrator Endpoints (`role = 'admin'` Required)

All `/api/admin/*` routes require both a valid Supabase JWT and `profiles.role === 'admin'`. Student JWTs receive `403 FORBIDDEN`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/admin/overview` | Administrator metrics (`total_students`, `completed_courses`, `currently_learning`, `total_lessons`) and recent registrations |
| `GET` | `/api/admin/students` | List all registered students with progress metrics and Telegram access status |
| `GET` | `/api/admin/students/:studentId` | Student profile, enrolments, and Telegram access records |
| `GET` | `/api/admin/students/:studentId/progress` | Detailed lesson progress and enrolments for a student |
| `GET` | `/api/admin/courses` | List all courses (published & draft) |
| `GET` | `/api/admin/courses/:courseId/lessons` | List all lessons (published & draft, ordered by `sequence_number`) for a course |
| `POST` | `/api/admin/courses` | Create a new course (`title`, `description`, `thumbnail_url?`, `published?`) |
| `PUT` | `/api/admin/courses/:courseId` | Update course fields |
| `PATCH` | `/api/admin/courses/:courseId/publish` | Toggle course publication (`{ "published": true | false }`) |
| `GET` | `/api/admin/lessons/:lessonId` | Preview any lesson (including signed Cloudflare Stream playback URL) |
| `POST` | `/api/admin/lessons` | Create a lesson (`course_id`, `title`, `description`, `video_id?`, `duration_seconds`, `sequence_number`, `published?`) |
| `PUT` | `/api/admin/lessons/:lessonId` | Update lesson metadata, video ID, duration, sequence, or publish flag |
| `DELETE` | `/api/admin/lessons/:lessonId` | Delete a lesson |
| `POST` | `/api/admin/lessons/reorder` | Atomically reorder all lessons in a course (`{ "course_id": "...", "lesson_ids": ["..."] }`) |
| `POST` | `/api/admin/videos/upload` | Generate Cloudflare Stream direct creator upload URL (`lesson_id?`, `max_duration_seconds?`, `require_signed_urls?`, `title?`) |
| `GET` | `/api/admin/videos/:videoId` | Fetch Cloudflare Stream video metadata & readiness |
| `GET` | `/api/admin/telegram` | List all student Telegram access & invitation records |
| `POST` | `/api/admin/telegram/:studentId/revoke` | Revoke student's invite link / channel membership (`{ "course_id": "..." }`) |

---

## 10. Frontend Integration Mapping

When connecting the existing React app (`Frontend/`), replace mock data in `Frontend/src/data/mockData.ts` as follows:

| Frontend Page / Route | Replaces Mock Data With |
| --- | --- |
| `/register`, `/login` | Supabase Auth JS client (`supabase.auth.signUp`, `signInWithPassword`, `signOut`) |
| `/dashboard` | `GET /api/profile`, `GET /api/courses`, `GET /api/courses/:courseId/progress`, `GET /api/telegram/:courseId` |
| `/learn` | `GET /api/courses/:courseId/lessons`, `GET /api/lessons/:lessonId/playback`, `POST /api/progress/start`, `heartbeat`, `complete` |
| `/profile` | `GET /api/profile`, `PATCH /api/profile` |
| `/admin`, `/admin/students` | `GET /api/admin/students`, `GET /api/admin/students/:studentId` |
| `/admin/courses` | `GET /api/admin/courses`, `POST/PUT/PATCH /api/admin/courses*`, `/api/admin/lessons*`, `POST /api/admin/videos/upload` |
| `/admin/progress` | `GET /api/admin/students/:studentId/progress`, `GET /api/admin/telegram` |
