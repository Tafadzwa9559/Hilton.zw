import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Users,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState, LoadingPanel } from '../../components/common/StateBanner';
import { adminApi } from '../../services/api';
import type {
  ApiAdminOverview,
  ApiEnrollmentStatus,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

function getEnrollmentBadge(status: ApiEnrollmentStatus | null) {
  if (status === 'completed') return { label: 'Completed', tone: 'success' as const };
  if (status === 'active') return { label: 'Learning', tone: 'primary' as const };
  if (status === 'suspended') return { label: 'Suspended', tone: 'amber' as const };
  return { label: 'Not Enrolled', tone: 'neutral' as const };
}

export function AdminDashboardPage() {
  useDocumentTitle('Admin Dashboard');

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

  const quickLinks = [
    {
      title: 'Manage Students',
      description: 'View registered learners, contact details, and enrolment status.',
      to: '/admin/students',
      icon: Users,
      meta: `${overview?.total_students ?? 0} students`,
    },
    {
      title: 'Manage Forex Course',
      description:
        'Update course details, organise sequential lessons, and upload lesson videos.',
      to: '/admin/courses',
      icon: BookOpen,
      meta: `${overview?.total_lessons ?? 0} published lessons`,
    },
    {
      title: 'Progress & Telegram Access',
      description:
        'Monitor lesson completion and manage private Telegram community access.',
      to: '/admin/progress',
      icon: BarChart3,
      meta: `${overview?.completed_courses ?? 0} completed`,
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Administration"
        title="Admin Dashboard"
        description={
          overview?.course_title
            ? `Overview of students, lesson progress, and community access for ${overview.course_title}.`
            : 'Overview of students, course activity, and learning progress.'
        }
      />

      {isLoading ? (
        <LoadingPanel message="Loading administrator overview..." />
      ) : error ? (
        <ErrorState
          title="Unable to load admin dashboard"
          message={error}
          onRetry={() => void loadOverview()}
        />
      ) : overview ? (
        <>
          {/* Core Metrics */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                label: 'Total students',
                value: String(overview.total_students),
                detail: 'Registered student accounts',
                icon: Users,
              },
              {
                label: 'Completed course',
                value: String(overview.completed_courses),
                detail: 'Eligible for Telegram community',
                icon: Award,
              },
              {
                label: 'Currently learning',
                value: String(overview.currently_learning),
                detail: 'Active enrolments in progress',
                icon: BookOpen,
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <Card key={stat.label} padding="md" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#64748B]">
                      {stat.label}
                    </p>
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"
                      aria-hidden="true"
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <div>
                    <p className="text-3xl font-bold tracking-tight text-[#10243A] tabular-nums">
                      {stat.value}
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">{stat.detail}</p>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Management Navigation */}
          <section aria-labelledby="admin-quick-nav-heading" className="space-y-3">
            <h2
              id="admin-quick-nav-heading"
              className="text-base font-semibold text-[#10243A]"
            >
              Management
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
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
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                        <th className="px-6 py-3">Student</th>
                        <th className="px-6 py-3">Joined</th>
                        <th className="px-6 py-3">Lessons</th>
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
                            <td className="px-6 py-3.5 text-[#64748B] whitespace-nowrap">
                              {formatDate(student.created_at)}
                            </td>
                            <td className="px-6 py-3.5 text-[#0F172A] tabular-nums whitespace-nowrap">
                              {student.completed_lessons} / {student.total_lessons}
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
                            {student.completed_lessons}/{student.total_lessons} lessons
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
