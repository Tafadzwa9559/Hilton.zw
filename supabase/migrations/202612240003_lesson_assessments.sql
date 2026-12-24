-- Hilton.zw — Compulsory 10-Question Lesson Assessments & Automatic Video Duration
-- Migration: 202612240003_lesson_assessments.sql
--
-- Non-destructive migration:
--   1. Relaxes public.lessons.duration_seconds to >= 0 (DEFAULT 0) so video duration
--      is automatically populated from uploaded Mux video metadata rather than entered manually.
--   2. Extends public.lesson_progress with video_completed / video_completed_at and
--      assessment_passed / assessment_passed_at, safely backfilling existing progress so
--      already-completed lessons remain completed without breaking existing students.
--   3. Creates public.assessment_settings (Super Admin-controlled global pass mark & rules).
--   4. Creates public.lesson_assessments, public.assessment_questions,
--      public.assessment_options (strict admin-only RLS so students can never query
--      correct answers or explanations directly from Supabase).
--   5. Creates public.student_assessment_attempts & public.student_assessment_answers
--      with strict ownership RLS.
--
-- Does NOT drop existing tables, delete existing students, or modify Mux assets.

-- ---------------------------------------------------------------------------
-- 1. Allow lessons.duration_seconds = 0 before Mux video processing completes
-- ---------------------------------------------------------------------------
ALTER TABLE public.lessons
  ALTER COLUMN duration_seconds SET DEFAULT 0;

DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.lessons'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%duration_seconds%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS %I',
      v_con.conname
    );
  END LOOP;
END $$;

ALTER TABLE public.lessons
  ADD CONSTRAINT lessons_duration_seconds_non_negative
  CHECK (duration_seconds >= 0);

-- ---------------------------------------------------------------------------
-- 2. Extend public.lesson_progress for two-stage completion (Video + Assessment)
-- ---------------------------------------------------------------------------
ALTER TABLE public.lesson_progress
  ADD COLUMN IF NOT EXISTS video_completed BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.lesson_progress
  ADD COLUMN IF NOT EXISTS video_completed_at TIMESTAMPTZ;

ALTER TABLE public.lesson_progress
  ADD COLUMN IF NOT EXISTS assessment_passed BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.lesson_progress
  ADD COLUMN IF NOT EXISTS assessment_passed_at TIMESTAMPTZ;

-- Safely preserve all previously completed lessons for existing students
UPDATE public.lesson_progress
SET
  video_completed = TRUE,
  video_completed_at = COALESCE(video_completed_at, completed_at, last_watched_at, NOW()),
  assessment_passed = TRUE,
  assessment_passed_at = COALESCE(assessment_passed_at, completed_at, NOW())
WHERE completed = TRUE
  AND (video_completed = FALSE OR assessment_passed = FALSE);

-- Preserve in-progress students who already watched >= 90% so they can go directly to assessment
UPDATE public.lesson_progress
SET
  video_completed = TRUE,
  video_completed_at = COALESCE(video_completed_at, last_watched_at, NOW())
WHERE completed = FALSE
  AND progress_percentage >= 90
  AND video_completed = FALSE;

-- ---------------------------------------------------------------------------
-- 3. Global assessment settings (singleton row managed by Super Admin)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assessment_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  default_pass_percentage INTEGER NOT NULL DEFAULT 70
    CHECK (default_pass_percentage >= 1 AND default_pass_percentage <= 100),
  required_question_count INTEGER NOT NULL DEFAULT 10
    CHECK (required_question_count = 10),
  required_video_completion_percent INTEGER NOT NULL DEFAULT 90
    CHECK (required_video_completion_percent >= 1 AND required_video_completion_percent <= 100),
  allow_unlimited_attempts BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.assessment_settings (
  id,
  default_pass_percentage,
  required_question_count,
  required_video_completion_percent,
  allow_unlimited_attempts
)
VALUES (1, 70, 10, 90, TRUE)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.assessment_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS assessment_settings_read_authenticated ON public.assessment_settings;
CREATE POLICY assessment_settings_read_authenticated
  ON public.assessment_settings
  FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS assessment_settings_super_admin_write ON public.assessment_settings;
