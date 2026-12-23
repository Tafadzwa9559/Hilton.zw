import type { MiddlewareHandler } from 'hono';
import type { AppBindings } from '../types/env';
import { getAllowedOrigins } from '../config/env';

const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const ALLOWED_HEADERS = 'Authorization, Content-Type, X-Requested-With, X-Setup-Secret';

export const corsMiddleware: MiddlewareHandler<AppBindings> = async (c, next) => {
  const origin = c.req.header('Origin');
  const allowedOrigins = getAllowedOrigins(c.env);

  c.header('Vary', 'Origin');

  const isAllowedOrigin = Boolean(origin && allowedOrigins.includes(origin));

  if (isAllowedOrigin && origin) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Allow-Methods', ALLOWED_METHODS);
    c.header('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    c.header('Access-Control-Max-Age', '86400');
  }

  if (c.req.method === 'OPTIONS') {
    if (origin && !isAllowedOrigin) {
      return c.json(
        {
          success: false,
          message: 'Origin not allowed by CORS policy',
          error: { code: 'FORBIDDEN' },
        },
        403,
      );
    }
    return c.body(null, 204);
  }

  await next();
};
