import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../types/env';
import type {
  AuthorizedPlaybackInfo,
  Lesson,
  VideoProcessingStatus,
} from '../types';
import {
  getAllowedOrigins,
  getMuxPlaybackTokenTtlSeconds,
  requireEnvValue,
} from '../config/env';
import { AppError, badRequest, notFound, unauthorized } from '../utils/errors';

const MUX_API_BASE = 'https://api.mux.com/video/v1';
const WEBHOOK_TOLERANCE_SECONDS = 300; // 5 minutes replay window

export interface MuxDirectUploadRequest {
  lessonId: string;
  corsOrigin?: string;
}

export interface MuxDirectUploadResult {
  upload_id: string;
  upload_url: string;
  lesson_id: string;
  cors_origin: string;
  playback_policy: 'signed';
  video_status: VideoProcessingStatus;
}

export interface MuxAssetMetadata {
  asset_id: string;
  status: string;
  duration_seconds: number;
  aspect_ratio: string | null;
  signed_playback_id: string | null;
  error_messages: string[];
}

export interface MuxWebhookPayload {
  id?: string;
  type?: string;
  object?: {
    type?: string;
    id?: string;
  };
  data?: {
    id?: string;
    upload_id?: string;
    asset_id?: string;
    status?: string;
    duration?: number;
    aspect_ratio?: string;
    passthrough?: string;
    new_asset_settings?: {
      passthrough?: string;
      playback_policy?: string[];
    };
    playback_ids?: Array<{
      id: string;
      policy: 'signed' | 'public' | string;
    }>;
    errors?: {
      type?: string;
      messages?: string[];
    };
    error?: {
      type?: string;
      message?: string;
    };
  };
}

export interface MuxWebhookResult {
  processed: boolean;
  duplicate?: boolean;
  event_id?: string;
  event_type: string;
  lesson_id?: string | null;
  video_status?: VideoProcessingStatus;
}

interface MuxApiEnvelope<T> {
  data?: T;
  error?: {
    type?: string;
    messages?: string[];
  };
}

export class VideoService {
  private readonly fetcher: typeof fetch;
  private readonly nowProvider: () => Date;

  constructor(
    fetcher: typeof fetch = fetch,
    nowProvider: () => Date = () => new Date(),
  ) {
    this.fetcher = fetcher;
    this.nowProvider = nowProvider;
  }

