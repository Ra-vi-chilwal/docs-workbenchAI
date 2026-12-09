import { fileURLToPath } from 'node:url';

export const config = {
  port: Number(process.env.PORT) || 3001,
  maxFileMb: Number(process.env.MAX_FILE_MB) || 5,
  /** "mock" (default) or "gemini". Gemini is used only when GEMINI_API_KEY is also set. */
  llmProvider: (process.env.LLM_PROVIDER || 'mock').trim().toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  dbFile: process.env.DB_FILE || fileURLToPath(new URL('../data.db', import.meta.url)),
};
