-- Hilton.zw — Reconciled Initial Database Schema
-- Migration: 202612230001_initial_schema.sql
--
-- Safely reconciles an existing public.profiles table (without deleting data),
-- creates all remaining Hilton.zw tables (courses, lessons, enrollments,
-- lesson_progress, video_sessions, telegram_access), foreign keys, indexes,
-- constraints, timestamp triggers, signup trigger, and atomic lesson reorder RPC.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Shared trigger function: automatically maintain updated_at timestamps
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. profiles (reconciled safely with existing table — zero data loss)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone_number TEXT,
  role TEXT NOT NULL DEFAULT 'student',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Add any missing columns on an already-created public.profiles table safely.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'student';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Backfill email from auth.users for existing profile rows where email is NULL/empty.
UPDATE public.profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id
  AND (p.email IS NULL OR TRIM(p.email) = '');

-- Backfill any existing auth.users rows that do not yet have a profile row.
INSERT INTO public.profiles (id, full_name, email, phone_number, role)
SELECT
  u.id,
  COALESCE(NULLIF(TRIM(u.raw_user_meta_data ->> 'full_name'), ''), ''),
  COALESCE(u.email, ''),
  NULLIF(TRIM(u.raw_user_meta_data ->> 'phone_number'), ''),
  'student'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- Ensure role constraint exists without duplicating it.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_role_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check CHECK (role IN ('student', 'admin'));
  END IF;
END $$;

-- Unique index on non-empty email values (safe with existing rows).
CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_unique_idx
  ON public.profiles (email)
  WHERE email IS NOT NULL AND email <> '';

CREATE INDEX IF NOT EXISTS profiles_role_idx ON public.profiles (role);
CREATE INDEX IF NOT EXISTS profiles_created_at_idx ON public.profiles (created_at DESC);

DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent any non-privileged caller from altering role or id on profiles.
-- Compatible with both Supabase Secret API Keys (sb_secret_...) and legacy service_role JWTs.
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile ID cannot be modified' USING ERRCODE = '42501';
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
      RAISE EXCEPTION 'Role changes require administrative privileges' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_prevent_role_escalation ON public.profiles;
CREATE TRIGGER profiles_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- Automatically provision a student profile whenever a user registers via Supabase Auth.
-- Role is ALWAYS hardcoded to 'student' regardless of signup metadata.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone_number, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''), ''),
    COALESCE(NEW.email, ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'phone_number'), ''),
    'student'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. courses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  description TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT,
  published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS courses_published_idx ON public.courses (published);
CREATE INDEX IF NOT EXISTS courses_created_at_idx ON public.courses (created_at DESC);

DROP TRIGGER IF EXISTS courses_set_updated_at ON public.courses;
CREATE TRIGGER courses_set_updated_at
  BEFORE UPDATE ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. lessons
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  description TEXT NOT NULL DEFAULT '',
  video_id TEXT,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  sequence_number INTEGER NOT NULL CHECK (sequence_number > 0),
  published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT lessons_course_sequence_unique UNIQUE (course_id, sequence_number)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS lessons_course_sequence_idx
  ON public.lessons (course_id, sequence_number);
CREATE INDEX IF NOT EXISTS lessons_course_published_idx
  ON public.lessons (course_id, published, sequence_number);

DROP TRIGGER IF EXISTS lessons_set_updated_at ON public.lessons;
CREATE TRIGGER lessons_set_updated_at
  BEFORE UPDATE ON public.lessons
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. enrollments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'suspended')),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT enrollments_completed_at_consistency CHECK (
    (status = 'completed' AND completed_at IS NOT NULL)
    OR (status <> 'completed')
  )
);

-- Prevent duplicate active or completed enrolments for the same student and course.
CREATE UNIQUE INDEX IF NOT EXISTS enrollments_unique_active_student_course_idx
  ON public.enrollments (student_id, course_id)
  WHERE status IN ('active', 'completed');