  /**
   * Creates a Mux Direct Upload URL configured exclusively with a SIGNED
   * playback policy. Never creates public playback IDs for course content.
   */
  async createDirectUpload(
    env: Env,
    request: MuxDirectUploadRequest,
  ): Promise<MuxDirectUploadResult> {
    const authHeader = this.buildMuxAuthHeader(env);
    const allowedOrigins = getAllowedOrigins(env);
    const corsOrigin =
      request.corsOrigin && allowedOrigins.includes(request.corsOrigin)
        ? request.corsOrigin
        : (allowedOrigins[0] ?? 'http://localhost:5173');

    const response = await this.fetcher(`${MUX_API_BASE}/uploads`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        cors_origin: corsOrigin,
        timeout: 3600,
        new_asset_settings: {
          playback_policy: ['signed'],
          passthrough: request.lessonId,
          video_quality: 'basic',
        },
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as MuxApiEnvelope<{
      id?: string;
      url?: string;
      status?: string;
    }>;

    if (!response.ok || !payload.data?.id || !payload.data?.url) {
      throw new AppError(
        'Failed to create Mux direct upload URL',
        'EXTERNAL_SERVICE_ERROR',
        502,
        payload.error,
      );
    }

    return {
      upload_id: payload.data.id,
      upload_url: payload.data.url,
      lesson_id: request.lessonId,
      cors_origin: corsOrigin,
      playback_policy: 'signed',
      video_status: 'waiting_upload',
    };
  }

  /**
   * Retrieves a Mux asset's processing state and metadata.
   * Extracts ONLY signed playback IDs (never returns public playback IDs).
   */
  async getAssetMetadata(env: Env, assetId: string): Promise<MuxAssetMetadata> {
    const authHeader = this.buildMuxAuthHeader(env);

    const response = await this.fetcher(
      `${MUX_API_BASE}/assets/${encodeURIComponent(assetId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: authHeader,
        },
      },
    );

    if (response.status === 404) {
      throw notFound('Mux video asset not found');
    }

    const payload = (await response.json().catch(() => ({}))) as MuxApiEnvelope<{
      id: string;
      status?: string;
      duration?: number;
      aspect_ratio?: string;
      playback_ids?: Array<{ id: string; policy: string }>;
      errors?: { messages?: string[] };
    }>;

    if (!response.ok || !payload.data?.id) {
      throw new AppError(
        'Failed to retrieve Mux asset metadata',
        'EXTERNAL_SERVICE_ERROR',
        502,
        payload.error,
      );
    }

    const signedPlayback = (payload.data.playback_ids ?? []).find(
      (p) => p.policy === 'signed',
    );

    return {
      asset_id: payload.data.id,
      status: payload.data.status ?? 'preparing',
      duration_seconds: Math.max(0, Math.round(payload.data.duration ?? 0)),
      aspect_ratio: payload.data.aspect_ratio ?? null,
      signed_playback_id: signedPlayback?.id ?? null,
      error_messages: payload.data.errors?.messages ?? [],
    };
  }

  /**
   * Retrieves a Mux direct upload record (used to reconcile upload status if
   * webhook delivery was delayed or while polling from the admin console).
   */
  async getDirectUploadStatus(
    env: Env,
    uploadId: string,
  ): Promise<{ upload_id: string; status: string; asset_id: string | null }> {
    const authHeader = this.buildMuxAuthHeader(env);

    const response = await this.fetcher(
      `${MUX_API_BASE}/uploads/${encodeURIComponent(uploadId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: authHeader,
        },
      },
    );

    if (response.status === 404) {
      throw notFound('Mux direct upload not found');
    }

    const payload = (await response.json().catch(() => ({}))) as MuxApiEnvelope<{
      id: string;
      status?: string;
      asset_id?: string;
    }>;

    if (!response.ok || !payload.data?.id) {
      throw new AppError(
        'Failed to retrieve Mux upload status',
        'EXTERNAL_SERVICE_ERROR',
        502,
        payload.error,
      );
    }

    return {
      upload_id: payload.data.id,
      status: payload.data.status ?? 'waiting',
      asset_id: payload.data.asset_id ?? null,
    };
  }

  /**
   * Deletes a Mux video asset permanently (used when replacing or deleting videos).
   * Treats 404 as already deleted for safe idempotency.
   */
  async deleteAsset(env: Env, assetId: string): Promise<void> {
    if (!assetId.trim()) return;
    const authHeader = this.buildMuxAuthHeader(env);

    const response = await this.fetcher(
      `${MUX_API_BASE}/assets/${encodeURIComponent(assetId.trim())}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: authHeader,
        },
      },
    );

    if (response.status === 404 || response.status === 204 || response.ok) {
      return;
    }

    const payload = (await response.json().catch(() => ({}))) as MuxApiEnvelope<unknown>;
    throw new AppError(
      'Failed to delete Mux video asset',
      'EXTERNAL_SERVICE_ERROR',
      502,
      payload.error,
    );
  }

  /**
   * Cancels an in-progress Mux direct upload (best effort).
   */
  async cancelDirectUpload(env: Env, uploadId: string): Promise<void> {
    if (!uploadId.trim()) return;
    const authHeader = this.buildMuxAuthHeader(env);

    const response = await this.fetcher(
      `${MUX_API_BASE}/uploads/${encodeURIComponent(uploadId.trim())}/cancel`,
      {
        method: 'PUT',
        headers: {
          Authorization: authHeader,
        },
      },
    );

    if (response.status === 404 || response.status === 400 || response.ok) {
      return;
    }

    throw new AppError(
      'Failed to cancel Mux direct upload',
      'EXTERNAL_SERVICE_ERROR',
      502,
    );
  }

  /**
   * Generates short-lived RS256 signed Mux playback, thumbnail, and storyboard
   * JWTs for an authorized viewer. Strictly requires the video to be 'ready'
   * and have a signed Mux playback ID.
   */
  async generateAuthorizedPlayback(
    env: Env,
    lesson: Lesson,
    _viewerId: string,
  ): Promise<AuthorizedPlaybackInfo> {
    if (lesson.video_status !== 'ready' || !lesson.mux_playback_id?.trim()) {
      const reason =
        lesson.video_status === 'processing' || lesson.video_status === 'uploading'
          ? 'This lesson video is still processing in Mux. Please check back shortly.'
          : lesson.video_status === 'errored'
            ? 'This lesson video failed processing. Please contact an administrator.'
            : 'This lesson does not have a ready video yet.';
      throw badRequest(reason);
    }

    const playbackId = lesson.mux_playback_id.trim();
    const signingKeyId = requireEnvValue(env, 'MUX_SIGNING_KEY_ID');
    const privateKeyRaw = requireEnvValue(env, 'MUX_SIGNING_PRIVATE_KEY');

    const ttlSeconds = getMuxPlaybackTokenTtlSeconds(env);
    const nowSeconds = Math.floor(this.nowProvider().getTime() / 1000);
    const exp = nowSeconds + ttlSeconds;
    const expiresAtIso = new Date(exp * 1000).toISOString();
    // Refresh proactively at ~75% of TTL (minimum 30s) so long videos never interrupt.
    const refreshAfterSeconds = Math.max(30, Math.floor(ttlSeconds * 0.75));

    const cryptoKey = await importRsaPrivateKey(privateKeyRaw);

    const [playbackToken, thumbnailToken, storyboardToken] = await Promise.all([
      signMuxJwt(cryptoKey, signingKeyId, playbackId, 'v', exp),
      signMuxJwt(cryptoKey, signingKeyId, playbackId, 't', exp),
      signMuxJwt(cryptoKey, signingKeyId, playbackId, 's', exp),
    ]);

    return {
      provider: 'mux',
      playback_id: playbackId,
      signed: true,
      playback_token: playbackToken,
      thumbnail_token: thumbnailToken,
      storyboard_token: storyboardToken,
      hls_url: `https://stream.mux.com/${playbackId}.m3u8?token=${encodeURIComponent(playbackToken)}`,
      thumbnail_url: `https://image.mux.com/${playbackId}/thumbnail.jpg?token=${encodeURIComponent(thumbnailToken)}`,
      aspect_ratio: lesson.video_aspect_ratio ?? '16:9',
      expires_at: expiresAtIso,
      refresh_after_seconds: refreshAfterSeconds,
    };
  }

  /**
   * Verifies Mux webhook HMAC-SHA256 signature (`Mux-Signature: t=...,v1=...`)
   * with replay protection and constant-time comparison.
   */
  async verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string | undefined,
    webhookSecret: string,
  ): Promise<void> {
    if (!signatureHeader || signatureHeader.trim().length === 0) {
      console.warn('[Mux Webhook] Rejected request: missing Mux-Signature header');
      throw unauthorized('Missing Mux-Signature header');
    }

    const parts = signatureHeader.split(',').map((p) => p.trim());
    let timestampStr: string | null = null;
    const v1Signatures: string[] = [];

    for (const part of parts) {
      const eqIdx = part.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = part.slice(0, eqIdx).trim();
      const val = part.slice(eqIdx + 1).trim();
      if (key === 't') {
        timestampStr = val;
      } else if (key === 'v1' && val.length > 0) {
        v1Signatures.push(val.toLowerCase());
      }
    }

    if (!timestampStr || v1Signatures.length === 0) {
      console.warn('[Mux Webhook] Rejected request: malformed Mux-Signature header');
      throw unauthorized('Malformed Mux-Signature header');
    }

    const timestampSeconds = Number(timestampStr);
    if (!Number.isFinite(timestampSeconds)) {
      console.warn('[Mux Webhook] Rejected request: invalid timestamp');
      throw unauthorized('Invalid Mux webhook timestamp');
    }

    const nowSeconds = Math.floor(this.nowProvider().getTime() / 1000);
    if (Math.abs(nowSeconds - timestampSeconds) > WEBHOOK_TOLERANCE_SECONDS) {
      console.warn('[Mux Webhook] Rejected request: timestamp outside tolerance window');
      throw unauthorized('Mux webhook signature timestamp outside tolerance window');
    }

    const signedPayload = `${timestampStr}.${rawBody}`;
    const expectedSig = await hmacSha256Hex(webhookSecret, signedPayload);

    const matched = v1Signatures.some((sig) =>
      timingSafeEqualHex(sig, expectedSig),
    );
    if (!matched) {
      console.warn('[Mux Webhook] Rejected request: invalid HMAC-SHA256 signature');
      throw unauthorized('Invalid Mux webhook signature');
    }
  }

