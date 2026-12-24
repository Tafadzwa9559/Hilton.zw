import {
  apiDownloadBlob,
  apiRequest,
  ApiClientError,
  type ApiRequestOptions,
} from '../lib/apiClient';
import { supabase } from '../lib/supabase';
import {
  normalizeUserRole,
  type ApiAccountActionResponse,
  type ApiAccountStatus,
  type ApiAdminAccountDetail,
  type ApiAdminAccountsResponse,
  type ApiAdminAssessmentAnalytics,
  type ApiAdminAssessmentDetail,
  type ApiAdminLessonPreviewResponse,
  type ApiAdminOverview,
  type ApiAdminQuestionWithOptions,
  type ApiAdminStudentDetail,
  type ApiAdminStudentProgress,
  type ApiAdminStudentSummary,
  type ApiAssessmentOptionLabel,
  type ApiAssessmentResult,
  type ApiAssessmentSettings,
  type ApiCertificate,
  type ApiCertificateVerification,
  type ApiCompleteLessonResponse,
  type ApiCourse,
  type ApiCourseModule,
  type ApiCourseProgressSummary,
  type ApiDeleteStudentResult,
  type ApiDirectUploadResponse,
  type ApiEnrollment,
  type ApiHeartbeatResponse,
  type ApiLesson,
  type ApiLessonAssessment,
  type ApiLessonDetail,
  type ApiLessonPlaybackResponse,
  type ApiProfile,
  type ApiPublicCourse,
  type ApiStartedAssessmentAttempt,
  type ApiStartSessionResponse,
  type ApiStudentAssessmentOverview,
  type ApiStudentLesson,
  type ApiTelegramAccess,
} from '../types/api';

type ReqOpts = Pick<ApiRequestOptions, 'signal' | 'accessToken'>;

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /could not find the table/i.test(error.message ?? '')
  );
}

function mapSupabaseReadError(
  error: { code?: string; message?: string },
  tableName: string,
): ApiClientError {
  if (isMissingTableError(error)) {
    return new ApiClientError(
      `The "${tableName}" table does not exist in Supabase yet. Run 202612230001_initial_schema.sql and 202612230002_rls_policies.sql in your Supabase SQL Editor, then click Try Again.`,
      'CONFIGURATION_ERROR',
      503,
    );
  }
  return new ApiClientError(
    error.message || `Failed to query ${tableName} from Supabase.`,
    'EXTERNAL_SERVICE_ERROR',
    500,
  );
}

/**
 * Runs a Cloudflare Worker API call first. If the local Worker server is not
 * running (NETWORK_ERROR), falls back to an RLS-enforced direct Supabase query
 * using the authenticated user's real browser session. Never returns fake data.
 */
async function withSupabaseReadFallback<T>(
  workerCall: () => Promise<T>,
  supabaseFallback: () => Promise<T>,
): Promise<T> {
  try {
    return await workerCall();
  } catch (err) {
    if (
      err instanceof ApiClientError &&
      err.code === 'NETWORK_ERROR' &&
      supabase
    ) {
      return supabaseFallback();
    }
    throw err;
  }
}

async function getCurrentSupabaseUserId(): Promise<string> {
  if (!supabase) {
    throw new ApiClientError('Supabase client is not configured.', 'CONFIGURATION_ERROR', 500);
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new ApiClientError('Authentication required.', 'UNAUTHORIZED', 401);
  }
  return data.user.id;
}

