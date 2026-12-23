-- Hilton.zw — One-Time Super Admin Role & Single-Super-Admin Guard
-- Migration: 202612230006_super_admin_role.sql
--
-- Non-destructive migration:
--   1. Extends public.profiles.role to support 'student', 'admin', and 'super_admin'.
--   2. Enforces at the PostgreSQL level that AT MOST ONE 'super_admin' can exist.
--   3. Updates public.is_admin() so both 'admin' and 'super_admin' pass RLS checks.
--   4. Adds public.is_super_admin() helper.
--   5. Keeps public signups hardcoded to 'student' and blocks client role escalation.
--
-- Does NOT delete or overwrite any existing rows.

-- 1. Update role check constraint safely to allow 'super_admin'
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('student', 'admin', 'super_admin'));

-- 2. Database-level guarantee: ONLY ONE super_admin account can ever exist
CREATE UNIQUE INDEX IF NOT EXISTS profiles_single_super_admin_idx
  ON public.profiles ((role))
  WHERE role = 'super_admin';

-- 3. Non-recursive RLS helper: grants admin permissions to both 'admin' and 'super_admin'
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
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- 4. Non-recursive RLS helper: checks specifically for the single 'super_admin'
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
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated, service_role;

-- 5. Re-verify signup trigger ALWAYS assigns 'student' role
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
