import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthenticatedUser } from './index';

export interface Env {
  ENVIRONMENT?: string;
  SUPABASE_URL: string;
  /** Supabase Publishable API Key (sb_publishable_...) — preferred. */
  SUPABASE_PUBLISHABLE_KEY?: string;
  /** Supabase Secret API Key (sb_secret_...) — backend-only secret, preferred. */
  SUPABASE_SECRET_KEY?: string;
  /** Legacy Supabase Anon Key fallback for older project configurations. */
  SUPABASE_ANON_KEY?: string;
  /** Legacy Supabase Service Role Key fallback (backend-only secret). */
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** Mux Video API Access Token ID (backend-only secret). */
  MUX_TOKEN_ID: string;
  /** Mux Video API Access Token Secret (backend-only secret). */
  MUX_TOKEN_SECRET: string;
  /** Mux URL Signing Key ID (backend-only secret). */
  MUX_SIGNING_KEY_ID: string;
  /** Mux URL Signing RSA Private Key (base64 or PEM; backend-only secret). */
  MUX_SIGNING_PRIVATE_KEY: string;
  /** Mux Webhook Signing Secret (backend-only secret). */
  MUX_WEBHOOK_SECRET: string;
  /** Short-lived playback JWT TTL in seconds (default 900s = 15 minutes). */
  MUX_PLAYBACK_TOKEN_TTL_SECONDS?: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_CHANNEL_ID: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  /**
   * Optional one-time secret header value enabling POST /api/setup/super-admin.
   * Delete this Cloudflare Worker secret immediately after initializing the Super Admin.
   */
  SUPER_ADMIN_SETUP_SECRET?: string;
  FRONTEND_URL: string;
  LOCAL_DEV_ORIGIN?: string;
  TELEGRAM_INVITE_TTL_HOURS?: string;
  MIN_LESSON_COMPLETION_PERCENT?: string;
}

export interface AppVariables {
  requestId: string;
  authUser: AuthenticatedUser;
  accessToken: string;
  userSupabase: SupabaseClient;
  adminSupabase: SupabaseClient;
}

export interface AppBindings {
  Bindings: Env;
  Variables: AppVariables;
}
