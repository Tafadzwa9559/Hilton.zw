import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Mail,
  MailCheck,
  MailWarning,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { CertificatePreviewModal } from '../../components/certificates/CertificatePreviewModal';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../services/api';
import {
  isSuperAdminRole,
  type ApiAccountStatus,
  type ApiAdminStudentDetail,
  type ApiAdminStudentSummary,
  type ApiCertificate,
  type ApiEnrollmentStatus,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { triggerBlobDownload } from '../../utils/download';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

type ApprovalFilter =
  | 'all'
  | 'approved'
  | 'pending_approval'
  | 'pending_verification'
  | 'rejected'
  | 'suspended';
type ProgressFilter = 'all' | '0' | 'in_progress' | '100';
type CompletionFilter = 'all' | 'completed' | 'in_progress' | 'not_enrolled';
type SortOrder = 'newest' | 'oldest';

const PAGE_SIZE = 10;

const APPROVAL_BADGE: Record<ApiAccountStatus, { label: string; tone: BadgeTone }> = {
  pending_verification: { label: 'Unverified', tone: 'neutral' },
  pending_approval: { label: 'Pending Approval', tone: 'amber' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  suspended: { label: 'Suspended', tone: 'danger' },
  deleted: { label: 'Deactivated', tone: 'danger' },
};

function getCompletionBadge(status: ApiEnrollmentStatus | null) {
  if (status === 'completed') return { label: 'Completed', tone: 'success' as const };
  if (status === 'active') return { label: 'In Progress', tone: 'primary' as const };
  if (status === 'suspended') return { label: 'Suspended', tone: 'amber' as const };
  return { label: 'Not Enrolled', tone: 'neutral' as const };
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminStudentsPage() {
  useDocumentTitle('Student Management');
  const { profile: currentAdmin } = useAuth();
  const isSuperAdmin = isSuperAdminRole(currentAdmin?.role);

  const [students, setStudents] = useState<ApiAdminStudentSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  // Filters, sorting, pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>('all');
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('all');
  const [completionFilter, setCompletionFilter] =
    useState<CompletionFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [page, setPage] = useState(1);

  // Student Detail Drawer state
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentDetail, setStudentDetail] =
    useState<ApiAdminStudentDetail | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Certificate download / preview
  const [previewCert, setPreviewCert] = useState<ApiCertificate | null>(null);
  const [downloadingCertId, setDownloadingCertId] = useState<string | null>(null);

  // Delete Student Modal state
  const [deleteTarget, setDeleteTarget] =
    useState<ApiAdminStudentSummary | null>(null);
  const [deleteMode, setDeleteMode] = useState<'soft' | 'permanent'>('soft');
  const [deleteReason, setDeleteReason] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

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

  const openStudentDetail = async (studentId: string) => {
    setSelectedStudentId(studentId);
    setStudentDetail(null);
    setDetailError(null);
    setIsDetailLoading(true);
    try {
      const detail = await adminApi.getStudent(studentId);
      setStudentDetail(detail);
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : 'Unable to load student profile details.',
      );
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleDownloadCert = async (cert: ApiCertificate) => {
    setDownloadingCertId(cert.id);
    try {
      const { blob, filename } = await adminApi.downloadCertificatePdf(
        cert.id,
        cert.certificate_code,
      );
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to download student certificate PDF.',
      });
    } finally {
      setDownloadingCertId(null);
    }
  };

  const openDeleteModal = (student: ApiAdminStudentSummary) => {
    setDeleteTarget(student);
    setDeleteMode('soft');
    setDeleteReason('');
    setConfirmEmail('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setBanner(null);
    try {
      await adminApi.deleteStudent(deleteTarget.id, {
        mode: deleteMode,
        reason: deleteReason.trim() || undefined,
        ...(deleteMode === 'permanent'
          ? { confirm_email: confirmEmail.trim() }
          : {}),
      });
      setBanner({
        tone: 'success',
        text:
          deleteMode === 'permanent'
            ? `${deleteTarget.full_name || deleteTarget.email} has been permanently deleted and recorded in the audit log.`
            : `${deleteTarget.full_name || deleteTarget.email} has been deactivated and all active sessions have been revoked.`,
      });
      if (selectedStudentId === deleteTarget.id) {
        setSelectedStudentId(null);
        setStudentDetail(null);
      }
      setDeleteTarget(null);
      await loadStudents();
    } catch (err) {
      setBanner({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to delete student account.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredStudents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = students.filter((s) => {
      const matchesQuery =
        !query ||
        s.full_name.toLowerCase().includes(query) ||
        s.email.toLowerCase().includes(query) ||
        (s.phone_number ?? '').toLowerCase().includes(query) ||
        (s.certificate_code ?? '').toLowerCase().includes(query);

      const matchesApproval =
        approvalFilter === 'all' || s.account_status === approvalFilter;

      const matchesProgress =
        progressFilter === 'all' ||
        (progressFilter === '0' && s.progress_percentage === 0) ||
        (progressFilter === 'in_progress' &&
          s.progress_percentage > 0 &&
          s.progress_percentage < 100) ||
        (progressFilter === '100' && s.progress_percentage >= 100);

      const matchesCompletion =
        completionFilter === 'all' ||
        (completionFilter === 'completed' &&
          s.enrollment_status === 'completed') ||
        (completionFilter === 'in_progress' &&
          s.enrollment_status === 'active') ||
        (completionFilter === 'not_enrolled' && s.enrollment_status === null);

      return (
        matchesQuery && matchesApproval && matchesProgress && matchesCompletion
      );
    });

    list.sort((a, b) => {
      const cmp = a.created_at.localeCompare(b.created_at);
      return sortOrder === 'newest' ? -cmp : cmp;
    });

    return list;
  }, [
    students,
    searchQuery,
    approvalFilter,
    progressFilter,
    completionFilter,
    sortOrder,
  ]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, approvalFilter, progressFilter, completionFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedStudents = filteredStudents.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const resetFilters = () => {
    setSearchQuery('');
    setApprovalFilter('all');
    setProgressFilter('all');
    setCompletionFilter('all');
    setSortOrder('newest');
    setPage(1);
  };

  const permanentConfirmed =
    deleteMode !== 'permanent' ||
    (Boolean(deleteTarget) &&
      confirmEmail.trim().toLowerCase() ===
        deleteTarget!.email.toLowerCase());

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Student Management"
        description="Search learners, inspect detailed lesson progress and certificates, and safely manage student accounts."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            isLoading={isLoading}
            onClick={() => void loadStudents()}
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {banner && <StatusAlert tone={banner.tone} message={banner.text} />}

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
          {/* Search, Multi-Filter & Sort Toolbar */}
          <Card padding="md" className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative sm:col-span-2 lg:col-span-4">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, email, phone, or cert ID..."
                  aria-label="Search students"
                  className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
                />
              </div>

              <select
                aria-label="Filter by approval status"
                value={approvalFilter}
                onChange={(e) =>
                  setApprovalFilter(e.target.value as ApprovalFilter)
                }
                className="min-h-[42px] lg:col-span-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">Approval: All</option>
                <option value="approved">Approved</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="pending_verification">Unverified Email</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </select>

              <select
                aria-label="Filter by course progress"
                value={progressFilter}
                onChange={(e) =>
                  setProgressFilter(e.target.value as ProgressFilter)
                }
                className="min-h-[42px] lg:col-span-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">Progress: All</option>
                <option value="0">0% (Not Started)</option>
                <option value="in_progress">1% – 99% Active</option>
                <option value="100">100% Complete</option>
              </select>

              <select
                aria-label="Filter by completion status"
                value={completionFilter}
                onChange={(e) =>
                  setCompletionFilter(e.target.value as CompletionFilter)
                }
                className="min-h-[42px] lg:col-span-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">Completion: All</option>
                <option value="completed">Completed</option>
                <option value="in_progress">In Progress</option>
                <option value="not_enrolled">Not Enrolled</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) =>
                    prev === 'newest' ? 'oldest' : 'newest',
                  )
                }
                className="inline-flex min-h-[42px] lg:col-span-2 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] hover:text-[#1E40AF] transition-colors"
              >
                <ArrowUpDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}
              </button>
            </div>
          </Card>

          {filteredStudents.length === 0 ? (
            <EmptyState
              title="No matching students"
              description={
                students.length === 0
                  ? 'No students have registered yet.'
                  : 'Try adjusting your search query or filters.'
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
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3.5 text-xs font-medium text-[#64748B] sm:px-6">
                <span>
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filteredStudents.length)} of{' '}
                  {filteredStudents.length} students
                </span>
                <span>
                  Page {safePage} of {totalPages}
                </span>
              </div>

              {/* Desktop Table */}
              <div className="hidden xl:block overflow-x-auto">
                <table className="w-full min-w-[1040px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                      <th className="px-5 py-3">Student</th>
                      <th className="px-4 py-3">Phone &amp; Joined</th>
                      <th className="px-4 py-3">Email &amp; Approval</th>
                      <th className="px-4 py-3">Course &amp; Progress</th>
                      <th className="px-4 py-3">Completion</th>
                      <th className="px-4 py-3">Certificate</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {paginatedStudents.map((student) => {
                      const completionBadge = getCompletionBadge(
                        student.enrollment_status,
                      );
                      const approvalBadge =
                        APPROVAL_BADGE[student.account_status] ??
                        APPROVAL_BADGE.approved;
                      return (
                        <tr
                          key={student.id}
                          className="hover:bg-[#F8FAFC]/70 transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3 min-w-0">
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

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <p className="text-xs text-[#0F172A]">
                              {student.phone_number || '—'}
                            </p>
                            <p className="text-xs text-[#64748B]">
                              {formatDate(student.created_at)}
                            </p>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap space-y-1">
                            <div className="flex items-center gap-1 text-xs">
                              {student.email_verified ? (
                                <span className="inline-flex items-center gap-1 text-[#16A34A] font-medium">
                                  <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  Verified
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                  <MailWarning className="h-3.5 w-3.5" aria-hidden="true" />
                                  Unverified
                                </span>
                              )}
                            </div>
                            <Badge tone={approvalBadge.tone}>
                              {approvalBadge.label}
                            </Badge>
                          </td>

                          <td className="px-4 py-3.5 min-w-[180px]">
                            <p className="text-xs font-medium text-[#10243A] truncate">
                              {student.course_title || 'Unassigned'}
                            </p>
                            <div className="mt-1.5 flex items-center gap-2">
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFF6FF]">
                                <div
                                  className="h-full rounded-full bg-[#2563EB]"
                                  style={{ width: `${student.progress_percentage}%` }}
                                />
                              </div>
                              <span className="text-xs font-medium text-[#0F172A] tabular-nums">
                                {student.progress_percentage}%
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                              {student.completed_lessons}/{student.total_lessons}{' '}
                              lessons
                            </p>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <Badge tone={completionBadge.tone}>
                              {completionBadge.label}
                            </Badge>
                          </td>

                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {student.certificate_status === 'active' ? (
                              <div className="space-y-0.5">
                                <Badge tone="success">Issued</Badge>
                                {student.certificate_code && (
                                  <p className="font-mono text-[11px] text-[#64748B]">
                                    {student.certificate_code}
                                  </p>
                                )}
                              </div>
                            ) : student.certificate_status === 'revoked' ? (
                              <Badge tone="danger">Revoked</Badge>
                            ) : (
                              <span className="text-xs text-[#64748B]">
                                Not issued
                              </span>
                            )}
                          </td>

                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void openStudentDetail(student.id)}
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                View
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label={`Delete ${student.full_name || student.email}`}
                                onClick={() => openDeleteModal(student)}
                                className="text-red-600 hover:bg-red-50 hover:border-red-200"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Responsive Student Cards */}
              <div className="divide-y divide-[#E2E8F0] xl:hidden">
                {paginatedStudents.map((student) => {
                  const completionBadge = getCompletionBadge(
                    student.enrollment_status,
                  );
                  const approvalBadge =
                    APPROVAL_BADGE[student.account_status] ??
                    APPROVAL_BADGE.approved;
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
                        <Badge tone={approvalBadge.tone}>
                          {approvalBadge.label}
                        </Badge>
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

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge tone={completionBadge.tone}>
                          {completionBadge.label}
                        </Badge>
                        {student.certificate_status === 'active' ? (
                          <Badge tone="success">
                            Cert: {student.certificate_code}
                          </Badge>
                        ) : (
                          <Badge tone="neutral">No Certificate</Badge>
                        )}
                      </div>

                      <ProgressBar
                        value={student.progress_percentage}
                        label={`${student.completed_lessons}/${student.total_lessons} lessons`}
                      />

                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void openStudentDetail(student.id)}
                          className="flex-1"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          View Profile
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDeleteModal(student)}
                          className="text-red-600 hover:bg-red-50 hover:border-red-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-[#E2E8F0] px-4 py-3 sm:px-6">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="text-xs font-medium text-[#64748B]">
                    Page {safePage} of {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </Card>
          )}
        </>
      )}

      {/* Slide-Over Student Profile Detail Drawer */}
      {selectedStudentId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-detail-drawer-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedStudentId(null);
            }
          }}
        >
          <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] px-4 py-4 sm:px-6">
              <div className="min-w-0">
                <h2
                  id="student-detail-drawer-title"
                  className="text-base sm:text-lg font-semibold text-[#10243A] truncate"
                >
                  Student Profile Details
                </h2>
                <p className="text-xs text-[#64748B]">
                  Account verification, course progression, and issued certificates
                </p>
              </div>
              <button
                type="button"
                aria-label="Close student details"
                onClick={() => setSelectedStudentId(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              {isDetailLoading ? (
                <LoadingPanel message="Loading student profile..." />
              ) : detailError ? (
                <ErrorState
                  title="Unable to load student profile"
                  message={detailError}
                  onRetry={() => void openStudentDetail(selectedStudentId)}
                />
              ) : studentDetail ? (
                <>
                  {/* Personal & Account Information */}
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <StudentAvatar
                          name={
                            studentDetail.profile.full_name ||
                            studentDetail.profile.email
                          }
                          size="md"
                        />
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[#10243A] truncate">
                            {studentDetail.profile.full_name || 'Unnamed Student'}
                          </h3>
                          <p className="text-xs text-[#64748B] break-all">
                            {studentDetail.profile.email}
                          </p>
                        </div>
                      </div>
                      <Badge
                        tone={
                          APPROVAL_BADGE[studentDetail.profile.account_status]
                            ?.tone ?? 'neutral'
                        }
                      >
                        {APPROVAL_BADGE[studentDetail.profile.account_status]
                          ?.label ?? studentDetail.profile.account_status}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      <div>
                        <p className="text-[#64748B]">Phone Number</p>
                        <p className="mt-0.5 font-medium text-[#0F172A]">
                          {studentDetail.profile.phone_number || 'Not provided'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Registration Date</p>
                        <p className="mt-0.5 font-medium text-[#0F172A]">
                          {formatDateTime(studentDetail.profile.created_at)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Email Verification</p>
                        <p className="mt-0.5 font-medium text-[#0F172A]">
                          {studentDetail.profile.email_verified
                            ? `Verified (${formatDateTime(studentDetail.profile.email_verified_at)})`
                            : 'Pending email verification'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B]">Last Login</p>
                        <p className="mt-0.5 font-medium text-[#0F172A]">
                          {formatDateTime(studentDetail.profile.last_sign_in_at)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Learning & Lesson Completion Records */}
                  {studentDetail.learning && (
                    <div className="space-y-3">
                      <h3 className="text-sm font-semibold text-[#10243A]">
                        Learning Progress —{' '}
                        {studentDetail.learning.course_title || 'No Course'}
                      </h3>

                      <div className="grid grid-cols-3 gap-2.5 text-center">
                        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
                          <p className="text-[11px] text-[#64748B]">Completed</p>
                          <p className="mt-1 text-lg font-bold text-[#16A34A] tabular-nums">
                            {studentDetail.learning.completed_lessons}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
                          <p className="text-[11px] text-[#64748B]">Remaining</p>
                          <p className="mt-1 text-lg font-bold text-[#10243A] tabular-nums">
                            {studentDetail.learning.remaining_lessons}
                          </p>
                        </div>
                        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
                          <p className="text-[11px] text-[#64748B]">Progress</p>
                          <p className="mt-1 text-lg font-bold text-[#2563EB] tabular-nums">
                            {studentDetail.learning.progress_percentage}%
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-[#64748B]">
                        <p>
                          Last activity:{' '}
                          <span className="font-medium text-[#0F172A]">
                            {formatDateTime(
                              studentDetail.learning.last_learning_activity,
                            )}
                          </span>
                        </p>
                        <p>
                          Completed date:{' '}
                          <span className="font-medium text-[#0F172A]">
                            {formatDateTime(
                              studentDetail.learning.course_completed_at,
                            )}
                          </span>
                        </p>
                      </div>

                      {studentDetail.learning.lessons.length > 0 && (
                        <div className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0] bg-white">
                          {studentDetail.learning.lessons.map((lesson) => (
                            <div
                              key={lesson.lesson_id}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {lesson.completed ? (
                                  <CheckCircle2
                                    className="h-4 w-4 text-[#16A34A] shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Clock
                                    className="h-4 w-4 text-[#94A3B8] shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <div className="min-w-0">
                                  <p className="font-medium text-[#0F172A] truncate">
                                    {lesson.sequence_number}. {lesson.title}
                                  </p>
                                  {lesson.completed_at && (
                                    <p className="text-[11px] text-[#64748B]">
                                      Completed {formatDate(lesson.completed_at)}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="shrink-0 font-semibold text-[#10243A] tabular-nums">
                                {Math.round(lesson.progress_percentage)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Certificates Section */}
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-[#10243A]">
                      Earned Certificates
                    </h3>
                    {(studentDetail.certificates ?? []).length === 0 ? (
                      <p className="rounded-lg border border-dashed border-[#E2E8F0] p-4 text-center text-xs text-[#64748B]">
                        No certificates issued to this student yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {(studentDetail.certificates ?? []).map((cert) => (
                          <div
                            key={cert.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/40 p-3.5"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2">
                                <Award
                                  className="h-4 w-4 text-[#2563EB] shrink-0"
                                  aria-hidden="true"
                                />
                                <p className="text-xs font-semibold text-[#10243A] truncate">
                                  {cert.course_title}
                                </p>
                              </div>
                              <p className="font-mono text-xs text-[#1E40AF]">
                                {cert.certificate_code}
                              </p>
                              <p className="text-[11px] text-[#64748B]">
                                Issued {formatDate(cert.issued_at)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setPreviewCert(cert)}
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                Preview
                              </Button>
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                isLoading={downloadingCertId === cert.id}
                                onClick={() => void handleDownloadCert(cert)}
                              >
                                <Download
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                PDF
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>

            {studentDetail && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] px-4 py-3.5 sm:px-6">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-red-600 hover:bg-red-50 hover:border-red-200"
                  onClick={() => {
                    const summary = students.find(
                      (s) => s.id === studentDetail.profile.id,
                    );
                    if (summary) openDeleteModal(summary);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete Student Account
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedStudentId(null)}
                >
                  Close
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Safe Student Deletion Confirmation Dialog */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-student-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeleting) {
              setDeleteTarget(null);
            }
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600"
                  aria-hidden="true"
                >
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="delete-student-dialog-title"
                    className="text-lg font-semibold text-[#10243A]"
                  >
                    {deleteMode === 'permanent'
                      ? 'Permanently Delete Student Account'
                      : 'Deactivate Student Account'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                    {deleteMode === 'permanent'
                      ? 'This permanently removes the student, enrollments, progress, and certificates from Supabase Auth and database tables while preserving the immutable deletion audit record.'
                      : 'Recommended default: deactivates the student profile, revokes all active sessions & Mux playback access, and preserves complete audit & learning history.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close deletion dialog"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs space-y-1">
              <p className="font-semibold text-[#10243A]">
                {deleteTarget.full_name || 'Unnamed Student'}
              </p>
              <p className="text-[#64748B] break-all">{deleteTarget.email}</p>
              <p className="text-[#64748B]">
                Progress: {deleteTarget.completed_lessons}/
                {deleteTarget.total_lessons} lessons • Registered{' '}
                {formatDate(deleteTarget.created_at)}
              </p>
            </div>

            {isSuperAdmin && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteMode('soft');
                    setConfirmEmail('');
                  }}
                  className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                    deleteMode === 'soft'
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#10243A]'
                      : 'border-[#E2E8F0] bg-white text-[#64748B]'
                  }`}
                >
                  <p className="font-semibold">Soft Delete (Recommended)</p>
                  <p className="mt-0.5 text-[11px]">
                    Deactivates access &amp; revokes sessions safely.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteMode('permanent')}
                  className={`rounded-lg border p-3 text-left text-xs transition-colors ${
                    deleteMode === 'permanent'
                      ? 'border-red-500 bg-red-50 text-red-900'
                      : 'border-[#E2E8F0] bg-white text-[#64748B]'
                  }`}
                >
                  <p className="font-semibold">Permanent Delete (Super Admin)</p>
                  <p className="mt-0.5 text-[11px]">
                    Irreversible removal of student data.
                  </p>
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="student-delete-reason"
                className="block text-xs font-medium text-[#0F172A]"
              >
                Reason for audit log (optional)
              </label>
              <textarea
                id="student-delete-reason"
                rows={2}
                maxLength={500}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="e.g. Student requested account closure or policy violation"
                className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            {deleteMode === 'permanent' && (
              <div className="space-y-1.5 rounded-lg border border-red-200 bg-red-50/60 p-3">
                <label
                  htmlFor="confirm-permanent-delete-email"
                  className="block text-xs font-semibold text-red-800"
                >
                  Type <span className="font-mono">{deleteTarget.email}</span> to
                  confirm permanent deletion:
                </label>
                <input
                  id="confirm-permanent-delete-email"
                  type="email"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={deleteTarget.email}
                  className="h-10 w-full rounded-lg border border-red-300 bg-white px-3 text-sm text-[#0F172A] focus:border-red-600 focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                isLoading={isDeleting}
                disabled={!permanentConfirmed}
                onClick={() => void handleConfirmDelete()}
                className="bg-red-600 hover:bg-red-700 disabled:opacity-50"
              >
                {deleteMode === 'permanent'
                  ? 'Permanently Delete Student'
                  : 'Deactivate & Revoke Access'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <CertificatePreviewModal
        certificate={previewCert}
        onClose={() => setPreviewCert(null)}
        onDownload={handleDownloadCert}
        isDownloading={
          Boolean(previewCert) && downloadingCertId === previewCert?.id
        }
      />
    </div>
  );
}
