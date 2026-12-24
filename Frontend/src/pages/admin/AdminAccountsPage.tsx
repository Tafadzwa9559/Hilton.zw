import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  MailCheck,
  MailWarning,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { StudentAvatar } from '../../components/common/StudentAvatar';
import { EmptyState } from '../../components/common/EmptyState';
import {
  ErrorState,
  LoadingPanel,
  StatusAlert,
} from '../../components/common/StateBanner';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../services/api';
import type {
  ApiAccountStatus,
  ApiAccountStatusCounts,
  ApiAdminAccount,
  ApiAdminAccountDetail,
} from '../../types/api';
import { formatDate } from '../../utils/format';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { cn } from '../../utils/cn';

type StatusFilter = 'all' | ApiAccountStatus;
type DestructiveAction = 'reject' | 'suspend';

interface StatusMeta {
  label: string;
  tone: BadgeTone;
}

const STATUS_META: Record<ApiAccountStatus, StatusMeta> = {
  pending_verification: { label: 'Pending Verification', tone: 'neutral' },
  pending_approval: { label: 'Pending Approval', tone: 'amber' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  suspended: { label: 'Suspended', tone: 'danger' },
  deleted: { label: 'Deactivated', tone: 'danger' },
};

const FILTER_TABS: Array<{ key: StatusFilter; label: string }> = [
  { key: 'pending_approval', label: 'Pending Approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'pending_verification', label: 'Unverified' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'suspended', label: 'Suspended' },
  { key: 'all', label: 'All Accounts' },
];

function formatRoleLabel(role: ApiAdminAccount['role']): string {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'admin') return 'Admin';
  return 'Student';
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminAccountsPage() {
  useDocumentTitle('Account Management');
  const { profile: currentUser } = useAuth();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending_approval');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [accounts, setAccounts] = useState<ApiAdminAccount[]>([]);
  const [counts, setCounts] = useState<ApiAccountStatusCounts>({
    all: 0,
    pending_verification: 0,
    pending_approval: 0,
    approved: 0,
    rejected: 0,
    suspended: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Confirmation modal state for Reject / Suspend
  const [confirmTarget, setConfirmTarget] = useState<{
    account: ApiAdminAccount;
    action: DestructiveAction;
  } | null>(null);
  const [confirmReason, setConfirmReason] = useState('');
  const [isConfirmSubmitting, setIsConfirmSubmitting] = useState(false);

  // Detail modal state
  const [detailModalUserId, setDetailModalUserId] = useState<string | null>(null);
  const [accountDetail, setAccountDetail] = useState<ApiAdminAccountDetail | null>(
    null,
  );
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await adminApi.listAccounts({
        status: statusFilter,
        search: debouncedSearch || undefined,
      });
      setAccounts(data.accounts);
      setCounts(data.counts);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load user accounts right now.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, debouncedSearch]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const openDetails = async (userId: string) => {
    setDetailModalUserId(userId);
    setAccountDetail(null);
    setDetailError(null);
    setIsDetailLoading(true);
    try {
      const detail = await adminApi.getAccountDetail(userId);
      setAccountDetail(detail);
    } catch (err) {
      setDetailError(
        err instanceof Error
          ? err.message
          : 'Unable to load account details and audit history.',
      );
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleApprove = async (account: ApiAdminAccount) => {
    setBusyUserId(account.id);
    setActionMessage(null);
    try {
      await adminApi.approveAccount(account.id);
      setActionMessage({
        tone: 'success',
        text: `${account.full_name || account.email} has been approved and now has platform access.`,
      });
      await loadAccounts();
      if (detailModalUserId === account.id) {
        void openDetails(account.id);
      }
    } catch (err) {
      setActionMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to approve this account.',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleReactivate = async (account: ApiAdminAccount) => {
    setBusyUserId(account.id);
    setActionMessage(null);
    try {
      await adminApi.reactivateAccount(account.id);
      setActionMessage({
        tone: 'success',
        text: `${account.full_name || account.email} has been reactivated.`,
      });
      await loadAccounts();
      if (detailModalUserId === account.id) {
        void openDetails(account.id);
      }
    } catch (err) {
      setActionMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to reactivate this account.',
      });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDestructive = async () => {
    if (!confirmTarget) return;
    setIsConfirmSubmitting(true);
    setActionMessage(null);
    const { account, action } = confirmTarget;
    try {
      if (action === 'reject') {
        await adminApi.rejectAccount(account.id, confirmReason);
        setActionMessage({
          tone: 'success',
          text: `${account.full_name || account.email}'s registration has been rejected.`,
        });
      } else {
        await adminApi.suspendAccount(account.id, confirmReason);
        setActionMessage({
          tone: 'success',
          text: `${account.full_name || account.email}'s account has been suspended. Active access has been revoked.`,
        });
      }
      setConfirmTarget(null);
      setConfirmReason('');
      await loadAccounts();
      if (detailModalUserId === account.id) {
        void openDetails(account.id);
      }
    } catch (err) {
      setActionMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : `Unable to ${action} this account.`,
      });
    } finally {
      setIsConfirmSubmitting(false);
    }
  };

  const canModify = (account: ApiAdminAccount) =>
    account.role !== 'super_admin' && account.id !== currentUser?.id;

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Super Admin Governance"
        title="Account Management"
        description="Review verified registrations, approve eligible learners, and manage rejected or suspended accounts."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAccounts()}
            isLoading={isLoading}
          >
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          {
            label: 'Awaiting Approval',
            value: counts.pending_approval,
            icon: Clock,
            tone: 'bg-amber-50 text-amber-700',
            filter: 'pending_approval' as StatusFilter,
          },
          {
            label: 'Approved Accounts',
            value: counts.approved,
            icon: CheckCircle2,
            tone: 'bg-green-50 text-[#16A34A]',
            filter: 'approved' as StatusFilter,
          },
          {
            label: 'Rejected',
            value: counts.rejected,
            icon: XCircle,
            tone: 'bg-red-50 text-red-600',
            filter: 'rejected' as StatusFilter,
          },
          {
            label: 'Suspended',
            value: counts.suspended,
            icon: Ban,
            tone: 'bg-red-50 text-red-600',
            filter: 'suspended' as StatusFilter,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = statusFilter === item.filter;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setStatusFilter(item.filter)}
              className={cn(
                'text-left rounded-xl border bg-white p-4 shadow-2xs transition-colors',
                active
                  ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20'
                  : 'border-[#E2E8F0] hover:border-[#BFDBFE]',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs sm:text-sm font-medium text-[#64748B]">
                  {item.label}
                </p>
                <span
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg shrink-0',
                    item.tone,
                  )}
                  aria-hidden="true"
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#10243A] tabular-nums">
                {item.value}
              </p>
            </button>
          );
        })}
      </div>

      {actionMessage && (
        <StatusAlert tone={actionMessage.tone} message={actionMessage.text} />
      )}

      {/* Filter Tabs + Search Bar */}
      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-[#E2E8F0] p-4 sm:px-6 space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="flex flex-wrap gap-1.5"
              role="tablist"
              aria-label="Filter accounts by status"
            >
              {FILTER_TABS.map((tab) => {
                const count = counts[tab.key];
                const isSelected = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setStatusFilter(tab.key)}
                    className={cn(
                      'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                      isSelected
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#F8FAFC] text-[#64748B] hover:bg-[#EFF6FF] hover:text-[#1E40AF]',
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-[#0F172A] border border-[#E2E8F0]',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, email, or phone..."
                aria-label="Search accounts"
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="p-6">
            <LoadingPanel message="Loading account records..." />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorState
              title="Unable to load accounts"
              message={error}
              onRetry={() => void loadAccounts()}
            />
          </div>
        ) : accounts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching accounts"
              description={
                debouncedSearch
                  ? `No accounts matched "${debouncedSearch}" in this category.`
                  : 'There are currently no accounts with this approval status.'
              }
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="px-6 py-3">User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Registered</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Approval Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {accounts.map((account) => {
                    const statusMeta = STATUS_META[account.account_status];
                    const modifiable = canModify(account);
                    const isBusy = busyUserId === account.id;

                    return (
                      <tr
                        key={account.id}
                        className="hover:bg-[#F8FAFC]/70 transition-colors"
                      >
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <StudentAvatar
                              name={account.full_name || account.email}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-[#0F172A] truncate">
                                {account.full_name || 'Unnamed User'}
                              </p>
                              <p className="text-xs text-[#64748B] truncate">
                                {account.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <Badge
                            tone={
                              account.role === 'super_admin'
                                ? 'primary'
                                : account.role === 'admin'
                                  ? 'amber'
                                  : 'neutral'
                            }
                          >
                            {formatRoleLabel(account.role)}
                          </Badge>
                        </td>

                        <td className="px-4 py-3.5 text-[#64748B] whitespace-nowrap">
                          {formatDate(account.created_at)}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {account.email_verified ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#16A34A]">
                              <MailCheck
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              Verified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                              <MailWarning
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              Unverified
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <Badge tone={statusMeta.tone}>
                            {statusMeta.label}
                          </Badge>
                        </td>

                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void openDetails(account.id)}
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              Details
                            </Button>

                            {modifiable &&
                              account.account_status === 'pending_approval' &&
                              account.email_verified && (
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  isLoading={isBusy}
                                  onClick={() => void handleApprove(account)}
                                >
                                  <UserCheck
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Approve
                                </Button>
                              )}

                            {modifiable &&
                              (account.account_status === 'pending_approval' ||
                                account.account_status ===
                                  'pending_verification') && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setConfirmReason('');
                                    setConfirmTarget({
                                      account,
                                      action: 'reject',
                                    });
                                  }}
                                >
                                  Reject
                                </Button>
                              )}

                            {modifiable &&
                              account.account_status === 'approved' && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setConfirmReason('');
                                    setConfirmTarget({
                                      account,
                                      action: 'suspend',
                                    });
                                  }}
                                >
                                  Suspend
                                </Button>
                              )}

                            {modifiable &&
                              (account.account_status === 'suspended' ||
                                account.account_status === 'rejected') &&
                              account.email_verified && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  isLoading={isBusy}
                                  onClick={() => void handleReactivate(account)}
                                >
                                  <RotateCcw
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Reactivate
                                </Button>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Card List */}
            <div className="divide-y divide-[#E2E8F0] lg:hidden">
              {accounts.map((account) => {
                const statusMeta = STATUS_META[account.account_status];
                const modifiable = canModify(account);
                const isBusy = busyUserId === account.id;

                return (
                  <div key={account.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <StudentAvatar
                          name={account.full_name || account.email}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0F172A] truncate">
                            {account.full_name || 'Unnamed User'}
                          </p>
                          <p className="text-xs text-[#64748B] truncate">
                            {account.email}
                          </p>
                        </div>
                      </div>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#64748B]">
                      <span>Role: {formatRoleLabel(account.role)}</span>
                      <span>Joined {formatDate(account.created_at)}</span>
                      <span
                        className={
                          account.email_verified
                            ? 'text-[#16A34A] font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {account.email_verified
                          ? 'Email Verified'
                          : 'Email Unverified'}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void openDetails(account.id)}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Details
                      </Button>

                      {modifiable &&
                        account.account_status === 'pending_approval' &&
                        account.email_verified && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            isLoading={isBusy}
                            onClick={() => void handleApprove(account)}
                          >
                            <UserCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Approve
                          </Button>
                        )}

                      {modifiable &&
                        (account.account_status === 'pending_approval' ||
                          account.account_status === 'pending_verification') && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                              setConfirmReason('');
                              setConfirmTarget({ account, action: 'reject' });
                            }}
                          >
                            Reject
                          </Button>
                        )}

                      {modifiable && account.account_status === 'approved' && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => {
                            setConfirmReason('');
                            setConfirmTarget({ account, action: 'suspend' });
                          }}
                        >
                          Suspend
                        </Button>
                      )}

                      {modifiable &&
                        (account.account_status === 'suspended' ||
                          account.account_status === 'rejected') &&
                        account.email_verified && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            isLoading={isBusy}
                            onClick={() => void handleReactivate(account)}
                          >
                            <RotateCcw
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Reactivate
                          </Button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>

      {/* Confirmation Dialog for Reject / Suspend */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-account-action-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isConfirmSubmitting) {
              setConfirmTarget(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xl space-y-5">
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
                    id="confirm-account-action-title"
                    className="text-lg font-semibold text-[#10243A]"
                  >
                    {confirmTarget.action === 'reject'
                      ? 'Reject Registration'
                      : 'Suspend Account'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
                    {confirmTarget.action === 'reject'
                      ? 'This user will be blocked from signing in and shown a rejection notice.'
                      : 'Suspending this account immediately revokes platform access, including active sessions.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close confirmation dialog"
                disabled={isConfirmSubmitting}
                onClick={() => setConfirmTarget(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
              <p className="font-semibold text-[#10243A]">
                {confirmTarget.account.full_name || 'Unnamed User'}
              </p>
              <p className="text-[#64748B] break-all">
                {confirmTarget.account.email}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="account-action-reason"
                className="block text-xs font-medium text-[#0F172A]"
              >
                Audit note / reason (optional)
              </label>
              <textarea
                id="account-action-reason"
                rows={3}
                maxLength={500}
                value={confirmReason}
                onChange={(e) => setConfirmReason(e.target.value)}
                placeholder="Record an internal reason for the approval audit log..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={isConfirmSubmitting}
                onClick={() => setConfirmTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                isLoading={isConfirmSubmitting}
                onClick={() => void handleConfirmDestructive()}
                className="bg-red-600 hover:bg-red-700"
              >
                {confirmTarget.action === 'reject'
                  ? 'Confirm Rejection'
                  : 'Confirm Suspension'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Account Detail & Approval Audit History Modal */}
      {detailModalUserId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setDetailModalUserId(null);
            }
          }}
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"
                  aria-hidden="true"
                >
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <h2
                    id="account-detail-title"
                    className="text-lg font-semibold text-[#10243A]"
                  >
                    Account Details &amp; Audit History
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Verification status and Super Admin approval trail
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close account details"
                onClick={() => setDetailModalUserId(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {isDetailLoading ? (
              <LoadingPanel message="Loading account details..." />
            ) : detailError ? (
              <ErrorState
                title="Unable to load details"
                message={detailError}
                onRetry={() => void openDetails(detailModalUserId)}
              />
            ) : accountDetail ? (
              <div className="space-y-5">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div>
                    <p className="text-[#64748B]">Full Name</p>
                    <p className="mt-0.5 font-semibold text-[#10243A]">
                      {accountDetail.account.full_name || 'Unnamed User'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Email Address</p>
                    <p className="mt-0.5 font-medium text-[#0F172A] break-all">
                      {accountDetail.account.email}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Phone Number</p>
                    <p className="mt-0.5 font-medium text-[#0F172A]">
                      {accountDetail.account.phone_number || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Role</p>
                    <p className="mt-0.5 font-medium text-[#0F172A]">
                      {formatRoleLabel(accountDetail.account.role)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Email Verification</p>
                    <p className="mt-0.5 font-medium text-[#0F172A]">
                      {accountDetail.account.email_verified
                        ? `Verified (${formatTimestamp(accountDetail.account.email_verified_at)})`
                        : 'Pending email verification'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Approval Status</p>
                    <div className="mt-1">
                      <Badge
                        tone={
                          STATUS_META[accountDetail.account.account_status].tone
                        }
                      >
                        {
                          STATUS_META[accountDetail.account.account_status]
                            .label
                        }
                      </Badge>
                    </div>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Registered On</p>
                    <p className="mt-0.5 font-medium text-[#0F172A]">
                      {formatTimestamp(accountDetail.account.created_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#64748B]">Approved On</p>
                    <p className="mt-0.5 font-medium text-[#0F172A]">
                      {formatTimestamp(accountDetail.account.approved_at)}
                    </p>
                  </div>
                  {accountDetail.account.status_reason && (
                    <div className="sm:col-span-2">
                      <p className="text-[#64748B]">Latest Status Note</p>
                      <p className="mt-0.5 text-[#0F172A]">
                        {accountDetail.account.status_reason}
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-[#10243A]">
                    Approval Audit Log
                  </h3>
                  {accountDetail.approval_logs.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#E2E8F0] p-4 text-center text-xs text-[#64748B]">
                      No Super Admin approval actions recorded for this account yet.
                    </p>
                  ) : (
                    <ol className="space-y-2">
                      {accountDetail.approval_logs.map((entry) => (
                        <li
                          key={entry.id}
                          className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#10243A]">
                              {STATUS_META[entry.previous_status]?.label ??
                                entry.previous_status}{' '}
                              &rarr;{' '}
                              {STATUS_META[entry.new_status]?.label ??
                                entry.new_status}
                            </span>
                            <span className="text-[#64748B]">
                              {formatTimestamp(entry.created_at)}
                            </span>
                          </div>
                          <p className="text-[#64748B]">
                            Performed by{' '}
                            <span className="font-medium text-[#0F172A]">
                              {entry.actor_name || entry.actor_email || 'Super Admin'}
                            </span>
                          </p>
                          {entry.reason && (
                            <p className="text-[#0F172A]">
                              Note: {entry.reason}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            ) : null}

            <div className="flex justify-end pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDetailModalUserId(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
