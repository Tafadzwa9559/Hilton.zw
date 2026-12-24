import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index';
import { TelegramService } from '../src/services/telegram.service';
import { generateCertificatePdf } from '../src/utils/certificate-pdf';
import { formatPrivacySafeRecipientName } from '../src/services/certificate.service';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';

const EXTRA_IDS = {
  pendingStudent: '11111111-1111-4111-8111-111111111188',
  suspendedStudent: '11111111-1111-4111-8111-111111111189',
} as const;

function setupFullPlatformTest() {
  const db = createSeededDatabase();
  const now = '2026-12-24T08:00:00.000Z';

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
      id: EXTRA_IDS.pendingStudent,
      full_name: 'Pending Learner',
      email: 'pending-learner@example.co.zw',
      phone_number: '+263 77 500 0001',
      role: 'student',
      account_status: 'pending_approval',
      email_verified: true,
      email_verified_at: now,
      created_at: now,
      updated_at: now,
    },
    {
      id: EXTRA_IDS.suspendedStudent,
      full_name: 'Suspended Learner',
      email: 'suspended-learner@example.co.zw',
      phone_number: '+263 77 500 0002',
      role: 'student',
      account_status: 'suspended',
      email_verified: true,
      email_verified_at: now,
      created_at: now,
      updated_at: now,
    },
  );

  // Mock Telegram API so completion triggers cleanly without network calls
  const mockTelegramFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        result: { invite_link: 'https://t.me/+HiltonTestInvite123' },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const telegramService = new TelegramService(mockTelegramFetch);

  const supabaseFactory = createMockSupabaseFactory(db, {
    'student1-token': {
      id: IDS.student1,
      email: 'tendai@example.co.zw',
      email_confirmed_at: now,
    },
    'student2-token': {
      id: IDS.student2,
      email: 'rudo@example.co.zw',
      email_confirmed_at: now,
    },
    'pending-token': {
      id: EXTRA_IDS.pendingStudent,
      email: 'pending-learner@example.co.zw',
      email_confirmed_at: now,
    },
    'admin-token': {
      id: IDS.admin1,
      email: 'admin@hilton.zw',
      email_confirmed_at: now,
    },
    'super-admin-token': {
      id: IDS.superAdmin1,
      email: 'superadmin@hilton.zw',
      email_confirmed_at: now,
    },
  });

  const app = createApp({ supabaseFactory, telegramService });
  const env = createTestEnv();

  return { app, db, env };
}

function markStudent1CourseComplete(
  db: ReturnType<typeof createSeededDatabase>,
) {
  const now = '2026-12-24T09:00:00.000Z';
  const enrollment = db.enrollments.find(
    (e) => e.student_id === IDS.student1 && e.course_id === IDS.course1,
  )!;
  enrollment.status = 'completed';
  enrollment.completed_at = now;

  for (const lessonId of [IDS.lesson1, IDS.lesson2, IDS.lesson3]) {
    db.lesson_progress.push({
      id: crypto.randomUUID(),
      student_id: IDS.student1,
      lesson_id: lessonId,
      progress_percentage: 100,
      watched_seconds: 100,
      last_position_seconds: 100,
      completed: true,
      last_watched_at: now,
      completed_at: now,
    });
  }
}

describe('Admin Dashboard Real Analytics & Statistics', () => {
  it('computes accurate statistics, real enrollment analytics, completion breakdown, and pending approvals from Supabase data', async () => {
    const { app, env } = setupFullPlatformTest();

    const res = await app.request(
      '/api/admin/overview',
      { headers: { Authorization: 'Bearer super-admin-token' } },
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        total_students: number;
        approved_students: number;
        pending_approvals: number;
        suspended_accounts: number;
        active_learners: number;
        course_completions: number;
        certificates_issued: number;
        enrollment_analytics: Array<{
          registrations: number;
          enrollments: number;
          completions: number;
        }>;
        completion_analytics: {
          completed: number;
          in_progress: number;
          not_started: number;
          lesson_completion: Array<{ lesson_id: string }>;
        };
        pending_approval_requests: Array<{ id: string }>;
        recent_activities: Array<{ id: string }>;
      };
    };

    // student1, student2, pendingStudent, suspendedStudent = 4 total students
    expect(body.data.total_students).toBe(4);
    expect(body.data.approved_students).toBe(2);
    expect(body.data.pending_approvals).toBe(1);
    expect(body.data.suspended_accounts).toBe(1);
    expect(body.data.active_learners).toBe(1);
    expect(body.data.course_completions).toBe(0);
    expect(body.data.certificates_issued).toBe(0);
    expect(body.data.enrollment_analytics.length).toBeGreaterThan(0);
    expect(body.data.completion_analytics.lesson_completion.length).toBe(3);
    expect(body.data.pending_approval_requests.map((p) => p.id)).toEqual([
      EXTRA_IDS.pendingStudent,
    ]);
    expect(body.data.recent_activities.length).toBeGreaterThan(0);
  });
});

