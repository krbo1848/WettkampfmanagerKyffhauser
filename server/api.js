import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import {
  eligibleClass, emptyRegistration, hasLane, initialDemo, occupiedLanes, rangeKey, releasePlan, submissionError, weaponKey,
} from '../src/demo.js';
import { siegenDemo } from './siegen.js';

const staff = [
  { number: '9001', birthDate: '1980-01-01', name: 'Vereinsschießwart', role: 'club', club: 'Muster-Kameradschaft' },
  { number: '9002', birthDate: '1980-01-01', name: 'Landesschießwart', role: 'state' },
  { number: '9003', birthDate: '1980-01-01', name: 'Verwaltung', role: 'admin' },
  { number: '9004', birthDate: '1980-01-01', name: 'Vereinsschießwart Beispielverein', role: 'club', club: 'Beispiel-Schützenverein' },
];
const cookieName = 'kyff_demo_session';
const sessionMs = 8 * 60 * 60 * 1000;
const isText = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 250;
const isInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const validId = (value) => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,80}$/.test(value);

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireRule(condition, message, status = 400) {
  if (!condition) throw new RequestError(status, message);
}

function validateConfig(config) {
  const { event, issuer, disciplines, slots } = config ?? {};
  requireRule(isText(event?.title) && isText(event?.place) && isDate(event?.date), 'Bitte gültige Wettkampfdaten angeben.');
  requireRule(['name', 'street', 'postalCode', 'city', 'taxId'].every((key) => isText(issuer?.[key])) &&
    isInteger(issuer.paymentDays, 0, 365) &&
    ['iban', 'bic', 'taxNote'].every((key) => typeof issuer[key] === 'string' && issuer[key].length <= 250) &&
    (issuer.vatRate == null ? isText(issuer.taxNote) : Number.isFinite(issuer.vatRate) && issuer.vatRate >= 0 && issuer.vatRate <= 100),
  'Bitte gültige Rechnungsdaten angeben.');
  requireRule(Array.isArray(disciplines) && disciplines.length > 0 && disciplines.length <= 100, 'Bitte mindestens eine Disziplin angeben.');
  const byId = new Map();
  const capacities = new Map();
  for (const discipline of disciplines) {
    requireRule(validId(discipline?.id) && !byId.has(discipline.id) &&
      [discipline.name, discipline.range].every(isText) && isInteger(discipline.capacity, 1, 100) &&
      isInteger(discipline.duration, 1, 720) && isInteger(discipline.fee, 0, 999900),
    'Ungültige Disziplin.');
    const key = rangeKey(discipline.range);
    const firstLane = discipline.firstLane === undefined ? 1 : discipline.firstLane;
    requireRule(isInteger(firstLane, 1, 999), 'Ungültige erste Standnummer.');
    const numbering = `${firstLane}:${discipline.capacity}`;
    requireRule(!capacities.has(key) || capacities.get(key) === numbering,
      `${discipline.range}: Alle Disziplinen im selben Bereich benötigen dieselben Standnummern.`);
    capacities.set(key, numbering);
    requireRule(Array.isArray(discipline.classes) && discipline.classes.length > 0 && discipline.classes.length <= 30, `${discipline.name}: Bitte Klassen konfigurieren.`);
    const classes = new Set();
    const accepted = [];
    for (const entry of discipline.classes) {
      const { name, min, max, division = 'offen', minAgeOnDate } = entry ?? {};
      requireRule(isText(name) && !classes.has(name.toLowerCase()) && isInteger(min, 0, 120) &&
        (max === null || isInteger(max, min, 120)) && ['offen', 'w', 'm', 'd'].includes(division) &&
        (minAgeOnDate == null || isInteger(minAgeOnDate, 0, max ?? 120)), `${discipline.name}: Ungültige oder doppelte Klasse.`);
      classes.add(name.toLowerCase());
      const overlap = accepted.some((other) =>
        min <= (other.max ?? Infinity) && other.min <= (max ?? Infinity) &&
        (division === 'offen' || other.division === 'offen' || other.division === division));
      requireRule(!overlap, `${discipline.name}: Klassen überschneiden sich für dasselbe Alter und dieselbe Wertungsgruppe.`);
      accepted.push({ min, max, division });
    }
    byId.set(discipline.id, discipline);
  }
  requireRule(Array.isArray(slots) && slots.length > 0 && slots.length <= 1000, 'Bitte gültige Durchgänge angeben.');
  const ids = new Set();
  const scheduled = new Map();
  for (const slot of slots) {
    const discipline = byId.get(slot?.disciplineId);
    requireRule(discipline && validId(slot.id) && !ids.has(slot.id) &&
      isInteger(slot.minutes, 0, 1440 - discipline.duration) && Array.isArray(slot.occupied) &&
      slot.occupied.every((lane) => hasLane(discipline, lane)), 'Ungültiger Durchgang.');
    ids.add(slot.id);
    const schedule = scheduled.get(discipline.id) ?? [];
    schedule.push({ start: slot.minutes, end: slot.minutes + discipline.duration });
    scheduled.set(discipline.id, schedule);
  }
  requireRule(scheduled.size === byId.size, 'Jede Disziplin benötigt mindestens einen Durchgang.');
  for (const [id, schedule] of scheduled) {
    schedule.sort((a, b) => a.start - b.start);
    requireRule(schedule.every((slot, index) => !index || schedule[index - 1].end <= slot.start), `${byId.get(id).name}: Die Durchgänge dieser Disziplin überschneiden sich.`);
  }
}

