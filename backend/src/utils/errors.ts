import type { ContentfulStatusCode } from 'hono/utils/http-status';

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'LESSON_LOCKED'
  | 'ENROLLMENT_REQUIRED'
  | 'PROGRESS_THRESHOLD_NOT_MET'
  | 'INVALID_SESSION'
  | 'INVALID_WEBHOOK_SECRET'
  | 'SETUP_DISABLED'
  | 'SUPER_ADMIN_ALREADY_EXISTS'
  | 'CONFIGURATION_ERROR'
  | 'EXTERNAL_SERVICE_ERROR'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  public readonly status: ContentfulStatusCode;
  public readonly code: ErrorCode;
  public readonly details?: unknown;

  constructor(
    message: string,
    code: ErrorCode,
    status: ContentfulStatusCode,
    details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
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
