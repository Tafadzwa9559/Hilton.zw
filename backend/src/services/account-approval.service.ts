import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AccountApprovalLog,
  AccountStatus,
  AuthenticatedUser,
  Profile,
} from '../types';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors';

export interface AccountStatusCounts {
  all: number;
  pending_verification: number;
  pending_approval: number;
  approved: number;
  rejected: number;
  suspended: number;
  deleted: number;
}

export interface NormalizedAccountProfile extends Profile {
  account_status: AccountStatus;
  email_verified: boolean;
}

export interface AccountListResult {
  accounts: NormalizedAccountProfile[];
  counts: AccountStatusCounts;
}

export interface AccountDetailResult {
  account: NormalizedAccountProfile;
  approval_logs: AccountApprovalLog[];
}

export interface AccountActionResult {
  account: NormalizedAccountProfile;
  log: AccountApprovalLog;
}

function normalizeProfile(row: Profile): NormalizedAccountProfile {
  const status: AccountStatus = row.account_status ?? 'approved';
  const emailVerified =
    typeof row.email_verified === 'boolean'
      ? row.email_verified
      : status !== 'pending_verification';

  return {
    ...row,
    account_status: status,
    email_verified: emailVerified,
    email_verified_at: row.email_verified_at ?? null,
    approved_by: row.approved_by ?? null,
    approved_at: row.approved_at ?? null,
    status_updated_at: row.status_updated_at ?? null,
    status_reason: row.status_reason ?? null,
  };
}

