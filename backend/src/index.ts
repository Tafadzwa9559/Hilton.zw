import { Hono } from 'hono';
import type { AppBindings } from './types/env';
import {
  defaultSupabaseFactory,
  type SupabaseClientFactory,
} from './config/supabase';
import { corsMiddleware } from './middleware/cors';
import { errorHandler } from './middleware/error-handler';
import { createAuthMiddleware } from './middleware/auth';
import {
  adminMiddleware,
  requireApprovedAccount,
  studentMiddleware,
} from './middleware/admin';
import { AuthService } from './services/auth.service';
import { AccountApprovalService } from './services/account-approval.service';
import { CertificateService } from './services/certificate.service';
import { AssessmentService } from './services/assessment.service';
import { StudentManagementService } from './services/student-management.service';
import { CourseService } from './services/course.service';
import { LessonService } from './services/lesson.service';
import { VideoService } from './services/video.service';
import { TelegramService } from './services/telegram.service';
import { CompletionService } from './services/completion.service';
import { ProgressService } from './services/progress.service';
import { createHealthRoutes } from './routes/health.routes';
import { createDocsRoutes } from './routes/docs.routes';
import { createPublicCourseRoutes } from './routes/public.routes';
import { createProfileRoutes } from './routes/profile.routes';
import { createCourseRoutes } from './routes/course.routes';
import { createLessonRoutes } from './routes/lesson.routes';
import { createProgressRoutes } from './routes/progress.routes';
import { createTelegramRoutes } from './routes/telegram.routes';
import { createCertificateRoutes } from './routes/certificate.routes';
import { createAssessmentRoutes } from './routes/assessment.routes';
import { createWebhookRoutes } from './routes/webhook.routes';
import { createAdminRoutes } from './routes/admin.routes';
import { createSetupRoutes } from './routes/setup.routes';
import { BootstrapService } from './services/bootstrap.service';
import { fail } from './utils/response';

export interface AppDependencies {
  supabaseFactory?: SupabaseClientFactory;
  authService?: AuthService;
  courseService?: CourseService;
  lessonService?: LessonService;
  videoService?: VideoService;
  telegramService?: TelegramService;
  completionService?: CompletionService;
  progressService?: ProgressService;
  bootstrapService?: BootstrapService;
  accountApprovalService?: AccountApprovalService;
  certificateService?: CertificateService;
  studentManagementService?: StudentManagementService;
  assessmentService?: AssessmentService;
}

export function createApp(deps: AppDependencies = {}) {
  const supabaseFactory = deps.supabaseFactory ?? defaultSupabaseFactory;
  const authService = deps.authService ?? new AuthService();
  const courseService = deps.courseService ?? new CourseService();
  const lessonService = deps.lessonService ?? new LessonService();
  const videoService = deps.videoService ?? new VideoService();
  const telegramService = deps.telegramService ?? new TelegramService();
  const certificateService =
    deps.certificateService ?? new CertificateService();
  const completionService =
    deps.completionService ??
    new CompletionService(telegramService, () => new Date(), certificateService);
  const progressService =
    deps.progressService ?? new ProgressService(lessonService, completionService);
  const bootstrapService = deps.bootstrapService ?? new BootstrapService();
  const accountApprovalService =
    deps.accountApprovalService ?? new AccountApprovalService();
  const studentManagementService =
    deps.studentManagementService ?? new StudentManagementService();
  const assessmentService =
    deps.assessmentService ??
    new AssessmentService(lessonService, completionService);

  const authMiddleware = createAuthMiddleware(supabaseFactory, authService);

  const app = new Hono<AppBindings>();

  app.onError(errorHandler);
  app.use('*', async (c, next) => {
    const requestId =
      c.req.header('cf-ray') ||
      c.req.header('x-request-id') ||
      crypto.randomUUID();
    c.set('requestId', requestId);
    c.header('X-Request-Id', requestId);
    await next();
  });
  app.use('*', corsMiddleware);

  // OpenAPI 3.1 JSON spec & Swagger UI (/openapi.json and /docs)
  app.route('/', createDocsRoutes());

  // Public health & Supabase connectivity endpoints
  app.route('/api/health', createHealthRoutes(supabaseFactory));

  // Public read-only course overview & privacy-safe certificate verification
  app.route(
    '/api/public',
    createPublicCourseRoutes(supabaseFactory, certificateService),
  );

  // One-time Super Admin bootstrap endpoint (guarded by SUPER_ADMIN_SETUP_SECRET)
  app.route('/api/setup', createSetupRoutes(supabaseFactory, bootstrapService));

  // Verified webhooks: Telegram Bot API & Mux Video
  app.route(
    '/api/webhooks',
    createWebhookRoutes(supabaseFactory, telegramService, videoService),
  );

  // Protected Shared Profile API (accessible to any authenticated role; role field immutable)
  app.use('/api/profile', authMiddleware);
  app.use('/api/profile/*', authMiddleware);
  app.route('/api/profile', createProfileRoutes(authService));

  // Strictly Student-Only Portal APIs (verified + approved student accounts only)
  app.use('/api/courses', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.use('/api/courses/*', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.route(
    '/api/courses',
    createCourseRoutes(supabaseFactory, courseService, lessonService),
  );

  app.use('/api/lessons/*', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.route(
    '/api/lessons',
    createLessonRoutes(supabaseFactory, lessonService, videoService),
  );

  app.use('/api/progress/*', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.route('/api/progress', createProgressRoutes(supabaseFactory, progressService));

  app.use('/api/telegram/*', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.route('/api/telegram', createTelegramRoutes(supabaseFactory, telegramService));

  app.use('/api/certificates', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.use('/api/certificates/*', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.route(
    '/api/certificates',
    createCertificateRoutes(supabaseFactory, certificateService),
  );

  app.use('/api/assessments/*', authMiddleware, requireApprovedAccount, studentMiddleware);
  app.route(
    '/api/assessments',
    createAssessmentRoutes(supabaseFactory, assessmentService),
  );

  // Protected Administrator APIs (verified + approved admin/super_admin accounts only)
  app.use('/api/admin/*', authMiddleware);
  app.use('/api/admin/*', requireApprovedAccount);
  app.use('/api/admin/*', adminMiddleware);
  app.route(
    '/api/admin',
    createAdminRoutes(supabaseFactory, {
      courseService,
      lessonService,
      videoService,
      telegramService,
      accountApprovalService,
      studentManagementService,
      certificateService,
      assessmentService,
    }),
  );

  app.notFound((c) => fail(c, 'Endpoint not found', 'NOT_FOUND', 404));

  return app;
}

const app = createApp();

export default app;
