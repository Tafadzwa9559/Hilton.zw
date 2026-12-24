import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import { CertificateService } from '../services/certificate.service';
import { uuidSchema } from '../validators/course.validator';
import { ok } from '../utils/response';

export function createCertificateRoutes(
  supabaseFactory: SupabaseClientFactory,
  certificateService: CertificateService = new CertificateService(),
) {
  const router = new Hono<AppBindings>();

  /**
   * Lists all certificates earned by the authenticated approved student.
   */
  router.get('/', async (c) => {
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const certificates = await certificateService.listStudentCertificates(
      adminSupabase,
      authUser.id,
    );
    return ok(c, certificates, 'Student certificates retrieved successfully');
  });

  /**
   * Idempotently issues or retrieves the student's certificate for a course
   * ONLY after independent backend verification that all lessons are completed.
   */
  router.post('/courses/:courseId/issue', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const certificate =
      await certificateService.issueCertificateForCompletedCourse(
        adminSupabase,
        authUser.id,
        courseId,
      );

    return ok(c, certificate, 'Course completion certificate ready', 201);
  });

  /**
   * Downloads the student's own active certificate as an authentic PDF file.
   */
  router.get('/:certificateId/download', async (c) => {
    const certificateId = uuidSchema.parse(c.req.param('certificateId'));
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const { pdf, filename } =
      await certificateService.renderStudentCertificatePdf(
        adminSupabase,
        authUser.id,
        certificateId,
        c.env.FRONTEND_URL,
      );

    return new Response(pdf, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  return router;
}
