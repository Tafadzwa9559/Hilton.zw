import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Award,
  Ban,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileBadge2,
  Film,
  GraduationCap,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState, LoadingPanel } from '../../components/common/StateBanner';
import {
  CompletionAnalyticsChart,
  EnrollmentAnalyticsChart,
} from '../../components/charts/AnalyticsCharts';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../services/api';
import {
  isSuperAdminRole,
  type ApiAdminActivityItem,
  type ApiAdminOverview,
  type ApiEnrollmentStatus,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

function getEnrollmentBadge(status: ApiEnrollmentStatus | null) {
  if (status === 'completed') return { label: 'Completed', tone: 'success' as const };
  if (status === 'active') return { label: 'Learning', tone: 'primary' as const };
  if (status === 'suspended') return { label: 'Suspended', tone: 'amber' as const };
  return { label: 'Not Started', tone: 'neutral' as const };
}

function getActivityTone(type: ApiAdminActivityItem['type']) {
  switch (type) {
    case 'certificate':
    case 'completion':
      return 'bg-green-50 text-[#16A34A]';
    case 'approval':
      return 'bg-[#EFF6FF] text-[#2563EB]';
    case 'deletion':
      return 'bg-red-50 text-red-600';
    default:
      return 'bg-slate-100 text-[#10243A]';
  }
}

export function AdminDashboardPage() {
  useDocumentTitle('Admin Dashboard');
  const { profile } = useAuth();
  const isSuperAdmin = isSuperAdminRole(profile?.role);

  const [overview, setOverview] = useState<ApiAdminOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.getOverview();
      setOverview(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load administrator overview.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const kpiCards = overview
    ? [
        {
          label: 'Total Registered Students',
          value: overview.total_students,
          detail: 'All active student profiles',
          icon: Users,
          accent: 'bg-[#EFF6FF] text-[#2563EB]',
        },
        {
          label: 'Approved Students',
          value: overview.approved_students ?? overview.total_students,
          detail: 'Verified & approved access',
          icon: CheckCircle2,
          accent: 'bg-green-50 text-[#16A34A]',
        },
        {
          label: 'Pending Approvals',
          value: overview.pending_approvals ?? 0,
          detail: 'Awaiting Super Admin review',
          icon: Clock,
          accent: 'bg-amber-50 text-amber-700',
        },
        {
          label: 'Suspended Accounts',
          value: overview.suspended_accounts ?? 0,
          detail: 'Platform access restricted',
          icon: Ban,
          accent: 'bg-red-50 text-red-600',
        },
        {
          label: 'Active Learners',
          value: overview.active_learners ?? overview.currently_learning,
          detail: 'Currently progressing in course',
          icon: BookOpen,
          accent: 'bg-[#EFF6FF] text-[#1E40AF]',
        },
        {
          label: 'Course Completions',
          value: overview.course_completions ?? overview.completed_courses,
          detail: 'Finished all required lessons',
          icon: GraduationCap,
          accent: 'bg-green-50 text-[#16A34A]',
        },
        {
          label: 'Certificates Issued',
          value: overview.certificates_issued ?? 0,
          detail: 'Verified completion certificates',
          icon: Award,
          accent: 'bg-amber-50 text-amber-700',
        },
      ]
    : [];

  const quickLinks = [
    {
      title: 'Student Management',
      description:
        'Search learners, inspect lesson records, view certificates, and manage accounts.',
      to: '/admin/students',
      icon: Users,
      meta: `${overview?.total_students ?? 0} students`,
    },
    {
      title: 'Course Management',
      description:
        'Manage course structure, modules, lesson sequence, and publishing status.',
      to: '/admin/courses',
      icon: BookOpen,
      meta: `${overview?.total_lessons ?? 0} published lessons`,
    },
    {
      title: 'Private Video Management',
      description:
        'Upload signed Mux lesson videos, monitor processing status, and preview playback.',
      to: '/admin/courses',
      icon: Film,
      meta: 'Mux signed playback',
    },
    {
      title: 'Lesson Assessments',
      description:
        'Create 10-question lesson quizzes, set pass marks, and inspect assessment analytics.',
      to: '/admin/assessments',
      icon: ClipboardCheck,
      meta: 'Compulsory 10-question quizzes',
    },
    {
      title: 'Certificates & Verification',
      description:
        'View issued certificates, search by ID or student, download PDFs, and verify authenticity.',
      to: '/admin/certificates',
      icon: FileBadge2,
      meta: `${overview?.certificates_issued ?? 0} issued`,
    },
    ...(isSuperAdmin
      ? [
          {
            title: 'Account Approvals',
            description:
              'Review verified registrations, approve new students, and audit status changes.',
            to: '/admin/accounts',
            icon: UserCheck,
            meta: `${overview?.pending_approvals ?? 0} awaiting review`,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Hilton.zw Administration"
        title="Admin Dashboard"
        description={
          overview?.course_title
            ? `Live platform analytics, learner progression, and governance for ${overview.course_title}.`
            : 'Live platform analytics, learner progression, and account governance.'
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            isLoading={isLoading}
            onClick={() => void loadOverview()}
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {isLoading ? (
        <LoadingPanel message="Loading real-time platform analytics..." />
      ) : error ? (
        <ErrorState
          title="Unable to load admin dashboard"
          message={error}
          onRetry={() => void loadOverview()}
        />
      ) : overview ? (
        <>
          {/* 7 Real KPI Stat Cards */}
          <section aria-label="Platform statistics">
            <div className="grid grid-cols-1 gap-3.5 xs:grid-cols-2 lg:grid-cols-4">
              {kpiCards.map((stat) => {
                const Icon = stat.icon;
                return (
                  <Card key={stat.label} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs sm:text-sm font-medium text-[#64748B]">
                        {stat.label}
                      </p>
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${stat.accent}`}
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                    </div>
                    <div>
                      <p className="text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A] tabular-nums">
                        {stat.value}
                      </p>
                      <p className="mt-1 text-xs text-[#64748B]">{stat.detail}</p>
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>

          {/* Real Supabase Analytics Charts */}
          <section
            aria-label="Enrollment and course completion analytics"
            className="grid grid-cols-1 gap-5 lg:grid-cols-12"
          >
            <Card padding="md" className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#10243A]">
                    Enrollment Analytics
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Monthly student registrations, course enrollments, and completions
                  </p>
                </div>
                <Badge tone="primary">Live Data</Badge>
              </div>
              <EnrollmentAnalyticsChart
                data={overview.enrollment_analytics ?? []}
              />
            </Card>

            <Card padding="md" className="lg:col-span-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[#10243A]">
                  Course Completion Analytics
                </h2>
                <p className="text-xs text-[#64748B]">
                  Learner completion distribution across published lessons
                </p>
              </div>
              <CompletionAnalyticsChart
                completed={
                  overview.completion_analytics?.completed ??
                  overview.completed_courses
                }
                inProgress={
                  overview.completion_analytics?.in_progress ??
                  overview.currently_learning
                }
                notStarted={overview.completion_analytics?.not_started ?? 0}
                lessonCompletion={
                  overview.completion_analytics?.lesson_completion ?? []
                }
              />
            </Card>
          </section>

          {/* Quick Access Management Grid */}
          <section aria-labelledby="admin-quick-nav-heading" className="space-y-3">
            <h2
              id="admin-quick-nav-heading"
              className="text-base font-semibold text-[#10243A]"
            >
              Quick Access
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.title}
                    to={item.to}
                    className="group block rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-2xs transition-colors duration-150 hover:border-[#BFDBFE] hover:bg-[#F8FAFC]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <ArrowRight
                        className="h-4 w-4 text-[#64748B] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#2563EB]"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-[#10243A]">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                      {item.description}
                    </p>
                    <p className="mt-3 text-xs font-medium text-[#2563EB]">
                      {item.meta}
                    </p>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Pending Approvals & Recent Platform Activities */}
          <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Pending Approval Requests */}
            <Card padding="none" className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-4 sm:px-6">
                <div>
                  <h2 className="text-base font-semibold text-[#10243A]">
                    Pending Approval Requests
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Verified registrations awaiting Super Admin decision
                  </p>
                </div>
                {isSuperAdmin && (
                  <Link
                    to="/admin/accounts"
                    className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1E40AF]"
                  >
                    Manage all
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>

              {(overview.pending_approval_requests ?? []).length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No pending approval requests"
                    description="All email-verified registrations have been reviewed."
                  />
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {(overview.pending_approval_requests ?? []).map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <StudentAvatar
                          name={req.full_name || req.email}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#0F172A] truncate">
                            {req.full_name || 'Unnamed Registrant'}
                          </p>
                          <p className="text-xs text-[#64748B] truncate">
                            {req.email}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge tone="amber">Pending</Badge>
                        {isSuperAdmin && (
                          <Link
                            to="/admin/accounts"
                            className="text-xs font-semibold text-[#2563EB] hover:text-[#1E40AF]"
                          >
                            Review
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Recent Platform Activities */}
            <Card padding="none" className="overflow-hidden">
              <div className="border-b border-[#E2E8F0] px-4 py-4 sm:px-6">
                <h2 className="text-base font-semibold text-[#10243A]">
                  Recent Platform Activities
                </h2>
                <p className="text-xs text-[#64748B]">
                  Latest registrations, approvals, certificates, and account actions
                </p>
              </div>

              {(overview.recent_activities ?? []).length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No platform activity yet"
                    description="Platform events will appear here automatically as activity occurs."
                  />
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {(overview.recent_activities ?? []).slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 px-4 py-3 sm:px-6"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${getActivityTone(item.type)}`}
                          aria-hidden="true"
                        >
                          {item.type === 'certificate' ? (
                            <Award className="h-3.5 w-3.5" />
                          ) : item.type === 'approval' ? (
                            <ShieldCheck className="h-3.5 w-3.5" />
                          ) : (
                            <Activity className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#0F172A] break-words">
                            {item.title}
                          </p>
                          <p className="text-xs text-[#64748B] truncate">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] text-[#64748B] whitespace-nowrap">
                        {formatDate(item.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </section>

          {/* Recent Student Registrations */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-4 sm:px-6">
              <div>
                <h2 className="text-base font-semibold text-[#10243A]">
                  Recent Student Registrations
                </h2>
                <p className="text-xs text-[#64748B]">
                  Latest learners registered on Hilton.zw
                </p>
              </div>
              <Link
                to="/admin/students"
                className="inline-flex min-h-[40px] items-center gap-1 text-sm font-medium text-[#2563EB] hover:text-[#1E40AF] transition-colors"
              >
                View all students
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {overview.recent_students.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No students registered yet"
                  description="New student registrations will appear here automatically."
                />
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        <th className="px-6 py-3">Student</th>
                        <th className="px-4 py-3">Joined</th>
                        <th className="px-4 py-3">Progress</th>
                        <th className="px-4 py-3">Certificate</th>
                        <th className="px-6 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {overview.recent_students.map((student) => {
                        const badge = getEnrollmentBadge(student.enrollment_status);
                        return (
                          <tr
                            key={student.id}
                            className="hover:bg-[#F8FAFC]/70 transition-colors"
                          >
                            <td className="px-6 py-3.5">
                              <div className="flex items-center gap-3">
                                <StudentAvatar
                                  name={student.full_name || student.email}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <p className="font-medium text-[#0F172A] truncate">
                                    {student.full_name || 'Unnamed Student'}
                                  </p>
                                  <p className="text-xs text-[#64748B] truncate">
                                    {student.email}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-[#64748B] whitespace-nowrap">
                              {formatDate(student.created_at)}
                            </td>
                            <td className="px-4 py-3.5 text-[#0F172A] tabular-nums whitespace-nowrap">
                              {student.completed_lessons} / {student.total_lessons}{' '}
                              ({student.progress_percentage}%)
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {student.certificate_status === 'active' ? (
                                <Badge tone="success">Issued</Badge>
                              ) : (
                                <span className="text-xs text-[#64748B]">—</span>
                              )}
                            </td>
                            <td className="px-6 py-3.5 text-right whitespace-nowrap">
                              <Badge tone={badge.tone}>{badge.label}</Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-[#E2E8F0] md:hidden">
                  {overview.recent_students.map((student) => {
                    const badge = getEnrollmentBadge(student.enrollment_status);
                    return (
                      <div key={student.id} className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <StudentAvatar
                              name={student.full_name || student.email}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#0F172A] truncate">
                                {student.full_name || 'Unnamed Student'}
                              </p>
                              <p className="text-xs text-[#64748B] truncate">
                                {student.email}
                              </p>
                            </div>
                          </div>
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                          <span>Joined {formatDate(student.created_at)}</span>
                          <span className="font-medium text-[#0F172A] tabular-nums">
                            {student.completed_lessons}/{student.total_lessons} lessons ({student.progress_percentage}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
