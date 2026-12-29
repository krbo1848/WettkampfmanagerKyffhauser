import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { createApi, createPostgresApi } from './api.js';
import { eligibleClass, initialDemo, occupiedLanes, releasePlan } from '../src/demo.js';
import { kyffhaeuserTemplates } from '../src/kyffhaeuser-rules.js';
import { inspectRules, ruleProfile } from '../src/rulebook.js';
import { disciplineGuide } from '../src/discipline-guide.js';
import { standplans } from '../src/standplans.js';
import { loadSeason } from './season.js';
import { withLimits } from '../src/limits.js';
import { programFor, formatRings, maxBlock, mixedBand } from '../src/scoring.js';
import { standings } from './results.js';
import { statement } from '../src/statement.js';
import { checkDevice, deviceFile, deviceHeader } from '../src/device.js';
import { transfer } from '../src/billing.js';

async function setup(t, scenario = 'standard', mail = null) {
  const app = express();
  let api;
  if (process.env.KYFF_TEST_PG === '1') {
    const schema = `test_${randomUUID().replaceAll('-', '')}`;
    const pool = new pg.Pool();
    await pool.query(`CREATE SCHEMA ${schema}`);
    t.after(async () => {
      await api?.locals.close();
      await pool.query(`DROP SCHEMA ${schema} CASCADE`);
      await pool.end();
    });
    api = await createPostgresApi({ options: `-c search_path=${schema}` }, null, scenario, mail);
  } else {
    api = createApi(':memory:', scenario, mail);
    t.after(() => api.locals.close());
  }
  app.use('/api', api);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  function client() {
    let cookie = '';
    const desk = randomUUID();
    const send = async (path, method = 'GET', body) => {
      const response = await fetch(base + path, {
        method,
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const current = new Map(cookie.split('; ').filter(Boolean).map((value) => [value.split('=')[0], value]));
      for (const header of response.headers.getSetCookie()) {
        const [value] = header.split(';');
        const [name, token] = value.split('=');
        if (token) current.set(name, value);
        else current.delete(name);
      }
      cookie = [...current.values()].join('; ');
      return { status: response.status, headers: response.headers, data: response.headers.get('content-type')?.includes('json')
        ? await response.json() : Buffer.from(await response.arrayBuffer()) };
    };
    send.score = async (body, day = '') => {
      const state = (await send('/state' + day)).data;
      const start = state.registrations[body.number]?.entries.find((e) => e.slotId === body.slotId);
      const input = { revision: start?.revision ?? 0, ...body, desk, station: 'Test', startNumber: start?.startNumber };
      const lock = await send('/reserve' + day, 'POST', { ...input, action: 'open' });
      if (lock.status !== 200) return lock;
      return send('/result' + day, 'POST', input);
    };
    send.finish = async (day = '', extra = {}) => {
      const { closing } = (await send('/state' + day)).data;
      return send('/publish' + day, 'POST', { stage: 'final', version: closing?.version, ...extra });
    };
    send.period = async (period, day = '') => {
      const { resultPeriod } = (await send('/state' + day)).data;
      return send('/result-period' + day, 'POST', { ...period, revision: resultPeriod?.revision ?? 0 });
    };
    return send;
  }

  const login = (account, number, birthDate = '1980-01-01') => account('/login', 'POST', { number, birthDate });
  return { client, login };
}

test('portal issue reports are saved once and only the administration can read and resolve them', async (t) => {
  const { client, login } = await setup(t, 'season');
  const visitor = client(), member = client(), admin = client();
  await Promise.all([login(member, '1001'), login(admin, '9003')]);
  const logged = await admin('/invoice-sequence', 'POST', { previous: 4, next: 12, reason: 'Neuer Nummernkreis' });
  assert.equal(logged.status, 200);
  const path = '/issue-reports?event=main';
  const body = { id: randomUUID(), page: 'Wettkämpfe', subject: 'Testfehler', description: 'Die Vorschau öffnet sich nicht.' };
  assert.equal((await visitor(path, 'POST', body)).status, 401);
  assert.equal((await member(path, 'POST', { ...body, description: '  ' })).status, 400);
  assert.equal((await member(path, 'POST', body)).status, 200);
  assert.equal((await member(path, 'POST', body)).status, 200);
  assert.equal((await member(path)).status, 403);
  assert.equal((await member(path, 'PATCH', { id: body.id })).status, 403);
  assert.equal((await member('/state')).data.issueReports, undefined);
  const inbox = (await admin(path)).data.reports;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].actor, '1001');
  assert.equal(inbox[0].page, body.page);
  assert.equal(inbox[0].description, body.description);
  assert.equal(inbox[0].day, 'Bundesmeisterschaft Siegen 2026');
  const resolved = (await admin(path, 'PATCH', { id: body.id })).data.report;
  assert.ok(resolved.resolvedAt);
  assert.deepEqual((await admin(path)).data.reports, [resolved]);
  assert.deepEqual((await admin('/state')).data.audit, logged.data.audit);
});

test('final documents: template cutoff, personal team award, filtered ranking and reopening', async (t) => {
  const { client, login } = await setup(t, 'season');
  const state = client(), lea = client(), other = client();
  await Promise.all([login(state, '9002'), login(lea, '1003', '1994-01-01'), login(other, '1001')]);
  const day = '?event=lm-siegen';
  const template = { places: 1, style: 'blue', association: 'Testverband', left: 'Leitung', right: 'Prüfung' };
  assert.equal((await lea('/template' + day, 'POST', template)).status, 403);
  assert.equal((await state('/template' + day, 'POST', template)).status, 200);
  assert.equal((await lea('/download/results' + day)).status, 409);
  assert.equal((await state.finish(day)).status, 200);
  assert.equal((await state('/template' + day, 'POST', template)).status, 409);
  const pages = async (account, kind, query = '') => {
    const file = await account('/download/' + kind + day + query);
    assert.equal(file.status, 200);
    return file.data.toString('latin1').match(/\/MediaBox /g).length;
  };
  assert.equal(await pages(state, 'awards'), 2);
  assert.equal(await pages(lea, 'awards'), 1);
  assert.equal(await pages(other, 'results', '&kind=Mannschaft'), 1);
  assert.equal((await other('/download/awards' + day + '&number=1003')).status, 404);
  const [history] = (await lea('/state')).data.archive;
  assert.deepEqual(history.rows.map((r) => [r.kind, r.rank, r.award]), [['Einzel', 2, false], ['Mannschaft', 1, true]]);
  const { closing } = (await state('/state' + day)).data;
  assert.equal((await state('/publish' + day, 'POST', { stage: 'preliminary', version: closing.version, reason: 'Prüfen' })).status, 200);
  assert.deepEqual((await lea('/state')).data.archive, []);
  assert.equal((await lea('/download/awards' + day)).status, 409);
});

test('award editor previews and saves custom elements without exposing the source images in member state', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), state = client(), member = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(member, '1003', '1994-01-01')]);
  const day = '?event=lm-siegen';
  const { template } = (await admin('/template' + day)).data;
  const image = {
    id: 'custom-stamp', label: 'Stempel', type: 'image', x: 200, y: 680, width: 40, pixelWidth: 2, pixelHeight: 2,
    source: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGP4z8DQwAADIA4AHH0C/9jXrDAAAAAASUVORK5CYII=',
  };
  const background = { source: image.source, pixelWidth: image.pixelWidth, pixelHeight: image.pixelHeight, fit: 'contain' };
  const draft = { ...template, revision: 0, heading: 'Meisterurkunde', tower: false, style: 'modern', background,
    layout: { heading: { x: 260, y: 155, size: 40, hidden: false } },
    elements: [image, { id: 'custom-text', label: 'Widmung', type: 'text', text: 'Herzlichen Glückwunsch!',
      x: 270, y: 650, width: 300, size: 18, bold: true }],
  };
  assert.equal((await member('/template' + day)).status, 403);
  assert.equal((await member('/template/preview' + day, 'POST', { template: draft })).status, 403);
  assert.equal((await admin('/template/preview' + day, 'POST', { template: {
    ...draft, elements: [{ ...image, pixelWidth: 3 }],
  } })).status, 400);
  assert.equal((await admin('/template/preview' + day, 'POST', { template: {
    ...draft, background: { ...background, fit: 'stretch' },
  } })).status, 400);
  for (const team of [false, true]) {
    const preview = await admin('/template/preview' + day, 'POST', { template: draft, team });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.toString('latin1').match(/\/Subtype \/Image/g).length, 4);
  }
  assert.equal((await admin('/template' + day)).data.template.heading, undefined);
  assert.equal((await admin('/template' + day, 'POST', draft)).status, 200);
  assert.equal((await admin('/template' + day, 'POST', draft)).status, 409);
  const stored = (await state('/template' + day)).data.template;
  assert.deepEqual(stored.elements, draft.elements);
  assert.deepEqual(stored.background, background);
  assert.equal(stored.style, 'modern');
  assert.deepEqual((await member('/state' + day)).data.awardTemplate, { places: 3 });
  assert.equal((await state.finish(day)).status, 200);
  const final = await member('/download/awards' + day);
  assert.equal(final.status, 200);
  assert.equal(final.data.toString('latin1').match(/\/Subtype \/Image/g).length, 4);
});

test('cashier: partial transfer, duplicate rollback, collective balance, reversal and refund', async (t) => {
  const { client, login } = await setup(t, 'season');
  const cash = client(), lea = client(), admin = client();
  await Promise.all([login(cash, '9008'), login(lea, '1003', '1994-01-01'), login(admin, '9003')]);
  const day = '?event=lm-siegen';
  const next = { previous: 4, next: 101, reason: 'Vorjahr' };
  assert.equal((await cash('/invoice-sequence', 'POST', next)).status, 403);
  assert.equal((await admin('/invoice-sequence', 'POST', next)).data.nextInvoice, 101);
  assert.equal((await admin('/invoice-sequence', 'POST', next)).status, 409);
  const pay = (status, version, amount) => cash('/payment' + day, 'POST', { status, version, amount, number: '1003', reason: 'Testbeleg' });
  const first = await pay('partial', 0, 400);
  assert.equal(first.data.financeTotals.open, 3800);
  assert.equal((await pay('partial', 0, 400)).status, 409);
  const own = async () => (await lea('/state' + day)).data.registrations['1003'].invoice;
  const invoice = await own();
  assert.equal(invoice.due, '2026-06-29');
  assert.equal(invoice.open, 1000);
  assert.equal(invoice.payments, undefined);
  const csv = `Buchungs-ID;Buchungstag;Verwendungszweck;Betrag\nA;01.07.2026;Start ${invoice.number};4,50\nB;01.07.2026;${invoice.number} DEMO-2026-0002;1,00\nC;01.07.2026;${invoice.number};-5,00`;
  const [row, ambiguous, debit] = statement(csv, [invoice]);
  assert.ok(!row.problem && ambiguous.problem && debit.problem);
  const upload = (rows) => cash('/statement' + day, 'POST', { rows });
  assert.equal((await upload([row])).status, 200);
  assert.equal((await upload([{ ...row, id: 'B', expected: 550 }, row])).status, 409);
  assert.equal((await own()).open, 550);
  assert.equal((await pay('partial', 2, 551)).status, 409);
  assert.equal((await cash('/download/reminder' + day)).status, 200);
  const club = (await lea('/state')).data.session.club;
  const paid = await cash('/club-payment' + day, 'POST', { club, amount: 3350 });
  assert.equal(paid.data.financeTotals.open, 0);
  assert.equal((await pay('open', 3)).data.financeTotals.open, 1400);
  assert.equal((await pay('paid', 4)).data.financeTotals.open, 0);
  assert.equal((await pay('cancelled', 5)).data.financeTotals.refund, 1400);
  assert.deepEqual((await pay('refund', 5)).data.financeTotals, { billed: 2800, received: 2800, open: 0, refund: 0 });
});

test('invoice dates and sequence year follow Berlin midnight even on a UTC server', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T23:15:00Z') });
  const { registrations } = releasePlan({ config: { issuer: { paymentDays: 14 } }, registrations: {
    '1001': { status: 'confirmed', entries: [] },
  } });
  assert.deepEqual(registrations['1001'].invoice, { number: 'DEMO-2027-0001', date: '2027-01-01', due: '2027-01-15' });
});

test('statement preview rejects both duplicate IDs and invalid days; latest payment settles unsorted transfers', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-07-01T22:15:00Z') });
  const { client, login } = await setup(t, 'season');
  const cash = client(), lea = client();
  await Promise.all([login(cash, '9008'), login(lea, '1003', '1994-01-01')]);
  const day = '?event=lm-siegen';
  const own = async () => (await lea('/state' + day)).data.registrations['1003'].invoice;
  const invoice = await own();
  const lines = ['A;01.07.2026', 'B;31.06.2026', 'A;02.07.2026', 'C;03.07.2026', 'D;02.07.2026', 'E;01.07.2026'];
  const rows = statement('Buchungs-ID;Datum;Verwendungszweck;Betrag\n' +
    lines.map((line) => `${line};${invoice.number};7,00`).join('\n'), [invoice]);
  assert.deepEqual(rows.filter((r) => !r.problem).map((r) => r.id), ['D', 'E']);
  const result = await cash('/statement' + day, 'POST', { rows: rows.slice(4) });
  assert.equal(result.status, 200);
  assert.equal((await own()).paid, '2026-07-02');
});

test('EPC transfer uses checked IBAN and remaining cents', () => {
  const issuer = { name: 'Beispiel e.V.', iban: 'DE89 3704 0044 0532 0130 00', bic: '' };
  const invoice = { number: 'DEMO-2026-0012' };
  assert.equal(transfer(issuer, invoice, 1095), 'BCD\n002\n1\nSCT\n\nBeispiel e.V.\nDE89370400440532013000\nEUR10.95\n\n\nDEMO-2026-0012');
  assert.equal(transfer(issuer, invoice, 0), '');
  assert.equal(transfer({ ...issuer, iban: issuer.iban.replace('89', '88') }, invoice, 1095), '');
});

test('one submission across venues: stale data, duplicate starts and a lost lane roll back all days', async (t) => {
  const { client, login } = await setup(t, 'season');
  const tom = client(), sam = client(), club = client();
  await Promise.all([login(tom, '1004', '1990-01-01'), login(sam, '1006', '1996-01-01'), login(club, '9001')]);
  const plan = (await tom('/state')).data.plan;
  assert.deepEqual(plan.map((d) => d.eventId), ['2026-09-05', '2026-09-06', 'main']);
  const item = (day, discipline, lane = 1) => ({
    id: day.eventId, configVersion: day.configVersion, version: 0,
    entries: [{ slotId: day.config.slots.find((s) => s.disciplineId === discipline).id, lane, teamRequested: false }],
  });
  const save = (user, days, status = 'submitted') => user('/selection', 'PUT', { status, days });
  const first = item(plan[0], 'lg'), second = item(plan[1], 'lg'), last = item(plan[2], 'gk-l2', 2);
  assert.equal((await save(club, [first])).status, 403);
  assert.equal((await save(tom, [first, { ...last, id: 'lm-siegen' }])).status, 409);
  assert.equal((await save(tom, [first, second], 'draft')).status, 409);
  const draft = await save(tom, [first, last], 'draft');
  assert.equal(draft.status, 200);
  assert.equal((await save(tom, [second], 'draft')).status, 409);
  const number = draft.data.plan[0].registrations['1004'].entries[0].startNumber;
  first.version++;
  assert.equal((await save(tom, [first, last])).status, 409);
  const moved = await save(tom, [{ ...first, entries: [] }, second], 'draft');
  assert.equal(moved.status, 200);
  assert.equal(moved.data.plan[1].registrations['1004'].entries[0].startNumber, number);
  second.version++;
  const outcomes = await Promise.all([save(sam, [last]), save(tom, [second, { ...last, version: 1 }])]);
  assert.deepEqual(outcomes.map((r) => r.status).sort(), [200, 409]);
  const result = (await tom('/state')).data.plan;
  const expected = outcomes[1].status === 200 ? 'submitted' : 'draft';
  assert.deepEqual(result.slice(1).map((d) => d.registrations['1004'].status), [expected, expected]);
  assert.ok(result.every((d) => !d.registrations['1006']));
});

