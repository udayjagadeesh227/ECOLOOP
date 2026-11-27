import { createClient, type Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key && !url.includes('YOUR_PROJECT_REF') && !key.includes('REPLACE_ME')
  ? createClient(url, key, {auth:{detectSessionInUrl: (location) => !['/auth/recovery','/auth/recovery/'].includes(location.pathname)}})
  : null;

export const recoveryEnabled = import.meta.env.VITE_AUTH_RECOVERY_ENABLED === 'true';

export function authMessage(error:unknown,fallback:string) {
  if(!(error instanceof Error)) return fallback;
  const {code,status}=error as Error & {code?:string;status?:number};
  if(status===429 || code?.startsWith('over_')) return 'Too many attempts. Wait before trying again.';
  if(code==='invalid_credentials') return 'Email or password is incorrect.';
  if(code==='email_not_confirmed') return 'Confirm your email before signing in.';
  if(code==='otp_expired') return 'This email code is invalid or expired. Request a new one.';
  if(code==='weak_password') return 'Choose a stronger, unique password.';
  return status===undefined&&error.name==='Error'?error.message:fallback;
}
export function claimEmailAttempt(action:'registration'|'recovery') {
  const key='ecoloop-email-'+action;
  if(Date.now()-Number(sessionStorage.getItem(key))<60000)return false;
  sessionStorage.setItem(key,String(Date.now()));
  return true;
}

export const dashboardPaths = {
  HOUSEHOLD: '/dashboard/household',
  COLLECTOR: '/dashboard/collector',
  ADMIN: '/dashboard/admin',
} as const;
export type Role = keyof typeof dashboardPaths;
type Profile = { id: string; name: string; email: string; role: Role };

export async function api<T>(path: string, token: string, signal: AbortSignal, method = 'GET'): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message ?? 'EcoLoop could not reach the API.');
  }
  return response.json() as Promise<T>;
}

export async function signInToPortal(role: Role, email: string, password: string, signal: AbortSignal) {
  if (!supabase) throw new Error('Supabase sign-in is unavailable.');
  // Keep the candidate session out of storage, other tabs and dashboard listeners until verified.
  const candidate = createClient(url, key, { auth: {
    storageKey: 'ecoloop-portal-' + crypto.randomUUID(), persistSession: false,
    detectSessionInUrl: false, autoRefreshToken: false,
  } });
  let signedIn = false;
  let accepted = false;
  try {
    const { data, error } = await candidate.auth.signInWithPassword({ email, password });
    if (error) throw error;
    signedIn = true;
    const { profile } = await api<{profile: Profile}>('/auth/portals/' + role.toLowerCase(), data.session.access_token, signal, 'POST');
    if (profile.role !== role || profile.id !== data.user.id) throw new Error('This account does not match the selected portal.');
    signal.throwIfAborted();
    const result = await supabase.auth.setSession({
      access_token: data.session.access_token, refresh_token: data.session.refresh_token,
    });
    if (result.error) throw result.error;
    accepted = true;
  } finally {
    try {
      if (signedIn && !accepted) await candidate.auth.signOut({ scope: 'local' });
    } finally {
      await candidate.auth.dispose();
    }
  }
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
    const signup = ['/auth/confirm', '/register/household'].includes(window.location.pathname.replace(/\/$/, ''));
    void api<{ profile: Profile }>(signup ? '/auth/portals/household' : '/auth/me', token, controller.signal, signup ? 'POST' : 'GET').then(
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
