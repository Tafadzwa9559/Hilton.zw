import type { MiddlewareHandler } from 'hono';
import type { AppBindings } from '../types/env';
import {
  defaultSupabaseFactory,
  type SupabaseClientFactory,
} from '../config/supabase';
import { AuthService } from '../services/auth.service';
import { unauthorized } from '../utils/errors';

export function extractBearerToken(authorizationHeader?: string): string {
  if (!authorizationHeader) {
    throw unauthorized('Missing Authorization header');
  }

  const [scheme, token] = authorizationHeader.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    throw unauthorized('Authorization header must use Bearer token format');
  }

  return token;
}

export function createAuthMiddleware(
  supabaseFactory: SupabaseClientFactory = defaultSupabaseFactory,
  authService: AuthService = new AuthService(),
): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const accessToken = extractBearerToken(c.req.header('Authorization'));
    const userSupabase = supabaseFactory.createUserClient(c.env, accessToken);
    const authUser = await authService.authenticate(userSupabase, accessToken);

    c.set('accessToken', accessToken);
    c.set('userSupabase', userSupabase);
    c.set('authUser', authUser);

    await next();
  };
}
