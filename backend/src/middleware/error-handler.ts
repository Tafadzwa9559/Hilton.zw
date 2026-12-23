import type { ErrorHandler } from 'hono';
import { ZodError } from 'zod';
import type { AppBindings } from '../types/env';
import { isProduction } from '../config/env';
import { AppError } from '../utils/errors';
import { fail } from '../utils/response';

export const errorHandler: ErrorHandler<AppBindings> = (err, c) => {
  if (err instanceof AppError) {
    const details = isProduction(c.env) && err.status >= 500 ? undefined : err.details;
    const message =
      isProduction(c.env) && err.status >= 500
        ? 'An internal server error occurred'
        : err.message;
    return fail(c, message, err.code, err.status, details);
  }

  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return fail(c, 'Request validation failed', 'VALIDATION_ERROR', 400, fieldErrors);
  }

  if (!isProduction(c.env)) {
    console.error('[Hilton.zw API] Unhandled error:', err);
  }

  return fail(c, 'An unexpected error occurred', 'INTERNAL_ERROR', 500);
};