test('adding a discipline keeps reserved starts and reopens the club review', async (t) => {
  const { client, login } = await setup(t);
  const alex = client(), kim = client(), club = client(), state = client();
  await Promise.all([login(alex, '1001'), login(kim, '1002', '1970-01-01'), login(club, '9001'), login(state, '9002')]);
  const start = (slotId, lane) => ({ slotId, lane, teamRequested: false, weapon: 'VEREIN-1' });
  const first = await alex('/registration', 'PUT', { status: 'submitted', entries: [start('lg-0900', 1)] });
  assert.equal(first.status, 200);
  const prior = first.data.registrations['1001'].entries[0];
  const review = () => club('/review', 'POST', { number: '1001', confirm: true });
  assert.equal((await review()).status, 200);
  const item = { id: first.data.eventId, configVersion: first.data.configVersion,
    version: first.data.registrations['1001'].version, append: true };
  const add = (entry, version = item.version) =>
    alex('/selection', 'PUT', { status: 'submitted', days: [{ ...item, version, entries: [entry] }] });
  assert.equal((await add(start('lp-0900', 3))).status, 409);
  assert.equal((await add(start('lg-1100', 3))).status, 409);
  assert.equal((await kim('/registration', 'PUT', { status: 'submitted', entries: [start('lg-0900', 1)] })).status, 409);
  const entry = start('lp-1100', 3);
  const results = await Promise.all([add(entry), add(entry)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409], JSON.stringify(results.filter((r) => r.status !== 200)));
  const reg = results.find(({ status }) => status === 200).data.registrations['1001'];
  assert.equal(reg.status, 'submitted');
  assert.equal(reg.entries.length, 2);
  assert.deepEqual(reg.entries[0], prior);
  assert.notEqual(reg.entries[1].startNumber, prior.startNumber);
  assert.equal((await alex('/withdraw', 'POST', { version: item.version })).status, 409);
  assert.equal((await club('/review', 'POST', { number: '1001', confirm: true, version: item.version })).status, 409);
  assert.equal((await review()).status, 200);
  assert.equal((await state('/release', 'POST', {})).status, 200);
  assert.equal((await add(start('lg-1100', 3), reg.version)).status, 409);
});

function reviewed({ config, configVersion }) {
  return { ...config, configVersion, review: { confirmed: true, authority: 'Testleitung',
    deadlineDecision: 'Testtermin gemäß Testausschreibung', decisions: Object.fromEntries(
      config.disciplines.map((d) => [d.id, { reason: 'Testausschreibung Abschnitt 1' }])) } };
}

test('registration opens and closes at Berlin midnight, including club proxy and waitlist', async (t) => {
  const clock = t.mock.timers;
  clock.enable({ apis: ['Date'], now: Date.parse('2027-05-01T21:59:59Z') });
  const { client, login } = await setup(t);
  const admin = client(), alex = client(), club = client(), state = client(), kim = client();
  await Promise.all([login(admin, '9003'), login(alex, '1001'), login(club, '9001'), login(state, '9002')]);
  const { data } = await admin('/copy', 'POST', { date: '2027-06-05', place: 'Test', title: 'Anmeldezeitraum' });
  const day = `?event=${data.eventId}`;
  const config = { ...data.config, configVersion: data.configVersion };
  Object.assign(config.event, { reportFrom: '2027-05-04', reportUntil: '2027-05-03', reviewUntil: '2027-05-10' });
  assert.equal((await admin('/config' + day, 'PUT', config)).status, 400);
  config.event.reportFrom = '2027-05-02';
  const published = await admin('/config' + day, 'PUT', config);
  assert.equal(published.status, 200);

  const entries = [{ slotId: 'lg-0900', lane: 1, teamRequested: false }];
  const entry = { id: data.eventId, configVersion: published.data.configVersion, version: 0, entries };
  const select = (status) => alex('/selection' + day, 'PUT', { status, days: [entry] });
  const proxy = (actor) => actor('/proxy' + day, 'POST', { number: '1001', entries });
  const before = (await alex('/state' + day)).data;
  assert.equal(before.events.find(({ id }) => id === data.eventId).registrationUpcoming, true);
  assert.equal(before.plan[0].closed, true);
  assert.match((await select('draft')).data.error, /öffnet am 02\.05\.2027/);
  assert.equal((await select('submitted')).status, 409);
  assert.equal((await proxy(club)).status, 409);
  assert.equal((await proxy(state)).status, 409);
  assert.equal((await alex('/waitlist' + day, 'POST', { action: 'join', discipline: 'lp', teamRequested: false, weapon: '' })).status, 409);

  clock.setTime(Date.parse('2027-05-01T22:00:00Z'));
  const draft = await select('draft');
  assert.equal(draft.status, 200);
  assert.equal(draft.data.registrationUpcoming, false);
  assert.equal(draft.data.plan[0].closed, false);
  entry.version = draft.data.registrations['1001'].version;

  clock.setTime(Date.parse('2027-05-03T21:59:59Z'));
  await login(alex, '1001');
  assert.equal((await select('submitted')).status, 200);

  clock.setTime(Date.parse('2027-05-03T22:00:00Z'));
  await login(kim, '1002', '1970-01-01');
  const after = (await kim('/state' + day)).data;
  assert.equal(after.registrationUpcoming, false);
  assert.equal(after.plan[0].closed, true);
  assert.equal((await kim('/registration' + day, 'PUT', { status: 'submitted', entries: [{ ...entries[0], lane: 2 }] })).status, 409);
  await login(state, '9002');
  assert.equal((await state('/proxy' + day, 'POST', { number: '1002', entries: [{ ...entries[0], lane: 2 }] })).status, 200);
});

test('LM and BM references separate scoring, limits, target counts and dates', () => {
  const lm = ruleProfile({ kind: 'Landesmeisterschaft', year: 2026 });
  const bm = ruleProfile({ kind: 'Bundesmeisterschaft', year: 2026 });
  const template = (p, id) => p.templates.find((d) => d.id === id);
  assert.equal(template(lm, 'lga').program.mode, 'whole');
  assert.equal(template(bm, 'lga').program.mode, 'tenth');
  assert.equal(template(bm, 'lga').classes.find((c) => c.name === 'Damen').minimum, 285.1);
  assert.equal(template(lm, 'lga').classes.find((c) => c.name === 'Damen').minimum, undefined);
  assert.equal(template(lm, 'uhr'), undefined);
  for (const [profile, minutes, targets] of [[lm, 20, 2], [bm, 35, 4]]) {
    const report = inspectRules(profile, { event: { date: '2026-09-12' }, disciplines: [template(profile, 'gk-l3-su')] });
    const course = report.disciplines[0].conditions[0];
    assert.equal(course.minutes, minutes);
    assert.equal(course.targets, targets);
    if (profile === bm) assert.match(report.deadlines[0], /15.08.2026/);
  }
});

test('rule clearance protects publication, blocks only the disputed discipline and preserves the earlier review', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), member = client();
  await Promise.all([login(admin, '9003'), login(member, '1001')]);
  const { data } = await admin('/copy', 'POST', { date: '2026-06-27', place: 'Test', title: 'Regeltest', kind: 'Landesmeisterschaft' });
  const day = `?event=${data.eventId}`;
  const payload = reviewed(data);
  const save = () => admin('/config' + day, 'PUT', payload);
  delete payload.review.decisions.lg;
  assert.equal((await save()).status, 400);
  payload.review.decisions.lg = { blocked: true };
  payload.review.deadlineDecision = '';
  assert.equal((await save()).status, 400);
  payload.review.deadlineDecision = 'Test ohne Meldeschluss';
  assert.equal((await save()).status, 200);
  const plan = (await member('/state' + day)).data;
  assert.equal(plan.qualifications.lg.blocked, true);
  assert.equal(plan.qualifications.lp.age, 46);
  assert.equal(plan.ruleReview, undefined);
  const register = (id) => member('/registration' + day, 'PUT', { status: 'draft', entries: [{ slotId: `${id}-0900`, lane: 1, teamRequested: false }] });
  assert.equal((await register('lg')).status, 409);
  assert.equal((await register('lp')).status, 200);
  assert.equal((await save()).status, 409);
  const body = { id: 'lg', configVersion: 1, reason: 'Testleitung, Beschluss 2' };
  assert.equal((await member('/rule-clearance' + day, 'POST', body)).status, 403);
  const result = await admin('/rule-clearance' + day, 'POST', body);
  assert.equal(result.status, 200);
  assert.equal(result.data.ruleHistory[0].review.disciplines[0].blocked, true);
  assert.equal((await admin('/rule-clearance' + day, 'POST', body)).status, 409);
  assert.equal((await register('lg')).status, 200);
});

test('an announcement can set fixed birth years, a class programme, a fee and its own source', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), alex = client(), kim = client();
  await Promise.all([login(admin, '9003'), login(alex, '1001'), login(kim, '1002', '1970-01-01')]);
  const { data } = await admin('/copy', 'POST', { date: '2027-06-27', place: 'Test', title: 'Eigene Ausschreibung', kind: 'Landesmeisterschaft' });
  const day = `?event=${data.eventId}`;
  const config = reviewed(data);
  const discipline = config.disciplines.find(({ id }) => id === 'lg');
  discipline.reference = 'Testausschreibung 2027, Abschnitt 3';
  const cohort = { name: 'Jahrgangsklasse', birthYears: { from: 1980, to: 1990 }, blocks: 4, size: 5, fee: 0 };
  discipline.classes = [cohort, { name: 'Offene Altersklasse', min: 35, max: 37 }];
  const save = () => admin('/config' + day, 'PUT', config);
  assert.match((await save()).data.error, /überschneiden/);
  discipline.classes.pop();
  cohort.birthYears.to = 1979;
  assert.match((await save()).data.error, /Geburtsjahrgänge/);
  cohort.birthYears.to = 1990;
  assert.equal((await save()).status, 200);

  const plan = (await alex('/state' + day)).data;
  const qualification = plan.qualifications.lg;
  assert.equal(plan.eligibleClasses.lg, cohort.name);
  assert.deepEqual(qualification.birthYears, cohort.birthYears);
  assert.equal(qualification.reference, discipline.reference);
  assert.equal(qualification.program.size, 5);
  assert.equal(qualification.program.blocks, 4);
  assert.equal(qualification.fee, 0);
  assert.equal((await kim('/state' + day)).data.eligibleClasses.lg, null);
  const registration = await alex('/registration' + day, 'PUT', {
    status: 'draft', entries: [{ slotId: 'lg-0900', lane: 1, teamRequested: false }],
  });
  assert.equal(registration.status, 200);
  assert.equal(registration.data.registrations['1001'].entries[0].program.size, 5);
  assert.notEqual((await alex('/state')).data.eligibleClasses.lg, cohort.name);
});

test('a rule supplement checks the actual starts and requires fresh individual club review without losing reservations', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), member = client(), club = client(), state = client();
  await Promise.all([login(admin, '9003'), login(member, '1001'), login(club, '9001'), login(state, '9002')]);
  const { data } = await admin('/copy', 'POST', { date: '2026-06-27', place: 'Test', title: 'Nachtrag', kind: 'Landesmeisterschaft' });
  const day = `?event=${data.eventId}`;
  assert.equal((await admin('/config' + day, 'PUT', reviewed(data))).status, 200);
  const submitted = await member('/registration' + day, 'PUT', { status: 'submitted', entries: [{ slotId: 'lg-0900', lane: 1, teamRequested: false }] });
  const entries = submitted.data.registrations['1001'].entries;
  const confirm = (ruleCheck) => club('/review' + day, 'POST', { number: '1001', confirm: true, ruleCheck });
  assert.equal((await confirm()).status, 200);
  const note = { id: 'lg', text: 'Zusätzlicher Nachweis', source: 'Testbeschluss 3', configVersion: 1, affected: [] };
  assert.equal((await admin('/rule-note' + day, 'POST', note)).status, 409);
  assert.equal((await member('/state' + day)).data.registrations['1001'].status, 'confirmed');
  note.affected = [entries[0].startNumber];
  assert.equal((await admin('/rule-note' + day, 'POST', note)).status, 200);
  const snapshot = (await member('/state' + day)).data;
  assert.equal(snapshot.ruleNotes[0].affected, undefined);
  assert.deepEqual(snapshot.registrations['1001'].entries, entries);
  assert.equal(snapshot.registrations['1001'].status, 'submitted');
  assert.equal((await state('/release' + day, 'POST', {})).status, 409);
  assert.equal((await confirm()).status, 409);
  assert.equal((await club('/confirm-ready' + day, 'POST', { items: [{ number: '1001', entries }] })).status, 409);
  assert.equal((await confirm(2)).status, 200);
  assert.equal((await state('/release' + day, 'POST', {})).status, 200);
  assert.equal((await admin('/rule-note' + day, 'POST', { ...note, configVersion: 2 })).status, 409);
});

