import type { ErrorHandler } from 'hono';
import { ZodError } from 'zod';
import type { AppBindings } from '../types/env';
import { isProduction } from '../config/env';
import { AppError, type ErrorCode } from '../utils/errors';
import { fail } from '../utils/response';

/**
 * Operational 5xx error codes whose messages are intentionally safe to return
 * to the frontend (never contain secrets, keys, SQL, or stack traces).
 */
const SAFE_CLIENT_MESSAGE_CODES = new Set<ErrorCode>([
  'CONFIGURATION_ERROR',
  'MUX_CONFIG_ERROR',
  'MUX_AUTH_ERROR',
  'MUX_UPLOAD_ERROR',
  'MUX_API_ERROR',
  'MUX_SIGNING_ERROR',
  'DATABASE_ERROR',
  'EXTERNAL_SERVICE_ERROR',
]);

const SENSITIVE_TEXT_PATTERN =
  /(bearer\s+[a-z0-9._-]+|basic\s+[a-z0-9+/=]+|sb_secret_[a-z0-9_-]+|-----begin [a-z0-9 ]*private key-----[\s\S]*?-----end [a-z0-9 ]*private key-----)/gi;

export function sanitizeLogString(value: unknown): string {
  const text =
    typeof value === 'string'
      ? value
      : value instanceof Error
        ? value.message
        : String(value ?? '');
  return text.replace(SENSITIVE_TEXT_PATTERN, '[REDACTED]').slice(0, 600);
}

export const errorHandler: ErrorHandler<AppBindings> = (err, c) => {
  const requestId =
    c.get('requestId') ||
    c.req.header('cf-ray') ||
    c.req.header('x-request-id') ||
    crypto.randomUUID();

  c.header('X-Request-Id', requestId);

  const method = c.req.method;
  const path = c.req.path;

  if (err instanceof AppError) {
    const shouldLog = err.status >= 500 || err.code.startsWith('MUX_');
    if (shouldLog) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'api_app_error',
          request_id: requestId,
          method,
          path,
          status: err.status,
          code: err.code,
          operation: err.operation ?? 'unknown',
          error_type: err.name,
          error_message: sanitizeLogString(err.internalMessage ?? err.message),
        }),
      );
    }

    const details =
      isProduction(c.env) && err.status >= 500 ? undefined : err.details;
    const message =
      isProduction(c.env) &&
      err.status >= 500 &&
      !SAFE_CLIENT_MESSAGE_CODES.has(err.code)
        ? 'An internal server error occurred'
        : err.message;

    return fail(c, message, err.code, err.status, details, requestId);
  }

  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return fail(
      c,
      'Request validation failed',
      'VALIDATION_ERROR',
      400,
      fieldErrors,
      requestId,
    );
  }

  const errorType = err instanceof Error ? err.name : typeof err;
  const errorMessage = sanitizeLogString(err);

  console.error(
    JSON.stringify({
      level: 'error',
      event: 'api_unhandled_error',
      request_id: requestId,
      method,
      path,
      status: 500,
      code: 'INTERNAL_ERROR',
      operation: `${method} ${path}`,
      error_type: errorType,
      error_message: errorMessage,
    }),
  );

  return fail(
    c,
    'An unexpected error occurred',
    'INTERNAL_ERROR',
    500,
    undefined,
    requestId,
  );
};
