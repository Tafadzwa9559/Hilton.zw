import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/index';
import { VideoService } from '../src/services/video.service';
import { LessonService } from '../src/services/lesson.service';
import { ProgressService } from '../src/services/progress.service';
import { CompletionService } from '../src/services/completion.service';
import { TelegramService } from '../src/services/telegram.service';
import {
  createMockSupabaseFactory,
  createSeededDatabase,
  createTestEnv,
  IDS,
  TEST_MUX_PUBLIC_KEY_PEM,
} from './helpers/mock-supabase';

const SUPER_ADMIN_TOKEN = 'valid-super-admin-token';
const ADMIN_TOKEN = 'valid-admin-token';
const STUDENT_TOKEN = 'valid-student-token';
const UNENROLLED_TOKEN = 'valid-unenrolled-student-token';

function signMuxWebhook(rawBody: string, secret: string, timestampSec: number): string {
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${timestampSec}.${rawBody}`)
    .digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

function decodeJwtPart<T>(part: string): T {
  const normalized = part.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(normalized, 'base64').toString('utf8')) as T;
}

describe('Mux Private Video Infrastructure — Direct Uploads, Webhooks, Signed RS256 Playback & Resume', () => {
  it('restricts Mux Direct Upload creation & deletion to Super Admin only and enforces signed playback policy', async () => {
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
    let capturedMuxBody: Record<string, unknown> | null = null;
    const deletedAssets: string[] = [];

    const mockFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === 'https://api.mux.com/video/v1/uploads' && init?.method === 'POST') {
        capturedMuxBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            data: {
              id: 'mux-upload-new-123',
              url: 'https://storage.googleapis.com/mux-direct-upload-signed-url',
              status: 'waiting',
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.startsWith('https://api.mux.com/video/v1/assets/') && init?.method === 'DELETE') {
        deletedAssets.push(url.split('/').pop() ?? '');
        return new Response(null, { status: 204 });
      }
      return new Response('{}', { status: 404 });
    });

    const factory = createMockSupabaseFactory(db, {
      [SUPER_ADMIN_TOKEN]: { id: IDS.superAdmin1, email: 'superadmin@hilton.zw' },
      [ADMIN_TOKEN]: { id: IDS.admin1, email: 'admin@hilton.zw' },
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
    });
    const app = createApp({
      supabaseFactory: factory,
      videoService: new VideoService(mockFetch as unknown as typeof fetch),
    });
    const env = createTestEnv();

    // 1. Student blocked (403)
    const studentRes = await app.request(
      '/api/admin/videos/upload',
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
    expect(studentRes.status).toBe(403);

    // 2. Regular admin blocked from video asset creation (Super Admin only)
    const adminRes = await app.request(
      '/api/admin/videos/upload',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ADMIN_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ lesson_id: IDS.lesson1 }),
      },
      env,
    );
    expect(adminRes.status).toBe(403);

    // 3. Super Admin succeeds, enforces signed playback policy, and deletes replaced old asset
    const superRes = await app.request(
      '/api/admin/videos/upload',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SUPER_ADMIN_TOKEN}`,
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
        },
        body: JSON.stringify({ lesson_id: IDS.lesson1 }),
      },
      env,
    );
    expect(superRes.status).toBe(201);
    const body = (await superRes.json()) as {
      data: { upload_id: string; upload_url: string; playback_policy: string };
    };
    expect(body.data.upload_id).toBe('mux-upload-new-123');
    expect(body.data.playback_policy).toBe('signed');
    expect(capturedMuxBody).toMatchObject({
      cors_origin: 'http://localhost:5173',
      new_asset_settings: {
        playback_policy: ['signed'],
        passthrough: IDS.lesson1,
      },
    });
    expect(deletedAssets).toContain('mux-asset-1');

    // Lesson is marked waiting_upload and old playback ID cleared
    const updatedLesson = db.lessons.find((l) => l.id === IDS.lesson1)!;
    expect(updatedLesson.video_status).toBe('waiting_upload');
    expect(updatedLesson.mux_playback_id).toBeNull();
  });

  it('verifies Mux webhook signatures strictly, updates lesson lifecycle, rejects public-only assets, and deduplicates events', async () => {
    const db = createSeededDatabase();
    // Prepare Lesson 1 as waiting for upload
    db.lessons[0].mux_upload_id = 'mux-upload-live-99';
    db.lessons[0].mux_asset_id = null;
    db.lessons[0].mux_playback_id = null;
    db.lessons[0].video_status = 'waiting_upload';

    const nowMs = Date.parse('2026-12-23T12:00:00.000Z');
    const nowSec = Math.floor(nowMs / 1000);
    const factory = createMockSupabaseFactory(db, {});
    const app = createApp({
      supabaseFactory: factory,
      videoService: new VideoService(fetch, () => new Date(nowMs)),
    });
    const env = createTestEnv();

    const assetCreatedBody = JSON.stringify({
      id: 'evt-mux-001',
      type: 'video.upload.asset_created',
      data: {
        id: 'mux-upload-live-99',
        asset_id: 'mux-asset-live-99',
        passthrough: IDS.lesson1,
      },
    });

    // 1. Missing signature rejected (401)
    const noSig = await app.request(
      '/api/webhooks/mux',
      { method: 'POST', body: assetCreatedBody },
      env,
    );
    expect(noSig.status).toBe(401);

    // 2. Tampered signature rejected (401)
    const badSig = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': `t=${nowSec},v1=${'0'.repeat(64)}` },
        body: assetCreatedBody,
      },
      env,
    );
    expect(badSig.status).toBe(401);

    // 3. Stale timestamp (> 5 min) rejected (401)
    const staleSig = signMuxWebhook(assetCreatedBody, env.MUX_WEBHOOK_SECRET, nowSec - 600);
    const staleRes = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': staleSig },
        body: assetCreatedBody,
      },
      env,
    );
    expect(staleRes.status).toBe(401);

    // 4. Valid video.upload.asset_created marks lesson 'processing'
    const validSig1 = signMuxWebhook(assetCreatedBody, env.MUX_WEBHOOK_SECRET, nowSec);
    const res1 = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': validSig1 },
        body: assetCreatedBody,
      },
      env,
    );
    expect(res1.status).toBe(200);
    expect(db.lessons[0].mux_asset_id).toBe('mux-asset-live-99');
    expect(db.lessons[0].video_status).toBe('processing');

    // 5. Duplicate delivery of evt-mux-001 is cleanly deduplicated
    const dupRes = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': validSig1 },
        body: assetCreatedBody,
      },
      env,
    );
    expect(dupRes.status).toBe(200);
    const dupJson = (await dupRes.json()) as { data: { duplicate: boolean } };
    expect(dupJson.data.duplicate).toBe(true);
    expect(db.mux_webhook_events).toHaveLength(1);

    // 6. Valid video.asset.ready updates signed playback ID, duration, aspect ratio, and status='ready'
    const assetReadyBody = JSON.stringify({
      id: 'evt-mux-002',
      type: 'video.asset.ready',
      data: {
        id: 'mux-asset-live-99',
        passthrough: IDS.lesson1,
        duration: 428.7,
        aspect_ratio: '16:9',
        playback_ids: [{ id: 'signed-pb-id-99', policy: 'signed' }],
      },
    });
    const validSig2 = signMuxWebhook(assetReadyBody, env.MUX_WEBHOOK_SECRET, nowSec);
    const res2 = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': validSig2 },
        body: assetReadyBody,
      },
      env,
    );
    expect(res2.status).toBe(200);
    expect(db.lessons[0].video_status).toBe('ready');
    expect(db.lessons[0].mux_playback_id).toBe('signed-pb-id-99');
    expect(db.lessons[0].duration_seconds).toBe(429);

    // 7. Out-of-order video.upload.asset_created for the SAME already-ready asset does not downgrade status
    const lateAssetCreatedBody = JSON.stringify({
      id: 'evt-mux-002b',
      type: 'video.upload.asset_created',
      data: {
        id: 'mux-upload-live-99',
        asset_id: 'mux-asset-live-99',
        new_asset_settings: { passthrough: IDS.lesson1 },
      },
    });
    const lateSig = signMuxWebhook(lateAssetCreatedBody, env.MUX_WEBHOOK_SECRET, nowSec);
    const lateRes = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': lateSig },
        body: lateAssetCreatedBody,
      },
      env,
    );
    expect(lateRes.status).toBe(200);
    expect(db.lessons[0].video_status).toBe('ready');

    // 8. video.asset.errored records error state cleanly
    const assetErroredBody = JSON.stringify({
      id: 'evt-mux-003',
      type: 'video.asset.errored',
      data: {
        id: 'mux-asset-live-99',
        passthrough: IDS.lesson1,
        errors: { messages: ['Corrupted video container'] },
      },
    });
    const validSig3 = signMuxWebhook(assetErroredBody, env.MUX_WEBHOOK_SECRET, nowSec);
    const res3 = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': validSig3 },
        body: assetErroredBody,
      },
      env,
    );
    expect(res3.status).toBe(200);
    expect(db.lessons[0].video_status).toBe('errored');
    expect(db.lessons[0].video_error_message).toContain('Corrupted video container');

    // 9. video.upload.errored (with passthrough nested in new_asset_settings) records upload error
    db.lessons[1].mux_upload_id = 'mux-upload-err-2';
    db.lessons[1].video_status = 'waiting_upload';
    const uploadErroredBody = JSON.stringify({
      id: 'evt-mux-004',
      type: 'video.upload.errored',
      data: {
        id: 'mux-upload-err-2',
        new_asset_settings: { passthrough: IDS.lesson2 },
        error: { type: 'upload_error', message: 'Upload stream interrupted' },
      },
    });
    // Also verify multiple v1 signatures (secret rotation format)
    const rotatedSig = `t=${nowSec},v1=${'a'.repeat(64)},v1=${crypto
      .createHmac('sha256', env.MUX_WEBHOOK_SECRET)
      .update(`${nowSec}.${uploadErroredBody}`)
      .digest('hex')}`;
    const res4 = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': rotatedSig },
        body: uploadErroredBody,
      },
      env,
    );
    expect(res4.status).toBe(200);
    expect(db.lessons[1].video_status).toBe('errored');
    expect(db.lessons[1].video_error_message).toContain('Upload stream interrupted');

    // 10. video.asset.ready with ONLY a public playback ID is rejected and never saved as ready
    db.lessons[2].mux_asset_id = 'mux-asset-public-3';
    db.lessons[2].mux_playback_id = null;
    db.lessons[2].video_status = 'processing';
    const publicOnlyReadyBody = JSON.stringify({
      id: 'evt-mux-005',
      type: 'video.asset.ready',
      data: {
        id: 'mux-asset-public-3',
        passthrough: IDS.lesson3,
        playback_ids: [{ id: 'public-pb-id-forbidden', policy: 'public' }],
      },
    });
    const validSig5 = signMuxWebhook(publicOnlyReadyBody, env.MUX_WEBHOOK_SECRET, nowSec);
    const res5 = await app.request(
      '/api/webhooks/mux',
      {
        method: 'POST',
        headers: { 'Mux-Signature': validSig5 },
        body: publicOnlyReadyBody,
      },
      env,
    );
    expect(res5.status).toBe(200);
    expect(db.lessons[2].video_status).toBe('errored');
    expect(db.lessons[2].mux_playback_id).toBeNull();
  });

  it('signs valid RS256 Mux playback JWTs, supports token refresh, blocks locked/unenrolled students, and saves resume position', async () => {
    const db = createSeededDatabase();
    let nowMs = Date.parse('2026-12-23T14:00:00.000Z');
    const nowProvider = () => new Date(nowMs);

    const factory = createMockSupabaseFactory(db, {
      [STUDENT_TOKEN]: { id: IDS.student1, email: 'tendai@example.co.zw' },
      [UNENROLLED_TOKEN]: { id: IDS.student2, email: 'rudo@example.co.zw' },
    });
    const lessonService = new LessonService();
    const videoService = new VideoService(fetch, nowProvider);
    const telegramService = new TelegramService(fetch, nowProvider);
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
    const env = createTestEnv({ MUX_PLAYBACK_TOKEN_TTL_SECONDS: '300' });

    // 1. Unenrolled student denied playback
    const unenrolledRes = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers: { Authorization: `Bearer ${UNENROLLED_TOKEN}` } },
      env,
    );
    expect(unenrolledRes.status).toBe(403);

    // 2. Enrolled student denied playback for locked Lesson 2
    const lockedRes = await app.request(
      `/api/lessons/${IDS.lesson2}/playback`,
      { headers: { Authorization: `Bearer ${STUDENT_TOKEN}` } },
      env,
    );
    expect(lockedRes.status).toBe(403);

    // 3. Enrolled student receives cryptographically valid RS256 Mux JWTs for unlocked Lesson 1
    const playbackRes1 = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers: { Authorization: `Bearer ${STUDENT_TOKEN}` } },
      env,
    );
    expect(playbackRes1.status).toBe(200);
    const pb1 = (await playbackRes1.json()) as {
      data: {
        playback: {
          playback_id: string;
          playback_token: string;
          thumbnail_token: string;
          storyboard_token: string;
          refresh_after_seconds: number;
        };
      };
    };

    const [hB64, pB64, sB64] = pb1.data.playback.playback_token.split('.');
    const header = decodeJwtPart<{ alg: string; kid: string }>(hB64);
    const claims = decodeJwtPart<{ sub: string; aud: string; exp: number; kid: string }>(pB64);

    expect(header.alg).toBe('RS256');
    expect(header.kid).toBe(env.MUX_SIGNING_KEY_ID);
    expect(claims.sub).toBe('mux-signed-playback-1');
    expect(claims.aud).toBe('v');
    expect(claims.exp).toBe(Math.floor(nowMs / 1000) + 300);

    // Verify RS256 cryptographic signature against RSA public key
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${hB64}.${pB64}`);
    verifier.end();
    const isValidSig = verifier.verify(
      TEST_MUX_PUBLIC_KEY_PEM,
      Buffer.from(sB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64'),
    );
    expect(isValidSig).toBe(true);

    // 4. Token refresh after time passes produces a newer expiry without bypassing auth
    nowMs += 200_000;
    const playbackRes2 = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers: { Authorization: `Bearer ${STUDENT_TOKEN}` } },
      env,
    );
    const pb2 = (await playbackRes2.json()) as {
      data: { playback: { playback_token: string } };
    };
    const refreshedClaims = decodeJwtPart<{ exp: number }>(
      pb2.data.playback.playback_token.split('.')[1],
    );
    expect(refreshedClaims.exp).toBeGreaterThan(claims.exp);

    // 5. Start session, send heartbeat at position 42s, verify resume position is persisted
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
    const started = (await startRes.json()) as {
      data: { session_id: string; session_token: string };
    };

    nowMs += 25_000;
    const hbRes = await app.request(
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
          current_time_seconds: 42,
        }),
      },
      env,
    );
    expect(hbRes.status).toBe(200);
    const hbBody = (await hbRes.json()) as {
      data: { last_position_seconds: number; watched_seconds: number };
    };
    expect(hbBody.data.last_position_seconds).toBe(42);
    expect(hbBody.data.watched_seconds).toBe(25);

    // Re-fetching playback returns saved resume position
    const resumePbRes = await app.request(
      `/api/lessons/${IDS.lesson1}/playback`,
      { headers: { Authorization: `Bearer ${STUDENT_TOKEN}` } },
      env,
    );
    const resumePb = (await resumePbRes.json()) as {
      data: { last_position_seconds: number };
    };
    expect(resumePb.data.last_position_seconds).toBe(42);
  });
});