test('club proposal, release, replacement and results span both championship days', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T13:00:00Z') });
  const { client, login } = await setup(t, 'season');
  const admin = client(), club = client(), state = client();
  await Promise.all([login(admin, '9003'), login(club, '9001'), login(state, '9002')]);
  const copy = await admin('/copy', 'POST', { date: '2026-09-13', place: 'Test', title: 'Tag 2', sameSeries: true });
  const other = `?event=${copy.data.eventId}`;
  assert.equal((await admin('/config' + other, 'PUT', reviewed(copy.data))).status, 200);
  const archiveChampionship = { scope: 'championship' };
  assert.equal((await admin('/archive' + other, 'POST', archiveChampionship)).status, 409);
  const slotId = 'gk-l3-1100';
  const add = async (number, lane, teamRequested = true) => {
    const saved = await club('/proxy' + other, 'POST', { number, entries: [{ slotId, lane, teamRequested }] });
    assert.equal(saved.status, 200);
    return saved.data.registrations[number].entries[0].startNumber;
  };
  // The main day already contains one submitted start and a private draft.
  const entry = { slotId, lane: 1, teamRequested: true };
  const lea = client();
  await login(lea, '1003', '1994-01-01');
  const saved = await lea('/registration', 'PUT', { status: 'submitted', entries: [entry] });
  const a = saved.data.registrations['1003'].entries[0].startNumber;
  const b = await add('1004', 1), c = await add('1006', 2);
  const extra = { number: '1010', name: 'Ersatz', birthDate: '1997-01-01', street: 'Weg 1', postalCode: '33330', city: 'Test', club: 'Muster-Kameradschaft' };
  await admin('/members', 'POST', [extra]);
  const d = await add('1010', 3, false);
  const proposed = await club('/suggest', 'POST', {});
  assert.equal(proposed.data.clubTasks.roster.filter((r) => r.team === 'M1').length, 3);
  assert.equal((await club('/review', 'POST', { number: '1003', confirm: true, version: saved.data.registrations['1003'].version })).status, 409);
  for (const number of ['1001', '1003']) await club('/review', 'POST', { number, confirm: true });
  assert.equal((await state('/release', 'POST', {})).status, 409);
  for (const number of ['1004', '1006', '1010']) await club('/review' + other, 'POST', { number, confirm: true });
  assert.equal((await state('/release', 'POST', {})).status, 200);
  assert.equal((await club('/review' + other, 'POST', { number: '1006', reopen: true })).status, 409);
  assert.equal((await state('/release' + other, 'POST', {})).status, 200);
  const replace = { previous: [a,b,c], selected: [a,b,d], verified: true, reason: 'Ersatz vor dem Start' };
  assert.equal((await club('/lineup', 'POST', replace)).status, 403);
  assert.equal((await state('/lineup', 'POST', { ...replace, verified: false })).status, 400);
  assert.equal((await state('/lineup', 'POST', replace)).status, 200);
  assert.equal((await state('/lineup', 'POST', replace)).status, 409);
  for (const [revision, series] of [[0, [90]], [1, []]]) {
    assert.equal((await admin.score({ number: '1003', slotId, revision, series, present: true, reason: 'Serie zurücknehmen',
      checked: true, absent: false, targets: '' })).status, 200);
  }
  assert.equal((await state('/lineup', 'POST', { ...replace, previous: [a,b,d], selected: [a,b,c] })).status, 409);
  for (const number of ['1003', '1004', '1010']) {
    assert.equal((await admin.score({ number, slotId, revision: number === '1003' ? 2 : 0, present: true,
      checked: true, absent: false, targets: '', series: [89, 90] }, number === '1003' ? '' : other)).status, 200);
  }
  assert.equal((await state('/lineup', 'POST', { ...replace, previous: [a,b,d], selected: [a,b,c] })).status, 409);
  const result = (await state('/state')).data;
  assert.ok(!result.standings.some((g) => g.kind === 'Mannschaft'));
  assert.equal(result.combined.find((g) => g.kind === 'Mannschaft').scores[0].total, 537);
  assert.equal((await state('/publish', 'POST', { stage: 'preliminary' })).status, 200);
  const live = (await lea('/state')).data;
  assert.equal(live.combined, null);
  assert.equal(live.standings[0].scores[0].mine, true);
  assert.match(live.waiting.find((g) => g.kind === 'Mannschaft').pending[0].status, /1 von 3/);
  assert.ok(!JSON.stringify(live.waiting).includes('Ersatz'));
  assert.equal((await state('/publish' + other, 'POST', { stage: 'preliminary' })).status, 200);
  const combined = (await lea('/state' + other)).data;
  const team = combined.combined.find((g) => g.kind === 'Mannschaft').scores[0];
  assert.match(combined.waiting.find((g) => g.kind === 'Mannschaft').pending[0].status, /Gesamtwertung/);
  assert.equal(team.mine, true);
  assert.equal(team.roster.length, 3);
  assert.equal(team.roster.filter((p) => p.mine).length, 1);
  assert.equal(combined.overall.progress.open, 2);
  const absent = { checked: false, present: false, absent: true, targets: '', series: [] };
  assert.equal((await admin.score({ ...absent, number: '1001', slotId: 'gk-l2-0900' })).status, 200);
  assert.equal((await admin.score({ ...absent, number: '1006', slotId }, other)).status, 200);
  const decision = { reviewed: true, reason: 'Gleiche Scheiben nach Prüfung' };
  assert.equal((await state.finish(other, decision)).status, 409);
  assert.equal((await state.period({ official: '2026-09-10' })).status, 400);
  const period = await state.period({ official: '2026-12-05', correction: '2026-12-06' });
  assert.equal(period.status, 200);
  assert.equal(period.data.resultPeriod.correction, '2026-12-19');
  assert.equal((await state.finish(other, decision)).status, 409);
  assert.equal((await state.period({ official: '2026-12-04' })).status, 400);
  assert.equal((await state.period({ official: '2026-12-04', reason: 'Datum berichtigt' })).status, 200);
  assert.equal((await state.finish()).status, 409);
  assert.equal((await state.finish('', { reviewed: true })).status, 409);
  const oldApproval = (await state('/state')).data.closing.version;
  const final = await state.finish(other, decision);
  assert.equal(final.status, 200);
  assert.equal(final.data.overall.stage, 'final');
  assert.equal((await lea('/download/awards' + other + '&kind=Mannschaft')).status, 200);
  assert.equal((await lea('/state')).data.publication, 'final');
  assert.equal((await admin.score({ ...absent, number: '1001', slotId: 'gk-l2-0900', revision: 1 })).status, 409);
  const reopen = { stage: 'preliminary', version: final.data.closing.version };
  assert.equal((await state('/publish', 'POST', reopen)).status, 400);
  assert.equal((await admin('/publish', 'POST', { ...reopen, reason: 'Nachprüfung' })).status, 403);
  assert.equal((await state('/publish', 'POST', { ...reopen, reason: 'Nachprüfung' })).status, 200);
  assert.equal((await state.finish('', { ...decision, version: oldApproval })).status, 409);
  assert.equal((await lea('/state' + other)).data.publication, 'preliminary');
  const audit = (await admin('/state')).data.audit[0];
  assert.equal(audit.reason, 'Nachprüfung');
  assert.equal(audit.publication.events.length, 2);
  assert.equal((await state.finish(other, decision)).status, 200);
  assert.equal((await state('/archive' + other, 'POST', archiveChampionship)).status, 403);
  const archived = await admin('/archive' + other, 'POST', archiveChampionship);
  assert.equal(archived.status, 200);
  assert.ok(archived.data.events.filter(({ series }) => series === archived.data.series).every((day) => day.archived));
  assert.ok(archived.data.events.filter(({ series }) => series !== archived.data.series).every((day) => !day.archived));
  assert.equal((await lea('/download/awards' + other + '&kind=Mannschaft')).status, 200);
  assert.equal((await lea('/download/invoice')).status, 200);
});

test('live results cross club boundaries, hide unfinished scores, and reject outdated approval', async (t) => {
  const { client, login } = await setup(t, 'season');
  const day = '?event=lm-siegen';
  const viewer = client(), state = client(), scorer = client();
  await Promise.all([login(viewer, '1002', '1970-01-01'), login(state, '9002'), login(scorer, '9007')]);
  const publicView = async () => (await viewer('/state' + day)).data;
  assert.deepEqual((await client()('/state' + day)).data.standings, []);
  const initial = await publicView();
  assert.equal(initial.standings.find((g) => g.kind === 'Mannschaft').scores[0].total, 555);
  assert.equal(initial.closing, undefined);
  assert.ok(!JSON.stringify(initial.standings).includes('"number"'));
  assert.equal((await state('/publish' + day, 'POST', { stage: 'internal' })).status, 200);
  assert.deepEqual((await publicView()).standings, []);
  assert.equal((await publicView()).progress, null);
  const current = (await state('/publish' + day, 'POST', { stage: 'preliminary' })).data.closing;
  assert.equal((await state.period({ objection: current.current }, day)).status, 200);
  assert.equal((await state('/result-period' + day, 'POST', { revision: 0, reason: 'Veraltetes Formular' })).status, 409);
  assert.equal((await state.finish(day)).status, 409);
  const reset = await state.period({ objection: '', reason: 'Kein Einspruchsfenster laut Ausschreibung' }, day);
  const score = { number: '1003', slotId: 'gk-l2-0900', present: true, checked: true, absent: false,
    reason: 'Nachzählung', targets: '1–2', series: [97, 94] };
  assert.equal((await scorer.score({ ...score, decision: 'review', note: 'Interne Notiz' }, day)).status, 200);
  const held = await publicView();
  assert.equal(held.progress.open, 1);
  assert.match(held.waiting[0].pending[0].status, /2 von 3/);
  assert.ok(!JSON.stringify(held).includes('Interne Notiz'));
  assert.equal((await scorer.score({ ...score, revision: 1 }, day)).status, 200);
  assert.equal((await publicView()).standings.find((g) => g.kind === 'Mannschaft').scores[0].total, 562);
  assert.equal((await state.finish(day, { version: reset.data.closing.version })).status, 409);
  assert.equal((await state.finish(day)).status, 200);
  assert.equal((await state.period({ reason: 'Test' }, day)).status, 409);
});

test('special lineups enforce district classes, preserve individual classes and require verification', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), state = client(), club = client(), other = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001'), login(other, '9004')]);
  const members = [1960, 1961, 1962, 1996, 1999, 1982, 2013].map((year, i) => ({
    number: String(3000 + i), name: `Test ${i}`, birthDate: `${year}-01-01`, division: 'm',
    club: i === 1 ? 'Beispiel-Schützenverein' : 'Muster-Kameradschaft',
    street: 'Weg 1', postalCode: '33330', city: 'Test',
  }));
  assert.equal((await admin('/members', 'POST', members)).status, 200);
  const starts = [];
  for (const [i, { number }] of members.entries()) {
    const reviewer = i === 1 ? other : club;
    const entry = { slotId: 'lg-0900', lane: [1,3,4,6,7,9,10][i], teamRequested: false };
    const saved = await reviewer('/proxy', 'POST', { number, entries: [entry] });
    assert.equal(saved.status, 200);
    starts.push(saved.data.registrations[number].entries[0].startNumber);
    assert.equal((await reviewer('/review', 'POST', { number, confirm: true })).status, 200);
  }
  const submit = (body) => state('/lineup', 'POST', { verified: true, reason: 'Nachweise geprüft', previous: [], ...body });
  const district = { team: 'K1', district: 'Testkreis', category: 'Senioren I', selected: starts.slice(0, 3) };
  assert.equal((await submit({ ...district, selected: starts.slice(1, 4) })).status, 400);
  assert.equal((await submit(district)).status, 200);
  const fill = { team: 'A1', category: 'Schützen', selected: starts.slice(3, 6) };
  assert.equal((await submit({ ...fill, selected: [starts[3], starts[4], starts[6]] })).status, 400);
  const filled = await submit(fill);
  assert.equal(filled.status, 200);
  assert.equal(filled.data.registrations['3005'].entries[0].category, 'Alters');
  assert.equal(filled.data.registrations['3005'].entries[0].teamClass, 'Schützen');
  assert.equal((await state('/release', 'POST', {})).status, 200);
  for (const [i, { number }] of members.slice(0, 6).entries()) {
    const score = await admin.score({ number, slotId: 'lg-0900', present: true, checked: true, targets: '',
      absent: false, series: [89, 90, 90 + i] });
    assert.equal(score.status, 200);
  }
  const results = (await state('/state')).data.standings.filter((g) => g.kind === 'Mannschaft');
  assert.equal(results.find((g) => g.category === 'Senioren I').scores[0].club, 'KV Testkreis');
  assert.equal(results.find((g) => g.category === 'Schützen').scores[0].name, 'A1');
});

