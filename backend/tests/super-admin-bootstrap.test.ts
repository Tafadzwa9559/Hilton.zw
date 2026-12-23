import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';

const VALID_SETUP_SECRET = 'super-secure-one-time-setup-secret-2026';
const STUDENT_TOKEN = 'student-jwt';
const SUPER_ADMIN_TOKEN = 'super-admin-jwt';

describe('One-Time Super Admin Initialization & Authorization', () => {
  it('blocks setup when SUPER_ADMIN_SETUP_SECRET is not configured', async () => {
    const db = createSeededDatabase();
    const app = createApp({
      supabaseFactory: createMockSupabaseFactory(db, {}),
    });
    const env = createTestEnv({ SUPER_ADMIN_SETUP_SECRET: '' });

    const res = await app.request(
      '/api/setup/super-admin',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Setup-Secret': VALID_SETUP_SECRET,
        },
        body: JSON.stringify({
          full_name: 'Hilton Founder',
          email: 'founder@hilton.zw',
          password: 'StrongPassword#2026',
        }),
      },
      env,
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('SETUP_DISABLED');
  });

  it('rejects missing/wrong X-Setup-Secret and weak passwords', async () => {
    const db = createSeededDatabase();
    const app = createApp({
      supabaseFactory: createMockSupabaseFactory(db, {}),
    });
    const env = createTestEnv({ SUPER_ADMIN_SETUP_SECRET: VALID_SETUP_SECRET });

    // Wrong secret
    const wrongSecret = await app.request(
      '/api/setup/super-admin',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Setup-Secret': 'wrong-secret-token',
        },
        body: JSON.stringify({
          full_name: 'Hilton Founder',
          email: 'founder@hilton.zw',
          password: 'StrongPassword#2026',
        }),
      },
      env,
    );
    expect(wrongSecret.status).toBe(401);

    // Weak password
    const weakPass = await app.request(
      '/api/setup/super-admin',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Setup-Secret': VALID_SETUP_SECRET,
        },
        body: JSON.stringify({
          full_name: 'Hilton Founder',
          email: 'founder@hilton.zw',
          password: 'weak',
        }),
      },
      env,
    );
    expect(weakPass.status).toBe(400);
    const weakBody = (await weakPass.json()) as { error: { code: string } };
    expect(weakBody.error.code).toBe('VALIDATION_ERROR');
  });

  it('creates exactly one Super Admin, blocks duplicates, and grants full admin API access', async () => {
    const db = createSeededDatabase();
    const tokenMap: Record<string, { id: string; email: string }> = {
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
    };
    const app = createApp({
      supabaseFactory: createMockSupabaseFactory(db, tokenMap),
    });
    const env = createTestEnv({ SUPER_ADMIN_SETUP_SECRET: VALID_SETUP_SECRET });

    // 1. First setup succeeds with 201
    const firstRes = await app.request(
      '/api/setup/super-admin',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Setup-Secret': VALID_SETUP_SECRET,
        },
        body: JSON.stringify({
          full_name: 'Hilton Super Admin',
          email: 'superadmin@hilton.zw',
          phone_number: '+263 77 100 2000',
          password: 'StrongPassword#2026',
        }),
      },
      env,
    );
    expect(firstRes.status).toBe(201);
    const firstBody = (await firstRes.json()) as {
      success: boolean;
      data: { id: string; email: string; role: string; password?: string };
    };
    expect(firstBody.success).toBe(true);
    expect(firstBody.data.role).toBe('super_admin');
    expect(firstBody.data.email).toBe('superadmin@hilton.zw');
    expect(firstBody.data.password).toBeUndefined();

    // 2. Second setup attempt MUST be blocked with 409 SUPER_ADMIN_ALREADY_EXISTS
    const secondRes = await app.request(
      '/api/setup/super-admin',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Setup-Secret': VALID_SETUP_SECRET,
        },
        body: JSON.stringify({
          full_name: 'Second Admin Attempt',
          email: 'second@hilton.zw',
          password: 'AnotherStrongPassword#2026',
        }),
      },
      env,
    );
    expect(secondRes.status).toBe(409);
    const secondBody = (await secondRes.json()) as { error: { code: string } };
    expect(secondBody.error.code).toBe('SUPER_ADMIN_ALREADY_EXISTS');

    // 3. Super Admin has full access to /api/admin/* endpoints
    tokenMap[SUPER_ADMIN_TOKEN] = {
      id: firstBody.data.id,
      email: firstBody.data.email,
    };

    const overviewRes = await app.request(
      '/api/admin/overview',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${SUPER_ADMIN_TOKEN}` },
      },
      env,
    );
    expect(overviewRes.status).toBe(200);

    const telegramRes = await app.request(
      '/api/admin/telegram',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${SUPER_ADMIN_TOKEN}` },
      },
      env,
    );
    expect(telegramRes.status).toBe(200);

    // 4. Student is blocked from /api/admin/* and cannot self-promote to super_admin
    const studentAdmin = await app.request(
      '/api/admin/overview',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${STUDENT_TOKEN}` },
      },
      env,
    );
    expect(studentAdmin.status).toBe(403);

    const studentEscalate = await app.request(
      '/api/profile',
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${STUDENT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ full_name: 'Tendai', role: 'super_admin' }),
      },
      env,
    );
    expect(studentEscalate.status).toBe(400);
  });
});
