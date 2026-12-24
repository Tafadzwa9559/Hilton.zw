import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Button, ButtonLink } from '../../components/ui/Button';
import { InitAdminPasscodeDialog } from '../../components/auth/InitAdminPasscodeDialog';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import {
  setupApi,
  type ApiSuperAdminCreated,
  type ApiSuperAdminSetupStatus,
} from '../../services/api';
import {
  validateEmail,
  validateFullName,
  validatePhone,
} from '../../utils/validation';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

function validateStrongAdminPassword(password: string): string | null {
  if (!password || password.length < 12) {
    return 'Super Admin password must be at least 12 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Include at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Include at least one number.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Include at least one special character (e.g. !@#$%).';
  }
  return null;
}

export function SuperAdminSetupPage() {
  useDocumentTitle('One-Time Super Admin Setup');
  const location = useLocation();
  const navigate = useNavigate();

  const initialVerified = Boolean(
    (location.state as { passcodeVerified?: boolean } | null)?.passcodeVerified,
  );
  const [passcodeVerified, setPasscodeVerified] = useState<boolean>(initialVerified);
  const [showPasscodeDialog, setShowPasscodeDialog] = useState<boolean>(false);

  const [status, setStatus] = useState<ApiSuperAdminSetupStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [setupSecret, setSetupSecret] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdAdmin, setCreatedAdmin] = useState<ApiSuperAdminCreated | null>(
    null,
  );

  const checkStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const result = await setupApi.getSuperAdminStatus();
      setStatus(result);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the Hilton.zw backend Worker.',
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const validate = (): boolean => {
    const next: Record<string, string | undefined> = {};

    if (!setupSecret.trim() || setupSecret.trim().length < 24) {
      next.setupSecret =
        'Enter the server SUPER_ADMIN_SETUP_SECRET (minimum 24 characters).';
    }

    const nameErr = validateFullName(fullName);
    if (nameErr) next.fullName = nameErr;

    const emailErr = validateEmail(email);
    if (emailErr) next.email = emailErr;

    if (phone.trim()) {
      const phoneErr = validatePhone(phone);
      if (phoneErr) next.phone = phoneErr;
    }

    const pwErr = validateStrongAdminPassword(password);
    if (pwErr) next.password = pwErr;

    if (!confirmPassword) {
      next.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      next.confirmPassword = 'Passwords do not match.';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await setupApi.initializeSuperAdmin(setupSecret, {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone_number: phone.trim() || null,
        password,
      });
      setCreatedAdmin(result);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to initialize Super Admin account.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="py-8 sm:py-14 lg:py-16">
      <Container>
        <div className="mx-auto w-full max-w-lg space-y-5 sm:space-y-6">
          <div className="text-center space-y-2">
            <span
              className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]"
              aria-hidden="true"
            >
              <ShieldCheck className="h-6 w-6" />
            </span>
            <h1 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              One-Time Super Admin Setup
            </h1>
            <p className="text-sm text-[#64748B]">
              Create the permanent Hilton.zw Super Administrator securely via the
              server-side Worker endpoint.
            </p>
          </div>

          {statusLoading ? (
            <LoadingPanel message="Checking Super Admin initialization status..." />
          ) : statusError ? (
            <div className="space-y-4">
              <ErrorState
                title="Backend setup server not reachable"
                message={`${statusError} Start the Cloudflare Worker locally (cd backend && npm run dev) with SUPABASE_URL, SUPABASE_SECRET_KEY, and SUPER_ADMIN_SETUP_SECRET set in backend/.dev.vars.`}
                onRetry={() => void checkStatus()}
              />
            </div>
          ) : createdAdmin ? (
            <Card padding="lg" className="space-y-5 text-center">
              <span
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-[#16A34A]"
                aria-hidden="true"
              >
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-[#10243A]">
                  Super Admin Account Created
                </h2>
                <p className="text-sm text-[#64748B] break-words">
                  <span className="font-medium text-[#0F172A]">
                    {createdAdmin.full_name}
                  </span>{' '}
                  (<span className="break-all">{createdAdmin.email}</span>) now
                  holds the permanent{' '}
                  <span className="font-medium text-[#10243A]">super_admin</span>{' '}
                  role.
                </p>
              </div>
              <StatusAlert tone="info" message={createdAdmin.next_step} />
              <ButtonLink to="/admin/login" fullWidth>
                Sign In to Admin Console
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </ButtonLink>
            </Card>
          ) : status?.super_admin_exists ? (
            <Card padding="lg" className="space-y-5 text-center">
              <span
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]"
                aria-hidden="true"
              >
                <Lock className="h-6 w-6" />
              </span>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-[#10243A]">
                  Super Admin Already Initialized
                </h2>
                <p className="text-sm text-[#64748B]">
                  A Super Administrator account already exists for Hilton.zw.
                  One-time initialization is permanently locked to prevent
                  duplicate administrator accounts.
                </p>
              </div>
              <ButtonLink to="/admin/login" fullWidth>
                Go to Admin Login
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </ButtonLink>
            </Card>
          ) : !passcodeVerified ? (
            <Card padding="lg" className="space-y-5 text-center">
              <span
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#2563EB]"
                aria-hidden="true"
              >
                <Lock className="h-6 w-6" />
              </span>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-[#10243A]">
                  Initialization Passcode Required
                </h2>
                <p className="text-sm text-[#64748B]">
                  Enter the initialization passcode to continue to the one-time
                  Super Admin setup screen.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
                  onClick={() => navigate('/admin/login')}
                >
                  Back to Admin Login
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  fullWidth
                  onClick={() => setShowPasscodeDialog(true)}
                >
                  <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Enter Passcode
                </Button>
              </div>
            </Card>
          ) : !status?.setup_enabled ? (
            <Card padding="lg" className="space-y-4">
              <StatusAlert
                tone="info"
                message="Super Admin setup is currently disabled on the server. Set SUPER_ADMIN_SETUP_SECRET (at least 24 characters) in backend/.dev.vars (or Cloudflare Worker secrets) and restart the backend Worker, then refresh."
              />
              <Button
                variant="outline"
                fullWidth
                onClick={() => void checkStatus()}
              >
                Re-check Setup Status
              </Button>
            </Card>
          ) : (
            <Card padding="lg">
              <form
                onSubmit={(e) => void handleSubmit(e)}
                noValidate
                className="space-y-4"
              >
                {submitError && (
                  <StatusAlert tone="error" message={submitError} />
                )}

                <PasswordInput
                  label="One-time setup secret"
                  name="setupSecret"
                  autoComplete="off"
                  placeholder="Matches backend SUPER_ADMIN_SETUP_SECRET"
                  value={setupSecret}
                  onChange={(e) => {
                    setSetupSecret(e.target.value);
                    if (errors.setupSecret) {
                      setErrors((prev) => ({ ...prev, setupSecret: undefined }));
                    }
                  }}
                  error={errors.setupSecret}
                  hint="Sent only in the X-Setup-Secret header to the server. Never stored in the browser."
                  required
                />

                <Input
                  label="Full name"
                  name="fullName"
                  autoComplete="name"
                  placeholder="e.g. Mordecai Bandira"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (errors.fullName) {
                      setErrors((prev) => ({ ...prev, fullName: undefined }));
                    }
                  }}
                  error={errors.fullName}
                  leftIcon={<User className="h-4 w-4" />}
                  required
                />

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
                  }}
                  error={errors.email}
                  leftIcon={<Mail className="h-4 w-4" />}
                  required
                />

                <Input
                  label="Phone number (optional)"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+263 77 123 4567"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errors.phone) {
                      setErrors((prev) => ({ ...prev, phone: undefined }));
                    }
                  }}
                  error={errors.phone}
                  leftIcon={<Phone className="h-4 w-4" />}
                />

                <PasswordInput
                  label="Strong password"
                  name="password"
                  autoComplete="new-password"
                  placeholder="Minimum 12 characters"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) {
                      setErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  error={errors.password}
                  hint="At least 12 characters with uppercase, lowercase, number, and special symbol."
                  required
                />

                <PasswordInput
                  label="Confirm password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errors.confirmPassword) {
                      setErrors((prev) => ({
                        ...prev,
                        confirmPassword: undefined,
                      }));
                    }
                  }}
                  error={errors.confirmPassword}
                  required
                />

                <div className="pt-2">
                  <Button
                    type="submit"
                    fullWidth
                    size="md"
                    isLoading={isSubmitting}
                  >
                    <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Create Super Admin Account
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <p className="text-center text-sm text-[#64748B]">
            Already initialized?{' '}
            <Link
              to="/admin/login"
              className="font-semibold text-[#2563EB] hover:text-[#1E40AF] transition-colors"
            >
              Sign in to Admin Console
            </Link>
          </p>
        </div>
      </Container>

      <InitAdminPasscodeDialog
        open={showPasscodeDialog}
        onClose={() => setShowPasscodeDialog(false)}
        onVerified={() => {
          setShowPasscodeDialog(false);
          setPasscodeVerified(true);
        }}
      />
    </div>
  );
}
