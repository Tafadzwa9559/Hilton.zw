import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../types/env';
import type {
  AssessmentOption,
  AssessmentOptionLabel,
  AssessmentQuestion,
  AssessmentSettings,
  AuthenticatedUser,
  CompletionEvaluationResult,
  Lesson,
  LessonAssessment,
  Profile,
  StudentAssessmentAnswer,
  StudentAssessmentAttempt,
} from '../types';
import { getMinCompletionPercent } from '../config/env';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors';
import { LessonService } from './lesson.service';
import { CompletionService } from './completion.service';
import type {
  AssessmentQuestionInput,
  SubmitAssessmentAttemptInput,
  UpdateAssessmentSettingsInput,
  UpsertLessonAssessmentInput,
} from '../validators/assessment.validator';

export const REQUIRED_QUESTIONS_PER_ASSESSMENT = 10;
const REQUIRED_OPTION_LABELS: AssessmentOptionLabel[] = ['A', 'B', 'C', 'D'];

export interface StudentQuestionView {
  id: string;
  question_number: number;
  question_text: string;
  options: Array<{
    id: string;
    option_label: AssessmentOptionLabel;
    option_text: string;
  }>;
}

export interface AdminQuestionWithOptions extends AssessmentQuestion {
  options: AssessmentOption[];
}

export interface AdminAssessmentDetail {
  assessment: LessonAssessment | null;
  lesson: Pick<Lesson, 'id' | 'course_id' | 'module_id' | 'title' | 'sequence_number'>;
  effective_pass_percentage: number;
  questions: AdminQuestionWithOptions[];
  validation: {
    is_valid_to_publish: boolean;
    valid_question_count: number;
    required_question_count: number;
    issues: string[];
  };
}

export interface StudentAssessmentOverview {
  lesson_id: string;
  lesson_title: string;
  assessment_exists: boolean;
  assessment_published: boolean;
  assessment_id: string | null;
  title: string;
  instructions: string;
  question_count: number;
  required_pass_percentage: number;
  video_completed: boolean;
  assessment_passed: boolean;
  can_start: boolean;
  attempt_count: number;
  highest_score: number | null;
  latest_attempt: Pick<
    StudentAssessmentAttempt,
    | 'id'
    | 'attempt_number'
    | 'score_percentage'
    | 'correct_answers'
    | 'incorrect_answers'
    | 'total_questions'
    | 'required_pass_percentage'
    | 'passed'
    | 'submitted_at'
  > | null;
}

export interface StartedAssessmentAttempt {
  attempt_id: string;
  attempt_number: number;
  assessment_id: string;
  lesson_id: string;
  lesson_title: string;
  title: string;
  instructions: string;
  total_questions: number;
  required_pass_percentage: number;
  started_at: string;
  questions: StudentQuestionView[];
}

export interface GradedQuestionResult {
  question_id: string;
  question_number: number;
  question_text: string;
  selected_option_id: string;
  selected_option_label: AssessmentOptionLabel;
  selected_option_text: string;
  correct_option_id: string;
  correct_option_label: AssessmentOptionLabel;
  correct_option_text: string;
  is_correct: boolean;
  explanation: string;
}

export interface AssessmentResultPayload {
  attempt_id: string;
  attempt_number: number;
  lesson_id: string;
  lesson_title: string;
  total_questions: number;
  correct_answers: number;
  incorrect_answers: number;
  score_percentage: number;
  required_pass_percentage: number;
  passed: boolean;
  submitted_at: string;
  next_lesson_unlocked: boolean;
  course_completion?: CompletionEvaluationResult | null;
  results: GradedQuestionResult[];
}

export interface AssessmentAnalyticsFilters {
  course_id?: string;
  module_id?: string;
  lesson_id?: string;
  student_id?: string;
}

export interface AdminAssessmentAnalytics {
  summary: {
    total_attempts: number;
    passed_attempts: number;
    failed_attempts: number;
    overall_pass_rate: number;
    average_score: number;
  };
  student_performance: Array<{
    student_id: string;
    student_name: string;
    student_email: string;
    lesson_id: string;
    lesson_title: string;
    course_id: string;
    module_id: string | null;
    attempts_count: number;
    latest_score: number;
    highest_score: number;
    passed: boolean;
    last_attempt_at: string;
  }>;
  lesson_analytics: Array<{
    lesson_id: string;
    course_id: string;
    module_id: string | null;
    sequence_number: number;
    lesson_title: string;
    total_attempts: number;
    passed_students: number;
    failed_students: number;
    pass_rate: number;
    average_score: number;
  }>;
  difficult_questions: Array<{
    question_id: string;
    lesson_id: string;
    lesson_title: string;
    question_number: number;
    question_text: string;
    total_answers: number;
    correct_count: number;
    accuracy_rate: number;
  }>;
}

export class AssessmentService {
  private readonly lessonService: LessonService;
  private readonly completionService: CompletionService;
  private readonly nowProvider: () => Date;

  constructor(
    lessonService: LessonService = new LessonService(),
    completionService: CompletionService = new CompletionService(),
    nowProvider: () => Date = () => new Date(),
  ) {
    this.lessonService = lessonService;
    this.completionService = completionService;
    this.nowProvider = nowProvider;
  }

  // -------------------------------------------------------------------------
  // Global Assessment Settings (Super Admin)
  // -------------------------------------------------------------------------