function addMembers(demo, additions) {
  requireRule(Array.isArray(additions) && additions.length > 0 && additions.length <= 1000, 'Bitte bis zu 1.000 Mitglieder pro Datei importieren.');
  const numbers = new Set([...demo.members, ...staff].map(({ number }) => number));
  const keys = ['name', 'street', 'postalCode', 'city', 'club'];
  for (const member of additions) {
    requireRule(typeof member?.number === 'string' && /^\d{1,20}$/.test(member.number) &&
      isDate(member.birthDate) && keys.every((key) => isText(member[key])) &&
      [undefined, '', 'w', 'm', 'd'].includes(member.division), 'Ungültige Mitgliedsdaten.');
    requireRule(!numbers.has(member.number), `Mitgliedsnummer ${member.number} ist bereits vergeben.`, 409);
    numbers.add(member.number);
    demo.members.push({ ...Object.fromEntries(['number', 'birthDate', ...keys].map((key) => [key, member[key].trim()])),
      division: member.division || '' });
  }
}

function clubWeaponBookings(demo, member) {
  return demo.members.filter((other) => other.club === member.club).flatMap(({ number }) => {
    const registration = demo.registrations[number];
    if (!registration || registration.status === 'draft') return [];
    return registration.entries.filter(({ weapon }) => weapon).map(({ weapon, slotId }) => ({ weapon, slotId }));
  });
}

function saveRegistration(demo, member, payload) {
  const previous = demo.registrations[member.number] ?? emptyRegistration;
  requireRule(previous.status === 'draft', 'Diese Meldung wurde bereits eingereicht.', 409);
  requireRule(['draft', 'submitted'].includes(payload?.status) && Array.isArray(payload.entries) &&
    payload.entries.length <= demo.config.disciplines.length, 'Ungültige Meldung.');
  const removingOnly = payload.status === 'draft' && payload.entries.length < previous.entries.length &&
    payload.entries.every((entry) => previous.entries.some((start) => start.slotId === entry?.slotId &&
      start.lane === entry.lane && start.teamRequested === entry.teamRequested && (start.weapon ?? '') === (entry.weapon ?? '')));
  const closed = Object.values(demo.registrations).some(({ status }) => status === 'released');
  requireRule(!closed || removingOnly, 'Der Startplan ist bereits freigegeben.', 409);

  const entries = payload.entries.map((entry) => {
    const slot = demo.config.slots.find(({ id }) => id === entry?.slotId);
    const discipline = demo.config.disciplines.find(({ id }) => id === slot?.disciplineId);
    requireRule(discipline && hasLane(discipline, entry.lane) && typeof entry.teamRequested === 'boolean', 'Ungültiger Start.');
    const category = eligibleClass(discipline, demo.config.event.date, member);
    requireRule(category, `${discipline.name}: Für dieses Mitglied ist keine Klasse zugeordnet.`);
    const code = entry.weapon ?? '';
    requireRule(typeof code === 'string' && /^[a-zA-Z0-9-]{0,24}$/.test(code.trim()),
      'Für die Waffenkennung bitte maximal 24 Buchstaben, Ziffern oder Bindestriche verwenden.');
    return { slotId: slot.id, lane: entry.lane, teamRequested: entry.teamRequested, category, weapon: weaponKey(code) };
  });
  if (!removingOnly && (entries.length || payload.status === 'submitted')) {
    const problem = submissionError(entries, { ...demo, weaponBookings: clubWeaponBookings(demo, member) });
    requireRule(!problem, problem, 409);
  }
  demo.registrations[member.number] = { status: payload.status, entries };
}

