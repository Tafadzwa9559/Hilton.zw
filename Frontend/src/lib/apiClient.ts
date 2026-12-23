import { frontendEnv } from './env';
import { supabase } from './supabase';
import type { ApiEnvelope, ApiErrorCode } from '../types/api';

export class ApiClientError extends Error {
  public readonly code: ApiErrorCode;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(
    message: string,
    code: ApiErrorCode,
    status: number,
    details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

type UnauthorizedHandler = () => void;
type TokenProvider = () => Promise<string | null>;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export function registerUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

async function defaultTokenProvider(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  accessToken?: string | null;
  baseUrl?: string;
  fetcher?: typeof fetch;
  tokenProvider?: TokenProvider;
}

/**
 * Centralized HTTP client for the Hilton.zw Cloudflare Worker API.
 * Automatically attaches the Supabase Bearer access token on protected calls,
 * parses standard API envelopes, and notifies the auth layer on expired sessions.
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    auth = true,
    headers: customHeaders,
    signal,
    accessToken,
    baseUrl = frontendEnv.apiBaseUrl,
    fetcher = fetch,
    tokenProvider = defaultTokenProvider,
  } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...customHeaders,
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token =
      accessToken !== undefined ? accessToken : await tokenProvider();
    if (!token) {
      unauthorizedHandler?.();
      throw new ApiClientError(
        'Your session has expired. Please sign in again.',
        'UNAUTHORIZED',
        401,
      );
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetcher(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(
      'Unable to reach the Hilton.zw API server. Please check your connection and try again.',
      'NETWORK_ERROR',
      0,
    );
  }

  let parsed: ApiEnvelope<T> | null = null;
  try {
    parsed = (await response.json()) as ApiEnvelope<T>;
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed || !parsed.success) {
    const code: ApiErrorCode =
      parsed && !parsed.success && parsed.error?.code
        ? parsed.error.code
        : response.status === 401
          ? 'UNAUTHORIZED'
          : response.status === 403
            ? 'FORBIDDEN'
            : response.status === 404
              ? 'NOT_FOUND'
              : 'INTERNAL_ERROR';

    const message =
      parsed && !parsed.success && parsed.message
        ? parsed.message
        : `Request failed with status ${response.status}`;

    const details = parsed && !parsed.success ? parsed.error?.details : undefined;

    if (response.status === 401 && code === 'UNAUTHORIZED' && auth) {
      unauthorizedHandler?.();
    }

    throw new ApiClientError(message, code, response.status, details);
  }

  return parsed.data;
}
