// Mirrors the server's limits (server/src/config.ts maxFileMb, documents/routes.ts MAX_FILES).
// The server still validates everything; these checks only give faster feedback.
export const ALLOWED_EXTENSIONS = ['.pdf', '.txt', '.csv'] as const;
export const MAX_FILE_MB = Number(import.meta.env.VITE_MAX_FILE_MB) || 5;
export const MAX_FILES_PER_REQUEST = 10;

export const ACCEPT_ATTR = ALLOWED_EXTENSIONS.join(',');

export function extensionOf(name: string) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i).toLowerCase() : '';
}

/** Returns a human-readable reason the file is rejected, or null if it may be uploaded. */
export function validateFile(file: File): string | null {
  const ext = extensionOf(file.name);
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return `Unsupported file type "${ext || 'none'}". Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`;
  }
  if (file.size === 0) return 'File is empty';
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    return `File is ${formatBytes(file.size)}; the limit is ${MAX_FILE_MB} MB`;
  }
  return null;
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// Mirrors ANALYSIS_LIMITS in shared/types.ts. Not imported at runtime because that module pulls in zod.
export const ANALYSIS = { maxDocuments: 10, minInstructionChars: 5, maxInstructionChars: 2000 } as const;