  async getGlobalSettings(
    adminSupabase: SupabaseClient,
    env: Env,
  ): Promise<AssessmentSettings> {
    const fallback: AssessmentSettings = {
      id: 1,
      default_pass_percentage: 70,
      required_question_count: REQUIRED_QUESTIONS_PER_ASSESSMENT,
      required_video_completion_percent: getMinCompletionPercent(env),
      allow_unlimited_attempts: true,
      updated_by: null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await adminSupabase
      .from('assessment_settings')
      .select(
        'id, default_pass_percentage, required_question_count, required_video_completion_percent, allow_unlimited_attempts, updated_by, updated_at',
      )
      .eq('id', 1)
      .maybeSingle<AssessmentSettings>();

    if (error || !data) {
      return fallback;
    }

    return data;
  }

  async updateGlobalSettings(
    adminSupabase: SupabaseClient,
    env: Env,
    actor: AuthenticatedUser,
    input: UpdateAssessmentSettingsInput,
  ): Promise<AssessmentSettings> {
    const current = await this.getGlobalSettings(adminSupabase, env);
    const nowIso = this.nowProvider().toISOString();

    const { data, error } = await adminSupabase
      .from('assessment_settings')
      .upsert(
        {
          id: 1,
          default_pass_percentage:
            input.default_pass_percentage ?? current.default_pass_percentage,
          required_question_count: REQUIRED_QUESTIONS_PER_ASSESSMENT,
          required_video_completion_percent:
            input.required_video_completion_percent ??
            current.required_video_completion_percent,
          allow_unlimited_attempts:
            input.allow_unlimited_attempts ?? current.allow_unlimited_attempts,
          updated_by: actor.id,
          updated_at: nowIso,
        },
        { onConflict: 'id' },
      )
      .select(
        'id, default_pass_percentage, required_question_count, required_video_completion_percent, allow_unlimited_attempts, updated_by, updated_at',
      )
      .single<AssessmentSettings>();

    if (error || !data) {
      throw new AppError(
        'Failed to update global assessment settings',
        'DATABASE_ERROR',
        500,
        error?.message,
      );
    }

    return data;
  }

  // -------------------------------------------------------------------------
  // Student Assessment Experience (Zero Pre-Submission Answer Leakage)
  // -------------------------------------------------------------------------

  async getStudentLessonAssessmentOverview(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    lessonId: string,
  ): Promise<StudentAssessmentOverview> {
    const context = await this.lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      studentId,
      lessonId,
    );

    const settings = await this.getGlobalSettings(adminSupabase, env);

    const { data: assessment } = await adminSupabase
      .from('lesson_assessments')
      .select(
        'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
      )
      .eq('lesson_id', lessonId)
      .maybeSingle<LessonAssessment>();

    const videoCompleted = Boolean(
      context.progress?.video_completed || context.progress?.completed,
    );
    const assessmentPassed = Boolean(
      context.progress?.assessment_passed || context.progress?.completed,
    );

    let submittedAttempts: StudentAssessmentAttempt[] = [];
    let questionCount = 0;

    if (assessment) {
      const [questionsRes, attemptsRes] = await Promise.all([
        adminSupabase
          .from('assessment_questions')
          .select('id')
          .eq('assessment_id', assessment.id)
          .returns<Pick<AssessmentQuestion, 'id'>[]>(),
        adminSupabase
          .from('student_assessment_attempts')
          .select(
            'id, student_id, lesson_id, assessment_id, attempt_number, status, total_questions, correct_answers, incorrect_answers, score_percentage, required_pass_percentage, passed, started_at, submitted_at',
          )
          .eq('student_id', studentId)
          .eq('assessment_id', assessment.id)
          .eq('status', 'submitted')
          .order('attempt_number', { ascending: false })
          .returns<StudentAssessmentAttempt[]>(),
      ]);

      questionCount = (questionsRes.data ?? []).length;
      submittedAttempts = attemptsRes.data ?? [];
    }

    const effectivePass =
      assessment?.pass_percentage ?? settings.default_pass_percentage;
    const isPublishedReady = Boolean(
      assessment?.published && questionCount === REQUIRED_QUESTIONS_PER_ASSESSMENT,
    );
    const highestScore =
      submittedAttempts.length > 0
        ? Math.max(...submittedAttempts.map((a) => Number(a.score_percentage)))
        : null;
    const latest = submittedAttempts[0] ?? null;

    return {
      lesson_id: context.lesson.id,
      lesson_title: context.lesson.title,
      assessment_exists: Boolean(assessment),
      assessment_published: isPublishedReady,
      assessment_id: isPublishedReady ? assessment!.id : null,
      title: assessment?.title ?? `${context.lesson.title} — Assessment`,
      instructions:
        assessment?.instructions ??
        'Answer all 10 multiple-choice questions carefully. You must meet the required pass mark to unlock the next lesson.',
      question_count: questionCount,
      required_pass_percentage: effectivePass,
      video_completed: videoCompleted,
      assessment_passed: assessmentPassed,
      can_start: videoCompleted && isPublishedReady,
      attempt_count: submittedAttempts.length,
      highest_score: highestScore,
      latest_attempt: latest
        ? {
            id: latest.id,
            attempt_number: latest.attempt_number,
            score_percentage: Number(latest.score_percentage),
            correct_answers: latest.correct_answers,
            incorrect_answers: latest.incorrect_answers,
            total_questions: latest.total_questions,
            required_pass_percentage: latest.required_pass_percentage,
            passed: latest.passed,
            submitted_at: latest.submitted_at,
          }
        : null,
    };
  }

  /**
   * Starts a fresh tracked assessment attempt for an approved, sequentially
   * authorized student who has completed the lesson video.
   *
   * Strictly strips `is_correct` and `explanation` from the payload.
   */
  async startAssessmentAttempt(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    lessonId: string,
  ): Promise<StartedAssessmentAttempt> {
    const context = await this.lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      studentId,
      lessonId,
    );

    const videoCompleted = Boolean(
      context.progress?.video_completed || context.progress?.completed,
    );
    if (!videoCompleted) {
      throw new AppError(
        'Complete the required lesson video before starting the assessment.',
        'PROGRESS_THRESHOLD_NOT_MET',
        403,
      );
    }

    const { data: assessment, error: assessmentErr } = await adminSupabase
      .from('lesson_assessments')
      .select(
        'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
      )
      .eq('lesson_id', lessonId)
      .eq('published', true)
      .maybeSingle<LessonAssessment>();

    if (assessmentErr) {
      throw new AppError(
        'Failed to load lesson assessment',
        'DATABASE_ERROR',
        500,
        assessmentErr.message,
      );
    }

    if (!assessment) {
      throw new AppError(
        'The assessment for this lesson is not published yet. Please check back shortly.',
        'ASSESSMENT_NOT_READY',
        400,
      );
    }

    const questionsWithOptions = await this.loadQuestionsWithOptions(
      adminSupabase,
      assessment.id,
    );
    const validation = this.validateAssessmentForPublishing(questionsWithOptions);
    if (!validation.is_valid_to_publish) {
      throw new AppError(
        'This lesson assessment is incomplete and cannot be started yet.',
        'ASSESSMENT_NOT_READY',
        400,
      );
    }

