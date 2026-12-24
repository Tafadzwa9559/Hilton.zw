import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { Button, ButtonLink } from '../../components/ui/Button';
import { StatusAlert } from '../../components/common/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole } from '../../types/api';
import {
  getAccountStatusMessage,
  resolveEffectiveAccountStatus,
} from '../../utils/portalAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function PendingApprovalPage() {
  useDocumentTitle('Account Awaiting Approval');
  const navigate = useNavigate();
  const { user, session, profile, isLoading, refreshProfile, signOut } = useAuth();

  const [isChecking, setIsChecking] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const effectiveStatus = profile
    ? resolveEffectiveAccountStatus(profile, Boolean(user?.email_confirmed_at))
    : 'pending_approval';

  // If the account has been approved by a Super Admin, send them straight to their portal.
  if (!isLoading && session && profile && effectiveStatus === 'approved') {
    const target = isAdminRole(profile.role) ? '/admin' : '/dashboard';
    return <Navigate to={target} replace />;
  }

  const handleCheckStatus = async () => {
    setIsChecking(true);
    setStatusFeedback(null);
    try {
      const latest = await refreshProfile();
      if (!latest) {
        setStatusFeedback(
          'Unable to check approval status right now. Please try again shortly.',
        );
        return;
      }

      const nextStatus = resolveEffectiveAccountStatus(
        latest,
        Boolean(user?.email_confirmed_at),
      );
      if (nextStatus === 'approved') {
        const target = isAdminRole(latest.role) ? '/admin' : '/dashboard';
        navigate(target, { replace: true });
        return;
      }

      setStatusFeedback(getAccountStatusMessage(nextStatus));
    } finally {
      setIsChecking(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const isRejectedOrSuspended =
    effectiveStatus === 'rejected' || effectiveStatus === 'suspended';
  const isUnverified = effectiveStatus === 'pending_verification';

  return (
    <div className="py-8 sm:py-14 lg:py-16">
      <Container>
        <div className="mx-auto w-full max-w-lg space-y-6">
          <Card padding="lg" className="space-y-6">
            <div className="text-center space-y-3">
              <span
                className={`mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl ${
                  isRejectedOrSuspended
                    ? 'bg-red-50 text-red-600'
                    : isUnverified
                      ? 'bg-amber-50 text-amber-600'
                      : 'bg-[#EFF6FF] text-[#2563EB]'
                }`}
                aria-hidden="true"
              >
                {isRejectedOrSuspended ? (
                  <ShieldAlert className="h-7 w-7" />
                ) : isUnverified ? (
                  <MailCheck className="h-7 w-7" />
                ) : (
                  <Clock className="h-7 w-7" />
                )}
              </span>

              <div className="space-y-1.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#10243A]">
                  {effectiveStatus === 'rejected'
                    ? 'Registration Not Approved'
                    : effectiveStatus === 'suspended'
                      ? 'Account Suspended'
                      : isUnverified
                        ? 'Verify Your Email Address'
                        : 'Awaiting Super Admin Approval'}
                </h1>
                <p className="text-sm leading-relaxed text-[#64748B]">
                  {getAccountStatusMessage(effectiveStatus)}
                </p>
              </div>
            </div>

            {statusFeedback && (
              <StatusAlert
                tone={isRejectedOrSuspended ? 'error' : 'info'}
                message={statusFeedback}
              />
            )}

            {profile && (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wider text-[#64748B]">
                    Account
                  </span>
                  <span className="text-xs font-medium text-[#10243A] capitalize">
                    {profile.role.replace('_', ' ')}
                  </span>
                </div>
                {profile.full_name && (
                  <p className="font-semibold text-[#10243A]">
                    {profile.full_name}
                  </p>
                )}
                <p className="text-xs text-[#64748B] break-all">
                  {profile.email}
                </p>
              </div>
            )}

            {!isRejectedOrSuspended && (
              <ol className="space-y-2.5 text-sm" aria-label="Account verification progress">
                <li className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
                  <CheckCircle2
                    className="h-4 w-4 text-[#16A34A] shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-[#0F172A]">
                      1. Account registered
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Your Hilton.zw account details have been submitted.
                    </p>
                  </div>
                </li>

                <li className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
                  {isUnverified ? (
                    <Clock
                      className="h-4 w-4 text-amber-600 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="h-4 w-4 text-[#16A34A] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium text-[#0F172A]">
                      2. Email verification
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {isUnverified
                        ? 'Check your inbox and click the verification link.'
                        : 'Your email address has been verified.'}
                    </p>
                  </div>
                </li>

                <li className="flex items-center gap-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF]/60 px-3.5 py-2.5">
                  <ShieldCheck
                    className="h-4 w-4 text-[#2563EB] shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-[#10243A]">
                      3. Super Admin approval
                    </p>
                    <p className="text-xs text-[#64748B]">
                      A Super Admin must review and approve your registration before platform access is unlocked.
                    </p>
                  </div>
                </li>
              </ol>
            )}

            <div className="flex flex-col gap-2.5 pt-1">
              {session && !isRejectedOrSuspended && (
                <Button
                  type="button"
                  fullWidth
                  isLoading={isChecking}
                  onClick={() => void handleCheckStatus()}
                >
                  <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Check Approval Status
                </Button>
              )}

              {session ? (
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Sign Out
                </Button>
              ) : (
                <ButtonLink to="/login" variant="outline" fullWidth>
                  Return to Student Login
                </ButtonLink>
              )}
            </div>
          </Card>
        </div>
      </Container>
    </div>
  );
}
