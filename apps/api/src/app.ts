import express from 'express';
import type { HealthResponse } from '@ecoloop/shared-types';
import { handleError } from './http.js';
import { profileRoutes } from './routes/profiles.js';

export function createApp(verify?: Parameters<typeof profileRoutes>[0]) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_request, response) => {
    const health: HealthResponse = { status: 'ok', message: 'EcoLoop API is running' };
    response.status(200).json(health);
  });

  app.use('/api', (_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  }, profileRoutes(verify));

  app.use((_request, response) => {
    response.status(404).json({ message: 'Route not found.' });
  });
  app.use(handleError);
  return app;
}

export default createApp();