test('print only released cards in the permitted scope, two per A4 or single A5, including reprints', async (t) => {
  const { client, login } = await setup(t, 'season');
  const member = client(), club = client(), other = client(), range = client();
  await Promise.all([login(member, '1003', '1994-01-01'), login(club, '9001'), login(other, '9004'), login(range, '9006')]);
  const cards = '/download/cards?event=lm-siegen';
  const day = (await club('/state?event=lm-siegen')).data;
  const own = day.registrations['1003'].entries[0].startNumber;
  const foreign = day.registrations['1004'].entries[0].startNumber;
  assert.equal((await member('/download/cards')).status, 404);
  assert.equal((await member(`${cards}&start=${foreign}`)).status, 404);
  assert.equal((await other(cards)).status, 404);
  assert.equal((await range(cards)).status, 403);
  const pages = async (account, query) => {
    const file = await account(cards + query);
    assert.equal(file.status, 200);
    return [...file.data.toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
      .map(([, w, h]) => [Math.round(Number(w)), Math.round(Number(h))]);
  };
  assert.deepEqual(await pages(club, ''), [[842,595], [842,595]]);
  assert.deepEqual(await pages(club, '&paper=A5'), [[420,595], [420,595], [420,595]]);
  assert.deepEqual(await pages(member, `&start=${own}&print=1`), [[842,595]]);
  assert.deepEqual(await pages(club, `&start=${own}&paper=A5`), [[420,595]]);
});

test('check-in, no-show correction, range handover and scoring share one revision per start', async (t) => {
  const { client, login } = await setup(t);
  const member = client(), club = client(), state = client(), control = client(), range = client(), scorer = client();
  await Promise.all([login(member, '1001'), login(club, '9001'), login(state, '9002'), login(control, '9005'),
    login(range, '9006'), login(scorer, '9007')]);
  const id = { number: '1001', slotId: 'lg-0900' };
  const save = (user, revision, changes) => user('/control', 'POST', { ...id, revision, ...changes });
  const checked = { present: true, checked: true };
  const absent = { present: false, checked: false, absent: true };
  const targets = '1001–1005, 1010';
  const entries = [{ slotId: id.slotId, lane: 1, teamRequested: false }, { slotId: 'lp-1100', lane: 3, teamRequested: false }];
  assert.equal((await member('/registration', 'PUT', { entries, status: 'submitted' })).status, 200);
  assert.equal((await club('/review', 'POST', { number: '1001', confirm: true })).status, 200);
  assert.equal((await save(control, 0, checked)).status, 409);
  assert.equal((await state('/release', 'POST', {})).status, 200);
  assert.equal((await save(member, 0, checked)).status, 403);
  assert.equal((await save(control, 0, { ...checked, absent: true })).status, 400);
  assert.equal((await save(control, 0, absent)).status, 200);
  assert.equal((await save(range, 1, { targets })).status, 409);
  assert.equal((await save(control, 1, checked)).status, 200);
  assert.equal((await save(range, 1, { targets })).status, 409);
  assert.equal((await save(range, 2, { targets })).status, 200);
  assert.equal((await save(control, 3, absent)).status, 409);
  assert.equal((await save(range, 3, { targets, handover: true })).status, 200);
  assert.equal((await save(range, 4, { targets: '999' })).status, 409);
  assert.equal((await save(control, 4, absent)).status, 409);
  const [first, second] = (await scorer('/state')).data.registrations['1001'].entries;
  assert.equal(first.targets, targets);
  assert.ok(Date.parse(first.handedOver));
  assert.equal(first.checked, true);
  assert.equal(second.present, undefined);
  assert.equal((await save(range, 0, { slotId: second.slotId, targets, handover: true })).status, 400);
  assert.equal((await save(range, 0, { slotId: second.slotId, targets, handover: true, paperChecked: true })).status, 200);
  const score = { ...id, ...checked, absent: false, targets, series: [89,90,91], targetsVerified: true };
  assert.equal((await scorer('/result', 'POST', { ...score, revision: 3 })).status, 409);
  assert.equal((await scorer.score({ ...score, revision: 4 })).status, 200);
  const after = (await range('/state')).data.registrations['1001'].entries[0];
  assert.equal(after.evaluated, true);
  assert.equal(after.series, undefined);
  assert.equal((await member('/state')).data.registrations['1001'].entries[0].handedOver, undefined);
});

test('outages block new bookings and release until a reserved start has a valid replacement', async (t) => {
  const { client, login } = await setup(t);
  const member = client(), other = client(), club = client(), state = client(), control = client(), scorer = client();
  await Promise.all([login(member, '1001'), login(other, '1002', '1970-01-01'), login(club, '9001'),
    login(state, '9002'), login(control, '9005'), login(scorer, '9007')]);
  const book = (user, lane) => user('/registration', 'PUT', {
    status: 'submitted', entries: [{ slotId: 'lg-0900', lane, teamRequested: false }],
  });
  const initial = await book(member, 1);
  assert.equal(initial.status, 200);
  const entry = initial.data.registrations['1001'].entries[0];
  const range = initial.data.config.disciplines.find(({ id }) => id === 'lg').range;
  assert.equal((await club('/review', 'POST', { number: '1001', confirm: true })).status, 200);
  const outage = { scope: 'range', range, lane: 1, start: 540, end: 550, reason: 'Technischer Defekt',
    affected: [`${entry.startNumber}:0`] };
  assert.equal((await member('/outage', 'POST', outage)).status, 403);
  assert.equal((await state('/outage', 'POST', { ...outage, affected: [] })).status, 409);
  const blocked = await state('/outage', 'POST', outage);
  assert.equal(blocked.status, 200, JSON.stringify(blocked.data));
  assert.equal(blocked.data.planBlocked, 1);
  assert.equal((await member('/state')).data.events.find(({ id }) => id === 'main').hasOutage, true);
  assert.equal((await state('/release', 'POST', {})).status, 409);
  assert.match((await book(other, 1)).data.error, /gesperrt/);
  const search = await state('/replacement', 'POST', { startNumber: entry.startNumber });
  assert.equal(search.status, 200);
  const replacement = search.data.options.find(({ nextSlot }) => nextSlot === entry.slotId);
  assert.ok(replacement && replacement.lane !== 1);
  const moved = await state('/move', 'POST', { number: '1001', slotId: entry.slotId, revision: search.data.revision, ...replacement });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  assert.equal(moved.data.planBlocked, 0);
  assert.equal(moved.data.registrations['1001'].entries[0].startNumber, entry.startNumber);
  assert.equal((await state('/release', 'POST', {})).status, 200);
  const before = (await member('/state')).data.registrations['1001'];
  assert.equal(before.entries[0].cardVersion, 2);
  assert.equal((await member('/download/cards')).status, 200);
  const halt = await state('/outage', 'POST', { scope: 'day', reason: 'Termin fällt aus', affected: [`${entry.startNumber}:1`] });
  assert.equal(halt.status, 200, JSON.stringify(halt.data));
  assert.equal((await member('/state')).data.plan[0].closed, true);
  assert.equal((await member('/download/cards')).status, 404);
  const id = { number: '1001', slotId: replacement.nextSlot, startNumber: entry.startNumber, revision: 1 };
  const check = { ...id, present: true, checked: true };
  assert.equal((await control('/control', 'POST', { ...check, cardVersion: 2 })).status, 409);
  const desk = { ...id, station: 'Probe', desk: 'probe', action: 'open' };
  assert.equal((await scorer('/reserve', 'POST', desk)).status, 409);
  assert.deepEqual((await member('/state')).data.registrations['1001'], before);
  const dayOutage = halt.data.outages.find((item) => !item.range);
  assert.equal((await state('/outage', 'POST', { id: dayOutage.id, reason: 'Termin findet statt', affected: [`${entry.startNumber}:1`] })).status, 200);
  assert.equal((await member('/download/cards')).status, 200);
  assert.equal((await control('/control', 'POST', { ...check, cardVersion: 1 })).status, 409);
  assert.equal((await control('/control', 'POST', { ...check, cardVersion: 2 })).status, 200);
  assert.equal((await state('/outage', 'POST', { scope: 'day', reason: 'Termin fällt aus', affected: [`${entry.startNumber}:2`] })).status, 409);
});

test('a same-series replacement keeps its card identity and credits only the cancelled invoiced starts', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), state = client(), club = client(), member = client(), cash = client();
  await Promise.all([[admin, '9003'], [state, '9002'], [club, '9001'], [member, '1001'], [cash, '9008']]
    .map(([account, number]) => login(account, number)));
  const copy = await admin('/copy', 'POST', { date: '2026-09-06', title: 'Ersatztermin', place: 'Ersatzort', sameSeries: true });
  assert.equal(copy.status, 200);
  const target = `?event=${copy.data.eventId}`;
  assert.equal((await admin('/config' + target, 'PUT', reviewed(copy.data))).status, 200);
  const booked = await member('/registration', 'PUT', { status: 'submitted',
    entries: ['lg-0900', 'lp-1100'].map((slotId) => ({ slotId, lane: 3, teamRequested: false })) });
  assert.equal(booked.status, 200);
  const [moved, remaining] = booked.data.registrations['1001'].entries;
  assert.equal((await club('/review', 'POST', { number: '1001', confirm: true })).status, 200);
  assert.equal((await state('/release', 'POST', {})).status, 200);
  const invoice = () => member('/state').then(({ data }) => data.registrations['1001'].invoice);
  const original = await invoice();
  const pay = (status, version, amount) => cash('/payment', 'POST', { status, version, amount, number: '1001', reason: 'Beleg' });
  assert.equal((await pay('paid', 0)).status, 200);
  const halt = (query, affected) => state('/outage' + query, 'POST', { scope: 'day', affected, reason: 'Halle geschlossen' });
  const out = await halt('', [`${moved.startNumber}:0`, `${remaining.startNumber}:0`]);
  assert.equal(out.status, 200);
  const replacement = await state('/replacement', 'POST', { startNumber: moved.startNumber });
  assert.equal(replacement.status, 200);
  const option = replacement.data.options.find(({ targetEvent }) => targetEvent === copy.data.eventId);
  assert.ok(option, JSON.stringify(replacement.data));
  const request = { ...option, number: '1001', slotId: moved.slotId, revision: replacement.data.revision };
  assert.equal((await state('/move', 'POST', { ...request, targetVersion: option.targetVersion + 1 })).status, 409);
  assert.equal((await state('/move', 'POST', { ...request, startNumber: remaining.startNumber })).status, 409);
  assert.equal((await state('/move', 'POST', { ...request, revision: 1 })).status, 409);
  const result = await state('/move', 'POST', request);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const destination = (await member('/state' + target)).data.registrations['1001'];
  assert.equal(destination.entries[0].startNumber, moved.startNumber);
  assert.equal(destination.entries[0].cardVersion, 2);
  assert.equal(destination.invoice, undefined);
  assert.equal((await member('/download/cards' + target)).status, 200);
  assert.equal((await member('/download/cards')).status, 404);
  const cancel = (query, outage, affected) => state('/cancel-day' + query, 'POST', { id: outage.id, affected, reason: 'Endgültige Absage' });
  assert.equal((await cancel('', out.data.outages[0], [])).status, 409);
  assert.equal((await cancel('', out.data.outages[0], [`${remaining.startNumber}:0`])).status, 200);
  const partial = await invoice();
  assert.equal(partial.number, original.number);
  assert.equal(partial.amount, original.amount);
  assert.equal(partial.refund, remaining.fee);
  assert.equal(partial.billed, moved.fee);
  assert.equal(partial.credits[0].lines[0].startNumber, remaining.startNumber);
  assert.equal((await member(`/download/credit?number=1001&credit=${partial.credits[0].number}`)).status, 200);
  assert.equal((await state('/outage', 'POST', { id: out.data.outages[0].id, reason: 'Aufheben', affected: [] })).status, 409);
  assert.equal((await pay('refund', 1, remaining.fee)).status, 200);
  const second = await halt(target, [`${moved.startNumber}:1`]);
  assert.equal(second.status, 200);
  assert.equal((await cancel(target, second.data.outages[0], [`${moved.startNumber}:1`])).status, 200);
  assert.equal((await cancel(target, second.data.outages[0], [`${moved.startNumber}:1`])).status, 409);
  assert.equal((await invoice()).refund, moved.fee);
  assert.equal((await invoice()).credits.length, 2);
  assert.equal((await member('/download/invoice')).status, 200);
  assert.equal((await member('/download/cards' + target)).status, 404);
});

test('the waitlist reserves nothing and a reopened stand goes to the first wish', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), state = client(), alex = client(), kim = client();
  await Promise.all([[admin, '9003'], [state, '9002'], [alex, '1001'], [kim, '1002', '1970-01-01']]
    .map((args) => login(...args)));
  const { config } = (await admin('/state')).data;
  const slot = config.slots.find(({ id }) => id === 'lg-0900');
  config.slots = config.slots.filter(({ disciplineId, id }) => disciplineId !== 'lg' || id === slot.id);
  assert.equal((await admin('/config', 'PUT', config)).status, 200);
  const out = await state('/outage', 'POST', { scope: 'range', range: config.disciplines[0].range, lane: null,
    start: 540, end: 585, reason: 'Wartung', affected: [] });
  assert.equal(out.status, 200);
  const join = { action: 'join', discipline: 'lg', weapon: '', teamRequested: false };
  const first = await alex('/waitlist', 'POST', join);
  assert.equal(first.status, 200);
  assert.deepEqual(first.data.registrations, {});
  assert.equal((await alex('/waitlist', 'POST', join)).status, 409);
  const second = await kim('/waitlist', 'POST', join);
  assert.equal(second.status, 200);
  assert.equal(second.data.waitlist.length, 1);
  assert.equal(second.data.waitlist[0].position, 2);
  assert.equal((await state('/outage', 'POST', { id: out.data.outages[0].id, reason: 'Behoben', affected: [] })).status, 200);
  const [head, tail] = (await state('/state')).data.waitlist;
  assert.match((await admin('/state')).data.configurationLockReason, /Warteliste/);
  assert.equal((await admin('/config', 'PUT', config)).status, 409);
  assert.equal((await admin('/access', 'POST', { number: '1001', role: 'delete' })).status, 409);
  assert.equal((await admin('/membership', 'POST', { number: '1001', organization: '', date: '2026-01-01',
    reason: 'Austritt', profileVersion: 0 })).status, 409);
  assert.equal((await kim('/registration', 'PUT', { status: 'submitted',
    entries: [{ slotId: slot.id, lane: 1, teamRequested: false }] })).status, 409);
  assert.equal((await state('/waitlist/options', 'POST', { id: tail.id })).status, 409);
  const { option } = (await state('/waitlist/options', 'POST', { id: head.id })).data;
  assert.ok(option);
  const booking = await state('/waitlist', 'POST', { id: head.id, action: 'assign', ...option });
  assert.equal(booking.status, 200, JSON.stringify(booking.data));
  assert.equal(booking.data.registrations['1001'].status, 'submitted');
  assert.equal(booking.data.registrations['1001'].entries[0].lane, option.lane);
  assert.equal(booking.data.waitlist[0].position, 1);
  assert.equal((await kim('/waitlist', 'POST', { action: 'remove', id: tail.id })).status, 200);
  assert.equal((await state('/state')).data.waitlist.length, 0);
});

test('released replacements cannot lock another day with pending review, nor be archived before scoring', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), state = client(), club = client(), alex = client(), kim = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001'), login(alex, '1001'), login(kim, '1002', '1970-01-01')]);
  const copy = await admin('/copy', 'POST', { date: '2026-09-06', title: 'Ersatztermin', place: 'Test', sameSeries: true });
  const target = `?event=${copy.data.eventId}`;
  assert.equal((await admin('/config' + target, 'PUT', reviewed(copy.data))).status, 200);
  const body = { status: 'submitted', entries: [{ slotId: 'lg-0900', lane: 3, teamRequested: false }] };
  const booked = await alex('/registration', 'PUT', body);
  const { startNumber } = booked.data.registrations['1001'].entries[0];
  assert.equal((await club('/review', 'POST', { number: '1001', confirm: true })).status, 200);
  assert.equal((await state('/release', 'POST', {})).status, 200);
  assert.equal((await admin('/archive', 'POST', {})).status, 409);
  assert.equal((await state('/outage', 'POST', { scope: 'day', affected: [`${startNumber}:0`], reason: 'Stromausfall' })).status, 200);
  const options = async () => (await state('/replacement', 'POST', { startNumber })).data.options;
  const [option] = await options();
  assert.ok(option);
  assert.equal((await kim('/registration' + target, 'PUT', body)).status, 200);
  assert.deepEqual(await options(), []);
  assert.equal((await state('/move', 'POST', { ...option, number: '1001', slotId: 'lg-0900', revision: 0 })).status, 409);
  const secondClub = client();
  await login(secondClub, '9004');
  assert.equal((await club('/review' + target, 'POST', { number: '1002', confirm: true })).status, 403);
  assert.equal((await secondClub('/review' + target, 'POST', { number: '1002', confirm: true })).status, 200);
  assert.equal((await state('/release' + target, 'POST', {})).status, 200);
  assert.ok((await options()).length);
});

test('cancelled starts do not block leaving a club, inactive members cannot receive proxy bookings', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), state = client(), club = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001')]);
  const entries = [{ slotId: 'lg-0900', lane: 3, teamRequested: false }];
  assert.equal((await admin('/access', 'POST', { number: '1002', role: 'disabled', email: '' })).status, 200);
  assert.equal((await state('/proxy', 'POST', { number: '1002', entries })).status, 409);
  assert.deepEqual((await state('/proxy-disciplines?number=1002')).data, []);
  const booked = await club('/proxy', 'POST', { number: '1001', entries });
  const affected = [`${booked.data.registrations['1001'].entries[0].startNumber}:0`];
  const reason = 'Halle geschlossen';
  const out = await state('/outage', 'POST', { scope: 'day', affected, reason });
  const cancelled = await state('/cancel-day', 'POST', { id: out.data.outages[0].id, affected, reason });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.pending, 0);
  assert.deepEqual((await club('/state')).data.clubTasks.summary, []);
  assert.equal((await admin('/membership', 'POST', { number: '1001', organization: '', date: '2026-01-01',
    reason: 'Austritt', profileVersion: 0 })).status, 200);
});

test('connection time and class duration are used together in booking validation', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), member = client();
  await Promise.all([login(admin, '9003'), login(member, '1001')]);
  const { config } = (await admin('/state')).data;
  config.disciplines[0].classes.forEach((rule) => { rule.duration = 20; });
  config.disciplines[1].range = 'Nebenhalle';
  config.slots = config.slots.filter(({ id }) => id !== 'lp-1000');
  config.slots.find(({ id }) => id === 'lp-0900').minutes = 570;
  config.event.travel = 5;
  const route = { fromPlace: config.event.place, fromRange: config.disciplines[0].range,
    toPlace: config.event.place, toRange: 'Nebenhalle', minutes: 11 };
  config.event.routes = [route];
  assert.equal((await admin('/config', 'PUT', config)).status, 200);
  const submit = () => member('/registration', 'PUT', { status: 'submitted',
    entries: ['lg-0900', 'lp-0900'].map((slotId) => ({ slotId, lane: 1, teamRequested: false })) });
  assert.match((await submit()).data.error, /Wegezeit/);
  route.minutes = 10;
  assert.equal((await admin('/config', 'PUT', config)).status, 200);
  assert.equal((await submit()).status, 200);
});

test('device CSV: exact tenths, matching, duplicate groups and invalid shot data', () => {
  const line = 'R1;2026-09-05;1;lg;1;Zehntel;Schüsse;10,9 10,8 0 9,7 8,6;40,0';
  const parse = (s) => deviceFile(`\uFEFF${deviceHeader}\r\n${s}\r\n`);
  const row = { startNumber: '000001', discipline: { id: 'lg' }, lane: 1, program: { blocks: 1, size: 5, mode: 'tenth' } };
  const check = (s) => checkDevice(parse(s)[0].record, row, '2026-09-05', new Map());
  assert.deepEqual(check(line), { series: [40], shots: [10.9, 10.8, 0, 9.7, 8.6] });
  for (const [from, to] of [[';1;lg', ';2;lg'], [';lg;', ';lp;'], ['lg;1', 'lg;2'], ['09-05', '09-06'],
    ['10,9', '11'], ['10,9', '10,90'], [' 0 ', ' '], ['40,0', '41'], ['Zehntel', 'Ganz']])
    assert.ok(check(line.replace(from, to)).error);
  assert.ok(parse(`${line}\n${line.replace('R1', 'R2')}`).every((r) => r.duplicate));
  assert.ok(parse(`${line}\n${line.replace(';1;lg', ';2;lg')}`).every((r) => r.duplicate));
  assert.throws(() => parse(line + ';extra'));
});

