import { backup, DatabaseSync } from 'node:sqlite';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

export async function saveBackup(path, folder, keep = 14) {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path, { readOnly: true });
  const file = `portal-${new Date().toISOString().replaceAll(':', '-')}.sqlite`;
  const temp = join(folder, `${file}.part`);
  try {
    await backup(db, temp);
    await rename(temp, join(folder, file));
    const files = (await readdir(folder)).filter((name) => /^portal-\d{4}-\d\d-\d\dT[\d.-]+Z\.sqlite$/.test(name)).sort();
    for (const old of files.slice(0, -keep)) await rm(join(folder, old));
  } finally {
    db.close();
    await rm(temp, { force: true });
  }
}
