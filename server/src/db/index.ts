import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export type Db = Database.Database;

/** Opens the database and applies the schema. Pass ':memory:' for tests. */
export function openDb(file: string): Db {
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.exec(schema);
  return db;
}
