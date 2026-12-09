import { decodeUtf8, type Extractor } from './types';

export class TextExtractor implements Extractor {
  supports(ext: string) {
    return ext === '.txt';
  }
  async extract(buf: Buffer) {
    return decodeUtf8(buf);
  }
}
