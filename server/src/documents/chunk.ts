export const CHUNK_SIZE = 3000;

/**
 * Splits text into chunks of about `size` characters. Prefers to break at a paragraph,
 * then a line, then a space, as long as the chunk stays at least half the target size.
 */
export function chunkText(input: string, size = CHUNK_SIZE): string[] {
  const text = input.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      const min = start + Math.floor(size / 2);
      for (const sep of ['\n\n', '\n', ' ']) {
        const at = text.lastIndexOf(sep, end);
        if (at >= min) {
          end = at;
          break;
        }
      }
    }
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    start = end;
  }
  return chunks;
}