  /**
   * Processes verified Mux webhook events idempotently and updates public.lessons.
   * Handles:
   *  - video.upload.asset_created
   *  - video.asset.ready
   *  - video.asset.errored
   *  - video.upload.errored
   *  - video.upload.cancelled
   */
  async handleMuxWebhook(
    adminSupabase: SupabaseClient,
    env: Env,
    rawBody: string,
    signatureHeader: string | undefined,
  ): Promise<MuxWebhookResult> {
    const webhookSecret = requireEnvValue(env, 'MUX_WEBHOOK_SECRET');
    await this.verifyWebhookSignature(rawBody, signatureHeader, webhookSecret);

    let payload: MuxWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as MuxWebhookPayload;
    } catch {
      console.warn('[Mux Webhook] Rejected verified payload: invalid JSON body');
      throw badRequest('Mux webhook body must be valid JSON');
    }

    const eventType = payload.type?.trim() ?? 'unknown';
    const eventId = payload.id?.trim();

    // Idempotency guard: ignore duplicate event deliveries cleanly.
    if (eventId) {
      const { data: existingEvent, error: lookupError } = await adminSupabase
        .from('mux_webhook_events')
        .select('event_id')
        .eq('event_id', eventId)
        .maybeSingle<{ event_id: string }>();

      if (lookupError) {
        console.error('[Mux Webhook] Idempotency lookup failed:', lookupError.message);
        throw new AppError(
          'Failed to check webhook idempotency state',
          'INTERNAL_ERROR',
          500,
        );
      }

      if (existingEvent) {
        console.info(
          `[Mux Webhook] Skipping duplicate event id=${eventId} type=${eventType}`,
        );
        return {
          processed: false,
          duplicate: true,
          event_id: eventId,
          event_type: eventType,
        };
      }
    }

