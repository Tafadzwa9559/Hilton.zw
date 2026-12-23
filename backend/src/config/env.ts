import type { Env } from '../types/env';
import { AppError } from '../utils/errors';

export function isProduction(env: Env): boolean {
  return (env.ENVIRONMENT ?? 'development').toLowerCase() === 'production';
}

export function requireEnvValue(env: Env, key: keyof Env): string {
  const value = env[key];
  if (!value || value.trim().length === 0) {
    throw new AppError(
      `Server configuration error: missing ${String(key)}`,
      'CONFIGURATION_ERROR',
      500,
    );
  }
  return value.trim();
}

export function getSupabasePublishableKey(env: Env): string {
  const key = env.SUPABASE_PUBLISHABLE_KEY?.trim() || env.SUPABASE_ANON_KEY?.trim();
  if (!key || key.includes('YOUR_SUPABASE_PUBLISHABLE_KEY')) {
    throw new AppError(
      'Server configuration error: missing SUPABASE_PUBLISHABLE_KEY',
      'CONFIGURATION_ERROR',
      500,
    );
  }
  return key;
}

export function getSupabaseSecretKey(env: Env): string {
  const key =
    env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key || key.includes('YOUR_SUPABASE_SECRET_KEY')) {
    throw new AppError(
      'Server configuration error: missing SUPABASE_SECRET_KEY',
      'CONFIGURATION_ERROR',
      500,
    );
  }
  return key;
}

export function getAllowedOrigins(env: Env): string[] {
  const origins: string[] = [];

  if (env.FRONTEND_URL?.trim()) {
    origins.push(normalizeOrigin(env.FRONTEND_URL));
  }

  if (!isProduction(env)) {
    const devOrigin = env.LOCAL_DEV_ORIGIN?.trim() || 'http://localhost:5173';
    const normalizedDev = normalizeOrigin(devOrigin);
    if (!origins.includes(normalizedDev)) {
      origins.push(normalizedDev);
    }
  }

  return origins;
}

export function getMinCompletionPercent(env: Env): number {
  const parsed = Number(env.MIN_LESSON_COMPLETION_PERCENT ?? '90');
  if (!Number.isFinite(parsed) || parsed < 50 || parsed > 100) {
    return 90;
  }
  return parsed;
}

export function getTelegramInviteTtlHours(env: Env): number {
  const parsed = Number(env.TELEGRAM_INVITE_TTL_HOURS ?? '24');
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 168) {
    return 24;
  }
  return parsed;
}

export function getMuxPlaybackTokenTtlSeconds(env: Env): number {
  const parsed = Number(env.MUX_PLAYBACK_TOKEN_TTL_SECONDS ?? '900');
  if (!Number.isFinite(parsed) || parsed < 60 || parsed > 7200) {
    return 900;
  }
  return Math.floor(parsed);
}

function normalizeOrigin(url: string): string {
  return url.trim().replace(/\/+$/, '');
}