test('device import: permissions, tampering, concurrent reuse, privacy and subsequent correction', async (t) => {
  const { client, login } = await setup(t);
  const member = client(), club = client(), admin = client(), state = client(), a = client(), b = client();
  await Promise.all([login(member, '1001'), login(club, '9001'), login(admin, '9003'), login(state, '9002'), login(a, '9007'), login(b, '9007')]);
  const device = { type: 'Auswertemaschine', model: 'Modell A', software: '1.2', connection: 'CSV', label: 'Testgerät' };
  assert.equal((await a('/device', 'POST', device)).status, 403);
  const source = (await admin('/device', 'POST', device)).data.devices[0].id;
  assert.equal((await admin('/device', 'POST', device)).status, 409);
  const entries = [{ slotId: 'lg-0900', lane: 1, teamRequested: false }, { slotId: 'lp-1100', lane: 3, teamRequested: false }];
  await member('/registration', 'PUT', { entries, status: 'submitted' });
  await club('/review', 'POST', { number: '1001', confirm: true });
  await state('/release', 'POST', {});
  const input = (i, changes = {}) => {
    const record = { id: 'TX-1', start: '', date: '2026-09-05', discipline: i ? 'lp' : 'lg', lane: '',
      mode: 'Ganz', kind: 'Serien', values: [90, 92, 93], total: 275, ...changes };
    return { number: '1001', slotId: entries[i].slotId, targets: '', present: true, checked: true, absent: false,
      series: record.values, device: { source, record, verified: true } };
  };
  assert.equal((await a.score(input(0, { start: '000002' }))).status, 409);
  assert.equal((await a.score(input(0, { total: 276 }))).status, 409);
  assert.equal((await a.score({ ...input(0), series: [91, 92, 93] })).status, 400);
  const results = await Promise.all([a.score(input(0)), b.score(input(1))]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const i = results.findIndex((r) => r.status === 200);
  const data = (await admin('/state')).data;
  assert.equal(data.audit[0].device.manual, true);
  assert.deepEqual(data.registrations['1001'].entries[i].series, [90, 92, 93]);
  const own = (await member('/state')).data;
  assert.equal(own.devices, undefined);
  assert.equal(own.registrations['1001'].entries[i].deviceResult, undefined);
  const desk = [a, b][i];
  assert.equal((await desk.score({ ...input(i, { id: 'TX-2' }), revision: 1, reason: 'Ersatz' })).status, 409);
  const correction = { ...input(i), device: undefined, revision: 1, series: [90, 92, 94] };
  assert.equal((await desk.score(correction)).status, 400);
  assert.equal((await desk.score({ ...correction, reason: 'Karte geprüft' })).status, 200);
  assert.equal((await [a, b][1 - i].score(input(1 - i))).status, 409);
});

test('one desk per card: parallel scans, session binding, renewal, timeout, release and stale writes', async (t) => {
  const { client, login } = await setup(t, 'season');
  const desks = Array.from({ length: 5 }, client);
  const state = client(), member = client();
  await Promise.all([...desks.map((desk) => login(desk, '9007')), login(state, '9002'), login(member, '1001')]);
  const day = '?event=lm-siegen';
  const entry = (await desks[0]('/state' + day)).data.registrations['1003'].entries[0];
  const id = { number: '1003', slotId: entry.slotId, startNumber: entry.startNumber, revision: 0, desk: 'test', station: 'PC 1' };
  const reserve = (desk, action = 'open', changes = {}) => desk('/reserve' + day, 'POST', { ...id, action, ...changes });
  assert.equal((await reserve(member)).status, 403);
  assert.equal((await reserve(desks[0], 'open', { startNumber: '999999' })).status, 409);
  const attempts = await Promise.all(desks.map((desk) => reserve(desk)));
  assert.deepEqual(attempts.map((a) => a.status).sort(), [200, 409, 409, 409, 409]);
  const winner = desks[attempts.findIndex((a) => a.status === 200)];
  const other = desks.find((desk) => desk !== winner);
  assert.match((await reserve(other)).data.error, /PC 1/);
  assert.equal((await reserve(winner, 'open', { desk: 'tab2' })).status, 409);
  const score = { ...id, targets: '', checked: true, present: true, absent: false, series: [93, 92], reason: 'Nachzählung' };
  assert.equal((await state.finish(day, { reviewed: true })).status, 409);
  assert.equal((await other('/result' + day, 'POST', score)).status, 409);
  const view = (await state('/state' + day)).data;
  assert.equal(view.registrations['1003'].entries[0].lease, undefined);
  assert.match(view.registrations['1003'].entries[0].editing, /PC 1/);
  let now = attempts.find((a) => a.status === 200).data.until - 1000;
  const clock = t.mock.method(Date, 'now', () => now);
  assert.equal((await reserve(winner, 'renew')).status, 200);
  now += 2000;
  assert.equal((await reserve(other)).status, 409);
  now += 180000;
  assert.equal((await reserve(winner, 'renew')).status, 409);
  assert.equal((await winner('/result' + day, 'POST', score)).status, 409);
  assert.equal((await reserve(other)).status, 200);
  await reserve(winner, 'release');
  assert.equal((await reserve(winner)).status, 409);
  await reserve(other, 'release');
  assert.equal((await reserve(winner)).status, 200);
  assert.equal((await winner('/result' + day, 'POST', score)).status, 200);
  assert.equal((await reserve(other)).status, 409);
  assert.equal((await reserve(other, 'open', { revision: 1 })).status, 200);
  clock.mock.restore();
});

test('individual shots, duplicate paper targets, correction audit, review and exceptional decisions', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T13:00:00Z') });
  const { client, login } = await setup(t);
  const member = client(), club = client(), admin = client(), state = client(), scorer = client();
  await Promise.all([login(member, '1001'), login(club, '9001'), login(admin, '9003'), login(state, '9002'), login(scorer, '9007')]);
  const config = (await admin('/state')).data.config;
  const rule = config.disciplines[0].classes.find((c) => c.name === 'Damen Alters');
  rule.mode = 'tenth';
  rule.blocks = 2;
  assert.equal((await admin('/config', 'PUT', config)).status, 200);
  const entries = [{ slotId: 'lg-0900', lane: 1, teamRequested: false }, { slotId: 'lp-1100', lane: 3, teamRequested: false }];
  await member('/registration', 'PUT', { entries, status: 'submitted' });
  await club('/review', 'POST', { number: '1001', confirm: true });
  await state('/release', 'POST', {});
  const base = { number: '1001', slotId: 'lg-0900', targets: '101–110, 125', checked: true, present: true, absent: false };
  const shots = [...Array(10).fill(10.9), ...Array(10).fill(9.8)];
  assert.equal((await scorer.score({ ...base, absent: true, present: false, checked: false, shots: [0] })).status, 400);
  for (const bad of [[11], [10.01], [...shots, 0]]) assert.equal((await scorer.score({ ...base, shots: bad })).status, 400);
  assert.equal((await scorer.score({ ...base, shots: shots.slice(0, 3) })).status, 200);
  const held = await scorer.score({ ...base, shots, series: [0], revision: 1, decision: 'review', note: 'Scheibe prüfen' });
  assert.deepEqual(held.data.registrations['1001'].entries[0].series, [109, 98]);
  const second = { ...base, slotId: 'lp-1100', targets: '110-112', decision: 'stopped', note: 'Defekt', series: [83] };
  assert.equal((await scorer.score(second)).status, 409);
  assert.equal((await scorer.score({ ...second, targetsVerified: true })).status, 200);
  const published = (await state('/publish', 'POST', { stage: 'preliminary' })).data;
  assert.equal((await state.period({ official: '2026-09-10' })).status, 200);
  assert.deepEqual(published.standings, []);
  assert.equal(published.progress.open, 1);
  assert.equal(published.progress.excluded, 1);
  assert.equal((await state.finish()).status, 409);
  const own = (await member('/state')).data;
  assert.ok(!JSON.stringify(own).includes('Scheibe prüfen'));
  assert.equal(own.registrations['1001'].entries[0].shots, undefined);
  assert.equal((await scorer.score({ ...base, revision: 2, shots, targetsVerified: true })).status, 200);
  assert.equal((await state('/state')).data.standings[0].scores[0].total, 207);
  const correction = { ...base, revision: 3, shots, targetsVerified: true, decision: 'disqualified', note: 'Entscheidung der Jury' };
  assert.equal((await scorer.score(correction)).status, 400);
  assert.equal((await scorer.score({ ...correction, reason: 'Einspruch' })).status, 200);
  const last = (await admin('/state')).data.audit[0];
  assert.deepEqual(last.before.shots, shots);
  assert.equal(last.reason, 'Einspruch');
  assert.equal(last.after.decision, 'disqualified');
  const final = await state.finish();
  assert.equal(final.status, 200);
  assert.deepEqual(final.data.standings, []);
});

test('BM programmes distinguish targets, scoring blocks, age and manual classes', () => {
  const get = (id) => kyffhaeuserTemplates.find((d) => d.id === id);
  for (const id of ['lg', 'lp', 'lga']) {
    assert.equal(programFor(get(id), 'Schüler II Jungen').blocks, 2);
    assert.equal(programFor(get(id), 'Damen').blocks, 3);
    assert.equal(get(id).classes.find((c) => c.name === 'Beh II').manual, true);
  }
  assert.equal(get('em').program.blocks, 6);
  assert.equal(get('gk-l4').program.blocks, 2);
  assert.equal(maxBlock(get('kka').program), 109);
  assert.equal(maxBlock(get('kk').program), 100);
  assert.equal(mixedBand('kk', 'Junioren Mädchen'), null);
});

test('mixed teams use majority class, exact tenths and smaller spread at equal totals', () => {
  const day = structuredClone(initialDemo);
  day.members = [];
  const program = { ...day.config.disciplines[0].program, mode: 'tenth', blocks: 2 };
  for (const [i, value] of [90.1, 91.2, 92.3, 91.2, 91.2, 91.2].entries()) {
    const number = String(i);
    day.members.push({ number, name: number, club: 'Test' });
    day.registrations[number] = { status: 'released', entries: [{ slotId: 'lg-0900', program,
      category: i % 3 ? 'Junioren Mädchen' : 'Junioren Jungen', team: i < 3 ? 'G1' : 'G2', series: [value, 100.8] }] };
  }
  const result = standings(day);
  const team = result.find((g) => g.kind === 'Mannschaft');
  assert.equal(team.category, 'Junioren Mädchen');
  assert.deepEqual(team.scores.map((s) => [s.name, s.total, s.spread]), [['G2', 576, 0], ['G1', 576, 2.2]]);
  assert.ok(result.find((g) => g.kind === 'Einzel' && g.category === 'Junioren Mädchen').scores[1].review);
});

test('shot tie-breaks use last five, ring counts and last shot only with comparable evidence', () => {
  const day = structuredClone(initialDemo);
  const program = { ...day.config.disciplines[0].program, blocks: 1 };
  const values = [[8,9,9,9,9,10,9,9,9,9], [9,9,9,9,9,9,9,9,9,9],
    [9,9,9,9,9,10,8,9,9,9], [9,9,9,9,9,8,9,9,9,10]];
  day.members = values.map((shots, i) => {
    const number = String(i);
    day.registrations[number] = { status: 'released', entries: [{ slotId: 'lg-0900', category: 'Test', program, series: [90], shots }] };
    return { number, name: number, club: 'Test' };
  });
  const scores = standings(day)[0].scores;
  assert.deepEqual(scores.map((s) => s.name), ['0', '3', '2', '1']);
  assert.equal(scores[0].shots, undefined);
  delete day.registrations['1'].entries[0].shots;
  assert.ok(standings(day)[0].scores.every((s) => s.review && s.rank === 1));
});

test('class programme is fixed at registration, partial scores cannot be ranked or made final', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T13:00:00Z') });
  const { client, login } = await setup(t);
  const admin = client(), state = client(), club = client(), member = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001'), login(member, '1001')]);
  const config = (await admin('/state')).data.config;
  const rule = config.disciplines[0].classes.find((c) => c.name === 'Damen Alters');
  rule.mode = 'tenth';
  rule.blocks = 2;
  rule.minimum = 218.1;
  assert.equal((await admin('/config', 'PUT', config)).status, 400);
  rule.minimum = 0;
  assert.equal((await admin('/config', 'PUT', config)).status, 200);
  assert.equal((await admin('/state')).data.ruleHistory.length, 1);
  const start = { slotId: 'lg-0900', lane: 1, teamRequested: false };
  const saved = await member('/registration', 'PUT', { status: 'submitted', entries: [start] });
  assert.equal(saved.data.registrations['1001'].entries[0].program.mode, 'tenth');
  assert.equal((await admin('/config', 'PUT', config)).status, 409);
  assert.equal((await club('/review', 'POST', { number: '1001', confirm: true })).status, 200);
  assert.equal((await state('/release', 'POST', {})).status, 200);
  const write = (series, revision = 0) => admin.score({ ...start, number: '1001', series, revision,
    present: true, checked: true, absent: false, targets: '' });
  for (const series of [[109.1], [92.55], [10, 10, 10], [-1]]) assert.equal((await write(series)).status, 400);
  assert.equal((await write([108.7])).status, 200);
  const partial = await state('/publish', 'POST', { stage: 'preliminary' });
  assert.equal(partial.data.progress.open, 1);
  assert.deepEqual(partial.data.standings, []);
  assert.equal((await state.period({ official: '2026-09-10' })).status, 200);
  assert.equal((await state.finish()).status, 409);
  assert.equal((await write([108.7, 101.3], 1)).status, 200);
  const final = (await state.finish()).data.standings[0];
  assert.equal(formatRings(final.scores[0].total, final.program), '210,0');
});

test('individual proof cannot form a team result, team-only qualification requires the actual lineup', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), state = client(), club = client(), lea = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001'), login(lea, '1003', '1994-01-01')]);
  assert.equal((await state.finish('?event=lm-siegen')).status, 200);
  for (const official of [false, true]) {
    const copy = await admin('/copy', 'POST', { title: `Auswahl ${official}`, place: 'Siegen', date: official ? '2027-01-03' : '2027-01-02' });
    const day = `?event=${copy.data.eventId}`;
    const config = copy.data.config;
    Object.assign(config.disciplines[0].classes[0], { minimum: 190, teamMinimum: 555 });
    assert.equal((await admin('/config' + day, 'PUT', config)).status, 200);
    if (official) {
      assert.equal((await admin('/qualification' + day, 'POST', { source: 'lm-siegen' })).status, 200);
      const { qualifications } = (await lea('/state' + day)).data;
      assert.equal(qualifications['gk-l2'].teamOnly, true);
      assert.equal(qualifications['gk-l2'].teamScore, 555);
    }
    for (const [i, number] of ['1003', '1004', '1006'].entries()) {
      if (!official) assert.equal((await admin('/qualification' + day, 'POST', {
        number, disciplineId: 'gk-l2', score: 195, reason: 'Einzelnachweis',
      })).status, 200);
      const slotId = 'gk-l2-0900';
      const submit = (teamRequested) => club('/proxy' + day, 'POST', { number, entries: [{ slotId, lane: i + 1, teamRequested }] });
      if (official) assert.equal((await submit(false)).status, 409);
      assert.equal((await submit(true)).status, 200);
      assert.equal((await club('/review' + day, 'POST', { number, slotId, team: 'M1' })).status, 200);
      assert.equal((await club('/review' + day, 'POST', { number, confirm: true })).status, 200);
    }
    assert.equal((await state('/release' + day, 'POST', {})).status, official ? 200 : 409);
  }
});

test('a team limit from an earlier championship requires the same three people and a final result', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), state = client(), club = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001')]);
  const copy = await admin('/copy', 'POST', { title: 'Neue Wertung', place: 'Siegen', date: '2027-01-02' });
  const day = `?event=${copy.data.eventId}`;
  const config = copy.data.config;
  config.disciplines[0].classes[0].teamMinimum = 555;
  assert.equal((await admin('/config' + day, 'PUT', config)).status, 200);
  assert.equal((await admin('/qualification' + day, 'POST', { source: 'lm-siegen' })).status, 200);
  for (const [i, number] of ['1003', '1004', '1006'].entries()) {
    const slotId = 'gk-l2-0900';
    assert.equal((await club('/proxy' + day, 'POST', { number, entries: [{ slotId, lane: i + 1, teamRequested: true }] })).status, 200);
    assert.equal((await club('/review' + day, 'POST', { number, slotId, team: 'G1' })).status, 400);
    assert.equal((await club('/review' + day, 'POST', { number, slotId, team: 'M2' })).status, 200);
    assert.equal((await club('/review' + day, 'POST', { number, confirm: true })).status, 200);
  }
  assert.equal((await state('/release' + day, 'POST', {})).status, 409);
  assert.equal((await state.finish('?event=lm-siegen')).status, 200);
  assert.equal((await state('/release' + day, 'POST', {})).status, 200);
  const lm = '?event=lm-siegen';
  const { closing } = (await state('/state' + lm)).data;
  assert.equal((await state('/publish' + lm, 'POST', { stage: 'preliminary', version: closing.version, reason: 'Einspruch' })).status, 200);
  assert.equal((await state('/state' + day)).data.closing.invalid, 1);
  assert.equal((await state.finish(lm)).status, 200);
  assert.equal((await state('/state' + day)).data.closing.invalid, 0);
});

