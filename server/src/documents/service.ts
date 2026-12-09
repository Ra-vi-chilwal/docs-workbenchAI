import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { DocumentSummary } from '../../../shared/types';
import type { Db } from '../db';
import { ExtractionError, findExtractor, MIME_BY_EXT } from '../extractors';
import { chunkText } from './chunk';

export interface IncomingFile {
  originalname: string;
  buffer: Buffer;
  size: number;
}

interface DocumentRow {
  id: string;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  status: DocumentSummary['status'];
  error: string | null;
  created_at: string;
  chunk_count: number;
}

const toSummary = (r: DocumentRow): DocumentSummary => ({
  id: r.id,
  originalName: r.original_name,
  mimeType: r.mime_type,
  sizeBytes: r.size_bytes,
  status: r.status,
  error: r.error,
  chunkCount: r.chunk_count,
  createdAt: r.created_at,
});

/** Multer decodes filenames as latin1; recover UTF-8 and drop any path segments. */
function cleanName(raw: string) {
  return path.basename(Buffer.from(raw, 'latin1').toString('utf8')).slice(0, 255) || 'unnamed';
}

async function extract(ext: string, buf: Buffer): Promise<string[]> {
  const extractor = findExtractor(ext);
  if (!extractor) {
    throw new ExtractionError(`Unsupported file type "${ext || 'none'}". Allowed: .pdf, .txt, .csv`);
  }
  if (buf.length === 0) throw new ExtractionError('File is empty');
  const chunks = chunkText(await extractor.extract(buf));
  if (chunks.length === 0) {
    throw new ExtractionError('No readable text found (the file may be empty or a scanned image)');
  }
  return chunks;
}

export function createDocumentService(db: Db) {
  const insertDoc = db.prepare(
    `INSERT INTO documents (id, original_name, mime_type, size_bytes, status, error, created_at)
     VALUES (@id, @original_name, @mime_type, @size_bytes, @status, @error, @created_at)`,
  );
  const insertChunk = db.prepare('INSERT INTO chunks (id, document_id, idx, text) VALUES (?, ?, ?, ?)');
  const selectDocs = db.prepare(
    `SELECT d.*, (SELECT COUNT(*) FROM chunks c WHERE c.document_id = d.id) AS chunk_count
     FROM documents d WHERE (@id IS NULL OR d.id = @id)
     ORDER BY d.created_at DESC, d.rowid DESC`,
  );

  const save = db.transaction((row: Omit<DocumentRow, 'chunk_count'>, chunks: string[]) => {
    insertDoc.run(row);
    chunks.forEach((text, i) => insertChunk.run(randomUUID(), row.id, i, text));
  });

  /** Ingests one file. Never throws for bad input: the failure is recorded on the document. */
  async function ingest(file: IncomingFile): Promise<DocumentSummary> {
    const name = cleanName(file.originalname);
    const ext = path.extname(name).toLowerCase();
    let chunks: string[] = [];
    let error: string | null = null;

    try {
      chunks = await extract(ext, file.buffer);
    } catch (err) {
      if (!(err instanceof ExtractionError)) console.error(`Unexpected extraction error for ${name}:`, err);
      error = err instanceof ExtractionError ? err.message : 'Could not extract text from this file';
    }

    const row = {
      id: randomUUID(),
      original_name: name,
      mime_type: MIME_BY_EXT[ext] ?? null,
      size_bytes: file.size,
      status: error ? ('failed' as const) : ('ready' as const),
      error,
      created_at: new Date().toISOString(),
    };
    save(row, chunks);
    return toSummary({ ...row, chunk_count: chunks.length });
  }

  return {
    async ingestMany(files: IncomingFile[]) {
      const results: DocumentSummary[] = [];
      for (const f of files) results.push(await ingest(f)); // sequential: keeps memory flat
      return results;
    },
    list(): DocumentSummary[] {
      return (selectDocs.all({ id: null }) as DocumentRow[]).map(toSummary);
    },
  };
}

export type DocumentService = ReturnType<typeof createDocumentService>;
