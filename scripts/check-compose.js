import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// Use a fresh project so the test cannot change the installation's data or backups.
const project = `kyff-test-${randomUUID()}`;
const env = { ...process.env, KYFF_PG_PASSWORD: randomUUID(), KYFF_AUTH: 'demo', KYFF_SCENARIO: 'season', WEB_PORT: '0' };
function compose(...args) {
  return execFileSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args],
    { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
}

compose('config', '--quiet');
try {
  compose('up', '--build', '--wait', '--wait-timeout', '180');
  const address = compose('port', 'web', '8080');
  // Synchronous Compose calls can outlast the HTTP keep-alive timeout.
  const headers = { Connection: 'close' };
  const response = await fetch(`http://${address}/api/state`, { headers });
  assert.ok(response.ok);
  const state = await response.json();
  assert.equal(state.championships.length, 2);
  assert.equal(state.events.length, 6);
  const backup = (...args) => compose('exec', '-T', 'backup', ...args);
  let file;
  for (let i = 0; i < 30 && !file; i++) {
    file = backup('find', '/backups', '-name', 'portal-*.dump').split('\n')[0];
    if (!file) await delay(1000);
  }
  assert.ok(file, 'Keine fertige PostgreSQL-Sicherung gefunden.');
  backup('createdb', '-h', 'db', '-U', 'portal', 'restore_test');
  backup('pg_restore', '--exit-on-error', '--no-owner', '-h', 'db', '-U', 'portal', '-d', 'restore_test', file);
  const counts = (db) => backup('psql', '-h', 'db', '-U', 'portal', '-d', db, '-Atc',
    `SELECT (SELECT count(*) FROM championships), (SELECT count(*) FROM event_days),
      (SELECT count(*) FROM members), (SELECT count(DISTINCT number) FROM starts), (SELECT count(*) FROM score_series)`);
  assert.equal(counts('wettkampf'), '2|6|5|6|6');
  assert.equal(counts('restore_test'), counts('wettkampf'));
  const login = await fetch(`http://${address}/api/login`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ number: '1001', birthDate: '1980-01-01' }),
  });
  assert.equal((await login.json()).session.number, '1001');
  const cookie = login.headers.get('set-cookie').split(';')[0];
  compose('restart', 'db');
  compose('up', '-d', '--wait', '--wait-timeout', '90', 'db');
  const resumed = await fetch(`http://${address}/api/state`, { headers: { ...headers, cookie } });
  assert.ok(resumed.ok);
  assert.equal((await resumed.json()).session?.number, '1001', 'Sitzung ging beim Datenbankneustart verloren.');
  console.log('Compose, Saison, Wiederherstellung und Sitzung nach Datenbankneustart erfolgreich geprüft.');
} finally {
  compose('down', '--volumes');
}