test('championship is independent of template, private until publication, and shared across venues', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), alex = client();
  await login(admin, '9003');
  await login(alex, '1001');
  const first = await admin('/copy', 'POST', { date: '2027-04-04', title: 'Erster Tag', place: 'Siegen',
    name: 'Westfalen 2027', kind: 'Landesmeisterschaft' });
  assert.equal(first.status, 200);
  const championshipId = first.data.series;
  assert.equal((await alex('/state')).data.championships.length, 2);
  const second = { championshipId, date: '2027-04-11', title: 'Zweiter Tag', place: 'Gütersloh' };
  assert.equal((await admin('/copy', 'POST', { ...second, date: '2028-04-11' })).status, 400);
  const copy = await admin('/copy?event=lm-siegen', 'POST', second);
  assert.equal(copy.data.series, championshipId);
  for (const { data } of [first, copy]) {
    assert.equal((await admin(`/config?event=${data.eventId}`, 'PUT', reviewed(data))).status, 200);
  }
  const visible = (await alex('/state')).data;
  assert.deepEqual(visible.championships.find((c) => c.id === championshipId),
    { id: championshipId, year: 2027, name: 'Westfalen 2027', kind: 'Landesmeisterschaft' });
  assert.deepEqual(visible.events.filter((d) => d.series === championshipId).map((d) => d.place), ['Siegen', 'Gütersloh']);
  const booking = { status: 'submitted', entries: [{ slotId: 'gk-l2-0900', lane: 1, teamRequested: false }] };
  assert.equal((await alex(`/registration?event=${first.data.eventId}`, 'PUT', booking)).status, 200);
  assert.equal((await alex(`/registration?event=${copy.data.eventId}`, 'PUT', booking)).status, 409);
});

test('stale configuration and member drafts cannot overwrite newer edits', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), alex = client();
  const { config } = (await login(admin, '9003')).data;
  await login(alex, '1001');
  const payload = { ...config, configVersion: 0 };
  assert.equal((await admin('/config', 'PUT', payload)).status, 200);
  assert.equal((await admin('/config', 'PUT', payload)).status, 409);
  const draft = { version: 0, status: 'draft', entries: [{ slotId: 'lg-0900', lane: 1, teamRequested: false }] };
  assert.equal((await alex('/registration', 'PUT', draft)).status, 200);
  assert.equal((await alex('/registration', 'PUT', { ...draft, entries: [] })).status, 409);
  assert.equal((await alex('/state')).data.registrations['1001'].entries.length, 1);
});

test('role changes are scoped to granted tasks, concurrent scoring keeps both starts and rejects stale revisions', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), person = client(), other = client();
  await login(admin, '9003');
  const roles = ['member', 'club', 'scorer'];
  assert.equal((await admin('/access', 'POST', { number: '1001', role: 'member', roles, email: '' })).status, 200);
  assert.deepEqual((await login(person, '1001')).data.session.roles, roles);
  await login(other, '9003');
  const day = '?event=lm-siegen';
  assert.equal((await person('/role', 'POST', { role: 'admin' })).status, 403);
  assert.equal((await person('/role', 'POST', { role: 'club' })).data.session.role, 'club');
  const scored = (await person('/role' + day, 'POST', { role: 'scorer' })).data;
  assert.equal(scored.registrations['1003'].invoice, undefined);
  assert.equal((await person('/payment' + day, 'POST', {})).status, 403);
  const update = (user, number, value) => user.score({ number, slotId: 'gk-l2-0900', reason: 'Nachzählung',
    targets: number, present: true, checked: true, absent: false, series: [value] }, day);
  assert.equal((await update(person, '1003', 99.1)).status, 400);
  assert.equal((await update(person, '1003', 101)).status, 400);
  const writes = await Promise.all([update(person, '1003', 91), update(admin, '1004', 92), update(other, '1003', 93)]);
  assert.deepEqual(writes.map((w) => w.status).sort(), [200, 200, 409]);
  const final = (await admin('/state' + day)).data;
  assert.equal(final.registrations['1004'].entries[0].series[0], 92);
  assert.equal(final.audit.filter((item) => item.action === '/result' && item.startNumber).length, 2);
  const correction = final.audit.find((item) => item.subject === '1004' && item.action === '/result');
  assert.deepEqual(correction.before.series, [90, 93]);
  assert.deepEqual(correction.after.series, [92]);
  assert.equal((await person('/role', 'POST', { role: 'member' })).data.members.length, 1);
  assert.equal((await update(person, '1004', 99)).status, 403);
});

test('club tasks: questions are private, resubmission clears them and a stale batch rolls back', async (t) => {
  const { client, login } = await setup(t, 'season');
  const club = client(), other = client(), alex = client(), tom = client();
  await Promise.all([login(club, '9001'), login(other, '9004'), login(alex, '1001'), login(tom, '1004', '1990-01-01')]);
  const question = 'Bitte die Startzeit prüfen.';
  assert.equal((await club('/review', 'POST', { number: '1001', sendBack: true, question })).status, 200);
  assert.equal((await alex('/state')).data.registrations['1001'].question, question);
  assert.equal((await club('/state')).data.clubTasks.questions['1001'], question);
  assert.deepEqual((await other('/state')).data.clubTasks.questions, {});
  const submit = (user, lane, teamRequested) => user('/registration', 'PUT', {
    status: 'submitted', entries: [{ slotId: 'gk-l2-0900', lane, teamRequested }],
  });
  assert.equal((await submit(alex, 1, false)).status, 200);
  assert.equal((await submit(tom, 2, true)).status, 200);
  const { registrations, clubTasks } = (await club('/state')).data;
  assert.deepEqual(clubTasks.questions, {});
  assert.ok(clubTasks.issues['1004']);
  const items = ['1001', '1004'].map((number) => ({ number, entries: registrations[number].entries }));
  assert.equal((await other('/confirm-ready', 'POST', { items })).status, 403);
  assert.equal((await club('/confirm-ready', 'POST', { items })).status, 409);
  assert.equal((await alex('/state')).data.registrations['1001'].status, 'submitted');
  assert.equal((await tom('/withdraw', 'POST', {})).status, 200);
  await submit(tom, 3, false);
  assert.equal((await club('/confirm-ready', 'POST', { items })).status, 409);
  items[1].entries = (await club('/state')).data.registrations['1004'].entries;
  const confirmed = await club('/confirm-ready', 'POST', { items });
  assert.equal(confirmed.status, 200);
  for (const { number } of items) assert.equal(confirmed.data.registrations[number].status, 'confirmed');
});

test('season workflow: copies, scoped reservations, team scores, live rankings and invoice', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), club = client(), state = client(), alex = client(), kim = client();
  await Promise.all([[admin, '9003'], [club, '9001'], [state, '9002'], [alex, '1001'], [kim, '1002', '1970-01-01']]
    .map((args) => login(...args)));
  const base = (await admin('/state')).data;
  assert.equal(base.events.length, 6);
  const copy = await admin('/copy', 'POST', { date: '2027-01-01', title: 'Neues Jahr', place: 'Test' });
  assert.equal(copy.status, 200);
  const day = `?event=${copy.data.eventId}`;
  assert.deepEqual(copy.data.registrations, {});
  assert.equal((await admin('/state')).data.eventId, 'main');
  const config = copy.data.config;
  assert.equal(copy.data.unpublished, true);
  assert.equal((await alex('/state')).data.events.length, 6);
  assert.equal((await alex('/state' + day)).status, 404);
  assert.equal((await club('/proxy' + day, 'POST', {})).status, 404);
  assert.equal((await admin('/config' + day, 'PUT', { ...config, slots: [] })).status, 400);
  assert.equal((await state('/state' + day)).status, 404);
  config.event.buffer = 10;
  config.blocks = [{ range: '100 m', start: 540, end: 580, lane: 3 }];
  config.disciplines[0].classes[1].fee = 700;
  config.disciplines[0].classes[1].minimum = 170;
  assert.equal((await admin('/config' + day, 'PUT', config)).status, 200);
  assert.equal((await alex('/state' + day)).data.unpublished, false);
  const submit = (slotId, lane, weapon = '') => ({ status: 'submitted', entries: [{ slotId, lane, weapon, teamRequested: true }] });
  assert.equal((await alex('/registration' + day, 'PUT', submit('gk-l2-0900', 1))).status, 409);
  assert.equal((await admin('/qualification' + day, 'POST', { number: '1001', disciplineId: 'gk-l2', score: 175, reason: 'Urkunde' })).status, 200);
  assert.equal((await alex('/registration' + day, 'PUT', submit('gk-l2-0900', 3))).status, 409);
  const reg = await alex('/registration' + day, 'PUT', submit('gk-l2-0900', 1, 'A'));
  const overview = (await alex('/state')).data.events.find((event) => event.id === copy.data.eventId);
  assert.equal(overview.amount, 700);
  assert.equal(overview.firstStart, 540);
  assert.equal(overview.count, 1);
  assert.equal((await kim('/state')).data.events.find((event) => event.id === copy.data.eventId).amount, undefined);
  assert.equal(reg.data.registrations['1001'].entries[0].fee, 700);
  assert.equal((await alex('/withdraw' + day, 'POST', {})).status, 200);
  assert.equal((await alex('/registration' + day, 'PUT', submit('gk-l2-0900', 1, 'A'))).status, 200);
  const proxy = (number, time, lane, weapon = '') => club('/proxy' + day, 'POST', { number, ...submit(`gk-l3-${time}`, lane, weapon) });
  assert.equal((await proxy('1003', '0940', 1, 'A')).status, 409);
  assert.equal((await proxy('1003', '1020', 1, 'A')).status, 200);
  assert.equal((await proxy('1004', '1020', 2)).status, 200);
  const extra = { number: '1005', name: 'Testperson', birthDate: '1997-01-01', street: 'Musterweg 1', postalCode: '33330', city: 'Gütersloh', club: 'Muster-Kameradschaft' };
  assert.equal((await admin('/members', 'POST', [extra])).status, 200);
  assert.equal((await proxy('1005', '1020', 3)).status, 200);
  assert.equal((await club('/suggest' + day, 'POST', {})).status, 200);
  for (const number of ['1001', '1003', '1004', '1005']) {
    assert.equal((await club('/review' + day, 'POST', { number, confirm: true })).status, 200);
  }
  assert.equal((await state('/release' + day, 'POST', {})).status, 200);
  assert.equal((await state('/move' + day, 'POST', { number: '1001', slotId: 'gk-l2-0900', nextSlot: 'gk-l2-0940', lane: 2 })).status, 409);
  assert.equal((await state('/move' + day, 'POST', { number: '1001', slotId: 'gk-l2-0900', nextSlot: 'gk-l2-0900', lane: 2 })).status, 200);
  const moved = (await state('/state' + day)).data.registrations;
  assert.match(reg.data.registrations['1001'].entries[0].startNumber, /^\d{6}$/);
  assert.equal(moved['1001'].entries[0].startNumber, reg.data.registrations['1001'].entries[0].startNumber);
  assert.equal(moved['1001'].entries[0].revision, 1);
  assert.equal(new Set(Object.values(moved).flatMap((r) => r.entries.map((e) => e.startNumber))).size, 4);
  assert.equal((await kim('/download/invoice' + day + '&number=1001')).status, 404);
  for (const kind of ['invoice', 'cards']) {
    const pdf = await alex('/download/' + kind + day);
    assert.equal(pdf.data.subarray(0, 4).toString(), '%PDF');
  }
  assert.equal((await admin('/payment' + day, 'POST', { number: '1001', status: 'paid' })).status, 200);
  assert.equal((await admin('/payment' + day, 'POST', { number: '1001', status: 'cancelled', version: 1, reason: 'Korrektur' })).status, 200);
  assert.equal((await alex('/download/credit' + day + '&number=1001')).status, 200);
  for (const [number, series] of [['1001', [85, 90]], ['1003', [90, 90]], ['1004', [88, 92]], ['1005', [91, 91]]]) {
    const body = { number, slotId: number === '1001' ? 'gk-l2-0900' : 'gk-l3-1020', series, checked: true, present: true, absent: false, targets: '1–3' };
    if (number === '1005') {
      assert.deepEqual((await alex('/state' + day)).data.standings, []);
      assert.equal((await state('/publish' + day, 'POST', { stage: 'preliminary' })).status, 200);
      assert.equal((await state.finish(day)).status, 409);
    }
    assert.equal((await admin.score({ ...body, targets: number, cardVersion: moved[number].entries[0].cardVersion }, day)).status, 200);
    assert.equal((await admin('/result' + day, 'POST', { ...body, series: [0, 0] })).status, 409);
  }
  const tables = (await alex('/state' + day)).data.standings;
  assert.equal(tables.find((g) => g.kind === 'Mannschaft').scores[0].total, 542);
  assert.equal(tables.find((g) => g.kind === 'Einzel' && g.name === 'GK-L3').scores[1].name, 'Tom Muster');
  assert.equal((await state.finish(day)).status, 200);
  assert.equal((await admin('/result' + day, 'POST', { number: '1005', slotId: 'gk-l3-1020', series: [1, 2],
    present: true, checked: true, absent: false, targets: '', revision: 1 })).status, 409);
  assert.equal((await state('/download/awards' + day)).status, 200);
  assert.equal((await admin('/archive' + day, 'POST', {})).status, 200);
  assert.equal((await admin('/config' + day, 'PUT', config)).status, 409);
});

test('discipline guides have sources for the 2026 templates and no automatic carryover to 2027', () => {
  for (const kind of ['Landesmeisterschaft', 'Bundesmeisterschaft']) {
    const profile = ruleProfile({ kind, year: 2026 });
    for (const discipline of profile.templates) {
      const guide = disciplineGuide(discipline, profile);
      assert.match(guide.source, /28\.02\.2023/);
      assert.ok(guide.excerpt && guide.equipment && guide.target && guide.course);
      assert.equal(disciplineGuide(discipline, { kind, year: 2027 }), null);
    }
    const guide = disciplineGuide(profile.templates.find(({ id }) => id === 'gk-l2'), profile);
    assert.match(guide.target, /100 m.*54a\/1/);
    assert.match(guide.excerpt, /100 m oder 300 m/);
    assert.match(guide.eventExcerpt, kind === 'Landesmeisterschaft' ? /8\.2\.1/ : /Repetierbüchse/);
  }
});

test('configured control, travel and handover keep starts apart and definitions persist', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), alex = client();
  await Promise.all([login(admin, '9003'), login(alex, '1001')]);
  const cfg = structuredClone((await admin('/state')).data.config);
  Object.assign(cfg.event, { controlLead: 20, travel: 10, buffer: 5 });
  cfg.disciplines[1].range = 'Nebengebäude';
  cfg.disciplines[0].definition = { equipment: 'Luftgewehr', target: 'SpO 51/1', course: 'Standplan beachten',
    source: 'Sportordnung VII.2', excerpt: 'Deutsche Zehnerringscheibe Luftgewehr' };
  cfg.slots.find(({ id }) => id === 'lp-1000').minutes = 615;
  const save = () => admin('/config', 'PUT', cfg);
  const definition = cfg.disciplines[0].definition;
  cfg.disciplines[0].definition = { ...definition, source: '' };
  assert.equal((await save()).status, 400);
  cfg.disciplines[0].definition = definition;
  assert.equal((await save()).status, 200);
  const state = await alex('/state');
  assert.deepEqual(state.data.config.disciplines[0].definition, definition);
  assert.equal(state.data.config.event.controlLead, 20);
  const submit = (slotId, weapon) => alex('/registration', 'PUT', {
    status: 'submitted', entries: ['lg-0900', slotId].map((id) => ({ slotId: id, lane: 1, weapon, teamRequested: false })),
  });
  const conflict = await submit('lp-1000', 'A');
  assert.equal(conflict.status, 409);
  assert.match(conflict.data.error, /Waffe A belegt/);
  assert.equal((await submit('lp-1100', 'A')).status, 200);
});

