import { useCallback, useEffect, useMemo, useState } from 'react';
import { Mail, Phone, Search } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState, LoadingPanel } from '../../components/common/StateBanner';
import { adminApi } from '../../services/api';
import type {
  ApiAdminStudentSummary,
  ApiEnrollmentStatus,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { cn } from '../../utils/cn';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

type FilterType = 'All' | 'Learning' | 'Completed' | 'Not Started';

const STATUS_FILTERS: FilterType[] = [
  'All',
  'Learning',
  'Completed',
  'Not Started',
];

function mapFilterStatus(student: ApiAdminStudentSummary): Exclude<FilterType, 'All'> {
  if (student.enrollment_status === 'completed') return 'Completed';
  if (student.enrollment_status === 'active' && student.completed_lessons > 0) {
    return 'Learning';
  }
  if (student.enrollment_status === 'active') return 'Learning';
  return 'Not Started';
}

function getStatusBadge(status: ApiEnrollmentStatus | null) {
  if (status === 'completed') return { label: 'Completed', tone: 'success' as const };
  if (status === 'active') return { label: 'Learning', tone: 'primary' as const };
  if (status === 'suspended') return { label: 'Suspended', tone: 'amber' as const };
  return { label: 'Not Started', tone: 'neutral' as const };
}

export function AdminStudentsPage() {
  useDocumentTitle('Student Management');

  const [students, setStudents] = useState<ApiAdminStudentSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterType>('All');

  const loadStudents = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.listStudents();
      setStudents(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load registered students.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const filteredStudents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return students.filter((student) => {
      const mapped = mapFilterStatus(student);
      const matchesStatus = statusFilter === 'All' || mapped === statusFilter;
      const matchesQuery =
        !query ||
        student.full_name.toLowerCase().includes(query) ||
        student.email.toLowerCase().includes(query) ||
        (student.phone_number ?? '').toLowerCase().includes(query) ||
        student.id.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });
  }, [students, searchQuery, statusFilter]);

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Student Management"
        description="Browse registered learners, review contact details, and check enrolment status."
      />

      {isLoading ? (
        <LoadingPanel message="Loading student directory..." />
      ) : error ? (
        <ErrorState
          title="Unable to load students"
          message={error}
          onRetry={() => void loadStudents()}
        />
      ) : (
        <>
          <Card padding="sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, email, or phone..."
                  aria-label="Search students"
                  className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pl-9 pr-3 text-base sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                />
              </div>

              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter students by status"
              >
                {STATUS_FILTERS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setStatusFilter(filter)}
                    className={cn(
                      'min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                      statusFilter === filter
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#F8FAFC] text-[#64748B] hover:bg-[#EFF6FF] hover:text-[#1E40AF]',
                    )}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {filteredStudents.length === 0 ? (
            <EmptyState
              title="No matching students"
              description={
                students.length === 0
                  ? 'No students have registered yet.'
                  : 'Try adjusting your search query or status filter to view registered students.'
              }
              action={
                students.length > 0 ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="border-b border-[#E2E8F0] px-4 py-3.5 text-xs font-medium text-[#64748B] sm:px-6">
                Showing {filteredStudents.length} of {students.length} students
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      <th className="px-6 py-3">Student</th>
                      <th className="px-6 py-3">Phone</th>
                      <th className="px-6 py-3">Joined</th>
                      <th className="px-6 py-3">Lessons</th>
                      <th className="px-6 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredStudents.map((student) => {
                      const badge = getStatusBadge(student.enrollment_status);
                      return (
                        <tr
                          key={student.id}
                          className="hover:bg-[#F8FAFC]/70 transition-colors"
                        >
                          <td className="px-6 py-4">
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
                          <td className="px-6 py-4 text-[#64748B] whitespace-nowrap">
                            {student.phone_number || '—'}
                          </td>
                          <td className="px-6 py-4 text-[#64748B] whitespace-nowrap">
                            {formatDate(student.created_at)}
                          </td>
                          <td className="px-6 py-4 text-[#0F172A] tabular-nums whitespace-nowrap">
                            {student.completed_lessons} / {student.total_lessons}
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            <Badge tone={badge.tone}>{badge.label}</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-[#E2E8F0] md:hidden">
                {filteredStudents.map((student) => {
                  const badge = getStatusBadge(student.enrollment_status);
                  return (
                    <div key={student.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <StudentAvatar
                            name={student.full_name || student.email}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] truncate">
                              {student.full_name || 'Unnamed Student'}
                            </p>
                            <p className="text-xs text-[#64748B]">
                              Joined {formatDate(student.created_at)}
                            </p>
                          </div>
                        </div>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </div>

                      <div className="space-y-1 text-xs text-[#64748B]">
                        <p className="flex items-start gap-2 min-w-0">
                          <Mail className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                          <span className="break-all">{student.email}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{student.phone_number || 'Not provided'}</span>
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-2.5 text-xs text-[#64748B]">
                        <span>Lessons completed</span>
                        <span className="font-medium text-[#0F172A] tabular-nums">
                          {student.completed_lessons}/{student.total_lessons}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
