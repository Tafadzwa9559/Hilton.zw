import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Button } from '../../components/ui/Button';
import { StatusAlert } from '../../components/common/StateBanner';
import { useAuth } from '../../context/AuthContext';
import {
  AccountStatusError,
  PortalRoleMismatchError,
} from '../../utils/portalAuth';
import { validateEmail } from '../../utils/validation';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function LoginPage() {
  useDocumentTitle('Student Login');
  const navigate = useNavigate();
  const location = useLocation();
  const {
    signIn,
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
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [redirectHintPath, setRedirectHintPath] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showResetForm, setShowResetForm] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [isSendingReset, setIsSendingReset] = useState(false);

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
      await signIn(email, password, 'student');
      const safeTarget =
        redirectFrom &&
        redirectFrom !== '/login' &&
        redirectFrom !== '/register' &&
        !redirectFrom.startsWith('/admin')
          ? redirectFrom
          : '/dashboard';
      navigate(safeTarget, { replace: true });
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
            : 'Invalid email or password. Please try again.',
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
        `If an account exists for ${email.trim()}, a password reset link has been sent.`,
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

  return (
    <div className="py-8 sm:py-14 lg:py-16">
      <Container>
        <div className="mx-auto w-full max-w-md space-y-5 sm:space-y-6">
          <div className="text-center space-y-2">
            <h1 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              Student Login
            </h1>
            <p className="text-sm text-[#64748B]">
              Sign in to continue your Hilton.zw Forex trading course.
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
              message="Your session has expired. Please sign in again to continue."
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

          <Card padding="lg" className="space-y-5">
            {submitError && (
              <div className="space-y-2">
                <StatusAlert tone="error" message={submitError} />
                {redirectHintPath && (
                  <p className="text-center text-xs text-[#64748B]">
                    <Link
                      to={redirectHintPath}
                      className="font-semibold text-[#2563EB] hover:text-[#1E40AF] underline underline-offset-2"
                    >
                      Go to Admin Console Login →
                    </Link>
                  </p>
                )}
              </div>
            )}
            {resetMessage && <StatusAlert tone="success" message={resetMessage} />}

            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
              <Input
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.co.zw"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                  if (submitError) setSubmitError(null);
                }}
                error={errors.email}
                leftIcon={<Mail className="h-4 w-4" />}
                required
              />

              <PasswordInput
                label="Password"
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errors.password) {
                    setErrors((prev) => ({ ...prev, password: undefined }));
                  }
                  if (submitError) setSubmitError(null);
                }}
                error={errors.password}
                required
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[#64748B] select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  Remember me
                </label>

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
                    Enter your email address above and click below to receive a
                    Supabase password reset link.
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

              <div className="pt-2">
                <Button
                  type="submit"
                  fullWidth
                  size="md"
                  isLoading={isSubmitting}
                >
                  Login
                </Button>
              </div>
            </form>
          </Card>

          <div className="space-y-2 text-center text-sm text-[#64748B]">
            <p>
              New to Hilton.zw?{' '}
              <Link
                to="/register"
                className="font-semibold text-[#2563EB] hover:text-[#1E40AF] transition-colors"
              >
                Start Learning
              </Link>
            </p>
            <p className="text-xs">
              Administrator?{' '}
              <Link
                to="/admin/login"
                className="font-medium text-[#10243A] hover:text-[#2563EB] transition-colors"
              >
                Sign in to Admin Console
              </Link>
            </p>
          </div>
        </div>
      </Container>
    </div>
  );
}
