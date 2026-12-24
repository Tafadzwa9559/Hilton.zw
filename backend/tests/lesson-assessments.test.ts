import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index';
import { TelegramService } from '../src/services/telegram.service';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';

const PENDING_STUDENT_ID = '11111111-1111-4111-8111-111111111177';

function setupAssessmentApp() {
  const db = createSeededDatabase();
  const now = '2026-12-24T09:00:00.000Z';

  db.profiles.push(
    {
      id: IDS.superAdmin1,
      full_name: 'Primary Super Admin',
      email: 'superadmin@hilton.zw',
      phone_number: '+263 77 999 0000',
      role: 'super_admin',
      account_status: 'approved',
      email_verified: true,
      email_verified_at: now,
      approved_at: now,
      created_at: now,
      updated_at: now,
    },
    {
      id: PENDING_STUDENT_ID,
      full_name: 'Pending Student',
      email: 'pending@example.co.zw',
      phone_number: '+263 77 200 0001',
      role: 'student',
      account_status: 'pending_approval',
      email_verified: true,
      email_verified_at: now,
      created_at: now,
      updated_at: now,
    },
  );

  // Also enroll student2 so we can test cross-student attempt isolation
  db.enrollments.push({
    id: '77777777-7777-4777-8777-777777777772',
    student_id: IDS.student2,
    course_id: IDS.course1,
    status: 'active',
    enrolled_at: now,
    completed_at: null,
  });

  const mockTelegramFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        result: { invite_link: 'https://t.me/+HiltonQuizInvite' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const telegramService = new TelegramService(mockTelegramFetch);

  const factory = createMockSupabaseFactory(db, {
    'student1-token': { id: IDS.student1, email: 'tendai@example.co.zw', email_confirmed_at: now },
    'student2-token': { id: IDS.student2, email: 'rudo@example.co.zw', email_confirmed_at: now },
    'pending-token': { id: PENDING_STUDENT_ID, email: 'pending@example.co.zw', email_confirmed_at: now },
    'admin-token': { id: IDS.admin1, email: 'admin@hilton.zw', email_confirmed_at: now },
    'super-admin-token': { id: IDS.superAdmin1, email: 'superadmin@hilton.zw', email_confirmed_at: now },
  });

  const app = createApp({ supabaseFactory: factory, telegramService });
  const env = createTestEnv();

  return { app, db, env };
}

function markVideoCompletedOnly(
  db: ReturnType<typeof createSeededDatabase>,
  studentId: string,
  lessonId: string,
) {
  const now = '2026-12-24T09:10:00.000Z';
  db.lesson_progress.push({
    id: crypto.randomUUID(),
    student_id: studentId,
    lesson_id: lessonId,
    progress_percentage: 95,
    watched_seconds: 95,
    last_position_seconds: 95,
    video_completed: true,
    video_completed_at: now,
    assessment_passed: false,
    assessment_passed_at: null,
    completed: false,
    last_watched_at: now,
    completed_at: null,
  });
}

describe('Admin Assessment Validation, Publishing Rules & Auto Video Duration', () => {
  it('allows creating a lesson without manual duration (auto-detected from Mux) and strictly enforces 10 questions x 4 options x 1 correct answer before publishing', async () => {
    const { app, env } = setupAssessmentApp();
    const adminHeaders = {
      Authorization: 'Bearer admin-token',
      'Content-Type': 'application/json',
    };

    // 1. Create Lesson 4 WITHOUT duration_seconds -> defaults to 0 (auto-populated by Mux)
    const createLessonRes = await app.request(
      '/api/admin/lessons',
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          course_id: IDS.course1,
          module_id: IDS.module1,
          title: 'Lesson 4: Risk Management',
          description: 'Position sizing and stop losses.',
          sequence_number: 4,
          published: true,
        }),
      },
      env,
    );
    expect(createLessonRes.status).toBe(201);
    const createdLesson = (await createLessonRes.json()) as {
      data: { id: string; duration_seconds: number };
    };
    expect(createdLesson.data.duration_seconds).toBe(0);
    const lesson4Id = createdLesson.data.id;

    // 2. Reject question with fewer than 4 options
    const badOptionsRes = await app.request(
      `/api/admin/assessments/lessons/${lesson4Id}/questions`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          question_number: 1,
          question_text: 'What is a stop-loss order?',
          explanation: 'Protects capital.',
          options: [
            { option_label: 'A', option_text: 'Risk cap', is_correct: true },
            { option_label: 'B', option_text: 'Leverage', is_correct: false },
          ],
        }),
      },
      env,
    );
    expect(badOptionsRes.status).toBe(400);

    // 3. Reject question with 2 correct answers (must be exactly 1)
    const twoCorrectRes = await app.request(
      `/api/admin/assessments/lessons/${lesson4Id}/questions`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          question_number: 1,
          question_text: 'What is a stop-loss order?',
          explanation: 'Protects capital.',
          options: [
            { option_label: 'A', option_text: 'Opt A', is_correct: true },
            { option_label: 'B', option_text: 'Opt B', is_correct: true },
            { option_label: 'C', option_text: 'Opt C', is_correct: false },
            { option_label: 'D', option_text: 'Opt D', is_correct: false },
          ],
        }),
      },
      env,
    );
    expect(twoCorrectRes.status).toBe(400);

    // 4. Add 9 valid questions -> attempting to publish MUST fail
    for (let n = 1; n <= 9; n++) {
      const qRes = await app.request(
        `/api/admin/assessments/lessons/${lesson4Id}/questions`,
        {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            question_number: n,
            question_text: `Risk management question number ${n}?`,
            explanation: `Explanation ${n}`,
            options: [
              { option_label: 'A', option_text: 'Option A', is_correct: false },
              { option_label: 'B', option_text: 'Option B', is_correct: true },
              { option_label: 'C', option_text: 'Option C', is_correct: false },
              { option_label: 'D', option_text: 'Option D', is_correct: false },
            ],
          }),
        },
        env,
      );
      expect(qRes.status).toBe(201);
    }

    const publishEarly = await app.request(
      `/api/admin/assessments/lessons/${lesson4Id}/publish`,
      {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ published: true }),
      },
      env,
    );
    expect(publishEarly.status).toBe(400);

    // 5. Add Question 10 -> publishing now succeeds!
    const q10Res = await app.request(
      `/api/admin/assessments/lessons/${lesson4Id}/questions`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          question_number: 10,
          question_text: 'Risk management question number 10?',
          explanation: 'Explanation 10',
          options: [
            { option_label: 'A', option_text: 'Option A', is_correct: false },
            { option_label: 'B', option_text: 'Option B', is_correct: true },
            { option_label: 'C', option_text: 'Option C', is_correct: false },
            { option_label: 'D', option_text: 'Option D', is_correct: false },
          ],
        }),
      },
      env,
    );
    expect(q10Res.status).toBe(201);

    const publishReady = await app.request(
      `/api/admin/assessments/lessons/${lesson4Id}/publish`,
      {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ published: true }),
      },
      env,
    );
    expect(publishReady.status).toBe(200);
  });

  it('restricts global pass mark configuration to Super Admin only', async () => {
    const { app, env } = setupAssessmentApp();

    const adminUpdate = await app.request(
      '/api/admin/assessments/settings',
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ default_pass_percentage: 80 }),
      },
      env,
    );
    expect(adminUpdate.status).toBe(403);

    const superUpdate = await app.request(
      '/api/admin/assessments/settings',
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer super-admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ default_pass_percentage: 80 }),
      },
      env,
    );
    expect(superUpdate.status).toBe(200);
    const updated = (await superUpdate.json()) as {
      data: { default_pass_percentage: number };
    };
    expect(updated.data.default_pass_percentage).toBe(80);
  });
});

