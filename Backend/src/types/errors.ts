export interface HttpError extends Error {
  statusCode?: number;
  current?: unknown;
}

export function httpError(message: string, statusCode: number): HttpError {
  const err = new Error(message) as HttpError;
  err.statusCode = statusCode;
  return err;
}