    const data = payload.data ?? {};
    const muxUploadId =
      eventType.startsWith('video.upload.')
        ? (data.id ?? payload.object?.id ?? null)
        : (data.upload_id ?? null);
    const muxAssetId =
      eventType.startsWith('video.asset.')
        ? (data.id ?? payload.object?.id ?? null)
        : (data.asset_id ?? null);
    const rawPassthrough = data.passthrough ?? data.new_asset_settings?.passthrough;
    const passthroughLessonId = isUuid(rawPassthrough) ? rawPassthrough : null;

    // Resolve target lesson by passthrough lesson ID, mux_asset_id, or mux_upload_id.
    const lesson = await this.findLessonForWebhook(adminSupabase, {
      lessonId: passthroughLessonId,
      muxAssetId,
      muxUploadId,
    });

    let updatedStatus: VideoProcessingStatus | undefined;

    if (!lesson) {
      console.warn(
        `[Mux Webhook] No matching lesson found for event=${eventId ?? 'none'} type=${eventType}`,
      );
    } else {
      let updateError: { message: string } | null = null;

      if (eventType === 'video.upload.asset_created') {
        // Guard against out-of-order delivery downgrading an already-ready same asset.
        const isSameReadyAsset =
          lesson.video_status === 'ready' &&
          Boolean(muxAssetId) &&
          lesson.mux_asset_id === muxAssetId;

        if (isSameReadyAsset) {
          updatedStatus = 'ready';
        } else {
          updatedStatus = 'processing';
          const res = await adminSupabase
            .from('lessons')
            .update({
              mux_upload_id: muxUploadId ?? lesson.mux_upload_id,
              mux_asset_id: muxAssetId ?? lesson.mux_asset_id,
              video_id: muxAssetId ?? lesson.video_id,
              video_status: 'processing',
              video_error_message: null,
            })
            .eq('id', lesson.id);
          updateError = res.error;
        }
      } else if (eventType === 'video.asset.ready') {
        const signedPlayback = (data.playback_ids ?? []).find(
          (p) => p.policy === 'signed',
        );

        if (!signedPlayback?.id) {
          updatedStatus = 'errored';
          const res = await adminSupabase
            .from('lessons')
            .update({
              mux_asset_id: muxAssetId ?? lesson.mux_asset_id,
              mux_playback_id: null,
              video_status: 'errored',
              video_error_message:
                'Mux asset ready event missing a signed playback ID. Public playback IDs are not permitted.',
            })
            .eq('id', lesson.id);
          updateError = res.error;
        } else {
          updatedStatus = 'ready';
          const durationSeconds =
            typeof data.duration === 'number' && data.duration > 0
              ? Math.max(1, Math.round(data.duration))
              : lesson.duration_seconds;

          const res = await adminSupabase
            .from('lessons')
            .update({
              mux_asset_id: muxAssetId ?? lesson.mux_asset_id,
              mux_playback_id: signedPlayback.id,
              video_id: muxAssetId ?? signedPlayback.id,
              duration_seconds: durationSeconds,
              video_aspect_ratio: data.aspect_ratio ?? lesson.video_aspect_ratio,
              video_status: 'ready',
              video_error_message: null,
            })
            .eq('id', lesson.id);
          updateError = res.error;
        }
      } else if (
        eventType === 'video.asset.errored' ||
        eventType === 'video.upload.errored'
      ) {
        updatedStatus = 'errored';
        const errorDetails =
          data.errors?.messages?.join('; ') ||
          data.error?.message ||
          data.error?.type ||
          'Mux reported a video processing error.';

        const res = await adminSupabase
          .from('lessons')
          .update({
            mux_upload_id: muxUploadId ?? lesson.mux_upload_id,
            mux_asset_id: muxAssetId ?? lesson.mux_asset_id,
            video_status: 'errored',
            video_error_message: errorDetails,
          })
          .eq('id', lesson.id);
        updateError = res.error;
      } else if (eventType === 'video.upload.cancelled') {
        // Only reset if the lesson does not already have a ready video.
        if (lesson.video_status !== 'ready') {
          updatedStatus = 'none';
          const res = await adminSupabase
            .from('lessons')
            .update({
              mux_upload_id: null,
              video_status: 'none',
              video_error_message: null,
            })
            .eq('id', lesson.id);
          updateError = res.error;
        }
      }

      if (updateError) {
        console.error(
          `[Mux Webhook] Failed updating lesson=${lesson.id} for event=${eventType}:`,
          updateError.message,
        );
        throw new AppError(
          'Failed to update lesson video status from Mux webhook',
          'INTERNAL_ERROR',
          500,
        );
      }
    }

