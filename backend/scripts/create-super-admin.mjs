#!/usr/bin/env node
/**
 * Hilton.zw — One-Time Server-Side Super Admin CLI Initializer
 *
 * Uses SUPABASE_URL and SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY)
 * from environment variables or backend/.dev.vars.
 *
 * Enforces:
 * - Only ONE super_admin account can ever be created.
 * - Password strength validation (>= 12 chars, upper, lower, digit, symbol).
 * - Uses Supabase Auth Admin API (never exposes secret keys to the frontend).
 *
 * Usage:
 *   cd backend
 *   SUPER_ADMIN_EMAIL="admin@hilton.zw" \
 *   SUPER_ADMIN_NAME="Hilton Super Admin" \
 *   SUPER_ADMIN_PASSWORD="StrongPassword123!" \
 *   npm run setup:super-admin
 */

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadDevVarsIfPresent() {
  const devVarsPath = path.resolve(process.cwd(), '.dev.vars');
  if (!fs.existsSync(devVarsPath)) return;
  const content = fs.readFileSync(devVarsPath, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function validatePassword(password) {
  if (!password || password.length < 12) {
    return 'Password must be at least 12 characters long.';
  }
  if (!/[A-Z]/.test(password)) return 'Password must contain an uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain a lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain a number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must contain a special character.';
  return null;
}

async function main() {
  loadDevVarsIfPresent();

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const secretKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !secretKey) {
    console.error(
      'ERROR: Missing SUPABASE_URL or SUPABASE_SECRET_KEY (set in environment or backend/.dev.vars).',
    );
    process.exit(1);
  }

  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const fullName = process.env.SUPER_ADMIN_NAME?.trim();
  const phoneNumber = process.env.SUPER_ADMIN_PHONE?.trim() || null;
  const password = process.env.SUPER_ADMIN_PASSWORD ?? '';

  if (!email || !fullName) {
    console.error(
      'ERROR: Set SUPER_ADMIN_EMAIL, SUPER_ADMIN_NAME, and SUPER_ADMIN_PASSWORD environment variables.',
    );
    process.exit(1);
  }

  const passwordError = validatePassword(password);
  if (passwordError) {
    console.error(`ERROR: ${passwordError}`);
    process.exit(1);
  }

  const adminSupabase = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Check whether a Super Admin already exists.
  const { data: existing, error: checkError } = await adminSupabase
    .from('profiles')
    .select('id, email')
    .eq('role', 'super_admin')
    .limit(1)
    .maybeSingle();

  if (checkError) {
    console.error(
      'ERROR checking public.profiles (have migrations 0001, 0002, and 0006 been run?):',
      checkError.message,
    );
    process.exit(1);
  }

  if (existing) {
    console.error(
      `ABORTED: A Super Admin account already exists (id=${existing.id}). Duplicate creation is blocked.`,
    );
    process.exit(1);
  }

  // 2. Create Supabase Auth user with email confirmed.
  const { data: created, error: createError } =
    await adminSupabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone_number: phoneNumber,
      },
    });

  if (createError || !created?.user) {
    console.error('ERROR creating Supabase Auth user:', createError?.message);
    process.exit(1);
  }

  // 3. Assign role = 'super_admin' in public.profiles.
  const { data: profile, error: profileError } = await adminSupabase
    .from('profiles')
    .upsert(
      {
        id: created.user.id,
        full_name: fullName,
        email,
        phone_number: phoneNumber,
        role: 'super_admin',
      },
      { onConflict: 'id' },
    )
    .select('id, full_name, email, role, created_at')
    .single();

  if (profileError || !profile) {
    await adminSupabase.auth.admin.deleteUser(created.user.id).catch(() => undefined);
    console.error('ERROR assigning super_admin role:', profileError?.message);
    process.exit(1);
  }

  console.log('SUCCESS: Initial Super Admin account created.');
  console.log(JSON.stringify(profile, null, 2));
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