export class AccountApprovalService {
  async listAccounts(
    adminSupabase: SupabaseClient,
    filters: { status?: 'all' | AccountStatus; search?: string } = {},
  ): Promise<AccountListResult> {
    const { data, error } = await adminSupabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .returns<Profile[]>();

    if (error) {
      throw new AppError(
        'Failed to retrieve user accounts',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    const normalized = (data ?? []).map(normalizeProfile);

    const counts: AccountStatusCounts = {
      all: normalized.length,
      pending_verification: 0,
      pending_approval: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
      deleted: 0,
    };

    for (const acc of normalized) {
      counts[acc.account_status] += 1;
    }

    let filtered = normalized;
    if (filters.status && filters.status !== 'all') {
      filtered = filtered.filter((acc) => acc.account_status === filters.status);
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      filtered = filtered.filter(
        (acc) =>
          acc.full_name.toLowerCase().includes(q) ||
          acc.email.toLowerCase().includes(q) ||
          (acc.phone_number ?? '').toLowerCase().includes(q) ||
          acc.role.toLowerCase().includes(q),
      );
    }

    return { accounts: filtered, counts };
  }

  async getAccountDetail(
    adminSupabase: SupabaseClient,
    userId: string,
  ): Promise<AccountDetailResult> {
    const { data: profile, error } = await adminSupabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle<Profile>();

    if (error) {
      throw new AppError(
        'Failed to retrieve account details',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    if (!profile) {
      throw notFound('Account not found');
    }

    const { data: logs, error: logError } = await adminSupabase
      .from('account_approval_logs')
      .select(
        'id, target_user_id, actor_user_id, previous_status, new_status, reason, created_at',
      )
      .eq('target_user_id', userId)
      .order('created_at', { ascending: false })
      .returns<AccountApprovalLog[]>();

    if (logError) {
      throw new AppError(
        'Failed to retrieve account approval history',
        'DATABASE_ERROR',
        500,
        logError.message,
      );
    }

    const rawLogs = logs ?? [];
    const actorIds = Array.from(new Set(rawLogs.map((l) => l.actor_user_id)));
    const actorMap = new Map<string, { full_name: string; email: string }>();

    if (actorIds.length > 0) {
      const { data: actors } = await adminSupabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', actorIds)
        .returns<Pick<Profile, 'id' | 'full_name' | 'email'>[]>();

      for (const actor of actors ?? []) {
        actorMap.set(actor.id, {
          full_name: actor.full_name,
          email: actor.email,
        });
      }
    }

    const enrichedLogs: AccountApprovalLog[] = rawLogs.map((entry) => {
      const actor = actorMap.get(entry.actor_user_id);
      return {
        ...entry,
        actor_name: actor?.full_name,
        actor_email: actor?.email,
      };
    });

    return {
      account: normalizeProfile(profile),
      approval_logs: enrichedLogs,
    };
  }

  async approveAccount(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    targetUserId: string,
    reason?: string,
  ): Promise<AccountActionResult> {
    const target = await this.loadTargetForTransition(
      adminSupabase,
      actor,
      targetUserId,
    );

    if (!target.email_verified || target.account_status === 'pending_verification') {
      throw badRequest(
        'Cannot approve this account until the user has verified their email address.',
      );
    }

    if (target.account_status === 'approved') {
      throw conflict('Account is already approved');
    }

    return this.applyStatusChange(adminSupabase, actor, target, 'approved', reason);
  }

  async rejectAccount(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    targetUserId: string,
    reason?: string,
  ): Promise<AccountActionResult> {
    const target = await this.loadTargetForTransition(
      adminSupabase,
      actor,
      targetUserId,
    );

    if (target.account_status === 'rejected') {
      throw conflict('Account is already rejected');
    }

    return this.applyStatusChange(adminSupabase, actor, target, 'rejected', reason);
  }

  async suspendAccount(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    targetUserId: string,
    reason?: string,
  ): Promise<AccountActionResult> {
    const target = await this.loadTargetForTransition(
      adminSupabase,
      actor,
      targetUserId,
    );

    if (target.account_status === 'suspended') {
      throw conflict('Account is already suspended');
    }

    return this.applyStatusChange(adminSupabase, actor, target, 'suspended', reason);
  }

  async reactivateAccount(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    targetUserId: string,
    reason?: string,
  ): Promise<AccountActionResult> {
    const target = await this.loadTargetForTransition(
      adminSupabase,
      actor,
      targetUserId,
    );

    if (
      target.account_status !== 'suspended' &&
      target.account_status !== 'rejected'
    ) {
      throw badRequest(
        'Only suspended or rejected accounts can be reactivated.',
      );
    }

    if (!target.email_verified) {
      throw badRequest(
        'Cannot reactivate an account whose email address has not been verified.',
      );
    }

    return this.applyStatusChange(adminSupabase, actor, target, 'approved', reason);
  }

  private async loadTargetForTransition(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    targetUserId: string,
  ): Promise<NormalizedAccountProfile> {
    if (actor.id === targetUserId) {
      throw badRequest('You cannot modify the approval status of your own account.');
    }

    const { data, error } = await adminSupabase
      .from('profiles')
      .select('*')
      .eq('id', targetUserId)
      .maybeSingle<Profile>();

    if (error) {
      throw new AppError(
        'Failed to load target account',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    if (!data) {
      throw notFound('Account not found');
    }

    if (data.role === 'super_admin') {
      throw forbidden(
        'Super Admin accounts cannot be modified through account approval controls.',
      );
    }

    return normalizeProfile(data);
  }

  private async applyStatusChange(
    adminSupabase: SupabaseClient,
    actor: AuthenticatedUser,
    target: NormalizedAccountProfile,
    newStatus: AccountStatus,
    reason?: string,
  ): Promise<AccountActionResult> {
    const now = new Date().toISOString();
    const cleanedReason = reason?.trim() ? reason.trim() : null;

    const updatePayload: Record<string, unknown> = {
      account_status: newStatus,
      status_updated_at: now,
      status_reason: cleanedReason,
    };

    if (newStatus === 'approved') {
      updatePayload.approved_by = actor.id;
      updatePayload.approved_at = now;
    }

    const { data: updated, error: updateError } = await adminSupabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', target.id)
      .select('*')
      .single<Profile>();

    if (updateError || !updated) {
      throw new AppError(
        'Failed to update account approval status',
        'DATABASE_ERROR',
        500,
        updateError?.message,
      );
    }

    const { data: logRow, error: logError } = await adminSupabase
      .from('account_approval_logs')
      .insert({
        target_user_id: target.id,
        actor_user_id: actor.id,
        previous_status: target.account_status,
        new_status: newStatus,
        reason: cleanedReason,
      })
      .select(
        'id, target_user_id, actor_user_id, previous_status, new_status, reason, created_at',
      )
      .single<AccountApprovalLog>();

    if (logError || !logRow) {
      throw new AppError(
        'Failed to record account approval audit log',
        'DATABASE_ERROR',
        500,
        logError?.message,
      );
    }

    return {
      account: normalizeProfile(updated),
      log: {
        ...logRow,
        actor_name: actor.profile.full_name,
        actor_email: actor.email,
      },
    };
  }
}
