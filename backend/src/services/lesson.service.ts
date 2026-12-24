import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  CourseModule,
  Enrollment,
  Lesson,
  LessonAccessState,
  LessonProgress,
  StudentLessonView,
  VideoProcessingStatus,
} from '../types';
import { AppError, badRequest, conflict, notFound } from '../utils/errors';

export const LESSON_SELECT_COLUMNS =
  'id, course_id, module_id, title, description, video_id, mux_upload_id, mux_asset_id, mux_playback_id, video_status, video_error_message, video_aspect_ratio, duration_seconds, sequence_number, published, created_at, updated_at';

export const MODULE_SELECT_COLUMNS =
  'id, course_id, title, description, sequence_number, created_at, updated_at';

export const PROGRESS_SELECT_COLUMNS = '*';

export interface CreateLessonInput {
  course_id: string;
  module_id?: string | null;
  title: string;
  description: string;
  duration_seconds?: number;
  sequence_number: number;
  published?: boolean;
}

export interface UpdateLessonInput {
  module_id?: string | null;
  title?: string;
  description?: string;
  video_id?: string | null;
  mux_upload_id?: string | null;
  mux_asset_id?: string | null;
  mux_playback_id?: string | null;
  video_status?: VideoProcessingStatus;
  video_error_message?: string | null;
  video_aspect_ratio?: string | null;
  duration_seconds?: number;
  sequence_number?: number;
  published?: boolean;
}

export interface CreateModuleInput {
  course_id: string;
  title: string;
  description?: string;
  sequence_number: number;
}

export interface UpdateModuleInput {
  title?: string;
  description?: string;
  sequence_number?: number;
}

export interface AuthorizedLessonContext {
  lesson: Lesson;
  enrollment: Enrollment;
  progress: LessonProgress | null;
  status: LessonAccessState;
}

/**
 * Pure sequential unlocking rules:
 * - Published lessons are ordered ascending by sequence_number.
 * - First published lesson is unlocked (or completed).
 * - Lesson N is unlocked if and only if all published lessons 1..N-1 are completed.
 * - Completed lessons remain accessible.
 */
export function computeSequentialLessonStates(
  publishedLessons: Lesson[],
  progressByLessonId: Map<string, LessonProgress>,
): StudentLessonView[] {
  const ordered = [...publishedLessons].sort(
    (a, b) => a.sequence_number - b.sequence_number,
  );

  let allPreviousCompleted = true;

  return ordered.map((lesson) => {
    const progress = progressByLessonId.get(lesson.id);
    const isCompleted = Boolean(progress?.completed);

    let status: LessonAccessState;
    if (isCompleted) {
      status = 'completed';
    } else if (allPreviousCompleted) {
      status = 'unlocked';
      allPreviousCompleted = false;
    } else {
      status = 'locked';
    }

    return {
      id: lesson.id,
      course_id: lesson.course_id,
      module_id: lesson.module_id ?? null,
      title: lesson.title,
      // Never expose lesson content/description for locked lessons.
      description: status === 'locked' ? null : lesson.description,
      duration_seconds: lesson.duration_seconds,
      sequence_number: lesson.sequence_number,
      video_status: lesson.video_status ?? 'none',
      status,
      progress_percentage: Number(progress?.progress_percentage ?? 0),
      watched_seconds: progress?.watched_seconds ?? 0,
      last_position_seconds: progress?.last_position_seconds ?? 0,
      video_completed: Boolean(progress?.video_completed || isCompleted),
      assessment_passed: Boolean(progress?.assessment_passed || isCompleted),
      completed: isCompleted,
      completed_at: progress?.completed_at ?? null,
    };
  });
}

