import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { CompletionService } from '../src/services/completion.service';
import { TelegramService } from '../src/services/telegram.service';
import { ProgressService } from '../src/services/progress.service';
import { LessonService } from '../src/services/lesson.service';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';

const STUDENT_TOKEN = 'valid-student-token';
const ADMIN_TOKEN = 'valid-admin-token';

describe('Course Completion Idempotency, Telegram Provisioning, and Webhook Validation', () => {
  it('denies Telegram invitation provisioning before course completion', async () => {
    const db = createSeededDatabase();
    const factory = createMockSupabaseFactory(db, {
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
    });
    const app = createApp({ supabaseFactory: factory });
    const env = createTestEnv();

    const res = await app.request(
      '/api/telegram/provision',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ course_id: IDS.course1 }),
      },
      env,
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('completes course idempotently and issues a single-use Telegram invite without duplicates', async () => {
    const db = createSeededDatabase();
    const now = new Date('2026-12-23T12:00:00.000Z');
    const nowProvider = () => now;

    // Mark all 3 lessons completed
    for (const lessonId of [IDS.lesson1, IDS.lesson2, IDS.lesson3]) {
      db.lesson_progress.push({
        id: `lp-${lessonId}`,
        student_id: IDS.student1,
        lesson_id: lessonId,
        progress_percentage: 100,
        watched_seconds: 100,
        last_position_seconds: 100,
        completed: true,
        last_watched_at: now.toISOString(),
        completed_at: now.toISOString(),
      });
    }

    const mockFetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
        member_limit?: number;
        expire_date?: number;
      };
      expect(parsedBody.member_limit).toBe(1);
      expect(parsedBody.expire_date).toBeGreaterThan(Math.floor(now.getTime() / 1000));

      return new Response(
        JSON.stringify({
          ok: true,
          result: {
            invite_link: 'https://t.me/+singleUseInvite123',
            member_limit: 1,
            expire_date: parsedBody.expire_date,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const factory = createMockSupabaseFactory(db, {
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
    });
    const adminSupabase = factory.createAdminClient(createTestEnv());
    const telegramService = new TelegramService(mockFetch as unknown as typeof fetch, nowProvider);
    const completionService = new CompletionService(telegramService, nowProvider);
    const env = createTestEnv();

    // First completion evaluation
    const first = await completionService.evaluateAndCompleteCourse(
      adminSupabase,
      env,
      IDS.student1,
      IDS.course1,
    );
    expect(first.course_completed).toBe(true);
    expect(first.already_completed).toBe(false);
    expect(first.telegram_access?.invitation_status).toBe('issued');
    expect(first.telegram_access?.invitation_link).toBe('https://t.me/+singleUseInvite123');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Repeated evaluation MUST be idempotent: no duplicate completion, no second Telegram invite call
    const second = await completionService.evaluateAndCompleteCourse(
      adminSupabase,
      env,
      IDS.student1,
      IDS.course1,
    );
    expect(second.course_completed).toBe(true);
    expect(second.already_completed).toBe(true);
    expect(second.completed_at).toBe(first.completed_at);
    expect(second.telegram_access?.invitation_link).toBe('https://t.me/+singleUseInvite123');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('preserves course completion if Telegram API fails and allows secure retry', async () => {
    const db = createSeededDatabase();
    const now = new Date('2026-12-23T12:00:00.000Z');
    const nowProvider = () => now;

    for (const lessonId of [IDS.lesson1, IDS.lesson2, IDS.lesson3]) {
      db.lesson_progress.push({
        id: `lp-${lessonId}`,
        student_id: IDS.student1,
        lesson_id: lessonId,
        progress_percentage: 100,
        watched_seconds: 100,
        last_position_seconds: 100,
        completed: true,
        last_watched_at: now.toISOString(),
        completed_at: now.toISOString(),
      });
    }

    let shouldFail = true;
    const mockFetch = vi.fn().mockImplementation(async () => {
      if (shouldFail) {
        return new Response(
          JSON.stringify({ ok: false, description: 'Telegram upstream unavailable' }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          result: { invite_link: 'https://t.me/+retriedInvite456', member_limit: 1 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const factory = createMockSupabaseFactory(db, {
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
    });
    const telegramService = new TelegramService(mockFetch as unknown as typeof fetch, nowProvider);
    const completionService = new CompletionService(telegramService, nowProvider);
    const app = createApp({
      supabaseFactory: factory,
      telegramService,
      completionService,
      progressService: new ProgressService(new LessonService(), completionService, nowProvider),
    });
    const env = createTestEnv();

    // Completion succeeds even though Telegram API failed
    const result = await completionService.evaluateAndCompleteCourse(
      factory.createAdminClient(env),
      env,
      IDS.student1,
      IDS.course1,
    );
    expect(result.course_completed).toBe(true);
    expect(result.telegram_provisioning_error).toBeDefined();
    expect(db.enrollments[0].status).toBe('completed');
    expect(db.telegram_access[0].invitation_status).toBe('failed');

    // Retry succeeds via POST /api/telegram/provision
    shouldFail = false;
    const retryRes = await app.request(
      '/api/telegram/provision',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ course_id: IDS.course1 }),
      },
      env,
    );
    expect(retryRes.status).toBe(200);
    const retryBody = (await retryRes.json()) as {
      data: { invitation_status: string; invitation_link: string };
    };
    expect(retryBody.data.invitation_status).toBe('issued');
    expect(retryBody.data.invitation_link).toBe('https://t.me/+retriedInvite456');
  });

  it('validates Telegram webhook secret header and tracks membership join + admin revoke', async () => {
    const db = createSeededDatabase();
    const now = new Date('2026-12-23T12:00:00.000Z');
    db.telegram_access.push({
      id: 'tg-access-1',
      student_id: IDS.student1,
      course_id: IDS.course1,
      telegram_user_id: null,
      invitation_link: 'https://t.me/+trackedLink789',
      invitation_status: 'issued',
      granted_at: now.toISOString(),
      expires_at: '2026-12-24T12:00:00.000Z',
      joined_at: null,
      revoked_at: null,
      created_at: now.toISOString(),
    });

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const factory = createMockSupabaseFactory(db, {
      [ADMIN_TOKEN]: { id: IDS.admin1, email: 'admin@hilton.zw' },
    });
    const telegramService = new TelegramService(
      mockFetch as unknown as typeof fetch,
      () => now,
    );
    const app = createApp({ supabaseFactory: factory, telegramService });
    const env = createTestEnv();

    const webhookPayload = {
      update_id: 9991,
      chat_member: {
        chat: { id: -1001234567890 },
        date: 1798027200,
        invite_link: { invite_link: 'https://t.me/+trackedLink789' },
        new_chat_member: {
          user: { id: 88776655, username: 'tendai_zw' },
          status: 'member',
        },
      },
    };

    // Invalid secret rejected with 401
    const invalidWebhook = await app.request(
      '/api/webhooks/telegram',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': 'wrong-secret',
        },
        body: JSON.stringify(webhookPayload),
      },
      env,
    );
    expect(invalidWebhook.status).toBe(401);

    // Valid secret updates membership status to 'joined'
    const validWebhook = await app.request(
      '/api/webhooks/telegram',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': env.TELEGRAM_WEBHOOK_SECRET,
        },
        body: JSON.stringify(webhookPayload),
      },
      env,
    );
    expect(validWebhook.status).toBe(200);
    expect(db.telegram_access[0].invitation_status).toBe('joined');
    expect(db.telegram_access[0].telegram_user_id).toBe(88776655);

    // Admin revokes student Telegram access
    const revokeRes = await app.request(
      `/api/admin/telegram/${IDS.student1}/revoke`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ADMIN_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ course_id: IDS.course1 }),
      },
      env,
    );
    expect(revokeRes.status).toBe(200);
    expect(db.telegram_access[0].invitation_status).toBe('revoked');
    expect(db.telegram_access[0].revoked_at).not.toBeNull();
  });
});
