import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import type { Course, Lesson } from '../types';
import { AppError } from '../utils/errors';
import { ok } from '../utils/response';

/**
 * Public read-only course catalog endpoint for the unauthenticated Landing Page.
 * Exposes ONLY published course title, description, thumbnail_url, and lesson outline
 * (id, title, sequence_number, duration_seconds). Never exposes video_id or student data.
 */
export function createPublicCourseRoutes(supabaseFactory: SupabaseClientFactory) {
  const router = new Hono<AppBindings>();

  router.get('/course', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const { data: course, error: courseError } = await adminSupabase
      .from('courses')
      .select('id, title, description, thumbnail_url, published, created_at, updated_at')
      .eq('published', true)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle<Course>();

    if (courseError) {
      throw new AppError(
        'Failed to load public course overview',
        'INTERNAL_ERROR',
        500,
        courseError.message,
      );
    }

    if (!course) {
      return ok(c, null, 'No published course available yet');
    }

    const { data: lessons, error: lessonsError } = await adminSupabase
      .from('lessons')
      .select('id, title, sequence_number, duration_seconds')
      .eq('course_id', course.id)
      .eq('published', true)
      .order('sequence_number', { ascending: true })
      .returns<Pick<Lesson, 'id' | 'title' | 'sequence_number' | 'duration_seconds'>[]>();

    if (lessonsError) {
      throw new AppError(
        'Failed to load public lesson outline',
        'INTERNAL_ERROR',
        500,
        lessonsError.message,
      );
    }

    const outline = (lessons ?? []).map((lesson) => ({
      id: lesson.id,
      title: lesson.title,
      sequence_number: lesson.sequence_number,
      duration_seconds: lesson.duration_seconds,
    }));

    return ok(
      c,
      {
        id: course.id,
        title: course.title,
        description: course.description,
        thumbnail_url: course.thumbnail_url,
        lesson_count: outline.length,
        lessons: outline,
      },
      'Public course overview retrieved successfully',
    );
  });

  return router;
}
