import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  GraduationCap,
  Lock,
  Mail,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  User,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { CourseCard } from '../../components/common/CourseCard';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { CertificatePreviewModal } from '../../components/certificates/CertificatePreviewModal';
import { FOREX_MEDIA } from '../../assets';
import { useAuth } from '../../context/AuthContext';
import { certificateApi, courseApi, telegramApi } from '../../services/api';
import { ApiClientError } from '../../lib/apiClient';
import type {
  ApiCertificate,
  ApiCourse,
  ApiCourseProgressSummary,
  ApiStudentLesson,
  ApiTelegramAccess,
} from '../../types/api';
import {
  buildPersonalizedGreeting,
  calculateProgress,
  formatDate,
} from '../../utils/format';
import { triggerBlobDownload } from '../../utils/download';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function StudentDashboardPage() {
  useDocumentTitle('Student Dashboard');
  const {
    profile,
    user,
    isLoading: isAuthLoading,
    isProfileLoading,
  } = useAuth();

  const [course, setCourse] = useState<ApiCourse | null>(null);
  const [progress, setProgress] = useState<ApiCourseProgressSummary | null>(null);
  const [lessons, setLessons] = useState<ApiStudentLesson[]>([]);
  const [telegram, setTelegram] = useState<ApiTelegramAccess | null>(null);
  const [certificates, setCertificates] = useState<ApiCertificate[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [telegramMessage, setTelegramMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [previewCert, setPreviewCert] = useState<ApiCertificate | null>(null);
  const [downloadingCertId, setDownloadingCertId] = useState<string | null>(null);
  const [isIssuingCert, setIsIssuingCert] = useState(false);
  const [certNotice, setCertNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const [courses, earnedCertificates] = await Promise.all([
        courseApi.listCourses(),
        certificateApi.listMine().catch(() => [] as ApiCertificate[]),
      ]);

      setCertificates(earnedCertificates);
      const primary = courses[0] ?? null;

      if (!primary) {
        setCourse(null);
        setProgress(null);
        setLessons([]);
        setTelegram(null);
        return;
      }

      setCourse(primary);

      const existingEnrollment = await courseApi.getEnrollment(primary.id);
      if (!existingEnrollment) {
        try {
          await courseApi.enroll(primary.id);
        } catch (enrollErr) {
          if (
            !(enrollErr instanceof ApiClientError && enrollErr.code === 'NETWORK_ERROR')
          ) {
            throw enrollErr;
          }
        }
      }

      const [progressRes, lessonsRes, telegramRes] = await Promise.all([
        courseApi.getProgress(primary.id),
        courseApi.getLessons(primary.id),
        telegramApi.getStatus(primary.id),
      ]);

      setProgress(progressRes);
      setLessons(lessonsRes);
      setTelegram(telegramRes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load your student dashboard.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleProvisionTelegram = async () => {
    if (!course) return;
    setIsProvisioning(true);
    setTelegramMessage(null);

    try {
      const updated = await telegramApi.provision(course.id);
      setTelegram(updated);
      setTelegramMessage({
        tone: 'success',
        text: 'Your private Telegram invitation link is ready.',
      });
    } catch (err) {
      setTelegramMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to generate Telegram invitation right now.',
      });
    } finally {
      setIsProvisioning(false);
    }
  };

  const handleDownloadCertificate = async (cert: ApiCertificate) => {
    setDownloadingCertId(cert.id);
    setCertNotice(null);
    try {
      const { blob, filename } = await certificateApi.downloadPdf(
        cert.id,
        cert.certificate_code,
      );
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setCertNotice({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to download your PDF certificate right now.',
      });
    } finally {
      setDownloadingCertId(null);
    }
  };

  const handleClaimCertificate = async () => {
    if (!course) return;
    setIsIssuingCert(true);
    setCertNotice(null);
    try {
      const issued = await certificateApi.issueForCourse(course.id);
      setCertificates((prev) => {
        const exists = prev.some((c) => c.id === issued.id);
        return exists ? prev : [issued, ...prev];
      });
      setCertNotice({
        tone: 'success',
        text: `Certificate ${issued.certificate_code} is ready for preview and download.`,
      });
    } catch (err) {
      setCertNotice({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to generate certificate right now.',
      });
    } finally {
      setIsIssuingCert(false);
    }
  };

  const profilePending = isAuthLoading || isProfileLoading;
  const cleanFullName =
    profile?.full_name?.trim() && !profile.full_name.includes('@')
      ? profile.full_name.trim()
      : '';
  const displayName = cleanFullName || 'Student';
  const greetingTitle = buildPersonalizedGreeting(profile?.full_name);
  const email = profile?.email || user?.email || '';

  const totalLessons = progress?.total_lessons ?? lessons.length;
  const completedLessons = progress?.completed_lessons ?? 0;
  const remainingLessons = Math.max(0, totalLessons - completedLessons);
  const progressPercent = calculateProgress(completedLessons, totalLessons);
  const nextLesson = lessons.find((l) => l.status === 'unlocked');
  const isCourseCompleted = Boolean(progress?.course_completed);
  const activeCertificates = certificates.filter((c) => c.status === 'active');
  const hasCourseCert = course
    ? activeCertificates.some((c) => c.course_id === course.id)
    : false;

  const telegramStatus = telegram?.invitation_status ?? 'locked';

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Student Dashboard"
        title={
          profilePending ? (
            <span
              className="inline-block h-8 w-44 xs:w-56 max-w-full rounded-lg bg-slate-200 animate-pulse align-middle"
              aria-label="Loading greeting"
            />
          ) : (
            greetingTitle
          )
        }
        description="Track your Forex trading curriculum, resume your latest lesson, and download earned certificates."
      />

      {/* Student Profile & Account Status Banner */}
      <Card padding="md">
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <StudentAvatar name={displayName} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {profilePending ? (
                  <span
                    className="inline-block h-5 w-36 rounded bg-slate-200 animate-pulse"
                    aria-label="Loading profile name"
                  />
                ) : (
                  <h2 className="text-base font-semibold text-[#10243A] break-words sm:truncate">
                    {displayName}
                  </h2>
                )}
                <Badge tone="success">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Approved Account
                </Badge>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-[#64748B]">
                <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="break-all sm:truncate">{email}</span>
                </span>
                {profile?.created_at && (
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Joined {formatDate(profile.created_at)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <Link
            to="/profile"
            className="inline-flex min-h-[40px] items-center text-sm font-medium text-[#2563EB] hover:text-[#1E40AF] transition-colors shrink-0"
          >
            Manage profile
          </Link>
        </div>
      </Card>

      {isLoading ? (
        <LoadingPanel message="Loading your Forex course progress and certificates..." />
      ) : error ? (
        <ErrorState
          title="Could not load dashboard"
          message={error}
          onRetry={() => void loadDashboard()}
        />
      ) : !course ? (
        <EmptyState
          title="Your course is being prepared"
          description="Your Forex trading course will appear here as soon as an administrator publishes it."
        />
      ) : (
        <>
          {/* 4-Card Learning KPI Overview */}
          <section aria-label="Learning progress summary">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {[
                {
                  label: 'Overall Progress',
                  value: `${progressPercent}%`,
                  detail: isCourseCompleted ? 'Course completed' : 'In progress',
                  icon: GraduationCap,
                  accent: 'bg-[#EFF6FF] text-[#2563EB]',
                },
                {
                  label: 'Lessons Completed',
                  value: String(completedLessons),
                  detail: `of ${totalLessons} total lessons`,
                  icon: CheckCircle2,
                  accent: 'bg-green-50 text-[#16A34A]',
                },
                {
                  label: 'Lessons Remaining',
                  value: String(remainingLessons),
                  detail:
                    remainingLessons === 0
                      ? 'All curriculum complete'
                      : 'Unlocked sequentially',
                  icon: Clock,
                  accent: 'bg-slate-100 text-[#10243A]',
                },
                {
                  label: 'Certificates Earned',
                  value: String(activeCertificates.length),
                  detail:
                    activeCertificates.length > 0
                      ? 'Verified PDF ready'
                      : 'Complete course to earn',
                  icon: Award,
                  accent: 'bg-amber-50 text-amber-700',
                },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <Card key={stat.label} padding="md" className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs sm:text-sm font-medium text-[#64748B]">
                        {stat.label}
                      </p>
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${stat.accent}`}
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                    </div>
                    <div>
                      <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A] tabular-nums">
                        {stat.value}
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {stat.detail}
                      </p>
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>

          {/* Continue Learning Course Card */}
          <section aria-labelledby="continue-learning-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="continue-learning-heading"
                className="text-base font-semibold text-[#10243A]"
              >
                {isCourseCompleted ? 'Completed Course' : 'Continue Learning'}
              </h2>
              <Badge tone={isCourseCompleted ? 'success' : 'primary'}>
                <BookOpen className="h-3 w-3" aria-hidden="true" />
                {isCourseCompleted ? 'Completed' : 'Enrolled'}
              </Badge>
            </div>

            <CourseCard
              title={course.title}
              description={course.description}
              imageUrl={course.thumbnail_url || FOREX_MEDIA.courseCover.url}
              imageFallbackUrl={FOREX_MEDIA.courseCover.fallbackUrl}
              imageAlt={FOREX_MEDIA.courseCover.alt}
              completedLessons={completedLessons}
              totalLessons={totalLessons}
              currentLessonTitle={
                isCourseCompleted
                  ? 'All lessons completed'
                  : nextLesson
                    ? `Lesson ${nextLesson.sequence_number}: ${nextLesson.title}`
                    : undefined
              }
              actionTo="/learn"
              actionLabel={
                isCourseCompleted
                  ? 'Review Course'
                  : completedLessons > 0
                    ? 'Continue Learning'
                    : 'Start First Lesson'
              }
            />
          </section>

          {/* My Certificates Section */}
          <section aria-labelledby="my-certificates-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="my-certificates-heading"
                  className="text-base font-semibold text-[#10243A]"
                >
                  My Certificates
                </h2>
                <p className="text-xs text-[#64748B]">
                  Official Hilton.zw completion credentials automatically issued after finishing all required lessons
                </p>
              </div>
              <Link
                to="/certificates"
                className="text-xs font-semibold text-[#2563EB] hover:text-[#1E40AF]"
              >
                View all certificates
              </Link>
            </div>

            {certNotice && (
              <StatusAlert tone={certNotice.tone} message={certNotice.text} />
            )}

            {activeCertificates.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {activeCertificates.map((cert) => (
                  <Card
                    key={cert.id}
                    padding="md"
                    className="flex flex-col justify-between gap-4 border-[#BFDBFE]/80 bg-white"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]"
                          aria-hidden="true"
                        >
                          <Award className="h-5 w-5" />
                        </span>
                        <Badge tone="success">Verified</Badge>
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-semibold text-[#10243A]">
                          {cert.course_title}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          Awarded to{' '}
                          <span className="font-medium text-[#0F172A]">
                            {cert.student_full_name}
                          </span>
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#F8FAFC] p-2.5 text-xs">
                        <div>
                          <p className="text-[#64748B]">Certificate ID</p>
                          <p className="mt-0.5 font-mono font-semibold text-[#1E40AF] break-all">
                            {cert.certificate_code}
                          </p>
                        </div>
                        <div>
                          <p className="text-[#64748B]">Issued Date</p>
                          <p className="mt-0.5 font-medium text-[#10243A]">
                            {formatDate(cert.issued_at)}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPreviewCert(cert)}
                        className="flex-1 sm:flex-none"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Preview
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        isLoading={downloadingCertId === cert.id}
                        onClick={() => void handleDownloadCertificate(cert)}
                        className="flex-1 sm:flex-none"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download PDF
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            ) : isCourseCompleted && !hasCourseCert ? (
              <Card padding="md" className="bg-[#EFF6FF]/60 border-[#BFDBFE]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[#10243A]">
                      Course Completed — Certificate Eligible
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      All required lessons are verified complete. Generate your official Hilton.zw PDF certificate now.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    isLoading={isIssuingCert}
                    onClick={() => void handleClaimCertificate()}
                    className="w-full sm:w-auto shrink-0"
                  >
                    <Award className="h-4 w-4" aria-hidden="true" />
                    Generate Certificate
                  </Button>
                </div>
              </Card>
            ) : (
              <Card padding="md">
                <div className="flex items-start gap-3.5">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                    aria-hidden="true"
                  >
                    <Award className="h-5 w-5" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#10243A]">
                      No certificates earned yet
                    </p>
                    <p className="text-xs leading-relaxed text-[#64748B]">
                      Complete all {totalLessons} required lessons in{' '}
                      <span className="font-medium text-[#0F172A]">
                        {course.title}
                      </span>{' '}
                      to automatically unlock your official PDF completion certificate.
                    </p>
                  </div>
                </div>
              </Card>
            )}
          </section>

          {/* Private Telegram Community Access Status */}
          <Card padding="md" className="bg-white space-y-4">
            {telegramMessage && (
              <StatusAlert
                tone={telegramMessage.tone}
                message={telegramMessage.text}
              />
            )}

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#2563EB]"
                  aria-hidden="true"
                >
                  <MessageSquare className="h-5 w-5" />
                </span>

                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-[#10243A]">
                      Private Telegram Community
                    </h2>

                    {telegramStatus === 'joined' ? (
                      <Badge tone="success">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Joined
                      </Badge>
                    ) : telegramStatus === 'issued' ? (
                      <Badge tone="primary">Invitation Ready</Badge>
                    ) : telegramStatus === 'revoked' ? (
                      <Badge tone="amber">
                        <ShieldOff className="h-3 w-3" aria-hidden="true" />
                        Revoked
                      </Badge>
                    ) : telegramStatus === 'failed' || telegramStatus === 'expired' ? (
                      <Badge tone="amber">Action Required</Badge>
                    ) : (
                      <Badge tone="neutral">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Locked
                      </Badge>
                    )}
                  </div>

                  {telegramStatus === 'joined' ? (
                    <p className="text-sm leading-relaxed text-[#64748B] max-w-xl">
                      You have joined the Hilton.zw private Telegram community
                      {telegram?.joined_at
                        ? ` on ${formatDate(telegram.joined_at)}`
                        : ''}
                      .
                    </p>
                  ) : telegramStatus === 'issued' && telegram?.invitation_link ? (
                    <div className="space-y-1">
                      <p className="text-sm leading-relaxed text-[#64748B] max-w-xl">
                        Congratulations on completing {course.title}. Use your
                        single-use invitation link below to join the private
                        Telegram channel.
                      </p>
                      {telegram.expires_at && (
                        <p className="text-xs text-[#64748B]">
                          Expires: {formatDate(telegram.expires_at)}
                        </p>
                      )}
                    </div>
                  ) : telegramStatus === 'revoked' ? (
                    <p className="text-sm leading-relaxed text-[#64748B] max-w-xl">
                      Your Telegram community access has been revoked by an
                      administrator. Contact support if you believe this is an error.
                    </p>
                  ) : isCourseCompleted ? (
                    <p className="text-sm leading-relaxed text-[#64748B] max-w-xl">
                      You have completed all lessons! Request your private
                      single-use Telegram invitation link below.
                    </p>
                  ) : (
                    <>
                      <p className="text-sm leading-relaxed text-[#64748B] max-w-xl">
                        Complete all {totalLessons} sequential lessons in{' '}
                        <span className="font-medium text-[#0F172A]">
                          {course.title}
                        </span>{' '}
                        to unlock access to the private Telegram community.
                      </p>
                      <p className="text-xs font-medium text-[#2563EB] pt-0.5">
                        {remainingLessons}{' '}
                        {remainingLessons === 1 ? 'lesson' : 'lessons'} remaining
                        to unlock
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="shrink-0 w-full sm:w-auto">
                {telegramStatus === 'issued' && telegram?.invitation_link ? (
                  <a
                    href={telegram.invitation_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E40AF] transition-colors"
                  >
                    Join Telegram Channel
                    <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                ) : isCourseCompleted &&
                  telegramStatus !== 'joined' &&
                  telegramStatus !== 'revoked' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isProvisioning}
                    onClick={() => void handleProvisionTelegram()}
                    className="w-full sm:w-auto"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    {telegramStatus === 'failed'
                      ? 'Retry Invitation'
                      : 'Get Invitation Link'}
                  </Button>
                ) : telegramStatus === 'joined' ? (
                  <Badge tone="success" className="py-1.5 px-3">
                    Member Active
                  </Badge>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled
                    className="w-full sm:w-auto"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    {telegramStatus === 'revoked'
                      ? 'Access Revoked'
                      : 'Community Locked'}
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </>
      )}

      <CertificatePreviewModal
        certificate={previewCert}
        onClose={() => setPreviewCert(null)}
        onDownload={handleDownloadCertificate}
        isDownloading={
          Boolean(previewCert) && downloadingCertId === previewCert?.id
        }
      />
    </div>
  );
}
