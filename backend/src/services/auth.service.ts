import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthenticatedUser, Profile } from '../types';
import { AppError, forbidden, notFound, unauthorized } from '../utils/errors';

export interface UpdateProfileInput {
  full_name?: string;
  phone_number?: string | null;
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

    const { data: profile, error: profileError } = await userSupabase
      .from('profiles')
      .select('id, full_name, email, phone_number, role, created_at, updated_at')
      .eq('id', user.id)
      .single<Profile>();

    if (profileError || !profile) {
      throw forbidden('User profile not found or inaccessible');
    }

    if (
      profile.role !== 'student' &&
      profile.role !== 'admin' &&
      profile.role !== 'super_admin'
    ) {
      throw forbidden('Account has an unrecognised role');
    }

    return {
      id: user.id,
      email: profile.email || user.email || '',
      role: profile.role,
      profile,
    };
  }

  /**
   * Updates only permitted student profile fields using the user-scoped client.
   * Role, email, and id cannot be altered through this method.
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
      .select('id, full_name, email, phone_number, role, created_at, updated_at')
      .single<Profile>();

    if (error) {
      throw new AppError(
        'Failed to update profile',
        'INTERNAL_ERROR',
        500,
        error.message,
      );
    }

    if (!data) {
      throw notFound('Profile not found');
    }

    return data;
  }
}
