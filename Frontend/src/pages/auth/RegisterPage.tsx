import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Mail, Phone, User } from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Button, ButtonLink } from '../../components/ui/Button';
import { StatusAlert } from '../../components/common/StateBanner';
import { useAuth } from '../../context/AuthContext';
import {
  validateEmail,
  validateFullName,
  validatePassword,
  validatePhone,
} from '../../utils/validation';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

interface RegisterFormValues {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}

export function RegisterPage() {
  useDocumentTitle('Create Student Account');
  const navigate = useNavigate();
  const { signUp, isConfigured } = useAuth();

  const [values, setValues] = useState<RegisterFormValues>({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof RegisterFormValues, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  const updateField = (field: keyof RegisterFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (submitError) setSubmitError(null);
  };

  const validate = (): boolean => {
    const nextErrors: Partial<Record<keyof RegisterFormValues, string>> = {};

    const nameError = validateFullName(values.fullName);
    if (nameError) nextErrors.fullName = nameError;

    const emailError = validateEmail(values.email);
    if (emailError) nextErrors.email = emailError;

    const phoneError = validatePhone(values.phone);
    if (phoneError) nextErrors.phone = phoneError;

    const passwordError = validatePassword(values.password);
    if (passwordError) nextErrors.password = passwordError;

    if (!values.confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your password.';
    } else if (values.confirmPassword !== values.password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await signUp({
        fullName: values.fullName,
        email: values.email,
        phoneNumber: values.phone,
        password: values.password,
      });

      if (result.requiresEmailConfirmation) {
        setConfirmationEmail(values.email.trim());
        return;
      }

      // Email verification alone never grants platform access; new accounts
      // must still be reviewed and approved by a Super Admin.
      navigate('/pending-approval', { replace: true });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to complete registration. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="py-8 sm:py-14 lg:py-16">
      <Container>
        <div className="mx-auto w-full max-w-md space-y-5 sm:space-y-6">
          <div className="text-center space-y-2">
            <h1 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              Create your student account
            </h1>
            <p className="text-sm text-[#64748B]">
              Register for Hilton.zw to access structured Forex trading lessons
              and track your progress.
            </p>
          </div>

          {!isConfigured && (
            <StatusAlert
              tone="info"
              message="Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Frontend/.env.local to enable live account registration."
            />
          )}

          <Card padding="lg">
            {confirmationEmail ? (
              <div className="space-y-5 text-center py-2">
                <span
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-[#16A34A]"
                  aria-hidden="true"
                >
                  <CheckCircle2 className="h-6 w-6" />
                </span>

                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-[#10243A]">
                    Verify your email address
                  </h2>
                  <p className="text-sm leading-relaxed text-[#64748B]">
                    We have sent a verification link to{' '}
                    <span className="font-medium text-[#0F172A] break-all">
                      {confirmationEmail}
                    </span>
                    . Please verify your email address first. After verification,
                    your account will enter review and await Super Admin approval
                    before platform access is enabled.
                  </p>
                </div>

                <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-left text-xs text-[#1E40AF] space-y-1">
                  <p className="font-semibold">Two-step activation required:</p>
                  <p>1. Confirm your email address using the link we sent.</p>
                  <p>2. Wait for a Super Admin to approve your account.</p>
                </div>

                <div className="space-y-2.5 pt-2">
                  <ButtonLink to="/login" fullWidth>
                    Continue to Student Login
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </ButtonLink>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
                {submitError && <StatusAlert tone="error" message={submitError} />}

                <Input
                  label="Full name"
                  name="fullName"
                  autoComplete="name"
                  placeholder="e.g. Tendai Moyo"
                  value={values.fullName}
                  onChange={(e) => updateField('fullName', e.target.value)}
                  error={errors.fullName}
                  leftIcon={<User className="h-4 w-4" />}
                  required
                />

                <Input
                  label="Email address"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.co.zw"
                  value={values.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  error={errors.email}
                  leftIcon={<Mail className="h-4 w-4" />}
                  required
                />

                <Input
                  label="Phone number"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+263 77 123 4567"
                  value={values.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  error={errors.phone}
                  leftIcon={<Phone className="h-4 w-4" />}
                  required
                />

                <PasswordInput
                  label="Password"
                  name="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={values.password}
                  onChange={(e) => updateField('password', e.target.value)}
                  error={errors.password}
                  hint="Use 8 or more characters."
                  required
                />

                <PasswordInput
                  label="Confirm password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={values.confirmPassword}
                  onChange={(e) => updateField('confirmPassword', e.target.value)}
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
                    Create Account
                  </Button>
                </div>

                <p className="text-center text-xs text-[#64748B]">
                  Educational platform only — Hilton.zw does not offer brokerage or
                  investment management services.
                </p>
              </form>
            )}
          </Card>

          <p className="text-center text-sm text-[#64748B]">
            Already registered?{' '}
            <Link
              to="/login"
              className="font-semibold text-[#2563EB] hover:text-[#1E40AF] transition-colors"
            >
              Student Login
            </Link>
          </p>
        </div>
      </Container>
    </div>
  );
}
