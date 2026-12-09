import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import type { ApiError } from '../../shared/types';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Forwards rejected promises from async route handlers to the error handler (Express 4). */
export const asyncHandler =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);

export const notFound: RequestHandler = (req, _res, next) =>
  next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));

function toAppError(err: unknown, maxFileMb: number): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof multer.MulterError) {
    switch (err.code) {
      case 'LIMIT_FILE_SIZE':
        return new AppError(413, 'FILE_TOO_LARGE', `Each file must be at most ${maxFileMb} MB`);
      case 'LIMIT_FILE_COUNT':
        return new AppError(400, 'TOO_MANY_FILES', 'At most 10 files can be uploaded at once');
      case 'LIMIT_UNEXPECTED_FILE':
        return new AppError(400, 'UNEXPECTED_FIELD', `Upload files under the "files" field`);
      default:
        return new AppError(400, 'UPLOAD_ERROR', err.message);
    }
  }
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.parse.failed') return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  if (e?.type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
}

export const errorHandler =
  (maxFileMb: number): ErrorRequestHandler =>
  (err, _req, res, _next) => {
    const appErr = toAppError(err, maxFileMb);
    // Log unexpected errors with their stack on the server only, never in the response.
    // AppErrors are expected failures that were already logged where they happened.
    if (appErr.status >= 500 && !(err instanceof AppError)) console.error(err);
    const body: ApiError = { error: { code: appErr.code, message: appErr.message } };
    res.status(appErr.status).json(body);
  };
