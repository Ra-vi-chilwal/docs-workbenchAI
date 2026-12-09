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



decision :

we have used palin UI in the frontend also i have used the we have only 2 APi call we donow need the complex things thats why have not used react query (cahceh+ inbuild loader , error,data ) handler or redux 

use the react 18 + vite 

in the server :

we have used the sqllite-3 becuase using this zero setup and we donot have much time that why before the i was plain use the postgre neon but its small project that why we are used this 

also not added any login auth things becuase not mentioned in the POC file 

Testing

vitest :
fast typeScript without config 
superTest : for testing API endpint 

for implimention : we donot used any type fo AI mode and extractor for (pdf/csv/txt)

