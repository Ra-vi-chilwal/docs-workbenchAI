import Papa from 'papaparse';
import { decodeUtf8, ExtractionError, type Extractor } from './types';

/** Turns each CSV row into a line like "Row 1: name: Ada; role: Engineer". */
export class CsvExtractor implements Extractor {
  supports(ext: string) {
    return ext === '.csv';
  }
  async extract(buf: Buffer) {
    const parsed = Papa.parse<Record<string, string>>(decodeUtf8(buf), {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
    });
    const fields = (parsed.meta.fields ?? []).filter(Boolean);
    if (fields.length === 0) throw new ExtractionError('CSV has no header row');

    return parsed.data
      .map((row, i) => {
        const cells = fields
          .map((f) => [f, (row[f] ?? '').trim()] as const)
          .filter(([, v]) => v !== '')
          .map(([f, v]) => `${f}: ${v}`);
        return cells.length ? `Row ${i + 1}: ${cells.join('; ')}` : '';
      })
      .filter(Boolean)
      .join('\n');
  }
}
