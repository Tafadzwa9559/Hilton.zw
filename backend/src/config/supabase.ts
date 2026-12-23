import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../types/env';
import {
  getSupabasePublishableKey,
  getSupabaseSecretKey,
  requireEnvValue,
} from './env';

export interface SupabaseClientFactory {
  createUserClient(env: Env, accessToken: string): SupabaseClient;
  createAdminClient(env: Env): SupabaseClient;
}

/**
 * Creates a user-scoped Supabase client bound to the caller's JWT using the
 * Publishable API Key. Every query executed through this client enforces
 * PostgreSQL Row Level Security (RLS) policies.
 */
export function createUserSupabaseClient(
  env: Env,
  accessToken: string,
): SupabaseClient {
  const url = requireEnvValue(env, 'SUPABASE_URL');
  const publishableKey = getSupabasePublishableKey(env);

  return createClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Creates a privileged backend Supabase client using SUPABASE_SECRET_KEY.
 * MUST only be used on the server after explicit authentication and
 * authorization checks have passed. Never expose this key to the frontend.
 */
export function createAdminSupabaseClient(env: Env): SupabaseClient {
  const url = requireEnvValue(env, 'SUPABASE_URL');
  const secretKey = getSupabaseSecretKey(env);

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export const defaultSupabaseFactory: SupabaseClientFactory = {
  createUserClient: createUserSupabaseClient,
  createAdminClient: createAdminSupabaseClient,
};
