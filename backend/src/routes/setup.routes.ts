import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import { BootstrapService } from '../services/bootstrap.service';
import { initializeSuperAdminSchema } from '../validators/setup.validator';
import { badRequest } from '../utils/errors';
import { ok } from '../utils/response';

export function createSetupRoutes(
  supabaseFactory: SupabaseClientFactory,
  bootstrapService: BootstrapService = new BootstrapService(),
) {
  const router = new Hono<AppBindings>();

  /**
   * Non-sensitive readiness check for the one-time Super Admin setup page.
   */
  router.get('/super-admin/status', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const status = await bootstrapService.getSetupStatus(adminSupabase, c.env);
    return ok(c, status, 'Super Admin setup status retrieved');
  });

  /**
   * One-time server-side Super Admin initialization endpoint.
   * Requires X-Setup-Secret matching Cloudflare Worker secret SUPER_ADMIN_SETUP_SECRET.
   */
  router.post('/super-admin', async (c) => {
    const providedSecret = c.req.header('X-Setup-Secret');
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });

    const parsed = initializeSuperAdminSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const created = await bootstrapService.initializeSuperAdmin(
      adminSupabase,
      c.env,
      providedSecret,
      parsed,
    );

    return ok(
      c,
      created,
      'Initial Super Admin account created successfully',
      201,
    );
  });

  return router;
}
