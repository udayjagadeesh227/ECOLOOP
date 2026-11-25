import { Router } from 'express';
import { workflows } from './workflows.js';
import { HttpError, route } from '../http.js';
import { requireAuthentication } from '../middleware/auth.js';
import { currentProfile, requireRole } from '../middleware/authorization.js';
import { collectorProfile, householdProfile } from '../services/profiles.js';

export function profileRoutes(verify?: Parameters<typeof requireAuthentication>[0]) {
  const router = Router();
  router.use(requireAuthentication(verify));

  router.get('/auth/me', (_request, response) => {
    response.json({ profile: currentProfile(response) });
  });

  router.get('/household/me', requireRole('HOUSEHOLD'), route(async (_request, response) => {
    const household = await householdProfile(currentProfile(response).id);
    if (!household) throw new HttpError(404, 'Household profile is unavailable.');
    response.json(household);
  }));

  router.get('/collector/me', requireRole('COLLECTOR'), route(async (_request, response) => {
    const collector = await collectorProfile(currentProfile(response).id);
    if (!collector) throw new HttpError(404, 'Collector profile is unavailable.');
    response.json(collector);
  }));

  router.get('/admin/me', requireRole('ADMIN'), (_request, response) => {
    response.json({ profile: currentProfile(response) });
  });

  router.use(workflows());
  return router;
}
