import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { isSupabaseConfigured } from '../lib/env';
import { registerUnauthorizedHandler } from '../lib/apiClient';
import { normalizeUserRole, type ApiProfile } from '../types/api';

interface RawProfileRow {
  id: string;
  full_name?: string | null;
  email?: string | null;
  phone_number?: string | null;
  role?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface SignUpParams {
  fullName: string;
  email: string;
  phoneNumber: string;
  password: string;
}

interface SignUpResult {
  requiresEmailConfirmation: boolean;
}

interface UpdateProfileParams {
  full_name: string;
  phone_number: string | null;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: ApiProfile | null;
  profileError: string | null;
  isLoading: boolean;
  isProfileLoading: boolean;
  isConfigured: boolean;
  isPasswordRecovery: boolean;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  signUp: (params: SignUpParams) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<ApiProfile | null>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  updateOwnProfile: (params: UpdateProfileParams) => Promise<ApiProfile>;
  refreshProfile: () => Promise<ApiProfile | null>;
  setProfile: (profile: ApiProfile | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeProfileRow(row: RawProfileRow, authUser: User): ApiProfile {
  const metaPhone =
    typeof authUser.user_metadata?.phone_number === 'string'
      ? authUser.user_metadata.phone_number
      : null;

  return {
    id: row.id,
    full_name: typeof row.full_name === 'string' ? row.full_name.trim() : '',
    email: row.email || authUser.email || '',
    phone_number: row.phone_number !== undefined ? row.phone_number : metaPhone,
    role: normalizeUserRole(row.role),
    created_at: row.created_at || authUser.created_at,
    updated_at: row.updated_at || row.created_at || authUser.created_at,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ApiProfile | null>(null);
  const [hasPhoneColumn, setHasPhoneColumn] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);

  /**
   * Fetches the authenticated user's row from `public.profiles` by their
   * Supabase auth user ID (`eq('id', authUser.id)`), respecting RLS policies.
   * Uses `select('*')` so it adapts cleanly to the live `public.profiles` columns.
   */
  const loadProfileForUser = useCallback(
    async (authUser: User): Promise<ApiProfile | null> => {
      if (!supabase) return null;
      setIsProfileLoading(true);
      setProfileError(null);
      setProfile((prev) => (prev && prev.id === authUser.id ? prev : null));

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', authUser.id)
          .maybeSingle<RawProfileRow>();

        if (error) {
          if (
            error.code === 'PGRST205' ||
            error.code === '42P01' ||
            /could not find the table/i.test(error.message)
          ) {
            setProfileError(
              'The "profiles" table has not been created in Supabase yet.',
            );
          } else {
            setProfileError(error.message);
          }
          setProfile(null);
          return null;
        }

        if (!data) {
          setProfileError(
            'Your profile record was not found in public.profiles yet. Confirm that your Supabase signup trigger is active.',
          );
          setProfile(null);
          return null;
        }

        setHasPhoneColumn('phone_number' in data);
        const normalized = normalizeProfileRow(data, authUser);
        setProfile(normalized);
        return normalized;
      } finally {
        setIsProfileLoading(false);
      }
    },
    [],
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return null;
    return loadProfileForUser(user);
  }, [user, loadProfileForUser]);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    setProfileError(null);
    setIsProfileLoading(false);
    setIsPasswordRecovery(false);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setSessionExpired(true);
      if (supabase) {
        void supabase.auth.signOut();
      }
      setSession(null);
      setUser(null);
      setProfile(null);
    });

    return () => registerUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    async function restoreSession() {
      if (!supabase) return;
      try {
        const { data } = await supabase.auth.getSession();
        if (!isMounted) return;

        const restoredSession = data.session ?? null;
        setSession(restoredSession);
        setUser(restoredSession?.user ?? null);

        if (restoredSession?.user) {
          await loadProfileForUser(restoredSession.user);
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void restoreSession();

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (!isMounted) return;

        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
        } else if (event === 'SIGNED_OUT') {
          setIsPasswordRecovery(false);
        }

        setSession(nextSession);
        setUser(nextSession?.user ?? null);

        if (nextSession?.user) {
          setSessionExpired(false);
          void loadProfileForUser(nextSession.user);
        } else {
          setProfile(null);
          setProfileError(null);
          setIsProfileLoading(false);
        }
      },
    );

    return () => {
      isMounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadProfileForUser]);

  const signUp = useCallback(
    async ({
      fullName,
      email,
      phoneNumber,
      password,
    }: SignUpParams): Promise<SignUpResult> => {
      if (!supabase) {
        throw new Error(
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Frontend/.env.local.',
        );
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: fullName.trim(),
            phone_number: phoneNumber.trim(),
          },
        },
      });

      if (error) {
        throw new Error(error.message);
      }

      if (data.user && data.user.identities && data.user.identities.length === 0) {
        throw new Error(
          'An account with this email address already exists. Please sign in instead.',
        );
      }

      if (data.session?.user) {
        setSession(data.session);
        setUser(data.session.user);
        setSessionExpired(false);
        await loadProfileForUser(data.session.user);
        return { requiresEmailConfirmation: false };
      }

      return { requiresEmailConfirmation: true };
    },
    [loadProfileForUser],
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<ApiProfile | null> => {
      if (!supabase) {
        throw new Error(
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Frontend/.env.local.',
        );
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        if (/email not confirmed/i.test(error.message)) {
          throw new Error(
            'Your email address has not been confirmed yet. Please check your inbox and click the confirmation link before logging in.',
          );
        }
        throw new Error(error.message);
      }

      setSession(data.session);
      setUser(data.user);
      setSessionExpired(false);

      if (data.user) {
        return loadProfileForUser(data.user);
      }

      return null;
    },
    [loadProfileForUser],
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) {
      throw new Error(
        'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Frontend/.env.local.',
      );
    }

    const redirectTo = `${window.location.origin}/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });

    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!supabase) {
      throw new Error('Supabase authentication is not configured.');
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      throw new Error(error.message);
    }

    setIsPasswordRecovery(false);
  }, []);

  /**
   * Updates the authenticated user's `public.profiles` row via RLS (`eq('id', user.id)`),
   * sending only columns present in the live table, and syncs Supabase Auth metadata.
   */
  const updateOwnProfile = useCallback(
    async ({ full_name, phone_number }: UpdateProfileParams): Promise<ApiProfile> => {
      if (!supabase || !user) {
        throw new Error('You must be signed in to update your profile.');
      }

      const cleanFullName = full_name.trim();
      const cleanPhone = phone_number ? phone_number.trim() : null;

      const profileUpdate: Record<string, string | null> = {
        full_name: cleanFullName,
      };
      if (hasPhoneColumn) {
        profileUpdate.phone_number = cleanPhone;
      }

      const { data, error } = await supabase
        .from('profiles')
        .update(profileUpdate)
        .eq('id', user.id)
        .select('*')
        .single<RawProfileRow>();

      if (error || !data) {
        throw new Error(
          error?.message || 'Unable to update your profile right now.',
        );
      }

      const { data: updatedAuth } = await supabase.auth.updateUser({
        data: {
          full_name: cleanFullName,
          phone_number: cleanPhone,
        },
      });

      const normalized = normalizeProfileRow(data, updatedAuth.user ?? user);
      setProfile(normalized);
      setProfileError(null);
      return normalized;
    },
    [user, hasPhoneColumn],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        profileError,
        isLoading,
        isProfileLoading,
        isConfigured: isSupabaseConfigured,
        isPasswordRecovery,
        sessionExpired,
        clearSessionExpired: () => setSessionExpired(false),
        signUp,
        signIn,
        signOut,
        requestPasswordReset,
        updatePassword,
        updateOwnProfile,
        refreshProfile,
        setProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
