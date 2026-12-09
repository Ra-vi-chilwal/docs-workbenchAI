import 'dotenv/config';
import { createApp } from './app';
import { config } from './config';
import { openDb } from './db';

const db = openDb(config.dbFile);
const app = createApp({ db, maxFileMb: config.maxFileMb });

app.listen(config.port, () => {
  console.log(`Server listening on http://localhost:${config.port} (max ${config.maxFileMb} MB per file)`);
});
