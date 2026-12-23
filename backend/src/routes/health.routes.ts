import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import {
  defaultSupabaseFactory,
  type SupabaseClientFactory,
} from '../config/supabase';
import { ok, fail } from '../utils/response';

export function createHealthRoutes(
  supabaseFactory: SupabaseClientFactory = defaultSupabaseFactory,
) {
  const router = new Hono<AppBindings>();

  router.get('/', (c) => {
    return ok(
      c,
      {
        status: 'ok',
        service: 'hilton-zw-api',
        environment: c.env.ENVIRONMENT ?? 'development',
        timestamp: new Date().toISOString(),
      },
      'Hilton.zw API is healthy',
    );
  });

  /**
   * Verifies live backend -> Supabase connectivity and schema availability.
   * Never exposes secrets or raw stack traces.
   */
  router.get('/supabase', async (c) => {
    const url = c.env.SUPABASE_URL?.trim();
    const hasPublishable = Boolean(
      c.env.SUPABASE_PUBLISHABLE_KEY?.trim() || c.env.SUPABASE_ANON_KEY?.trim(),
    );
    const hasSecret = Boolean(
      c.env.SUPABASE_SECRET_KEY?.trim() || c.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
    );

    if (
      !url ||
      url.includes('YOUR_SUPABASE_PROJECT_URL') ||
      url.includes('your-project-ref') ||
      !hasSecret
    ) {
      return fail(
        c,
        'Supabase backend credentials are not configured yet. Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY.',
        'CONFIGURATION_ERROR',
        503,
        {
          supabase_url_configured: Boolean(url && !url.includes('YOUR_SUPABASE_PROJECT_URL') && !url.includes('your-project-ref')),
          publishable_key_configured: hasPublishable,
          secret_key_configured: hasSecret,
        },
      );
    }

    try {
      const adminSupabase = supabaseFactory.createAdminClient(c.env);
      const { error } = await adminSupabase
        .from('courses')
        .select('id')
        .limit(1);

      if (error) {
        return fail(
          c,
          'Connected to Supabase, but the courses table query failed. Ensure all SQL migrations have been applied.',
          'EXTERNAL_SERVICE_ERROR',
          503,
          { code: error.code, message: error.message },
        );
      }

      return ok(
        c,
        {
          connected: true,
          publishable_key_configured: hasPublishable,
          secret_key_configured: hasSecret,
          timestamp: new Date().toISOString(),
        },
        'Supabase database connection verified',
      );
    } catch (err) {
      return fail(
        c,
        err instanceof Error
          ? `Unable to reach Supabase: ${err.message}`
          : 'Unable to reach Supabase',
        'EXTERNAL_SERVICE_ERROR',
        503,
      );
    }
  });

  return router;
}
