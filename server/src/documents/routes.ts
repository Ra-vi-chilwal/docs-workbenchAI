import { Router } from 'express';
import multer from 'multer';
import type { ListDocumentsResponse, UploadDocumentsResponse } from '../../../shared/types';
import { AppError, asyncHandler } from '../errors';
import type { DocumentService } from './service';

export const MAX_FILES = 10;

export function documentsRouter(service: DocumentService, maxFileMb: number) {
  // Files stay in memory and are never written to disk, so the client's filename never touches the filesystem.
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: MAX_FILES, fileSize: maxFileMb * 1024 * 1024 },
  });

  const router = Router();

  router.post(
    '/',
    upload.array('files', MAX_FILES),
    asyncHandler(async (req, res) => {
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) throw new AppError(400, 'NO_FILES', 'Attach at least one file under the "files" field');
      const body: UploadDocumentsResponse = { documents: await service.ingestMany(files) };
      res.status(201).json(body);
    }),
  );

  router.get('/', (_req, res) => {
    const body: ListDocumentsResponse = { documents: service.list() };
    res.json(body);
  });

  return router;
}
