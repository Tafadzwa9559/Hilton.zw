-- Hilton.zw — Mux Private Video Infrastructure & Course Modules
-- Migration: 202612230007_mux_private_video.sql
--
-- Non-destructive migration:
--   1. Creates public.modules for organizing course lessons into modules.
--   2. Extends public.lessons with Mux upload/asset/signed playback metadata and module_id.
--   3. Extends public.lesson_progress with last_position_seconds for exact playback resume.
--   4. Creates public.mux_webhook_events for idempotent webhook processing.
--   5. Configures strict Row Level Security policies on all new tables.
--
-- Does NOT drop existing tables or delete any existing rows.

-- ---------------------------------------------------------------------------
-- 1. modules (optional grouping of lessons within a course)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  description TEXT NOT NULL DEFAULT '',
  sequence_number INTEGER NOT NULL CHECK (sequence_number > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT modules_course_sequence_unique UNIQUE (course_id, sequence_number)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS modules_course_sequence_idx
  ON public.modules (course_id, sequence_number);

DROP TRIGGER IF EXISTS modules_set_updated_at ON public.modules;
CREATE TRIGGER modules_set_updated_at
  BEFORE UPDATE ON public.modules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS modules_select_published_or_admin ON public.modules;
CREATE POLICY modules_select_published_or_admin
  ON public.modules
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.courses c
      WHERE c.id = modules.course_id
        AND c.published = TRUE
    )
  );

DROP POLICY IF EXISTS modules_manage_admin ON public.modules;
CREATE POLICY modules_manage_admin
  ON public.modules
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. Extend public.lessons for Mux Private Video & Module Assignment
-- ---------------------------------------------------------------------------
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS module_id UUID REFERENCES public.modules(id) ON DELETE SET NULL;

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS mux_upload_id TEXT;

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS mux_asset_id TEXT;

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS mux_playback_id TEXT;

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS video_status TEXT NOT NULL DEFAULT 'none';

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS video_error_message TEXT;

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS video_aspect_ratio TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'lessons_video_status_check'
      AND conrelid = 'public.lessons'::regclass
  ) THEN
    ALTER TABLE public.lessons
      ADD CONSTRAINT lessons_video_status_check
      CHECK (video_status IN ('none', 'waiting_upload', 'uploading', 'processing', 'ready', 'errored'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS lessons_module_id_idx
  ON public.lessons (module_id)
  WHERE module_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS lessons_mux_upload_id_unique_idx
  ON public.lessons (mux_upload_id)
  WHERE mux_upload_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS lessons_mux_asset_id_unique_idx
  ON public.lessons (mux_asset_id)
  WHERE mux_asset_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS lessons_mux_playback_id_idx
  ON public.lessons (mux_playback_id)
  WHERE mux_playback_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Extend public.lesson_progress with last_position_seconds for resume
-- ---------------------------------------------------------------------------
ALTER TABLE public.lesson_progress
  ADD COLUMN IF NOT EXISTS last_position_seconds INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'lesson_progress_last_position_non_negative'
      AND conrelid = 'public.lesson_progress'::regclass
  ) THEN
    ALTER TABLE public.lesson_progress
      ADD CONSTRAINT lesson_progress_last_position_non_negative
      CHECK (last_position_seconds >= 0);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 4. mux_webhook_events (idempotency & audit log — service_role only)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mux_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  mux_asset_id TEXT,
  mux_upload_id TEXT,
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS mux_webhook_events_processed_at_idx
  ON public.mux_webhook_events (processed_at DESC);

ALTER TABLE public.mux_webhook_events ENABLE ROW LEVEL SECURITY;

-- Explicitly deny client access; only backend service_role bypasses RLS here.
DROP POLICY IF EXISTS mux_webhook_events_admin_read ON public.mux_webhook_events;
CREATE POLICY mux_webhook_events_admin_read
  ON public.mux_webhook_events
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());
