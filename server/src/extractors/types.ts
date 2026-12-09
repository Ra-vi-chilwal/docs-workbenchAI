export interface Extractor {
  supports(ext: string): boolean;
  extract(buf: Buffer): Promise<string>;
}

/** An extraction failure whose message is safe to store and show to the user. */
export class ExtractionError extends Error {}

/** Decodes UTF-8 strictly so binary or wrongly-encoded files fail instead of becoming garbage. */
export function decodeUtf8(buf: Buffer): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    throw new ExtractionError('File is not valid UTF-8 text');
  }
  if (text.includes('\u0000')) throw new ExtractionError('File appears to be binary, not text');
  return text.replace(/^﻿/, '');
}
