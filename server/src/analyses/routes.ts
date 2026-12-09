import { Router } from 'express';
import { CreateAnalysisRequestSchema } from '../../../shared/types';
import { AppError, asyncHandler } from '../errors';
import type { AnalysisService } from './service';

export function analysesRouter(service: AnalysisService) {
  const router = Router();

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const parsed = CreateAnalysisRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        const message = parsed.error.issues
          .map((i) => `${i.path.length ? i.path.join('.') : 'body'}: ${i.message}`)
          .join('; ');
        throw new AppError(400, 'VALIDATION_ERROR', message);
      }
      res.status(201).json(await service.create(parsed.data.documentIds, parsed.data.instruction));
    }),
  );

  router.get('/:id', (req, res, next) => {
    const analysis = service.get(req.params.id);
    if (!analysis) return next(new AppError(404, 'ANALYSIS_NOT_FOUND', `Analysis ${req.params.id} not found`));
    res.json(analysis);
  });

  return router;
}