    const settings = await this.getGlobalSettings(adminSupabase, env);
    const requiredPass =
      assessment.pass_percentage ?? settings.default_pass_percentage;

    // Determine next sequential attempt_number
    const { data: existingAttempts } = await adminSupabase
      .from('student_assessment_attempts')
      .select('attempt_number')
      .eq('student_id', studentId)
      .eq('assessment_id', assessment.id)
      .order('attempt_number', { ascending: false })
      .limit(1)
      .returns<Pick<StudentAssessmentAttempt, 'attempt_number'>[]>();

    const nextAttemptNumber = (existingAttempts?.[0]?.attempt_number ?? 0) + 1;
    const nowIso = this.nowProvider().toISOString();

    const { data: attempt, error: insertErr } = await adminSupabase
      .from('student_assessment_attempts')
      .insert({
        student_id: studentId,
        lesson_id: lessonId,
        assessment_id: assessment.id,
        attempt_number: nextAttemptNumber,
        status: 'in_progress',
        total_questions: REQUIRED_QUESTIONS_PER_ASSESSMENT,
        correct_answers: 0,
        incorrect_answers: 0,
        score_percentage: 0,
        required_pass_percentage: requiredPass,
        passed: false,
        started_at: nowIso,
        submitted_at: null,
      })
      .select(
        'id, student_id, lesson_id, assessment_id, attempt_number, status, total_questions, correct_answers, incorrect_answers, score_percentage, required_pass_percentage, passed, started_at, submitted_at',
      )
      .single<StudentAssessmentAttempt>();

    if (insertErr || !attempt) {
      throw new AppError(
        'Failed to start assessment attempt',
        'DATABASE_ERROR',
        500,
        insertErr?.message,
      );
    }

    // Strictly sanitize output: NEVER include is_correct or explanation before submission
    const sanitizedQuestions: StudentQuestionView[] = questionsWithOptions.map(
      (q) => ({
        id: q.id,
        question_number: q.question_number,
        question_text: q.question_text,
        options: q.options.map((opt) => ({
          id: opt.id,
          option_label: opt.option_label,
          option_text: opt.option_text,
        })),
      }),
    );

