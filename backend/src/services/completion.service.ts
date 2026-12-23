import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../types/env';
import type {
  CompletionEvaluationResult,
  Enrollment,
  Lesson,
  LessonProgress,
  TelegramAccess,
} from '../types';
import { AppError } from '../utils/errors';
import { TelegramService } from './telegram.service';

export class CompletionService {
  private readonly telegramService: TelegramService;
  private readonly nowProvider: () => Date;

  constructor(
    telegramService: TelegramService = new TelegramService(),
    nowProvider: () => Date = () => new Date(),
  ) {
    this.telegramService = telegramService;
    this.nowProvider = nowProvider;
  }

  /**
   * Idempotently evaluates whether all required published lessons in a course
   * have been completed by a student. When complete:
   * 1. Marks enrolment as 'completed' with timestamp (preserving original if already completed).
   * 2. Triggers Telegram invitation provisioning.
   * 3. If Telegram provisioning fails, preserves course completion and returns
   *    an actionable error so the student can securely retry later.
   */
  async evaluateAndCompleteCourse(
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    courseId: string,
  ): Promise<CompletionEvaluationResult> {
    // 1. Retrieve all required published lessons for the course.
    const { data: lessons, error: lessonsError } = await adminSupabase
      .from('lessons')
      .select('id')
      .eq('course_id', courseId)
      .eq('published', true)
      .returns<Pick<Lesson, 'id'>[]>();

    if (lessonsError) {
      throw new AppError(
        'Failed to retrieve published lessons for completion check',
        'INTERNAL_ERROR',
        500,
        lessonsError.message,
      );
    }

    const requiredLessonIds = (lessons ?? []).map((lesson) => lesson.id);
    if (requiredLessonIds.length === 0) {
      return {
        course_id: courseId,
        course_completed: false,
        already_completed: false,
        completed_lessons: 0,
        total_lessons: 0,
        completed_at: null,
        telegram_access: null,
      };
    }

    // 2. Retrieve student's progress for those lessons.
    const { data: progressRows, error: progressError } = await adminSupabase
      .from('lesson_progress')
      .select('lesson_id, completed')
      .eq('student_id', studentId)
      .in('lesson_id', requiredLessonIds)
      .returns<Pick<LessonProgress, 'lesson_id' | 'completed'>[]>();

    if (progressError) {
      throw new AppError(
        'Failed to retrieve lesson progress for completion check',
        'INTERNAL_ERROR',
        500,
        progressError.message,
      );
    }

    const completedLessonIds = new Set(
      (progressRows ?? []).filter((r) => r.completed).map((r) => r.lesson_id),
    );
    const completedCount = requiredLessonIds.filter((id) =>
      completedLessonIds.has(id),
    ).length;

    // 3. Verify all required lessons are completed.
    if (completedCount < requiredLessonIds.length) {
      return {
        course_id: courseId,
        course_completed: false,
        already_completed: false,
        completed_lessons: completedCount,
        total_lessons: requiredLessonIds.length,
        completed_at: null,
        telegram_access: null,
      };
    }

    // 4. Inspect existing enrolment to preserve idempotency.
    const { data: enrollment, error: enrollmentError } = await adminSupabase
      .from('enrollments')
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .in('status', ['active', 'completed'])
      .limit(1)
      .maybeSingle<Enrollment>();

    if (enrollmentError || !enrollment) {
      throw new AppError(
        'Active enrolment not found during course completion',
        'ENROLLMENT_REQUIRED',
        403,
      );
    }

    const alreadyCompleted = enrollment.status === 'completed';
    let completedAt = enrollment.completed_at;

    // 5. Update enrolment status to completed only if not already completed.
    if (!alreadyCompleted) {
      completedAt = this.nowProvider().toISOString();

      const { error: updateError } = await adminSupabase
        .from('enrollments')
        .update({
          status: 'completed',
          completed_at: completedAt,
        })
        .eq('id', enrollment.id)
        .eq('status', 'active');

      if (updateError) {
        throw new AppError(
          'Failed to mark course enrolment completed',
          'INTERNAL_ERROR',
          500,
          updateError.message,
        );
      }
    }

    // 6. Trigger idempotent Telegram invitation provisioning.
    // Preserve course completion even if Telegram API temporarily fails.
    let telegramAccess: TelegramAccess | null = null;
    let telegramError: string | undefined;

    try {
      telegramAccess = await this.telegramService.provisionAccessForCompletedStudent(
        adminSupabase,
        env,
        studentId,
        courseId,
      );
    } catch (err) {
      telegramError =
        err instanceof Error
          ? err.message
          : 'Telegram invitation provisioning failed; retry is available';
    }

    return {
      course_id: courseId,
      course_completed: true,
      already_completed: alreadyCompleted,
      completed_lessons: completedCount,
      total_lessons: requiredLessonIds.length,
      completed_at: completedAt,
      telegram_access: telegramAccess,
      ...(telegramError ? { telegram_provisioning_error: telegramError } : {}),
    };
  }
}
