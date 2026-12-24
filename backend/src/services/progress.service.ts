import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../types/env';
import type {
  CompletionEvaluationResult,
  LessonProgress,
  VideoSession,
} from '../types';
import { getMinCompletionPercent } from '../config/env';
import { AppError } from '../utils/errors';
import { LessonService } from './lesson.service';
import { CompletionService } from './completion.service';

// Maximum watch-time seconds credited on a single heartbeat call.
// Prevents a client from idling for hours or spoofing huge forward jumps.
const MAX_HEARTBEAT_INCREMENT_SECONDS = 60;
// Maximum idle gap before a playback session is automatically expired.
const MAX_SESSION_IDLE_SECONDS = 30 * 60;
// Small jitter buffer (seconds) to handle network/clock skew on normal heartbeats.
const CLOCK_JITTER_ALLOWANCE_SECONDS = 2;

export interface StartSessionResult {
  session_id: string;
  session_token: string;
  lesson_id: string;
  duration_seconds: number;
  watched_seconds: number;
  last_position_seconds: number;
  progress_percentage: number;
  required_completion_percentage: number;
}

export interface HeartbeatInput {
  session_id: string;
  session_token: string;
  current_time_seconds?: number;
  playback_rate?: number;
}

export interface HeartbeatResult {
  session_id: string;
  lesson_id: string;
  credited_seconds: number;
  watched_seconds: number;
  last_position_seconds: number;
  duration_seconds: number;
  progress_percentage: number;
  eligible_for_completion: boolean;
  required_completion_percentage: number;
}

export interface CompleteLessonInput {
  lesson_id: string;
  session_id: string;
  session_token: string;
}

export interface CompleteLessonResult {
  lesson_id: string;
  video_completed: boolean;
  assessment_required: boolean;
  assessment_passed: boolean;
  completed: boolean;
  progress_percentage: number;
  watched_seconds: number;
  completed_at: string | null;
  course_completion: CompletionEvaluationResult | null;
}

export class ProgressService {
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

  /**
   * Starts a tracked video playback session for an enrolled, sequentially
   * authorized student. Revokes prior active sessions for the same lesson to
   * prevent parallel watch-time farming.
   */
  async startSession(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    lessonId: string,
  ): Promise<StartSessionResult> {
    const context = await this.lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      studentId,
      lessonId,
    );

    if (context.lesson.duration_seconds <= 0) {
      throw new AppError(
        'This lesson video does not have a detected duration yet. Wait for Mux video processing to finish.',
        'BAD_REQUEST',
        400,
      );
    }

    const requiredPercent = await this.resolveRequiredVideoPercent(
      adminSupabase,
      env,
    );

    const nowIso = this.nowProvider().toISOString();

    // Expire previous active sessions for this student + lesson.
    await adminSupabase
      .from('video_sessions')
      .update({ status: 'expired' })
      .eq('student_id', studentId)
      .eq('lesson_id', lessonId)
      .eq('status', 'active');

    const rawToken = generateSessionToken();
    const tokenHash = await sha256Hex(rawToken);
    const startingWatched = Math.min(
      context.progress?.watched_seconds ?? 0,
      context.lesson.duration_seconds,
    );

    const { data: session, error } = await adminSupabase
      .from('video_sessions')
      .insert({
        student_id: studentId,
        lesson_id: lessonId,
        session_token_hash: tokenHash,
        started_at: nowIso,
        last_heartbeat_at: nowIso,
        accumulated_watch_seconds: startingWatched,
        status: 'active',
      })
      .select(
        'id, student_id, lesson_id, session_token_hash, started_at, last_heartbeat_at, accumulated_watch_seconds, status',
      )
      .single<VideoSession>();

    if (error || !session) {
      throw new AppError(
        'Failed to start video session',
        'INTERNAL_ERROR',
        500,
        error?.message,
      );
    }

    const progressPct = calculatePercentage(
      startingWatched,
      context.lesson.duration_seconds,
    );

    const startingPosition = Math.min(
      context.progress?.last_position_seconds ?? 0,
      context.lesson.duration_seconds,
    );

