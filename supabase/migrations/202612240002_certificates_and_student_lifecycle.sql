-- Hilton.zw — Certificates & Student Deletion Audit Lifecycle
-- Migration: 202612240002_certificates_and_student_lifecycle.sql
--
-- Non-destructive migration:
--   1. Extends public.profiles account_status constraint to support soft deletion
--      ('deleted') and adds deleted_at / deleted_by columns.
--   2. Extends public.account_approval_logs status checks to permit 'deleted'.
--   3. Strengthens prevent_profile_role_escalation() to guard deleted_at/deleted_by.
--   4. Creates public.student_deletion_logs (immutable audit log preserved even
--      after permanent student deletion).
--   5. Creates public.certificates with UNIQUE (student_id, course_id) and
--      UNIQUE (certificate_code), strict RLS, and updated_at trigger.
--
-- Does NOT drop tables, delete existing users/courses/lessons, or alter Mux assets.

-- ---------------------------------------------------------------------------
-- 1. Soft deletion columns & status support on public.profiles
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_account_status_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_account_status_check
  CHECK (
    account_status IN (
      'pending_verification',
      'pending_approval',
      'approved',
      'rejected',
      'suspended',
      'deleted'
    )
  );

-- Allow 'deleted' inside public.account_approval_logs status check constraints
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.account_approval_logs'::regclass
      AND contype = 'c'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.account_approval_logs DROP CONSTRAINT IF EXISTS %I',
      v_con.conname
    );
  END LOOP;
END $$;

ALTER TABLE public.account_approval_logs
  ADD CONSTRAINT account_approval_logs_previous_status_check
  CHECK (
    previous_status IN (
      'pending_verification',
      'pending_approval',
      'approved',
      'rejected',
      'suspended',
      'deleted'
    )
  );

ALTER TABLE public.account_approval_logs
  ADD CONSTRAINT account_approval_logs_new_status_check
  CHECK (
    new_status IN (
      'pending_verification',
      'pending_approval',
      'approved',
      'rejected',
      'suspended',
      'deleted'
    )
  );

-- Strengthen tamper-protection trigger to include deleted_at & deleted_by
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
       OR NEW.status_reason IS DISTINCT FROM OLD.status_reason
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
       OR NEW.deleted_by IS DISTINCT FROM OLD.deleted_by THEN
      RAISE EXCEPTION 'Account approval and lifecycle fields cannot be modified directly by clients'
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
-- 2. Immutable student deletion audit log (survives permanent deletion)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_deletion_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deleted_user_id UUID NOT NULL,
  deleted_user_email TEXT NOT NULL,
  deleted_user_name TEXT NOT NULL DEFAULT '',
  deleted_user_role TEXT NOT NULL DEFAULT 'student',
  deletion_mode TEXT NOT NULL CHECK (deletion_mode IN ('soft', 'permanent')),
  actor_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS student_deletion_logs_created_at_idx
  ON public.student_deletion_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS student_deletion_logs_deleted_user_idx
  ON public.student_deletion_logs (deleted_user_id, created_at DESC);

ALTER TABLE public.student_deletion_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS student_deletion_logs_admin_read ON public.student_deletion_logs;
CREATE POLICY student_deletion_logs_admin_read
  ON public.student_deletion_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. Authoritative course completion certificates
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_code TEXT NOT NULL UNIQUE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE SET NULL,
  student_full_name TEXT NOT NULL,
  course_title TEXT NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  issuing_authority TEXT NOT NULL DEFAULT 'Hilton.zw Forex Trading Academy',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revocation_reason TEXT,
  pdf_storage_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT certificates_unique_student_course UNIQUE (student_id, course_id)
);

CREATE INDEX IF NOT EXISTS certificates_student_idx
  ON public.certificates (student_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS certificates_course_idx
  ON public.certificates (course_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS certificates_code_idx
  ON public.certificates (certificate_code);

DROP TRIGGER IF EXISTS set_certificates_updated_at ON public.certificates;
CREATE TRIGGER set_certificates_updated_at
  BEFORE UPDATE ON public.certificates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;

-- Approved students can view only their own active certificates
DROP POLICY IF EXISTS certificates_student_read_own ON public.certificates;
CREATE POLICY certificates_student_read_own
  ON public.certificates
  FOR SELECT
  TO authenticated
  USING (
    student_id = auth.uid()
    AND status = 'active'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.account_status = 'approved'
        AND p.email_verified = TRUE
    )
  );

-- Authorized administrators can view all certificates
DROP POLICY IF EXISTS certificates_admin_read_all ON public.certificates;
CREATE POLICY certificates_admin_read_all
  ON public.certificates
  FOR SELECT
  TO authenticated
  USING (public.is_admin());
