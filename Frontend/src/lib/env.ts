const metaEnv =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env ??
  {};

const rawApiBaseUrl = metaEnv.VITE_API_BASE_URL ?? 'http://localhost:8787';
const rawSupabaseUrl = metaEnv.VITE_SUPABASE_URL ?? '';
// Supports Supabase's Publishable API Key (preferred) with legacy Anon Key fallback.
const rawSupabasePublishableKey =
  metaEnv.VITE_SUPABASE_PUBLISHABLE_KEY ?? metaEnv.VITE_SUPABASE_ANON_KEY ?? '';

export const frontendEnv = {
  apiBaseUrl: rawApiBaseUrl.trim().replace(/\/+$/, ''),
  supabaseUrl: rawSupabaseUrl.trim(),
  supabasePublishableKey: rawSupabasePublishableKey.trim(),
} as const;

export const isSupabaseConfigured =
  frontendEnv.supabaseUrl.length > 0 &&
  frontendEnv.supabasePublishableKey.length > 0 &&
  !frontendEnv.supabaseUrl.includes('YOUR_SUPABASE_PROJECT_URL') &&
  !frontendEnv.supabaseUrl.includes('your-project-ref') &&
  !frontendEnv.supabasePublishableKey.includes('YOUR_SUPABASE_PUBLISHABLE_KEY');
