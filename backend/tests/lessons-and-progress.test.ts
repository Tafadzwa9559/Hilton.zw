import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { computeSequentialLessonStates } from '../src/services/lesson.service';
import { ProgressService } from '../src/services/progress.service';
import { CompletionService } from '../src/services/completion.service';
import { TelegramService } from '../src/services/telegram.service';
import { LessonService } from '../src/services/lesson.service';
import { VideoService } from '../src/services/video.service';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';

const STUDENT_TOKEN = 'valid-student-token';
const UNENROLLED_TOKEN = 'valid-student-2-token';

describe('Sequential Lesson Unlocking & Progress Validation', () => {
  it('computes strict sequential unlock states cleanly', () => {
    const db = createSeededDatabase();
    const initial = computeSequentialLessonStates(db.lessons, new Map());

    expect(initial.map((l) => l.status)).toEqual(['unlocked', 'locked', 'locked']);
    expect(initial[0].description).toBe('Welcome lesson description.');
    expect(initial[1].description).toBeNull();
    expect(initial[2].description).toBeNull();

    const afterLesson1 = computeSequentialLessonStates(
      db.lessons,
      new Map([
        [
          IDS.lesson1,
          {
            id: 'lp-1',
            student_id: IDS.student1,
            lesson_id: IDS.lesson1,
            progress_percentage: 100,
            watched_seconds: 100,
            last_position_seconds: 100,
            completed: true,
            last_watched_at: '2026-12-23T10:10:00.000Z',
            completed_at: '2026-12-23T10:10:00.000Z',
          },
        ],
      ]),
    );

    expect(afterLesson1.map((l) => l.status)).toEqual([
      'completed',
      'unlocked',
      'locked',
    ]);
    expect(afterLesson1[1].description).toBe('Second lesson description.');
    expect(afterLesson1[2].description).toBeNull();
  });

  it('blocks unenrolled students and blocks skipping ahead to locked lessons', async () => {
    const db = createSeededDatabase();
    const factory = createMockSupabaseFactory(db, {
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
      [UNENROLLED_TOKEN]: { id: IDS.student2, email: 'rudo@example.co.zw' },
    });
    const app = createApp({ supabaseFactory: factory });
    const env = createTestEnv();

    // Unenrolled student cannot view course lessons
    const unenrolledRes = await app.request(
      `/api/courses/${IDS.course1}/lessons`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${UNENROLLED_TOKEN}` },
      },
      env,
    );
    expect(unenrolledRes.status).toBe(403);
    const unenrolledJson = (await unenrolledRes.json()) as {
      error: { code: string };
    };
    expect(unenrolledJson.error.code).toBe('ENROLLMENT_REQUIRED');

    // Enrolled student can view Lesson 1
    const lesson1Res = await app.request(
      `/api/lessons/${IDS.lesson1}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(lesson1Res.status).toBe(200);

    // Enrolled student CANNOT access locked Lesson 2
    const lesson2Res = await app.request(
      `/api/lessons/${IDS.lesson2}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(lesson2Res.status).toBe(403);
    const lesson2Json = (await lesson2Res.json()) as {
      error: { code: string };
    };
    expect(lesson2Json.error.code).toBe('LESSON_LOCKED');

    // Enrolled student CANNOT start a playback session on locked Lesson 2
    const startLocked = await app.request(
      '/api/progress/start',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ lesson_id: IDS.lesson2 }),
      },
      env,
    );
    expect(startLocked.status).toBe(403);
  });

  it('tracks watch time using server elapsed time, rejects premature completion, and unlocks next lesson at >= 90%', async () => {
    const db = createSeededDatabase();
    let currentTimeMs = Date.parse('2026-12-23T10:00:00.000Z');
    const nowProvider = () => new Date(currentTimeMs);

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          result: { token: 'signed-cf-stream-token-123' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const factory = createMockSupabaseFactory(db, {
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
    });
    const lessonService = new LessonService();
    const telegramService = new TelegramService(mockFetch as unknown as typeof fetch, nowProvider);
    const completionService = new CompletionService(telegramService, nowProvider);
    const progressService = new ProgressService(lessonService, completionService, nowProvider);
    const videoService = new VideoService(mockFetch as unknown as typeof fetch);

    const app = createApp({
      supabaseFactory: factory,
      lessonService,
      videoService,
      telegramService,
      completionService,
      progressService,
    });
    const env = createTestEnv();

    // 1. Authorized Mux signed playback works for unlocked Lesson 1
    const playbackRes = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(playbackRes.status).toBe(200);
    const playbackBody = (await playbackRes.json()) as {
      data: {
        playback: {
          provider: string;
          signed: boolean;
          playback_id: string;
          playback_token: string;
          hls_url: string;
        };
      };
    };
    expect(playbackBody.data.playback.provider).toBe('mux');
    expect(playbackBody.data.playback.signed).toBe(true);
    expect(playbackBody.data.playback.playback_id).toBe('mux-signed-playback-1');
    expect(playbackBody.data.playback.playback_token.split('.')).toHaveLength(3);
    expect(playbackBody.data.playback.hls_url).toContain('stream.mux.com/mux-signed-playback-1.m3u8');

    // 2. Start playback session for Lesson 1 (duration 100s)
    const startRes = await app.request(
      '/api/progress/start',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ lesson_id: IDS.lesson1 }),
      },
      env,
    );
    expect(startRes.status).toBe(201);
    const started = (await startRes.json()) as {
      data: { session_id: string; session_token: string };
    };

    // 3. Even if client claims current_time_seconds = 99 after only 10s elapsed,
    //    server only credits 10s!
    currentTimeMs += 10_000;
    const hb1 = await app.request(
      '/api/progress/heartbeat',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          session_id: started.data.session_id,
          session_token: started.data.session_token,
          current_time_seconds: 99,
        }),
      },
      env,
    );
    expect(hb1.status).toBe(200);
    const hb1Body = (await hb1.json()) as {
      data: { watched_seconds: number; progress_percentage: number; eligible_for_completion: boolean };
    };
    expect(hb1Body.data.watched_seconds).toBe(10);
    expect(hb1Body.data.progress_percentage).toBe(10);
    expect(hb1Body.data.eligible_for_completion).toBe(false);

    // 4. Premature completion attempt (< 90%) MUST be rejected
    const earlyComplete = await app.request(
      '/api/progress/complete',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          lesson_id: IDS.lesson1,
          session_id: started.data.session_id,
          session_token: started.data.session_token,
        }),
      },
      env,
    );
    expect(earlyComplete.status).toBe(400);
    const earlyBody = (await earlyComplete.json()) as { error: { code: string } };
    expect(earlyBody.error.code).toBe('PROGRESS_THRESHOLD_NOT_MET');

    // 5. Simulate two legitimate heartbeats (+45s and +40s => 95s total = 95%)
    currentTimeMs += 45_000;
    await app.request(
      '/api/progress/heartbeat',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          session_id: started.data.session_id,
          session_token: started.data.session_token,
          current_time_seconds: 55,
        }),
      },
      env,
    );

    currentTimeMs += 40_000;
    const hb3 = await app.request(
      '/api/progress/heartbeat',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          session_id: started.data.session_id,
          session_token: started.data.session_token,
          current_time_seconds: 95,
        }),
      },
      env,
    );
    const hb3Body = (await hb3.json()) as {
      data: { watched_seconds: number; eligible_for_completion: boolean };
    };
    expect(hb3Body.data.watched_seconds).toBe(95);
    expect(hb3Body.data.eligible_for_completion).toBe(true);

    // 6. Complete Lesson 1 video (>= 90%) -> marks video_completed, but Lesson 2 stays LOCKED until compulsory 10-question assessment is passed!
    const completeRes = await app.request(
      '/api/progress/complete',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          lesson_id: IDS.lesson1,
          session_id: started.data.session_id,
          session_token: started.data.session_token,
        }),
      },
      env,
    );
    expect(completeRes.status).toBe(200);
    const completeBody = (await completeRes.json()) as {
      data: { video_completed: boolean; assessment_required: boolean; completed: boolean };
    };
    expect(completeBody.data.video_completed).toBe(true);
    expect(completeBody.data.assessment_required).toBe(true);
    expect(completeBody.data.completed).toBe(false);

    // Lesson 2 is STILL LOCKED before passing Lesson 1's assessment
    const lockedBeforeQuiz = await app.request(
      `/api/lessons/${IDS.lesson2}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(lockedBeforeQuiz.status).toBe(403);

    // 7. Start and pass Lesson 1's 10-question assessment (100%) -> unlocks Lesson 2!
    const startQuiz = await app.request(
      `/api/assessments/lessons/${IDS.lesson1}/start`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(startQuiz.status).toBe(201);
    const startedQuiz = (await startQuiz.json()) as {
      data: {
        attempt_id: string;
        questions: Array<{ id: string; options: Array<{ id: string; option_label: string }> }>;
      };
    };

    const submitQuiz = await app.request(
      `/api/assessments/attempts/${startedQuiz.data.attempt_id}/submit`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          answers: startedQuiz.data.questions.map((q) => ({
            question_id: q.id,
            selected_option_id: q.options.find((o) => o.option_label === 'B')!.id,
          })),
        }),
      },
      env,
    );
    expect(submitQuiz.status).toBe(200);

    // Lesson 2 is now unlocked, Lesson 3 still locked
    const lesson2Res = await app.request(
      `/api/lessons/${IDS.lesson2}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(lesson2Res.status).toBe(200);

    const lesson3Res = await app.request(
      `/api/lessons/${IDS.lesson3}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(lesson3Res.status).toBe(403);
  });
});
