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

const byName = (docs: DocumentSummary[], name: string) => docs.find((d) => d.originalName === name)!;

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('POST /api/documents', () => {
  it('ingests good files and records bad ones as failed in the same upload', async () => {
    const longText = 'lorem ipsum dolor sit amet '.repeat(400); // ~10.8k chars -> several chunks
    const res = await request(app)
      .post('/api/documents')
      .attach('files', Buffer.from(longText), 'notes.txt')
      .attach('files', makePdf('Hello PDF'), 'report.pdf')
      .attach('files', Buffer.from('name,age\nAda,36\n'), 'people.csv')
      .attach('files', Buffer.from('MZ fake exe'), 'virus.exe')
      .attach('files', Buffer.from('just text'), 'fake.pdf')
      .attach('files', Buffer.from('   \n  '), 'blank.txt');

    expect(res.status).toBe(201);
    const docs: DocumentSummary[] = res.body.documents;
    expect(docs).toHaveLength(6);

    expect(byName(docs, 'notes.txt')).toMatchObject({ status: 'ready', error: null, mimeType: 'text/plain' });
    expect(byName(docs, 'notes.txt').chunkCount).toBeGreaterThanOrEqual(4);
    expect(byName(docs, 'report.pdf')).toMatchObject({ status: 'ready', chunkCount: 1 });
    expect(byName(docs, 'people.csv')).toMatchObject({ status: 'ready', chunkCount: 1 });

    expect(byName(docs, 'virus.exe')).toMatchObject({ status: 'failed', chunkCount: 0 });
    expect(byName(docs, 'virus.exe').error).toMatch(/Unsupported file type/);
    expect(byName(docs, 'fake.pdf').error).toMatch(/missing %PDF header/);
    expect(byName(docs, 'blank.txt').error).toMatch(/No readable text/);

    const csvChunk = db
      .prepare('SELECT text FROM chunks WHERE document_id = ?')
      .get(byName(docs, 'people.csv').id) as { text: string };
    expect(csvChunk.text).toBe('Row 1: name: Ada; age: 36');
  });

  it('keeps the original filename only in the database, stripped of path segments', async () => {
    const res = await request(app)
      .post('/api/documents')
      .attach('files', Buffer.from('hi'), { filename: '../../etc/passwd.txt' });
    expect(res.body.documents[0].originalName).toBe('passwd.txt');
  });

  it('returns 400 when no files are sent', async () => {
    const res = await request(app).post('/api/documents');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'NO_FILES', message: expect.any(String) } });
  });

  it('returns 400 for more than 10 files', async () => {
    let req = request(app).post('/api/documents');
    for (let i = 0; i < 11; i++) req = req.attach('files', Buffer.from('x'), `f${i}.txt`);
    const res = await req;
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TOO_MANY_FILES');
  });

  it('returns 413 for a file over the size limit and stores nothing', async () => {
    const res = await request(app)
      .post('/api/documents')
      .attach('files', Buffer.alloc(1024 * 1024 + 1, 'a'), 'big.txt');
    expect(res.status).toBe(413);
    expect(res.body.error).toEqual({ code: 'FILE_TOO_LARGE', message: 'Each file must be at most 1 MB' });
    expect(db.prepare('SELECT COUNT(*) AS n FROM documents').get()).toEqual({ n: 0 });
  });
});

describe('GET /api/documents', () => {
  it('lists documents with their status, newest first', async () => {
    await request(app).post('/api/documents').attach('files', Buffer.from('first'), 'a.txt');
    await request(app).post('/api/documents').attach('files', Buffer.from(''), 'b.txt');

    const res = await request(app).get('/api/documents');
    expect(res.status).toBe(200);
    expect(res.body.documents.map((d: DocumentSummary) => [d.originalName, d.status])).toEqual([
      ['b.txt', 'failed'],
      ['a.txt', 'ready'],
    ]);
  });
});

describe('error handling', () => {
  it('returns the error envelope for unknown API routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns a clean 400 for malformed JSON with no stack trace', async () => {
    const res = await request(app).post('/api/documents').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts/);
  });
});
