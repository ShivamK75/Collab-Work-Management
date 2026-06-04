import type { Request, Response, NextFunction } from 'express';
import type { HttpError } from '../types/errors';

function errorHandler(err: HttpError, _req: Request, res: Response, _next: NextFunction): void {
  const status = err.statusCode || 500;
  const message = err.message || 'Internal server error';
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: message,
    ...(err.current && status === 409 ? { current: err.current } : {}),
  });
}

export { errorHandler };
