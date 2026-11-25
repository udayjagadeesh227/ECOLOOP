import type { RequestHandler, Response } from 'express';
import type { Profile } from '../services/profiles.js';
import { HttpError } from '../http.js';

export function currentProfile(response: Response): Profile {
  const profile = response.locals.profile as Profile | undefined;
  if (!profile) throw new HttpError(401, 'Sign in to continue.');
  return profile;
}

export function requireRole(role: Profile['role']): RequestHandler {
  return (_request, response, next) => {
    if (currentProfile(response).role !== role) {
      next(new HttpError(403, 'Your account does not have access to this resource.'));
      return;
    }
    next();
  };
}
