import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole } from '../../types/api';

function FullPageLoader({ message = 'Checking your session...' }: { message?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" aria-hidden="true" />
      <p className="text-sm font-medium text-[#64748B]">{message}</p>
    </div>
  );
}

/**
 * Redirects already-authenticated users away from guest-only auth pages
 * (/login, /register) directly to their appropriate dashboard.
 */
export function GuestRoute({ children }: { children: ReactNode }) {
  const { session, profile, isLoading, isPasswordRecovery } = useAuth();

  if (isLoading) {
    return <FullPageLoader />;
  }

  if (session && !isPasswordRecovery) {
    const target = isAdminRole(profile?.role) ? '/admin' : '/dashboard';
    return <Navigate to={target} replace />;
  }

  return <>{children}</>;
}

/**
 * Protects student/authenticated routes. Redirects unauthenticated visitors to
 * /login while preserving the originally requested path.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <FullPageLoader />;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

/**
 * Protects administrator routes. Requires both an active Supabase session and
 * profile.role === 'admin'. Students are redirected cleanly to /dashboard.
 */
export function AdminRoute({ children }: { children: ReactNode }) {
  const { session, profile, profileError, isLoading } = useAuth();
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

  if (!profile || !isAdminRole(profile.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
