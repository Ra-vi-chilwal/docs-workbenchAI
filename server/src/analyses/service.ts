import { randomUUID } from 'node:crypto';
import type { AnalysisResponse, AnalysisResult } from '../../../shared/types';
import type { Db } from '../db';
import { AppError } from '../errors';
import type { LLMProvider } from './llm';
import { runAnalysis, type AnalysisDocument } from './pipeline';
import { DOC_TEXT_LIMIT } from './prompts';

interface AnalysisRow {
  id: string;
  instruction: string;
  document_ids: string;
  result_json: string;
  created_at: string;
}

/** Joins chunks in order, stopping at `limit` characters. */
export function joinChunks(chunks: string[], limit = DOC_TEXT_LIMIT): { text: string; truncated: boolean } {
  let text = '';
  for (const chunk of chunks) {
    const next = text ? `${text}\n\n${chunk}` : chunk;
    if (next.length > limit) return { text: next.slice(0, limit), truncated: true };
    text = next;
  }
  return { text, truncated: false };
}

const toResponse = (r: AnalysisRow): AnalysisResponse => ({
  id: r.id,
  instruction: r.instruction,
  documentIds: JSON.parse(r.document_ids),
  result: JSON.parse(r.result_json) as AnalysisResult,
  createdAt: r.created_at,
});

export function createAnalysisService(db: Db, llm: LLMProvider) {
  const selectDoc = db.prepare('SELECT id, original_name, status FROM documents WHERE id = ?');
  const selectChunks = db.prepare('SELECT text FROM chunks WHERE document_id = ? ORDER BY idx');
  const insert = db.prepare(
    `INSERT INTO analyses (id, instruction, document_ids, result_json, created_at)
     VALUES (@id, @instruction, @document_ids, @result_json, @created_at)`,
  );
  const selectAnalysis = db.prepare('SELECT * FROM analyses WHERE id = ?');

  function loadDocuments(ids: string[]): AnalysisDocument[] {
    const rows = ids.map((id) => ({ id, row: selectDoc.get(id) as { original_name: string; status: string } | undefined }));
    const missing = rows.filter((r) => !r.row).map((r) => r.id);
    if (missing.length) throw new AppError(404, 'DOCUMENT_NOT_FOUND', `Documents not found: ${missing.join(', ')}`);
    const failed = rows.filter((r) => r.row!.status !== 'ready').map((r) => `"${r.row!.original_name}"`);
    if (failed.length) {
      throw new AppError(422, 'DOCUMENT_NOT_READY', `These documents have no extracted text to analyse: ${failed.join(', ')}`);
    }
    return rows.map(({ id, row }) => {
      const chunks = (selectChunks.all(id) as { text: string }[]).map((c) => c.text);
      return { id, name: row!.original_name, ...joinChunks(chunks) };
    });
  }

  return {
    async create(documentIds: string[], instruction: string): Promise<AnalysisResponse> {
      const docs = loadDocuments(documentIds);
      const result = await runAnalysis(llm, instruction, docs);
      const row: AnalysisRow = {
        id: randomUUID(),
        instruction,
        document_ids: JSON.stringify(documentIds),
        result_json: JSON.stringify(result),
        created_at: new Date().toISOString(),
      };
      insert.run(row);
      return toResponse(row);
    },
    get(id: string): AnalysisResponse | undefined {
      const row = selectAnalysis.get(id) as AnalysisRow | undefined;
      return row && toResponse(row);
    },
  };
}

export type AnalysisService = ReturnType<typeof createAnalysisService>;
