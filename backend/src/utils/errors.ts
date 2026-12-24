import type { ContentfulStatusCode } from 'hono/utils/http-status';

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_PENDING_APPROVAL'
  | 'ACCOUNT_REJECTED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_DELETED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'LESSON_LOCKED'
  | 'ENROLLMENT_REQUIRED'
  | 'PROGRESS_THRESHOLD_NOT_MET'
  | 'ASSESSMENT_REQUIRED'
  | 'ASSESSMENT_NOT_READY'
  | 'ATTEMPT_ALREADY_SUBMITTED'
  | 'INVALID_SESSION'
  | 'INVALID_WEBHOOK_SECRET'
  | 'SETUP_DISABLED'
  | 'SUPER_ADMIN_ALREADY_EXISTS'
  | 'CONFIGURATION_ERROR'
  | 'MUX_CONFIG_ERROR'
  | 'MUX_AUTH_ERROR'
  | 'MUX_UPLOAD_ERROR'
  | 'MUX_API_ERROR'
  | 'MUX_SIGNING_ERROR'
  | 'DATABASE_ERROR'
  | 'EXTERNAL_SERVICE_ERROR'
  | 'INTERNAL_ERROR';

export interface AppErrorOptions {
  details?: unknown;
  operation?: string;
  internalMessage?: string;
}

export class AppError extends Error {
  public readonly status: ContentfulStatusCode;
  public readonly code: ErrorCode;
  public readonly details?: unknown;
  public readonly operation?: string;
  public readonly internalMessage?: string;

  constructor(
    message: string,
    code: ErrorCode,
    status: ContentfulStatusCode,
    detailsOrOptions?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;

    if (
      detailsOrOptions &&
      typeof detailsOrOptions === 'object' &&
      !Array.isArray(detailsOrOptions) &&
      ('operation' in detailsOrOptions ||
        'internalMessage' in detailsOrOptions ||
        'details' in detailsOrOptions)
    ) {
      const opts = detailsOrOptions as AppErrorOptions;
      this.details = opts.details;
      this.operation = opts.operation;
      this.internalMessage = opts.internalMessage;
    } else {
      this.details = detailsOrOptions;
    }
  }
}

export function badRequest(message: string, details?: unknown): AppError {
  return new AppError(message, 'BAD_REQUEST', 400, details);
}

export function validationError(message: string, details?: unknown): AppError {
  return new AppError(message, 'VALIDATION_ERROR', 400, details);
}

export function unauthorized(message = 'Authentication required'): AppError {
  return new AppError(message, 'UNAUTHORIZED', 401);
}

export function forbidden(message = 'You do not have permission to perform this action'): AppError {
  return new AppError(message, 'FORBIDDEN', 403);
}

export function notFound(message = 'Resource not found'): AppError {
  return new AppError(message, 'NOT_FOUND', 404);
}

export function conflict(message: string, details?: unknown): AppError {
  return new AppError(message, 'CONFLICT', 409, details);
}
