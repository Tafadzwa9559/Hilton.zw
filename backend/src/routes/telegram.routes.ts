import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import { TelegramService } from '../services/telegram.service';
import { uuidSchema } from '../validators/course.validator';
import { telegramCourseActionSchema } from '../validators/progress.validator';
import { badRequest } from '../utils/errors';
import { ok } from '../utils/response';

export function createTelegramRoutes(
  supabaseFactory: SupabaseClientFactory,
  telegramService: TelegramService = new TelegramService(),
) {
  const router = new Hono<AppBindings>();

  router.get('/:courseId', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');

    const status = await telegramService.getStudentAccessStatus(
      userSupabase,
      authUser.id,
      courseId,
    );

    return ok(
      c,
      status ?? {
        course_id: courseId,
        invitation_status: 'locked',
        invitation_link: null,
      },
      'Telegram access status retrieved successfully',
    );
  });

  /**
   * Allows a student who has verified course completion to request or retry
   * provisioning their single-use Telegram channel invite link.
   */
  router.post('/provision', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = telegramCourseActionSchema.parse(body);

    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const access = await telegramService.provisionAccessForCompletedStudent(
      adminSupabase,
      c.env,
      authUser.id,
      parsed.course_id,
    );

    return ok(c, access, 'Telegram community invitation ready');
  });

  return router;
}