    return {
      attempt_id: attempt.id,
      attempt_number: attempt.attempt_number,
      assessment_id: assessment.id,
      lesson_id: context.lesson.id,
      lesson_title: context.lesson.title,
      title: assessment.title,
      instructions: assessment.instructions,
      total_questions: REQUIRED_QUESTIONS_PER_ASSESSMENT,
      required_pass_percentage: requiredPass,
      started_at: attempt.started_at,
      questions: sanitizedQuestions,
    };
  }

  /**
   * Atomically grades a student's 10 submitted answers on the server, prevents
   * duplicate/replayed submissions, updates lesson completion if passed, and
   * evaluates course completion + certificate + Telegram provisioning.
   */
  async submitAssessmentAttempt(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    attemptId: string,
    input: SubmitAssessmentAttemptInput,
  ): Promise<AssessmentResultPayload> {
    const { data: attempt, error: attemptErr } = await adminSupabase
      .from('student_assessment_attempts')
      .select(
        'id, student_id, lesson_id, assessment_id, attempt_number, status, total_questions, correct_answers, incorrect_answers, score_percentage, required_pass_percentage, passed, started_at, submitted_at',
      )
      .eq('id', attemptId)
      .maybeSingle<StudentAssessmentAttempt>();

    if (attemptErr) {
      throw new AppError(
        'Failed to retrieve assessment attempt',
        'DATABASE_ERROR',
        500,
        attemptErr.message,
      );
    }

    if (!attempt) {
      throw notFound('Assessment attempt not found');
    }

    if (attempt.student_id !== studentId) {
      throw forbidden('You are not authorized to submit this assessment attempt');
    }

    if (attempt.status !== 'in_progress') {
      throw new AppError(
        'This assessment attempt has already been submitted.',
        'ATTEMPT_ALREADY_SUBMITTED',
        409,
      );
    }

    // Re-verify lesson authorization & video completion server-side
    const context = await this.lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      studentId,
      attempt.lesson_id,
    );

    const videoCompleted = Boolean(
      context.progress?.video_completed || context.progress?.completed,
    );
    if (!videoCompleted) {
      throw new AppError(
        'Lesson video must be completed before submitting the assessment.',
        'PROGRESS_THRESHOLD_NOT_MET',
        403,
      );
    }

    const questionsWithOptions = await this.loadQuestionsWithOptions(
      adminSupabase,
      attempt.assessment_id,
    );

    if (questionsWithOptions.length !== REQUIRED_QUESTIONS_PER_ASSESSMENT) {
      throw new AppError(
        'Assessment question configuration is invalid.',
        'ASSESSMENT_NOT_READY',
        500,
      );
    }

    const questionMap = new Map(questionsWithOptions.map((q) => [q.id, q]));
    const submittedByQuestion = new Map(
      input.answers.map((a) => [a.question_id, a.selected_option_id]),
    );

    const gradedResults: GradedQuestionResult[] = [];
    const answerRowsToInsert: Array<{
      attempt_id: string;
      question_id: string;
      selected_option_id: string;
      is_correct: boolean;
    }> = [];

    let correctCount = 0;

    for (const question of questionsWithOptions) {
      const selectedOptionId = submittedByQuestion.get(question.id);
      if (!selectedOptionId) {
        throw badRequest(
          `Question ${question.question_number} must be answered before submitting.`,
        );
      }

      const selectedOption = question.options.find(
        (o) => o.id === selectedOptionId,
      );
      if (!selectedOption) {
        throw badRequest(
          `Invalid answer option selected for Question ${question.question_number}.`,
        );
      }

      const correctOption = question.options.find((o) => o.is_correct);
      if (!correctOption) {
        throw new AppError(
          `Question ${question.question_number} is missing a configured correct answer`,
          'INTERNAL_ERROR',
          500,
        );
      }

      const isCorrect = selectedOption.id === correctOption.id;
      if (isCorrect) correctCount += 1;

      answerRowsToInsert.push({
        attempt_id: attempt.id,
        question_id: question.id,
        selected_option_id: selectedOption.id,
        is_correct: isCorrect,
      });

      gradedResults.push({
        question_id: question.id,
        question_number: question.question_number,
        question_text: question.question_text,
        selected_option_id: selectedOption.id,
        selected_option_label: selectedOption.option_label,
        selected_option_text: selectedOption.option_text,
        correct_option_id: correctOption.id,
        correct_option_label: correctOption.option_label,
        correct_option_text: correctOption.option_text,
        is_correct: isCorrect,
        explanation: question.explanation,
      });
    }

    // Ensure no foreign question IDs were smuggled in
    for (const ans of input.answers) {
      if (!questionMap.has(ans.question_id)) {
        throw badRequest('Submitted answers contain an unrecognized question ID.');
      }
    }

    const totalQuestions = REQUIRED_QUESTIONS_PER_ASSESSMENT;
    const incorrectCount = totalQuestions - correctCount;
    const scorePercentage = Number(
      ((correctCount / totalQuestions) * 100).toFixed(2),
    );
    const passed = scorePercentage >= attempt.required_pass_percentage;
    const nowIso = this.nowProvider().toISOString();

    // Atomic conditional update: only succeeds if attempt is still 'in_progress'
    const { data: updatedAttempts, error: updateAttemptErr } =
      await adminSupabase
        .from('student_assessment_attempts')
        .update({
          status: 'submitted',
          total_questions: totalQuestions,
          correct_answers: correctCount,
          incorrect_answers: incorrectCount,
          score_percentage: scorePercentage,
          passed,
          submitted_at: nowIso,
        })
        .eq('id', attempt.id)
        .eq('status', 'in_progress')
        .select('id')
        .returns<Array<{ id: string }>>();

    if (updateAttemptErr) {
      throw new AppError(
        'Failed to save assessment submission',
        'DATABASE_ERROR',
        500,
        updateAttemptErr.message,
      );
    }

    if (!updatedAttempts || updatedAttempts.length === 0) {
      throw new AppError(
        'This assessment attempt has already been submitted.',
        'ATTEMPT_ALREADY_SUBMITTED',
        409,
      );
    }

    const { error: insertAnswersErr } = await adminSupabase
      .from('student_assessment_answers')
      .insert(answerRowsToInsert);

    if (insertAnswersErr) {
      throw new AppError(
        'Failed to record student assessment answers',
        'DATABASE_ERROR',
        500,
        insertAnswersErr.message,
      );
    }

    let courseCompletion: CompletionEvaluationResult | null = null;

    if (passed) {
      const completedAt = context.progress?.completed_at ?? nowIso;
      const { error: progressErr } = await adminSupabase
        .from('lesson_progress')
        .upsert(
          {
            student_id: studentId,
            lesson_id: attempt.lesson_id,
            watched_seconds:
              context.progress?.watched_seconds ?? context.lesson.duration_seconds,
            last_position_seconds:
              context.progress?.last_position_seconds ??
              context.lesson.duration_seconds,
            progress_percentage: Math.max(
              Number(context.progress?.progress_percentage ?? 0),
              90,
            ),
            video_completed: true,
            video_completed_at: context.progress?.video_completed_at ?? nowIso,
            assessment_passed: true,
            assessment_passed_at:
              context.progress?.assessment_passed_at ?? nowIso,
            completed: true,
            completed_at: completedAt,
            last_watched_at: context.progress?.last_watched_at ?? nowIso,
          },
          { onConflict: 'student_id,lesson_id' },
        );

      if (progressErr) {
        throw new AppError(
          'Failed to mark lesson completed after passing assessment',
          'DATABASE_ERROR',
          500,
          progressErr.message,
        );
      }

      courseCompletion = await this.completionService.evaluateAndCompleteCourse(
        adminSupabase,
        env,
        studentId,
        context.lesson.course_id,
      );
    }

    return {
      attempt_id: attempt.id,
      attempt_number: attempt.attempt_number,
      lesson_id: context.lesson.id,
      lesson_title: context.lesson.title,
      total_questions: totalQuestions,
      correct_answers: correctCount,
      incorrect_answers: incorrectCount,
      score_percentage: scorePercentage,
      required_pass_percentage: attempt.required_pass_percentage,
      passed,
      submitted_at: nowIso,
      next_lesson_unlocked: passed,
      course_completion: courseCompletion,
      results: gradedResults,
    };
  }

  /**
   * Retrieves the graded review for a student's own ALREADY-SUBMITTED attempt.
   * Rejects access to other students' attempts and unsubmitted attempts.
   */
  async getSubmittedAttemptReview(
    adminSupabase: SupabaseClient,
    studentId: string,
    attemptId: string,
  ): Promise<AssessmentResultPayload> {
    const { data: attempt, error: attemptErr } = await adminSupabase
      .from('student_assessment_attempts')
      .select(
        'id, student_id, lesson_id, assessment_id, attempt_number, status, total_questions, correct_answers, incorrect_answers, score_percentage, required_pass_percentage, passed, started_at, submitted_at',
      )
      .eq('id', attemptId)
      .maybeSingle<StudentAssessmentAttempt>();

    if (attemptErr) {
      throw new AppError(
        'Failed to retrieve assessment attempt',
        'DATABASE_ERROR',
        500,
        attemptErr.message,
      );
    }

    if (!attempt) {
      throw notFound('Assessment attempt not found');
    }

    if (attempt.student_id !== studentId) {
      throw forbidden('You are not authorized to view this assessment attempt');
    }

    if (attempt.status !== 'submitted') {
      throw forbidden(
        'Assessment results and answers are only available after final submission.',
      );
    }

    const [lessonRes, questionsWithOptions, answersRes] = await Promise.all([
      adminSupabase
        .from('lessons')
        .select('id, title')
        .eq('id', attempt.lesson_id)
        .maybeSingle<Pick<Lesson, 'id' | 'title'>>(),
      this.loadQuestionsWithOptions(adminSupabase, attempt.assessment_id),
      adminSupabase
        .from('student_assessment_answers')
        .select('id, attempt_id, question_id, selected_option_id, is_correct, created_at')
        .eq('attempt_id', attempt.id)
        .returns<StudentAssessmentAnswer[]>(),
    ]);

    const answerByQuestion = new Map(
      (answersRes.data ?? []).map((a) => [a.question_id, a]),
    );

    const results: GradedQuestionResult[] = questionsWithOptions.map((q) => {
      const ans = answerByQuestion.get(q.id);
      const selected = q.options.find((o) => o.id === ans?.selected_option_id);
      const correct = q.options.find((o) => o.is_correct);
      return {
        question_id: q.id,
        question_number: q.question_number,
        question_text: q.question_text,
        selected_option_id: selected?.id ?? ans?.selected_option_id ?? '',
        selected_option_label: selected?.option_label ?? 'A',
        selected_option_text: selected?.option_text ?? '',
        correct_option_id: correct?.id ?? '',
        correct_option_label: correct?.option_label ?? 'A',
        correct_option_text: correct?.option_text ?? '',
        is_correct: Boolean(ans?.is_correct),
        explanation: q.explanation,
      };
    });

    return {
      attempt_id: attempt.id,
      attempt_number: attempt.attempt_number,
      lesson_id: attempt.lesson_id,
      lesson_title: lessonRes.data?.title ?? 'Lesson',
      total_questions: attempt.total_questions,
      correct_answers: attempt.correct_answers,
      incorrect_answers: attempt.incorrect_answers,
      score_percentage: Number(attempt.score_percentage),
      required_pass_percentage: attempt.required_pass_percentage,
      passed: attempt.passed,
      submitted_at: attempt.submitted_at ?? attempt.started_at,
      next_lesson_unlocked: attempt.passed,
      results,
    };
  }

  // -------------------------------------------------------------------------
  // Admin Assessment Builder & Publish Validation
  // -------------------------------------------------------------------------

  async getAdminLessonAssessment(
    adminSupabase: SupabaseClient,
    env: Env,
    lessonId: string,
  ): Promise<AdminAssessmentDetail> {
    const lesson = await this.lessonService.getLessonForAdmin(
      adminSupabase,
      lessonId,
    );
    const settings = await this.getGlobalSettings(adminSupabase, env);

    const { data: assessment, error } = await adminSupabase
      .from('lesson_assessments')
      .select(
        'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
      )
      .eq('lesson_id', lessonId)
      .maybeSingle<LessonAssessment>();

    if (error) {
      throw new AppError(
        'Failed to load lesson assessment',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    const questions = assessment
      ? await this.loadQuestionsWithOptions(adminSupabase, assessment.id)
      : [];
    const validation = this.validateAssessmentForPublishing(questions);

    return {
      assessment: assessment ?? null,
      lesson: {
        id: lesson.id,
        course_id: lesson.course_id,
        module_id: lesson.module_id,
        title: lesson.title,
        sequence_number: lesson.sequence_number,
      },
      effective_pass_percentage:
        assessment?.pass_percentage ?? settings.default_pass_percentage,
      questions,
      validation,
    };
  }

  async upsertLessonAssessment(
    adminSupabase: SupabaseClient,
    lessonId: string,
    input: UpsertLessonAssessmentInput,
  ): Promise<LessonAssessment> {
    const lesson = await this.lessonService.getLessonForAdmin(
      adminSupabase,
      lessonId,
    );

    const { data: existing } = await adminSupabase
      .from('lesson_assessments')
      .select(
        'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
      )
      .eq('lesson_id', lessonId)
      .maybeSingle<LessonAssessment>();

    if (existing) {
      const { data: updated, error } = await adminSupabase
        .from('lesson_assessments')
        .update({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.instructions !== undefined
            ? { instructions: input.instructions }
            : {}),
          ...(input.pass_percentage !== undefined
            ? { pass_percentage: input.pass_percentage }
            : {}),
        })
        .eq('id', existing.id)
        .select(
          'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
        )
        .single<LessonAssessment>();

      if (error || !updated) {
        throw new AppError(
          'Failed to update lesson assessment',
          'DATABASE_ERROR',
          500,
          error?.message,
        );
      }
      return updated;
    }

    const { data: created, error } = await adminSupabase
      .from('lesson_assessments')
      .insert({
        lesson_id: lessonId,
        title: input.title ?? `${lesson.title} — Assessment`,
        instructions:
          input.instructions ??
          'Answer all 10 multiple-choice questions carefully. You must meet the required pass mark to unlock the next lesson.',
        pass_percentage: input.pass_percentage ?? null,
        published: false,
        published_at: null,
      })
      .select(
        'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
      )
      .single<LessonAssessment>();

    if (error || !created) {
      throw new AppError(
        'Failed to create lesson assessment',
        'DATABASE_ERROR',
        500,
        error?.message,
      );
    }

    return created;
  }

  async createQuestion(
    adminSupabase: SupabaseClient,
    lessonId: string,
    input: AssessmentQuestionInput,
  ): Promise<AdminQuestionWithOptions> {
    const assessment = await this.upsertLessonAssessment(adminSupabase, lessonId, {});

    const existingQuestions = await this.loadQuestionsWithOptions(
      adminSupabase,
      assessment.id,
    );
    if (existingQuestions.length >= REQUIRED_QUESTIONS_PER_ASSESSMENT) {
      throw conflict(
        'This lesson assessment already has the maximum of 10 questions. Edit or delete an existing question instead.',
      );
    }
    if (
      existingQuestions.some((q) => q.question_number === input.question_number)
    ) {
      throw conflict(
        `Question ${input.question_number} already exists in this assessment.`,
      );
    }

    const { data: question, error: qErr } = await adminSupabase
      .from('assessment_questions')
      .insert({
        assessment_id: assessment.id,
        question_number: input.question_number,
        question_text: input.question_text,
        explanation: input.explanation ?? '',
      })
      .select(
        'id, assessment_id, question_number, question_text, explanation, created_at, updated_at',
      )
      .single<AssessmentQuestion>();

    if (qErr || !question) {
      throw new AppError(
        'Failed to create assessment question',
        'DATABASE_ERROR',
        500,
        qErr?.message,
      );
    }

    const { data: options, error: optErr } = await adminSupabase
      .from('assessment_options')
      .insert(
        input.options.map((opt) => ({
          question_id: question.id,
          option_label: opt.option_label,
          option_text: opt.option_text,
          is_correct: opt.is_correct,
        })),
      )
      .select('id, question_id, option_label, option_text, is_correct, created_at')
      .returns<AssessmentOption[]>();

    if (optErr || !options) {
      // Roll back orphaned question
      await adminSupabase
        .from('assessment_questions')
        .delete()
        .eq('id', question.id);
      throw new AppError(
        'Failed to save answer options for question',
        'DATABASE_ERROR',
        500,
        optErr?.message,
      );
    }

    return {
      ...question,
      options: this.sortOptions(options),
    };
  }

  async updateQuestion(
    adminSupabase: SupabaseClient,
    questionId: string,
    input: AssessmentQuestionInput,
  ): Promise<AdminQuestionWithOptions> {
    const { data: existing, error: findErr } = await adminSupabase
      .from('assessment_questions')
      .select(
        'id, assessment_id, question_number, question_text, explanation, created_at, updated_at',
      )
      .eq('id', questionId)
      .maybeSingle<AssessmentQuestion>();

    if (findErr) {
      throw new AppError(
        'Failed to load question',
        'DATABASE_ERROR',
        500,
        findErr.message,
      );
    }
    if (!existing) {
      throw notFound('Assessment question not found');
    }

    const { data: updatedQ, error: qErr } = await adminSupabase
      .from('assessment_questions')
      .update({
        question_number: input.question_number,
        question_text: input.question_text,
        explanation: input.explanation ?? '',
      })
      .eq('id', questionId)
      .select(
        'id, assessment_id, question_number, question_text, explanation, created_at, updated_at',
      )
      .single<AssessmentQuestion>();

    if (qErr || !updatedQ) {
      if (qErr?.code === '23505') {
        throw conflict(
          `Another question already uses Question ${input.question_number}.`,
        );
      }
      throw new AppError(
        'Failed to update assessment question',
        'DATABASE_ERROR',
        500,
        qErr?.message,
      );
    }

    // Update options in place by label so existing student_assessment_answers FKs remain intact!
    const { data: currentOptions } = await adminSupabase
      .from('assessment_options')
      .select('id, question_id, option_label, option_text, is_correct, created_at')
      .eq('question_id', questionId)
      .returns<AssessmentOption[]>();

    // First clear is_correct on all existing options to avoid hitting the partial unique index mid-swap
    await adminSupabase
      .from('assessment_options')
      .update({ is_correct: false })
      .eq('question_id', questionId);

    const existingByLabel = new Map(
      (currentOptions ?? []).map((o) => [o.option_label, o]),
    );
    const savedOptions: AssessmentOption[] = [];

    for (const opt of input.options) {
      const match = existingByLabel.get(opt.option_label);
      if (match) {
        const { data: savedOpt, error: optErr } = await adminSupabase
          .from('assessment_options')
          .update({
            option_text: opt.option_text,
            is_correct: opt.is_correct,
          })
          .eq('id', match.id)
          .select('id, question_id, option_label, option_text, is_correct, created_at')
          .single<AssessmentOption>();

        if (optErr || !savedOpt) {
          throw new AppError(
            'Failed to update question option',
            'DATABASE_ERROR',
            500,
            optErr?.message,
          );
        }
        savedOptions.push(savedOpt);
      } else {
        const { data: createdOpt, error: optErr } = await adminSupabase
          .from('assessment_options')
          .insert({
            question_id: questionId,
            option_label: opt.option_label,
            option_text: opt.option_text,
            is_correct: opt.is_correct,
          })
          .select('id, question_id, option_label, option_text, is_correct, created_at')
          .single<AssessmentOption>();

        if (optErr || !createdOpt) {
          throw new AppError(
            'Failed to insert question option',
            'DATABASE_ERROR',
            500,
            optErr?.message,
          );
        }
        savedOptions.push(createdOpt);
      }
    }

    return {
      ...updatedQ,
      options: this.sortOptions(savedOptions),
    };
  }

  async deleteQuestion(
    adminSupabase: SupabaseClient,
    questionId: string,
  ): Promise<{ id: string; assessment_unpublished: boolean }> {
    const { data: existing } = await adminSupabase
      .from('assessment_questions')
      .select('id, assessment_id')
      .eq('id', questionId)
      .maybeSingle<Pick<AssessmentQuestion, 'id' | 'assessment_id'>>();

    if (!existing) {
      throw notFound('Assessment question not found');
    }

    const { error: delErr } = await adminSupabase
      .from('assessment_questions')
      .delete()
      .eq('id', questionId);

    if (delErr) {
      throw new AppError(
        'Failed to delete assessment question',
        'DATABASE_ERROR',
        500,
        delErr.message,
      );
    }

    // Automatically unpublish assessment since it now has fewer than 10 questions
    await adminSupabase
      .from('lesson_assessments')
      .update({ published: false })
      .eq('id', existing.assessment_id);

    return { id: questionId, assessment_unpublished: true };
  }

  async setAssessmentPublished(
    adminSupabase: SupabaseClient,
    lessonId: string,
    published: boolean,
  ): Promise<LessonAssessment> {
    const { data: assessment, error } = await adminSupabase
      .from('lesson_assessments')
      .select(
        'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
      )
      .eq('lesson_id', lessonId)
      .maybeSingle<LessonAssessment>();

    if (error) {
      throw new AppError(
        'Failed to load lesson assessment',
        'DATABASE_ERROR',
        500,
        error.message,
      );
    }

    if (!assessment) {
      throw badRequest(
        'Create all 10 valid assessment questions before publishing this lesson assessment.',
      );
    }

    if (published) {
      const questions = await this.loadQuestionsWithOptions(
        adminSupabase,
        assessment.id,
      );
      const validation = this.validateAssessmentForPublishing(questions);
      if (!validation.is_valid_to_publish) {
        throw badRequest(
          `Assessment cannot be published until all 10 questions are valid: ${validation.issues[0]}`,
          validation,
        );
      }
    }

    const nowIso = this.nowProvider().toISOString();
    const { data: updated, error: updateErr } = await adminSupabase
      .from('lesson_assessments')
      .update({
        published,
        published_at: published ? (assessment.published_at ?? nowIso) : null,
      })
      .eq('id', assessment.id)
      .select(
        'id, lesson_id, title, instructions, pass_percentage, published, published_at, created_at, updated_at',
      )
      .single<LessonAssessment>();

    if (updateErr || !updated) {
      throw new AppError(
        'Failed to update assessment publication status',
        'DATABASE_ERROR',
        500,
        updateErr?.message,
      );
    }

    return updated;
  }

  // -------------------------------------------------------------------------
  // Admin Assessment Analytics (Real Supabase Data Only)
  // -------------------------------------------------------------------------

  async getAdminAssessmentAnalytics(
    adminSupabase: SupabaseClient,
    filters: AssessmentAnalyticsFilters = {},
  ): Promise<AdminAssessmentAnalytics> {
    const [lessonsRes, profilesRes, attemptsRes, answersRes, questionsRes] =
      await Promise.all([
        adminSupabase
          .from('lessons')
          .select('id, course_id, module_id, title, sequence_number')
          .order('sequence_number', { ascending: true })
          .returns<
            Pick<Lesson, 'id' | 'course_id' | 'module_id' | 'title' | 'sequence_number'>[]
          >(),
        adminSupabase
          .from('profiles')
          .select('id, full_name, email, role')
          .returns<Pick<Profile, 'id' | 'full_name' | 'email' | 'role'>[]>(),
        adminSupabase
          .from('student_assessment_attempts')
          .select(
            'id, student_id, lesson_id, assessment_id, attempt_number, status, total_questions, correct_answers, incorrect_answers, score_percentage, required_pass_percentage, passed, started_at, submitted_at',
          )
          .eq('status', 'submitted')
          .order('submitted_at', { ascending: false })
          .returns<StudentAssessmentAttempt[]>(),
        adminSupabase
          .from('student_assessment_answers')
          .select('id, attempt_id, question_id, selected_option_id, is_correct, created_at')
          .returns<StudentAssessmentAnswer[]>(),
        adminSupabase
          .from('assessment_questions')
          .select('id, assessment_id, question_number, question_text')
          .returns<
            Pick<
              AssessmentQuestion,
              'id' | 'assessment_id' | 'question_number' | 'question_text'
            >[]
          >(),
      ]);

    const lessons = lessonsRes.data ?? [];
    const lessonMap = new Map(lessons.map((l) => [l.id, l]));
    const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));

    let attempts = attemptsRes.error ? [] : (attemptsRes.data ?? []);

    // Apply filters
    attempts = attempts.filter((att) => {
      const lesson = lessonMap.get(att.lesson_id);
      if (filters.course_id && lesson?.course_id !== filters.course_id) {
        return false;
      }
      if (filters.module_id && lesson?.module_id !== filters.module_id) {
        return false;
      }
      if (filters.lesson_id && att.lesson_id !== filters.lesson_id) {
        return false;
      }
      if (filters.student_id && att.student_id !== filters.student_id) {
        return false;
      }
      return true;
    });

    const totalAttempts = attempts.length;
    const passedAttempts = attempts.filter((a) => a.passed).length;
    const failedAttempts = totalAttempts - passedAttempts;
    const overallPassRate =
      totalAttempts > 0 ? Math.round((passedAttempts / totalAttempts) * 100) : 0;
    const averageScore =
      totalAttempts > 0
        ? Number(
            (
              attempts.reduce((sum, a) => sum + Number(a.score_percentage), 0) /
              totalAttempts
            ).toFixed(1),
          )
        : 0;

    // Group student-lesson performance
    const studentLessonMap = new Map<string, StudentAssessmentAttempt[]>();
    for (const att of attempts) {
      const key = `${att.student_id}::${att.lesson_id}`;
      const list = studentLessonMap.get(key) ?? [];
      list.push(att);
      studentLessonMap.set(key, list);
    }

    const studentPerformance = Array.from(studentLessonMap.entries())
      .map(([, list]) => {
        const sorted = [...list].sort((a, b) =>
          (b.submitted_at ?? b.started_at).localeCompare(
            a.submitted_at ?? a.started_at,
          ),
        );
        const latest = sorted[0];
        const student = profileMap.get(latest.student_id);
        const lesson = lessonMap.get(latest.lesson_id);
        const highestScore = Math.max(
          ...sorted.map((a) => Number(a.score_percentage)),
        );
        const hasPassed = sorted.some((a) => a.passed);

        return {
          student_id: latest.student_id,
          student_name: student?.full_name || student?.email || 'Student',
          student_email: student?.email || '',
          lesson_id: latest.lesson_id,
          lesson_title: lesson?.title || 'Lesson',
          course_id: lesson?.course_id || '',
          module_id: lesson?.module_id ?? null,
          attempts_count: sorted.length,
          latest_score: Number(latest.score_percentage),
          highest_score: highestScore,
          passed: hasPassed,
          last_attempt_at: latest.submitted_at ?? latest.started_at,
        };
      })
      .sort((a, b) => b.last_attempt_at.localeCompare(a.last_attempt_at));

    // Lesson-level performance analytics
    const lessonAttemptsMap = new Map<string, StudentAssessmentAttempt[]>();
    for (const att of attempts) {
      const list = lessonAttemptsMap.get(att.lesson_id) ?? [];
      list.push(att);
      lessonAttemptsMap.set(att.lesson_id, list);
    }

    const filteredLessons = lessons.filter((l) => {
      if (filters.course_id && l.course_id !== filters.course_id) return false;
      if (filters.module_id && l.module_id !== filters.module_id) return false;
      if (filters.lesson_id && l.id !== filters.lesson_id) return false;
      return true;
    });

    const lessonAnalytics = filteredLessons
      .map((lesson) => {
        const list = lessonAttemptsMap.get(lesson.id) ?? [];
        const byStudent = new Map<string, boolean>();
        for (const a of list) {
          byStudent.set(a.student_id, (byStudent.get(a.student_id) ?? false) || a.passed);
        }
        const passedStudents = Array.from(byStudent.values()).filter(Boolean).length;
        const failedStudents = byStudent.size - passedStudents;
        const passRate =
          byStudent.size > 0
            ? Math.round((passedStudents / byStudent.size) * 100)
            : 0;
        const avg =
          list.length > 0
            ? Number(
                (
                  list.reduce((sum, a) => sum + Number(a.score_percentage), 0) /
                  list.length
                ).toFixed(1),
              )
            : 0;

        return {
          lesson_id: lesson.id,
          course_id: lesson.course_id,
          module_id: lesson.module_id,
          sequence_number: lesson.sequence_number,
          lesson_title: lesson.title,
          total_attempts: list.length,
          passed_students: passedStudents,
          failed_students: failedStudents,
          pass_rate: passRate,
          average_score: avg,
        };
      })
      .filter((item) => item.total_attempts > 0);

    // Per-question difficulty analytics
    const filteredAttemptIds = new Set(attempts.map((a) => a.id));
    const attemptLessonMap = new Map(attempts.map((a) => [a.id, a.lesson_id]));
    const questionMap = new Map(
      (questionsRes.error ? [] : (questionsRes.data ?? [])).map((q) => [
        q.id,
        q,
      ]),
    );

    const questionStats = new Map<
      string,
      { lesson_id: string; total: number; correct: number }
    >();
    for (const ans of answersRes.error ? [] : (answersRes.data ?? [])) {
      if (!filteredAttemptIds.has(ans.attempt_id)) continue;
      const lessonId = attemptLessonMap.get(ans.attempt_id) ?? '';
      const entry = questionStats.get(ans.question_id) ?? {
        lesson_id: lessonId,
        total: 0,
        correct: 0,
      };
      entry.total += 1;
      if (ans.is_correct) entry.correct += 1;
      questionStats.set(ans.question_id, entry);
    }

    const difficultQuestions = Array.from(questionStats.entries())
      .map(([questionId, stats]) => {
        const q = questionMap.get(questionId);
        const lesson = lessonMap.get(stats.lesson_id);
        return {
          question_id: questionId,
          lesson_id: stats.lesson_id,
          lesson_title: lesson?.title || 'Lesson',
          question_number: q?.question_number ?? 0,
          question_text: q?.question_text || 'Question',
          total_answers: stats.total,
          correct_count: stats.correct,
          accuracy_rate:
            stats.total > 0
              ? Math.round((stats.correct / stats.total) * 100)
              : 0,
        };
      })
      .sort((a, b) => a.accuracy_rate - b.accuracy_rate)
      .slice(0, 15);

    return {
      summary: {
        total_attempts: totalAttempts,
        passed_attempts: passedAttempts,
        failed_attempts: failedAttempts,
        overall_pass_rate: overallPassRate,
        average_score: averageScore,
      },
      student_performance: studentPerformance,
      lesson_analytics: lessonAnalytics,
      difficult_questions: difficultQuestions,
    };
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  validateAssessmentForPublishing(questions: AdminQuestionWithOptions[]): {
    is_valid_to_publish: boolean;
    valid_question_count: number;
    required_question_count: number;
    issues: string[];
  } {
    const issues: string[] = [];
    let validCount = 0;

    if (questions.length !== REQUIRED_QUESTIONS_PER_ASSESSMENT) {
      issues.push(
        `Assessment must have exactly ${REQUIRED_QUESTIONS_PER_ASSESSMENT} questions (currently ${questions.length}).`,
      );
    }

    const numbers = new Set<number>();
    for (const q of questions) {
      let qValid = true;
      if (numbers.has(q.question_number)) {
        issues.push(`Duplicate question number ${q.question_number}.`);
        qValid = false;
      }
      numbers.add(q.question_number);

      if (!q.question_text?.trim()) {
        issues.push(`Question ${q.question_number} is missing question text.`);
        qValid = false;
      }

      const labels = new Set(q.options.map((o) => o.option_label));
      const hasAllFour =
        q.options.length === 4 &&
        REQUIRED_OPTION_LABELS.every((l) => labels.has(l)) &&
        q.options.every((o) => Boolean(o.option_text?.trim()));
      if (!hasAllFour) {
        issues.push(
          `Question ${q.question_number} must have 4 non-empty options (A, B, C, D).`,
        );
        qValid = false;
      }

      const correctCount = q.options.filter((o) => o.is_correct).length;
      if (correctCount !== 1) {
        issues.push(
          `Question ${q.question_number} must have exactly 1 correct answer.`,
        );
        qValid = false;
      }

      if (qValid) validCount += 1;
    }

    return {
      is_valid_to_publish:
        issues.length === 0 &&
        validCount === REQUIRED_QUESTIONS_PER_ASSESSMENT,
      valid_question_count: validCount,
      required_question_count: REQUIRED_QUESTIONS_PER_ASSESSMENT,
      issues,
    };
  }

  private async loadQuestionsWithOptions(
    adminSupabase: SupabaseClient,
    assessmentId: string,
  ): Promise<AdminQuestionWithOptions[]> {
    const { data: questions, error: qErr } = await adminSupabase
      .from('assessment_questions')
      .select(
        'id, assessment_id, question_number, question_text, explanation, created_at, updated_at',
      )
      .eq('assessment_id', assessmentId)
      .order('question_number', { ascending: true })
      .returns<AssessmentQuestion[]>();

    if (qErr) {
      throw new AppError(
        'Failed to load assessment questions',
        'DATABASE_ERROR',
        500,
        qErr.message,
      );
    }

    const qList = questions ?? [];
    if (qList.length === 0) return [];

    const { data: options, error: optErr } = await adminSupabase
      .from('assessment_options')
      .select('id, question_id, option_label, option_text, is_correct, created_at')
      .in(
        'question_id',
        qList.map((q) => q.id),
      )
      .returns<AssessmentOption[]>();

    if (optErr) {
      throw new AppError(
        'Failed to load assessment options',
        'DATABASE_ERROR',
        500,
        optErr.message,
      );
    }

    const optionsByQuestion = new Map<string, AssessmentOption[]>();
    for (const opt of options ?? []) {
      const list = optionsByQuestion.get(opt.question_id) ?? [];
      list.push(opt);
      optionsByQuestion.set(opt.question_id, list);
    }

    return qList.map((q) => ({
      ...q,
      options: this.sortOptions(optionsByQuestion.get(q.id) ?? []),
    }));
  }

  private sortOptions(options: AssessmentOption[]): AssessmentOption[] {
    const order: Record<AssessmentOptionLabel, number> = {
      A: 0,
      B: 1,
      C: 2,
      D: 3,
    };
    return [...options].sort(
      (a, b) => (order[a.option_label] ?? 9) - (order[b.option_label] ?? 9),
    );
  }
}
