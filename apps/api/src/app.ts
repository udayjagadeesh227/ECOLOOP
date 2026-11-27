import express from 'express';
import type { HealthResponse } from '@ecoloop/shared-types';
import { handleError } from './http.js';
import { profileRoutes } from './routes/profiles.js';
import { apiSecurity, rateLimit } from './middleware/security.js';

export function createApp(verify?: Parameters<typeof profileRoutes>[0]) {
  const app = express();
  app.disable('x-powered-by');
  const proxyHops = process.env.TRUST_PROXY_HOPS;
  if (proxyHops && /^[1-9]\d?$/.test(proxyHops)) app.set('trust proxy', Number(proxyHops));
  const origins = new Set((process.env.CORS_ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim()).filter(Boolean));
  app.use('/api', apiSecurity(origins));

  app.get('/api/health', (_request, response) => {
    const health: HealthResponse = { status: 'ok', message: 'EcoLoop API is running' };
    response.status(200).json(health);
  });

  app.use('/api/auth/portals', rateLimit(30));
  app.post('/api/admin/collectors', rateLimit(20));
  app.use('/api', rateLimit(240), profileRoutes(verify));

  app.use((_request, response) => {
    response.status(404).json({ message: 'Route not found.' });
  });
  app.use(handleError);
  return app;
}

export default createApp();
