import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import pg from 'pg';
import { prepareSeason } from './season.js';
import { decodeSeason } from './storage.js';

// Parent tables precede their dependents. Identifiers are constants, never user input.
const keys = {
  portal_meta: 'id', clubs: 'name', members: 'number', member_roles: 'member,role',
  championships: 'id', venues: 'place', event_days: 'id', disciplines: 'event,id',
  scoring_classes: 'event,discipline,pos', slots: 'event,id', registrations: 'event,member',
  starts: 'number', controls: 'start_number', results: 'start_number', score_series: 'start_number,pos',
  invoices: 'event,member', qualifications: 'event,member',
};
const tables = Object.keys(keys);
const select = `SELECT ${tables.map((table) =>
  `(SELECT coalesce(json_agg(t${['members','member_roles','championships','event_days','disciplines','scoring_classes','slots','starts','score_series'].includes(table) ? ' ORDER BY pos' : ''}), '[]') FROM ${table} t) AS ${table}`
).join(',')}, (SELECT coalesce(json_agg(data ORDER BY id), '[]') FROM
  (SELECT id,data FROM audit_log ORDER BY id DESC LIMIT 2000) recent) AS audit`;

function split({ members, events, audit, championships, ...meta }) {
  const rows = Object.fromEntries(tables.map((name) => [name, []]));
  rows.portal_meta.push({ id: 1, data: meta });
  rows.clubs = [...new Set(members.map((m) => m.club))].map((name) => ({ name }));
  members.forEach(({ number, club, roles, ...data }, pos) => {
    rows.members.push({ number, club, pos, data });
    roles.forEach((role, pos) => rows.member_roles.push({ member: number, role, pos }));
  });
  rows.championships = championships.map((c, pos) => ({ ...c, pos }));
  rows.venues = [...new Set(events.map((d) => d.config.event.place))].map((place) => ({ place }));
  events.forEach(({ id: event, series: championship, config, registrations, exceptions, ...day }, pos) => {
    const { disciplines, slots, event: { place, date: scheduled, title, ...info }, ...settings } = config;
    rows.event_days.push({ id: event, championship, place, scheduled, title, pos,
      data: { day, info, settings, hasExceptions: !!exceptions } });
    disciplines.forEach(({ id, classes, ...data }, pos) => {
      rows.disciplines.push({ event, id, pos, data });
      classes.forEach((data, pos) => rows.scoring_classes.push({ event, discipline: id, pos, data }));
    });
    slots.forEach(({ id, minutes, disciplineId: discipline, ...data }, pos) =>
      rows.slots.push({ event, id, minutes, discipline, pos, data }));
    for (const [member, data] of Object.entries(exceptions ?? {})) rows.qualifications.push({ event, member, data });
    for (const [member, { entries, invoice, status, ...data }] of Object.entries(registrations)) {
      rows.registrations.push({ event, member, status, data });
      if (invoice) {
        const { number, ...data } = invoice;
        rows.invoices.push({ event, member, number, data });
      }
      entries.forEach(({ startNumber: number, slotId: slot, lane, checked, present, targets, handedOver, series, revision, absent, ...data }, pos) => {
        rows.starts.push({ number, event, member, slot, lane, pos, data });
        if ([checked, present, targets].some((v) => v !== undefined))
          rows.controls.push({ start_number: number, data: { checked, present, targets, handedOver } });
        if (series || revision || absent !== undefined) {
          rows.results.push({ start_number: number, revision: revision ?? 0, data: { absent, hasSeries: !!series } });
          series?.forEach((score, pos) => rows.score_series.push({ start_number: number, pos, tenths: Math.round(score * 10) }));
        }
      });
    }
  });
  return JSON.parse(JSON.stringify(rows));
}