export class LessonService {
  /**
   * Lists all published lessons in a course for an enrolled student,
   * tagging each as completed, unlocked, or locked without leaking locked content
   * or Mux playback identifiers.
   */
  async listCourseLessonsForStudent(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    studentId: string,
    courseId: string,
  ): Promise<StudentLessonView[]> {
    const { data: course, error: courseError } = await userSupabase
      .from('courses')
      .select('id')
      .eq('id', courseId)
      .eq('published', true)
      .maybeSingle<{ id: string }>();

    if (courseError) {
      throw new AppError(
        'Failed to verify course',
        'INTERNAL_ERROR',
        500,
        courseError.message,
      );
    }
    if (!course) {
      throw notFound('Course not found or not published');
    }

    const enrollment = await this.requireActiveOrCompletedEnrollment(
      userSupabase,
      studentId,
      courseId,
    );

    if (!enrollment) {
      throw new AppError(
        'You must be enrolled in this course to view its lessons',
        'ENROLLMENT_REQUIRED',
        403,
      );
    }

    const { data: lessons, error: lessonsError } = await adminSupabase
      .from('lessons')
      .select(LESSON_SELECT_COLUMNS)
      .eq('course_id', courseId)
      .eq('published', true)
      .order('sequence_number', { ascending: true })
      .returns<Lesson[]>();

    if (lessonsError) {
      throw new AppError(
        'Failed to load course lessons',
        'INTERNAL_ERROR',
        500,
        lessonsError.message,
      );
    }

    const publishedLessons = lessons ?? [];
    const progressMap = await this.loadStudentProgressMap(
      userSupabase,
      studentId,
      publishedLessons.map((l) => l.id),
    );

    return computeSequentialLessonStates(publishedLessons, progressMap);
  }

  /**
   * Strictly verifies that a student is enrolled and has unlocked a specific lesson.
   * Rejects locked lessons with 403 LESSON_LOCKED.
   */
  async getAuthorizedLessonForStudent(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    studentId: string,
    lessonId: string,
  ): Promise<AuthorizedLessonContext> {
    const { data: lesson, error: lessonError } = await adminSupabase
      .from('lessons')
      .select(LESSON_SELECT_COLUMNS)
      .eq('id', lessonId)
      .eq('published', true)
      .maybeSingle<Lesson>();

    if (lessonError) {
      throw new AppError(
        'Failed to load lesson',
        'INTERNAL_ERROR',
        500,
        lessonError.message,
      );
    }
    if (!lesson) {
      throw notFound('Lesson not found or not published');
    }

    const { data: course, error: courseError } = await userSupabase
      .from('courses')
      .select('id')
      .eq('id', lesson.course_id)
      .eq('published', true)
      .maybeSingle<{ id: string }>();

    if (courseError) {
      throw new AppError(
        'Failed to verify course status',
        'INTERNAL_ERROR',
        500,
        courseError.message,
      );
    }
    if (!course) {
      throw notFound('Course not found or not published');
    }

    const enrollment = await this.requireActiveOrCompletedEnrollment(
      userSupabase,
      studentId,
      lesson.course_id,
    );

    if (!enrollment) {
      throw new AppError(
        'You must be enrolled in this course to access this lesson',
        'ENROLLMENT_REQUIRED',
        403,
      );
    }

    const { data: courseLessons, error: seqError } = await adminSupabase
      .from('lessons')
      .select(LESSON_SELECT_COLUMNS)
      .eq('course_id', lesson.course_id)
      .eq('published', true)
      .lte('sequence_number', lesson.sequence_number)
      .order('sequence_number', { ascending: true })
      .returns<Lesson[]>();

    if (seqError) {
      throw new AppError(
        'Failed to verify lesson sequence',
        'INTERNAL_ERROR',
        500,
        seqError.message,
      );
    }

    const relevantLessons = courseLessons ?? [];
    const progressMap = await this.loadStudentProgressMap(
      userSupabase,
      studentId,
      relevantLessons.map((l) => l.id),
    );

    const states = computeSequentialLessonStates(relevantLessons, progressMap);
    const targetState = states.find((item) => item.id === lesson.id);

    if (!targetState || targetState.status === 'locked') {
      throw new AppError(
        'This lesson is locked. Complete all preceding lessons first.',
        'LESSON_LOCKED',
        403,
      );
    }

    return {
      lesson,
      enrollment,
      progress: progressMap.get(lesson.id) ?? null,
      status: targetState.status,
    };
  }

