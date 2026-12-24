import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../types/env';
import type { Enrollment, TelegramAccess } from '../types';
import { getTelegramInviteTtlHours, requireEnvValue } from '../config/env';
import { AppError, forbidden, notFound } from '../utils/errors';

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

interface TelegramChatInviteLink {
  invite_link: string;
  expire_date?: number;
  member_limit?: number;
  is_revoked?: boolean;
}

export interface TelegramWebhookUpdate {
  update_id: number;
  chat_member?: {
    chat: { id: number | string };
    date: number;
    invite_link?: {
      invite_link: string;
      name?: string;
    };
    old_chat_member?: {
      user: { id: number; username?: string; first_name?: string };
      status: string;
    };
    new_chat_member: {
      user: { id: number; username?: string; first_name?: string };
      status: string;
    };
  };
}

export class TelegramService {
  private readonly fetcher: typeof fetch;
  private readonly nowProvider: () => Date;

  constructor(
    fetcher?: typeof fetch,
    nowProvider: () => Date = () => new Date(),
  ) {
    this.fetcher = fetcher
      ? (input, init) => fetcher(input, init)
      : (input, init) => globalThis.fetch(input, init);
    this.nowProvider = nowProvider;
  }

  /**
   * Reads the student's own Telegram access status via their RLS-scoped client.
   */
  async getStudentAccessStatus(
    userSupabase: SupabaseClient,
    studentId: string,
    courseId: string,
  ): Promise<TelegramAccess | null> {
    const { data, error } = await userSupabase
      .from('telegram_access')
      .select(
        'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
      )
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .maybeSingle<TelegramAccess>();

    if (error) {
      throw new AppError(
        'Failed to fetch Telegram access status',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    return data ?? null;
  }

  /**
   * Verifies completed course eligibility and provisions a single-use, expiring
   * Telegram private channel invitation link idempotently.
   */
  async provisionAccessForCompletedStudent(
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    courseId: string,
  ): Promise<TelegramAccess> {
    // 1. Verify verified course completion.
    const { data: enrollment, error: enrollError } = await adminSupabase
      .from('enrollments')
      .select('id, student_id, course_id, status, enrolled_at, completed_at')
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .eq('status', 'completed')
      .maybeSingle<Enrollment>();

    if (enrollError) {
      throw new AppError(
        'Failed to verify course completion',
        'INTERNAL_ERROR',
        500,
        enrollError.message,
      );
    }

    if (!enrollment) {
      throw forbidden(
        'You must complete all required course lessons before requesting Telegram community access',
      );
    }

    // 2. Check existing Telegram access record for idempotency.
    const { data: existing, error: existingError } = await adminSupabase
      .from('telegram_access')
      .select(
        'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
      )
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .maybeSingle<TelegramAccess>();

    if (existingError) {
      throw new AppError(
        'Failed to check existing Telegram access',
        'INTERNAL_ERROR',
        500,
        existingError.message,
      );
    }

    const now = this.nowProvider();

    if (existing) {
      if (existing.invitation_status === 'revoked') {
        throw forbidden('Your Telegram community access has been revoked by an administrator');
      }

      if (existing.invitation_status === 'joined') {
        return existing;
      }

      if (
        existing.invitation_status === 'issued' &&
        existing.invitation_link &&
        existing.expires_at &&
        Date.parse(existing.expires_at) > now.getTime()
      ) {
        return existing;
      }
    }

    // 3. Generate a single-use expiring invite link via Telegram Bot API.
    const ttlHours = getTelegramInviteTtlHours(env);
    const expireUnix = Math.floor(now.getTime() / 1000) + ttlHours * 3600;
    const expiresAtIso = new Date(expireUnix * 1000).toISOString();
    const nowIso = now.toISOString();

    let inviteLink: string;
    try {
      inviteLink = await this.createSingleUseInviteLink(
        env,
        studentId,
        expireUnix,
      );
    } catch (err) {
      // Record failure state so course completion stays intact and can be retried.
      await adminSupabase.from('telegram_access').upsert(
        {
          student_id: studentId,
          course_id: courseId,
          invitation_status: 'failed',
        },
        { onConflict: 'student_id,course_id' },
      );
      throw err;
    }

    const { data: saved, error: saveError } = await adminSupabase
      .from('telegram_access')
      .upsert(
        {
          student_id: studentId,
          course_id: courseId,
          invitation_link: inviteLink,
          invitation_status: 'issued',
          granted_at: nowIso,
          expires_at: expiresAtIso,
          revoked_at: null,
        },
        { onConflict: 'student_id,course_id' },
      )
      .select(
        'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
      )
      .single<TelegramAccess>();

    if (saveError || !saved) {
      throw new AppError(
        'Failed to save Telegram invitation record',
        'INTERNAL_ERROR',
        500,
        saveError?.message,
      );
    }

    return saved;
  }

  /**
   * Revokes a student's Telegram invitation link (and removes member if joined).
   * Administrator-only operation.
   */
  async revokeStudentAccess(
    adminSupabase: SupabaseClient,
    env: Env,
    studentId: string,
    courseId: string,
  ): Promise<TelegramAccess> {
    const { data: record, error } = await adminSupabase
      .from('telegram_access')
      .select(
        'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
      )
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .maybeSingle<TelegramAccess>();

    if (error) {
      throw new AppError(
        'Failed to fetch Telegram access record',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    if (!record) {
      throw notFound('Telegram access record not found for student and course');
    }

    if (record.invitation_link && record.invitation_status === 'issued') {
      await this.revokeInviteLinkOnTelegram(env, record.invitation_link).catch(
        () => undefined,
      );
    }

    if (record.telegram_user_id && record.invitation_status === 'joined') {
      await this.removeMemberFromChannel(env, record.telegram_user_id).catch(
        () => undefined,
      );
    }

    const nowIso = this.nowProvider().toISOString();
    const { data: updated, error: updateError } = await adminSupabase
      .from('telegram_access')
      .update({
        invitation_status: 'revoked',
        revoked_at: nowIso,
      })
      .eq('id', record.id)
      .select(
        'id, student_id, course_id, telegram_user_id, invitation_link, invitation_status, granted_at, expires_at, joined_at, revoked_at, created_at',
      )
      .single<TelegramAccess>();

    if (updateError || !updated) {
      throw new AppError(
        'Failed to update revoked Telegram access status',
        'INTERNAL_ERROR',
        500,
        updateError?.message,
      );
    }

    return updated;
  }

  /**
   * Verifies Telegram's X-Telegram-Bot-Api-Secret-Token header and processes
   * chat_member join/leave events to track private channel membership.
   */
  async handleWebhookUpdate(
    adminSupabase: SupabaseClient,
    env: Env,
    secretHeader: string | undefined,
    update: TelegramWebhookUpdate,
  ): Promise<{ processed: boolean; action: string }> {
    const expectedSecret = requireEnvValue(env, 'TELEGRAM_WEBHOOK_SECRET');
    if (!secretHeader || !timingSafeEqualString(secretHeader, expectedSecret)) {
      throw new AppError(
        'Invalid Telegram webhook secret token',
        'INVALID_WEBHOOK_SECRET',
        401,
      );
    }

    const memberUpdate = update.chat_member;
    if (!memberUpdate) {
      return { processed: true, action: 'ignored_non_member_update' };
    }

    const configuredChannelId = requireEnvValue(env, 'TELEGRAM_CHANNEL_ID');
    if (String(memberUpdate.chat.id) !== configuredChannelId) {
      return { processed: true, action: 'ignored_other_chat' };
    }

    const newStatus = memberUpdate.new_chat_member.status;
    const telegramUserId = memberUpdate.new_chat_member.user.id;
    const inviteLink = memberUpdate.invite_link?.invite_link;

    if (
      (newStatus === 'member' || newStatus === 'administrator' || newStatus === 'creator') &&
      inviteLink
    ) {
      const joinedAtIso = this.nowProvider().toISOString();
      const { data, error } = await adminSupabase
        .from('telegram_access')
        .update({
          telegram_user_id: telegramUserId,
          invitation_status: 'joined',
          joined_at: joinedAtIso,
        })
        .eq('invitation_link', inviteLink)
        .eq('invitation_status', 'issued')
        .select('id')
        .maybeSingle<{ id: string }>();

      if (error) {
        throw new AppError(
          'Failed to record Telegram membership join',
          'INTERNAL_ERROR',
          500,
          error.message,
        );
      }

      return {
        processed: true,
        action: data ? 'membership_recorded' : 'invite_link_unmatched',
      };
    }

    if (newStatus === 'kicked' || newStatus === 'left') {
      const { error } = await adminSupabase
        .from('telegram_access')
        .update({
          invitation_status: newStatus === 'kicked' ? 'revoked' : 'expired',
          ...(newStatus === 'kicked'
            ? { revoked_at: this.nowProvider().toISOString() }
            : {}),
        })
        .eq('telegram_user_id', telegramUserId)
        .eq('invitation_status', 'joined');

      if (error) {
        throw new AppError(
          'Failed to update Telegram membership departure',
          'INTERNAL_ERROR',
          500,
          error.message,
        );
      }

      return { processed: true, action: `member_${newStatus}` };
    }

    return { processed: true, action: 'no_state_change' };
  }

  private async createSingleUseInviteLink(
    env: Env,
    studentId: string,
    expireUnix: number,
  ): Promise<string> {
    const botToken = requireEnvValue(env, 'TELEGRAM_BOT_TOKEN');
    const channelId = requireEnvValue(env, 'TELEGRAM_CHANNEL_ID');

    const response = await this.fetcher(
      `https://api.telegram.org/bot${botToken}/createChatInviteLink`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: channelId,
          name: `hilton-${studentId.slice(0, 8)}`,
          expire_date: expireUnix,
          member_limit: 1,
        }),
      },
    );

    const payload =
      (await response.json()) as TelegramApiResponse<TelegramChatInviteLink>;

    if (!response.ok || !payload.ok || !payload.result?.invite_link) {
      throw new AppError(
        'Failed to generate Telegram channel invitation link',
        'EXTERNAL_SERVICE_ERROR',
        502,
        payload.description,
      );
    }

    return payload.result.invite_link;
  }

  private async revokeInviteLinkOnTelegram(
    env: Env,
    inviteLink: string,
  ): Promise<void> {
    const botToken = requireEnvValue(env, 'TELEGRAM_BOT_TOKEN');
    const channelId = requireEnvValue(env, 'TELEGRAM_CHANNEL_ID');

    await this.fetcher(
      `https://api.telegram.org/bot${botToken}/revokeChatInviteLink`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: channelId,
          invite_link: inviteLink,
        }),
      },
    );
  }

  private async removeMemberFromChannel(
    env: Env,
    telegramUserId: number,
  ): Promise<void> {
    const botToken = requireEnvValue(env, 'TELEGRAM_BOT_TOKEN');
    const channelId = requireEnvValue(env, 'TELEGRAM_CHANNEL_ID');

    // Ban then unban removes a member from a private channel without permanent block.
    await this.fetcher(`https://api.telegram.org/bot${botToken}/banChatMember`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: channelId,
        user_id: telegramUserId,
      }),
    });

    await this.fetcher(`https://api.telegram.org/bot${botToken}/unbanChatMember`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: channelId,
        user_id: telegramUserId,
        only_if_banned: true,
      }),
    });
  }
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
