import {
  isAdminRole,
  type ApiAccountStatus,
  type ApiProfile,
  type ApiUserRole,
} from '../types/api';

export type AuthPortal = 'student' | 'admin';

/**
 * Initial interface gate passcode required before revealing the one-time
 * Super Admin initialization screen. This is strictly a UX gate; real
 * authorization is enforced server-side via SUPER_ADMIN_SETUP_SECRET and
 * PostgreSQL's single-super-admin unique index.
 */
const INIT_ADMIN_PASSCODE = 'Hilton.zw';

export const ACCOUNT_STATUS_MESSAGES: Record<ApiAccountStatus, string> = {
  pending_verification: 'Please verify your email address.',
  pending_approval:
    'Your account has been verified and is awaiting Super Admin approval.',
  approved: '',
  rejected: 'Your registration has not been approved. Please contact support.',
  suspended: 'Your account has been suspended. Please contact support.',
  deleted: 'This account has been deactivated. Please contact support.',
};

export function getAccountStatusMessage(status: ApiAccountStatus): string {
  return ACCOUNT_STATUS_MESSAGES[status] ?? 'Your account is not authorized to sign in.';
}

export class PortalRoleMismatchError extends Error {
  public readonly targetPortal: AuthPortal;
  public readonly redirectPath: string;

  constructor(targetPortal: AuthPortal, message: string) {
    super(message);
    this.name = 'PortalRoleMismatchError';
    this.targetPortal = targetPortal;
    this.redirectPath = targetPortal === 'admin' ? '/admin/login' : '/login';
  }
}

export class AccountStatusError extends Error {
  public readonly accountStatus: ApiAccountStatus;

  constructor(accountStatus: ApiAccountStatus, message?: string) {
    super(message || getAccountStatusMessage(accountStatus));
    this.name = 'AccountStatusError';
    this.accountStatus = accountStatus;
  }
}

/**
 * Resolves the effective account approval status combining the database
 * profile columns and Supabase Auth's email_confirmed_at flag.
 *
 * A verified email NEVER automatically approves an account; it only advances
 * `pending_verification` -> `pending_approval`.
 */
export function resolveEffectiveAccountStatus(
  profile: Pick<ApiProfile, 'account_status' | 'email_verified'> | null | undefined,
  emailConfirmed?: boolean,
): ApiAccountStatus {
  if (!profile) {
    return emailConfirmed === false ? 'pending_verification' : 'pending_approval';
  }

  const dbStatus = profile.account_status;
  const verified = Boolean(emailConfirmed || profile.email_verified);

  if (dbStatus === 'deleted') return 'deleted';
  if (dbStatus === 'suspended') return 'suspended';
  if (dbStatus === 'rejected') return 'rejected';

  if (dbStatus === 'pending_verification') {
    return verified ? 'pending_approval' : 'pending_verification';
  }

  if (dbStatus === 'pending_approval') {
    return verified ? 'pending_approval' : 'pending_verification';
  }

  if (dbStatus === 'approved') {
    if (profile.email_verified === false && emailConfirmed === false) {
      return 'pending_verification';
    }
    return 'approved';
  }

  // Pre-migration fallback when account_status column does not exist yet
  if (emailConfirmed === false) {
    return 'pending_verification';
  }
  return 'approved';
}

export function isAccountApproved(
  profile: Pick<ApiProfile, 'account_status' | 'email_verified'> | null | undefined,
  emailConfirmed?: boolean,
): boolean {
  return resolveEffectiveAccountStatus(profile, emailConfirmed) === 'approved';
}

/**
 * Enforces that an account is BOTH email-verified and Super Admin-approved.
 * Throws AccountStatusError with the exact status message otherwise.
 */
export function assertAccountApproved(
  profile: Pick<ApiProfile, 'account_status' | 'email_verified'>,
  emailConfirmed?: boolean,
): void {
  const effectiveStatus = resolveEffectiveAccountStatus(profile, emailConfirmed);
  if (effectiveStatus !== 'approved') {
    throw new AccountStatusError(
      effectiveStatus,
      getAccountStatusMessage(effectiveStatus),
    );
  }
}

/**
 * Validates that a user's trusted database role matches the portal they are
 * signing into. Throws PortalRoleMismatchError with a friendly redirect hint
 * when an account attempts to sign into the wrong portal.
 */
export function assertPortalRoleAccess(
  role: ApiUserRole | string | null | undefined,
  portal: AuthPortal,
): void {
  if (portal === 'student') {
    if (isAdminRole(role)) {
      throw new PortalRoleMismatchError(
        'admin',
        'Administrator accounts cannot sign in on the Student Portal. Please use the Admin Console Login.',
      );
    }
    if (role !== 'student') {
      throw new Error(
        'Your account profile could not be verified as a student account. Please contact support.',
      );
    }
    return;
  }

  // portal === 'admin'
  if (!isAdminRole(role)) {
    throw new PortalRoleMismatchError(
      'student',
      'Student accounts cannot access the Admin Console. Please sign in on the Student Login page.',
    );
  }
}

/**
 * Verifies the exact case-sensitive initialization passcode for the
 * Initialize Admin interface gate dialog.
 */
export function verifyInitPasscode(
  input: string,
): { ok: true } | { ok: false; error: string } {
  if (!input) {
    return {
      ok: false,
      error: 'Please enter the initialization passcode to continue.',
    };
  }

  if (input !== INIT_ADMIN_PASSCODE) {
    return {
      ok: false,
      error: 'Incorrect initialization passcode. Please try again.',
    };
  }

  return { ok: true };
}
