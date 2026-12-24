import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import type {
  Enrollment,
  Lesson,
  LessonProgress,
  Profile,
  TelegramAccess,
} from '../types';
import { CourseService } from '../services/course.service';
import {
  LESSON_SELECT_COLUMNS,
  LessonService,
} from '../services/lesson.service';
import { VideoService } from '../services/video.service';
import { TelegramService } from '../services/telegram.service';
import { AccountApprovalService } from '../services/account-approval.service';
import { CertificateService } from '../services/certificate.service';
import { AssessmentService } from '../services/assessment.service';
import {
  StudentManagementService,
  type ExpandedAdminStudentSummary,
} from '../services/student-management.service';
import { superAdminMiddleware } from '../middleware/admin';
import {
  accountActionSchema,
  accountListQuerySchema,
  deleteStudentSchema,
  revokeCertificateSchema,
} from '../validators/account.validator';
import {
  assessmentQuestionInputSchema,
  publishAssessmentSchema,
  updateAssessmentSettingsSchema,
  upsertLessonAssessmentSchema,
} from '../validators/assessment.validator';
import {
  createCourseSchema,
  createLessonSchema,
  createModuleSchema,
  createVideoUploadSchema,
  publishCourseSchema,
  reorderLessonsSchema,
  revokeTelegramSchema,
  updateCourseSchema,
  updateLessonSchema,
  updateModuleSchema,
  uuidSchema,
} from '../validators/course.validator';
import { AppError, badRequest, notFound } from '../utils/errors';
import { ok } from '../utils/response';

export type AdminStudentSummary = ExpandedAdminStudentSummary;

