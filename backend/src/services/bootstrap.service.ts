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
   * In-isolate concurrency guard preventing simultaneous initialization requests
   * within the same Worker instance. Cross-isolate atomicity is enforced by the
   * PostgreSQL partial unique index `profiles_single_super_admin_idx` (SQLSTATE 23505)
   * with full auth-user rollback on conflict.
   */
  private initializationInFlight = false;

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
        'DATABASE_ERROR',
        500,
        {
          operation: 'setup.get_status',
          internalMessage: checkError.message,
        },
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
   * 3. In-process mutual exclusion + DB unique index (`profiles_single_super_admin_idx`)
   *    guarantee atomic single-Super-Admin creation even under concurrent requests.
   * 4. Aborts with 409 SUPER_ADMIN_ALREADY_EXISTS if any super_admin row already exists.
   * 5. Preserves existing user accounts and never overwrites existing roles.
   * 6. Uses Supabase Auth Admin API (service role / secret key) to hash & store password.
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

    if (this.initializationInFlight) {
      throw new AppError(
        'Super Admin initialization is already in progress. Concurrent initialization attempts are not permitted.',
        'SUPER_ADMIN_ALREADY_EXISTS',
        409,
      );
    }

    this.initializationInFlight = true;

    try {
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
          'DATABASE_ERROR',
          500,
          {
            operation: 'setup.check_existing_super_admin',
            internalMessage: checkError.message,
          },
        );
      }

      if (existingSuperAdmin) {
        throw new AppError(
          'Super Admin initialization has already been completed. One-time initialization cannot be repeated.',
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

      // 2. Ensure email does not collide with an existing profile so existing roles are preserved.
      const { data: existingEmailProfile } = await adminSupabase
        .from('profiles')
        .select('id')
        .eq('email', cleanEmail)
        .limit(1)
        .maybeSingle<{ id: string }>();

      if (existingEmailProfile) {
        throw new AppError(
          'An account with this email address already exists. Use a dedicated Super Admin email address.',
          'CONFLICT',
          409,
        );
      }

      // 3. Create the authenticated Supabase user via privileged Admin Auth API.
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
          {
            operation: 'setup.create_auth_user',
            internalMessage: createUserError?.message,
          },
        );
      }

      const createdUserId = authCreated.user.id;

      // 4. Upsert the newly created user's profile row as 'super_admin' with immediate
      //    'approved' + 'email_verified' status (initial Super Admin requires no prior approver).
      //    Cross-isolate concurrent requests are serialized/rejected atomically by
      //    PostgreSQL partial unique index `profiles_single_super_admin_idx` (23505).
      const nowIso = new Date().toISOString();
      const { data: savedProfile, error: profileError } = await adminSupabase
        .from('profiles')
        .upsert(
          {
            id: createdUserId,
            full_name: cleanFullName,
            email: cleanEmail,
            phone_number: cleanPhone,
            role: 'super_admin',
            account_status: 'approved',
            email_verified: true,
            email_verified_at: nowIso,
            approved_at: nowIso,
            status_updated_at: nowIso,
          },
          { onConflict: 'id' },
        )
        .select('*')
        .single<Profile>();

      if (profileError || !savedProfile) {
        // Roll back newly created auth user so no orphan account remains.
        await adminSupabase.auth.admin.deleteUser(createdUserId).catch(() => undefined);

        if (profileError?.code === '23505') {
          throw new AppError(
            'Super Admin initialization has already been completed. Duplicate creation blocked.',
            'SUPER_ADMIN_ALREADY_EXISTS',
            409,
          );
        }

        throw new AppError(
          'Failed to assign Super Admin profile role',
          'DATABASE_ERROR',
          500,
          {
            operation: 'setup.assign_super_admin_role',
            internalMessage: profileError?.message,
          },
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
    } finally {
      this.initializationInFlight = false;
    }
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