function join(rows) {
  const members = new Map(rows.members.map(({ number, club, data }) => [number, { number, club, roles: [], ...data }]));
  for (const r of rows.member_roles) members.get(r.member).roles.push(r.role);
  const days = new Map(rows.event_days.map(({ id, championship, place, scheduled, title, data }) => [id, {
    ...data.day, id, series: championship, registrations: {}, ...(data.hasExceptions ? { exceptions: {} } : {}),
    config: { ...data.settings, event: { ...data.info, title, place, date: scheduled }, disciplines: [], slots: [] },
  }]));
  for (const r of rows.disciplines) days.get(r.event).config.disciplines.push({ id: r.id, ...r.data, classes: [] });
  for (const r of rows.scoring_classes) days.get(r.event).config.disciplines.find((d) => d.id === r.discipline).classes.push(r.data);
  for (const r of rows.slots) days.get(r.event).config.slots.push({ id: r.id, disciplineId: r.discipline, minutes: r.minutes, ...r.data });
  for (const r of rows.qualifications) days.get(r.event).exceptions[r.member] = r.data;
  for (const r of rows.registrations) days.get(r.event).registrations[r.member] = { ...r.data, status: r.status, entries: [] };
  for (const r of rows.invoices) days.get(r.event).registrations[r.member].invoice = { number: r.number, ...r.data };
  const starts = new Map();
  for (const r of rows.starts) {
    const entry = { ...r.data, slotId: r.slot, startNumber: r.number, lane: r.lane };
    days.get(r.event).registrations[r.member].entries.push(entry);
    starts.set(r.number, entry);
  }
  for (const r of rows.controls) Object.assign(starts.get(r.start_number), r.data);
  for (const r of rows.results) {
    const entry = starts.get(r.start_number);
    if (r.revision) entry.revision = r.revision;
    if (r.data.hasSeries) entry.series = [];
    if (r.data.absent !== undefined) entry.absent = r.data.absent;
  }
  for (const r of rows.score_series) starts.get(r.start_number).series.push(r.tenths / 10);
  const championships = rows.championships.filter((c) => c.name).map(({ pos, ...c }) => c);
  return { ...rows.portal_meta[0].data, championships, members: [...members.values()], events: [...days.values()], audit: rows.audit };
}

