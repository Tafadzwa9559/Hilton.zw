import { Hono } from 'hono';
import type { AppBindings } from '../types/env';
import type { SupabaseClientFactory } from '../config/supabase';
import {
  TelegramService,
  type TelegramWebhookUpdate,
} from '../services/telegram.service';
import { VideoService } from '../services/video.service';
import { badRequest } from '../utils/errors';
import { ok } from '../utils/response';

export function createWebhookRoutes(
  supabaseFactory: SupabaseClientFactory,
  telegramService: TelegramService = new TelegramService(),
  videoService: VideoService = new VideoService(),
) {
  const router = new Hono<AppBindings>();

  router.post('/telegram', async (c) => {
    const secretHeader = c.req.header('X-Telegram-Bot-Api-Secret-Token');
    const payload = await c.req.json<TelegramWebhookUpdate>().catch(() => {
      throw badRequest('Webhook payload must be valid JSON');
    });

    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await telegramService.handleWebhookUpdate(
      adminSupabase,
      c.env,
      secretHeader,
      payload,
    );

    return ok(c, result, 'Telegram webhook processed');
  });

  /**
   * Verified Mux webhook listener.
   * Uses raw body + Mux-Signature HMAC-SHA256 verification against MUX_WEBHOOK_SECRET.
   */
  router.post('/mux', async (c) => {
    const signatureHeader =
      c.req.header('Mux-Signature') ?? c.req.header('mux-signature');
    const rawBody = await c.req.text();
    const adminSupabase = supabaseFactory.createAdminClient(c.env);

    const result = await videoService.handleMuxWebhook(
      adminSupabase,
      c.env,
      rawBody,
      signatureHeader,
    );

    return ok(c, result, 'Mux webhook processed');
  });

  return router;
}
