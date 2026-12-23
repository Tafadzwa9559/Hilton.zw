import type { MiddlewareHandler } from 'hono';
import type { AppBindings } from '../types/env';
import { isAdminRole, isSuperAdminRole } from '../types';
import { forbidden, unauthorized } from '../utils/errors';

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
    throw forbidden('Administrator privileges required');
  }

  await next();
};

/**
 * Ensures the authenticated user is specifically the Super Admin ('super_admin').
 * Required for sensitive Mux video asset creation and deletion operations.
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
    throw forbidden('Super Admin privileges required for video asset operations');
  }

  await next();
};
