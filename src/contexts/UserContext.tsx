import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Session } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  elo: number;
  level: number;
  xp: number;
  tokens: number;
  totalBattles: number;
  wins: number;
  losses: number;
  streak: number;
  badges: string[];
  joinedAt: string;
  assessmentCompleted: boolean;
  inviteCode: string;
}

export interface AssessmentOutcome {
  elo: number;
  level: number;
  correctCount: number;
  totalCount: number;
}

interface UserContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<string | null>;
  signup: (username: string, email: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  /** Server-graded placement assessment; refuses retakes once completed. */
  completeAssessment: (answers: number[]) => Promise<AssessmentOutcome | null>;
  /** Re-reads the profile from the backend after any server-side RPC mutation. */
  refreshProfile: () => Promise<void>;
  /** Updates editable display name only (protected stats are server-authoritative). */
  updateUsername: (username: string) => Promise<string | null>;
}

const UserContext = createContext<UserContextType | null>(null);

export const useUser = () => {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error('useUser must be used within UserProvider');
  return ctx;
};

const mapProfile = (row: ProfileRow, email: string): UserProfile => ({
  id: row.user_id,
  username: row.username,
  email,
  elo: row.elo,
  level: row.level,
  xp: row.xp,
  tokens: typeof row.tokens === 'number' ? row.tokens : row.xp,
  totalBattles: row.total_battles,
  wins: row.wins,
  losses: row.losses,
  streak: row.streak,
  badges: row.badges ?? [],
  joinedAt: row.created_at,
  assessmentCompleted: row.assessment_completed,
  inviteCode: row.invite_code ?? '',
});

const formatAuthError = (message: string) =>
  /failed to fetch|networkerror|load failed/i.test(message)
    ? 'Cannot reach the authentication server (Supabase). Check VITE_SUPABASE_URL in .env.local and make sure your Supabase project is active.'
    : message;

const fetchProfile = async (session: Session): Promise<{ profile: UserProfile | null; error: string | null }> => {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (error) {
    const isMissingTable =
      error.code === 'PGRST205' ||
      error.code === '42P01' ||
      /could not find the table|relation .* does not exist/i.test(error.message);
    return {
      profile: null,
      error: isMissingTable
        ? 'Database tables are not set up in Supabase yet. Run supabase/ALL_MIGRATIONS_COMBINED.sql in your Supabase SQL Editor.'
        : error.message,
    };
  }
  if (data) return { profile: mapProfile(data, session.user.email ?? ''), error: null };

  const meta = session.user.user_metadata as Record<string, unknown> | undefined;
  const fallbackName =
    (typeof meta?.username === 'string' && meta.username.trim()) ||
    (session.user.email ?? 'player').split('@')[0];

  const { data: created, error: createErr } = await supabase
    .from('profiles')
    .insert({ user_id: session.user.id, username: fallbackName })
    .select()
    .maybeSingle();

  if (createErr) return { profile: null, error: createErr.message };
  return { profile: created ? mapProfile(created, session.user.email ?? '') : null, error: null };
};

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const requestSeqRef = useRef(0);

  const loadForSession = useCallback(async (session: Session | null) => {
    const seq = ++requestSeqRef.current;
    if (!session) {
      setUser(null);
      setLoading(false);
      return;
    }
    const { profile } = await fetchProfile(session);
    if (seq !== requestSeqRef.current) return;
    setUser(profile);
    setLoading(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      void loadForSession(session);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      void loadForSession(session);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadForSession]);

  const login = useCallback(async (email: string, password: string): Promise<string | null> => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return formatAuthError(error.message);
      if (data.session) {
        const { profile, error: profileErr } = await fetchProfile(data.session);
        if (profileErr) return profileErr;
        if (profile) {
          setUser(profile);
          setLoading(false);
        } else {
          return 'Signed in, but could not load your profile. Make sure the Supabase migrations have been applied.';
        }
      }
      return null;
    } catch (err) {
      return formatAuthError(err instanceof Error ? err.message : 'Login failed');
    }
  }, []);

  const signup = useCallback(async (username: string, email: string, password: string): Promise<string | null> => {
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { username: username.trim() },
          emailRedirectTo: window.location.origin,
        },
      });
      return error ? formatAuthError(error.message) : null;
    } catch (err) {
      return formatAuthError(err instanceof Error ? err.message : 'Signup failed');
    }
  }, []);

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const { profile } = await fetchProfile(session);
    if (profile) setUser(profile);
  }, []);

  const completeAssessment = useCallback(async (answers: number[]): Promise<AssessmentOutcome | null> => {
    const { data, error } = await supabase.rpc('complete_assessment', { p_answers: answers });
    if (error) {
      throw new Error(error.message);
    }
    const row = Array.isArray(data) ? data[0] : data;
    await refreshProfile();
    if (!row) return null;
    return {
      elo: row.elo,
      level: row.level,
      correctCount: row.correct_count,
      totalCount: row.total_count,
    };
  }, [refreshProfile]);

  const updateUsername = useCallback(async (username: string): Promise<string | null> => {
    const trimmed = username.trim();
    if (!trimmed) return 'Username cannot be empty';
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return 'Not authenticated';
    const { error } = await supabase
      .from('profiles')
      .update({ username: trimmed })
      .eq('user_id', session.user.id);
    if (error) return error.message;
    await refreshProfile();
    return null;
  }, [refreshProfile]);

  return (
    <UserContext.Provider value={{
      user,
      isAuthenticated: !!user,
      loading,
      login,
      signup,
      logout,
      completeAssessment,
      refreshProfile,
      updateUsername,
    }}>
      {children}
    </UserContext.Provider>
  );
};
