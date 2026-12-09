CREATE TABLE IF NOT EXISTS documents (
  id            TEXT PRIMARY KEY,
  original_name TEXT,
  mime_type     TEXT,
  size_bytes    INTEGER,
  status        TEXT,
  error         TEXT,
  created_at    TEXT
);

CREATE TABLE IF NOT EXISTS chunks (
  id          TEXT PRIMARY KEY,
  document_id TEXT REFERENCES documents(id),
  idx         INTEGER,
  text        TEXT
);

CREATE INDEX IF NOT EXISTS idx_chunks_document ON chunks(document_id, idx);

CREATE TABLE IF NOT EXISTS analyses (
  id           TEXT PRIMARY KEY,
  instruction  TEXT,
  document_ids TEXT,
  result_json  TEXT,
  created_at   TEXT
);
