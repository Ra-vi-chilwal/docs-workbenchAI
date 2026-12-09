import { describe, expect, it } from 'vitest';
import { CsvExtractor } from '../src/extractors/csv';
import { PdfExtractor } from '../src/extractors/pdf';
import { TextExtractor } from '../src/extractors/text';
import { ExtractionError } from '../src/extractors/types';
import { makePdf } from './helpers';

describe('TextExtractor', () => {
  const ex = new TextExtractor();
  it('decodes UTF-8 and strips the BOM', async () => {
    expect(await ex.extract(Buffer.from('﻿héllo', 'utf8'))).toBe('héllo');
  });
  it('rejects invalid UTF-8', async () => {
    await expect(ex.extract(Buffer.from([0xff, 0xfe, 0x00, 0x41]))).rejects.toThrow(ExtractionError);
  });
  it('rejects binary content', async () => {
    await expect(ex.extract(Buffer.from('abc\u0000def'))).rejects.toThrow(/binary/);
  });
});

describe('CsvExtractor', () => {
  const ex = new CsvExtractor();
  it('turns rows into readable lines and skips empty cells', async () => {
    const csv = 'name, role ,team\nAda,Engineer,\n\nGrace,Admiral,Navy\n';
    expect(await ex.extract(Buffer.from(csv))).toBe(
      'Row 1: name: Ada; role: Engineer\nRow 2: name: Grace; role: Admiral; team: Navy',
    );
  });
  it('handles quoted fields with commas', async () => {
    expect(await ex.extract(Buffer.from('q,a\n"Hi, there","yes"'))).toBe('Row 1: q: Hi, there; a: yes');
  });
});

describe('PdfExtractor', () => {
  const ex = new PdfExtractor();
  it('extracts text from a real PDF', async () => {
    expect(await ex.extract(makePdf('Quarterly revenue grew'))).toContain('Quarterly revenue grew');
  });
  it('rejects files without %PDF magic bytes', async () => {
    await expect(ex.extract(Buffer.from('not a pdf'))).rejects.toThrow(/missing %PDF header/);
  });
  it('rejects a corrupted PDF with a clear message', async () => {
    await expect(ex.extract(Buffer.from('%PDF-1.4\ngarbage'))).rejects.toThrow(/could not be read/);
  });
});