test('demo shortcuts sign in to the seeded accounts and return after logout', async (t) => {
  const { client } = await setup(t, 'season');
  const browser = client();
  const { demoLogins } = (await browser('/state')).data;
  assert.deepEqual(demoLogins.map(({ number }) => number).sort(), [
    '1001', '1002', '1003', '1004', '1006', '9001', '9002', '9003', '9004', '9005', '9006', '9007', '9008',
  ]);
  for (const { number, birthDate, role } of demoLogins) {
    const signedIn = await browser('/login', 'POST', { number, birthDate });
    assert.equal(signedIn.data.session.number, number);
    assert.equal(signedIn.data.session.role, role);
    assert.equal(signedIn.data.demoLogins, undefined);
    const signedOut = await browser('/logout', 'POST', {});
    assert.equal(signedOut.data.session, null);
    assert.deepEqual(signedOut.data.demoLogins, demoLogins);
  }
});

test('mail access: bootstrap login, verified account activation, secure password recovery and revocation', async (t) => {
  const messages = [];
  const mail = { admin: { role: 'admin', number: '888', birthDate: '1980-01-01', email: 'admin@example.org' },
    send: async (...args) => messages.push(args) };
  const { client, login } = await setup(t, 'standard', mail);
  const admin = client();
  await login(admin, '9003');
  assert.equal(messages.length, 0);
  const anonymous = (await admin('/state')).data;
  assert.equal(anonymous.config, undefined);
  assert.equal(anonymous.demoLogins, undefined);
  assert.deepEqual(anonymous.events, []);
  assert.equal((await admin('/announcement')).status, 401);
  const challenge = await login(admin, '888');
  assert.equal(challenge.data.challenge, true);
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict']) assert.match(challenge.headers.get('set-cookie'), new RegExp(flag));
  const code = messages[0][2].match(/\d{6}/)[0];
  const payload = { number: '888', birthDate: '1980-01-01', code };
  const other = client();
  assert.deepEqual((await login(other, '888')).data, challenge.data);
  assert.equal(messages.length, 1);
  for (let i = 0; i < 5; i++) assert.equal((await other('/login', 'POST', payload)).status, 401);
  assert.equal((await admin('/login', 'POST', payload)).data.session.role, 'admin');
  assert.equal((await admin('/reset', 'POST', {})).status, 403);
  assert.equal((await client()('/login', 'POST', payload)).status, 401);
  const member = { ...initialDemo.members[0], email: 'alex@example.org' };
  assert.equal((await admin('/members', 'POST', [member])).status, 200);
  const alex = client();
  const activation = { number: '1001', birthDate: member.birthDate, email: 'ALEX@example.org' };
  await login(alex, activation.number);
  assert.equal(messages.length, 1);
  await alex('/account/activate', 'POST', activation);
  const memberCode = messages.at(-1)[2].match(/\d{6}/)[0];
  assert.equal((await other('/account/activate', 'POST', { ...activation, code: memberCode })).status, 401);
  assert.equal((await alex('/account/activate', 'POST', { ...activation, code: memberCode })).data.setPassword, true);
  const password = 'ein langer gelber Merksatz';
  assert.equal((await alex('/account/password', 'POST', { password: 'kurz' })).status, 400);
  assert.equal((await alex('/account/password', 'POST', { password })).data.passwordSaved, true);
  assert.equal((await alex('/account/password', 'POST', { password })).status, 401);
  assert.equal((await alex('/account/sign-in', 'POST', { email: activation.email, password })).data.session.role, 'member');
  const alexAdminView = (await admin('/state')).data.members.find(({ number }) => number === '1001');
  assert.equal(alexAdminView.accountEmail, 'alex@example.org');
  assert.equal(alexAdminView.account, undefined);
  const secondBrowser = client();
  const reset = { email: member.email };
  await secondBrowser('/account/recover', 'POST', reset);
  const resetCode = messages.at(-1)[2].match(/\d{6}/)[0];
  assert.equal((await secondBrowser('/account/recover', 'POST', { ...reset, code: resetCode })).data.setPassword, true);
  const newPassword = 'ein neuer grüner Merksatz';
  assert.equal((await secondBrowser('/account/password', 'POST', { password: newPassword })).data.passwordSaved, true);
  assert.equal((await alex('/state')).data.session, null);
  assert.equal((await alex('/account/sign-in', 'POST', { ...reset, password })).status, 401);
  assert.equal((await alex('/account/sign-in', 'POST', { ...reset, password: newPassword })).data.session.role, 'member');
  assert.equal((await admin('/access', 'POST', { number: '1001', email: member.email, role: 'disabled' })).status, 200);
  assert.equal((await alex('/state')).data.session, null);
  assert.equal((await admin('/access', 'POST', { number: '1001', email: member.email, role: 'member' })).status, 200);
  assert.equal((await admin('/logout', 'POST', {})).data.demoLogins, undefined);
});

test('a club can approve its own account requests; staff need an extra code and mail failure preserves registrations', async (t) => {
  const outbox = [];
  let rejectMail;
  const mail = { admin: { role: 'admin', number: '888', birthDate: '1980-01-01', email: 'admin@example.org' },
    send: async (to, subject, text) => {
      if (rejectMail === subject) throw new Error('SMTP temporarily unavailable');
      outbox.push({ to, subject, text });
    } };
  const { client, login } = await setup(t, 'standard', mail);
  const admin = client(), club = client(), foreignClub = client(), member = client();
  const password = 'ein langer gelber Merksatz';
  const codeFor = (email) => outbox.findLast(({ to, text }) => to === email && text.startsWith('Dein Code:')).text.match(/\d{6}/)[0];
  await login(admin, mail.admin.number);
  await admin('/login', 'POST', { number: mail.admin.number, birthDate: mail.admin.birthDate, code: codeFor(mail.admin.email) });
  const [alex, kim] = initialDemo.members;
  const trustedClub = { ...alex, number: '1010', name: 'Vereinsschießwart', email: 'club@example.org' };
  const otherClub = { ...kim, email: 'foreign@example.org' };
  assert.equal((await admin('/members', 'POST', [{ ...alex, email: '' }, trustedClub, otherClub])).status, 200);
  for (const [browser, person] of [[club, trustedClub], [foreignClub, otherClub]]) {
    assert.equal((await admin('/access', 'POST', { number: person.number, role: 'club', email: person.email })).status, 200);
    const identity = { number: person.number, birthDate: person.birthDate, email: person.email };
    await browser('/account/activate', 'POST', identity);
    assert.equal((await browser('/account/activate', 'POST', { ...identity, code: codeFor(person.email) })).data.setPassword, true);
    await browser('/account/password', 'POST', { password });
    assert.equal((await browser('/account/sign-in', 'POST', { email: person.email, password })).data.challenge, true);
    assert.equal((await browser('/state')).data.session, null);
    assert.equal((await browser('/account/sign-in', 'POST', { email: person.email, code: codeFor(person.email) })).data.session.role, 'club');
  }
  const identity = { number: alex.number, birthDate: alex.birthDate, email: 'privat@example.org' };
  const changedAddress = [{ ...trustedClub, update: true, profileVersion: 1, email: 'abweichend@example.org' }];
  assert.equal((await admin('/members/preview', 'POST', changedAddress)).status, 409);
  assert.equal((await admin('/members', 'POST', changedAddress)).status, 409);
  assert.equal((await club('/state')).data.session.role, 'club');
  await member('/account/activate', 'POST', identity);
  assert.equal((await member('/account/activate', 'POST', { ...identity, code: codeFor(identity.email) })).data.approvalPending, true);
  assert.equal((await member('/account/password', 'POST', { password })).status, 401);
  const [request] = (await club('/state')).data.activations;
  assert.equal(request.email, identity.email);
  assert.deepEqual((await foreignClub('/state')).data.activations, []);
  const approval = { number: alex.number, id: request.id, action: 'approve' };
  assert.equal((await foreignClub('/account/approval', 'POST', approval)).status, 403);
  assert.equal((await club('/account/approval', 'POST', approval)).status, 200);
  assert.equal((await club('/account/approval', 'POST', approval)).status, 409);
  await member('/account/activate', 'POST', identity);
  assert.equal((await member('/account/activate', 'POST', { ...identity, code: codeFor(identity.email) })).data.setPassword, true);
  assert.equal((await member('/account/password', 'POST', { password })).status, 200);
  assert.equal((await member('/account/sign-in', 'POST', { email: identity.email, password })).data.session.role, 'member');
  const copy = await admin('/copy', 'POST', { title: 'Test-Landesmeisterschaft', place: 'Test', date: '2099-06-01', kind: 'Landesmeisterschaft' });
  assert.equal(copy.status, 200);
  const day = `?event=${copy.data.eventId}`;
  assert.equal((await admin('/config' + day, 'PUT', reviewed(copy.data))).status, 200);
  const entry = { slotId: copy.data.config.slots[0].id, lane: 1, teamRequested: false };
  rejectMail = 'Wettkampfportal · Test-Landesmeisterschaft';
  const reg = await member('/registration' + day, 'PUT', { status: 'submitted', entries: [entry] });
  assert.equal(reg.status, 200, reg.data.error);
  assert.equal(reg.data.registrations[alex.number].status, 'submitted');
  assert.equal(reg.data.outgoingMail, undefined);
  const queued = (await admin('/state' + day)).data.outgoingMail;
  assert.ok(queued.some(({ to, subject }) => to === identity.email && subject === rejectMail));
  assert.equal((await member('/mail/retry' + day, 'POST', { id: queued[0].id })).status, 403);
});

test('mail login limits incorrect codes per request and failed attempts per address', async (t) => {
  const credentials = { number: '888', birthDate: '1980-01-01' };
  let code;
  const { client } = await setup(t, 'standard', {
    admin: { ...credentials, role: 'admin', email: 'admin@example.org' },
    send: async (_to, _subject, text) => { code = text.match(/\d{6}/)[0]; },
  });
  const browser = client();
  await browser('/login', 'POST', credentials);
  const wrong = code === '100000' ? '100001' : '100000';
  for (let i = 0; i < 5; i++) assert.equal((await browser('/login', 'POST', { ...credentials, code: wrong })).status, 401);
  assert.equal((await browser('/login', 'POST', { ...credentials, code })).status, 401);
  for (let i = 0; i < 6; i++) assert.equal((await browser('/login', 'POST', { ...credentials, code: wrong })).status, 401);
  const blocked = await browser('/login', 'POST', { ...credentials, code: wrong });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
});

test('legacy migration and review expiry keep confirmed bookings and reopen pending reservations', () => {
  const demo = structuredClone(initialDemo);
  demo.config.event.reviewUntil = '2000-01-01';
  demo.registrations['1001'] = { status: 'submitted', entries: [{ slotId: 'lg-0900', lane: 3 }] };
  demo.registrations['1002'] = { status: 'confirmed', entries: [{ slotId: 'lp-0900', lane: 4, startNumber: '000001' }] };
  const root = loadSeason(demo);
  const day = { ...root.events[0], members: root.members };
  assert.equal(day.registrations['1001'].status, 'draft');
  assert.equal(day.registrations['1001'].entries[0].startNumber, '000002');
  assert.deepEqual([...occupiedLanes(day.config.slots[0], day)].sort(), [2, 4, 5, 8]);
});

test('two-day championship, automatic qualification from final scores, and archive separation', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), state = client(), lea = client(), alex = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(lea, '1003', '1994-01-01'), login(alex, '1001')]);
  const submit = { status: 'submitted', entries: [{ slotId: 'lg-0900', lane: 1, teamRequested: false }] };
  assert.equal((await alex('/registration?event=2026-06-27', 'PUT', submit)).status, 200);
  assert.deepEqual((await alex('/state?event=2026-06-28')).data.bookedElsewhere, ['lg']);
  assert.deepEqual((await alex('/state?event=2026-09-06')).data.bookedElsewhere, ['gk-l2']); // BM Siegen, not LM Gütersloh
  assert.equal((await alex('/registration?event=2026-06-28', 'PUT', submit)).status, 409);
  assert.equal((await alex('/registration?event=2026-09-06', 'PUT', submit)).status, 200);
  const lm = (await lea('/state?event=lm-siegen')).data;
  assert.equal(lm.standings.find((g) => g.kind === 'Mannschaft').scores[0].total, 555);
  assert.equal(lm.registrations['1003'].entries[0].series, undefined);
  const copy = await admin('/copy', 'POST', { title: 'Auswahl', date: '2027-01-03', place: 'Siegen' });
  const day = `?event=${copy.data.eventId}`;
  const config = copy.data.config;
  config.disciplines[0].classes[0].minimum = 180;
  assert.equal((await admin('/config' + day, 'PUT', config)).status, 200);
  assert.equal((await admin('/qualification' + day, 'POST', { source: 'lm-siegen' })).status, 200);
  assert.equal((await lea('/state' + day)).data.qualifications['gk-l2'].passed, false);
  assert.equal((await state.finish('?event=lm-siegen')).status, 409);
  assert.equal((await alex('/withdraw?event=2026-06-27', 'POST', {})).status, 200);
  assert.equal((await state.finish('?event=lm-siegen')).status, 200);
  assert.equal((await lea('/state' + day)).data.qualifications['gk-l2'].score, 184);
  assert.equal((await lea('/state' + day)).data.qualifications['gk-l2'].passed, true);
  config.disciplines[0].classes[0].mode = 'tenth';
  assert.equal((await admin('/config' + day, 'PUT', config)).status, 200);
  assert.equal((await lea('/state' + day)).data.qualifications['gk-l2'].passed, false);
  const proof = { number: '1003', disciplineId: 'gk-l2', score: 184, reason: 'Urkunde' };
  assert.equal((await admin('/qualification' + day, 'POST', { ...proof, mode: 'whole' })).status, 400);
  assert.equal((await admin('/qualification' + day, 'POST', { ...proof, mode: 'tenth' })).status, 200);
  const limits = withLimits('lga', [{ name: 'Damen Alters' }, { name: 'Schüler I Mädchen' }]);
  assert.equal(limits[0].minimum, 285.1);
  assert.equal(limits[0].teamMinimum, 835.3);
  assert.equal(limits[1].minimum, undefined);
});