async function persist(client, before, after, audit) {
  const writes = [];
  for (const table of [...tables].reverse()) {
    const pk = keys[table].split(',');
    const key = (row) => JSON.stringify(pk.map((k) => row[k]));
    const old = new Map((before?.[table] ?? []).map((r) => [key(r), r]));
    const changes = after[table].filter((r) => {
      const previous = old.get(key(r));
      old.delete(key(r));
      return !isDeepStrictEqual(previous, r);
    });
    if (old.size) await client.query(`DELETE FROM ${table} t USING jsonb_populate_recordset(NULL::${table},$1) x
      WHERE ${pk.map((k) => `t.${k}=x.${k}`).join(' AND ')}`, [JSON.stringify([...old.values()])]);
    if (changes.length) writes.unshift([table, changes]);
  }
  for (const [table, changes] of writes) {
    const updates = Object.keys(changes[0]).filter((k) => !keys[table].split(',').includes(k));
    await client.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table},$1)
      ON CONFLICT (${keys[table]}) DO ${updates.length ? 'UPDATE SET ' + updates.map((k) => `${k}=excluded.${k}`).join(',') : 'NOTHING'}`,
    [JSON.stringify(changes)]);
  }
  if (audit.length) await client.query('INSERT INTO audit_log(data) SELECT value FROM jsonb_array_elements($1)', [JSON.stringify(audit)]);
}

function importSource(path, seed) {
  if (!path || !existsSync(path)) return { root: seed(), pdfs: [] };
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec('BEGIN');
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    const root = decodeSeason(db.prepare('SELECT data FROM portal WHERE id=1').get().data);
    const pdfs = db.prepare("SELECT name FROM sqlite_master WHERE name='announcements'").get()
      ? db.prepare('SELECT * FROM announcements').all() : [];
    return { root, pdfs };
  } finally { db.close(); }
}

export async function postgresStore(options, seed, path) {
  const pool = new pg.Pool(options);
  // pg removes disconnected idle clients itself, but an unhandled pool error
  // would stop the HTTP server and invalidate every session during a DB restart.
  pool.on('error', (error) => console.error('PostgreSQL-Verbindung unterbrochen:', error.code ?? error.message));
  async function transaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const value = await fn(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  const read = async (client = pool) => join((await client.query(select)).rows[0]);
  const pdf = async (id, client = pool) => (await client.query('SELECT pdf FROM announcements WHERE event=$1', [id])).rows[0]?.pdf;
  try {
    await transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(27021)');
      await client.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
      const meta = (await client.query('SELECT data FROM portal_meta')).rows[0];
      if (!meta) {
        const source = importSource(path, seed);
        const root = prepareSeason(JSON.parse(JSON.stringify(source.root)));
        assert.equal(!!root.mailLogin, !!seed().mailLogin, 'Demo und Mailbetrieb benötigen getrennte Datenbanken.');
        await persist(client, null, split(root), root.audit);
        for (const file of source.pdfs) {
          await client.query('INSERT INTO announcements VALUES ($1,$2)', [file.event, file.pdf]);
          assert.ok(Buffer.from(file.pdf).equals(await pdf(file.event, client)));
        }
        assert.ok(isDeepStrictEqual(await read(client), root), 'Datenübernahme unvollständig. Abbruch.');
      } else {
        assert.equal(!!meta.data.mailLogin, !!seed().mailLogin, 'Demo und Mailbetrieb benötigen getrennte Datenbanken.');
        if ((await client.query(`SELECT 1 FROM championships WHERE name IS NULL
          UNION ALL SELECT 1 FROM disciplines WHERE NOT data ? 'program' LIMIT 1`)).rowCount) {
          const legacy = await read(client);
          const before = split(legacy);
          await persist(client, before, split(prepareSeason(legacy)), []);
        }
      }
      await client.query(`ALTER TABLE championships ALTER COLUMN name SET NOT NULL,
        ALTER COLUMN kind SET NOT NULL, ALTER COLUMN year SET NOT NULL, ALTER COLUMN pos SET NOT NULL`);
    });
  } catch (error) { await pool.end(); throw error; }
  return {
    read, pdf, close: () => pool.end(),
    update: (req, change) => transaction(async (client) => {
      // Scoring different starts may proceed in parallel. Publication and booking require exclusive access.
      if (['/reserve', '/result'].includes(req.path)) {
        await client.query('SELECT pg_advisory_xact_lock_shared(27021)');
        // Concurrent submissions must see previously used targets and device result IDs.
        if (req.path === '/result' && (req.body.targets || req.body.device))
          await client.query('SELECT pg_advisory_xact_lock(27022, hashtext($1))', [req.query.event || 'main']);
        await client.query('SELECT number FROM starts WHERE event=$1 AND member=$2 AND slot=$3 FOR UPDATE',
          [req.query.event || 'main', req.body.number, req.body.slotId]);
      } else await client.query('SELECT pg_advisory_xact_lock(27021)');
      const root = await read(client);
      const before = split(root);
      const lastAudit = root.audit.at(-1);
      const result = change(root);
      if (req.path === '/reset') await client.query('DELETE FROM announcements; DELETE FROM audit_log');
      // Delivery, reports, leases and password changes do not append an audit event.
      // Compare object identity: the rolling window keeps the same length at 2,000.
      const latest = result.root.audit.at(-1);
      await persist(client, before, split(result.root), latest && latest !== lastAudit ? [latest] : []);
      if (result.pdf) await client.query('INSERT INTO announcements VALUES ($1,$2) ON CONFLICT(event) DO UPDATE SET pdf=excluded.pdf',
        [result.demo.id, result.pdf]);
      return result;
    }),
  };
}