    if (eventId) {
      const { error: recordError } = await adminSupabase
        .from('mux_webhook_events')
        .upsert(
          {
            event_id: eventId,
            event_type: eventType,
            mux_asset_id: muxAssetId,
            mux_upload_id: muxUploadId,
            lesson_id: lesson?.id ?? null,
          },
          { onConflict: 'event_id', ignoreDuplicates: true },
        );

      if (recordError) {
        console.error(
          `[Mux Webhook] Failed recording idempotency event=${eventId}:`,
          recordError.message,
        );
        throw new AppError(
          'Failed to record processed Mux webhook event',
          'INTERNAL_ERROR',
          500,
        );
      }
    }

    console.info(
      `[Mux Webhook] Processed event=${eventId ?? 'none'} type=${eventType} lesson=${lesson?.id ?? 'unmatched'} status=${updatedStatus ?? 'unchanged'}`,
    );

    return {
      processed: true,
      event_id: eventId,
      event_type: eventType,
      lesson_id: lesson?.id ?? null,
      video_status: updatedStatus,
    };
  }

  /**
   * Synchronizes a lesson's Mux upload/asset status directly via the Mux API.
   * Useful in local dev (when webhooks cannot reach localhost) and for manual refresh.
   */
  async syncLessonVideoStatus(
    adminSupabase: SupabaseClient,
    env: Env,
    lesson: Lesson,
  ): Promise<Lesson> {
    let assetId = lesson.mux_asset_id;

    if (!assetId && lesson.mux_upload_id) {
      const upload = await this.getDirectUploadStatus(env, lesson.mux_upload_id);
      if (upload.asset_id) {
        assetId = upload.asset_id;
        await adminSupabase
          .from('lessons')
          .update({
            mux_asset_id: assetId,
            video_id: assetId,
            video_status: 'processing',
          })
          .eq('id', lesson.id);
      } else if (upload.status === 'errored') {
        const { data } = await adminSupabase
          .from('lessons')
          .update({
            video_status: 'errored',
            video_error_message: 'Mux direct upload failed.',
          })
          .eq('id', lesson.id)
          .select('*')
          .single<Lesson>();
        return data ?? lesson;
      } else if (upload.status === 'cancelled' || upload.status === 'timed_out') {
        const { data } = await adminSupabase
          .from('lessons')
          .update({
            mux_upload_id: null,
            video_status: 'none',
            video_error_message:
              upload.status === 'timed_out' ? 'Upload timed out before completion.' : null,
          })
          .eq('id', lesson.id)
          .select('*')
          .single<Lesson>();
        return data ?? lesson;
      }
    }

    if (!assetId) {
      return lesson;
    }

    const asset = await this.getAssetMetadata(env, assetId);

    if (asset.status === 'ready' && asset.signed_playback_id) {
      const durationSeconds =
        asset.duration_seconds > 0 ? asset.duration_seconds : lesson.duration_seconds;

      const { data } = await adminSupabase
        .from('lessons')
        .update({
          mux_asset_id: asset.asset_id,
          mux_playback_id: asset.signed_playback_id,
          video_id: asset.asset_id,
          duration_seconds: durationSeconds,
          video_aspect_ratio: asset.aspect_ratio ?? lesson.video_aspect_ratio,
          video_status: 'ready',
          video_error_message: null,
        })
        .eq('id', lesson.id)
        .select('*')
        .single<Lesson>();

      return data ?? lesson;
    }

    if (asset.status === 'errored') {
      const { data } = await adminSupabase
        .from('lessons')
        .update({
          mux_asset_id: asset.asset_id,
          video_status: 'errored',
          video_error_message:
            asset.error_messages.join('; ') || 'Mux asset processing failed.',
        })
        .eq('id', lesson.id)
        .select('*')
        .single<Lesson>();

      return data ?? lesson;
    }

    const { data } = await adminSupabase
      .from('lessons')
      .update({
        mux_asset_id: asset.asset_id,
        video_status: 'processing',
      })
      .eq('id', lesson.id)
      .select('*')
      .single<Lesson>();

    return data ?? lesson;
  }

  private async findLessonForWebhook(
    adminSupabase: SupabaseClient,
    lookup: {
      lessonId: string | null;
      muxAssetId: string | null;
      muxUploadId: string | null;
    },
  ): Promise<Lesson | null> {
    if (lookup.lessonId) {
      const { data } = await adminSupabase
        .from('lessons')
        .select('*')
        .eq('id', lookup.lessonId)
        .maybeSingle<Lesson>();
      if (data) return data;
    }

    if (lookup.muxAssetId) {
      const { data } = await adminSupabase
        .from('lessons')
        .select('*')
        .eq('mux_asset_id', lookup.muxAssetId)
        .maybeSingle<Lesson>();
      if (data) return data;
    }

    if (lookup.muxUploadId) {
      const { data } = await adminSupabase
        .from('lessons')
        .select('*')
        .eq('mux_upload_id', lookup.muxUploadId)
        .maybeSingle<Lesson>();
      if (data) return data;
    }

    return null;
  }

  private buildMuxAuthHeader(env: Env): string {
    const tokenId = requireEnvValue(env, 'MUX_TOKEN_ID');
    const tokenSecret = requireEnvValue(env, 'MUX_TOKEN_SECRET');
    return `Basic ${btoa(`${tokenId}:${tokenSecret}`)}`;
  }
}

