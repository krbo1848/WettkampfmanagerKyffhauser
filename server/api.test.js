import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createApi } from './api.js';
import { eligibleClass, initialDemo, occupiedLanes } from '../src/demo.js';
import { kyffhaeuserTemplates } from '../src/kyffhaeuser-rules.js';
import { standplans } from '../src/standplans.js';

async function setup(t, scenario = 'standard') {
  const app = express();
  app.use('/api', createApi(':memory:', scenario));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  function client() {
    let cookie = '';
    return async (path, method = 'GET', body) => {
      const response = await fetch(base + path, {
        method,
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const next = response.headers.get('set-cookie');
      if (next) cookie = next.split(';')[0];
      return { status: response.status, data: await response.json() };
    };
  }

  const login = (account, number, birthDate = '1980-01-01') => account('/login', 'POST', { number, birthDate });
  return { client, login };
}

test('Siegen: a club weapon is reserved across lanes and disciplines, not by drafts or other clubs', async (t) => {
  const { client, login } = await setup(t, 'siegen');
  const lea = client();
  const tom = client();
  const kim = client();
  const { data } = await login(lea, '1003', '1994-01-01');
  const draft = data.registrations['1003'];
  assert.equal(draft.entries.length, 2);
  assert.equal(data.config.slots.length, 45);
  assert.deepEqual(data.weaponBookings, [{ weapon: 'VEREIN-1', slotId: 'gk-l2-0900' }]);
  assert.equal(data.registrations['1001'], undefined);
  const second = await login(tom, '1004', '1990-01-01');
  assert.deepEqual(second.data.weaponBookings, data.weaponBookings);
  const otherClub = await login(kim, '1002', '1970-01-01');
  assert.deepEqual(otherClub.data.weaponBookings, []);
  const submit = (account, time, lane) => account('/registration', 'PUT', {
    status: 'submitted', entries: [{ slotId: `gk-l3-${time}`, lane, teamRequested: false, weapon: 'verein-1' }],
  });
  assert.equal((await submit(tom, '0900', 2)).status, 409);
  assert.equal((await submit(kim, '0900', 2)).status, 200);
  const results = await Promise.all([
    lea('/registration', 'PUT', { ...draft, status: 'submitted' }),
    submit(tom, '0940', 3),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.match(results.find(({ status }) => status === 409).data.error, /VEREIN-1 belegt/);
});

test('classes, role boundaries and simultaneous reservations use the shared database', async (t) => {
  const { client, login } = await setup(t);
  const alex = client();
  const kim = client();
  const admin = client();
  const club = client();
  const otherClub = client();
  const state = client();
  const [alexLogin, kimLogin, adminLogin] = await Promise.all([
    login(alex, '1001'), login(kim, '1002', '1970-01-01'), login(admin, '9003'),
    login(club, '9001'), login(otherClub, '9004'), login(state, '9002'),
  ]);
  assert.deepEqual(alexLogin.data.eligibleClasses, { lg: 'Damen Alters', lp: 'Damen Alters' });
  assert.deepEqual(kimLogin.data.eligibleClasses, { lg: 'Senioren', lp: 'Senioren' });
  assert.equal(alexLogin.data.members.length, 1);
  assert.ok(alexLogin.data.config.disciplines.every(({ classes }) => classes === undefined));

  const invalidConfig = structuredClone(adminLogin.data.config);
  invalidConfig.disciplines[0].classes[0].max = 12;
  assert.equal((await admin('/config', 'PUT', invalidConfig)).status, 400);
  assert.equal((await alex('/config', 'PUT', invalidConfig)).status, 403);
  const updated = structuredClone(adminLogin.data.config);
  const inconsistent = structuredClone(updated);
  inconsistent.disciplines[1].capacity = 4;
  assert.equal((await admin('/config', 'PUT', inconsistent)).status, 400);
  updated.disciplines.push({
    ...kyffhaeuserTemplates.find(({ id }) => id === 'fp'), range: 'Standbereich C', fee: 0, duration: 75, firstLane: 4, capacity: 1,
  });
  updated.slots.push({ id: 'fp-1030', disciplineId: 'fp', minutes: 630, occupied: [] });
  const savedConfig = await admin('/config', 'PUT', updated);
  assert.equal(savedConfig.status, 200, savedConfig.data.error);
  const singleLane = (lane) => ({ status: 'draft', entries: [{ slotId: 'fp-1030', lane, teamRequested: false }] });
  assert.equal((await alex('/registration', 'PUT', singleLane(1))).status, 400);
  assert.equal((await alex('/registration', 'PUT', singleLane(4))).status, 200);

  const youth = client();
  const added = await admin('/members', 'POST', [{
    number: '2000', birthDate: '2010-01-01', division: 'w', name: 'Testperson', street: 'Musterweg 1',
    postalCode: '33330', city: 'Gütersloh', club: 'Muster-Kameradschaft',
  }]);
  assert.equal(added.status, 200);
  const youthLogin = await login(youth, '2000', '2010-01-01');
  assert.equal(youthLogin.data.eligibleClasses.lg, 'Jungschützen Mädchen');
  assert.equal(youthLogin.data.eligibleClasses.fp, null);
  const invalidRegistration = { status: 'submitted', entries: [{ slotId: 'fp-1030', lane: 4, teamRequested: false }] };
  assert.equal((await youth('/registration', 'PUT', invalidRegistration)).status, 400);
  const selection = { status: 'submitted', entries: [{ slotId: 'lg-0900', lane: 4, teamRequested: false, category: 'fremde Klasse' }] };
  const draft = { ...selection, status: 'draft' };
  assert.equal((await alex('/registration', 'PUT', draft)).status, 200);
  assert.equal((await kim('/registration', 'PUT', draft)).status, 200);
  const pistol = { ...selection, entries: [{ ...selection.entries[0], slotId: 'lp-0900' }] };
  assert.equal((await kim('/registration', 'PUT', { ...pistol, entries: [...selection.entries, { ...pistol.entries[0], lane: 3 }] })).status, 409);
  const results = await Promise.all([alex('/registration', 'PUT', selection), kim('/registration', 'PUT', pistol)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  const firstWon = results[0].status === 200;
  const winner = firstWon ? alex : kim;
  const winnerClub = firstWon ? club : otherClub;
  const otherReviewer = firstWon ? otherClub : club;
  const winnerNumber = firstWon ? '1001' : '1002';
  const winnerCategory = firstWon ? 'Damen Alters' : 'Senioren';

  for (const account of [alex, kim]) {
    const { data } = await account('/state');
    assert.ok(data.occupiedBySlot['lg-0900'].includes(4));
    assert.ok(data.occupiedBySlot['lp-0900'].includes(4));
    assert.ok(data.occupiedBySlot['lp-0900'].includes(5));
    assert.ok(!data.occupiedBySlot['lp-1100'].includes(4));
  }
  assert.equal(results.find(({ status }) => status === 200).data.registrations[winnerNumber].entries[0].category, winnerCategory);
  const loser = firstWon ? kim : alex;
  const otherStart = firstWon ? pistol : selection;
  assert.equal((await loser('/registration', 'PUT', { status: 'draft', entries: [{ ...otherStart.entries[0], lane: 3 }] })).status, 200);
  assert.equal((await otherReviewer('/review', 'POST', { number: winnerNumber, confirm: true })).status, 403);
  assert.equal((await state('/release', 'POST', {})).status, 409);
  assert.equal((await winnerClub('/review', 'POST', { number: winnerNumber, confirm: true })).status, 200);
  assert.equal((await state('/release', 'POST', {})).status, 200);
  assert.equal((await state('/release', 'POST', {})).status, 409);
  const { data: released } = await winner('/state');
  assert.equal(released.registrations[winnerNumber].status, 'released');
  assert.ok(released.registrations[winnerNumber].invoice.number.startsWith('DEMO-'));
});

test('2026 PDF plans preserve lane positions and exclude changeovers from start times', () => {
  for (const plan of standplans) {
    assert.equal(plan.times.length, plan.rows.length);
    assert.ok(plan.rows.every((row) => row.length === plan.count && !row.includes(undefined)));
  }
  const siegen = standplans.find(({ label }) => label.includes('Siegen'));
  assert.deepEqual(siegen.rows[siegen.times.indexOf('18:20')], ['Bochum-Werne', 'Bochum-Werne', '', '']);
  const kk = standplans.find(({ label }) => label.includes('05.09.2026 · KK/GK'));
  assert.ok(!kk.times.includes('12:00') && kk.times.includes('12:30'));
});

test('shared lanes block partial overlaps but not adjacent starts or other ranges', () => {
  const demo = structuredClone(initialDemo);
  demo.registrations['1001'] = { status: 'confirmed', entries: [{ slotId: 'lg-0900', lane: 4 }] };
  const pistol = demo.config.disciplines.find(({ id }) => id === 'lp');
  const slot = demo.config.slots.find(({ id }) => id === 'lp-0900');
  pistol.range = ' LUFTDRUCK 10 M ';
  slot.minutes = 584;
  assert.ok(occupiedLanes(slot, demo).has(4));
  assert.ok(occupiedLanes(slot, demo).has(5));
  slot.minutes = 585;
  pistol.duration = 15;
  assert.equal(occupiedLanes(slot, demo).size, 0);
  slot.minutes = 540;
  pistol.range = 'Andere Halle';
  assert.equal(occupiedLanes(slot, demo).size, 0);
});

test('Kyffhäuser templates use the year of birth, the division and specified birthdays', () => {
  const lg = kyffhaeuserTemplates.find(({ id }) => id === 'lg');
  const ordonnanz = kyffhaeuserTemplates.find(({ id }) => id === 'gk-k1');
  const eventDate = '2026-09-05';
  for (const [division, expected] of [['w', 'Damen Alters'], ['m', 'Alters'], ['d', null], ['', null]]) {
    assert.equal(eligibleClass(lg, eventDate, { birthDate: '1985-12-01', division }), expected);
    assert.equal(eligibleClass(ordonnanz, eventDate, { birthDate: '1985-12-01', division }), 'Klasse II');
  }
  assert.equal(eligibleClass(ordonnanz, eventDate, { birthDate: '2008-09-06', division: 'w' }), null);
  assert.equal(eligibleClass(ordonnanz, eventDate, { birthDate: '2008-09-05', division: 'w' }), 'Klasse I');
});