  private async requireActiveOrCompletedEnrollment(
    userSupabase: SupabaseClient,
    studentId: string,
    courseId: string,
  ): Promise<Enrollment | null> {
    const { data, error } = await userSupabase
      .from('enrollments')
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .in('status', ['active', 'completed'])
      .limit(1)
      .maybeSingle<Enrollment>();

    if (error) {
      throw new AppError(
        'Failed to verify enrolment',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return data ?? null;
  }

  private async loadStudentProgressMap(
    userSupabase: SupabaseClient,
    studentId: string,
    lessonIds: string[],
  ): Promise<Map<string, LessonProgress>> {
    const map = new Map<string, LessonProgress>();
    if (lessonIds.length === 0) return map;

    const { data, error } = await userSupabase
      .from('lesson_progress')
      .select(PROGRESS_SELECT_COLUMNS)
      .eq('student_id', studentId)
      .in('lesson_id', lessonIds)
      .returns<LessonProgress[]>();

    if (error) {
      throw new AppError(
        'Failed to load student progress',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    for (const row of data ?? []) {
      map.set(row.lesson_id, row);
    }

    return map;
  }

  // -------------------------------------------------------------------------
  // Course Module Operations
  // -------------------------------------------------------------------------

  async listCourseModules(
    supabase: SupabaseClient,
    courseId: string,
  ): Promise<CourseModule[]> {
    const { data, error } = await supabase
      .from('modules')
      .select(MODULE_SELECT_COLUMNS)
      .eq('course_id', courseId)
      .order('sequence_number', { ascending: true })
      .returns<CourseModule[]>();

    if (error) {
      throw new AppError(
        'Failed to load course modules',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return data ?? [];
  }

  async createModule(
    adminSupabase: SupabaseClient,
    input: CreateModuleInput,
  ): Promise<CourseModule> {
    const { data, error } = await adminSupabase
      .from('modules')
      .insert({
        course_id: input.course_id,
        title: input.title,
        description: input.description ?? '',
        sequence_number: input.sequence_number,
      })
      .select(MODULE_SELECT_COLUMNS)
      .single<CourseModule>();

    if (error) {
      if (error.code === '23505') {
        throw conflict(
          `A module with sequence_number ${input.sequence_number} already exists in this course`,
        );
      }
      if (error.code === '23503') {
        throw notFound('Course not found');
      }
      throw new AppError('Failed to create module', 'INTERNAL_ERROR', 500, error.message);
    }

    return data;
  }

  async updateModule(
    adminSupabase: SupabaseClient,
    moduleId: string,
    input: UpdateModuleInput,
  ): Promise<CourseModule> {
    const { data, error } = await adminSupabase
      .from('modules')
      .update(input)
      .eq('id', moduleId)
      .select(MODULE_SELECT_COLUMNS)
      .maybeSingle<CourseModule>();

    if (error) {
      if (error.code === '23505') {
        throw conflict('Another module in this course already uses that sequence_number');
      }
      throw new AppError('Failed to update module', 'INTERNAL_ERROR', 500, error.message);
    }
    if (!data) {
      throw notFound('Module not found');
    }
    return data;
  }

  async deleteModule(adminSupabase: SupabaseClient, moduleId: string): Promise<void> {
    const { data, error } = await adminSupabase
      .from('modules')
      .delete()
      .eq('id', moduleId)
      .select('id')
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new AppError('Failed to delete module', 'INTERNAL_ERROR', 500, error.message);
    }
    if (!data) {
      throw notFound('Module not found');
    }
  }

  // -------------------------------------------------------------------------
  // Administrator lesson operations (call only after adminMiddleware)
  // -------------------------------------------------------------------------

  async getLessonForAdmin(
    adminSupabase: SupabaseClient,
    lessonId: string,
  ): Promise<Lesson> {
    const { data, error } = await adminSupabase
      .from('lessons')
      .select(LESSON_SELECT_COLUMNS)
      .eq('id', lessonId)
      .maybeSingle<Lesson>();

    if (error) {
      throw new AppError('Failed to fetch lesson from database', 'DATABASE_ERROR', 500, {
        operation: 'db.lessons.get_for_admin',
        internalMessage: `${error.code ?? 'DB_ERR'}: ${error.message}`,
      });
    }
    if (!data) {
      throw notFound('Lesson not found');
    }
    return data;
  }

  async createLesson(
    adminSupabase: SupabaseClient,
    input: CreateLessonInput,
  ): Promise<Lesson> {
    const { data, error } = await adminSupabase
      .from('lessons')
      .insert({
        course_id: input.course_id,
        module_id: input.module_id ?? null,
        title: input.title,
        description: input.description,
        duration_seconds: input.duration_seconds ?? 0,
        sequence_number: input.sequence_number,
        published: input.published ?? false,
        video_status: 'none',
      })
      .select(LESSON_SELECT_COLUMNS)
      .single<Lesson>();

    if (error) {
      if (error.code === '23505') {
        throw conflict(
          `A lesson with sequence_number ${input.sequence_number} already exists in this course`,
        );
      }
      if (error.code === '23503') {
        throw notFound('Course or module not found');
      }
      throw new AppError('Failed to create lesson in database', 'DATABASE_ERROR', 500, {
        operation: 'db.lessons.create',
        internalMessage: `${error.code ?? 'DB_ERR'}: ${error.message}`,
      });
    }

    return data;
  }

  async updateLesson(
    adminSupabase: SupabaseClient,
    lessonId: string,
    input: UpdateLessonInput,
  ): Promise<Lesson> {
    const { data, error } = await adminSupabase
      .from('lessons')
      .update(input)
      .eq('id', lessonId)
      .select(LESSON_SELECT_COLUMNS)
      .maybeSingle<Lesson>();

    if (error) {
      if (error.code === '23505') {
        throw conflict('Another lesson in this course already uses that sequence_number');
      }
      if (error.code === '23503') {
        throw notFound('Specified module does not exist');
      }
      throw new AppError('Failed to update lesson in database', 'DATABASE_ERROR', 500, {
        operation: 'db.lessons.update',
        internalMessage: `${error.code ?? 'DB_ERR'}: ${error.message}`,
      });
    }

    if (!data) {
      throw notFound('Lesson not found');
    }

    return data;
  }

  async deleteLesson(adminSupabase: SupabaseClient, lessonId: string): Promise<void> {
    const { data, error } = await adminSupabase
      .from('lessons')
      .delete()
      .eq('id', lessonId)
      .select('id')
      .maybeSingle<{ id: string }>();

    if (error) {
      throw new AppError('Failed to delete lesson from database', 'DATABASE_ERROR', 500, {
        operation: 'db.lessons.delete',
        internalMessage: `${error.code ?? 'DB_ERR'}: ${error.message}`,
      });
    }
    if (!data) {
      throw notFound('Lesson not found');
    }
  }

  async reorderLessons(
    adminSupabase: SupabaseClient,
    courseId: string,
    lessonIds: string[],
  ): Promise<Lesson[]> {
    const { error: rpcError } = await adminSupabase.rpc('reorder_course_lessons', {
      p_course_id: courseId,
      p_lesson_ids: lessonIds,
    });

    if (rpcError) {
      throw badRequest(rpcError.message);
    }

    const { data, error } = await adminSupabase
      .from('lessons')
      .select(LESSON_SELECT_COLUMNS)
      .eq('course_id', courseId)
      .order('sequence_number', { ascending: true })
      .returns<Lesson[]>();

    if (error) {
      throw new AppError(
        'Failed to reload reordered lessons',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return data ?? [];
  }
}
