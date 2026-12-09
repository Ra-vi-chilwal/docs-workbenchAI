import 'dotenv/config';
import { createProvider } from './analyses/llm';
import { createApp } from './app';
import { config } from './config';
import { openDb } from './db';

const db = openDb(config.dbFile);
const { provider, description } = createProvider(config);
const app = createApp({ db, maxFileMb: config.maxFileMb, llm: provider });

app.listen(config.port, () => {
  console.log(
    `Server listening on http://localhost:${config.port} (max ${config.maxFileMb} MB per file, LLM: ${description})`,
  );
});
