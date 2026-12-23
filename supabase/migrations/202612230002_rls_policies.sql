-- Hilton.zw — Row Level Security Policies (Idempotent)
-- Migration: 202612230002_rls_policies.sql
--
-- Enables RLS on all 7 application tables and creates non-recursive helper
-- functions and strict least-privilege policies without duplicate errors.

-- ---------------------------------------------------------------------------
-- Non-recursive authorization helper functions (SECURITY DEFINER)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_student_access_lesson(
  p_student_id UUID,
  p_lesson_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lessons l
    INNER JOIN public.courses c
      ON c.id = l.course_id
    INNER JOIN public.enrollments e
      ON e.course_id = c.id
     AND e.student_id = p_student_id
     AND e.status IN ('active', 'completed')
    WHERE l.id = p_lesson_id
      AND l.published = TRUE
      AND c.published = TRUE
      AND NOT EXISTS (
        SELECT 1
        FROM public.lessons prev
        LEFT JOIN public.lesson_progress lp
          ON lp.lesson_id = prev.id
         AND lp.student_id = p_student_id
        WHERE prev.course_id = l.course_id
          AND prev.published = TRUE
          AND prev.sequence_number < l.sequence_number
          AND COALESCE(lp.completed, FALSE) = FALSE
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_student_access_lesson(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_student_access_lesson(UUID, UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enable Row Level Security on every application table
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_access ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 1. profiles policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_update_own_student ON public.profiles;
CREATE POLICY profiles_update_own_student
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = 'student');

DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. courses policies
-- ---------------------------------------------------------------------------
-- Public visitors and students can view published courses; admins can view all.
DROP POLICY IF EXISTS courses_select_published_or_admin ON public.courses;
CREATE POLICY courses_select_published_or_admin
  ON public.courses
  FOR SELECT
  TO anon, authenticated
  USING (published = TRUE OR public.is_admin());

DROP POLICY IF EXISTS courses_manage_admin ON public.courses;
CREATE POLICY courses_manage_admin
  ON public.courses
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. lessons policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS lessons_select_authorized_or_admin ON public.lessons;
CREATE POLICY lessons_select_authorized_or_admin
  ON public.lessons
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.can_student_access_lesson(auth.uid(), id)
  );

DROP POLICY IF EXISTS lessons_manage_admin ON public.lessons;
CREATE POLICY lessons_manage_admin
  ON public.lessons
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. enrollments policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS enrollments_select_own_or_admin ON public.enrollments;
CREATE POLICY enrollments_select_own_or_admin
  ON public.enrollments
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS enrollments_manage_admin ON public.enrollments;
CREATE POLICY enrollments_manage_admin
  ON public.enrollments
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. lesson_progress policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS lesson_progress_select_own_or_admin ON public.lesson_progress;
CREATE POLICY lesson_progress_select_own_or_admin
  ON public.lesson_progress
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS lesson_progress_select_admin_manage ON public.lesson_progress;
CREATE POLICY lesson_progress_select_admin_manage
  ON public.lesson_progress
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 6. video_sessions policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS video_sessions_select_own_or_admin ON public.video_sessions;
CREATE POLICY video_sessions_select_own_or_admin
  ON public.video_sessions
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS video_sessions_manage_admin ON public.video_sessions;
CREATE POLICY video_sessions_manage_admin
  ON public.video_sessions
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 7. telegram_access policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS telegram_access_select_own_or_admin ON public.telegram_access;
CREATE POLICY telegram_access_select_own_or_admin
  ON public.telegram_access
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS telegram_access_manage_admin ON public.telegram_access;
CREATE POLICY telegram_access_manage_admin
  ON public.telegram_access
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
