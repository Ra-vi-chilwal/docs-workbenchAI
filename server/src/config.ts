import { fileURLToPath } from 'node:url';

export const config = {
  port: Number(process.env.PORT) || 3001,
  maxFileMb: Number(process.env.MAX_FILE_MB) || 5,
  dbFile: process.env.DB_FILE || fileURLToPath(new URL('../data.db', import.meta.url)),
};
