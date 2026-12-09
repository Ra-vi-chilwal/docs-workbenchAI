import express from 'express';
import type { HealthResponse } from '../../shared/types';

export const app = express();
app.use(express.json());

app.get('/api/health', (_req, res) => {
  const body: HealthResponse = { status: 'ok' };
  res.json(body);
});
