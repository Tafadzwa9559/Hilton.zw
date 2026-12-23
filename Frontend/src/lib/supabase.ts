import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { frontendEnv, isSupabaseConfigured } from './env';

/**
 * Centralized browser Supabase client initialized with the Project URL and
 * Publishable API Key ONLY. Supports registration, login, logout, password
 * reset, session persistence/restoration, and auth state monitoring.
 *
 * Private backend credentials (SUPABASE_SECRET_KEY) must NEVER be placed here.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(
      frontendEnv.supabaseUrl,
      frontendEnv.supabasePublishableKey,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: 'hilton-zw-auth',
        },
      },
    )
  : null;
