import express from 'express';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.js';

const app = express();
app.disable('x-powered-by');
app.use('/api', createApi());
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 4173);
app.listen(port, host, () => console.log(`Kyffhäuser Wettkampfportal: http://${host}:${port}`));