describe('Student Management, Detailed Profiles & Safe Student Deletion', () => {
  it('returns expanded student directory & detailed student profile with lesson breakdown and blocks unauthorized student access', async () => {
    const { app, env } = setupFullPlatformTest();

    // Unauthorized student cannot access admin student management
    const unauthRes = await app.request(
      '/api/admin/students',
      { headers: { Authorization: 'Bearer student1-token' } },
      env,
    );
    expect(unauthRes.status).toBe(403);

    const listRes = await app.request(
      '/api/admin/students',
      { headers: { Authorization: 'Bearer admin-token' } },
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: Array<{
        id: string;
        account_status: string;
        certificate_status: string;
        remaining_lessons: number;
      }>;
    };
    expect(listBody.data.length).toBe(4);

    const detailRes = await app.request(
      `/api/admin/students/${IDS.student1}`,
      { headers: { Authorization: 'Bearer admin-token' } },
      env,
    );
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as {
      data: {
        profile: { id: string; last_sign_in_at: string | null };
        learning: { total_lessons: number; lessons: Array<{ lesson_id: string }> };
        certificates: unknown[];
      };
    };
    expect(detailBody.data.profile.id).toBe(IDS.student1);
    expect(detailBody.data.profile.last_sign_in_at).toBeTruthy();
    expect(detailBody.data.learning.total_lessons).toBe(3);
    expect(detailBody.data.learning.lessons.length).toBe(3);
  });

  it('soft-deletes a student by default, revokes active sessions & Mux playback immediately, logs audit trail, and blocks deleting Super Admin or self', async () => {
    const { app, db, env } = setupFullPlatformTest();

    // Seed an active video session for student1
    db.video_sessions.push({
      id: '99999999-9999-4999-8999-999999999991',
      student_id: IDS.student1,
      lesson_id: IDS.lesson1,
      session_token_hash: 'hash-active-session',
      started_at: '2026-12-24T08:30:00.000Z',
      last_heartbeat_at: '2026-12-24T08:31:00.000Z',
      accumulated_watch_seconds: 20,
      status: 'active',
    });

    // Cannot delete Super Admin or self
    const selfDel = await app.request(
      `/api/admin/students/${IDS.superAdmin1}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer super-admin-token' },
      },
      env,
    );
    expect(selfDel.status).toBe(400);

    const adminDeleteSuperAdmin = await app.request(
      `/api/admin/students/${IDS.superAdmin1}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer admin-token' },
      },
      env,
    );
    expect(adminDeleteSuperAdmin.status).toBe(403);

    // Soft-delete student1
    const delRes = await app.request(
      `/api/admin/students/${IDS.student1}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: 'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'soft',
          reason: 'Student requested account closure',
        }),
      },
      env,
    );
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as {
      data: {
        deletion_mode: string;
        sessions_revoked: boolean;
        audit_log: { deleted_user_id: string; deletion_mode: string };
      };
    };
    expect(delBody.data.deletion_mode).toBe('soft');
    expect(delBody.data.sessions_revoked).toBe(true);
    expect(delBody.data.audit_log.deleted_user_id).toBe(IDS.student1);
    expect(db.student_deletion_logs.length).toBe(1);
    expect(db.video_sessions[0].status).toBe('revoked');

    // Soft-deleted student is IMMEDIATELY blocked from protected APIs and Mux playback
    const playbackRes = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers: { Authorization: 'Bearer student1-token' } },
      env,
    );
    expect(playbackRes.status).toBe(403);
    const playbackBody = (await playbackRes.json()) as {
      error: { code: string };
    };
    expect(playbackBody.error.code).toBe('ACCOUNT_DELETED');
  });

  it('restricts permanent deletion strictly to Super Admin with exact email confirmation and leaves zero orphaned records while preserving audit logs', async () => {
    const { app, db, env } = setupFullPlatformTest();

    // Ordinary admin cannot permanently delete
    const adminPermRes = await app.request(
      `/api/admin/students/${IDS.student1}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: 'Bearer admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'permanent',
          confirm_email: 'tendai@example.co.zw',
        }),
      },
      env,
    );
    expect(adminPermRes.status).toBe(403);

    // Super Admin without matching confirm_email is rejected
    const missingConfirmRes = await app.request(
      `/api/admin/students/${IDS.student1}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: 'Bearer super-admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'permanent',
          confirm_email: 'wrong@example.co.zw',
        }),
      },
      env,
    );
    expect(missingConfirmRes.status).toBe(400);

    // Super Admin with matching email permanently deletes student + related rows
    const permRes = await app.request(
      `/api/admin/students/${IDS.student1}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: 'Bearer super-admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'permanent',
          confirm_email: 'tendai@example.co.zw',
          reason: 'GDPR erasure request',
        }),
      },
      env,
    );
    expect(permRes.status).toBe(200);

    // Zero orphaned records in profiles or enrollments
    expect(db.profiles.find((p) => p.id === IDS.student1)).toBeUndefined();
    expect(
      db.enrollments.filter((e) => e.student_id === IDS.student1).length,
    ).toBe(0);
    // Audit log survives permanent deletion
    expect(db.student_deletion_logs.length).toBe(1);
    expect(db.student_deletion_logs[0].deletion_mode).toBe('permanent');
    expect(db.student_deletion_logs[0].deleted_user_email).toBe(
      'tendai@example.co.zw',
    );
  });
});

