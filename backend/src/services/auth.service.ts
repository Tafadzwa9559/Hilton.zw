import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountStatus, AuthenticatedUser, Profile } from '../types';
import { AppError, forbidden, notFound, unauthorized } from '../utils/errors';

export interface UpdateProfileInput {
  full_name?: string;
  phone_number?: string | null;
}

const VALID_ACCOUNT_STATUSES = new Set<AccountStatus>([
  'pending_verification',
  'pending_approval',
  'approved',
  'rejected',
  'suspended',
  'deleted',
]);

export function resolveAccountStatus(
  rawStatus: unknown,
  emailVerified: boolean,
): AccountStatus {
  if (
    typeof rawStatus === 'string' &&
    VALID_ACCOUNT_STATUSES.has(rawStatus as AccountStatus)
  ) {
    // If Supabase Auth confirms email is now verified while profile still says
    // pending_verification, treat as pending_approval (never auto-approve).
    if (rawStatus === 'pending_verification' && emailVerified) {
      return 'pending_approval';
    }
    return rawStatus as AccountStatus;
  }

  // Backward-compatible fallback for rows created prior to migration 202612240001
  return emailVerified ? 'approved' : 'pending_verification';
}

export class AuthService {
  /**
   * Validates a Supabase access token, resolves the authenticated auth user,
   * and fetches the corresponding profile using the user-scoped client so RLS applies.
   */
  async authenticate(
    userSupabase: SupabaseClient,
    accessToken: string,
  ): Promise<AuthenticatedUser> {
    const { data: userData, error: authError } = await userSupabase.auth.getUser(
      accessToken,
    );

    if (authError || !userData?.user) {
      throw unauthorized('Invalid or expired access token');
    }

    const user = userData.user;

    const { data: rawProfile, error: profileError } = await userSupabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single<Profile>();

    if (profileError || !rawProfile) {
      throw forbidden('User profile not found or inaccessible');
    }

    if (
      rawProfile.role !== 'student' &&
      rawProfile.role !== 'admin' &&
      rawProfile.role !== 'super_admin'
    ) {
      throw forbidden('Account has an unrecognised role');
    }

    const authConfirmedAt =
      (user as { email_confirmed_at?: string | null }).email_confirmed_at ?? null;
    const emailVerified =
      typeof rawProfile.email_verified === 'boolean'
        ? rawProfile.email_verified || Boolean(authConfirmedAt)
        : rawProfile.account_status === undefined
          ? true
          : Boolean(authConfirmedAt);

    const accountStatus = resolveAccountStatus(
      rawProfile.account_status,
      emailVerified,
    );

    const profile: Profile = {
      ...rawProfile,
      email: rawProfile.email || user.email || '',
      account_status: accountStatus,
      email_verified: emailVerified,
      email_verified_at: rawProfile.email_verified_at ?? authConfirmedAt,
    };

    return {
      id: user.id,
      email: profile.email,
      role: profile.role,
      accountStatus,
      emailVerified,
      profile,
    };
  }

  /**
   * Updates only permitted student profile fields using the user-scoped client.
   * Role, email, id, and approval status cannot be altered through this method.
   */
  async updateOwnProfile(
    userSupabase: SupabaseClient,
    userId: string,
    input: UpdateProfileInput,
  ): Promise<Profile> {
    const updates: Record<string, unknown> = {};

    if (input.full_name !== undefined) {
      updates.full_name = input.full_name.trim();
    }
    if (input.phone_number !== undefined) {
      updates.phone_number =
        input.phone_number === null ? null : input.phone_number.trim() || null;
    }

    const { data, error } = await userSupabase
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('*')
      .single<Profile>();

    if (error) {
      throw new AppError(
        'Failed to update profile',
        'DATABASE_ERROR',
        500,
        {
          operation: 'db.profiles.update_own',
          internalMessage: error.message,
        },
      );
    }

    if (!data) {
      throw notFound('Profile not found');
    }

    return data;
  }
}
