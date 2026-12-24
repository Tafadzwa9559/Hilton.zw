import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { LessonService } from '../src/services/lesson.service';
import { VideoService } from '../src/services/video.service';
import { TelegramService } from '../src/services/telegram.service';
import { CompletionService } from '../src/services/completion.service';
import { ProgressService } from '../src/services/progress.service';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';
import {
  ApiClientError,
  apiRequest,
  registerUnauthorizedHandler,
} from '../../Frontend/src/lib/apiClient';

const STUDENT2_TOKEN = 'new-student-jwt-token';
const ADMIN_TOKEN = 'admin-jwt-token';

describe('Full End-to-End Integration: OpenAPI, Student Journey, Admin APIs & Frontend ApiClient', () => {
  it('serves a complete OpenAPI 3.1 spec at /openapi.json and Swagger UI at /docs', async () => {
    const db = createSeededDatabase();
    const factory = createMockSupabaseFactory(db, {});
    const app = createApp({ supabaseFactory: factory });
    const env = createTestEnv();

    const specRes = await app.request('/openapi.json', { method: 'GET' }, env);
    expect(specRes.status).toBe(200);
    const spec = (await specRes.json()) as {
      openapi: string;
      paths: Record<string, unknown>;
      components: { securitySchemes: Record<string, unknown> };
    };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.components.securitySchemes).toHaveProperty('BearerAuth');
    expect(spec.components.securitySchemes).toHaveProperty('TelegramWebhookSecret');
    expect(spec.components.securitySchemes).toHaveProperty('MuxWebhookSignature');

    // Verify key documented endpoints exist in OpenAPI spec
    for (const path of [
      '/api/health',
      '/api/public/course',
      '/api/profile',
      '/api/courses',
      '/api/courses/{courseId}/enrollment',
      '/api/courses/{courseId}/lessons',
      '/api/courses/{courseId}/progress',
      '/api/lessons/{lessonId}',
      '/api/lessons/{lessonId}/playback',
      '/api/progress/start',
      '/api/progress/heartbeat',
      '/api/progress/complete',
      '/api/telegram/{courseId}',
      '/api/telegram/provision',
      '/api/webhooks/telegram',
      '/api/webhooks/mux',
      '/api/admin/overview',
      '/api/admin/students',
      '/api/admin/courses',
      '/api/admin/courses/{courseId}/modules',
      '/api/admin/courses/{courseId}/lessons',
      '/api/admin/lessons',
      '/api/admin/lessons/reorder',
      '/api/admin/videos/upload',
      '/api/admin/videos/lessons/{lessonId}/sync',
      '/api/admin/videos/lessons/{lessonId}/cancel',
      '/api/admin/videos/lessons/{lessonId}',
      '/api/admin/telegram',
      '/api/admin/telegram/{studentId}/revoke',
    ]) {
      expect(spec.paths).toHaveProperty(path);
    }

    const docsRes = await app.request('/docs', { method: 'GET' }, env);
    expect(docsRes.status).toBe(200);
    const html = await docsRes.text();
    expect(html).toContain('swagger-ui');
    expect(html).toContain('/openapi.json');
  });

  it('runs the complete 12-step student journey through Frontend apiRequest -> Backend Hono API', async () => {
    const db = createSeededDatabase();
    let nowMs = Date.parse('2026-12-23T10:00:00.000Z');
    const nowProvider = () => new Date(nowMs);

    let telegramInviteCount = 0;
    const externalFetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('api.cloudflare.com')) {
        return new Response(
          JSON.stringify({
            success: true,
            result: { token: 'signed-stream-jwt' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('api.telegram.org')) {
        telegramInviteCount += 1;
        return new Response(
          JSON.stringify({
            ok: true,
            result: {
              invite_link: `https://t.me/+hiltonInvite${telegramInviteCount}`,
              member_limit: 1,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const factory = createMockSupabaseFactory(db, {
      [STUDENT2_TOKEN]: { id: IDS.student2, email: 'rudo@example.co.zw' },
      [ADMIN_TOKEN]: { id: IDS.admin1, email: 'admin@hilton.zw' },
    });
    const lessonService = new LessonService();
    const videoService = new VideoService(externalFetch as unknown as typeof fetch);
    const telegramService = new TelegramService(
      externalFetch as unknown as typeof fetch,
      nowProvider,
    );
    const completionService = new CompletionService(telegramService, nowProvider);
    const progressService = new ProgressService(
      lessonService,
      completionService,
      nowProvider,
    );

    const app = createApp({
      supabaseFactory: factory,
      lessonService,
      videoService,
      telegramService,
      completionService,
      progressService,
    });
    const env = createTestEnv();

    // Bridge Frontend apiClient's fetcher directly into Hono's app.request!
    const honoFetcher: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const pathname = new URL(url).pathname;
      return Promise.resolve(app.request(pathname, init, env));
    };

    const studentCall = <T>(
      path: string,
      opts: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown; auth?: boolean } = {},
    ) =>
      apiRequest<T>(path, {
        ...opts,
        baseUrl: 'http://localhost:8787',
        fetcher: honoFetcher,
        tokenProvider: async () => STUDENT2_TOKEN,
      });

    // 1. Public course overview works without auth and never leaks video_id
    const publicCourse = await studentCall<{
      id: string;
      lesson_count: number;
      lessons: Array<Record<string, unknown>>;
    }>('/api/public/course', { auth: false });
    expect(publicCourse.id).toBe(IDS.course1);
    expect(publicCourse.lesson_count).toBe(3);
    expect(publicCourse.lessons[0]).not.toHaveProperty('video_id');

    // 2. Student sees published Forex course and enrols idempotently
    const courses = await studentCall<Array<{ id: string }>>('/api/courses');
    expect(courses).toHaveLength(1);

    const enrollment = await studentCall<{ status: string }>(
      `/api/courses/${IDS.course1}/enrollment`,
      { method: 'POST' },
    );
    expect(enrollment.status).toBe('active');

    // 3. Initial lesson list: Lesson 1 unlocked, Lessons 2 & 3 locked
    const initialLessons = await studentCall<Array<{ id: string; status: string }>>(
      `/api/courses/${IDS.course1}/lessons`,
    );
    expect(initialLessons.map((l) => l.status)).toEqual([
      'unlocked',
      'locked',
      'locked',
    ]);

    // 4. Attempting to skip to Lesson 2 fails with LESSON_LOCKED
    await expect(
      studentCall(`/api/lessons/${IDS.lesson2}`),
    ).rejects.toMatchObject({ code: 'LESSON_LOCKED', status: 403 });

    // 5. Watch video (>= 90%) AND pass compulsory 10-question assessment for all 3 lessons sequentially
    let lastAssessmentResult: {
      passed: boolean;
      course_completion: {
        course_completed: boolean;
        telegram_access: { invitation_link: string | null; invitation_status: string } | null;
        certificate?: { certificate_code: string } | null;
      } | null;
    } | null = null;

    for (const lessonId of [IDS.lesson1, IDS.lesson2, IDS.lesson3]) {
      const playback = await studentCall<{
        playback: {
          provider: string;
          signed: boolean;
          playback_id: string;
          playback_token: string;
        };
      }>(`/api/lessons/${lessonId}/playback`);
      expect(playback.playback.provider).toBe('mux');
      expect(playback.playback.signed).toBe(true);
      expect(playback.playback.playback_token.split('.')).toHaveLength(3);

      const started = await studentCall<{
        session_id: string;
        session_token: string;
      }>('/api/progress/start', {
        method: 'POST',
        body: { lesson_id: lessonId },
      });

      // Two legitimate heartbeats (+50s, +45s => 95s / 100s = 95%)
      nowMs += 50_000;
      await studentCall('/api/progress/heartbeat', {
        method: 'POST',
        body: {
          session_id: started.session_id,
          session_token: started.session_token,
          current_time_seconds: 50,
        },
      });

      nowMs += 45_000;
      await studentCall('/api/progress/heartbeat', {
        method: 'POST',
        body: {
          session_id: started.session_id,
          session_token: started.session_token,
          current_time_seconds: 95,
        },
      });

      await studentCall('/api/progress/complete', {
        method: 'POST',
        body: {
          lesson_id: lessonId,
          session_id: started.session_id,
          session_token: started.session_token,
        },
      });

      // Start and pass compulsory 10-question assessment
      const quizStart = await studentCall<{
        attempt_id: string;
        questions: Array<{
          id: string;
          options: Array<{ id: string; option_label: string }>;
        }>;
      }>(`/api/assessments/lessons/${lessonId}/start`, { method: 'POST' });

      lastAssessmentResult = await studentCall(
        `/api/assessments/attempts/${quizStart.attempt_id}/submit`,
        {
          method: 'POST',
          body: {
            answers: quizStart.questions.map((q) => ({
              question_id: q.id,
              selected_option_id: q.options.find((o) => o.option_label === 'B')!.id,
            })),
          },
        },
      );
      expect(lastAssessmentResult?.passed).toBe(true);
    }

    // 6. Final lesson assessment completes course, provisions single-use Telegram invite, and issues certificate
    expect(lastAssessmentResult?.course_completion?.course_completed).toBe(true);
    expect(
      lastAssessmentResult?.course_completion?.telegram_access?.invitation_status,
    ).toBe('issued');
    expect(
      lastAssessmentResult?.course_completion?.telegram_access?.invitation_link,
    ).toBe('https://t.me/+hiltonInvite1');
    expect(
      lastAssessmentResult?.course_completion?.certificate?.certificate_code,
    ).toMatch(/^HZ-\d{4}-[0-9A-F]{8}$/);

    // 7. Student retrieves Telegram status and sees authorized link
    const tgStatus = await studentCall<{
      invitation_status: string;
      invitation_link: string;
    }>(`/api/telegram/${IDS.course1}`);
    expect(tgStatus.invitation_status).toBe('issued');
    expect(tgStatus.invitation_link).toBe('https://t.me/+hiltonInvite1');
    expect(telegramInviteCount).toBe(1);

    // 8. Student attempting admin overview is rejected with 403 FORBIDDEN
    await expect(studentCall('/api/admin/overview')).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });

    // 9. Admin fetches overview and course lessons cleanly
    const adminOverview = await apiRequest<{
      total_students: number;
      completed_courses: number;
      currently_learning: number;
      total_lessons: number;
    }>('/api/admin/overview', {
      baseUrl: 'http://localhost:8787',
      fetcher: honoFetcher,
      tokenProvider: async () => ADMIN_TOKEN,
    });
    expect(adminOverview.total_students).toBe(2);
    expect(adminOverview.completed_courses).toBe(1);
    expect(adminOverview.currently_learning).toBe(1);
    expect(adminOverview.total_lessons).toBe(3);

    const adminLessons = await apiRequest<Array<{ id: string }>>(
      `/api/admin/courses/${IDS.course1}/lessons`,
      {
        baseUrl: 'http://localhost:8787',
        fetcher: honoFetcher,
        tokenProvider: async () => ADMIN_TOKEN,
      },
    );
    expect(adminLessons).toHaveLength(3);

    // 10. Expired/invalid token triggers Frontend unauthorized handler & throws ApiClientError
    const onUnauthorized = vi.fn();
    registerUnauthorizedHandler(onUnauthorized);
    await expect(
      apiRequest('/api/profile', {
        baseUrl: 'http://localhost:8787',
        fetcher: honoFetcher,
        tokenProvider: async () => 'expired-jwt',
      }),
    ).rejects.toBeInstanceOf(ApiClientError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    registerUnauthorizedHandler(null);

    // 11. Network interruption produces clean NETWORK_ERROR
    await expect(
      apiRequest('/api/health', {
        auth: false,
        baseUrl: 'http://localhost:8787',
        fetcher: () => Promise.reject(new TypeError('Failed to fetch')),
      }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });
});
