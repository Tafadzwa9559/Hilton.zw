import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorCode } from './errors';

export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  error: {
    code: ErrorCode;
    details?: unknown;
  };
}

export function ok<T>(
  c: Context,
  data: T,
  message = 'Operation completed successfully',
  status: ContentfulStatusCode = 200,
) {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    message,
    data,
  };
  return c.json(payload, status);
}

export function fail(
  c: Context,
  message: string,
  code: ErrorCode,
  status: ContentfulStatusCode,
  details?: unknown,
) {
  const payload: ApiErrorResponse = {
    success: false,
    message,
    error: details !== undefined ? { code, details } : { code },
  };
  return c.json(payload, status);
}
