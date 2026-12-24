import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';
import {
  AccountStatusError,
  assertAccountApproved,
  assertPortalRoleAccess,
  getAccountStatusMessage,
  PortalRoleMismatchError,
  resolveEffectiveAccountStatus,
  verifyInitPasscode,
} from '../../Frontend/src/utils/portalAuth';

const EXTRA_IDS = {
  unverifiedStudent: '11111111-1111-4111-8111-111111111121',
  pendingStudent: '11111111-1111-4111-8111-111111111122',
  rejectedStudent: '11111111-1111-4111-8111-111111111123',
  suspendedStudent: '11111111-1111-4111-8111-111111111124',
} as const;

function setupApprovalTestApp() {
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
      id: EXTRA_IDS.unverifiedStudent,
      full_name: 'Unverified Learner',
      email: 'unverified@example.co.zw',
      phone_number: '+263 77 100 0001',
      role: 'student',
      account_status: 'pending_verification',
      email_verified: false,
      email_verified_at: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: EXTRA_IDS.pendingStudent,
      full_name: 'Pending Learner',
      email: 'pending@example.co.zw',
      phone_number: '+263 77 100 0002',
      role: 'student',
      account_status: 'pending_approval',
      email_verified: true,
      email_verified_at: now,
      created_at: now,
      updated_at: now,
    },
    {
      id: EXTRA_IDS.rejectedStudent,
      full_name: 'Rejected Learner',
      email: 'rejected@example.co.zw',
      phone_number: '+263 77 100 0003',
      role: 'student',
      account_status: 'rejected',
      email_verified: true,
      email_verified_at: now,
      created_at: now,
      updated_at: now,
    },
    {
      id: EXTRA_IDS.suspendedStudent,
      full_name: 'Suspended Learner',
      email: 'suspended@example.co.zw',
      phone_number: '+263 77 100 0004',
      role: 'student',
      account_status: 'suspended',
      email_verified: true,
      email_verified_at: now,
      created_at: now,
      updated_at: now,
    },
  );

  // Enrol pending student directly in DB to verify backend STILL blocks access
  // even if an enrolment record exists.
  db.enrollments.push({
    id: '77777777-7777-4777-8777-777777777779',
    student_id: EXTRA_IDS.pendingStudent,
    course_id: IDS.course1,
    status: 'active',
    enrolled_at: now,
    completed_at: null,
  });

  const supabaseFactory = createMockSupabaseFactory(db, {
    'approved-student-token': {
      id: IDS.student1,
      email: 'tendai@example.co.zw',
      email_confirmed_at: now,
    },
    'unverified-student-token': {
      id: EXTRA_IDS.unverifiedStudent,
      email: 'unverified@example.co.zw',
      email_confirmed_at: null,
    },
    'pending-student-token': {
      id: EXTRA_IDS.pendingStudent,
      email: 'pending@example.co.zw',
      email_confirmed_at: now,
    },
    'rejected-student-token': {
      id: EXTRA_IDS.rejectedStudent,
      email: 'rejected@example.co.zw',
      email_confirmed_at: now,
    },
    'suspended-student-token': {
      id: EXTRA_IDS.suspendedStudent,
      email: 'suspended@example.co.zw',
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

  const app = createApp({ supabaseFactory });
  const env = createTestEnv();

  return { app, db, env };
}

describe('Frontend Account Approval & Portal Status Enforcement', () => {
  it('blocks unverified accounts with the exact verification message', () => {
    expect(() =>
      assertAccountApproved(
        { account_status: 'pending_verification', email_verified: false },
        false,
      ),
    ).toThrowError(AccountStatusError);

    try {
      assertAccountApproved(
        { account_status: 'pending_verification', email_verified: false },
        false,
      );
    } catch (err) {
      const statusErr = err as AccountStatusError;
      expect(statusErr.accountStatus).toBe('pending_verification');
      expect(statusErr.message).toBe('Please verify your email address.');
    }
  });

  it('moves verified-but-unapproved accounts to pending_approval and NEVER auto-approves', () => {
    expect(
      resolveEffectiveAccountStatus(
        { account_status: 'pending_verification', email_verified: false },
        true,
      ),
    ).toBe('pending_approval');

    try {
      assertAccountApproved(
        { account_status: 'pending_approval', email_verified: true },
        true,
      );
      expect.fail('Expected AccountStatusError');
    } catch (err) {
      const statusErr = err as AccountStatusError;
      expect(statusErr.accountStatus).toBe('pending_approval');
      expect(statusErr.message).toBe(
        'Your account has been verified and is awaiting Super Admin approval.',
      );
    }
  });

  it('blocks rejected and suspended accounts with exact required messages', () => {
    expect(getAccountStatusMessage('rejected')).toBe(
      'Your registration has not been approved. Please contact support.',
    );
    expect(getAccountStatusMessage('suspended')).toBe(
      'Your account has been suspended. Please contact support.',
    );

    expect(() =>
      assertAccountApproved(
        { account_status: 'rejected', email_verified: true },
        true,
      ),
    ).toThrowError(
      'Your registration has not been approved. Please contact support.',
    );

    expect(() =>
      assertAccountApproved(
        { account_status: 'suspended', email_verified: true },
        true,
      ),
    ).toThrowError(
      'Your account has been suspended. Please contact support.',
    );
  });

  it('permits approved and email-verified accounts to sign into their designated portal', () => {
    expect(() =>
      assertAccountApproved(
        { account_status: 'approved', email_verified: true },
        true,
      ),
    ).not.toThrow();
    expect(() => assertPortalRoleAccess('student', 'student')).not.toThrow();
    expect(() => assertPortalRoleAccess('super_admin', 'admin')).not.toThrow();
    expect(() => assertPortalRoleAccess('student', 'admin')).toThrowError(
      PortalRoleMismatchError,
    );
    expect(() => assertPortalRoleAccess('admin', 'student')).toThrowError(
      PortalRoleMismatchError,
    );
    expect(verifyInitPasscode('Hilton.zw')).toEqual({ ok: true });
    expect(verifyInitPasscode('hilton.zw').ok).toBe(false);
  });
});

describe('Backend Middleware Enforcement of Account Approval Status', () => {
  it('blocks unverified, pending_approval, rejected, and suspended accounts from protected student APIs', async () => {
    const { app, env } = setupApprovalTestApp();

    const cases = [
      {
        token: 'unverified-student-token',
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email address.',
      },
      {
        token: 'pending-student-token',
        code: 'ACCOUNT_PENDING_APPROVAL',
        message:
          'Your account has been verified and is awaiting Super Admin approval.',
      },
      {
        token: 'rejected-student-token',
        code: 'ACCOUNT_REJECTED',
        message:
          'Your registration has not been approved. Please contact support.',
      },
      {
        token: 'suspended-student-token',
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended. Please contact support.',
      },
    ];

    for (const tc of cases) {
      const coursesRes = await app.request(
        '/api/courses',
        { headers: { Authorization: `Bearer ${tc.token}` } },
        env,
      );
      expect(coursesRes.status).toBe(403);
      const coursesBody = (await coursesRes.json()) as {
        message: string;
        error: { code: string };
      };
      expect(coursesBody.error.code).toBe(tc.code);
      expect(coursesBody.message).toBe(tc.message);
    }
  });

  it('blocks a pending_approval account from Mux video playback, progress tracking, and Telegram provisioning', async () => {
    const { app, env } = setupApprovalTestApp();
    const headers = {
      Authorization: 'Bearer pending-student-token',
      'Content-Type': 'application/json',
    };

    const playbackRes = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers },
      env,
    );
    expect(playbackRes.status).toBe(403);
    const playbackBody = (await playbackRes.json()) as {
      error: { code: string };
    };
    expect(playbackBody.error.code).toBe('ACCOUNT_PENDING_APPROVAL');

    const progressRes = await app.request(
      '/api/progress/start',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ lesson_id: IDS.lesson1 }),
      },
      env,
    );
    expect(progressRes.status).toBe(403);

    const telegramRes = await app.request(
      `/api/telegram/${IDS.course1}`,
      { headers },
      env,
    );
    expect(telegramRes.status).toBe(403);

    // Still allows GET /api/profile so the frontend can inspect live approval status
    const profileRes = await app.request('/api/profile', { headers }, env);
    expect(profileRes.status).toBe(200);
    const profileBody = (await profileRes.json()) as {
      data: { account_status: string };
    };
    expect(profileBody.data.account_status).toBe('pending_approval');

    // Blocks PATCH /api/profile until approved
    const patchRes = await app.request(
      '/api/profile',
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ full_name: 'Attempted Edit' }),
      },
      env,
    );
    expect(patchRes.status).toBe(403);
  });

  it('allows an approved and email-verified student to access courses and signed playback', async () => {
    const { app, env } = setupApprovalTestApp();
    const headers = { Authorization: 'Bearer approved-student-token' };

    const coursesRes = await app.request('/api/courses', { headers }, env);
    expect(coursesRes.status).toBe(200);

    const playbackRes = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers },
      env,
    );
    expect(playbackRes.status).toBe(200);
  });
});

