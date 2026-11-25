import { createClient, type Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key && !url.includes('YOUR_PROJECT_REF') && !key.includes('REPLACE_ME')
  ? createClient(url, key)
  : null;

export const dashboardPaths = {
  HOUSEHOLD: '/dashboard/household',
  COLLECTOR: '/dashboard/collector',
  ADMIN: '/dashboard/admin',
} as const;
export type Role = keyof typeof dashboardPaths;
type Profile = { id: string; name: string; email: string; role: Role };

export async function api<T>(path: string, token: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message ?? 'EcoLoop could not reach the API.');
  }
  return response.json() as Promise<T>;
}

const AuthContext = createContext<{
  session: Session | null | undefined;
  profile: Profile | null;
  error: string;
  loading: boolean;
  retry: () => void;
} | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ token: string; attempt: number; profile?: Profile; error?: string }>();
  const token = session?.access_token;

  useEffect(() => {
    const listener = supabase?.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener?.data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    void api<{ profile: Profile }>('/auth/me', token, controller.signal).then(
      ({ profile }) => { if (!controller.signal.aborted) setResult({ token, attempt, profile }); },
      (error: Error) => {
        if (!controller.signal.aborted) setResult({ token, attempt, error: error.message });
      },
    );
    return () => controller.abort();
  }, [token, attempt]);

  const current = token && result?.token === token && result.attempt === attempt ? result : null;
  return (
    <AuthContext.Provider value={{
      session,
      profile: current?.profile ?? null,
      error: current?.error ?? '',
      loading: session === undefined || Boolean(token && !current),
      retry: () => setAttempt((value) => value + 1),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const state = useContext(AuthContext);
  if (!state) throw new Error('AuthProvider is required.');
  return state;
}
