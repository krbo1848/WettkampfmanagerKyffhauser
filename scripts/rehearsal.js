import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import express from 'express';
import pg from 'pg';
import { createApi } from '../server/api.js';
import { postgresStore } from '../server/postgres.js';
import { newSeason, prepareSeason } from '../server/season.js';
import { siegenDemo } from '../server/siegen.js';
import { starts, teams } from '../server/results.js';
import { eligibleClass } from '../src/demo.js';
import { programFor } from '../src/scoring.js';

function rehearsal() {
  const root = newSeason(siegenDemo(), true);
  root.members = Array.from({ length: 500 }, (_, i) => ({
    number: String(20000 + i), name: `Testperson ${i}`, club: `Testverein ${i % 20}`,
    birthDate: '1955-01-01', division: 'm', roles: ['member'],
  }));
  for (const day of root.events) {
    day.registrations = {};
    day.publication = 'preliminary';
    const { config } = day;
    const add = (i, id, index, team, open) => {
      const member = root.members[i];
      const d = config.disciplines.find((item) => item.id === id);
      const slot = config.slots.filter((s) => s.disciplineId === id)[Math.floor(index / d.capacity)];
      const lane = (d.firstLane ?? 1) + index % d.capacity;
      const category = eligibleClass(d, config.event.date, member);
      assert.ok(category);
      const program = programFor(d, category);
      const reg = day.registrations[member.number] ??= { status: 'released', entries: [] };
      reg.entries.push({ slotId: slot.id, lane, category, program, fee: d.fee, teamRequested: !!team,
        ...(team && { team }), ...(!open && { checked: true, present: true,
          series: Array(program.blocks).fill(80 + i % 17) }) });
    };
    if (config.event.title.includes('Siegen')) {
      for (let i = 0; i < 40; i++) add(i, 'gk-l2', i, null, false);
    } else {
      const second = ['2026-06-28', '2026-09-06'].includes(day.id);
      // 30 teams per championship. Spread all three members across both dates.
      const teamMembers = Array.from({ length: 30 }, (_, team) => {
        const first = 40 + team % 20 + (team >= 20 ? 60 : 0);
        return [first, first + 20, first + 40];
      }).flat();
      const order = [...teamMembers, ...Array.from({ length: 210 }, (_, n) => n + 40).filter((n) => !teamMembers.includes(n))];
      for (let j = 0; j < 105; j++) {
        const k = j * 2 + Number(second);
        add(order[k], k < 90 ? 'lg' : 'lga', j, k < 90 ? (k < 60 ? 'M1' : 'M2') : null, j < 5);
      }
      for (let j = 0; j < 25; j++) add(j < 20 ? j + (second ? 20 : 0) : order[2 * (j - 20) + Number(!second)], 'kk', j, null, false);
    }
  }
  return prepareSeason(root);
}

async function exercise(url, root, store) {
  const event = '2026-06-27';
  const all = root.events.flatMap((day) => starts({ ...day, members: root.members }));
  const groups = teams(all);
  assert.deepEqual([new Set(root.members.map((m) => m.club)).size, root.members.length,
    new Set(all.map((r) => r.member.number)).size, all.length, groups.length, root.events.length],
  [20, 500, 250, 600, 60, 6]);
  assert.ok(groups.every((g) => g.length === 3 && new Set(g.map((r) => r.day.id)).size === 2));
  const cards = all.filter((r) => r.day.id === event && !r.series);
  assert.equal(cards.length, 5);
  async function login(number) {
    let cookie = '';
    async function send(path, body, expected = 200) {
      const response = await fetch(`${url}/api/${path}?event=${event}`, { headers: { cookie, 'Content-Type': 'application/json' },
        method: body ? 'POST' : 'GET', body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      const data = await response.json();
      assert.equal(response.status, expected, data.error);
      if (path === 'login') cookie = response.headers.get('set-cookie').split(';')[0];
      return data;
    }
    const state = await send('login', { number, birthDate: number.startsWith('9') ? '1980-01-01' : '1955-01-01' });
    assert.equal(state.session.number, number);
    return send;
  }
  const viewers = await Promise.all(root.members.slice(0, 100).map((m) => login(m.number)));
  const desks = await Promise.all(cards.map(() => login('9007')));
  const state = await login('9002');
  const before = (await state('state')).closing;
  assert.equal(before.open, 10);
  assert.ok(before.unranked > 0);
  await state('publish', { stage: 'final', version: before.version }, 409);
  const ids = cards.map((r, i) => ({ number: r.member.number, slotId: r.slot.id, startNumber: r.startNumber,
    station: `PC ${i}`, desk: randomUUID(), revision: 0 }));
  await desks[0]('reserve', { ...ids[0], action: 'open' });
  await desks[1]('reserve', { ...ids[0], action: 'open' }, 409);
  const times = [];
  async function view(send, i) {
    const start = performance.now();
    const snapshot = await send('state');
    times.push(performance.now() - start);
    assert.equal(snapshot.session.number, root.members[i].number);
    assert.equal(snapshot.members.length, 1);
    assert.ok(snapshot.combined.length);
    assert.equal(snapshot.audit, undefined);
  }
  const start = performance.now();
  await Promise.all([...viewers.map(view), ...desks.map(async (send, i) => {
    const id = ids[i];
    if (i) await send('reserve', { ...id, action: 'open' });
    const input = { ...id, present: true, checked: true, absent: false, targets: '', series: [90, 91, 92] };
    if (!i) await send('result', { ...input, series: [101, 91, 92] }, 400);
    await send('result', input);
  })]);
  const elapsed = Math.round(performance.now() - start);
  await Promise.all(viewers.map(view));
  const after = (await state('state')).closing;
  assert.equal(after.open, 5);
  const saved = await store.read();
  for (const id of ids) {
    const row = saved.events.find((d) => d.id === event).registrations[id.number].entries.find((e) => e.startNumber === id.startNumber);
    assert.equal(row.revision, 1);
    assert.deepEqual(row.series, [90, 91, 92]);
  }
  times.sort((a, b) => a - b);
  console.log(`20 Vereine, 500 Mitglieder, 250 Teilnehmer, 600 Starts, 60 Teams, 6 Tage.
100 Betrachter + 5 parallele Erfassungen: ${elapsed} ms. 200 Abrufe: Median ${Math.round(times[99])} ms, p95 ${Math.round(times[189])} ms, Maximum ${Math.round(times.at(-1))} ms.`);
}

const schema = `probe_${randomUUID().replaceAll('-', '')}`;
const pool = new pg.Pool();
await pool.query(`CREATE SCHEMA ${schema}`);
let server, store;
try {
  const root = rehearsal();
  store = await postgresStore({ options: `-c search_path=${schema}` }, () => root);
  server = express().use('/api', createApi(store, 'standard', null)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  await exercise(`http://127.0.0.1:${server.address().port}`, root, store);
} finally {
  server?.close();
  await store?.close();
  await pool.query(`DROP SCHEMA ${schema} CASCADE`);
  await pool.end();
}
