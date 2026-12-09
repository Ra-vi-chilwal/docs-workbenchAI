import { readFileSync } from 'node:fs';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AnalysisResultSchema, FindingSchema, type AnalysisResponse, type DocumentSummary } from '../../shared/types';
import { MockProvider } from '../src/analyses/llm';
import { createApp } from '../src/app';
import { openDb } from '../src/db';
import { CsvExtractor } from '../src/extractors/csv';
import { TextExtractor } from '../src/extractors/text';

const SAMPLE_DIR = new URL('../../sample-docs/', import.meta.url);
const sample = (name: string) => readFileSync(new URL(name, SAMPLE_DIR));

const FORM = 'application-form.pdf';
const REVENUE = 'revenue-statement.csv';
const LICENCE = 'trade-licence.txt';

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  app = createApp({ db: openDb(':memory:'), maxFileMb: 5, llm: new MockProvider() });
});

async function upload(...files: [Buffer, string][]): Promise<DocumentSummary[]> {
  let req = request(app).post('/api/documents');
  for (const [buf, name] of files) req = req.attach('files', buf, name);
  const res = await req;
  expect(res.status).toBe(201);
  return res.body.documents;
}

describe('extractors on sample-docs', () => {
  it('TextExtractor returns the licence text unchanged', async () => {
    const text = await new TextExtractor().extract(sample(LICENCE));
    expect(text).toBe(sample(LICENCE).toString('utf8'));
    expect(text.split('\n')).toEqual(
      expect.arrayContaining([
        'Name: Priya Nair',
        'Address: 14, Residency Rd, Bengaluru 560025',
        'Licence No.: KA03 20180045678',
        'Valid Till: 31/03/2025',
      ]),
    );
  });

  it('CsvExtractor turns each revenue row into a labelled line', async () => {
    expect(await new CsvExtractor().extract(sample(REVENUE))).toBe(
      [
        'Row 1: Financial Year: 2023-24; Revenue (INR): 4250000; Net Profit (INR): 610000; Auditor: R. Iyer & Co.',
        'Row 2: Financial Year: 2022-23; Revenue (INR): 3900000; Net Profit (INR): 540000; Auditor: R. Iyer & Co.',
        'Row 3: Financial Year: 2021-22; Revenue (INR): 3400000; Net Profit (INR): 455000; Auditor: R. Iyer & Co.',
      ].join('\n'),
    );
  });
});

describe('upload rejects unsafe or disguised files', () => {
  it('rejects a .exe file', async () => {
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(62), Buffer.from('This program cannot be run in DOS mode')]);
    const [doc] = await upload([exe, 'setup.exe']);
    expect(doc).toMatchObject({ originalName: 'setup.exe', status: 'failed', mimeType: null, chunkCount: 0 });
    expect(doc.error).toBe('Unsupported file type ".exe". Allowed: .pdf, .txt, .csv');
  });

  it('rejects a .pdf without %PDF magic bytes', async () => {
    // A text file renamed to .pdf: the extension is allowed but the content is not a PDF.
    const [doc] = await upload([sample(LICENCE), 'renamed-licence.pdf']);
    expect(doc).toMatchObject({ status: 'failed', chunkCount: 0 });
    expect(doc.error).toBe('File is not a valid PDF (missing %PDF header)');
  });

  it('accepts the genuine sample PDF', async () => {
    const [doc] = await upload([sample(FORM), FORM]);
    expect(doc).toMatchObject({ status: 'ready', mimeType: 'application/pdf', error: null });
  });
});

describe('AnalysisResult schema', () => {
  const finding = {
    id: 'discrepancy-1',
    title: 'Revenue differs across documents',
    detail: 'Form and statement disagree.',
    kind: 'extracted_fact',
    severity: 'high',
    sources: [{ documentId: 'a', documentName: FORM, excerpt: 'Annual Revenue: INR 48,00,000' }],
  } as const;
  const result = (discrepancies: unknown[]) => ({
    perDocument: [],
    comparisonTable: [],
    discrepancies,
    missingInformation: [],
    consolidatedSummary: 'Summary.',
  });

  it('accepts a finding with a source', () => {
    expect(AnalysisResultSchema.safeParse(result([finding])).success).toBe(true);
  });

  it('rejects a finding with an empty sources array', () => {
    const parsed = AnalysisResultSchema.safeParse(result([{ ...finding, sources: [] }]));
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues[0].path).toEqual(['discrepancies', 0, 'sources']);
  });

  it('rejects a finding with no sources field', () => {
    const { sources: _omit, ...noSources } = finding;
    expect(FindingSchema.safeParse(noSources).success).toBe(false);
    expect(AnalysisResultSchema.safeParse(result([noSources])).success).toBe(false);
  });
});

describe('end-to-end analysis with MockProvider on sample-docs', () => {
  it('reports a revenue discrepancy sourced from both the application form and the revenue CSV', async () => {
    const docs = await upload([sample(FORM), FORM], [sample(REVENUE), REVENUE], [sample(LICENCE), LICENCE]);
    expect(docs.map((d) => [d.originalName, d.status])).toEqual([
      [FORM, 'ready'],
      [REVENUE, 'ready'],
      [LICENCE, 'ready'],
    ]);
    const id = Object.fromEntries(docs.map((d) => [d.originalName, d.id]));

    const res = await request(app)
      .post('/api/analyses')
      .send({
        documentIds: docs.map((d) => d.id),
        instruction: 'Highlight discrepancies in names, addresses, licence details or revenue figures',
      });
    expect(res.status).toBe(201);
    const analysis = res.body as AnalysisResponse;
    expect(AnalysisResultSchema.safeParse(analysis.result).success).toBe(true);

    const revenue = analysis.result.discrepancies.filter((d) => /revenue/i.test(d.title));
    expect(revenue).toHaveLength(1);
    expect(revenue[0]).toMatchObject({ kind: 'extracted_fact', severity: 'high' });

    const byDoc = new Map(revenue[0].sources.map((s) => [s.documentId, s]));
    expect(byDoc.get(id[FORM])).toMatchObject({ documentName: FORM });
    expect(byDoc.get(id[FORM])!.excerpt).toContain('48,00,000');
    expect(byDoc.get(id[REVENUE])).toMatchObject({ documentName: REVENUE });
    expect(byDoc.get(id[REVENUE])!.excerpt).toContain('4250000');

    // The comparison table puts the two conflicting figures side by side.
    const row = analysis.result.comparisonTable.find((r) => /revenue/i.test(r.field));
    const values = new Map(row?.values.map((v) => [v.documentId, v.value]));
    expect(values.get(id[FORM])).toContain('48,00,000');
    expect(values.get(id[REVENUE])).toBe('4250000');
    expect(values.get(id[LICENCE])).toBeNull();
  });
});
