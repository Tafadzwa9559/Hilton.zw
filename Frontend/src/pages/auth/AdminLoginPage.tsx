import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, Mail, ShieldCheck } from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Button, ButtonLink } from '../../components/ui/Button';
import { StatusAlert } from '../../components/common/StateBanner';
import { InitAdminPasscodeDialog } from '../../components/auth/InitAdminPasscodeDialog';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole } from '../../types/api';
import {
  AccountStatusError,
  isAccountApproved,
  PortalRoleMismatchError,
} from '../../utils/portalAuth';
import { validateEmail } from '../../utils/validation';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function AdminLoginPage() {
  useDocumentTitle('Admin Console Login');
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    session,
    profile,
    isLoading,
    signIn,
    signOut,
    requestPasswordReset,
    isConfigured,
    sessionExpired,
    clearSessionExpired,
    accountBlockNotice,
    clearAccountBlockNotice,
  } = useAuth();

  const redirectFrom =
    (location.state as { from?: string } | null)?.from ?? null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [redirectHintPath, setRedirectHintPath] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showResetForm, setShowResetForm] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [showInitDialog, setShowInitDialog] = useState(false);

  // Already signed in as an approved admin -> go straight to Admin Console.
  if (
    !isLoading &&
    session &&
    isAdminRole(profile?.role) &&
    isAccountApproved(profile, Boolean(user?.email_confirmed_at))
  ) {
    const target =
      redirectFrom &&
      redirectFrom.startsWith('/admin') &&
      redirectFrom !== '/admin/login'
        ? redirectFrom
        : '/admin';
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { email?: string; password?: string } = {};

    const emailError = validateEmail(email);
    if (emailError) nextErrors.email = emailError;

    if (!password) {
      nextErrors.password = 'Password is required.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    setSubmitError(null);
    setRedirectHintPath(null);
    clearSessionExpired();
    clearAccountBlockNotice();

    try {
      await signIn(email, password, 'admin');

      const target =
        redirectFrom &&
        redirectFrom.startsWith('/admin') &&
        redirectFrom !== '/admin/login'
          ? redirectFrom
          : '/admin';
      navigate(target, { replace: true });
    } catch (err) {
      if (err instanceof PortalRoleMismatchError) {
        setSubmitError(err.message);
        setRedirectHintPath(err.redirectPath);
      } else if (err instanceof AccountStatusError) {
        if (err.accountStatus === 'pending_approval') {
          navigate('/pending-approval', { replace: true });
          return;
        }
        setSubmitError(err.message);
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'Invalid administrator credentials. Please try again.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    const emailError = validateEmail(email);
    if (emailError) {
      setErrors((prev) => ({ ...prev, email: emailError }));
      return;
    }

    setIsSendingReset(true);
    setSubmitError(null);
    setResetMessage(null);

    try {
      await requestPasswordReset(email);
      setResetMessage(
        `If an administrator account exists for ${email.trim()}, a password reset link has been sent.`,
      );
      setShowResetForm(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to send password reset email right now.',
      );
    } finally {
      setIsSendingReset(false);
    }
  };

  const isSignedInAsStudent = Boolean(
    !isLoading && session && !isAdminRole(profile?.role),
  );

  return (
    <div className="py-8 sm:py-14 lg:py-16">
      <Container>
        <div className="mx-auto w-full max-w-md space-y-5 sm:space-y-6">
          <div className="text-center space-y-2">
            <span
              className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#10243A] text-white"
              aria-hidden="true"
            >
              <ShieldCheck className="h-6 w-6" />
            </span>
            <h1 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              Admin Console Login
            </h1>
            <p className="text-sm text-[#64748B]">
              Restricted sign-in for authorized Hilton.zw administrators only.
            </p>
          </div>

          {!isConfigured && (
            <StatusAlert
              tone="info"
              message="Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Frontend/.env.local to sign in with Supabase Auth."
            />
          )}

          {sessionExpired && (
            <StatusAlert
              tone="info"
              message="Your administrator session has expired. Please sign in again."
            />
          )}

          {accountBlockNotice && !submitError && (
            <StatusAlert
              tone={
                accountBlockNotice.status === 'pending_verification'
                  ? 'info'
                  : 'error'
              }
              message={accountBlockNotice.message}
            />
          )}

          <Card padding="lg" className="space-y-5 border-[#CBD5E1]">
            {isSignedInAsStudent ? (
              <div className="space-y-4">
                <StatusAlert
                  tone="info"
                  message="You are currently signed in with a student account. Student accounts cannot access the Admin Console. Sign out first to sign in with an administrator account."
                />
                <div className="flex flex-col gap-2.5">
                  <Button
                    variant="primary"
                    fullWidth
                    onClick={() => void signOut()}
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Sign Out &amp; Switch to Admin Login
                  </Button>
                  <ButtonLink to="/dashboard" variant="outline" fullWidth>
                    Return to Student Dashboard
                  </ButtonLink>
                </div>
              </div>
            ) : (
              <>
                {submitError && (
                  <div className="space-y-2">
                    <StatusAlert tone="error" message={submitError} />
                    {redirectHintPath && (
                      <p className="text-center text-xs text-[#64748B]">
                        <Link
                          to={redirectHintPath}
                          className="font-semibold text-[#2563EB] hover:text-[#1E40AF] underline underline-offset-2"
                        >
                          Go to Student Login →
                        </Link>
                      </p>
                    )}
                  </div>
                )}
                {resetMessage && (
                  <StatusAlert tone="success" message={resetMessage} />
                )}

                <form
                  onSubmit={(e) => void handleSubmit(e)}
                  noValidate
                  className="space-y-4"
                >
                  <Input
                    label="Administrator email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="admin@hilton.zw"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errors.email) {
                        setErrors((prev) => ({ ...prev, email: undefined }));
                      }
                      if (submitError) {
                        setSubmitError(null);
                        setRedirectHintPath(null);
                      }
                    }}
                    error={errors.email}
                    leftIcon={<Mail className="h-4 w-4" />}
                    required
                  />

                  <PasswordInput
                    label="Password"
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter administrator password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errors.password) {
                        setErrors((prev) => ({ ...prev, password: undefined }));
                      }
                      if (submitError) {
                        setSubmitError(null);
                        setRedirectHintPath(null);
                      }
                    }}
                    error={errors.password}
                    required
                  />

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowResetForm((prev) => !prev)}
                      className="inline-flex min-h-[44px] items-center text-sm font-medium text-[#2563EB] hover:text-[#1E40AF] transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>

                  {showResetForm && (
                    <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-3.5 space-y-2.5 text-xs text-[#1E40AF]">
                      <p>
                        Enter your administrator email above and click below to
                        receive a Supabase password reset link.
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        isLoading={isSendingReset}
                        onClick={() => void handlePasswordReset()}
                      >
                        Send Password Reset Email
                      </Button>
                    </div>
                  )}

                  <div className="pt-1">
                    <Button
                      type="submit"
                      fullWidth
                      size="md"
                      isLoading={isSubmitting}
                    >
                      <ShieldCheck
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      Sign In to Admin Console
                    </Button>
                  </div>
                </form>
              </>
            )}
          </Card>

          <div className="space-y-3 text-center text-sm text-[#64748B]">
            <div className="flex flex-col items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowInitDialog(true)}
              >
                <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Initialize Admin
              </Button>
            </div>
            <p>
              Looking for student courses?{' '}
              <Link
                to="/login"
                className="font-medium text-[#10243A] hover:text-[#2563EB] transition-colors"
              >
                Go to Student Login
              </Link>
            </p>
          </div>
        </div>
      </Container>

      <InitAdminPasscodeDialog
        open={showInitDialog}
        onClose={() => setShowInitDialog(false)}
        onVerified={() => {
          setShowInitDialog(false);
          navigate('/setup/super-admin', {
            state: { passcodeVerified: true },
          });
        }}
      />
    </div>
  );
}
