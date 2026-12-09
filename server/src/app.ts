import express from 'express';
import type { HealthResponse } from '../../shared/types';
import type { Db } from './db';
import { documentsRouter } from './documents/routes';
import { createDocumentService } from './documents/service';
import { errorHandler, notFound } from './errors';

export interface AppOptions {
  db: Db;
  maxFileMb: number;
}

export function createApp({ db, maxFileMb }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = { status: 'ok' };
    res.json(body);
  });

  app.use('/api/documents', documentsRouter(createDocumentService(db), maxFileMb));

  app.use('/api', notFound);
  app.use(errorHandler(maxFileMb));
  return app;
}
