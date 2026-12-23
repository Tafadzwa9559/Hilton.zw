import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Course,
  CourseProgressSummary,
  Enrollment,
  Lesson,
  LessonProgress,
} from '../types';
import { AppError, conflict, notFound } from '../utils/errors';

export interface CreateCourseInput {
  title: string;
  description: string;
  thumbnail_url?: string | null;
  published?: boolean;
}

export interface UpdateCourseInput {
  title?: string;
  description?: string;
  thumbnail_url?: string | null;
  published?: boolean;
}

export class CourseService {
  /**
   * Lists published courses using the student's RLS-scoped Supabase client.
   */
  async listPublishedCourses(userSupabase: SupabaseClient): Promise<Course[]> {
    const { data, error } = await userSupabase
      .from('courses')
      .select('id, title, description, thumbnail_url, published, created_at, updated_at')
      .eq('published', true)
      .order('created_at', { ascending: true })
      .returns<Course[]>();

    if (error) {
      throw new AppError('Failed to fetch courses', 'INTERNAL_ERROR', 500, error.message);
    }

    return data ?? [];
  }

  /**
   * Retrieves a single published course via RLS-scoped client.
   */
  async getPublishedCourse(
    userSupabase: SupabaseClient,
    courseId: string,
  ): Promise<Course> {
    const { data, error } = await userSupabase
      .from('courses')
      .select('id, title, description, thumbnail_url, published, created_at, updated_at')
      .eq('id', courseId)
      .eq('published', true)
      .maybeSingle<Course>();

    if (error) {
      throw new AppError('Failed to fetch course', 'INTERNAL_ERROR', 500, error.message);
    }

    if (!data) {
      throw notFound('Course not found or not published');
    }

    return data;
  }

