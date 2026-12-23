import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import { ProgressService } from '../services/progress.service';
import {
  completeLessonSchema,
  heartbeatProgressSchema,
  startProgressSessionSchema,
} from '../validators/progress.validator';
import { badRequest } from '../utils/errors';
import { ok } from '../utils/response';

export function createProgressRoutes(
  supabaseFactory: SupabaseClientFactory,
  progressService: ProgressService = new ProgressService(),
) {
  const router = new Hono<AppBindings>();

  router.post('/start', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = startProgressSessionSchema.parse(body);

    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const session = await progressService.startSession(
      userSupabase,
      adminSupabase,
      c.env,
      authUser.id,
      parsed.lesson_id,
    );

    return ok(c, session, 'Video playback session started', 201);
  });

  router.post('/heartbeat', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = heartbeatProgressSchema.parse(body);

    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await progressService.recordHeartbeat(
      userSupabase,
      adminSupabase,
      c.env,
      authUser.id,
      parsed,
    );

    return ok(c, result, 'Playback heartbeat recorded');
  });

  router.post('/complete', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = completeLessonSchema.parse(body);

    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await progressService.completeLesson(
      userSupabase,
      adminSupabase,
      c.env,
      authUser.id,
      parsed,
    );

    return ok(c, result, 'Lesson completed successfully');
  });

  return router;
}