export const publicApi = {
  getCourse(opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () =>
        apiRequest<ApiPublicCourse | null>('/api/public/course', {
          auth: false,
          ...opts,
        }),
      async () => {
        if (!supabase) return null;
        const { data: course, error } = await supabase
          .from('courses')
          .select('id, title, description, thumbnail_url, published')
          .eq('published', true)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle<Pick<ApiCourse, 'id' | 'title' | 'description' | 'thumbnail_url' | 'published'>>();

        if (error) {
          throw mapSupabaseReadError(error, 'courses');
        }
        if (!course) return null;

        const { data: lessons } = await supabase
          .from('lessons')
          .select('id, title, sequence_number, duration_seconds')
          .eq('course_id', course.id)
          .eq('published', true)
          .order('sequence_number', { ascending: true });

        const list = lessons ?? [];
        return {
          id: course.id,
          title: course.title,
          description: course.description,
          thumbnail_url: course.thumbnail_url,
          lesson_count: list.length,
          lessons: list,
        };
      },
    );
  },
  verifyCertificate(code: string, opts?: ReqOpts) {
    return apiRequest<ApiCertificateVerification>(
      `/api/public/certificates/verify/${encodeURIComponent(code.trim())}`,
      {
        auth: false,
        ...opts,
      },
    );
  },
};

export const profileApi = {
  getProfile(opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () => apiRequest<ApiProfile>('/api/profile', opts),
      async () => {
        const { data: authData, error: authErr } = await supabase!.auth.getUser();
        if (authErr || !authData.user) {
          throw new ApiClientError('Authentication required.', 'UNAUTHORIZED', 401);
        }
        const authUser = authData.user;
        const { data, error } = await supabase!
          .from('profiles')
          .select('*')
          .eq('id', authUser.id)
          .single<Record<string, unknown>>();

        if (error || !data) {
          throw mapSupabaseReadError(error ?? { message: 'Profile not found' }, 'profiles');
        }
        return {
          id: String(data.id ?? authUser.id),
          full_name: typeof data.full_name === 'string' ? data.full_name : '',
          email:
            typeof data.email === 'string' && data.email
              ? data.email
              : authUser.email ?? '',
          phone_number:
            typeof data.phone_number === 'string'
              ? data.phone_number
              : typeof authUser.user_metadata?.phone_number === 'string'
                ? authUser.user_metadata.phone_number
                : null,
          role: normalizeUserRole(data.role),
          created_at:
            typeof data.created_at === 'string'
              ? data.created_at
              : authUser.created_at,
          updated_at:
            typeof data.updated_at === 'string'
              ? data.updated_at
              : authUser.created_at,
        };
      },
    );
  },
  updateProfile(
    payload: { full_name?: string; phone_number?: string | null },
    opts?: ReqOpts,
  ) {
    return withSupabaseReadFallback(
      () =>
        apiRequest<ApiProfile>('/api/profile', {
          method: 'PATCH',
          body: payload,
          ...opts,
        }),
      async () => {
        const { data: authData, error: authErr } = await supabase!.auth.getUser();
        if (authErr || !authData.user) {
          throw new ApiClientError('Authentication required.', 'UNAUTHORIZED', 401);
        }
        const authUser = authData.user;
        const { data, error } = await supabase!
          .from('profiles')
          .update({
            ...(payload.full_name !== undefined
              ? { full_name: payload.full_name }
              : {}),
          })
          .eq('id', authUser.id)
          .select('*')
          .single<Record<string, unknown>>();

        if (error || !data) {
          throw mapSupabaseReadError(error ?? { message: 'Profile update failed' }, 'profiles');
        }
        return {
          id: String(data.id ?? authUser.id),
          full_name: typeof data.full_name === 'string' ? data.full_name : '',
          email:
            typeof data.email === 'string' && data.email
              ? data.email
              : authUser.email ?? '',
          phone_number:
            payload.phone_number !== undefined
              ? payload.phone_number
              : typeof data.phone_number === 'string'
                ? data.phone_number
                : null,
          role: normalizeUserRole(data.role),
          created_at:
            typeof data.created_at === 'string'
              ? data.created_at
              : authUser.created_at,
          updated_at:
            typeof data.updated_at === 'string'
              ? data.updated_at
              : authUser.created_at,
        };
      },
    );
  },
};