describe('Student Assessment Security, Scoring, Retries, Progression & Certificate Gating', () => {
  it('blocks starting assessment before video completion, blocks unapproved students, and NEVER leaks correct answers before submission', async () => {
    const { app, db, env } = setupAssessmentApp();

    // Unapproved pending student blocked immediately
    const pendingRes = await app.request(
      `/api/assessments/lessons/${IDS.lesson1}`,
      { headers: { Authorization: 'Bearer pending-token' } },
      env,
    );
    expect(pendingRes.status).toBe(403);

    // Approved student1 cannot start Lesson 1 assessment before completing video
    const beforeVideoRes = await app.request(
      `/api/assessments/lessons/${IDS.lesson1}/start`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer student1-token' },
      },
      env,
    );
    expect(beforeVideoRes.status).toBe(403);

    // Mark video completed -> start assessment -> inspect raw payload for ZERO leakage
    markVideoCompletedOnly(db, IDS.student1, IDS.lesson1);

    const startRes = await app.request(
      `/api/assessments/lessons/${IDS.lesson1}/start`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer student1-token' },
      },
      env,
    );
    expect(startRes.status).toBe(201);
    const rawText = await startRes.text();
    expect(rawText).not.toContain('is_correct');
    expect(rawText).not.toContain('explanation');

    const started = JSON.parse(rawText) as {
      data: { attempt_id: string };
    };

    // Attempting to fetch review BEFORE submission is rejected with 403
    const earlyReview = await app.request(
      `/api/assessments/attempts/${started.data.attempt_id}`,
      { headers: { Authorization: 'Bearer student1-token' } },
      env,
    );
    expect(earlyReview.status).toBe(403);

    // Student2 CANNOT submit or view Student1's attempt
    const otherStudentReview = await app.request(
      `/api/assessments/attempts/${started.data.attempt_id}`,
      { headers: { Authorization: 'Bearer student2-token' } },
      env,
    );
    expect(otherStudentReview.status).toBe(403);
  });

  it('calculates exact scores (60% fail, 80% pass), blocks duplicate submissions, supports unlimited retries, enforces strict progression, and gates certificates until all assessments pass', async () => {
    const { app, db, env } = setupAssessmentApp();
    const s1Headers = {
      Authorization: 'Bearer student1-token',
      'Content-Type': 'application/json',
    };

    markVideoCompletedOnly(db, IDS.student1, IDS.lesson1);

    // Attempt 1: Answer 6/10 correctly (60% < 70% pass mark) -> FAIL
    const start1 = await app.request(
      `/api/assessments/lessons/${IDS.lesson1}/start`,
      { method: 'POST', headers: s1Headers },
      env,
    );
    const attempt1 = (await start1.json()) as {
      data: {
        attempt_id: string;
        questions: Array<{
          id: string;
          options: Array<{ id: string; option_label: string }>;
        }>;
      };
    };

    const failSubmit = await app.request(
      `/api/assessments/attempts/${attempt1.data.attempt_id}/submit`,
      {
        method: 'POST',
        headers: s1Headers,
        body: JSON.stringify({
          answers: attempt1.data.questions.map((q, idx) => ({
            question_id: q.id,
            // Option B is correct; pick B for first 6, A for last 4 => 60%
            selected_option_id: q.options.find(
              (o) => o.option_label === (idx < 6 ? 'B' : 'A'),
            )!.id,
          })),
        }),
      },
      env,
    );
    expect(failSubmit.status).toBe(200);
    const failBody = (await failSubmit.json()) as {
      data: {
        score_percentage: number;
        correct_answers: number;
        incorrect_answers: number;
        passed: boolean;
        next_lesson_unlocked: boolean;
        results: Array<{ explanation: string; correct_option_label: string }>;
      };
    };
    expect(failBody.data.correct_answers).toBe(6);
    expect(failBody.data.incorrect_answers).toBe(4);
    expect(failBody.data.score_percentage).toBe(60);
    expect(failBody.data.passed).toBe(false);
    expect(failBody.data.next_lesson_unlocked).toBe(false);
    expect(failBody.data.results[0].explanation).toContain('Explanation');
    expect(failBody.data.results[0].correct_option_label).toBe('B');

    // Duplicate submission of attempt1 MUST fail with 409 ATTEMPT_ALREADY_SUBMITTED
    const dupSubmit = await app.request(
      `/api/assessments/attempts/${attempt1.data.attempt_id}/submit`,
      {
        method: 'POST',
        headers: s1Headers,
        body: JSON.stringify({
          answers: attempt1.data.questions.map((q) => ({
            question_id: q.id,
            selected_option_id: q.options.find((o) => o.option_label === 'B')!.id,
          })),
        }),
      },
      env,
    );
    expect(dupSubmit.status).toBe(409);

    // Lesson 2 MUST STILL BE LOCKED after failed assessment
    const lesson2StillLocked = await app.request(
      `/api/lessons/${IDS.lesson2}`,
      { headers: s1Headers },
      env,
    );
    expect(lesson2StillLocked.status).toBe(403);

    // Attempt 2 (Retry): Answer 8/10 correctly (80% >= 70%) -> PASS & Unlock Lesson 2!
    const start2 = await app.request(
      `/api/assessments/lessons/${IDS.lesson1}/start`,
      { method: 'POST', headers: s1Headers },
      env,
    );
    expect(start2.status).toBe(201);
    const attempt2 = (await start2.json()) as {
      data: {
        attempt_id: string;
        attempt_number: number;
        questions: Array<{
          id: string;
          options: Array<{ id: string; option_label: string }>;
        }>;
      };
    };
    expect(attempt2.data.attempt_number).toBe(2);

    const passSubmit = await app.request(
      `/api/assessments/attempts/${attempt2.data.attempt_id}/submit`,
      {
        method: 'POST',
        headers: s1Headers,
        body: JSON.stringify({
          answers: attempt2.data.questions.map((q, idx) => ({
            question_id: q.id,
            selected_option_id: q.options.find(
              (o) => o.option_label === (idx < 8 ? 'B' : 'A'),
            )!.id,
          })),
        }),
      },
      env,
    );
    expect(passSubmit.status).toBe(200);
    const passBody = (await passSubmit.json()) as {
      data: { score_percentage: number; passed: boolean; next_lesson_unlocked: boolean };
    };
    expect(passBody.data.score_percentage).toBe(80);
    expect(passBody.data.passed).toBe(true);
    expect(passBody.data.next_lesson_unlocked).toBe(true);

    // Lesson 2 is now UNLOCKED!
    const lesson2Unlocked = await app.request(
      `/api/lessons/${IDS.lesson2}`,
      { headers: s1Headers },
      env,
    );
    expect(lesson2Unlocked.status).toBe(200);

    // Complete Lesson 2 & Lesson 3 videos + pass Lesson 2 assessment,
    // but verify certificate is STILL REJECTED before Lesson 3 assessment is passed!
    markVideoCompletedOnly(db, IDS.student1, IDS.lesson2);
    const l2Start = await app.request(
      `/api/assessments/lessons/${IDS.lesson2}/start`,
      { method: 'POST', headers: s1Headers },
      env,
    );
    const l2Att = (await l2Start.json()) as {
      data: {
        attempt_id: string;
        questions: Array<{ id: string; options: Array<{ id: string; option_label: string }> }>;
      };
    };
    await app.request(
      `/api/assessments/attempts/${l2Att.data.attempt_id}/submit`,
      {
        method: 'POST',
        headers: s1Headers,
        body: JSON.stringify({
          answers: l2Att.data.questions.map((q) => ({
            question_id: q.id,
            selected_option_id: q.options.find((o) => o.option_label === 'B')!.id,
          })),
        }),
      },
      env,
    );

    markVideoCompletedOnly(db, IDS.student1, IDS.lesson3);
    const prematureCert = await app.request(
      `/api/certificates/courses/${IDS.course1}/issue`,
      { method: 'POST', headers: s1Headers },
      env,
    );
    expect(prematureCert.status).toBe(403);

    // Pass Lesson 3 assessment -> course completes & certificate automatically issued!
    const l3Start = await app.request(
      `/api/assessments/lessons/${IDS.lesson3}/start`,
      { method: 'POST', headers: s1Headers },
      env,
    );
    const l3Att = (await l3Start.json()) as {
      data: {
        attempt_id: string;
        questions: Array<{ id: string; options: Array<{ id: string; option_label: string }> }>;
      };
    };
    const l3Submit = await app.request(
      `/api/assessments/attempts/${l3Att.data.attempt_id}/submit`,
      {
        method: 'POST',
        headers: s1Headers,
        body: JSON.stringify({
          answers: l3Att.data.questions.map((q) => ({
            question_id: q.id,
            selected_option_id: q.options.find((o) => o.option_label === 'B')!.id,
          })),
        }),
      },
      env,
    );
    expect(l3Submit.status).toBe(200);
    const l3Body = (await l3Submit.json()) as {
      data: {
        course_completion: {
          course_completed: boolean;
          certificate: { certificate_code: string } | null;
        };
      };
    };
    expect(l3Body.data.course_completion.course_completed).toBe(true);
    expect(l3Body.data.course_completion.certificate?.certificate_code).toMatch(
      /^HZ-\d{4}-[0-9A-F]{8}$/,
    );
    expect(db.certificates.length).toBe(1);

    // Admin analytics accurately reflects all 4 submitted attempts (1 fail, 3 pass)
    const analyticsRes = await app.request(
      `/api/admin/assessments/analytics?course_id=${IDS.course1}`,
      { headers: { Authorization: 'Bearer admin-token' } },
      env,
    );
    expect(analyticsRes.status).toBe(200);
    const analyticsBody = (await analyticsRes.json()) as {
      data: {
        summary: {
          total_attempts: number;
          passed_attempts: number;
          failed_attempts: number;
        };
        student_performance: Array<{
          lesson_id: string;
          attempts_count: number;
          highest_score: number;
          passed: boolean;
        }>;
        difficult_questions: Array<{ accuracy_rate: number }>;
      };
    };
    expect(analyticsBody.data.summary.total_attempts).toBe(4);
    expect(analyticsBody.data.summary.passed_attempts).toBe(3);
    expect(analyticsBody.data.summary.failed_attempts).toBe(1);
    const lesson1Row = analyticsBody.data.student_performance.find(
      (r) => r.lesson_id === IDS.lesson1,
    );
    expect(lesson1Row?.attempts_count).toBe(2);
    expect(lesson1Row?.highest_score).toBe(80);
    expect(lesson1Row?.passed).toBe(true);
    expect(analyticsBody.data.difficult_questions.length).toBeGreaterThan(0);
  });
});