    return {
      session_id: session.id,
      session_token: rawToken,
      lesson_id: lessonId,
      duration_seconds: context.lesson.duration_seconds,
      watched_seconds: startingWatched,
      last_position_seconds: startingPosition,
      progress_percentage: progressPct,
      required_completion_percentage: requiredPercent,
    };
  }

  /**
   * Processes a periodic playback heartbeat using server-observed elapsed wall
   * time. Client-reported timestamps are never trusted to skip ahead.
   */
  async recordHeartbeat(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    input: HeartbeatInput,
  ): Promise<HeartbeatResult> {
    const session = await this.verifyActiveSession(
      adminSupabase,
      studentId,
      input.session_id,
      input.session_token,
    );

    const context = await this.lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      studentId,
      session.lesson_id,
    );

    if (
      input.current_time_seconds !== undefined &&
      input.current_time_seconds > context.lesson.duration_seconds + 5
    ) {
      throw new AppError(
        'Reported playback position exceeds lesson duration',
        'VALIDATION_ERROR',
        400,
      );
    }

    const now = this.nowProvider();
    const lastHeartbeatMs = Date.parse(session.last_heartbeat_at);
    const elapsedWallSeconds = Math.max(
      0,
      Math.floor((now.getTime() - lastHeartbeatMs) / 1000),
    );

    if (elapsedWallSeconds > MAX_SESSION_IDLE_SECONDS) {
      await adminSupabase
        .from('video_sessions')
        .update({ status: 'expired' })
        .eq('id', session.id);

      throw new AppError(
        'Playback session expired due to inactivity. Please restart the lesson session.',
        'INVALID_SESSION',
        401,
      );
    }

    // Credit only server-observed elapsed seconds, capped per heartbeat.
    // Playback rate > 1x is intentionally NOT multiplied beyond 1.25x cap to
    // prevent 2x/10x speed-script completion abuse.
    const cappedIncrement = Math.min(
      elapsedWallSeconds + (elapsedWallSeconds > 0 ? CLOCK_JITTER_ALLOWANCE_SECONDS : 0),
      MAX_HEARTBEAT_INCREMENT_SECONDS,
    );
    const effectiveIncrement = Math.min(elapsedWallSeconds, cappedIncrement);

    const newAccumulated = Math.min(
      context.lesson.duration_seconds,
      session.accumulated_watch_seconds + effectiveIncrement,
    );
    const nowIso = now.toISOString();

    const { error: sessionUpdateError } = await adminSupabase
      .from('video_sessions')
      .update({
        last_heartbeat_at: nowIso,
        accumulated_watch_seconds: newAccumulated,
      })
      .eq('id', session.id);

    if (sessionUpdateError) {
      throw new AppError(
        'Failed to update video session',
        'INTERNAL_ERROR',
        500,
        sessionUpdateError.message,
      );
    }

    // Preserve previously completed state and higher stored watch seconds.
    const existingWatched = context.progress?.watched_seconds ?? 0;
    const mergedWatched = Math.min(
      context.lesson.duration_seconds,
      Math.max(existingWatched, newAccumulated),
    );
    const mergedPercentage = context.progress?.completed
      ? Math.max(Number(context.progress.progress_percentage), calculatePercentage(mergedWatched, context.lesson.duration_seconds))
      : calculatePercentage(mergedWatched, context.lesson.duration_seconds);

    const nextPosition =
      input.current_time_seconds !== undefined
        ? Math.max(
            0,
            Math.min(
              context.lesson.duration_seconds,
              Math.floor(input.current_time_seconds),
            ),
          )
        : (context.progress?.last_position_seconds ?? mergedWatched);

    const { error: progressError } = await adminSupabase
      .from('lesson_progress')
      .upsert(
        {
          student_id: studentId,
          lesson_id: session.lesson_id,
          watched_seconds: mergedWatched,
          last_position_seconds: nextPosition,
          progress_percentage: mergedPercentage,
          video_completed:
            context.progress?.video_completed ??
            context.progress?.completed ??
            false,
          video_completed_at: context.progress?.video_completed_at ?? null,
          assessment_passed:
            context.progress?.assessment_passed ??
            context.progress?.completed ??
            false,
          assessment_passed_at: context.progress?.assessment_passed_at ?? null,
          completed: context.progress?.completed ?? false,
          completed_at: context.progress?.completed_at ?? null,
          last_watched_at: nowIso,
        },
        { onConflict: 'student_id,lesson_id' },
      );

    if (progressError) {
      throw new AppError(
        'Failed to save lesson progress',
        'INTERNAL_ERROR',
        500,
        progressError.message,
      );
    }

    const requiredPercent = await this.resolveRequiredVideoPercent(
      adminSupabase,
      env,
    );

    return {
      session_id: session.id,
      lesson_id: session.lesson_id,
      credited_seconds: effectiveIncrement,
      watched_seconds: mergedWatched,
      last_position_seconds: nextPosition,
      duration_seconds: context.lesson.duration_seconds,
      progress_percentage: mergedPercentage,
      eligible_for_completion: mergedPercentage >= requiredPercent,
      required_completion_percentage: requiredPercent,
    };
  }

  /**
   * Independently verifies server-accumulated session progress against the
   * required completion threshold (default >= 90%) before marking a lesson
   * completed and triggering idempotent course completion evaluation.
   */
  async completeLesson(
    userSupabase: SupabaseClient,
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    input: CompleteLessonInput,
  ): Promise<CompleteLessonResult> {
    const session = await this.verifyActiveSession(
      adminSupabase,
      studentId,
      input.session_id,
      input.session_token,
    );

    if (session.lesson_id !== input.lesson_id) {
      throw new AppError(
        'Session does not belong to the specified lesson',
        'INVALID_SESSION',
        400,
      );
    }

    const context = await this.lessonService.getAuthorizedLessonForStudent(
      userSupabase,
      adminSupabase,
      studentId,
      input.lesson_id,
    );

    const requiredPercent = await this.resolveRequiredVideoPercent(
      adminSupabase,
      env,
    );
    const verifiedWatched = Math.min(
      context.lesson.duration_seconds,
      Math.max(
        session.accumulated_watch_seconds,
        context.progress?.watched_seconds ?? 0,
      ),
    );
    const verifiedPercentage = calculatePercentage(
      verifiedWatched,
      context.lesson.duration_seconds,
    );

    const alreadyVideoCompleted = Boolean(
      context.progress?.video_completed || context.progress?.completed,
    );
    if (!alreadyVideoCompleted && verifiedPercentage < requiredPercent) {
      throw new AppError(
        `At least ${requiredPercent}% of the lesson must be watched before completion`,
        'PROGRESS_THRESHOLD_NOT_MET',
        400,
        {
          required_percentage: requiredPercent,
          current_percentage: verifiedPercentage,
          watched_seconds: verifiedWatched,
          duration_seconds: context.lesson.duration_seconds,
        },
      );
    }

    const nowIso = this.nowProvider().toISOString();
    const alreadyPassedAssessment = Boolean(
      context.progress?.assessment_passed || context.progress?.completed,
    );
    const lessonFullyCompleted = alreadyPassedAssessment;
    const completedAt = lessonFullyCompleted
      ? (context.progress?.completed_at ?? nowIso)
      : null;

    const { data: savedProgress, error: saveError } = await adminSupabase
      .from('lesson_progress')
      .upsert(
        {
          student_id: studentId,
          lesson_id: input.lesson_id,
          watched_seconds: verifiedWatched,
          last_position_seconds: context.lesson.duration_seconds,
          progress_percentage: Math.max(verifiedPercentage, requiredPercent),
          video_completed: true,
          video_completed_at: context.progress?.video_completed_at ?? nowIso,
          assessment_passed: alreadyPassedAssessment,
          assessment_passed_at: context.progress?.assessment_passed_at ?? null,
          completed: lessonFullyCompleted,
          last_watched_at: nowIso,
          completed_at: completedAt,
        },
        { onConflict: 'student_id,lesson_id' },
      )
      .select('*')
      .single<LessonProgress>();

    if (saveError || !savedProgress) {
      throw new AppError(
        'Failed to save lesson video completion',
        'INTERNAL_ERROR',
        500,
        saveError?.message,
      );
    }

    await adminSupabase
      .from('video_sessions')
      .update({
        status: 'completed',
        last_heartbeat_at: nowIso,
        accumulated_watch_seconds: verifiedWatched,
      })
      .eq('id', session.id);

    const courseCompletion = lessonFullyCompleted
      ? await this.completionService.evaluateAndCompleteCourse(
          adminSupabase,
          env,
          studentId,
          context.lesson.course_id,
        )
      : null;

    return {
      lesson_id: input.lesson_id,
      video_completed: true,
      assessment_required: true,
      assessment_passed: alreadyPassedAssessment,
      completed: lessonFullyCompleted,
      progress_percentage: Number(savedProgress.progress_percentage),
      watched_seconds: savedProgress.watched_seconds,
      completed_at: savedProgress.completed_at ?? completedAt,
      course_completion: courseCompletion,
    };
  }

  private async resolveRequiredVideoPercent(
    adminSupabase: SupabaseClient,
    env: Env,
  ): Promise<number> {
    const { data, error } = await adminSupabase
      .from('assessment_settings')
      .select('required_video_completion_percent')
      .eq('id', 1)
      .maybeSingle<{ required_video_completion_percent?: number }>();

    if (
      !error &&
      typeof data?.required_video_completion_percent === 'number' &&
      data.required_video_completion_percent >= 1 &&
      data.required_video_completion_percent <= 100
    ) {
      return data.required_video_completion_percent;
    }

    return getMinCompletionPercent(env);
  }

  private async verifyActiveSession(
    adminSupabase: SupabaseClient,
    studentId: string,
    sessionId: string,
    sessionToken: string,
  ): Promise<VideoSession> {
    const { data: session, error } = await adminSupabase
      .from('video_sessions')
      .select(
        'id, student_id, lesson_id, session_token_hash, started_at, last_heartbeat_at, accumulated_watch_seconds, status',
      )
      .eq('id', sessionId)
      .eq('student_id', studentId)
      .maybeSingle<VideoSession>();

    if (error) {
      throw new AppError(
        'Failed to verify playback session',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    if (!session || session.status !== 'active') {
      throw new AppError(
        'Video playback session is invalid or no longer active',
        'INVALID_SESSION',
        401,
      );
    }

    const providedHash = await sha256Hex(sessionToken);
    if (!timingSafeEqualHex(providedHash, session.session_token_hash)) {
      throw new AppError('Invalid session token', 'INVALID_SESSION', 401);
    }

    return session;
  }
}

export function calculatePercentage(watchedSeconds: number, durationSeconds: number): number {
  if (durationSeconds <= 0) return 0;
  const raw = (watchedSeconds / durationSeconds) * 100;
  return Math.min(100, Math.max(0, Number(raw.toFixed(2))));
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