CREATE INDEX IF NOT EXISTS enrollments_student_idx ON public.enrollments (student_id);
CREATE INDEX IF NOT EXISTS enrollments_course_status_idx ON public.enrollments (course_id, status);

-- ---------------------------------------------------------------------------
-- 5. lesson_progress
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  progress_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0
    CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  watched_seconds INTEGER NOT NULL DEFAULT 0 CHECK (watched_seconds >= 0),
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  last_watched_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  CONSTRAINT lesson_progress_student_lesson_unique UNIQUE (student_id, lesson_id),
  CONSTRAINT lesson_progress_completed_at_consistency CHECK (
    (completed = TRUE AND completed_at IS NOT NULL)
    OR (completed = FALSE)
  )
);

CREATE INDEX IF NOT EXISTS lesson_progress_student_idx
  ON public.lesson_progress (student_id);
CREATE INDEX IF NOT EXISTS lesson_progress_lesson_idx
  ON public.lesson_progress (lesson_id);
CREATE INDEX IF NOT EXISTS lesson_progress_student_completed_idx
  ON public.lesson_progress (student_id, completed);

-- ---------------------------------------------------------------------------
-- 6. video_sessions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.video_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  session_token_hash TEXT NOT NULL UNIQUE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accumulated_watch_seconds INTEGER NOT NULL DEFAULT 0
    CHECK (accumulated_watch_seconds >= 0),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'expired', 'revoked'))
);

CREATE INDEX IF NOT EXISTS video_sessions_student_lesson_status_idx
  ON public.video_sessions (student_id, lesson_id, status);
CREATE INDEX IF NOT EXISTS video_sessions_last_heartbeat_idx
  ON public.video_sessions (last_heartbeat_at DESC);

-- ---------------------------------------------------------------------------
-- 7. telegram_access
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.telegram_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  telegram_user_id BIGINT,
  invitation_link TEXT,
  invitation_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (invitation_status IN ('pending', 'issued', 'joined', 'expired', 'revoked', 'failed')),
  granted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT telegram_access_student_course_unique UNIQUE (student_id, course_id)
);

CREATE INDEX IF NOT EXISTS telegram_access_status_idx
  ON public.telegram_access (invitation_status);
CREATE INDEX IF NOT EXISTS telegram_access_invitation_link_idx
  ON public.telegram_access (invitation_link)
  WHERE invitation_link IS NOT NULL;
CREATE INDEX IF NOT EXISTS telegram_access_telegram_user_idx
  ON public.telegram_access (telegram_user_id)
  WHERE telegram_user_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Helper RPC: atomic lesson reordering within a course (service_role only)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reorder_course_lessons(
  p_course_id UUID,
  p_lesson_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected_count INTEGER;
  v_provided_count INTEGER;
  v_idx INTEGER;
  v_lesson_id UUID;
BEGIN
  SELECT COUNT(*) INTO v_expected_count
  FROM public.lessons
  WHERE course_id = p_course_id;

  v_provided_count := COALESCE(array_length(p_lesson_ids, 1), 0);

  IF v_provided_count <> v_expected_count THEN
    RAISE EXCEPTION 'Lesson reorder list must include every lesson in the course';
  END IF;

  IF (
    SELECT COUNT(DISTINCT id)
    FROM public.lessons
    WHERE course_id = p_course_id AND id = ANY(p_lesson_ids)
  ) <> v_expected_count THEN
    RAISE EXCEPTION 'Invalid or duplicate lesson IDs provided for course';
  END IF;

  SET CONSTRAINTS public.lessons_course_sequence_unique DEFERRED;

  FOR v_idx IN 1..v_provided_count LOOP
    v_lesson_id := p_lesson_ids[v_idx];
    UPDATE public.lessons
    SET sequence_number = v_idx
    WHERE id = v_lesson_id AND course_id = p_course_id;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_course_lessons(UUID, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reorder_course_lessons(UUID, UUID[]) TO service_role;