describe('Automatic Course Completion Certificates, PDF Generation & Verification', () => {
  it('rejects certificate issuance for incomplete courses and unapproved students', async () => {
    const { app, env } = setupFullPlatformTest();

    // Incomplete course rejected for approved student1
    const incompleteRes = await app.request(
      `/api/certificates/courses/${IDS.course1}/issue`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer student1-token' },
      },
      env,
    );
    expect(incompleteRes.status).toBe(403);

    // Unapproved pending student rejected immediately by approval middleware
    const unapprovedRes = await app.request(
      `/api/certificates/courses/${IDS.course1}/issue`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer pending-token' },
      },
      env,
    );
    expect(unapprovedRes.status).toBe(403);
  });

  it('issues a unique certificate upon verified course completion, prevents duplicates, generates a valid PDF, enforces ownership, and verifies without exposing PII', async () => {
    const { app, db, env } = setupFullPlatformTest();
    markStudent1CourseComplete(db);

    // 1. Issue certificate after backend verifies all lessons completed
    const issueRes1 = await app.request(
      `/api/certificates/courses/${IDS.course1}/issue`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer student1-token' },
      },
      env,
    );
    expect(issueRes1.status).toBe(201);
    const body1 = (await issueRes1.json()) as {
      data: {
        id: string;
        certificate_code: string;
        student_full_name: string;
        course_title: string;
        status: string;
      };
    };
    expect(body1.data.certificate_code).toMatch(/^HZ-\d{4}-[0-9A-F]{8}$/);
    expect(body1.data.student_full_name).toBe('Tendai Moyo');
    expect(body1.data.course_title).toBe('Forex Trading Foundations');
    expect(body1.data.status).toBe('active');

    // 2. Duplicate issuance attempt returns the EXACT same certificate (idempotent, no duplicates)
    const issueRes2 = await app.request(
      `/api/certificates/courses/${IDS.course1}/issue`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer student1-token' },
      },
      env,
    );
    expect(issueRes2.status).toBe(201);
    const body2 = (await issueRes2.json()) as {
      data: { id: string; certificate_code: string };
    };
    expect(body2.data.id).toBe(body1.data.id);
    expect(body2.data.certificate_code).toBe(body1.data.certificate_code);
    expect(db.certificates.length).toBe(1);

    // 3. Another student CANNOT download student1's certificate
    const stolenRes = await app.request(
      `/api/certificates/${body1.data.id}/download`,
      { headers: { Authorization: 'Bearer student2-token' } },
      env,
    );
    expect(stolenRes.status).toBe(403);

    // 4. Student1 downloads a real, valid Landscape PDF binary
    const pdfRes = await app.request(
      `/api/certificates/${body1.data.id}/download`,
      { headers: { Authorization: 'Bearer student1-token' } },
      env,
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('Content-Type')).toBe('application/pdf');
    expect(pdfRes.headers.get('Content-Disposition')).toContain(
      body1.data.certificate_code,
    );
    const pdfBuffer = new Uint8Array(await pdfRes.arrayBuffer());
    const pdfText = new TextDecoder().decode(pdfBuffer);
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('Tendai Moyo');
    expect(pdfText).toContain('Forex Trading Foundations');
    expect(pdfText).toContain(body1.data.certificate_code);
    expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);

    // 5. Public verification validates certificate WITHOUT exposing private PII (email, phone, user ID)
    const verifyRes = await app.request(
      `/api/public/certificates/verify/${body1.data.certificate_code}`,
      {},
      env,
    );
    expect(verifyRes.status).toBe(200);
    const verifyBody = (await verifyRes.json()) as {
      data: Record<string, unknown>;
    };
    expect(verifyBody.data.valid).toBe(true);
    expect(verifyBody.data.status).toBe('active');
    expect(verifyBody.data.recipient_display_name).toBe('Tendai M.');
    expect(verifyBody.data.course_title).toBe('Forex Trading Foundations');
    // Private fields must never appear in public verification response
    const serialized = JSON.stringify(verifyBody.data);
    expect(serialized).not.toContain('tendai@example.co.zw');
    expect(serialized).not.toContain('+263');
    expect(serialized).not.toContain(IDS.student1);

    // 6. Unknown certificate ID returns valid: false, status: 'not_found'
    const unknownRes = await app.request(
      '/api/public/certificates/verify/HZ-2026-DEADBEEF',
      {},
      env,
    );
    expect(unknownRes.status).toBe(200);
    const unknownBody = (await unknownRes.json()) as {
      data: { valid: boolean; status: string };
    };
    expect(unknownBody.data.valid).toBe(false);
    expect(unknownBody.data.status).toBe('not_found');

    // 7. Admin can search certificates by student name & certificate ID and download PDF
    const adminSearchRes = await app.request(
      `/api/admin/certificates?search=${encodeURIComponent(body1.data.certificate_code)}`,
      { headers: { Authorization: 'Bearer admin-token' } },
      env,
    );
    expect(adminSearchRes.status).toBe(200);
    const adminSearchBody = (await adminSearchRes.json()) as {
      data: Array<{ id: string }>;
    };
    expect(adminSearchBody.data.map((c) => c.id)).toEqual([body1.data.id]);

    const adminPdfRes = await app.request(
      `/api/admin/certificates/${body1.data.id}/download`,
      { headers: { Authorization: 'Bearer admin-token' } },
      env,
    );
    expect(adminPdfRes.status).toBe(200);
    expect(adminPdfRes.headers.get('Content-Type')).toBe('application/pdf');

    // 8. Super Admin can revoke certificate, immediately invalidating public verification & student download
    const revokeRes = await app.request(
      `/api/admin/certificates/${body1.data.id}/revoke`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Issued in error' }),
      },
      env,
    );
    expect(revokeRes.status).toBe(200);

    const verifyAfterRevoke = await app.request(
      `/api/public/certificates/verify/${body1.data.certificate_code}`,
      {},
      env,
    );
    const revokedBody = (await verifyAfterRevoke.json()) as {
      data: { valid: boolean; status: string };
    };
    expect(revokedBody.data.valid).toBe(false);
    expect(revokedBody.data.status).toBe('revoked');

    const downloadAfterRevoke = await app.request(
      `/api/certificates/${body1.data.id}/download`,
      { headers: { Authorization: 'Bearer student1-token' } },
      env,
    );
    expect(downloadAfterRevoke.status).toBe(403);
  });

  it('generates clean PDF bytes and privacy-safe masked names directly', () => {
    expect(formatPrivacySafeRecipientName('Tendai Moyo')).toBe('Tendai M.');
    expect(formatPrivacySafeRecipientName('Tafadzwa')).toBe('Tafadzwa');

    const bytes = generateCertificatePdf({
      certificateCode: 'HZ-2026-1234ABCD',
      studentFullName: 'Tendai Moyo (Honors)',
      courseTitle: 'Forex Trading Foundations',
      completedAt: '2026-12-24T09:00:00.000Z',
      issuedAt: '2026-12-24T09:05:00.000Z',
      issuingAuthority: 'Hilton.zw Forex Trading Academy',
    });

    const decoded = new TextDecoder().decode(bytes);
    expect(decoded.startsWith('%PDF-1.4')).toBe(true);
    expect(decoded).toContain('Tendai Moyo \\(Honors\\)');
    expect(decoded).toContain('xref');
    expect(decoded.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});
