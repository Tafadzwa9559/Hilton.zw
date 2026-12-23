import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  LogOut,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { validateFullName, validatePhone } from '../../utils/validation';
import { formatDate } from '../../utils/format';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function StudentProfilePage() {
  useDocumentTitle('Student Profile');
  const navigate = useNavigate();
  const {
    profile,
    profileError,
    isLoading,
    isProfileLoading,
    refreshProfile,
    updateOwnProfile,
    signOut,
  } = useAuth();

  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [errors, setErrors] = useState<{ fullName?: string; phoneNumber?: string }>(
    {},
  );
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const startEditing = () => {
    if (!profile) return;
    setFullName(profile.full_name);
    setPhoneNumber(profile.phone_number ?? '');
    setErrors({});
    setFeedback(null);
    setIsEditing(true);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { fullName?: string; phoneNumber?: string } = {};

    const nameError = validateFullName(fullName);
    if (nameError) nextErrors.fullName = nameError;

    if (phoneNumber.trim().length > 0) {
      const phoneError = validatePhone(phoneNumber);
      if (phoneError) nextErrors.phoneNumber = phoneError;
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSaving(true);
    setFeedback(null);

    try {
      await updateOwnProfile({
        full_name: fullName.trim(),
        phone_number: phoneNumber.trim() || null,
      });
      setIsEditing(false);
      setFeedback({
        tone: 'success',
        text: 'Your profile has been updated in Supabase.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to update your profile. Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  if (isLoading || isProfileLoading) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Account" title="Student Profile" />
        <LoadingPanel message="Loading your profile..." />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Account" title="Student Profile" />
        <ErrorState
          title="Could not load profile"
          message={
            profileError ||
            'Your account profile could not be retrieved from the profiles table.'
          }
          onRetry={() => void refreshProfile()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Student Profile"
        description="Review your personal details and manage your Hilton.zw Forex education account."
        actions={
          !isEditing ? (
            <Button
              variant="outline"
              size="sm"
              onClick={startEditing}
              className="w-full sm:w-auto"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit Profile
            </Button>
          ) : null
        }
      />

      {feedback && <StatusAlert tone={feedback.tone} message={feedback.text} />}

      {/* Profile Header Card */}
      <Card padding="lg">
        <div className="flex flex-col gap-4 sm:gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <StudentAvatar
              name={profile.full_name || profile.email}
              size="lg"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-semibold text-[#10243A] break-words sm:truncate">
                  {profile.full_name || 'Student'}
                </h2>
                <Badge tone="success">Active</Badge>
              </div>
              <p className="text-xs xs:text-sm text-[#64748B] break-all sm:truncate">
                {profile.email}
              </p>
              <p className="text-xs text-[#64748B] capitalize">
                Role: {profile.role}
              </p>
            </div>
          </div>

          <Button
            variant="danger"
            size="sm"
            onClick={() => void handleLogout()}
            className="w-full sm:w-auto shrink-0"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Log Out
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Personal Information / Edit Form */}
        <Card padding="lg" className="lg:col-span-7 space-y-5">
          <h2 className="text-base font-semibold text-[#10243A]">
            {isEditing ? 'Edit Personal Information' : 'Personal Information'}
          </h2>

          {isEditing ? (
            <form
              onSubmit={(e) => void handleSave(e)}
              noValidate
              className="space-y-4"
            >
              <Input
                label="Full name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (errors.fullName)
                    setErrors((prev) => ({ ...prev, fullName: undefined }));
                }}
                error={errors.fullName}
                leftIcon={<User className="h-4 w-4" />}
                required
              />

              <Input
                label="Email address"
                value={profile.email}
                disabled
                hint="Email address is managed through your login credentials."
                leftIcon={<Mail className="h-4 w-4" />}
              />

              <Input
                label="Phone number"
                type="tel"
                placeholder="+263 77 000 0000"
                value={phoneNumber}
                onChange={(e) => {
                  setPhoneNumber(e.target.value);
                  if (errors.phoneNumber)
                    setErrors((prev) => ({ ...prev, phoneNumber: undefined }));
                }}
                error={errors.phoneNumber}
                leftIcon={<Phone className="h-4 w-4" />}
              />

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsEditing(false);
                    setErrors({});
                  }}
                  className="w-full sm:w-auto"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSaving}
                  className="w-full sm:w-auto"
                >
                  Save Changes
                </Button>
              </div>
            </form>
          ) : (
            <dl className="divide-y divide-[#E2E8F0] text-sm">
              <div className="py-3 first:pt-0 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-[#64748B] flex items-center gap-2">
                  <User className="h-4 w-4" aria-hidden="true" />
                  Full name
                </dt>
                <dd className="font-medium text-[#0F172A]">
                  {profile.full_name || '—'}
                </dd>
              </div>
              <div className="py-3 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-[#64748B] flex items-center gap-2">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  Email address
                </dt>
                <dd className="font-medium text-[#0F172A] break-all">
                  {profile.email}
                </dd>
              </div>
              <div className="py-3 last:pb-0 flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-[#64748B] flex items-center gap-2">
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  Phone number
                </dt>
                <dd className="font-medium text-[#0F172A]">
                  {profile.phone_number || 'Not provided'}
                </dd>
              </div>
            </dl>
          )}
        </Card>

        {/* Account Information */}
        <Card padding="lg" className="lg:col-span-5 space-y-5">
          <h2 className="text-base font-semibold text-[#10243A]">
            Account Information
          </h2>

          <dl className="divide-y divide-[#E2E8F0] text-sm">
            <div className="py-3 first:pt-0 flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[#64748B] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                Account role
              </dt>
              <dd>
                <Badge tone="primary" className="capitalize">
                  {profile.role}
                </Badge>
              </dd>
            </div>
            <div className="py-3 flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[#64748B] flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                Member since
              </dt>
              <dd className="font-medium text-[#0F172A]">
                {formatDate(profile.created_at)}
              </dd>
            </div>
            <div className="py-3 last:pb-0 flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[#64748B] flex items-center gap-2">
                <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                Last updated
              </dt>
              <dd className="font-medium text-[#0F172A]">
                {formatDate(profile.updated_at)}
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
