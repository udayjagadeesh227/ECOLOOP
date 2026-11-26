import { createClient } from '@supabase/supabase-js';
import type { RequestHandler } from 'express';
import { HttpError } from '../http.js';
import { resolveProfile, type Profile } from '../services/profiles.js';

let authClient: ReturnType<typeof createClient> | undefined;

export async function authenticate(token: string, allowHouseholdSignup = false): Promise<Profile> {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new HttpError(503, 'EcoLoop sign-in is awaiting Supabase configuration.');
  }
  authClient ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error && (!error.status || error.status >= 500 || error.status === 429)) {
    throw new HttpError(503, 'The identity service is temporarily unavailable.');
  }
  if (error || !data.user) throw new HttpError(401, 'Your session is invalid or expired.');
  return resolveProfile(data.user, allowHouseholdSignup);
}

export function requireAuthentication(verify = authenticate, allowHouseholdSignup = false): RequestHandler {
  return (request, response, next) => {
    const token = /^Bearer\s+(\S+)$/i.exec(request.get('authorization') ?? '')?.[1];
    if (!token) {
      next(new HttpError(401, 'Sign in to continue.'));
      return;
    }
    void verify(token, allowHouseholdSignup).then((profile) => {
      response.locals.profile = profile;
      next();
    }, next);
  };
}