function reviewRegistration(demo, reviewer, { number, slotId, team, confirm } = {}) {
  const member = demo.members.find((entry) => entry.number === number);
  requireRule(member && member.club === reviewer.club, 'Diese Meldung gehört nicht zu deinem Verein.', 403);
  const registration = demo.registrations[number];
  requireRule(registration?.status === 'submitted', 'Die Meldung ist nicht mehr in Prüfung.', 409);
  if (confirm === true) {
    registration.status = 'confirmed';
    return;
  }
  const entry = registration.entries.find((start) => start.slotId === slotId);
  requireRule(entry && ['', 'M1', 'M2'].includes(team), 'Ungültige Mannschaftszuordnung.');
  entry.team = team;
}

function snapshot(demo, user) {
  const role = user?.role;
  const members = demo.members.filter((member) => role === 'admin' ||
    (role === 'club' && member.club === user.club) ||
    role === 'state' ||
    (role === 'member' && member.number === user.number));
  const config = role === 'admin' ? demo.config : {
    event: demo.config.event,
    issuer: role === 'member' && demo.registrations[user.number]?.status === 'released' ? demo.config.issuer : null,
    slots: demo.config.slots.map(({ occupied, ...slot }) => slot),
    disciplines: demo.config.disciplines.map(({ classes, ...discipline }) => discipline),
  };
  const registrations = Object.fromEntries(members.flatMap(({ number }) => {
    const registration = demo.registrations[number];
    if (!registration || role === 'admin' ||
      (role !== 'member' && registration.status === 'draft')) return [];
    return [[number, registration]];
  }));
  const eligibleClasses = role === 'member' ? Object.fromEntries(demo.config.disciplines.map((discipline) =>
    [discipline.id, eligibleClass(discipline, demo.config.event.date, user)])) : {};
  const allRegistrations = Object.values(demo.registrations);
  return {
    config, registrations, eligibleClasses,
    weaponBookings: role === 'member' ? clubWeaponBookings(demo, user) : [],
    session: user ? { number: user.number, role, name: user.name, club: user.club } : null,
    members: members.map(({ number, name, club, street, postalCode, city, division }) => {
      if (role === 'member') return { number, name, club, street, postalCode, city, year: user.birthDate.slice(0, 4) };
      return role === 'admin' ? { number, name, club, division } : { number, name, club };
    }),
    configurationLocked: allRegistrations.some(({ entries }) => entries.length > 0),
    closed: allRegistrations.some(({ status }) => status === 'released'),
    pending: role === 'state' ? allRegistrations.filter(({ status }) => status === 'submitted').length : 0,
    occupiedBySlot: Object.fromEntries(demo.config.slots.map((slot) => [slot.id, [...occupiedLanes(slot, demo)]])),
  };
}

function seedDemo(scenario) {
  if (scenario !== 'siegen') return structuredClone(initialDemo);
  const demo = siegenDemo();
  validateConfig(demo.config);
  saveRegistration(demo, demo.members[0], { status: 'submitted', entries: [
    { slotId: 'gk-l2-0900', lane: 1, teamRequested: true, weapon: 'VEREIN-1' },
  ] });
  saveRegistration(demo, demo.members.find(({ number }) => number === '1003'), { status: 'draft', entries: [
    { slotId: 'gk-l2-0940', lane: 1, teamRequested: true, weapon: 'VEREIN-1' },
    { slotId: 'gk-l4-1100', lane: 4, teamRequested: false },
  ] });
  return demo;
}

