import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { prepareSeason } from './season.js';

function encode(root) {
  return JSON.stringify(root, (key, value) => key === 'series' && Array.isArray(value)
    ? { tenths: value.map((n) => Math.round(n * 10)) } : value);
}

export function decodeSeason(text) {
  return JSON.parse(text, (key, value) => key === 'series' && Array.isArray(value?.tenths)
    ? value.tenths.map((n) => n / 10) : value);
}

export function sqliteStore(path, seed) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS portal (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS announcements (event TEXT PRIMARY KEY, pdf BLOB NOT NULL)`);
  db.prepare('INSERT OR IGNORE INTO portal (id, data) VALUES (1, ?)').run(encode(prepareSeason(seed())));
  const read = () => decodeSeason(db.prepare('SELECT data FROM portal WHERE id = 1').get().data);
  const write = db.prepare('UPDATE portal SET data = ? WHERE id = 1');
  if (!!read().mailLogin !== !!seed().mailLogin) throw new Error('Für Demo und Mailbetrieb getrennte Datenbanken verwenden.');
  return {
    read,
    pdf: (id) => db.prepare('SELECT pdf FROM announcements WHERE event=?').get(id)?.pdf,
    update(req, change) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = change(read());
        if (req.path === '/reset') db.exec('DELETE FROM announcements');
        if (result.pdf) db.prepare('INSERT OR REPLACE INTO announcements VALUES (?, ?)').run(result.demo.id, result.pdf);
        write.run(encode(result.root));
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  };
}
