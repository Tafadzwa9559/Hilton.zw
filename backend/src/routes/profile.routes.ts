import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import { AuthService } from '../services/auth.service';
import { updateProfileSchema } from '../validators/auth.validator';
import { badRequest } from '../utils/errors';
import { ok } from '../utils/response';

export function createProfileRoutes(authService: AuthService = new AuthService()) {
  const router = new Hono<AppBindings>();

  router.get('/', (c) => {
    const authUser = c.get('authUser');
    return ok(c, authUser.profile, 'Profile retrieved successfully');
  });

  router.patch('/', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });

    const parsed = updateProfileSchema.parse(body);
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');

    const updated = await authService.updateOwnProfile(
      userSupabase,
      authUser.id,
      parsed,
    );

    return ok(c, updated, 'Profile updated successfully');
  });

  return router;
}
