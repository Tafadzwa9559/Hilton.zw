import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock, Search, ShieldOff } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { adminApi } from '../../services/api';
import type {
  ApiAdminStudentSummary,
  ApiTelegramInvitationStatus,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { cn } from '../../utils/cn';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

type ProgressFilter = 'All' | 'Completed' | 'Learning' | 'Not Started';

const PROGRESS_FILTERS: ProgressFilter[] = [
  'All',
  'Completed',
  'Learning',
  'Not Started',
];

function getTelegramBadge(status: ApiTelegramInvitationStatus) {
  switch (status) {
    case 'joined':
      return { label: 'Joined', tone: 'success' as const };
    case 'issued':
      return { label: 'Issued', tone: 'primary' as const };
    case 'revoked':
      return { label: 'Revoked', tone: 'amber' as const };
    case 'failed':
      return { label: 'Failed', tone: 'amber' as const };
    case 'expired':
      return { label: 'Expired', tone: 'neutral' as const };
    case 'pending':
      return { label: 'Pending', tone: 'neutral' as const };
    default:
      return { label: 'Locked', tone: 'neutral' as const };
  }
}

export function AdminProgressPage() {
  useDocumentTitle('Progress & Telegram Access');

  const [students, setStudents] = useState<ApiAdminStudentSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProgressFilter>('All');
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [alert, setAlert] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.listStudents();
      setStudents(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load student progress and Telegram records.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredRecords = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return students.filter((student) => {
      const bucket: Exclude<ProgressFilter, 'All'> =
        student.enrollment_status === 'completed'
          ? 'Completed'
          : student.enrollment_status === 'active'
            ? 'Learning'
            : 'Not Started';

      const matchesStatus = statusFilter === 'All' || bucket === statusFilter;
      const matchesQuery =
        !query ||
        student.full_name.toLowerCase().includes(query) ||
        student.email.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });
  }, [students, searchQuery, statusFilter]);

  const handleRevokeTelegram = async (student: ApiAdminStudentSummary) => {
    if (!student.course_id) return;
    setRevokingId(student.id);
    setAlert(null);

    try {
      const updated = await adminApi.revokeTelegramAccess(
        student.id,
        student.course_id,
      );
      setStudents((prev) =>
        prev.map((item) =>
          item.id === student.id
            ? { ...item, telegram_status: updated.invitation_status }
            : item,
        ),
      );
      setAlert({
        tone: 'success',
        text: `Telegram access revoked for ${student.full_name || student.email}.`,
      });
    } catch (err) {
      setAlert({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to revoke Telegram access.',
      });
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Progress & Telegram Access"
        description="Monitor lesson completion and manage private Telegram community access across enrolled students."
      />

      {alert && <StatusAlert tone={alert.tone} message={alert.text} />}

      {isLoading ? (
        <LoadingPanel message="Loading student progress and Telegram status..." />
      ) : error ? (
        <ErrorState
          title="Unable to load progress records"
          message={error}
          onRetry={() => void loadData()}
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
                  placeholder="Filter by student name or email..."
                  aria-label="Filter student progress"
                  className="min-h-[44px] w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pl-9 pr-3 text-base sm:text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                />
              </div>

              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter progress by completion status"
              >
                {PROGRESS_FILTERS.map((filter) => (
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

          {filteredRecords.length === 0 ? (
            <EmptyState
              title="No progress records found"
              description={
                students.length === 0
                  ? 'Student progress will appear here once learners enrol.'
                  : 'No students match your current filter selection.'
              }
              action={
                students.length > 0 ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('All');
                    }}
                  >
                    Reset filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      <th className="px-6 py-3">Student</th>
                      <th className="px-6 py-3 min-w-[160px] w-52">Progress</th>
                      <th className="px-6 py-3">Lessons</th>
                      <th className="px-6 py-3">Telegram Access</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredRecords.map((student) => {
                      const tgBadge = getTelegramBadge(student.telegram_status);
                      const canRevoke =
                        Boolean(student.course_id) &&
                        (student.telegram_status === 'joined' ||
                          student.telegram_status === 'issued');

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
                          <td className="px-6 py-4">
                            <ProgressBar
                              value={student.progress_percentage}
                              size="sm"
                              showPercentage
                            />
                          </td>
                          <td className="px-6 py-4 text-[#0F172A] tabular-nums whitespace-nowrap">
                            {student.completed_lessons} / {student.total_lessons}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <Badge tone={tgBadge.tone}>
                              {student.telegram_status === 'joined' ? (
                                <CheckCircle2
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : student.telegram_status === 'locked' ? (
                                <Lock className="h-3 w-3" aria-hidden="true" />
                              ) : student.telegram_status === 'revoked' ? (
                                <ShieldOff
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              ) : null}
                              {tgBadge.label}
                            </Badge>
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            {canRevoke ? (
                              <Button
                                variant="danger"
                                size="sm"
                                isLoading={revokingId === student.id}
                                onClick={() => void handleRevokeTelegram(student)}
                              >
                                Revoke Access
                              </Button>
                            ) : (
                              <span className="text-xs text-[#64748B]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-[#E2E8F0] md:hidden">
                {filteredRecords.map((student) => {
                  const tgBadge = getTelegramBadge(student.telegram_status);
                  const canRevoke =
                    Boolean(student.course_id) &&
                    (student.telegram_status === 'joined' ||
                      student.telegram_status === 'issued');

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
                            <p className="text-xs text-[#64748B] truncate">
                              Last watched: {formatDate(student.last_watched_at)}
                            </p>
                          </div>
                        </div>
                        <Badge tone={tgBadge.tone}>{tgBadge.label}</Badge>
                      </div>

                      <ProgressBar
                        value={student.progress_percentage}
                        label={`${student.completed_lessons} of ${student.total_lessons} lessons`}
                        size="sm"
                      />

                      {canRevoke && (
                        <Button
                          variant="danger"
                          size="sm"
                          fullWidth
                          isLoading={revokingId === student.id}
                          onClick={() => void handleRevokeTelegram(student)}
                        >
                          Revoke Telegram Access
                        </Button>
                      )}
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
