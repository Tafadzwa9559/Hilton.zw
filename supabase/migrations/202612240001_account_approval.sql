-- Hilton.zw — Mandatory Super Admin Account Approval & Audit Log
-- Migration: 202612240001_account_approval.sql
--
-- Non-destructive migration:
--   1. Adds account_status, email_verified, email_verified_at, approved_by,
--      approved_at, status_updated_at, and status_reason to public.profiles.
--   2. Safely backfills existing accounts WITHOUT deleting or suspending them:
--      - Existing super_admin and admin accounts -> 'approved' + email_verified = TRUE.
--      - Existing email-verified students -> 'approved' so active users keep access.
--      - Existing unconfirmed accounts -> 'pending_verification'.
--   3. Updates signup trigger & adds email-verification trigger so EVERY NEW user
--      transitions pending_verification -> pending_approval (never auto-approved).
--   4. Strengthens prevent_profile_role_escalation() to block client manipulation
--      of account_status, email_verified, approved_by, and approved_at.
--   5. Strengthens is_admin(), is_super_admin(), and can_student_access_lesson()
--      so RLS also enforces account_status = 'approved'.
--   6. Creates public.account_approval_logs with strict RLS (Super Admin read only).
--
-- Does NOT drop any tables or delete any existing user/course/video data.

-- ---------------------------------------------------------------------------
-- 1. Extend public.profiles with approval lifecycle columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'pending_verification';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS status_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_account_status_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_account_status_check
      CHECK (
        account_status IN (
          'pending_verification',
          'pending_approval',
          'approved',
          'rejected',
          'suspended'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS profiles_account_status_idx
  ON public.profiles (account_status, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Safe backfill for EXISTING accounts (preserves Super Admin & active users)
-- ---------------------------------------------------------------------------
-- Existing admins & super_admins stay approved and active.
UPDATE public.profiles p
SET
  email_verified = TRUE,
  email_verified_at = COALESCE(p.email_verified_at, u.email_confirmed_at, NOW()),
  account_status = 'approved',
  approved_at = COALESCE(p.approved_at, NOW()),
  status_updated_at = NOW()
FROM auth.users u
WHERE p.id = u.id
  AND p.role IN ('admin', 'super_admin')
  AND p.account_status = 'pending_verification';

-- Existing email-verified student accounts retain access (approved) on migration.
UPDATE public.profiles p
SET
  email_verified = TRUE,
  email_verified_at = COALESCE(p.email_verified_at, u.email_confirmed_at),
  account_status = 'approved',
  approved_at = COALESCE(p.approved_at, NOW()),
  status_updated_at = NOW()
FROM auth.users u
WHERE p.id = u.id
  AND p.role = 'student'
  AND u.email_confirmed_at IS NOT NULL
  AND p.account_status = 'pending_verification';

-- ---------------------------------------------------------------------------
-- 3. Strengthen tamper-protection trigger on public.profiles
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_privileged BOOLEAN;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile ID cannot be modified' USING ERRCODE = '42501';
  END IF;

  v_is_privileged :=
    current_setting('request.jwt.claim.role', true) = 'service_role'
    OR current_user IN ('postgres', 'supabase_admin', 'service_role');

  IF NOT v_is_privileged THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Role changes require administrative privileges' USING ERRCODE = '42501';
    END IF;

    IF NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
       OR NEW.email_verified_at IS DISTINCT FROM OLD.email_verified_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.status_reason IS DISTINCT FROM OLD.status_reason THEN
      RAISE EXCEPTION 'Account approval fields cannot be modified directly by clients'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
    NEW.status_updated_at = NOW();
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Registration & email-verification triggers (never auto-approve new users)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_verified BOOLEAN;
BEGIN
  v_verified := NEW.email_confirmed_at IS NOT NULL;

  INSERT INTO public.profiles (
    id,
    full_name,
    email,
    phone_number,
    role,
    email_verified,
    email_verified_at,
    account_status,
    status_updated_at
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''), ''),
    COALESCE(NEW.email, ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'phone_number'), ''),
    'student',
    v_verified,
    NEW.email_confirmed_at,
    CASE WHEN v_verified THEN 'pending_approval' ELSE 'pending_verification' END,
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Automatically move pending_verification -> pending_approval when Supabase Auth confirms email.
CREATE OR REPLACE FUNCTION public.handle_auth_user_email_verified()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL THEN
    UPDATE public.profiles
    SET
      email_verified = TRUE,
      email_verified_at = NEW.email_confirmed_at,
      account_status = CASE
        WHEN account_status = 'pending_verification' THEN 'pending_approval'
        ELSE account_status
      END,
      status_updated_at = NOW()
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_verified ON auth.users;
CREATE TRIGGER on_auth_user_email_verified
  AFTER UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_auth_user_email_verified();

-- ---------------------------------------------------------------------------
-- 5. Strengthen RLS helper functions to enforce approved + verified accounts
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
      AND role IN ('admin', 'super_admin')
      AND account_status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_super_admin()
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
      AND role = 'super_admin'
      AND account_status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated, service_role;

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
    FROM public.profiles p
    INNER JOIN public.lessons l
      ON l.id = p_lesson_id
    INNER JOIN public.courses c
      ON c.id = l.course_id
    INNER JOIN public.enrollments e
      ON e.course_id = c.id
     AND e.student_id = p_student_id
     AND e.status IN ('active', 'completed')
    WHERE p.id = p_student_id
      AND p.role = 'student'
      AND p.account_status = 'approved'
      AND p.email_verified = TRUE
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
-- 6. account_approval_logs (immutable audit log of Super Admin approval actions)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_approval_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  previous_status TEXT NOT NULL CHECK (
    previous_status IN (
      'pending_verification',
      'pending_approval',
      'approved',
      'rejected',
      'suspended'
    )
  ),
  new_status TEXT NOT NULL CHECK (
    new_status IN (
      'pending_verification',
      'pending_approval',
      'approved',
      'rejected',
      'suspended'
    )
  ),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS account_approval_logs_target_idx
  ON public.account_approval_logs (target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS account_approval_logs_created_at_idx
  ON public.account_approval_logs (created_at DESC);

ALTER TABLE public.account_approval_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_approval_logs_super_admin_read ON public.account_approval_logs;
CREATE POLICY account_approval_logs_super_admin_read
  ON public.account_approval_logs
  FOR SELECT
  TO authenticated
  USING (public.is_super_admin());