describe('Super Admin Account Approval Management & Audit Trail', () => {
  it('blocks both students and ordinary admins from account approval endpoints', async () => {
    const { app, env } = setupApprovalTestApp();

    // Student cannot approve accounts
    const studentApproveRes = await app.request(
      `/api/admin/accounts/${EXTRA_IDS.pendingStudent}/approve`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer approved-student-token' },
      },
      env,
    );
    expect(studentApproveRes.status).toBe(403);

    // Ordinary admin (non-super_admin) cannot list or approve accounts
    const adminListRes = await app.request(
      '/api/admin/accounts',
      {
        headers: { Authorization: 'Bearer admin-token' },
      },
      env,
    );
    expect(adminListRes.status).toBe(403);

    const adminApproveRes = await app.request(
      `/api/admin/accounts/${EXTRA_IDS.pendingStudent}/approve`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer admin-token' },
      },
      env,
    );
    expect(adminApproveRes.status).toBe(403);
  });

  it('prevents approving an account whose email has not been verified', async () => {
    const { app, env } = setupApprovalTestApp();

    const res = await app.request(
      `/api/admin/accounts/${EXTRA_IDS.unverifiedStudent}/approve`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer super-admin-token' },
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it('allows Super Admin to approve a verified pending account, logs audit history, and immediately unlocks platform access', async () => {
    const { app, db, env } = setupApprovalTestApp();

    // Before approval: pending student is blocked from courses and playback
    const beforeRes = await app.request(
      '/api/courses',
      { headers: { Authorization: 'Bearer pending-student-token' } },
      env,
    );
    expect(beforeRes.status).toBe(403);

    // Super Admin approves the pending student
    const approveRes = await app.request(
      `/api/admin/accounts/${EXTRA_IDS.pendingStudent}/approve`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Identity verified' }),
      },
      env,
    );
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as {
      data: {
        account: { account_status: string; approved_by: string };
        log: {
          actor_user_id: string;
          previous_status: string;
          new_status: string;
          reason: string;
        };
      };
    };
    expect(approveBody.data.account.account_status).toBe('approved');
    expect(approveBody.data.account.approved_by).toBe(IDS.superAdmin1);
    expect(approveBody.data.log.actor_user_id).toBe(IDS.superAdmin1);
    expect(approveBody.data.log.previous_status).toBe('pending_approval');
    expect(approveBody.data.log.new_status).toBe('approved');
    expect(approveBody.data.log.reason).toBe('Identity verified');
    expect(db.account_approval_logs.length).toBe(1);

    // After approval: student immediately accesses courses and signed playback
    const afterCourses = await app.request(
      '/api/courses',
      { headers: { Authorization: 'Bearer pending-student-token' } },
      env,
    );
    expect(afterCourses.status).toBe(200);

    const afterPlayback = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers: { Authorization: 'Bearer pending-student-token' } },
      env,
    );
    expect(afterPlayback.status).toBe(200);

    // Detail endpoint includes enriched audit history
    const detailRes = await app.request(
      `/api/admin/accounts/${EXTRA_IDS.pendingStudent}`,
      { headers: { Authorization: 'Bearer super-admin-token' } },
      env,
    );
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as {
      data: {
        approval_logs: Array<{ actor_name: string; new_status: string }>;
      };
    };
    expect(detailBody.data.approval_logs[0].actor_name).toBe(
      'Primary Super Admin',
    );
    expect(detailBody.data.approval_logs[0].new_status).toBe('approved');
  });

  it('immediately blocks an active approved session when the Super Admin suspends the account, and restores access on reactivation', async () => {
    const { app, env } = setupApprovalTestApp();

    // Active approved student works initially
    const initialRes = await app.request(
      '/api/courses',
      { headers: { Authorization: 'Bearer approved-student-token' } },
      env,
    );
    expect(initialRes.status).toBe(200);

    // Super Admin suspends student1
    const suspendRes = await app.request(
      `/api/admin/accounts/${IDS.student1}/suspend`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Policy review' }),
      },
      env,
    );
    expect(suspendRes.status).toBe(200);

    // Existing active JWT is IMMEDIATELY rejected on subsequent API calls
    const blockedRes = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers: { Authorization: 'Bearer approved-student-token' } },
      env,
    );
    expect(blockedRes.status).toBe(403);
    const blockedBody = (await blockedRes.json()) as {
      message: string;
      error: { code: string };
    };
    expect(blockedBody.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(blockedBody.message).toBe(
      'Your account has been suspended. Please contact support.',
    );

    // Super Admin reactivates student1
    const reactivateRes = await app.request(
      `/api/admin/accounts/${IDS.student1}/reactivate`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-admin-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Cleared after review' }),
      },
      env,
    );
    expect(reactivateRes.status).toBe(200);

    // Student regains access and keeps student role intact
    const restoredRes = await app.request(
      '/api/courses',
      { headers: { Authorization: 'Bearer approved-student-token' } },
      env,
    );
    expect(restoredRes.status).toBe(200);
  });

  it('lists accounts with accurate counts, status filters, and search, while protecting Super Admin accounts from self-modification', async () => {
    const { app, env } = setupApprovalTestApp();

    const listRes = await app.request(
      '/api/admin/accounts?status=pending_approval&search=pending',
      { headers: { Authorization: 'Bearer super-admin-token' } },
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: {
        accounts: Array<{ id: string }>;
        counts: {
          all: number;
          pending_verification: number;
          pending_approval: number;
          approved: number;
          rejected: number;
          suspended: number;
        };
      };
    };
    expect(listBody.data.accounts.map((a) => a.id)).toEqual([
      EXTRA_IDS.pendingStudent,
    ]);
    expect(listBody.data.counts.pending_approval).toBe(1);
    expect(listBody.data.counts.pending_verification).toBe(1);
    expect(listBody.data.counts.rejected).toBe(1);
    expect(listBody.data.counts.suspended).toBe(1);
    expect(listBody.data.counts.approved).toBe(4); // student1, student2, admin1, superAdmin1

    // Super Admin cannot suspend themselves
    const selfSuspendRes = await app.request(
      `/api/admin/accounts/${IDS.superAdmin1}/suspend`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer super-admin-token' },
      },
      env,
    );
    expect(selfSuspendRes.status).toBe(400);
  });

  it('provisions the initial Super Admin as immediately approved without requiring another Super Admin', async () => {
    const db = createSeededDatabase();
    const supabaseFactory = createMockSupabaseFactory(db, {});
    const app = createApp({ supabaseFactory });
    const env = createTestEnv({
      SUPER_ADMIN_SETUP_SECRET: 'test-bootstrap-secret-value-12345',
    });

    const initRes = await app.request(
      '/api/setup/super-admin',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Setup-Secret': 'test-bootstrap-secret-value-12345',
        },
        body: JSON.stringify({
          full_name: 'Founder Super Admin',
          email: 'founder@hilton.zw',
          password: 'StrongPassword#2026',
        }),
      },
      env,
    );
    expect(initRes.status).toBe(201);

    const createdProfile = db.profiles.find(
      (p) => p.email === 'founder@hilton.zw',
    );
    expect(createdProfile?.role).toBe('super_admin');
    expect(createdProfile?.account_status).toBe('approved');
    expect(createdProfile?.email_verified).toBe(true);
  });
});