export const courseApi = {
  listCourses(opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () => apiRequest<ApiCourse[]>('/api/courses', opts),
      async () => {
        const { data, error } = await supabase!
          .from('courses')
          .select('id, title, description, thumbnail_url, published, created_at, updated_at')
          .eq('published', true)
          .order('created_at', { ascending: true })
          .returns<ApiCourse[]>();

        if (error) {
          throw mapSupabaseReadError(error, 'courses');
        }
        return data ?? [];
      },
    );
  },
  getCourse(courseId: string, opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () => apiRequest<ApiCourse>(`/api/courses/${courseId}`, opts),
      async () => {
        const { data, error } = await supabase!
          .from('courses')
          .select('id, title, description, thumbnail_url, published, created_at, updated_at')
          .eq('id', courseId)
          .eq('published', true)
          .maybeSingle<ApiCourse>();

        if (error) {
          throw mapSupabaseReadError(error, 'courses');
        }
        if (!data) {
          throw new ApiClientError('Course not found.', 'NOT_FOUND', 404);
        }
        return data;
      },
    );
  },
  getEnrollment(courseId: string, opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () =>
        apiRequest<ApiEnrollment | null>(
          `/api/courses/${courseId}/enrollment`,
          opts,
        ),
      async () => {
        const userId = await getCurrentSupabaseUserId();
        const { data, error } = await supabase!
          .from('enrollments')
          .select('id, student_id, course_id, status, enrolled_at, completed_at')
          .eq('student_id', userId)
          .eq('course_id', courseId)
          .order('enrolled_at', { ascending: false })
          .limit(1)
          .maybeSingle<ApiEnrollment>();

        if (error) {
          throw mapSupabaseReadError(error, 'enrollments');
        }
        return data ?? null;
      },
    );
  },
  enroll(courseId: string, opts?: ReqOpts) {
    return apiRequest<ApiEnrollment>(`/api/courses/${courseId}/enrollment`, {
      method: 'POST',
      ...opts,
    });
  },
  getModules(courseId: string, opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () => apiRequest<ApiCourseModule[]>(`/api/courses/${courseId}/modules`, opts),
      async () => {
        const { data, error } = await supabase!
          .from('modules')
          .select('id, course_id, title, description, sequence_number, created_at, updated_at')
          .eq('course_id', courseId)
          .order('sequence_number', { ascending: true });
        if (error) return [];
        return (data ?? []) as ApiCourseModule[];
      },
    );
  },
  getLessons(courseId: string, opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () =>
        apiRequest<ApiStudentLesson[]>(
          `/api/courses/${courseId}/lessons`,
          opts,
        ),
      async () => {
        const userId = await getCurrentSupabaseUserId();
        const [lessonsRes, progressRes] = await Promise.all([
          supabase!
            .from('lessons')
            .select('id, course_id, title, description, duration_seconds, sequence_number')
            .eq('course_id', courseId)
            .eq('published', true)
            .order('sequence_number', { ascending: true }),
          supabase!
            .from('lesson_progress')
            .select('lesson_id, progress_percentage, watched_seconds, completed, completed_at')
            .eq('student_id', userId),
        ]);

        if (lessonsRes.error) {
          throw mapSupabaseReadError(lessonsRes.error, 'lessons');
        }
        if (progressRes.error) {
          throw mapSupabaseReadError(progressRes.error, 'lesson_progress');
        }

        const progressMap = new Map(
          (progressRes.data ?? []).map((row) => [row.lesson_id, row]),
        );

        let allPrevCompleted = true;
        return (lessonsRes.data ?? []).map((lesson) => {
          const prog = progressMap.get(lesson.id);
          const completed = Boolean(prog?.completed);
          let status: ApiStudentLesson['status'];
          if (completed) {
            status = 'completed';
          } else if (allPrevCompleted) {
            status = 'unlocked';
            allPrevCompleted = false;
          } else {
            status = 'locked';
          }

          return {
            id: lesson.id,
            course_id: lesson.course_id,
            title: lesson.title,
            description: status === 'locked' ? null : lesson.description,
            duration_seconds: lesson.duration_seconds,
            sequence_number: lesson.sequence_number,
            status,
            progress_percentage: Number(prog?.progress_percentage ?? 0),
            watched_seconds: prog?.watched_seconds ?? 0,
            completed,
            completed_at: prog?.completed_at ?? null,
          };
        });
      },
    );
  },
  getProgress(courseId: string, opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () =>
        apiRequest<ApiCourseProgressSummary>(
          `/api/courses/${courseId}/progress`,
          opts,
        ),
      async () => {
        const userId = await getCurrentSupabaseUserId();
        const [enrollmentRes, lessonsRes, progressRes] = await Promise.all([
          supabase!
            .from('enrollments')
            .select('status, completed_at')
            .eq('student_id', userId)
            .eq('course_id', courseId)
            .limit(1)
            .maybeSingle<{ status: ApiEnrollment['status']; completed_at: string | null }>(),
          supabase!
            .from('lessons')
            .select('id, sequence_number')
            .eq('course_id', courseId)
            .eq('published', true)
            .order('sequence_number', { ascending: true }),
          supabase!
            .from('lesson_progress')
            .select('lesson_id, completed')
            .eq('student_id', userId),
        ]);

        if (enrollmentRes.error) {
          throw mapSupabaseReadError(enrollmentRes.error, 'enrollments');
        }
        if (lessonsRes.error) {
          throw mapSupabaseReadError(lessonsRes.error, 'lessons');
        }
        if (progressRes.error) {
          throw mapSupabaseReadError(progressRes.error, 'lesson_progress');
        }

        const lessons = lessonsRes.data ?? [];
        const completedSet = new Set(
          (progressRes.data ?? []).filter((r) => r.completed).map((r) => r.lesson_id),
        );
        const totalLessons = lessons.length;
        const completedLessons = lessons.filter((l) => completedSet.has(l.id)).length;
        const nextLesson = lessons.find((l) => !completedSet.has(l.id));

        return {
          course_id: courseId,
          enrollment_status: enrollmentRes.data?.status ?? null,
          total_lessons: totalLessons,
          completed_lessons: completedLessons,
          progress_percentage:
            totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
          next_lesson_id: nextLesson?.id ?? null,
          course_completed: enrollmentRes.data?.status === 'completed',
          completed_at: enrollmentRes.data?.completed_at ?? null,
        };
      },
    );
  },
};

