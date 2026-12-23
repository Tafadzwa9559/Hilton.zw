import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../types/env';
import type { Profile } from '../types';
import type { InitializeSuperAdminInput } from '../validators/setup.validator';
import { AppError, unauthorized } from '../utils/errors';

export interface SuperAdminBootstrapResult {
  id: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  role: 'super_admin';
  created_at: string;
  next_step: string;
}

export interface SuperAdminSetupStatus {
  setup_enabled: boolean;
  super_admin_exists: boolean;
}

const MIN_SETUP_SECRET_LENGTH = 24;

export class BootstrapService {
  /**
   * Read-only status check used by the one-time setup page to verify whether
   * initialization is enabled and whether a Super Admin already exists.
   * Never returns secrets, user IDs, or email addresses.
   */
  async getSetupStatus(
    adminSupabase: SupabaseClient,
    env: Env,
  ): Promise<SuperAdminSetupStatus> {
    const configuredSecret = env.SUPER_ADMIN_SETUP_SECRET?.trim();
    const setupEnabled = Boolean(
      configuredSecret && configuredSecret.length >= MIN_SETUP_SECRET_LENGTH,
    );

    const { data: existingSuperAdmin, error: checkError } = await adminSupabase
      .from('profiles')
      .select('id')
      .eq('role', 'super_admin')
      .limit(1)
      .maybeSingle<{ id: string }>();

    if (checkError) {
      throw new AppError(
        'Failed to verify existing Super Admin status',
        'INTERNAL_ERROR',
        500,
        checkError.message,
      );
    }

    return {
      setup_enabled: setupEnabled,
      super_admin_exists: Boolean(existingSuperAdmin),
    };
  }
  /**
   * One-time server-side creation of the single Hilton.zw Super Admin account.
   *
   * Security controls:
   * 1. Disabled unless SUPER_ADMIN_SETUP_SECRET (>= 24 chars) is set as a Worker secret.
   * 2. Constant-time comparison against X-Setup-Secret request header.
   * 3. Aborts with 409 SUPER_ADMIN_ALREADY_EXISTS if any super_admin row already exists.
   * 4. Uses Supabase Auth Admin API (service role / secret key) to hash & store password.
   * 5. Protected at the database layer by partial unique index `profiles_single_super_admin_idx`.
   */
  async initializeSuperAdmin(
    adminSupabase: SupabaseClient,
    env: Env,
    providedSecret: string | undefined,
    input: InitializeSuperAdminInput,
  ): Promise<SuperAdminBootstrapResult> {
    const configuredSecret = env.SUPER_ADMIN_SETUP_SECRET?.trim();
    if (!configuredSecret || configuredSecret.length < MIN_SETUP_SECRET_LENGTH) {
      throw new AppError(
        'Super Admin setup endpoint is disabled. Configure SUPER_ADMIN_SETUP_SECRET (>= 24 characters) in Cloudflare Worker secrets for one-time initialization.',
        'SETUP_DISABLED',
        403,
      );
    }

    if (!providedSecret || !timingSafeEqual(providedSecret.trim(), configuredSecret)) {
      throw unauthorized('Invalid setup secret header');
    }

    // 1. Check whether a Super Admin already exists.
    const { data: existingSuperAdmin, error: checkError } = await adminSupabase
      .from('profiles')
      .select('id')
      .eq('role', 'super_admin')
      .limit(1)
      .maybeSingle<{ id: string }>();

    if (checkError) {
      throw new AppError(
        'Failed to verify existing Super Admin status',
        'INTERNAL_ERROR',
        500,
        checkError.message,
      );
    }

    if (existingSuperAdmin) {
      throw new AppError(
        'A Super Admin account already exists. One-time initialization cannot be repeated.',
        'SUPER_ADMIN_ALREADY_EXISTS',
        409,
      );
    }

    const cleanFullName = input.full_name.trim();
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanPhone =
      input.phone_number && input.phone_number.trim().length > 0
        ? input.phone_number.trim()
        : null;

    // 2. Create the authenticated Supabase user via privileged Admin Auth API.
    const { data: authCreated, error: createUserError } =
      await adminSupabase.auth.admin.createUser({
        email: cleanEmail,
        password: input.password,
        email_confirm: true,
        user_metadata: {
          full_name: cleanFullName,
          phone_number: cleanPhone,
        },
      });

    if (createUserError || !authCreated?.user) {
      const alreadyRegistered = /already been registered|already exists/i.test(
        createUserError?.message ?? '',
      );
      throw new AppError(
        alreadyRegistered
          ? 'An account with this email address already exists.'
          : 'Failed to create Super Admin authentication account',
        alreadyRegistered ? 'CONFLICT' : 'EXTERNAL_SERVICE_ERROR',
        alreadyRegistered ? 409 : 502,
        createUserError?.message,
      );
    }

    const createdUserId = authCreated.user.id;

    // 3. Upsert profile row as 'super_admin' (guarded by DB unique index).
    const { data: savedProfile, error: profileError } = await adminSupabase
      .from('profiles')
      .upsert(
        {
          id: createdUserId,
          full_name: cleanFullName,
          email: cleanEmail,
          phone_number: cleanPhone,
          role: 'super_admin',
        },
        { onConflict: 'id' },
      )
      .select('id, full_name, email, phone_number, role, created_at, updated_at')
      .single<Profile>();

    if (profileError || !savedProfile) {
      // Roll back newly created auth user so no orphan account remains.
      await adminSupabase.auth.admin.deleteUser(createdUserId).catch(() => undefined);

      if (profileError?.code === '23505') {
        throw new AppError(
          'A Super Admin account already exists. Duplicate creation blocked.',
          'SUPER_ADMIN_ALREADY_EXISTS',
          409,
        );
      }

      throw new AppError(
        'Failed to assign Super Admin profile role',
        'INTERNAL_ERROR',
        500,
        profileError?.message,
      );
    }

    return {
      id: savedProfile.id,
      full_name: savedProfile.full_name,
      email: savedProfile.email,
      phone_number: savedProfile.phone_number,
      role: 'super_admin',
      created_at: savedProfile.created_at,
      next_step:
        'Remove SUPER_ADMIN_SETUP_SECRET from Cloudflare Worker secrets (npx wrangler secret delete SUPER_ADMIN_SETUP_SECRET) to permanently disable this setup endpoint.',
    };
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
