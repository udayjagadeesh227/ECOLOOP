import express, { type ErrorRequestHandler } from 'express';
import type { HealthResponse } from '@ecoloop/shared-types';

const app = express();

app.use(express.json());

app.get('/api/health', (_request, response) => {
  const health: HealthResponse = {
    status: 'ok',
    message: 'EcoLoop API is running',
  };

  response.status(200).json(health);
});

// Keep error handling in one place so future routes can pass errors to it.
const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({
    status: 'error',
    message: 'An unexpected server error occurred.',
  });
};

app.use(errorHandler);

export default app;