export const lessonApi = {
  getLesson(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiLessonDetail>(`/api/lessons/${lessonId}`, opts);
  },
  getPlayback(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiLessonPlaybackResponse>(
      `/api/lessons/${lessonId}/playback`,
      opts,
    );
  },
};

export const progressApi = {
  startSession(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiStartSessionResponse>('/api/progress/start', {
      method: 'POST',
      body: { lesson_id: lessonId },
      ...opts,
    });
  },
  sendHeartbeat(
    payload: {
      session_id: string;
      session_token: string;
      current_time_seconds?: number;
      playback_rate?: number;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiHeartbeatResponse>('/api/progress/heartbeat', {
      method: 'POST',
      body: payload,
      ...opts,
    });
  },
  completeLesson(
    payload: {
      lesson_id: string;
      session_id: string;
      session_token: string;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiCompleteLessonResponse>('/api/progress/complete', {
      method: 'POST',
      body: payload,
      ...opts,
    });
  },
};

export const telegramApi = {
  getStatus(courseId: string, opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () => apiRequest<ApiTelegramAccess>(`/api/telegram/${courseId}`, opts),
      async () => {
        const userId = await getCurrentSupabaseUserId();
        const { data, error } = await supabase!
          .from('telegram_access')
          .select(
            'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
          )
          .eq('student_id', userId)
          .eq('course_id', courseId)
          .maybeSingle<ApiTelegramAccess>();

        if (error) {
          throw mapSupabaseReadError(error, 'telegram_access');
        }

        return (
          data ?? {
            course_id: courseId,
            invitation_status: 'locked' as const,
            invitation_link: null,
          }
        );
      },
    );
  },
  provision(courseId: string, opts?: ReqOpts) {
    return apiRequest<ApiTelegramAccess>('/api/telegram/provision', {
      method: 'POST',
      body: { course_id: courseId },
      ...opts,
    });
  },
};

export const certificateApi = {
  listMine(opts?: ReqOpts) {
    return withSupabaseReadFallback(
      () => apiRequest<ApiCertificate[]>('/api/certificates', opts),
      async () => {
        const userId = await getCurrentSupabaseUserId();
        const { data, error } = await supabase!
          .from('certificates')
          .select('*')
          .eq('student_id', userId)
          .order('issued_at', { ascending: false })
          .returns<ApiCertificate[]>();
        if (error) {
          if (isMissingTableError(error)) return [];
          throw mapSupabaseReadError(error, 'certificates');
        }
        return data ?? [];
      },
    );
  },
  issueForCourse(courseId: string, opts?: ReqOpts) {
    return apiRequest<ApiCertificate>(
      `/api/certificates/courses/${courseId}/issue`,
      {
        method: 'POST',
        ...opts,
      },
    );
  },
  downloadPdf(certificateId: string, certificateCode?: string, opts?: ReqOpts) {
    return apiDownloadBlob(
      `/api/certificates/${certificateId}/download`,
      `Hilton-zw-Certificate-${certificateCode || certificateId}.pdf`,
      opts,
    );
  },
};

export const assessmentApi = {
  getLessonOverview(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiStudentAssessmentOverview>(
      `/api/assessments/lessons/${lessonId}`,
      opts,
    );
  },
  startAttempt(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiStartedAssessmentAttempt>(
      `/api/assessments/lessons/${lessonId}/start`,
      {
        method: 'POST',
        ...opts,
      },
    );
  },
  submitAttempt(
    attemptId: string,
    answers: Array<{ question_id: string; selected_option_id: string }>,
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiAssessmentResult>(
      `/api/assessments/attempts/${attemptId}/submit`,
      {
        method: 'POST',
        body: { answers },
        ...opts,
      },
    );
  },
  getAttemptReview(attemptId: string, opts?: ReqOpts) {
    return apiRequest<ApiAssessmentResult>(
      `/api/assessments/attempts/${attemptId}`,
      opts,
    );
  },
};

export const adminApi = {
  getOverview(opts?: ReqOpts) {
    return apiRequest<ApiAdminOverview>('/api/admin/overview', opts);
  },
  listStudents(opts?: ReqOpts & { includeDeleted?: boolean }) {
    const qs = opts?.includeDeleted ? '?include_deleted=true' : '';
    return apiRequest<ApiAdminStudentSummary[]>(`/api/admin/students${qs}`, opts);
  },
  getStudent(studentId: string, opts?: ReqOpts) {
    return apiRequest<ApiAdminStudentDetail>(
      `/api/admin/students/${studentId}`,
      opts,
    );
  },
  deleteStudent(
    studentId: string,
    payload: {
      mode?: 'soft' | 'permanent';
      reason?: string;
      confirm_email?: string;
    } = {},
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiDeleteStudentResult>(`/api/admin/students/${studentId}`, {
      method: 'DELETE',
      body: payload,
      ...opts,
    });
  },
  getStudentProgress(studentId: string, opts?: ReqOpts) {
    return apiRequest<ApiAdminStudentProgress>(
      `/api/admin/students/${studentId}/progress`,
      opts,
    );
  },
  listCourses(opts?: ReqOpts) {
    return apiRequest<ApiCourse[]>('/api/admin/courses', opts);
  },
  listCourseModules(courseId: string, opts?: ReqOpts) {
    return apiRequest<ApiCourseModule[]>(
      `/api/admin/courses/${courseId}/modules`,
      opts,
    );
  },
  createModule(
    courseId: string,
    payload: {
      title: string;
      description?: string;
      sequence_number: number;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiCourseModule>(
      `/api/admin/courses/${courseId}/modules`,
      {
        method: 'POST',
        body: payload,
        ...opts,
      },
    );
  },
  updateModule(
    moduleId: string,
    payload: {
      title?: string;
      description?: string;
      sequence_number?: number;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiCourseModule>(`/api/admin/modules/${moduleId}`, {
      method: 'PUT',
      body: payload,
      ...opts,
    });
  },
  deleteModule(moduleId: string, opts?: ReqOpts) {
    return apiRequest<{ id: string; deleted: boolean }>(
      `/api/admin/modules/${moduleId}`,
      {
        method: 'DELETE',
        ...opts,
      },
    );
  },
  getCourseLessons(courseId: string, opts?: ReqOpts) {
    return apiRequest<ApiLesson[]>(
      `/api/admin/courses/${courseId}/lessons`,
      opts,
    );
  },
  getLessonPreview(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiAdminLessonPreviewResponse>(
      `/api/admin/lessons/${lessonId}`,
      opts,
    );
  },
  createCourse(
    payload: {
      title: string;
      description: string;
      thumbnail_url?: string | null;
      published?: boolean;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiCourse>('/api/admin/courses', {
      method: 'POST',
      body: payload,
      ...opts,
    });
  },
  updateCourse(
    courseId: string,
    payload: {
      title?: string;
      description?: string;
      thumbnail_url?: string | null;
      published?: boolean;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiCourse>(`/api/admin/courses/${courseId}`, {
      method: 'PUT',
      body: payload,
      ...opts,
    });
  },
  setCoursePublished(courseId: string, published: boolean, opts?: ReqOpts) {
    return apiRequest<ApiCourse>(`/api/admin/courses/${courseId}/publish`, {
      method: 'PATCH',
      body: { published },
      ...opts,
    });
  },
  createLesson(
    payload: {
      course_id: string;
      module_id?: string | null;
      title: string;
      description: string;
      duration_seconds?: number;
      sequence_number: number;
      published?: boolean;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiLesson>('/api/admin/lessons', {
      method: 'POST',
      body: payload,
      ...opts,
    });
  },
  updateLesson(
    lessonId: string,
    payload: {
      module_id?: string | null;
      title?: string;
      description?: string;
      duration_seconds?: number;
      sequence_number?: number;
      published?: boolean;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiLesson>(`/api/admin/lessons/${lessonId}`, {
      method: 'PUT',
      body: payload,
      ...opts,
    });
  },
  deleteLesson(lessonId: string, opts?: ReqOpts) {
    return apiRequest<{ id: string; deleted: boolean }>(
      `/api/admin/lessons/${lessonId}`,
      {
        method: 'DELETE',
        ...opts,
      },
    );
  },
  reorderLessons(courseId: string, lessonIds: string[], opts?: ReqOpts) {
    return apiRequest<ApiLesson[]>('/api/admin/lessons/reorder', {
      method: 'POST',
      body: { course_id: courseId, lesson_ids: lessonIds },
      ...opts,
    });
  },
  createMuxUpload(
    payload: {
      lesson_id: string;
      cors_origin?: string;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiDirectUploadResponse>('/api/admin/videos/upload', {
      method: 'POST',
      body: payload,
      ...opts,
    });
  },
  cancelLessonUpload(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiLesson>(
      `/api/admin/videos/lessons/${lessonId}/cancel`,
      {
        method: 'POST',
        ...opts,
      },
    );
  },
  syncLessonVideoStatus(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiAdminLessonPreviewResponse>(
      `/api/admin/videos/lessons/${lessonId}/sync`,
      {
        method: 'POST',
        ...opts,
      },
    );
  },
  deleteLessonVideo(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiLesson>(`/api/admin/videos/lessons/${lessonId}`, {
      method: 'DELETE',
      ...opts,
    });
  },
  listTelegramAccess(opts?: ReqOpts) {
    return apiRequest<ApiTelegramAccess[]>('/api/admin/telegram', opts);
  },
  revokeTelegramAccess(studentId: string, courseId: string, opts?: ReqOpts) {
    return apiRequest<ApiTelegramAccess>(
      `/api/admin/telegram/${studentId}/revoke`,
      {
        method: 'POST',
        body: { course_id: courseId },
        ...opts,
      },
    );
  },
  listAccounts(
    params: { status?: 'all' | ApiAccountStatus; search?: string } = {},
    opts?: ReqOpts,
  ) {
    const query = new URLSearchParams();
    if (params.status && params.status !== 'all') {
      query.set('status', params.status);
    }
    if (params.search?.trim()) {
      query.set('search', params.search.trim());
    }
    const qs = query.toString();
    return apiRequest<ApiAdminAccountsResponse>(
      `/api/admin/accounts${qs ? `?${qs}` : ''}`,
      opts,
    );
  },
  getAccountDetail(userId: string, opts?: ReqOpts) {
    return apiRequest<ApiAdminAccountDetail>(
      `/api/admin/accounts/${userId}`,
      opts,
    );
  },
  approveAccount(userId: string, reason?: string, opts?: ReqOpts) {
    return apiRequest<ApiAccountActionResponse>(
      `/api/admin/accounts/${userId}/approve`,
      {
        method: 'POST',
        body: reason?.trim() ? { reason: reason.trim() } : {},
        ...opts,
      },
    );
  },
  rejectAccount(userId: string, reason?: string, opts?: ReqOpts) {
    return apiRequest<ApiAccountActionResponse>(
      `/api/admin/accounts/${userId}/reject`,
      {
        method: 'POST',
        body: reason?.trim() ? { reason: reason.trim() } : {},
        ...opts,
      },
    );
  },
  suspendAccount(userId: string, reason?: string, opts?: ReqOpts) {
    return apiRequest<ApiAccountActionResponse>(
      `/api/admin/accounts/${userId}/suspend`,
      {
        method: 'POST',
        body: reason?.trim() ? { reason: reason.trim() } : {},
        ...opts,
      },
    );
  },
  reactivateAccount(userId: string, reason?: string, opts?: ReqOpts) {
    return apiRequest<ApiAccountActionResponse>(
      `/api/admin/accounts/${userId}/reactivate`,
      {
        method: 'POST',
        body: reason?.trim() ? { reason: reason.trim() } : {},
        ...opts,
      },
    );
  },
  listCertificates(
    params: { search?: string; status?: 'all' | 'active' | 'revoked' } = {},
    opts?: ReqOpts,
  ) {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.status && params.status !== 'all') {
      query.set('status', params.status);
    }
    const qs = query.toString();
    return apiRequest<ApiCertificate[]>(
      `/api/admin/certificates${qs ? `?${qs}` : ''}`,
      opts,
    );
  },
  downloadCertificatePdf(
    certificateId: string,
    certificateCode?: string,
    opts?: ReqOpts,
  ) {
    return apiDownloadBlob(
      `/api/admin/certificates/${certificateId}/download`,
      `Hilton-zw-Certificate-${certificateCode || certificateId}.pdf`,
      opts,
    );
  },
  revokeCertificate(certificateId: string, reason?: string, opts?: ReqOpts) {
    return apiRequest<ApiCertificate>(
      `/api/admin/certificates/${certificateId}/revoke`,
      {
        method: 'POST',
        body: reason?.trim() ? { reason: reason.trim() } : {},
        ...opts,
      },
    );
  },
  getAssessmentSettings(opts?: ReqOpts) {
    return apiRequest<ApiAssessmentSettings>('/api/admin/assessments/settings', opts);
  },
  updateAssessmentSettings(
    payload: {
      default_pass_percentage?: number;
      required_video_completion_percent?: number;
      allow_unlimited_attempts?: boolean;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiAssessmentSettings>('/api/admin/assessments/settings', {
      method: 'PUT',
      body: payload,
      ...opts,
    });
  },
  getLessonAssessment(lessonId: string, opts?: ReqOpts) {
    return apiRequest<ApiAdminAssessmentDetail>(
      `/api/admin/assessments/lessons/${lessonId}`,
      opts,
    );
  },
  saveLessonAssessment(
    lessonId: string,
    payload: {
      title?: string;
      instructions?: string;
      pass_percentage?: number | null;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiLessonAssessment>(
      `/api/admin/assessments/lessons/${lessonId}`,
      {
        method: 'PUT',
        body: payload,
        ...opts,
      },
    );
  },
  createAssessmentQuestion(
    lessonId: string,
    payload: {
      question_number: number;
      question_text: string;
      explanation: string;
      options: Array<{
        option_label: ApiAssessmentOptionLabel;
        option_text: string;
        is_correct: boolean;
      }>;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiAdminQuestionWithOptions>(
      `/api/admin/assessments/lessons/${lessonId}/questions`,
      {
        method: 'POST',
        body: payload,
        ...opts,
      },
    );
  },
  updateAssessmentQuestion(
    questionId: string,
    payload: {
      question_number: number;
      question_text: string;
      explanation: string;
      options: Array<{
        option_label: ApiAssessmentOptionLabel;
        option_text: string;
        is_correct: boolean;
      }>;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiAdminQuestionWithOptions>(
      `/api/admin/assessments/questions/${questionId}`,
      {
        method: 'PUT',
        body: payload,
        ...opts,
      },
    );
  },
  deleteAssessmentQuestion(questionId: string, opts?: ReqOpts) {
    return apiRequest<{ id: string; assessment_unpublished: boolean }>(
      `/api/admin/assessments/questions/${questionId}`,
      {
        method: 'DELETE',
        ...opts,
      },
    );
  },
  setAssessmentPublished(lessonId: string, published: boolean, opts?: ReqOpts) {
    return apiRequest<ApiLessonAssessment>(
      `/api/admin/assessments/lessons/${lessonId}/publish`,
      {
        method: 'PATCH',
        body: { published },
        ...opts,
      },
    );
  },
  getAssessmentAnalytics(
    params: {
      course_id?: string;
      module_id?: string;
      lesson_id?: string;
      student_id?: string;
    } = {},
    opts?: ReqOpts,
  ) {
    const query = new URLSearchParams();
    if (params.course_id) query.set('course_id', params.course_id);
    if (params.module_id) query.set('module_id', params.module_id);
    if (params.lesson_id) query.set('lesson_id', params.lesson_id);
    if (params.student_id) query.set('student_id', params.student_id);
    const qs = query.toString();
    return apiRequest<ApiAdminAssessmentAnalytics>(
      `/api/admin/assessments/analytics${qs ? `?${qs}` : ''}`,
      opts,
    );
  },
};

export interface ApiSuperAdminSetupStatus {
  setup_enabled: boolean;
  super_admin_exists: boolean;
}

export interface ApiSuperAdminCreated {
  id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  role: 'super_admin';
  created_at: string;
  next_step: string;
}

export const setupApi = {
  getSuperAdminStatus(opts?: ReqOpts) {
    return apiRequest<ApiSuperAdminSetupStatus>(
      '/api/setup/super-admin/status',
      {
        auth: false,
        ...opts,
      },
    );
  },
  initializeSuperAdmin(
    setupSecret: string,
    payload: {
      full_name: string;
      email: string;
      phone_number?: string | null;
      password: string;
    },
    opts?: ReqOpts,
  ) {
    return apiRequest<ApiSuperAdminCreated>('/api/setup/super-admin', {
      method: 'POST',
      auth: false,
      headers: {
        'X-Setup-Secret': setupSecret.trim(),
      },
      body: payload,
      ...opts,
    });
  },
};
