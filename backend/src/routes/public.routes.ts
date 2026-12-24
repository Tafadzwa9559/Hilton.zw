import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import type { Course, Lesson } from '../types';
import { CertificateService } from '../services/certificate.service';
import { AppError } from '../utils/errors';
import { ok } from '../utils/response';

/**
 * Public read-only endpoints for the unauthenticated Landing Page &
 * privacy-safe certificate authenticity verification.
 */
export function createPublicCourseRoutes(
  supabaseFactory: SupabaseClientFactory,
  certificateService: CertificateService = new CertificateService(),
) {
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

  /**
   * Public certificate authenticity verification endpoint.
   * Validates a Certificate ID without exposing private student information.
   */
  router.get('/certificates/verify/:code', async (c) => {
    const code = c.req.param('code');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const result = await certificateService.verifyCertificateByCode(
      adminSupabase,
      code,
    );
    return ok(
      c,
      result,
      result.valid
        ? 'Certificate verified successfully'
        : result.status === 'revoked'
          ? 'Certificate has been revoked'
          : 'Certificate ID not found',
    );
  });

  return router;
}
