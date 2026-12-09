import { describe, expect, it } from 'vitest';
import { chunkText } from '../src/documents/chunk';

describe('chunkText', () => {
  it('returns no chunks for blank text', () => {
    expect(chunkText('  \n\n \t ')).toEqual([]);
  });

  it('keeps short text as one chunk', () => {
    expect(chunkText('hello world')).toEqual(['hello world']);
  });

  it('splits long text into chunks of at most the target size, losing no words', () => {
    const words = Array.from({ length: 2000 }, (_, i) => `word${i}`);
    const chunks = chunkText(words.join(' '), 3000);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(3000);
    expect(chunks.join(' ').split(' ')).toEqual(words);
  });

  it('prefers paragraph boundaries', () => {
    const para = 'a'.repeat(2000);
    expect(chunkText(`${para}\n\n${para}`, 3000)).toEqual([para, para]);
  });

  it('hard-cuts text with no whitespace', () => {
    expect(chunkText('x'.repeat(7000), 3000).map((c) => c.length)).toEqual([3000, 3000, 1000]);
  });
});