export function createApi(databasePath = process.env.KYFF_DATABASE ?? '.data/portal.sqlite', scenario = process.env.KYFF_SCENARIO) {
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
  const database = new DatabaseSync(databasePath, { timeout: 5000 });
  database.exec('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS portal (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL)');
  database.prepare('INSERT OR IGNORE INTO portal (id, data) VALUES (1, ?)').run(JSON.stringify(seedDemo(scenario)));
  const read = database.prepare('SELECT data FROM portal WHERE id = 1');
  const write = database.prepare('UPDATE portal SET data = ? WHERE id = 1');
  const load = () => JSON.parse(read.get().data);
  const app = express();
  app.disable('x-powered-by');
  const sessions = new Map();
  const attempts = new Map();

  function userFor(req, demo) {
    const token = req.headers.cookie?.match(/(?:^|;\s*)kyff_demo_session=([-\da-f]+)/)?.[1];
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expires <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    req.sessionToken = token;
    const organizer = staff.find(({ number }) => number === session.number);
    if (organizer) return organizer;
    const member = demo.members.find(({ number }) => number === session.number);
    return member ? { ...member, role: 'member' } : null;
  }

  function mutate(role, operation) {
    return (req, res) => {
      database.exec('BEGIN IMMEDIATE');
      try {
        const demo = load();
        const user = userFor(req, demo);
        requireRule(user?.role === role, 'Für diese Aktion fehlt die Berechtigung.', user ? 403 : 401);
        const next = operation(demo, user, req.body) ?? demo;
        const result = snapshot(next, user);
        write.run(JSON.stringify(next));
        database.exec('COMMIT');
        res.json(result);
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    };
  }

  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && !req.is('application/json')) {
      res.status(415).json({ error: 'JSON-Anfrage erforderlich.' });
      return;
    }
    next();
  });

  app.get('/state', (req, res) => {
    const demo = load();
    res.json(snapshot(demo, userFor(req, demo)));
  });

  app.post('/login', (req, res) => {
    const now = Date.now();
    for (const [key, attempt] of attempts) if (attempt.expires <= now) attempts.delete(key);
    for (const [key, session] of sessions) if (session.expires <= now) sessions.delete(key);
    const ip = req.ip;
    const attempt = attempts.get(ip) ?? { count: 0, expires: now + 60_000 };
    requireRule(attempt.count < 12, 'Zu viele Anmeldeversuche. Bitte warte eine Minute.', 429);
    const { number, birthDate } = req.body ?? {};
    const demo = load();
    const member = [...staff, ...demo.members].find((entry) => entry.number === number && entry.birthDate === birthDate);
    if (!member) {
      attempts.set(ip, { ...attempt, count: attempt.count + 1 });
      throw new RequestError(401, 'Mitgliedsnummer und Geburtsdatum passen nicht zusammen.');
    }
    userFor(req, demo);
    sessions.delete(req.sessionToken);
    const token = randomUUID();
    sessions.set(token, { number: member.number, expires: now + sessionMs });
    res.cookie(cookieName, token, { httpOnly: true, sameSite: 'strict', path: '/', maxAge: sessionMs,
      secure: process.env.KYFF_SECURE_COOKIE === '1' });
    res.json(snapshot(demo, { role: 'member', ...member }));
  });

  app.post('/logout', (req, res) => {
    const demo = load();
    userFor(req, demo);
    sessions.delete(req.sessionToken);
    res.clearCookie(cookieName, { path: '/' });
    res.json(snapshot(demo, null));
  });

  app.put('/registration', mutate('member', saveRegistration));
  app.post('/review', mutate('club', reviewRegistration));
  app.post('/release', mutate('state', (demo) => {
    const registrations = Object.values(demo.registrations);
    requireRule(!registrations.some(({ status }) => status === 'submitted'), 'Es sind noch ungeprüfte Meldungen vorhanden.', 409);
    requireRule(registrations.some(({ status }) => status === 'confirmed'), 'Es sind keine bestätigten Meldungen vorhanden.', 409);
    return releasePlan(demo);
  }));
  app.put('/config', mutate('admin', (demo, user, config) => {
    requireRule(!Object.values(demo.registrations).some(({ entries }) => entries.length), 'Die Konfiguration ist gesperrt, solange Starts vorliegen.', 409);
    validateConfig(config);
    demo.config = config;
  }));
  app.post('/members', mutate('admin', (demo, user, members) => addMembers(demo, members)));
  app.patch('/member-division', mutate('admin', (demo, user, { number, division } = {}) => {
    const member = demo.members.find((entry) => entry.number === number);
    requireRule(member && ['', 'w', 'm', 'd'].includes(division), 'Ungültige Zuordnung.');
    requireRule(!demo.registrations[number]?.entries.length, 'Die Wertungsgruppe kann bei vorhandenen Starts nicht geändert werden.', 409);
    member.division = division;
  }));
  app.post('/reset', mutate('admin', () => seedDemo(scenario)));

  app.use((req, res) => res.status(404).json({ error: 'Unbekannte API-Anfrage.' }));
  app.use((error, req, res, next) => {
    if (error instanceof RequestError) res.status(error.status).json({ error: error.message });
    else if (error.status === 400 || error.status === 413) res.status(error.status).json({ error: 'Ungültige JSON-Anfrage.' });
    else {
      console.error(error);
      res.status(500).json({ error: 'Die Anfrage konnte nicht gespeichert werden.' });
    }
  });
  return app;
}
