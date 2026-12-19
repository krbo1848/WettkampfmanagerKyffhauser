import express from 'express';
import { fileURLToPath } from 'node:url';
import { configuredApi } from './api.js';
import { saveBackup } from './backup.js';

const app = express();
app.disable('x-powered-by');
const postgres = process.env.KYFF_STORAGE === 'postgres';
app.use('/api', await configuredApi());
if (!postgres && process.env.KYFF_BACKUP_DIR) {
  const run = () => saveBackup(process.env.KYFF_DATABASE ?? '.data/portal.sqlite', process.env.KYFF_BACKUP_DIR)
    .catch((error) => console.error('Sicherung fehlgeschlagen:', error.message));
  run();
  setInterval(run, 86400000).unref();
}
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 4173);
app.listen(port, host, () => console.log(`Kyffhäuser Wettkampfportal: http://${host}:${port}`));