test('a new BM requires final LM participation and qualification in each discipline', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), state = client(), club = client(), lea = client(), tom = client(), alex = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001'),
    login(lea, '1003', '1994-01-01'), login(tom, '1004', '1990-01-01'), login(alex, '1001')]);
  const body = { title: 'Neuer Bundestermin', place: 'Test', date: '2026-09-20' };
  assert.equal((await admin('/copy', 'POST', { ...body, kind: 'Kreismeisterschaft' })).status, 400);
  const copy = await admin('/copy', 'POST', { ...body, kind: 'Bundesmeisterschaft' });
  assert.equal(copy.status, 200);
  const day = `?event=${copy.data.eventId}`;
  for (const rule of copy.data.config.disciplines[0].classes) {
    rule.minimum = 184;
    delete rule.teamMinimum;
  }
  for (const rule of copy.data.config.disciplines[2].classes) {
    delete rule.minimum;
    delete rule.teamMinimum;
  }
  assert.equal((await admin('/config' + day, 'PUT', reviewed(copy.data))).status, 200);
  const registration = (account, slotId, lane = 1) => account('/registration' + day, 'PUT', {
    status: 'submitted', entries: [{ slotId, lane, teamRequested: false }],
  });
  assert.equal((await registration(lea, 'gk-l2-0900')).status, 409);
  assert.equal((await state.finish('?event=lm-siegen')).status, 200);
  assert.equal((await lea('/state' + day)).data.qualifications['gk-l2'].score, 184);
  assert.match((await registration(tom, 'gk-l2-0900')).data.error, /reicht/);
  const otherDiscipline = (await lea('/state' + day)).data.config.slots.find((slot) => slot.disciplineId === 'gk-l4').id;
  assert.match((await registration(lea, otherDiscipline, 4)).data.error, /kein gültiges LM-Ergebnis/);
  assert.equal((await admin('/qualification' + day, 'POST', {
    number: '1001', disciplineId: 'gk-l2', score: null, approved: true, reason: 'Ausnahme vom Limit',
  })).status, 200);
  assert.match((await registration(alex, 'gk-l2-0900')).data.error, /kein gültiges LM-Ergebnis/);
  assert.deepEqual((await club('/proxy-disciplines' + day + '&number=1003')).data, ['gk-l2']);
  assert.equal((await club('/proxy-disciplines' + day + '&number=1002')).status, 403);
  assert.equal((await registration(lea, 'gk-l2-0900')).status, 200);
  assert.equal((await admin('/state' + day)).data.source, 'lm-siegen');
  const early = await admin('/copy' + day, 'POST', { title: 'Neuer BM-Tag', place: 'Test', date: '2026-07-01', sameSeries: true });
  assert.equal(early.status, 200);
  assert.equal((await lea('/state' + day)).data.qualifications['gk-l2'].passed, true);
  const publish = await admin('/config?event=' + early.data.eventId, 'PUT', reviewed(early.data));
  assert.equal(publish.status, 409);
  assert.match(publish.data.error, /LM-Qualifikation/);
  assert.equal((await lea('/state' + day)).data.qualifications['gk-l2'].passed, true);
});

test('only an explicitly approved preliminary LM individual result qualifies and a correction reopens the check', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), state = client(), club = client(), lea = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(club, '9001'), login(lea, '1003', '1994-01-01')]);
  const lm = '?event=lm-siegen';
  const { data: copy } = await admin('/copy', 'POST', {
    title: 'BM Vorläufig', place: 'Test', date: '2026-09-20', kind: 'Bundesmeisterschaft',
  });
  const bm = `?event=${copy.eventId}`;
  for (const rule of copy.config.disciplines.find((d) => d.id === 'gk-l2').classes) {
    rule.minimum = 180;
    delete rule.teamMinimum;
  }
  assert.equal((await admin('/config' + bm, 'PUT', reviewed(copy))).status, 200);
  const candidates = async () => (await admin('/state' + bm)).data.preliminaryResults;
  const input = (r, approved = true) => ({
    number: r.number, revision: r.revision, publicationRevision: r.publicationRevision, approved, reason: 'Beschluss der Wettkampfleitung',
  });
  const lmStart = (await candidates()).find((r) => r.name === 'Lea Muster');
  const registration = () => lea('/registration' + bm, 'PUT', {
    status: 'submitted', entries: [{ slotId: 'gk-l2-0900', lane: 1, teamRequested: false }],
  });
  assert.equal((await registration()).status, 409);
  assert.equal((await club('/preliminary-proof' + bm, 'POST', input(lmStart))).status, 403);
  assert.equal((await admin('/preliminary-proof' + bm, 'POST', input(lmStart))).status, 200);
  assert.equal((await registration()).status, 200);
  assert.equal((await club('/review' + bm, 'POST', { number: '1003', confirm: true })).status, 200);
  const slot = (await admin('/state' + lm)).data.registrations['1003'].entries[0].slotId;
  assert.equal((await admin.score({ number: '1003', slotId: slot, present: true, checked: true, absent: false,
    series: [92, 91], targets: '', reason: 'Ergebnis korrigiert' }, lm)).status, 200);
  const snapshot = async () => (await lea('/state' + bm)).data;
  const changed = await snapshot();
  assert.equal(changed.registrations['1003'].status, 'confirmed');
  assert.equal(changed.registrations['1003'].entries[0].qualificationPending, true);
  assert.equal(changed.qualifications['gk-l2'].passed, false);
  assert.equal((await state('/release' + bm, 'POST', {})).status, 409);
  assert.equal((await admin('/preliminary-proof' + bm, 'POST', input(lmStart))).status, 409);
  const corrected = (await candidates()).find((r) => r.number === lmStart.number);
  assert.equal((await admin('/preliminary-proof' + bm, 'POST', input(corrected))).status, 200);
  assert.equal((await snapshot()).registrations['1003'].entries[0].qualificationPending, undefined);
  assert.equal((await state('/release' + bm, 'POST', {})).status, 200);
  assert.equal((await admin('/preliminary-proof' + bm, 'POST', input(corrected, false))).status, 200);
  assert.equal((await snapshot()).registrations['1003'].entries[0].qualificationPending, true);
});

test('LM attendance is separate from scores and requires the verified route for the member organization', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), club = client(), alex = client(), kim = client();
  await Promise.all([login(admin, '9003'), login(club, '9001'), login(alex, '1001'), login(kim, '1002', '1970-01-01')]);
  const add = async (kind, name, parent) => {
    const result = await admin('/organization', 'POST', { kind, name, parent });
    assert.equal(result.status, 200);
    return result.data.organizations.find((org) => org.name === name).id;
  };
  const land = await add('land', 'Westfalen-Lippe', 'bund');
  const district = await add('district', 'Testkreis', land);
  await add('club', 'Muster-Kameradschaft', district);
  await add('club', 'Beispiel-Schützenverein', land);
  const { data: copy } = await admin('/copy', 'POST', {
    title: 'LM Teilnahmebeleg', place: 'Test', date: '2026-07-18', kind: 'Landesmeisterschaft',
  });
  const event = `?event=${copy.eventId}`;
  assert.equal((await admin('/config' + event, 'PUT', reviewed(copy))).status, 200);
  const policy = { required: true, reason: 'Ausschreibung Ziff. 1 und 5' };
  assert.equal((await club('/lm-participation' + event, 'POST', policy)).status, 403);
  assert.equal((await admin('/lm-participation' + event, 'POST', policy)).status, 200);
  const entry = (lane) => ({ status: 'submitted', entries: [{ slotId: 'gk-l2-0900', lane, teamRequested: false }] });
  const enroll = (account, lane) => account('/registration' + event, 'PUT', entry(lane));
  assert.match((await enroll(alex, 1)).data.error, /Teilnahme|Vorwettkampf/);
  assert.equal((await club('/proxy' + event, 'POST', { number: '1001', entries: entry(1).entries })).status, 409);
  const proof = { disciplineId: 'gk-l2', score: null, approved: true, reason: 'Ergebnisliste Nr. 1' };
  const save = (number, participation) => admin('/qualification' + event, 'POST', { ...proof, number, participation });
  assert.equal((await save('1001')).status, 200);
  assert.equal((await enroll(alex, 1)).status, 409);
  assert.equal((await save('1001', { date: '2026-06-07', route: 'authorized' })).status, 400);
  const regular = { date: '2026-06-07', route: 'regular', authority: 'Schießwart, bestätigte Ergebnisliste' };
  const circle = await save('1001', regular);
  assert.equal(circle.status, 200);
  assert.equal(circle.data.lmParticipation.proofs['1001']['gk-l2'].organizer, 'Testkreis');
  const independent = await save('1002', regular);
  assert.equal(independent.status, 200);
  assert.equal(independent.data.lmParticipation.proofs['1002']['gk-l2'].level, 'Kreisfreie Vereinsmeisterschaft');
  const early = await admin('/copy' + event, 'POST', { title: 'Vorverlegung', place: 'Test', date: regular.date, sameSeries: true });
  const premature = await admin('/config?event=' + early.data.eventId, 'PUT', reviewed(early.data));
  assert.equal(premature.status, 409);
  assert.match(premature.data.error, /Vorwettkampf/);
  assert.equal((await enroll(alex, 1)).status, 200);
  assert.equal((await enroll(kim, 2)).status, 200);
  assert.equal((await admin('/lm-participation' + event, 'POST', { ...policy, required: false })).status, 409);
});

test('club reporting records the actual equipment count and marks it stale when the roster changes', async (t) => {
  const { client, login } = await setup(t);
  const admin = client(), alex = client(), lea = client(), club = client(), other = client(), state = client();
  await login(admin, '9003');
  assert.equal((await admin('/members', 'POST', [{ number: '1010', name: 'Lea', birthDate: '1994-01-01',
    street: 'Weg 1', postalCode: '33330', city: 'Test', club: 'Muster-Kameradschaft', division: 'w' }])).status, 200);
  await Promise.all([login(alex, '1001'), login(lea, '1010', '1994-01-01'), login(club, '9001'),
    login(other, '9004'), login(state, '9002')]);
  const enroll = (account, slotId, lane) => account('/registration', 'PUT', {
    status: 'submitted', entries: [{ slotId, lane, teamRequested: false, weapon: 'VEREIN-1' }],
  });
  assert.equal((await enroll(alex, 'lg-0900', 1)).status, 200);
  const report = async () => (await club('/state')).data.clubReports[0];
  const { version, disciplines } = await report();
  const { id, roster } = disciplines[0];
  const input = { version, counts: [{ id, roster, count: 1 }],
    contact: { name: 'Rückkontakt', phone: '+49 12345', email: 'kontakt@example.org' } };
  assert.equal((await other('/club-report', 'POST', input)).status, 400);
  assert.equal((await club('/club-report', 'POST', input)).status, 200);
  assert.equal((await enroll(lea, 'lg-1100', 3)).status, 200);
  const changed = await report();
  assert.equal(changed.disciplines[0].starts, 2);
  assert.equal(changed.disciplines[0].shared, 1);
  assert.equal(changed.disciplines[0].stale, true);
  assert.equal((await club('/club-report', 'POST', { ...input, version: changed.version })).status, 409);
  input.version = changed.version;
  input.counts[0].roster = changed.disciplines[0].roster;
  assert.equal((await club('/club-report', 'POST', input)).status, 200);
  assert.equal((await state('/state')).data.clubReports[0].disciplines[0].count, 1);
  assert.equal((await alex('/state')).data.clubReports, undefined);
  assert.deepEqual((await other('/state')).data.clubReports, []);
});

test('a championship collects one optional king-shooting request per member across venues', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), alex = client(), club = client(), other = client();
  await Promise.all([login(admin, '9003'), login(alex, '1001'), login(club, '9001'), login(other, '9004')]);
  const anotherDay = '?event=2026-09-05';
  const request = (account, day, requested, number = '1001') => account('/king-interest' + day, 'POST', { number, requested });
  assert.equal((await request(alex, '', true)).status, 409);
  assert.equal((await admin('/king-setup', 'POST', { enabled: true, reason: 'Beschluss der Wettkampfleitung' })).status, 200);
  assert.equal((await request(alex, '', true)).status, 200);
  assert.equal((await request(alex, anotherDay, true)).status, 200);
  assert.equal((await alex('/state' + anotherDay)).data.kingInterest.requested, true);
  assert.deepEqual((await club('/state')).data.kingInterest.entries.map((m) => m.number), ['1001']);
  assert.equal((await request(other, anotherDay, false)).status, 409);
  assert.equal((await request(club, anotherDay, false)).status, 200);
  assert.equal((await alex('/state')).data.kingInterest.requested, false);
  assert.equal((await alex('/state?event=lm-siegen')).data.kingInterest, undefined);
});

test('club transfer preserves historical awards and redirects new registrations and club permissions', async (t) => {
  const { client, login } = await setup(t, 'season');
  const admin = client(), state = client(), oldClub = client(), newClub = client(), lea = client();
  await Promise.all([login(admin, '9003'), login(state, '9002'), login(oldClub, '9001'), login(newClub, '9004'),
    login(lea, '1003', '1994-01-01')]);
  const lm = '?event=lm-siegen';
  assert.equal((await state.finish(lm)).status, 200);
  const historical = (await lea('/state' + lm)).data.archive;
  assert.equal((await lea('/download/awards' + lm)).status, 200);
  const add = async (kind, name, parent) => {
    const result = await admin('/organization', 'POST', { kind, name, parent });
    assert.equal(result.status, 200);
    return result.data.organizations.find((org) => org.name === name).id;
  };
  const land = await add('land', 'Westfalen-Lippe', 'bund');
  const district = await add('district', 'Testkreis', land);
  await add('club', 'Muster-Kameradschaft', district);
  const organization = await add('club', 'Beispiel-Schützenverein', land);
  const update = { number: '1003', birthDate: '1994-01-01', name: 'Lea Neuername', club: 'Muster-Kameradschaft',
    street: 'Neue Straße 1', postalCode: '33330', city: 'Gütersloh', update: true, profileVersion: 0 };
  assert.equal((await admin('/members/preview', 'POST', [update, update])).status, 409);
  assert.equal((await admin('/members/preview', 'POST', [update])).status, 200);
  assert.equal((await admin('/members', 'POST', [update])).status, 200);
  assert.equal((await admin('/members', 'POST', [update])).status, 409);
  assert.equal((await admin('/membership', 'POST', {
    number: '1003', organization, date: '2026-07-05', reason: 'Wechsel zur kreisfreien Kameradschaft', profileVersion: 1,
  })).status, 200);
  const current = (await login(lea, '1003', '1994-01-01')).data;
  assert.deepEqual(current.archive, historical);
  assert.equal(current.session.club, 'Beispiel-Schützenverein');
  assert.deepEqual((await lea('/state' + lm)).data.registrations['1003'].identity, { name: 'Lea Muster', club: 'Muster-Kameradschaft' });
  assert.equal((await newClub('/state' + lm)).data.registrations['1003'], undefined);
  assert.equal((await newClub('/download/cards' + lm + '&number=1003')).status, 404);
  assert.equal((await oldClub('/download/cards' + lm + '&number=1003')).status, 200);
  const later = await admin('/copy', 'POST', { title: 'Neue LM', place: 'Test', kind: 'Landesmeisterschaft', date: '2027-07-04' });
  const day = `?event=${later.data.eventId}`;
  assert.equal((await admin('/config' + day, 'PUT', reviewed(later.data))).status, 200);
  const contact = { name: 'Wettkampfbüro', phone: '+49 12345', email: 'buero@example.org' };
  assert.equal((await lea('/start-contact' + day, 'POST', contact)).status, 403);
  assert.equal((await state('/start-contact' + day, 'POST', contact)).status, 200);
  assert.deepEqual((await lea('/state' + day)).data.startContact, contact);
  assert.equal((await lea('/registration' + day, 'PUT', { status: 'submitted', entries: [
    { slotId: 'gk-l2-0900', lane: 1, teamRequested: false },
  ] })).status, 200);
  assert.equal((await oldClub('/review' + day, 'POST', { number: '1003', confirm: true })).status, 403);
  assert.equal((await newClub('/review' + day, 'POST', { number: '1003', confirm: true })).status, 200);
});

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
  const teamChange = { number: winnerNumber, slotId: (await winnerClub('/state')).data.registrations[winnerNumber].entries[0].slotId };
  assert.equal((await winnerClub('/review', 'POST', { ...teamChange, team: 'M1' })).status, 200);
  const problems = (await state('/state')).data.teamProblems;
  assert.match(problems[0], /1 von 3/);
  assert.equal((await winnerClub('/review', 'POST', { number: winnerNumber, confirm: true })).status, 200);
  assert.equal((await state('/release', 'POST', {})).data.error, problems[0]);
  await winnerClub('/review', 'POST', { number: winnerNumber, reopen: true });
  await winnerClub('/review', 'POST', { ...teamChange, team: '' });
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
