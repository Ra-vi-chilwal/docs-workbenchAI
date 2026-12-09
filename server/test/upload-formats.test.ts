import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentSummary } from '../../shared/types';
import { createApp } from '../src/app';
import { openDb, type Db } from '../src/db';
import { makePdf } from './helpers';

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = openDb(':memory:');
  app = createApp({ db, maxFileMb: 1 });
});

/** Uploads one file and returns its summary plus the stored chunk texts. */
async function uploadOne(buf: Buffer, filename: string) {
  const res = await request(app).post('/api/documents').attach('files', buf, filename);
  expect(res.status).toBe(201);
  const doc: DocumentSummary = res.body.documents[0];
  const chunks = (
    db.prepare('SELECT text FROM chunks WHERE document_id = ? ORDER BY idx').all(doc.id) as { text: string }[]
  ).map((c) => c.text);
  return { doc, chunks };
}

describe('upload .txt', () => {
  it('stores the text with Windows line endings normalised', async () => {
    const { doc, chunks } = await uploadOne(Buffer.from('line one\r\nline two\r\n'), 'notes.txt');
    expect(doc).toMatchObject({ status: 'ready', mimeType: 'text/plain', chunkCount: 1, sizeBytes: 20 });
    expect(chunks).toEqual(['line one\nline two']);
  });

  it('accepts an uppercase extension', async () => {
    const { doc } = await uploadOne(Buffer.from('hello'), 'README.TXT');
    expect(doc).toMatchObject({ status: 'ready', originalName: 'README.TXT', mimeType: 'text/plain' });
  });

  it('keeps a non-ASCII filename intact', async () => {
    const { doc } = await uploadOne(Buffer.from('bonjour'), 'résumé café.txt');
    expect(doc.originalName).toBe('résumé café.txt');
  });

  it('fails a Windows-1252 file with a clear message instead of storing garbage', async () => {
    const { doc, chunks } = await uploadOne(Buffer.from([0x63, 0x61, 0x66, 0xe9]), 'legacy.txt'); // "café" in cp1252
    expect(doc).toMatchObject({ status: 'failed', error: 'File is not valid UTF-8 text' });
    expect(chunks).toEqual([]);
  });

  it('chunks a long file in order without losing text', async () => {
    const paras = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ${'word '.repeat(50).trim()}`);
    const { doc, chunks } = await uploadOne(Buffer.from(paras.join('\n\n')), 'long.txt');
    expect(doc.chunkCount).toBe(chunks.length);
    expect(chunks.length).toBeGreaterThan(1);
    const joined = chunks.join('\n\n');
    paras.forEach((p) => expect(joined).toContain(p));
  });

  it('accepts a file exactly at the size limit', async () => {
    const { doc } = await uploadOne(Buffer.alloc(1024 * 1024, 'a'), 'max.txt');
    expect(doc.status).toBe('ready');
  });
});

describe('upload .csv', () => {
  it('reads an Excel-style export (BOM, CRLF, quoted commas and newlines)', async () => {
    const csv = '﻿Name,Notes,Amount\r\n"Smith, Ada","multi\nline",10\r\nGrace,,20\r\n';
    const { doc, chunks } = await uploadOne(Buffer.from(csv, 'utf8'), 'Export.CSV');
    expect(doc).toMatchObject({ status: 'ready', mimeType: 'text/csv', chunkCount: 1 });
    expect(chunks).toEqual([
      'Row 1: Name: Smith, Ada; Notes: multi\nline; Amount: 10\nRow 2: Name: Grace; Amount: 20',
    ]);
  });

  it('fails a CSV that has a header but no data rows', async () => {
    const { doc } = await uploadOne(Buffer.from('a,b,c\n'), 'header-only.csv');
    expect(doc.status).toBe('failed');
    expect(doc.error).toMatch(/No readable text/);
  });

  it('splits a large CSV into several chunks without cutting a row label', async () => {
    const rows = Array.from({ length: 400 }, (_, i) => `user${i},user${i}@example.com,Team ${i % 7}`);
    const { doc, chunks } = await uploadOne(Buffer.from(`name,email,team\n${rows.join('\n')}`), 'users.csv');
    expect(doc.status).toBe('ready');
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((c) => expect(c.startsWith('Row ')).toBe(true));
    expect(chunks.join('\n')).toContain('Row 400: name: user399; email: user399@example.com; team: Team 0');
  });
});

describe('upload .pdf', () => {
  it('extracts text from every page and stores it', async () => {
    const { doc, chunks } = await uploadOne(makePdf(['Page one intro', 'Page two results']), 'Report.PDF');
    expect(doc).toMatchObject({ status: 'ready', mimeType: 'application/pdf', chunkCount: 1 });
    expect(chunks[0]).toContain('Page one intro');
    expect(chunks[0]).toContain('Page two results');
  });

  it('fails a PDF with no text layer (for example a scan) with a clear message', async () => {
    const { doc } = await uploadOne(makePdf(['', '']), 'scan.pdf');
    expect(doc.status).toBe('failed');
    expect(doc.error).toMatch(/No readable text .*scanned image/);
  });

  it('fails a truncated PDF without crashing the rest of the upload', async () => {
    const good = makePdf('Intact');
    const res = await request(app)
      .post('/api/documents')
      .attach('files', good.subarray(0, 60), 'truncated.pdf')
      .attach('files', good, 'ok.pdf');
    expect(res.status).toBe(201);
    const [bad, ok] = res.body.documents as DocumentSummary[];
    expect(bad).toMatchObject({ originalName: 'truncated.pdf', status: 'failed' });
    expect(bad.error).toMatch(/could not be read/);
    expect(ok).toMatchObject({ originalName: 'ok.pdf', status: 'ready' });
  });
});

describe('upload field handling', () => {
  it('rejects files sent under the wrong field name', async () => {
    const res = await request(app).post('/api/documents').attach('file', Buffer.from('x'), 'a.txt');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNEXPECTED_FIELD');
  });
});
