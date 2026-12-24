import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import { LessonService } from '../services/lesson.service';
import { VideoService } from '../services/video.service';
import { uuidSchema } from '../validators/course.validator';
import { ok } from '../utils/response';

export function createLessonRoutes(
  supabaseFactory: SupabaseClientFactory,
  lessonService: LessonService = new LessonService(),
  videoService: VideoService = new VideoService(),
) {
  const router = new Hono<AppBindings>();

  router.get('/:lessonId', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const context = await lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      authUser.id,
      lessonId,
    );

    const isVideoReady =
      context.lesson.video_status === 'ready' &&
      Boolean(context.lesson.mux_playback_id);

    return ok(
      c,
      {
        id: context.lesson.id,
        course_id: context.lesson.course_id,
        module_id: context.lesson.module_id ?? null,
        title: context.lesson.title,
        description: context.lesson.description,
        duration_seconds: context.lesson.duration_seconds,
        sequence_number: context.lesson.sequence_number,
        video_status: context.lesson.video_status ?? 'none',
        has_video: isVideoReady,
        status: context.status,
        progress: context.progress
          ? {
              progress_percentage: Number(context.progress.progress_percentage),
              watched_seconds: context.progress.watched_seconds,
              last_position_seconds: context.progress.last_position_seconds ?? 0,
              video_completed: Boolean(
                context.progress.video_completed || context.progress.completed,
              ),
              assessment_passed: Boolean(
                context.progress.assessment_passed || context.progress.completed,
              ),
              completed: context.progress.completed,
              last_watched_at: context.progress.last_watched_at,
              completed_at: context.progress.completed_at,
            }
          : {
              progress_percentage: 0,
              watched_seconds: 0,
              last_position_seconds: 0,
              video_completed: false,
              assessment_passed: false,
              completed: false,
              last_watched_at: null,
              completed_at: null,
            },
      },
      'Lesson retrieved successfully',
    );
  });

  /**
   * Protected playback-token endpoint (also called to refresh short-lived
   * Mux playback JWTs during long videos without bypassing authorization).
   */
  router.get('/:lessonId/playback', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const authUser = c.get('authUser');
    const userSupabase = c.get('userSupabase');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const context = await lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      authUser.id,
      lessonId,
    );

    const playback = await videoService.generateAuthorizedPlayback(
      c.env,
      context.lesson,
      authUser.id,
    );

    return ok(
      c,
      {
        lesson_id: context.lesson.id,
        course_id: context.lesson.course_id,
        duration_seconds: context.lesson.duration_seconds,
        last_position_seconds: context.progress?.last_position_seconds ?? 0,
        playback,
      },
      'Authorised Mux playback token generated successfully',
    );
  });

  return router;
}
