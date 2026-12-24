import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole, isSuperAdminRole } from '../../types/api';
import {
  getAccountStatusMessage,
  resolveEffectiveAccountStatus,
} from '../../utils/portalAuth';

function FullPageLoader({ message = 'Checking your session...' }: { message?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" aria-hidden="true" />
      <p className="text-sm font-medium text-[#64748B]">{message}</p>
    </div>
  );
}

function BlockedSessionRedirect({
  to,
  status,
}: {
  to: string;
  status: 'pending_verification' | 'rejected' | 'suspended' | 'deleted';
}) {
  const { signOut, setAccountBlockNotice } = useAuth();

  useEffect(() => {
    setAccountBlockNotice({
      status,
      message: getAccountStatusMessage(status),
    });
    void signOut();
  }, [setAccountBlockNotice, signOut, status]);

  return <Navigate to={to} replace />;
}

/**
 * Redirects already-authenticated approved users away from guest-only auth pages
 * (/login, /register) directly to their role-specific portal.
 * Accounts awaiting approval are routed to /pending-approval.
 */
export function GuestRoute({ children }: { children: ReactNode }) {
  const { user, session, profile, profileError, isLoading, isPasswordRecovery } =
    useAuth();

  if (isLoading) {
    return <FullPageLoader />;
  }

  if (session && !isPasswordRecovery) {
    if (!profile && !profileError) {
      return <FullPageLoader message="Verifying your account..." />;
    }

    if (profile) {
      const status = resolveEffectiveAccountStatus(
        profile,
        Boolean(user?.email_confirmed_at),
      );
      if (status === 'pending_approval') {
        return <Navigate to="/pending-approval" replace />;
      }
      if (status === 'approved') {
        const target = isAdminRole(profile.role) ? '/admin' : '/dashboard';
        return <Navigate to={target} replace />;
      }
    }
  }

  return <>{children}</>;
}

/**
 * Strictly protects student portal routes (/dashboard, /learn, /profile).
 * - Unauthenticated visitors are sent to /login.
 * - Pending-approval accounts are sent to /pending-approval.
 * - Unverified, rejected, or suspended accounts are signed out and redirected to /login.
 * - Admin / Super Admin accounts are redirected cleanly to /admin.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, session, profile, profileError, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <FullPageLoader />;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!profile && !profileError) {
    return <FullPageLoader message="Verifying student access..." />;
  }

  if (profile) {
    const status = resolveEffectiveAccountStatus(
      profile,
      Boolean(user?.email_confirmed_at),
    );
    if (status === 'pending_approval') {
      return <Navigate to="/pending-approval" replace />;
    }
    if (status !== 'approved') {
      return <BlockedSessionRedirect to="/login" status={status} />;
    }
    if (isAdminRole(profile.role)) {
      return <Navigate to="/admin" replace />;
    }
  }

  return <>{children}</>;
}

/**
 * Strictly protects administrator routes (/admin/*).
 * - Unauthenticated visitors are sent to /admin/login.
 * - Pending-approval accounts are sent to /pending-approval.
 * - Unverified, rejected, or suspended accounts are signed out and sent to /admin/login.
 * - Student accounts are redirected cleanly to /dashboard.
 */
export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, session, profile, profileError, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <FullPageLoader message="Verifying administrator permissions..." />;
  }

  if (!session) {
    return (
      <Navigate
        to="/admin/login"
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  if (!profile && !profileError) {
    return <FullPageLoader message="Loading account permissions..." />;
  }

  if (profile) {
    const status = resolveEffectiveAccountStatus(
      profile,
      Boolean(user?.email_confirmed_at),
    );
    if (status === 'pending_approval') {
      return <Navigate to="/pending-approval" replace />;
    }
    if (status !== 'approved') {
      return <BlockedSessionRedirect to="/admin/login" status={status} />;
    }
  }

  if (!profile || !isAdminRole(profile.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

/**
 * Restricts Super Admin-only pages (such as Account Approval Management)
 * exclusively to approved `super_admin` accounts. Ordinary admins are
 * redirected back to `/admin`.
 */
export function SuperAdminRoute({ children }: { children: ReactNode }) {
  const { profile, isLoading } = useAuth();

  if (isLoading || !profile) {
    return <FullPageLoader message="Verifying Super Admin permissions..." />;
  }

  if (!isSuperAdminRole(profile.role)) {
    return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
}
