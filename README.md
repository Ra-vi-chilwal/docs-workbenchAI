Rewrite README.md based on what we actually built, with these sections:
Setup (npm run install:all, cp .env.example .env, npm run dev, npm test; client :5173, server :3001)
Architecture (client -> REST -> server; ingestion: validate -> extract -> chunk -> SQLite; analysis: per-document map -> consolidated reduce -> zod validation; provider: mock default, Gemini optional)
Database schema (point to server/src/db/schema.sql)
Assumptions
Completed functionality
Known limitations (no OCR/images, no auth, single user, synchronous analysis, mock provider is heuristic)
Security considerations (type allow-list + magic bytes, size/count limits, files in memory not on disk, no user filenames used, zod input validation, prompt-injection handling, API key only in .env, no stack traces)
How to productionise (auth, Postgres, S3 storage with virus scan, job queue for async analysis, OCR, embeddings for large docs, rate limiting, LLM tracing and evals)
AI tools used and my decisions (leave a placeholder, I will write it)