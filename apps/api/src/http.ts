import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function route(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

export const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    response.status(error.status).json({ message: 'Send a valid JSON object of up to 16 KB.' });
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ message: error.message });
    return;
  }
  console.error('API request failed', error instanceof Error ? error.name : 'UnknownError');
  response.status(500).json({ message: 'An unexpected server error occurred.' });
};