export function createAdminRoutes(
  supabaseFactory: SupabaseClientFactory,
  deps: {
    courseService?: CourseService;
    lessonService?: LessonService;
    videoService?: VideoService;
    telegramService?: TelegramService;
    accountApprovalService?: AccountApprovalService;
    studentManagementService?: StudentManagementService;
    certificateService?: CertificateService;
    assessmentService?: AssessmentService;
  } = {},
) {
  const courseService = deps.courseService ?? new CourseService();
  const lessonService = deps.lessonService ?? new LessonService();
  const videoService = deps.videoService ?? new VideoService();
  const telegramService = deps.telegramService ?? new TelegramService();
  const accountApprovalService =
    deps.accountApprovalService ?? new AccountApprovalService();
  const studentManagementService =
    deps.studentManagementService ?? new StudentManagementService();
  const certificateService =
    deps.certificateService ?? new CertificateService();
  const assessmentService =
    deps.assessmentService ?? new AssessmentService(lessonService);

  const router = new Hono<AppBindings>();

  // -------------------------------------------------------------------------
  // Overview & Real Analytics
  // -------------------------------------------------------------------------
  router.get('/overview', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const overview = await studentManagementService.getAdminOverview(adminSupabase);

    return ok(
      c,
      overview,
      'Admin overview retrieved successfully',
    );
  });

  // -------------------------------------------------------------------------
  // Account Approval Management (Super Admin only)
  // -------------------------------------------------------------------------
  router.get('/accounts', superAdminMiddleware, async (c) => {
    const query = accountListQuerySchema.parse({
      status: c.req.query('status') || undefined,
      search: c.req.query('search') || undefined,
    });
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const result = await accountApprovalService.listAccounts(adminSupabase, query);
    return ok(c, result, 'Accounts retrieved successfully');
  });

  router.get('/accounts/:userId', superAdminMiddleware, async (c) => {
    const userId = uuidSchema.parse(c.req.param('userId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const detail = await accountApprovalService.getAccountDetail(
      adminSupabase,
      userId,
    );
    return ok(c, detail, 'Account details retrieved successfully');
  });

  router.post('/accounts/:userId/approve', superAdminMiddleware, async (c) => {
    const userId = uuidSchema.parse(c.req.param('userId'));
    const rawBody = await c.req.text();
    const parsed = rawBody.trim()
      ? accountActionSchema.parse(
          (() => {
            try {
              return JSON.parse(rawBody);
            } catch {
              throw badRequest('Request body must be valid JSON');
            }
          })(),
        )
      : {};
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await accountApprovalService.approveAccount(
      adminSupabase,
      authUser,
      userId,
      parsed.reason,
    );
    return ok(c, result, 'Account approved successfully');
  });

  router.post('/accounts/:userId/reject', superAdminMiddleware, async (c) => {
    const userId = uuidSchema.parse(c.req.param('userId'));
    const rawBody = await c.req.text();
    const parsed = rawBody.trim()
      ? accountActionSchema.parse(
          (() => {
            try {
              return JSON.parse(rawBody);
            } catch {
              throw badRequest('Request body must be valid JSON');
            }
          })(),
        )
      : {};
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await accountApprovalService.rejectAccount(
      adminSupabase,
      authUser,
      userId,
      parsed.reason,
    );
    return ok(c, result, 'Account rejected successfully');
  });

  router.post('/accounts/:userId/suspend', superAdminMiddleware, async (c) => {
    const userId = uuidSchema.parse(c.req.param('userId'));
    const rawBody = await c.req.text();
    const parsed = rawBody.trim()
      ? accountActionSchema.parse(
          (() => {
            try {
              return JSON.parse(rawBody);
            } catch {
              throw badRequest('Request body must be valid JSON');
            }
          })(),
        )
      : {};
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await accountApprovalService.suspendAccount(
      adminSupabase,
      authUser,
      userId,
      parsed.reason,
    );
    return ok(c, result, 'Account suspended successfully');
  });

  router.post('/accounts/:userId/reactivate', superAdminMiddleware, async (c) => {
    const userId = uuidSchema.parse(c.req.param('userId'));
    const rawBody = await c.req.text();
    const parsed = rawBody.trim()
      ? accountActionSchema.parse(
          (() => {
            try {
              return JSON.parse(rawBody);
            } catch {
              throw badRequest('Request body must be valid JSON');
            }
          })(),
        )
      : {};
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await accountApprovalService.reactivateAccount(
      adminSupabase,
      authUser,
      userId,
      parsed.reason,
    );
    return ok(c, result, 'Account reactivated successfully');
  });

  // -------------------------------------------------------------------------
  // Students (Comprehensive Directory, Detail & Safe Deletion)
  // -------------------------------------------------------------------------
  router.get('/students', async (c) => {
    const includeDeleted = c.req.query('include_deleted') === 'true';
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const { students } = await studentManagementService.buildExpandedStudents(
      adminSupabase,
      { includeDeleted },
    );
    return ok(c, students, 'Students retrieved successfully');
  });

  router.get('/students/:studentId', async (c) => {
    const studentId = uuidSchema.parse(c.req.param('studentId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const detail = await studentManagementService.getStudentDetail(
      adminSupabase,
      studentId,
    );
    return ok(c, detail, 'Student details retrieved successfully');
  });

  router.delete('/students/:studentId', async (c) => {
    const studentId = uuidSchema.parse(c.req.param('studentId'));
    const rawBody = await c.req.text();
    const parsed = rawBody.trim()
      ? deleteStudentSchema.parse(
          (() => {
            try {
              return JSON.parse(rawBody);
            } catch {
              throw badRequest('Request body must be valid JSON');
            }
          })(),
        )
      : { mode: 'soft' as const };

    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await studentManagementService.deleteStudent(
      adminSupabase,
      authUser,
      studentId,
      parsed,
    );

    return ok(
      c,
      result,
      result.deletion_mode === 'permanent'
        ? 'Student account permanently deleted'
        : 'Student account deactivated and sessions revoked',
    );
  });

  router.get('/students/:studentId/progress', async (c) => {
    const studentId = uuidSchema.parse(c.req.param('studentId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const { data: student, error: studentError } = await adminSupabase
      .from('profiles')
      .select('id, full_name, email')
      .eq('id', studentId)
      .maybeSingle<Pick<Profile, 'id' | 'full_name' | 'email'>>();

    if (studentError) {
      throw new AppError(
        'Failed to verify student',
        'INTERNAL_ERROR',
        500,
        studentError.message,
      );
    }
    if (!student) {
      throw notFound('Student not found');
    }

    const { data: enrollments, error: enrollError } = await adminSupabase
      .from('enrollments')
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .eq('student_id', studentId)
      .returns<Enrollment[]>();

    if (enrollError) {
      throw new AppError(
        'Failed to load student enrolments',
        'INTERNAL_ERROR',
        500,
        enrollError.message,
      );
    }

    const { data: lessonProgress, error: progressError } = await adminSupabase
      .from('lesson_progress')
      .select(
        'id, student_id, lesson_id, progress_percentage, watched_seconds, completed, last_watched_at, completed_at',
      )
      .eq('student_id', studentId)
      .returns<LessonProgress[]>();

    if (progressError) {
      throw new AppError(
        'Failed to load student lesson progress',
        'INTERNAL_ERROR',
        500,
        progressError.message,
      );
    }

    return ok(
      c,
      {
        student,
        enrollments: enrollments ?? [],
        lesson_progress: lessonProgress ?? [],
      },
      'Student progress retrieved successfully',
    );
  });

  // -------------------------------------------------------------------------
  // Courses
  // -------------------------------------------------------------------------
  router.get('/courses', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const courses = await courseService.listAllCoursesForAdmin(adminSupabase);
    return ok(c, courses, 'All courses retrieved successfully');
  });

  router.get('/courses/:courseId/modules', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const modules = await lessonService.listCourseModules(adminSupabase, courseId);
    return ok(c, modules, 'Course modules retrieved successfully');
  });

  router.post('/courses/:courseId/modules', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = createModuleSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const created = await lessonService.createModule(adminSupabase, {
      course_id: courseId,
      title: parsed.title,
      description: parsed.description,
      sequence_number: parsed.sequence_number,
    });
    return ok(c, created, 'Course module created successfully', 201);
  });

  router.put('/modules/:moduleId', async (c) => {
    const moduleId = uuidSchema.parse(c.req.param('moduleId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = updateModuleSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const updated = await lessonService.updateModule(adminSupabase, moduleId, parsed);
    return ok(c, updated, 'Course module updated successfully');
  });

  router.delete('/modules/:moduleId', async (c) => {
    const moduleId = uuidSchema.parse(c.req.param('moduleId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    await lessonService.deleteModule(adminSupabase, moduleId);
    return ok(c, { id: moduleId, deleted: true }, 'Course module deleted successfully');
  });

  router.get('/courses/:courseId/lessons', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const { data, error } = await adminSupabase
      .from('lessons')
      .select(LESSON_SELECT_COLUMNS)
      .eq('course_id', courseId)
      .order('sequence_number', { ascending: true })
      .returns<Lesson[]>();

    if (error) {
      throw new AppError(
        'Failed to retrieve course lessons',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return ok(c, data ?? [], 'Course lessons retrieved successfully');
  });

  router.post('/courses', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = createCourseSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const course = await courseService.createCourse(adminSupabase, parsed);
    return ok(c, course, 'Course created successfully', 201);
  });

  router.put('/courses/:courseId', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = updateCourseSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const course = await courseService.updateCourse(adminSupabase, courseId, parsed);
    return ok(c, course, 'Course updated successfully');
  });

  router.patch('/courses/:courseId/publish', async (c) => {
    const courseId = uuidSchema.parse(c.req.param('courseId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = publishCourseSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const course = await courseService.setCoursePublished(
      adminSupabase,
      courseId,
      parsed.published,
    );
    return ok(
      c,
      course,
      parsed.published
        ? 'Course published successfully'
        : 'Course unpublished successfully',
    );
  });

  // -------------------------------------------------------------------------
  // Lessons
  // -------------------------------------------------------------------------
  router.get('/lessons/:lessonId', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const lesson = await lessonService.getLessonForAdmin(adminSupabase, lessonId);
    const playback =
      lesson.video_status === 'ready' && lesson.mux_playback_id
        ? await videoService.generateAuthorizedPlayback(c.env, lesson, authUser.id)
        : null;

    return ok(c, { lesson, playback }, 'Lesson preview retrieved successfully');
  });

  router.post('/lessons', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = createLessonSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const lesson = await lessonService.createLesson(adminSupabase, parsed);
    return ok(c, lesson, 'Lesson created successfully', 201);
  });

  router.post('/lessons/reorder', async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = reorderLessonsSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const lessons = await lessonService.reorderLessons(
      adminSupabase,
      parsed.course_id,
      parsed.lesson_ids,
    );
    return ok(c, lessons, 'Lessons reordered successfully');
  });

  router.put('/lessons/:lessonId', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = updateLessonSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const lesson = await lessonService.updateLesson(adminSupabase, lessonId, parsed);
    return ok(c, lesson, 'Lesson updated successfully');
  });

  router.delete('/lessons/:lessonId', superAdminMiddleware, async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const existing = await lessonService.getLessonForAdmin(adminSupabase, lessonId);
    if (existing.mux_asset_id) {
      await videoService.deleteAsset(c.env, existing.mux_asset_id);
    }

    await lessonService.deleteLesson(adminSupabase, lessonId);
    return ok(c, { id: lessonId, deleted: true }, 'Lesson deleted successfully');
  });

  // -------------------------------------------------------------------------
  // Private Video Uploads & Asset Lifecycle (Mux Video — Super Admin only)
  // -------------------------------------------------------------------------
  router.post('/videos/upload', superAdminMiddleware, async (c) => {
    const requestId = c.get('requestId');
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = createVideoUploadSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const existingLesson = await lessonService.getLessonForAdmin(
      adminSupabase,
      parsed.lesson_id,
    );

    const requestOrigin = c.req.header('Origin');
    const upload = await videoService.createDirectUpload(c.env, {
      lessonId: parsed.lesson_id,
      corsOrigin: parsed.cors_origin ?? requestOrigin,
    });

    // If replacing an existing Mux video asset, delete the old asset cleanly.
    if (existingLesson.mux_asset_id) {
      try {
        await videoService.deleteAsset(c.env, existingLesson.mux_asset_id);
      } catch (err) {
        console.warn(
          JSON.stringify({
            level: 'warn',
            event: 'mux_replace_asset_cleanup_failed',
            request_id: requestId,
            operation: 'mux.delete_replaced_asset',
            lesson_id: parsed.lesson_id,
            error_type: err instanceof Error ? err.name : typeof err,
            error_message: err instanceof Error ? err.message : String(err),
          }),
        );
      }
    }

    await lessonService.updateLesson(adminSupabase, parsed.lesson_id, {
      mux_upload_id: upload.upload_id,
      mux_asset_id: null,
      mux_playback_id: null,
      video_id: null,
      video_status: 'waiting_upload',
      video_error_message: null,
      video_aspect_ratio: null,
    });

    console.info(
      JSON.stringify({
        level: 'info',
        event: 'mux_direct_upload_created',
        request_id: requestId,
        operation: 'admin.videos.upload',
        lesson_id: parsed.lesson_id,
        upload_id: upload.upload_id,
        cors_origin: upload.cors_origin,
      }),
    );

    return ok(c, upload, 'Mux direct upload URL created successfully', 201);
  });

  router.post('/videos/lessons/:lessonId/cancel', superAdminMiddleware, async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const existing = await lessonService.getLessonForAdmin(adminSupabase, lessonId);
    if (existing.mux_upload_id) {
      await videoService
        .cancelDirectUpload(c.env, existing.mux_upload_id)
        .catch(() => undefined);
    }

    const updated = await lessonService.updateLesson(adminSupabase, lessonId, {
      mux_upload_id: null,
      video_status: existing.mux_playback_id ? 'ready' : 'none',
      video_error_message: null,
    });

    return ok(c, updated, 'Upload cancelled successfully');
  });

  router.post('/videos/lessons/:lessonId/sync', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const existing = await lessonService.getLessonForAdmin(adminSupabase, lessonId);
    const updated = await videoService.syncLessonVideoStatus(
      adminSupabase,
      c.env,
      existing,
    );

    const playback =
      updated.video_status === 'ready' && updated.mux_playback_id
        ? await videoService.generateAuthorizedPlayback(c.env, updated, authUser.id)
        : null;

    return ok(
      c,
      { lesson: updated, playback },
      'Lesson video status synchronized with Mux',
    );
  });

  router.delete('/videos/lessons/:lessonId', superAdminMiddleware, async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const existing = await lessonService.getLessonForAdmin(adminSupabase, lessonId);
    if (existing.mux_asset_id) {
      await videoService.deleteAsset(c.env, existing.mux_asset_id);
    } else if (existing.mux_upload_id) {
      await videoService
        .cancelDirectUpload(c.env, existing.mux_upload_id)
        .catch(() => undefined);
    }

    const updated = await lessonService.updateLesson(adminSupabase, lessonId, {
      mux_upload_id: null,
      mux_asset_id: null,
      mux_playback_id: null,
      video_id: null,
      duration_seconds: 0,
      video_status: 'none',
      video_error_message: null,
      video_aspect_ratio: null,
    });

    return ok(c, updated, 'Mux video deleted from lesson successfully');
  });

  router.get('/videos/:assetId', async (c) => {
    const assetId = c.req.param('assetId').trim();
    if (!assetId) {
      throw badRequest('assetId parameter is required');
    }
    const metadata = await videoService.getAssetMetadata(c.env, assetId);
    return ok(c, metadata, 'Mux asset metadata retrieved successfully');
  });

  // -------------------------------------------------------------------------
  // Lesson Assessments Management & Analytics
  // -------------------------------------------------------------------------
  router.get('/assessments/settings', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const settings = await assessmentService.getGlobalSettings(
      adminSupabase,
      c.env,
    );
    return ok(c, settings, 'Assessment settings retrieved successfully');
  });

  router.put('/assessments/settings', superAdminMiddleware, async (c) => {
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = updateAssessmentSettingsSchema.parse(body);
    const authUser = c.get('authUser');
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const updated = await assessmentService.updateGlobalSettings(
      adminSupabase,
      c.env,
      authUser,
      parsed,
    );
    return ok(c, updated, 'Assessment settings updated successfully');
  });

  router.get('/assessments/analytics', async (c) => {
    const courseId = c.req.query('course_id')
      ? uuidSchema.parse(c.req.query('course_id'))
      : undefined;
    const moduleId = c.req.query('module_id')
      ? uuidSchema.parse(c.req.query('module_id'))
      : undefined;
    const lessonId = c.req.query('lesson_id')
      ? uuidSchema.parse(c.req.query('lesson_id'))
      : undefined;
    const studentId = c.req.query('student_id')
      ? uuidSchema.parse(c.req.query('student_id'))
      : undefined;

    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const analytics = await assessmentService.getAdminAssessmentAnalytics(
      adminSupabase,
      {
        course_id: courseId,
        module_id: moduleId,
        lesson_id: lessonId,
        student_id: studentId,
      },
    );
    return ok(c, analytics, 'Assessment analytics retrieved successfully');
  });

  router.get('/assessments/lessons/:lessonId', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const detail = await assessmentService.getAdminLessonAssessment(
      adminSupabase,
      c.env,
      lessonId,
    );
    return ok(c, detail, 'Lesson assessment retrieved successfully');
  });

  router.put('/assessments/lessons/:lessonId', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = upsertLessonAssessmentSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const saved = await assessmentService.upsertLessonAssessment(
      adminSupabase,
      lessonId,
      parsed,
    );
    return ok(c, saved, 'Lesson assessment details saved successfully');
  });

  router.post('/assessments/lessons/:lessonId/questions', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = assessmentQuestionInputSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const created = await assessmentService.createQuestion(
      adminSupabase,
      lessonId,
      parsed,
    );
    return ok(c, created, 'Assessment question created successfully', 201);
  });

  router.put('/assessments/questions/:questionId', async (c) => {
    const questionId = uuidSchema.parse(c.req.param('questionId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = assessmentQuestionInputSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const updated = await assessmentService.updateQuestion(
      adminSupabase,
      questionId,
      parsed,
    );
    return ok(c, updated, 'Assessment question updated successfully');
  });

  router.delete('/assessments/questions/:questionId', async (c) => {
    const questionId = uuidSchema.parse(c.req.param('questionId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await assessmentService.deleteQuestion(
      adminSupabase,
      questionId,
    );
    return ok(c, result, 'Assessment question deleted successfully');
  });

  router.patch('/assessments/lessons/:lessonId/publish', async (c) => {
    const lessonId = uuidSchema.parse(c.req.param('lessonId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = publishAssessmentSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const updated = await assessmentService.setAssessmentPublished(
      adminSupabase,
      lessonId,
      parsed.published,
    );
    return ok(
      c,
      updated,
      updated.published
        ? 'Lesson assessment published successfully'
        : 'Lesson assessment unpublished',
    );
  });

  // -------------------------------------------------------------------------
  // Issued Certificates Management
  // -------------------------------------------------------------------------
  router.get('/certificates', async (c) => {
    const search = c.req.query('search') || undefined;
    const rawStatus = c.req.query('status');
    const status =
      rawStatus === 'active' || rawStatus === 'revoked' ? rawStatus : 'all';
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const certificates = await certificateService.listAdminCertificates(
      adminSupabase,
      { search, status },
    );
    return ok(c, certificates, 'Issued certificates retrieved successfully');
  });

  router.get('/certificates/:certificateId/download', async (c) => {
    const certificateId = uuidSchema.parse(c.req.param('certificateId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const { pdf, filename } = await certificateService.renderAdminCertificatePdf(
      adminSupabase,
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

  router.post(
    '/certificates/:certificateId/revoke',
    superAdminMiddleware,
    async (c) => {
      const certificateId = uuidSchema.parse(c.req.param('certificateId'));
      const rawBody = await c.req.text();
      const parsed = rawBody.trim()
        ? revokeCertificateSchema.parse(
            (() => {
              try {
                return JSON.parse(rawBody);
              } catch {
                throw badRequest('Request body must be valid JSON');
              }
            })(),
          )
        : {};
      const authUser = c.get('authUser');
      const adminSupabase = supabaseFactory.createAdminClient(c.env);

      const revoked = await certificateService.revokeCertificate(
        adminSupabase,
        authUser,
        certificateId,
        parsed.reason,
      );
      return ok(c, revoked, 'Certificate revoked successfully');
    },
  );

  // -------------------------------------------------------------------------
  // Telegram Access Administration
  // -------------------------------------------------------------------------
  router.get('/telegram', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const { data, error } = await adminSupabase
      .from('telegram_access')
      .select(
        'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
      )
      .order('created_at', { ascending: false })
      .returns<TelegramAccess[]>();

    if (error) {
      throw new AppError(
        'Failed to retrieve Telegram access records',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return ok(c, data ?? [], 'Telegram access records retrieved successfully');
  });

  router.post('/telegram/:studentId/revoke', async (c) => {
    const studentId = uuidSchema.parse(c.req.param('studentId'));
    const body = await c.req.json().catch(() => {
      throw badRequest('Request body must be valid JSON');
    });
    const parsed = revokeTelegramSchema.parse(body);
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const revoked = await telegramService.revokeStudentAccess(
      adminSupabase,
      c.env,
      studentId,
      parsed.course_id,
    );

    return ok(c, revoked, 'Student Telegram access revoked successfully');
  });

  return router;
}
