import { CsvExtractor } from './csv';
import { PdfExtractor } from './pdf';
import { TextExtractor } from './text';
import type { Extractor } from './types';

export * from './types';

export const extractors: Extractor[] = [new PdfExtractor(), new TextExtractor(), new CsvExtractor()];

export const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
};

export function findExtractor(ext: string): Extractor | undefined {
  return extractors.find((e) => e.supports(ext));
}