// ---------------------------------------------------------------------------
// Mux RS256 JWT Signing & PKCS#1/PKCS#8 RSA Key Import (Web Crypto native)
// ---------------------------------------------------------------------------

async function signMuxJwt(
  cryptoKey: CryptoKey,
  keyId: string,
  playbackId: string,
  audience: 'v' | 't' | 's',
  expUnix: number,
): Promise<string> {
  const header = base64UrlEncodeJson({
    alg: 'RS256',
    typ: 'JWT',
    kid: keyId,
  });
  const payload = base64UrlEncodeJson({
    sub: playbackId,
    aud: audience,
    exp: expUnix,
    kid: keyId,
  });
  const signingInput = `${header}.${payload}`;

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput),
  );

  return `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(signature))}`;
}

/**
 * Imports a Mux RSA private signing key into Web Crypto.
 * Supports:
 *  - Base64-encoded PEM (Mux Dashboard default format)
 *  - Raw PEM (`BEGIN PRIVATE KEY` PKCS#8 or `BEGIN RSA PRIVATE KEY` PKCS#1)
 *  - Raw Base64 DER bytes (PKCS#8)
 */
async function importRsaPrivateKey(rawKey: string): Promise<CryptoKey> {
  let pemOrBase64 = rawKey.trim().replace(/\\n/g, '\n');

  // Mux Dashboard exports base64(PEM). Unwrap once if decoded text is PEM.
  if (!pemOrBase64.includes('-----BEGIN')) {
    try {
      const decoded = atob(pemOrBase64.replace(/\s+/g, ''));
      if (decoded.includes('-----BEGIN')) {
        pemOrBase64 = decoded;
      }
    } catch {
      // Fall through to standard DER decode.
    }
  }

  const isPkcs1 = pemOrBase64.includes('BEGIN RSA PRIVATE KEY');
  const cleanedBase64 = pemOrBase64
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, '')
    .replace(/-----END [A-Z0-9 ]+-----/g, '')
    .replace(/\s+/g, '');

  const derBytes = base64ToUint8Array(cleanedBase64);
  const pkcs8Bytes = isPkcs1 ? wrapPkcs1InPkcs8(derBytes) : derBytes;

  return crypto.subtle.importKey(
    'pkcs8',
    pkcs8Bytes.buffer as ArrayBuffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

/**
 * Wraps an ASN.1 PKCS#1 RSAPrivateKey DER buffer in a PKCS#8 PrivateKeyInfo envelope
 * so Web Crypto (`importKey('pkcs8', ...)`) accepts Mux's default RSA private keys.
 */
function wrapPkcs1InPkcs8(pkcs1: Uint8Array): Uint8Array {
  // INTEGER 0 (version)
  const version = new Uint8Array([0x02, 0x01, 0x00]);
  // SEQUENCE { OID 1.2.840.113549.1.1.1 (rsaEncryption), NULL }
  const algorithmId = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01,
    0x01, 0x05, 0x00,
  ]);
  const octetString = concatBytes(
    new Uint8Array([0x04]),
    encodeAsn1Length(pkcs1.length),
    pkcs1,
  );
  const body = concatBytes(version, algorithmId, octetString);
  return concatBytes(new Uint8Array([0x30]), encodeAsn1Length(body.length), body);
}

function encodeAsn1Length(length: number): Uint8Array {
  if (length < 0x80) {
    return new Uint8Array([length]);
  }
  const bytes: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>= 8;
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlEncodeJson(obj: Record<string, unknown>): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(obj)));
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(message),
  );
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isUuid(value: string | undefined): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      ),
  );
}
