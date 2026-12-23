-- Hilton.zw — Supabase Secret API Key Compatibility Guard
-- Migration: 202612230005_supabase_secret_key_compat.sql
--
-- Updates prevent_profile_role_escalation() so privileged backend updates using
-- either Supabase's modern Secret API Key (sb_secret_..., which runs under DB
-- role 'service_role') or legacy service_role JWTs are allowed cleanly, while
-- continuing to block all student/authenticated role-escalation attempts.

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
