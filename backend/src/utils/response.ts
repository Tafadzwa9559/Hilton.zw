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
    request_id?: string;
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
  requestId?: string,
) {
  const errorObj: ApiErrorResponse['error'] = { code };
  if (requestId) {
    errorObj.request_id = requestId;
  }
  if (details !== undefined) {
    errorObj.details = details;
  }

  const payload: ApiErrorResponse = {
    success: false,
    message,
    error: errorObj,
  };
  return c.json(payload, status);
}