CREATE POLICY assessment_settings_super_admin_write
  ON public.assessment_settings
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 4. Lesson assessments (1 per lesson)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lesson_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL UNIQUE REFERENCES public.lessons(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  instructions TEXT NOT NULL DEFAULT 'Answer all 10 multiple-choice questions carefully. You must meet the required pass mark to unlock the next lesson.',
  pass_percentage INTEGER
    CHECK (pass_percentage IS NULL OR (pass_percentage >= 1 AND pass_percentage <= 100)),
  published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS lesson_assessments_lesson_idx
  ON public.lesson_assessments (lesson_id);

DROP TRIGGER IF EXISTS lesson_assessments_set_updated_at ON public.lesson_assessments;
CREATE TRIGGER lesson_assessments_set_updated_at
  BEFORE UPDATE ON public.lesson_assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.lesson_assessments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_assessments_admin_all ON public.lesson_assessments;
CREATE POLICY lesson_assessments_admin_all
  ON public.lesson_assessments
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS lesson_assessments_student_read_published ON public.lesson_assessments;
CREATE POLICY lesson_assessments_student_read_published
  ON public.lesson_assessments
  FOR SELECT
  TO authenticated
  USING (
    published = TRUE
    AND public.can_student_access_lesson(auth.uid(), lesson_id)
  );

-- ---------------------------------------------------------------------------
-- 5. Assessment questions (admin-only direct RLS; students access via Worker API)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assessment_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID NOT NULL REFERENCES public.lesson_assessments(id) ON DELETE CASCADE,
  question_number INTEGER NOT NULL CHECK (question_number >= 1 AND question_number <= 10),
  question_text TEXT NOT NULL CHECK (char_length(trim(question_text)) > 0),
  explanation TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT assessment_questions_unique_number UNIQUE (assessment_id, question_number)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS assessment_questions_assessment_idx
  ON public.assessment_questions (assessment_id, question_number);

DROP TRIGGER IF EXISTS assessment_questions_set_updated_at ON public.assessment_questions;
CREATE TRIGGER assessment_questions_set_updated_at
  BEFORE UPDATE ON public.assessment_questions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.assessment_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS assessment_questions_admin_all ON public.assessment_questions;
CREATE POLICY assessment_questions_admin_all
  ON public.assessment_questions
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 6. Assessment options (exactly 4 options A-D, at most 1 correct; admin-only RLS)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assessment_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.assessment_questions(id) ON DELETE CASCADE,
  option_label TEXT NOT NULL CHECK (option_label IN ('A', 'B', 'C', 'D')),
  option_text TEXT NOT NULL CHECK (char_length(trim(option_text)) > 0),
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT assessment_options_unique_label UNIQUE (question_id, option_label)
);

CREATE UNIQUE INDEX IF NOT EXISTS assessment_options_one_correct_per_question_idx
  ON public.assessment_options (question_id)
  WHERE is_correct = TRUE;

CREATE INDEX IF NOT EXISTS assessment_options_question_idx
  ON public.assessment_options (question_id, option_label);

ALTER TABLE public.assessment_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS assessment_options_admin_all ON public.assessment_options;
CREATE POLICY assessment_options_admin_all
  ON public.assessment_options
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 7. Student assessment attempts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_assessment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  assessment_id UUID NOT NULL REFERENCES public.lesson_assessments(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted')),
  total_questions INTEGER NOT NULL DEFAULT 10 CHECK (total_questions > 0),
  correct_answers INTEGER NOT NULL DEFAULT 0 CHECK (correct_answers >= 0),
  incorrect_answers INTEGER NOT NULL DEFAULT 0 CHECK (incorrect_answers >= 0),
  score_percentage NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (score_percentage >= 0 AND score_percentage <= 100),
  required_pass_percentage INTEGER NOT NULL DEFAULT 70 CHECK (required_pass_percentage >= 1 AND required_pass_percentage <= 100),
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  CONSTRAINT student_assessment_attempts_unique_num UNIQUE (student_id, assessment_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS student_assessment_attempts_student_lesson_idx
  ON public.student_assessment_attempts (student_id, lesson_id, started_at DESC);

CREATE INDEX IF NOT EXISTS student_assessment_attempts_assessment_idx
  ON public.student_assessment_attempts (assessment_id, submitted_at DESC);

ALTER TABLE public.student_assessment_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS student_assessment_attempts_student_read ON public.student_assessment_attempts;
CREATE POLICY student_assessment_attempts_student_read
  ON public.student_assessment_attempts
  FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    AND status = 'submitted'
  );

DROP POLICY IF EXISTS student_assessment_attempts_admin_read ON public.student_assessment_attempts;
CREATE POLICY student_assessment_attempts_admin_read
  ON public.student_assessment_attempts
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 8. Student assessment answers (per-question record for grading & review)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_assessment_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.student_assessment_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.assessment_questions(id) ON DELETE CASCADE,
  selected_option_id UUID NOT NULL REFERENCES public.assessment_options(id) ON DELETE RESTRICT,
  is_correct BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT student_assessment_answers_unique_question UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS student_assessment_answers_attempt_idx
  ON public.student_assessment_answers (attempt_id);

CREATE INDEX IF NOT EXISTS student_assessment_answers_question_idx
  ON public.student_assessment_answers (question_id);

ALTER TABLE public.student_assessment_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS student_assessment_answers_student_read ON public.student_assessment_answers;
CREATE POLICY student_assessment_answers_student_read
  ON public.student_assessment_answers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.student_assessment_attempts a
      WHERE a.id = student_assessment_answers.attempt_id
        AND a.student_id = auth.uid()
        AND a.status = 'submitted'
    )
  );

DROP POLICY IF EXISTS student_assessment_answers_admin_read ON public.student_assessment_answers;
CREATE POLICY student_assessment_answers_admin_read
  ON public.student_assessment_answers
  FOR SELECT
  TO authenticated
  USING (public.is_admin());
