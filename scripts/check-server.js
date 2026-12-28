import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { request } from 'node:https';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

const project = `probe-${randomUUID()}`;
const external = resolve('.data', project);
const env = { ...process.env, KYFF_EXTERNAL_BACKUP: external, KYFF_DOMAIN: 'portal.test', KYFF_PRIVACY_URL: 'https://example.test/datenschutz',
  KYFF_PG_PASSWORD: randomUUID(), KYFF_ADMIN_NUMBER: '8877', KYFF_ADMIN_BIRTHDATE: '1980-01-01',
  KYFF_SMTP_URL: 'smtps://portal.test:1025', KYFF_FROM: 'portal@example.test', KYFF_ADMIN_EMAIL: 'admin@example.test' };
function compose(...args) {
  return execFileSync('docker', ['compose', '-p', project, '-f', 'compose.yaml', '-f', 'compose.server.yaml',
    '-f', 'scripts/compose.test.yaml', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
}

mkdirSync(external, { recursive: true });
writeFileSync(resolve(external, '.kyff-backup'), '');
try {
  compose('up', '-d', '--no-deps', 'proxy');
  const proxy = (...args) => compose('exec', '-T', 'proxy', ...args);
  // Use Caddy's isolated test CA for HTTPS and the test mailbox, never trust it on the host.
  proxy('sh', '-ec', `for i in $(seq 1 30); do
      if test -s /data/caddy/certificates/local/portal.test/portal.test.crt; then
        cp /data/caddy/pki/authorities/local/root.crt /ca/
        chmod 644 /ca/root.crt
        cp /data/caddy/certificates/local/portal.test/portal.test.* /smtp/
        exit 0
      fi
      sleep 1
    done
    exit 1`);
  const ca = proxy('cat', '/ca/root.crt');
  compose('up', '--build', '--wait', '--wait-timeout', '180');
  const port = Number(compose('port', 'proxy', '443').split(':').at(-1));
  const mailbox = `http://${compose('port', 'mailbox', '8025')}/api/v1`;
  let cookie = '';
  function api(path, body) {
    return new Promise((ok, fail) => {
      const req = request({ host: '127.0.0.1', port, ca, servername: 'portal.test', path: `/api/${path}`,
        headers: { host: 'portal.test', 'Content-Type': 'application/json', cookie }, method: body ? 'POST' : 'GET' },
      (res) => {
        let text = '';
        res.setEncoding('utf8').on('data', (part) => { text += part; }).on('end', () => {
          try { ok({ status: res.statusCode, data: JSON.parse(text), headers: res.headers }); } catch (e) { fail(e); }
        });
      });
      req.on('error', fail);
      req.end(JSON.stringify(body));
    });
  }
  const first = await api('state');
  assert.equal(first.data.mailLogin, true);
  assert.equal(first.data.session, null);
  assert.equal(first.data.privacy, env.KYFF_PRIVACY_URL);
  assert.equal(first.data.config, undefined);
  assert.equal((await api('announcement')).status, 401);
  assert.equal(first.headers['cache-control'], 'no-store');
  assert.ok(first.headers['strict-transport-security']);
  const credentials = { number: env.KYFF_ADMIN_NUMBER, birthDate: env.KYFF_ADMIN_BIRTHDATE };
   const challenge = await api('login', credentials);
   assert.equal(challenge.data.challenge, true);
   const challengeHeader = challenge.headers['set-cookie'][0];
   for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict']) assert.ok(challengeHeader.includes(flag));
   cookie = challengeHeader.split(';')[0];
  let message;
  for (let i = 0; i < 30 && !message; i++) {
    const inbox = await (await fetch(`${mailbox}/messages`)).json();
    message = inbox.messages[0];
    if (!message) await delay(500);
  }
  assert.equal(message?.To[0].Address, env.KYFF_ADMIN_EMAIL);
  const mail = await (await fetch(`${mailbox}/message/${message.ID}`)).json();
  const code = mail.Text.match(/\b\d{6}\b/)?.[0];
  assert.ok(code);
  const login = await api('login', { ...credentials, code });
  assert.equal(login.data.session.role, 'admin');
  const header = login.headers['set-cookie'][0];
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict']) assert.ok(header.includes(flag));
  cookie = header.split(';')[0];
  assert.equal((await api('login', { ...credentials, code })).status, 401);
  assert.equal((await api('reset', {})).status, 403);
  assert.equal((await api('logout', {})).status, 200);
  assert.equal((await api('state')).data.session, null);
  console.log('HTTPS, SMTPS, Einmalcode, Sitzung und Mailbetrieb geprüft.');
  const backup = (...args) => compose('exec', '-T', 'backup', ...args);
  const file = backup('find', '/external', '-name', 'portal-*.dump').split('\n')[0];
  assert.ok(file);
  backup('createdb', '-h', 'db', '-U', 'portal', 'probe_restore');
  backup('pg_restore', '--exit-on-error', '--no-owner', '-h', 'db', '-U', 'portal', '-d', 'probe_restore', file);
  assert.equal(backup('psql', '-h', 'db', '-U', 'portal', '-d', 'probe_restore', '-Atc',
    `SELECT data->>'mailLogin', (SELECT count(*) FROM event_days) FROM portal_meta`), 'true|1');
  console.log('Zweite Sicherung aus dem Testverzeichnis wiederhergestellt.');
  console.log(compose('run', '--rm', '--no-deps', '-v', `${resolve('scripts')}:/app/scripts:ro`, 'web', 'node', 'scripts/rehearsal.js'));
} catch (error) {
  compose('logs', '--tail', '12', 'proxy', 'web', 'backup', 'mailbox').split('\n').forEach((line) => console.error(line));
  throw error;
} finally {
  compose('down', '--volumes');
  rmSync(external, { recursive: true, force: true });
}
