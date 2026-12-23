import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Container } from '../../components/layout/Container';
import { Card } from '../../components/ui/Card';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Button, ButtonLink } from '../../components/ui/Button';
import { StatusAlert } from '../../components/common/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { isAdminRole } from '../../types/api';
import { validatePassword } from '../../utils/validation';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function ResetPasswordPage() {
  useDocumentTitle('Reset Password');
  const navigate = useNavigate();
  const { session, isLoading, updatePassword, profile } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { newPassword?: string; confirmPassword?: string } = {};

    const passwordError = validatePassword(newPassword);
    if (passwordError) nextErrors.newPassword = passwordError;

    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Please confirm your new password.';
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await updatePassword(newPassword);
      setIsSuccess(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to update password. Please request a fresh reset link.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const destination = isAdminRole(profile?.role) ? '/admin' : '/dashboard';

  return (
    <div className="py-8 sm:py-14 lg:py-16">
      <Container>
        <div className="mx-auto w-full max-w-md space-y-5 sm:space-y-6">
          <div className="text-center space-y-2">
            <h1 className="text-xl xs:text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A]">
              Set a new password
            </h1>
            <p className="text-sm text-[#64748B]">
              Choose a strong password for your Hilton.zw account.
            </p>
          </div>

          <Card padding="lg" className="space-y-5">
            {isSuccess ? (
              <div className="space-y-5 text-center py-2">
                <span
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-[#16A34A]"
                  aria-hidden="true"
                >
                  <CheckCircle2 className="h-6 w-6" />
                </span>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-[#10243A]">
                    Password updated
                  </h2>
                  <p className="text-sm text-[#64748B]">
                    Your password has been updated securely. You can now continue
                    to your dashboard.
                  </p>
                </div>
                <Button
                  fullWidth
                  onClick={() => navigate(destination, { replace: true })}
                >
                  Continue to Dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ) : !isLoading && !session ? (
              <div className="space-y-4">
                <StatusAlert
                  tone="info"
                  message="This password reset link is invalid or has expired. Please request a new reset email from the login page."
                />
                <ButtonLink to="/login" fullWidth>
                  Back to Student Login
                </ButtonLink>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleSubmit(e)}
                noValidate
                className="space-y-4"
              >
                {submitError && <StatusAlert tone="error" message={submitError} />}

                <PasswordInput
                  label="New password"
                  name="newPassword"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (errors.newPassword)
                      setErrors((prev) => ({ ...prev, newPassword: undefined }));
                  }}
                  error={errors.newPassword}
                  hint="Use 8 or more characters."
                  required
                />

                <PasswordInput
                  label="Confirm new password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errors.confirmPassword)
                      setErrors((prev) => ({
                        ...prev,
                        confirmPassword: undefined,
                      }));
                  }}
                  error={errors.confirmPassword}
                  required
                />

                <div className="pt-2">
                  <Button
                    type="submit"
                    fullWidth
                    size="md"
                    isLoading={isSubmitting || isLoading}
                  >
                    Update Password
                  </Button>
                </div>
              </form>
            )}
          </Card>

          <p className="text-center text-sm text-[#64748B]">
            Remembered your password?{' '}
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
