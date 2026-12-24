import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';
import {
  assertPortalRoleAccess,
  PortalRoleMismatchError,
  verifyInitPasscode,
} from '../../Frontend/src/utils/portalAuth';

const TOKENS = {
  student: 'student-portal-jwt',
  admin: 'admin-portal-jwt',
  superAdmin: 'super-admin-portal-jwt',
};

describe('Strict Portal Role Separation & Initialize Admin Passcode Gate', () => {
  it('blocks Admin and Super Admin accounts from Student login and directs them to Admin Console Login', () => {
    expect(() => assertPortalRoleAccess('student', 'student')).not.toThrow();

    for (const adminRole of ['admin', 'super_admin'] as const) {
      let caught: unknown;
      try {
        assertPortalRoleAccess(adminRole, 'student');
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(PortalRoleMismatchError);
      const mismatch = caught as PortalRoleMismatchError;
      expect(mismatch.targetPortal).toBe('admin');
      expect(mismatch.redirectPath).toBe('/admin/login');
      expect(mismatch.message).toMatch(/Admin Console Login/i);
    }
  });

  it('blocks Student accounts from Admin login and directs them to Student Login', () => {
    expect(() => assertPortalRoleAccess('admin', 'admin')).not.toThrow();
    expect(() => assertPortalRoleAccess('super_admin', 'admin')).not.toThrow();

    let caught: unknown;
    try {
      assertPortalRoleAccess('student', 'admin');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(PortalRoleMismatchError);
    const mismatch = caught as PortalRoleMismatchError;
    expect(mismatch.targetPortal).toBe('student');
    expect(mismatch.redirectPath).toBe('/login');
    expect(mismatch.message).toMatch(/Student Login/i);
  });

  it('validates the exact case-sensitive Initialize Admin passcode (Hilton.zw)', () => {
    expect(verifyInitPasscode('Hilton.zw')).toEqual({ ok: true });

    for (const bad of [
      '',
      'hilton.zw',
      'HILTON.ZW',
      ' Hilton.zw',
      'Hilton.zw ',
      'Hilton',
      'admin123',
    ]) {
      const result = verifyInitPasscode(bad);
      expect(result.ok, `Expected passcode "${bad}" to be rejected`).toBe(false);
      if (!result.ok) {
        expect(result.error.length).toBeGreaterThan(0);
      }
    }
  });

  it('enforces strict backend separation: blocks admins from student portal APIs, blocks students from admin APIs, and preserves existing roles', async () => {
    const db = createSeededDatabase();
    db.profiles.push({
      id: IDS.superAdmin1,
      full_name: 'Hilton Super Admin',
      email: 'superadmin@hilton.zw',
      phone_number: '+263 77 000 0000',
      role: 'super_admin',
      created_at: '2026-12-23T10:00:00.000Z',
      updated_at: '2026-12-23T10:00:00.000Z',
    });

    const factory = createMockSupabaseFactory(db, {
      [TOKENS.student]: { id: IDS.student1, email: 'tendai@example.co.zw' },
      [TOKENS.admin]: { id: IDS.admin1, email: 'admin@hilton.zw' },
      [TOKENS.superAdmin]: { id: IDS.superAdmin1, email: 'superadmin@hilton.zw' },
    });
    const app = createApp({ supabaseFactory: factory });
    const env = createTestEnv();

    // 1. Admin & Super Admin are rejected (403) from Student-only portal endpoints
    for (const token of [TOKENS.admin, TOKENS.superAdmin]) {
      const coursesRes = await app.request(
        '/api/courses',
        { headers: { Authorization: `Bearer ${token}` } },
        env,
      );
      expect(coursesRes.status).toBe(403);

      const lessonRes = await app.request(
        `/api/lessons/${IDS.lesson1}`,
        { headers: { Authorization: `Bearer ${token}` } },
        env,
      );
      expect(lessonRes.status).toBe(403);

      const progressRes = await app.request(
        '/api/progress/start',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ lesson_id: IDS.lesson1 }),
        },
        env,
      );
      expect(progressRes.status).toBe(403);

      const telegramRes = await app.request(
        `/api/telegram/${IDS.course1}`,
        { headers: { Authorization: `Bearer ${token}` } },
        env,
      );
      expect(telegramRes.status).toBe(403);
    }

    // 2. Unauthenticated & Student attempts on Admin APIs are rejected (401 / 403)
    const unauthAdmin = await app.request('/api/admin/overview', {}, env);
    expect(unauthAdmin.status).toBe(401);

    for (const path of [
      '/api/admin/overview',
      '/api/admin/students',
      '/api/admin/courses',
      '/api/admin/telegram',
    ]) {
      const studentAdmin = await app.request(
        path,
        { headers: { Authorization: `Bearer ${TOKENS.student}` } },
        env,
      );
      expect(studentAdmin.status).toBe(403);
    }

    // 3. Existing users retain their exact roles in public.profiles
    const studentProfile = await app.request(
      '/api/profile',
      { headers: { Authorization: `Bearer ${TOKENS.student}` } },
      env,
    );
    expect(((await studentProfile.json()) as { data: { role: string } }).data.role).toBe(
      'student',
    );

    const adminProfile = await app.request(
      '/api/profile',
      { headers: { Authorization: `Bearer ${TOKENS.admin}` } },
      env,
    );
    expect(((await adminProfile.json()) as { data: { role: string } }).data.role).toBe(
      'admin',
    );

    const superProfile = await app.request(
      '/api/profile',
      { headers: { Authorization: `Bearer ${TOKENS.superAdmin}` } },
      env,
    );
    expect(((await superProfile.json()) as { data: { role: string } }).data.role).toBe(
      'super_admin',
    );
  });
});
