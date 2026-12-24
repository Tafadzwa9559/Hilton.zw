import type { MiddlewareHandler } from 'hono';
import type { AppBindings } from '../types/env';
import { isAdminRole, isSuperAdminRole } from '../types';
import { AppError, forbidden, unauthorized } from '../utils/errors';

/**
 * Enforces that the authenticated user's email is verified AND their account
 * has been approved by a Super Admin (`account_status === 'approved'`).
 *
 * Runs on every protected API request so pending, rejected, or subsequently
 * suspended accounts are immediately blocked even if they hold an active JWT.
 */
export const requireApprovedAccount: MiddlewareHandler<AppBindings> = async (
  c,
  next,
) => {
  const authUser = c.get('authUser');

  if (!authUser) {
    throw unauthorized('Authentication required');
  }

  if (authUser.accountStatus === 'deleted') {
    throw new AppError(
      'This account has been deactivated. Please contact support.',
      'ACCOUNT_DELETED',
      403,
    );
  }

  if (authUser.accountStatus === 'suspended') {
    throw new AppError(
      'Your account has been suspended. Please contact support.',
      'ACCOUNT_SUSPENDED',
      403,
    );
  }

  if (authUser.accountStatus === 'rejected') {
    throw new AppError(
      'Your registration has not been approved. Please contact support.',
      'ACCOUNT_REJECTED',
      403,
    );
  }

  if (!authUser.emailVerified || authUser.accountStatus === 'pending_verification') {
    throw new AppError(
      'Please verify your email address.',
      'EMAIL_NOT_VERIFIED',
      403,
    );
  }

  if (authUser.accountStatus === 'pending_approval') {
    throw new AppError(
      'Your account has been verified and is awaiting Super Admin approval.',
      'ACCOUNT_PENDING_APPROVAL',
      403,
    );
  }

  if (authUser.accountStatus !== 'approved') {
    throw forbidden('Account is not authorized to access this resource');
  }

  await next();
};

/**
 * Ensures the authenticated user strictly holds the 'student' role.
 * Prevents administrators from accessing student-only learning endpoints.
 * Must be registered after createAuthMiddleware.
 */
export const studentMiddleware: MiddlewareHandler<AppBindings> = async (
  c,
  next,
) => {
  const authUser = c.get('authUser');

  if (!authUser) {
    throw unauthorized('Authentication required');
  }

  if (authUser.role !== 'student') {
    throw forbidden(
      'Administrator accounts cannot access the student portal. Please use the Admin Console.',
    );
  }

  await next();
};

/**
 * Ensures the authenticated user has an administrative role ('admin' or 'super_admin').
 * Must be registered after createAuthMiddleware.
 */
export const adminMiddleware: MiddlewareHandler<AppBindings> = async (c, next) => {
  const authUser = c.get('authUser');

  if (!authUser) {
    throw unauthorized('Authentication required');
  }

  if (!isAdminRole(authUser.role)) {
    throw forbidden(
      'Administrator privileges required. Student accounts must use the Student Portal.',
    );
  }

  await next();
};

/**
 * Ensures the authenticated user is specifically the Super Admin ('super_admin').
 * Required for sensitive Mux video asset operations and account approval actions.
 */
export const superAdminMiddleware: MiddlewareHandler<AppBindings> = async (
  c,
  next,
) => {
  const authUser = c.get('authUser');

  if (!authUser) {
    throw unauthorized('Authentication required');
  }

  if (!isSuperAdminRole(authUser.role)) {
    throw forbidden('Super Admin privileges required for this operation');
  }

  await next();
};
