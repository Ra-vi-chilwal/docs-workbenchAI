import express from 'express';
import type { HealthResponse } from '../../shared/types';
import { MockProvider, type LLMProvider } from './analyses/llm';
import { analysesRouter } from './analyses/routes';
import { createAnalysisService } from './analyses/service';
import type { Db } from './db';
import { documentsRouter } from './documents/routes';
import { createDocumentService } from './documents/service';
import { errorHandler, notFound } from './errors';

export interface AppOptions {
  db: Db;
  maxFileMb: number;
  /** Defaults to the offline MockProvider. */
  llm?: LLMProvider;
}

export function createApp({ db, maxFileMb, llm = new MockProvider() }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = { status: 'ok' };
    res.json(body);
  });

  app.use('/api/documents', documentsRouter(createDocumentService(db), maxFileMb));
  app.use('/api/analyses', analysesRouter(createAnalysisService(db, llm)));

  app.use('/api', notFound);
  app.use(errorHandler(maxFileMb));
  return app;
}
