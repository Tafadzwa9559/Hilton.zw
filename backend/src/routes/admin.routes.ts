import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import type {
  Course,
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
import { superAdminMiddleware } from '../middleware/admin';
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

export interface AdminStudentSummary extends Profile {
  course_id: string | null;
  enrollment_status: 'active' | 'completed' | 'suspended' | null;
  completed_lessons: number;
  total_lessons: number;
  progress_percentage: number;
  telegram_status: TelegramAccess['invitation_status'] | 'locked';
  last_watched_at: string | null;
}

export function createAdminRoutes(
  supabaseFactory: SupabaseClientFactory,
  deps: {
    courseService?: CourseService;
    lessonService?: LessonService;
    videoService?: VideoService;
    telegramService?: TelegramService;
  } = {},
) {
  const courseService = deps.courseService ?? new CourseService();
  const lessonService = deps.lessonService ?? new LessonService();
  const videoService = deps.videoService ?? new VideoService();
  const telegramService = deps.telegramService ?? new TelegramService();

  const router = new Hono<AppBindings>();

  async function buildStudentSummaries(
    adminSupabase: ReturnType<SupabaseClientFactory['createAdminClient']>,
  ): Promise<{
    students: AdminStudentSummary[];
    primaryCourse: Course | null;
    totalLessons: number;
  }> {
    const [profilesRes, coursesRes, enrollmentsRes, progressRes, telegramRes] =
      await Promise.all([
        adminSupabase
          .from('profiles')
          .select('id, full_name, email, phone_number, role, created_at, updated_at')
          .eq('role', 'student')
          .order('created_at', { ascending: false })
          .returns<Profile[]>(),
        adminSupabase
          .from('courses')
          .select('id, title, description, thumbnail_url, published, created_at, updated_at')
          .order('created_at', { ascending: true })
          .returns<Course[]>(),
        adminSupabase
          .from('enrollments')
          .select('id, student_id, course_id, status, enrolled_at, completed_at')
          .returns<Enrollment[]>(),
        adminSupabase
          .from('lesson_progress')
          .select(
            'id, student_id, lesson_id, progress_percentage, watched_seconds, completed, last_watched_at, completed_at',
          )
          .returns<LessonProgress[]>(),
        adminSupabase
          .from('telegram_access')
          .select(
            'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
          )
          .returns<TelegramAccess[]>(),
      ]);

    if (profilesRes.error) {
      throw new AppError(
        'Failed to retrieve students',
        'INTERNAL_ERROR',
        500,
        profilesRes.error.message,
      );
    }

    const courses = coursesRes.data ?? [];
    const primaryCourse = courses.find((c) => c.published) ?? courses[0] ?? null;

    let publishedLessonIds = new Set<string>();
    if (primaryCourse) {
      const { data: lessons } = await adminSupabase
        .from('lessons')
        .select('id')
        .eq('course_id', primaryCourse.id)
        .eq('published', true)
        .returns<Pick<Lesson, 'id'>[]>();
      publishedLessonIds = new Set((lessons ?? []).map((l) => l.id));
    }

    const totalLessons = publishedLessonIds.size;
    const enrollments = enrollmentsRes.data ?? [];
    const progressRows = progressRes.data ?? [];
    const telegramRows = telegramRes.data ?? [];

    const students: AdminStudentSummary[] = (profilesRes.data ?? []).map((profile) => {
      const studentEnrollment = primaryCourse
        ? enrollments.find(
            (e) => e.student_id === profile.id && e.course_id === primaryCourse.id,
          )
        : enrollments.find((e) => e.student_id === profile.id);

      const studentProgress = progressRows.filter(
        (p) =>
          p.student_id === profile.id &&
          (publishedLessonIds.size === 0 || publishedLessonIds.has(p.lesson_id)),
      );

      const completedLessons = studentProgress.filter((p) => p.completed).length;
      const progressPercentage =
        totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

      const lastWatched =
        studentProgress
          .map((p) => p.last_watched_at)
          .filter((v): v is string => Boolean(v))
          .sort()
          .pop() ?? null;

      const studentTelegram = primaryCourse
        ? telegramRows.find(
            (t) => t.student_id === profile.id && t.course_id === primaryCourse.id,
          )
        : telegramRows.find((t) => t.student_id === profile.id);

      return {
        ...profile,
        course_id: studentEnrollment?.course_id ?? primaryCourse?.id ?? null,
        enrollment_status: studentEnrollment?.status ?? null,
        completed_lessons: completedLessons,
        total_lessons: totalLessons,
        progress_percentage: progressPercentage,
        telegram_status: studentTelegram?.invitation_status ?? 'locked',
        last_watched_at: lastWatched,
      };
    });

    return { students, primaryCourse, totalLessons };
  }

  // -------------------------------------------------------------------------
  // Overview
  // -------------------------------------------------------------------------
  router.get('/overview', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const { students, primaryCourse, totalLessons } =
      await buildStudentSummaries(adminSupabase);

    const totalStudents = students.length;
    const completedCourses = students.filter(
      (s) => s.enrollment_status === 'completed',
    ).length;
    const currentlyLearning = students.filter(
      (s) => s.enrollment_status === 'active',
    ).length;

    return ok(
      c,
      {
        total_students: totalStudents,
        completed_courses: completedCourses,
        currently_learning: currentlyLearning,
        course_title: primaryCourse?.title ?? null,
        course_id: primaryCourse?.id ?? null,
        total_lessons: totalLessons,
        recent_students: students.slice(0, 5),
      },
      'Admin overview retrieved successfully',
    );
  });

  // -------------------------------------------------------------------------
  // Students
  // -------------------------------------------------------------------------
  router.get('/students', async (c) => {
    const adminSupabase = supabaseFactory.createAdminClient(c.env);
    const { students } = await buildStudentSummaries(adminSupabase);
    return ok(c, students, 'Students retrieved successfully');
  });

  router.get('/students/:studentId', async (c) => {
    const studentId = uuidSchema.parse(c.req.param('studentId'));
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const { data: student, error } = await adminSupabase
      .from('profiles')
      .select('id, full_name, email, phone_number, role, created_at, updated_at')
      .eq('id', studentId)
      .maybeSingle<Profile>();

    if (error) {
      throw new AppError(
        'Failed to retrieve student',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    if (!student) {
      throw notFound('Student not found');
    }

    const { data: enrollments } = await adminSupabase
      .from('enrollments')
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .eq('student_id', studentId)
      .returns<Enrollment[]>();

    const { data: telegramAccess } = await adminSupabase
      .from('telegram_access')
      .select(
        'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
      )
      .eq('student_id', studentId)
      .returns<TelegramAccess[]>();

    return ok(
      c,
      {
        profile: student,
        enrollments: enrollments ?? [],
        telegram_access: telegramAccess ?? [],
      },
      'Student details retrieved successfully',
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
