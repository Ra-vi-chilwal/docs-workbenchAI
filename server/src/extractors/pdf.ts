// Import the library entry directly: the package index runs a debug block that reads a test file.
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { ExtractionError, type Extractor } from './types';

export function hasPdfMagic(buf: Buffer) {
  return buf.subarray(0, 4).toString('latin1') === '%PDF';
}

export class PdfExtractor implements Extractor {
  supports(ext: string) {
    return ext === '.pdf';
  }
  async extract(buf: Buffer) {
    if (!hasPdfMagic(buf)) throw new ExtractionError('File is not a valid PDF (missing %PDF header)');
    try {
      // pdf-parse's bundled pdf.js (v1.10) misreads Node Buffers: object offsets resolve to the
      // wrong bytes ("bad XRef entry"). A plain Uint8Array copy is read correctly.
      const { text } = await pdfParse(new Uint8Array(buf) as unknown as Buffer);
      return text;
    } catch {
      throw new ExtractionError('PDF could not be read (it may be corrupted or encrypted)');
    }
  }
}