  /**
   * Returns the authenticated student's enrolment for a course (RLS-enforced).
   */
  async getStudentEnrollment(
    userSupabase: SupabaseClient,
    studentId: string,
    courseId: string,
  ): Promise<Enrollment | null> {
    await this.getPublishedCourse(userSupabase, courseId);

    const { data, error } = await userSupabase
      .from('enrollments')
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .order('enrolled_at', { ascending: false })
      .limit(1)
      .maybeSingle<Enrollment>();

    if (error) {
      throw new AppError(
        'Failed to fetch enrolment',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return data ?? null;
  }

  /**
   * Enrols an authenticated student into a published course idempotently.
   * Prevents duplicate active/completed enrolments.
   */
  async enrollStudent(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    studentId: string,
    courseId: string,
  ): Promise<{ enrollment: Enrollment; already_enrolled: boolean }> {
    await this.getPublishedCourse(userSupabase, courseId);

    const existing = await this.getStudentEnrollment(userSupabase, studentId, courseId);
    if (existing && (existing.status === 'active' || existing.status === 'completed')) {
      return { enrollment: existing, already_enrolled: true };
    }

    const { data, error } = await adminSupabase
      .from('enrollments')
      .insert({
        student_id: studentId,
        course_id: courseId,
        status: 'active',
      })
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .single<Enrollment>();

    if (error) {
      if (error.code === '23505') {
        const retryExisting = await this.getStudentEnrollment(
          userSupabase,
          studentId,
          courseId,
        );
        if (retryExisting) {
          return { enrollment: retryExisting, already_enrolled: true };
        }
        throw conflict('Student is already enrolled in this course');
      }
      throw new AppError(
        'Failed to enrol student in course',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return { enrollment: data, already_enrolled: false };
  }

  /**
   * Computes high-level course progress summary for an authenticated student.
   */
  async getCourseProgressSummary(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    studentId: string,
    courseId: string,
  ): Promise<CourseProgressSummary> {
    await this.getPublishedCourse(userSupabase, courseId);

    const enrollment = await this.getStudentEnrollment(userSupabase, studentId, courseId);

    const { data: lessons, error: lessonsError } = await adminSupabase
      .from('lessons')
      .select('id, sequence_number')
      .eq('course_id', courseId)
      .eq('published', true)
      .order('sequence_number', { ascending: true })
      .returns<Pick<Lesson, 'id' | 'sequence_number'>[]>();

    if (lessonsError) {
      throw new AppError(
        'Failed to fetch course lessons',
        'INTERNAL_ERROR',
        500,
        lessonsError.message,
      );
    }

    const publishedLessons = lessons ?? [];
    const lessonIds = publishedLessons.map((l) => l.id);

    let progressRows: LessonProgress[] = [];
    if (lessonIds.length > 0) {
      const { data: rows, error: progressError } = await userSupabase
        .from('lesson_progress')
        .select(
          'id, student_id, lesson_id, progress_percentage, watched_seconds, completed, last_watched_at, completed_at',
        )
        .eq('student_id', studentId)
        .in('lesson_id', lessonIds)
        .returns<LessonProgress[]>();

      if (progressError) {
        throw new AppError(
          'Failed to fetch lesson progress',
          'INTERNAL_ERROR',
          500,
          progressError.message,
        );
      }
      progressRows = rows ?? [];
    }

    const completedSet = new Set(
      progressRows.filter((row) => row.completed).map((row) => row.lesson_id),
    );
    const totalLessons = publishedLessons.length;
    const completedLessons = publishedLessons.filter((l) => completedSet.has(l.id)).length;
    const progressPercentage =
      totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

    const nextLesson = publishedLessons.find((l) => !completedSet.has(l.id));

    return {
      course_id: courseId,
      enrollment_status: enrollment?.status ?? null,
      total_lessons: totalLessons,
      completed_lessons: completedLessons,
      progress_percentage: progressPercentage,
      next_lesson_id: enrollment ? (nextLesson?.id ?? null) : null,
      course_completed: enrollment?.status === 'completed',
      completed_at: enrollment?.completed_at ?? null,
    };
  }

  // -------------------------------------------------------------------------
  // Administrator course management operations (call only after adminMiddleware)
  // -------------------------------------------------------------------------

  async listAllCoursesForAdmin(adminSupabase: SupabaseClient): Promise<Course[]> {
    const { data, error } = await adminSupabase
      .from('courses')
      .select('id, title, description, thumbnail_url, published, created_at, updated_at')
      .order('created_at', { ascending: false })
      .returns<Course[]>();

    if (error) {
      throw new AppError('Failed to list courses', 'INTERNAL_ERROR', 500, error.message);
    }

    return data ?? [];
  }

  async createCourse(
    adminSupabase: SupabaseClient,
    input: CreateCourseInput,
  ): Promise<Course> {
    const { data, error } = await adminSupabase
      .from('courses')
      .insert({
        title: input.title,
        description: input.description,
        thumbnail_url: input.thumbnail_url ?? null,
        published: input.published ?? false,
      })
      .select('id, title, description, thumbnail_url, published, created_at, updated_at')
      .single<Course>();

    if (error) {
      throw new AppError('Failed to create course', 'INTERNAL_ERROR', 500, error.message);
    }

    return data;
  }

  async updateCourse(
    adminSupabase: SupabaseClient,
    courseId: string,
    input: UpdateCourseInput,
  ): Promise<Course> {
    const { data, error } = await adminSupabase
      .from('courses')
      .update(input)
      .eq('id', courseId)
      .select('id, title, description, thumbnail_url, published, created_at, updated_at')
      .maybeSingle<Course>();

    if (error) {
      throw new AppError('Failed to update course', 'INTERNAL_ERROR', 500, error.message);
    }

    if (!data) {
      throw notFound('Course not found');
    }

    return data;
  }

  async setCoursePublished(
    adminSupabase: SupabaseClient,
    courseId: string,
    published: boolean,
  ): Promise<Course> {
    return this.updateCourse(adminSupabase, courseId, { published });
  }
}
