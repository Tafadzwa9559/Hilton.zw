import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
} from './helpers/mock-supabase';

const TOKENS = {
  student: 'valid-student-token',
  student2: 'valid-student-2-token',
  admin: 'valid-admin-token',
};

function setupApp(envOverrides = {}) {
  const db = createSeededDatabase();
  const factory = createMockSupabaseFactory(db, {
    [TOKENS.student]: { id: IDS.student1, email: 'tendai@example.co.zw' },
    [TOKENS.student2]: { id: IDS.student2, email: 'rudo@example.co.zw' },
    [TOKENS.admin]: { id: IDS.admin1, email: 'admin@hilton.zw' },
  });
  const app = createApp({ supabaseFactory: factory });
  const env = createTestEnv(envOverrides);
  return { app, db, env };
}

describe('Health, CORS, Authentication, and Authorization', () => {
  it('returns healthy response from GET /api/health and verifies GET /api/health/supabase', async () => {
    const { app, env } = setupApp();
    const res = await app.request('/api/health', { method: 'GET' }, env);
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: { status: string; service: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ok');
    expect(body.data.service).toBe('hilton-zw-api');

    // Configured Supabase returns 200
    const dbOk = await app.request('/api/health/supabase', { method: 'GET' }, env);
    expect(dbOk.status).toBe(200);
    const dbOkBody = (await dbOk.json()) as { data: { connected: boolean } };
    expect(dbOkBody.data.connected).toBe(true);

    // Unconfigured Supabase returns 503 CONFIGURATION_ERROR
    const unconfiguredEnv = createTestEnv({
      SUPABASE_URL: 'YOUR_SUPABASE_PROJECT_URL',
      SUPABASE_SECRET_KEY: '',
    });
    const dbMissing = await app.request(
      '/api/health/supabase',
      { method: 'GET' },
      unconfiguredEnv,
    );
    expect(dbMissing.status).toBe(503);
    const dbMissingBody = (await dbMissing.json()) as { error: { code: string } };
    expect(dbMissingBody.error.code).toBe('CONFIGURATION_ERROR');
  });

  it('enforces CORS policy in production vs development', async () => {
    const { app, env } = setupApp({ ENVIRONMENT: 'production' });

    const allowedPreflight = await app.request(
      '/api/health',
      {
        method: 'OPTIONS',
        headers: { Origin: 'https://hilton.zw' },
      },
      env,
    );
    expect(allowedPreflight.status).toBe(204);
    expect(allowedPreflight.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://hilton.zw',
    );

    const blockedPreflight = await app.request(
      '/api/health',
      {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      },
      env,
    );
    expect(blockedPreflight.status).toBe(403);
  });

  it('rejects requests without an Authorization header or with invalid tokens', async () => {
    const { app, env } = setupApp();

    const missingAuth = await app.request('/api/profile', { method: 'GET' }, env);
    expect(missingAuth.status).toBe(401);
    const missingJson = (await missingAuth.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(missingJson.success).toBe(false);
    expect(missingJson.error.code).toBe('UNAUTHORIZED');

    const badFormat = await app.request(
      '/api/profile',
      {
        method: 'GET',
        headers: { Authorization: 'Basic abc123' },
      },
      env,
    );
    expect(badFormat.status).toBe(401);

    const invalidToken = await app.request(
      '/api/profile',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer expired-or-forged-token' },
      },
      env,
    );
    expect(invalidToken.status).toBe(401);
  });

  it('allows valid student authentication to read and update permitted profile fields', async () => {
    const { app, env } = setupApp();

    const getRes = await app.request(
      '/api/profile',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${TOKENS.student}` },
      },
      env,
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      success: boolean;
      data: { id: string; role: string; full_name: string };
    };
    expect(getBody.data.id).toBe(IDS.student1);
    expect(getBody.data.role).toBe('student');

    const patchRes = await app.request(
      '/api/profile',
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${TOKENS.student}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          full_name: 'Tendai M. Moyo',
          phone_number: '+263 77 999 0000',
        }),
      },
      env,
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      data: { full_name: string; phone_number: string };
    };
    expect(patchBody.data.full_name).toBe('Tendai M. Moyo');
    expect(patchBody.data.phone_number).toBe('+263 77 999 0000');
  });

  it('prevents students from escalating their role through profile updates', async () => {
    const { app, env } = setupApp();

    const res = await app.request(
      '/api/profile',
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${TOKENS.student}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          full_name: 'Tendai Moyo',
          role: 'admin',
        }),
      },
      env,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks students from administrator endpoints and allows authenticated admins', async () => {
    const { app, env } = setupApp();

    const studentAttempt = await app.request(
      '/api/admin/students',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${TOKENS.student}` },
      },
      env,
    );
    expect(studentAttempt.status).toBe(403);
    const studentBody = (await studentAttempt.json()) as {
      error: { code: string };
    };
    expect(studentBody.error.code).toBe('FORBIDDEN');

    const adminAttempt = await app.request(
      '/api/admin/students',
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
      },
      env,
    );
    expect(adminAttempt.status).toBe(200);
    const adminBody = (await adminAttempt.json()) as {
      success: boolean;
      data: Array<{ role: string }>;
    };
    expect(adminBody.success).toBe(true);
    expect(adminBody.data.length).toBe(2);
    expect(adminBody.data.every((u) => u.role === 'student')).toBe(true);
  });

  it('allows admins to create and publish courses, while hiding drafts from students', async () => {
    const { app, env } = setupApp();

    // Student cannot see draft course
    const draftRes = await app.request(
      `/api/courses/${IDS.courseDraft}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${TOKENS.student}` },
      },
      env,
    );
    expect(draftRes.status).toBe(404);

    // Admin creates a new course
    const createRes = await app.request(
      '/api/admin/courses',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${TOKENS.admin}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Advanced Digital Strategy',
          description: 'Second course for scaling Hilton.zw.',
          published: false,
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { data: { id: string; published: boolean } };
    expect(created.data.published).toBe(false);

    // Admin publishes it
    const publishRes = await app.request(
      `/api/admin/courses/${created.data.id}/publish`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${TOKENS.admin}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ published: true }),
      },
      env,
    );
    expect(publishRes.status).toBe(200);
    const publishedBody = (await publishRes.json()) as { data: { published: boolean } };
    expect(publishedBody.data.published).toBe(true);
  });
});
