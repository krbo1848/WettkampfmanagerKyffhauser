import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { sqliteStore } from './storage.js';
import { postgresStore } from './postgres.js';
import express from 'express';
import {
  eligibleClass, emptyRegistration, hasLane, initialDemo, occupiedLanes, rangeKey, releasePlan, resolveEntry, startTiming, submissionError, weaponKey,
} from '../src/demo.js';
import { siegenDemo } from './siegen.js';
import { conflictsElsewhere, expired, loadSeason, newSeason, prepareSeason, today } from './season.js';
import { board, starts, teamLeader, teams } from './results.js';
import { archive, resultPdf, templateFor } from './awards.js';
import { balance, matchInvoice } from '../src/billing.js';
import { inspectRules, ruleProfile } from '../src/rulebook.js';
import { guideFields } from '../src/discipline-guide.js';
import { checkDevice, deviceTypes } from '../src/device.js';
import { closingReview, isFederal, plusFortnight, resultDays, resultView } from './publication.js';
import { complete, decisions, duplicateTargets, mixedBand, modes, needsReason, programFor, programLabel, sameProgram, shotSeries, sum, validScore } from '../src/scoring.js';
import { pdf } from './documents.js';
import { configuredMail, mailCodes, notify, validEmail } from './mail.js';

const staff = [
  { number: '9001', birthDate: '1980-01-01', name: 'Vereinsschießwart', role: 'club', club: 'Muster-Kameradschaft' },
  { number: '9002', birthDate: '1980-01-01', name: 'Landesschießwart', role: 'state' },
  { number: '9003', birthDate: '1980-01-01', name: 'Verwaltung', role: 'admin' },
  { number: '9004', birthDate: '1980-01-01', name: 'Vereinsschießwart Beispielverein', role: 'club', club: 'Beispiel-Schützenverein' },
  { number: '9005', birthDate: '1980-01-01', name: 'Waffenkontrolle', role: 'control' },
  { number: '9006', birthDate: '1980-01-01', name: 'Standaufsicht', role: 'range' },
  { number: '9007', birthDate: '1980-01-01', name: 'Auswertung', role: 'scorer' },
  { number: '9008', birthDate: '1980-01-01', name: 'Kassenwart', role: 'cashier' },
];
const cookieName = 'kyff_demo_session';
const sessionMs = 8 * 60 * 60 * 1000;
const reserved = (row) => row?.lease?.until > Date.now();
const ownerKey = (req) => createHash('sha256').update(`${req.sessionToken}:${req.body.desk}`).digest('hex');
function publicEntry({ series, scoringStarted, shots, decision, note, lease, absent, present, checked, targets, handedOver, deviceResult, ...entry }) {
  return entry;
}
function officeEntry({ lease, ...entry }) {
  return { ...entry, ...(lease?.until > Date.now() && { editing: lease.label }) };
}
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

function book(reg, day, user, amount, details = {}) {
  const invoice = reg.invoice;
  const { received, open } = balance(reg, day.config);
  requireRule(Number.isSafeInteger(amount) && amount !== 0 && amount <= open && amount >= -received,
    'Betrag oder Rechnung hat sich geändert. Bitte nochmals prüfen.', 409);
  const history = invoice.payments ?? (received ? [{ date: invoice.paid, amount: received, type: 'Altbestand' }] : []);
  invoice.payments = [...history, { date: today(), actor: user.number, amount, ...details }];
  invoice.paid = !invoice.cancelled && amount === open ? today() : null;
}

function nextInvoice(root) {
  let last = root.sequence ?? 0;
  for (const day of root.events) for (const reg of Object.values(day.registrations)) {
    if (reg.invoice) last = Math.max(last, Number(reg.invoice.number.split('-').at(-1)) || 0);
  }
  return last + 1;
}

function validateConfig(config) {
  const { event, issuer, disciplines, slots } = config ?? {};
  requireRule(isText(event?.title) && isText(event?.place) && isDate(event?.date), 'Bitte gültige Wettkampfdaten angeben.');
  requireRule([event.reportUntil, event.reviewUntil, event.submitUntil, event.resultsUntil].every((date) => !date || isDate(date)) &&
    (!event.reportUntil || !event.reviewUntil || event.reportUntil <= event.reviewUntil) &&
    [event.buffer, event.controlLead, event.travel].every((minutes) => isInteger(minutes ?? 0, 0, 240)),
  'Fristen oder Zeitpuffer ungültig. Die Vereinsprüfung muss nach dem Meldeschluss enden.');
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
    if (discipline.definition !== undefined) {
      requireRule(guideFields.every(([key, , max]) => {
        const value = discipline.definition?.[key];
        return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
      }), `${discipline.name}: Bitte Waffe, Scheibe, Ablauf, Fundstelle und Originalauszug der Beschreibung vollständig angeben.`);
    }
    const p = discipline.program;
    requireRule(isText(p?.version) && [5, 10].includes(p.size) && isInteger(p.blocks, 1, 20) &&
      typeof p.mode === 'string' && Object.hasOwn(modes, p.mode), `${discipline.name}: Bitte Wertungsprogramm prüfen.`);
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
      requireRule(isInteger(entry?.fee ?? 0, 0, 999900) && Number.isFinite(entry?.minimum ?? 0) &&
        (entry?.minimum ?? 0) >= 0 && Number.isFinite(entry?.teamMinimum ?? 0) && (entry?.teamMinimum ?? 0) >= 0 &&
        typeof (entry?.manual ?? false) === 'boolean', 'Ungültiges Klassenstartgeld oder Qualifikationslimit.');
      requireRule(isText(name) && !classes.has(name.toLowerCase()) && isInteger(min, 0, 120) &&
        (max === null || isInteger(max, min, 120)) && ['offen', 'w', 'm', 'd'].includes(division) &&
        (minAgeOnDate == null || isInteger(minAgeOnDate, 0, max ?? 120)), `${discipline.name}: Ungültige oder doppelte Klasse.`);
      classes.add(name.toLowerCase());
      const program = programFor(discipline, name);
      requireRule(isInteger(program.blocks, 1, 20) && typeof program.mode === 'string' && Object.hasOwn(modes, program.mode) &&
        validScore(entry.minimum ?? 0, program, program.blocks) &&
        validScore(entry.teamMinimum ?? 0, program, 3 * program.blocks),
      `${discipline.name} · ${name}: Serien und Qualifikationsgrenzen passen nicht zu ${programLabel(program)}.`);
      if (entry.manual) continue;
      const overlap = accepted.some((other) =>
        min <= (other.max ?? Infinity) && other.min <= (max ?? Infinity) &&
        (division === 'offen' || other.division === 'offen' || other.division === division));
      requireRule(!overlap, `${discipline.name}: Klassen überschneiden sich für dasselbe Alter und dieselbe Wertungsgruppe.`);
      accepted.push({ min, max, division });
    }
    byId.set(discipline.id, discipline);
  }
  requireRule(Array.isArray(slots) && slots.length > 0 && slots.length <= 1000, 'Bitte gültige Durchgänge angeben.');
  requireRule(Array.isArray(config.blocks ?? []) && (config.blocks ?? []).length <= 200, 'Ungültige Sperrzeiten.');
  for (const block of config.blocks ?? []) {
    const area = disciplines.find((d) => d.range === block?.range);
    requireRule(area && (block.lane === 0 || hasLane(area, block.lane)) && isInteger(block.start, 0, 1439) &&
      isInteger(block.end, block.start + 1, 1440), 'Sperrzeit: Bereich, Standnummer und Zeit prüfen.');
  }
  const ids = new Set();
  const scheduled = new Map();
  for (const slot of slots) {
    const discipline = byId.get(slot?.disciplineId);
    requireRule(discipline && validId(slot.id) && !ids.has(slot.id) &&
      isInteger(slot.minutes, event.controlLead ?? 0, 1440 - discipline.duration) && Array.isArray(slot.occupied) &&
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

function reviewedRules(championship, config, review, user) {
  const report = inspectRules(ruleProfile(championship), config);
  requireRule(review?.confirmed === true && isText(review.authority),
    'Bitte die Regelübersicht prüfen und die verantwortliche Stelle angeben.');
  requireRule(!report.deadlines.length || isText(review.deadlineDecision),
    'Bitte die Entscheidung zu den Fristen dokumentieren.');
  for (const row of report.disciplines) {
    const decision = review.decisions?.[row.id];
    row.blocked = decision?.blocked === true;
    if (row.blocked) continue;
    requireRule(!row.issues.length || isText(decision?.reason),
      `${config.disciplines.find((d) => d.id === row.id).name}: Entscheidung mit Fundstelle angeben oder Disziplin zurückstellen.`);
    if (isText(decision?.reason)) row.reason = decision.reason.trim();
  }
  requireRule(report.disciplines.some((d) => !d.blocked), 'Mindestens eine Disziplin muss freigegeben sein.');
  return { ...report, authority: review.authority.trim(), actor: user.number, at: new Date().toISOString(),
    ...(report.deadlines.length && { deadlineDecision: review.deadlineDecision.trim() }) };
}

function addMembers(demo, additions, organizers, mail) {
  requireRule(Array.isArray(additions) && additions.length > 0 && additions.length <= 1000, 'Bitte bis zu 1.000 Mitglieder pro Datei importieren.');
  const numbers = new Map([...demo.members, ...organizers].map((member) => [member.number, member]));
  const seen = new Set();
  const keys = ['name', 'street', 'postalCode', 'city', 'club'];
  for (const member of additions) {
    requireRule(typeof member?.number === 'string' && /^\d{1,20}$/.test(member.number) &&
      isDate(member.birthDate) && keys.every((key) => isText(member[key])) &&
      (member.email == null || typeof member.email === 'string') &&
      [undefined, '', 'w', 'm', 'd'].includes(member.division), 'Ungültige Mitgliedsdaten.');
    requireRule(!seen.has(member.number), `Mitgliedsnummer ${member.number} steht mehrfach in der Datei.`, 409);
    seen.add(member.number);
    const previous = numbers.get(member.number);
    const email = member.email?.trim() || (member.update ? previous?.email : '') || '';
    requireRule((!mail && !email) || validEmail(email), 'Gültige E-Mail-Adresse erforderlich.');
    if (member.update === true) {
      requireRule(previous && demo.members.includes(previous) && previous.birthDate === member.birthDate &&
        previous.club === member.club.trim() && (previous.profileVersion ?? 0) === member.profileVersion,
      `Mitglied ${member.number}: Geburtsdatum, Kameradschaft oder Datenstand prüfen. Wechsel separat erfassen.`, 409);
      Object.assign(previous, Object.fromEntries(keys.filter((key) => key !== 'club').map((key) => [key, member[key].trim()])),
        { email, profileVersion: (previous.profileVersion ?? 0) + 1 });
      continue;
    }
    requireRule(!previous, `Mitgliedsnummer ${member.number} ist bereits vergeben.`, 409);
    demo.members.push({ ...Object.fromEntries(['number', 'birthDate', ...keys].map((key) => [key, member[key].trim()])),
      division: member.division || '', email, roles: ['member'] });
  }
}

function clubWeaponBookings(demo, member) {
  return demo.members.flatMap(({ number, club }) => {
    const registration = demo.registrations[number];
    if (!registration || registration.status === 'draft' || (registration.identity?.club ?? club) !== member.club) return [];
    return registration.entries.filter(({ weapon }) => weapon).map(({ weapon, slotId }) => ({ weapon, slotId }));
  });
}

function classFor(demo, member, discipline) {
  const category = demo.exceptions?.[member.number]?.[discipline.id]?.category;
  const rule = discipline.classes.find((c) => c.name === category);
  return eligibleClass(rule ? { classes: [{ ...rule, manual: false }] } : discipline, demo.config.event.date, member);
}

function federalSources(demo, root) {
  const first = root.events.filter((day) => day.series === demo.series)
    .reduce((date, day) => day.config.event.date < date ? day.config.event.date : date, demo.config.event.date);
  const sources = new Map();
  for (const day of root.events) {
    if (day.unpublished || day.config.event.date >= first || day.config.event.date.slice(0, 4) !== first.slice(0, 4)) continue;
    if (!sources.has(day.series) && root.championships.some((c) => c.id === day.series && c.kind === 'Landesmeisterschaft') &&
      !root.events.some((d) => d.series === day.series && !d.unpublished && d.config.event.date >= first)) {
      sources.set(day.series, day);
    }
  }
  return [...sources.values()];
}

function federalQualification(day, root) {
  return root && isFederal(day, root) && (root.mailLogin || root.events.some((d) =>
    d.series === day.series && (d.requireLmQualification || d.source)));
}

function qualificationSource(demo, root) {
  if (!federalQualification(demo, root)) return root?.events.find((day) => day.id === demo.source);
  const candidates = federalSources(demo, root);
  const configured = root.events.find((d) => d.series === demo.series && d.source)?.source;
  const configuredDay = root.events.find((d) => d.id === configured);
  return configured ? candidates.find((d) => d.series === configuredDay?.series) : candidates.length === 1 ? candidates[0] : undefined;
}

function qualificationDays(demo, root) {
  const source = qualificationSource(demo, root);
  if (!source || source.series === demo.series) return [];
  const days = resultDays(source, root);
  return days.every((d) => d.publication === 'final' && d.config.event.date < demo.config.event.date) ? days : [];
}

function portalChampionship(day, root) {
  return root.championships.some((c) => c.id === day.series && ['Landesmeisterschaft', 'Bundesmeisterschaft'].includes(c.kind));
}

function priorTeams(days, root, discipline, category, program) {
  return teams(days.flatMap((day) => starts({ ...day, members: root.members }))).filter((group) =>
    group.length === 3 && new Set(group.map((r) => r.member.number)).size === 3 &&
    teamLeader(group).category === category && group.every((r) => r.discipline.id === discipline.id &&
      r.program.version !== 'Altbestand' && r.program.version === group[0].program.version &&
      sameProgram(r.program, program) && complete(r)));
}

function qualification(demo, member, discipline, category, root) {
  const rule = discipline.classes.find((item) => item.name === category);
  const program = programFor(discipline, category);
  const minimum = rule?.minimum ?? 0;
  const exception = demo.exceptions?.[member.number]?.[discipline.id];
  const previous = qualificationDays(demo, root);
  const performances = previous.flatMap((day) => (day.registrations[member.number]?.status === 'released' ? day.registrations[member.number].entries : [])
    .filter((entry) => complete(entry) && resolveEntry(entry, day.config).discipline.id === discipline.id));
  const scores = performances.filter((entry) => sameProgram(entry.program, program) && entry.program.version !== 'Altbestand')
    .map((entry) => sum(entry.series));
  const score = scores.length ? Math.max(...scores) : null;
  const compatible = exception?.program && sameProgram(exception.program, program);
  const manual = compatible ? exception.score : null;
  const teamMinimum = rule?.teamMinimum ?? 0;
  const team = teamMinimum && priorTeams(previous, root, discipline, category, program)
    .find((group) => group.some((r) => r.member.number === member.number));
  const teamScore = team ? sum(team.map((r) => sum(r.series))) : null;
  const requireLm = federalQualification(demo, root);
  const individualScore = requireLm ? Math.max(score ?? -1, manual ?? -1) : manual ?? score ?? -1;
  const individual = individualScore >= minimum || (!requireLm && !minimum) || !!(compatible && exception.approved);
  const teamOnly = !individual && teamScore !== null && teamScore >= teamMinimum;
  const useManual = manual != null && (!requireLm || score === null || (score < minimum && manual >= minimum));
  const proof = compatible && exception.approved ? 'Sonderzulassung' : useManual ? 'Externer Nachweis' :
    score != null ? 'Endgültiges Ergebnis' : minimum ? 'Nachweis fehlt' : 'Kein Einzellimit';
  const review = demo.ruleReview?.disciplines.find((d) => d.id === discipline.id);
  const condition = review?.conditions.find((c) => c.name === category);
  const reason = requireLm && (!previous.length ? 'Es liegen noch keine endgültigen Ergebnisse der zugeordneten Landesmeisterschaft vor.'
    : !performances.length ? 'Für dich liegt in dieser Disziplin kein gültiges LM-Ergebnis vor.'
      : !individual && !teamOnly ? (score === null && manual == null ? 'Die LM-Wertung passt nicht zum Programm der Bundesmeisterschaft.'
        : 'Das Ergebnis reicht für die Bundesqualifikation nicht aus.') : '');
  return { program, fee: rule?.fee ?? discipline.fee, minimum, teamMinimum, score: useManual ? manual : score,
    proof, teamScore, teamOnly, reason, passed: !review?.blocked && !reason && (individual || teamOnly),
    ...(review && { blocked: review.blocked, reference: review.reference, condition,
      age: Number(demo.config.event.date.slice(0, 4)) - Number(member.birthDate.slice(0, 4)),
      min: rule?.min, max: rule?.max, manual: rule?.manual, minAgeOnDate: rule?.minAgeOnDate }) };
}

function saveRegistration(demo, member, payload, root, late = false) {
  requireRule(!root?.mailLogin || portalChampionship(demo, root), 'Anmeldungen gibt es nur für Landes- und Bundesmeisterschaften.', 409);
  requireRule(!member.membership?.at(-1)?.until, 'Dieses Mitglied ist ausgetreten.', 409);
  requireRule(!root?.events.some((d) => d.series === demo.series && d.publication === 'final'),
    'Die Meisterschaft ist bereits abgeschlossen.', 409);
  const previous = demo.registrations[member.number] ?? emptyRegistration;
  requireRule(payload?.version === undefined || payload.version === (previous.version ?? 0),
    'Die Anmeldung wurde an einem anderen Gerät geändert. Bitte prüfe deine Auswahl erneut.', 409);
  requireRule(previous.status === 'draft', 'Diese Meldung wurde bereits eingereicht.', 409);
  requireRule(['draft', 'submitted'].includes(payload?.status) && Array.isArray(payload.entries) &&
    payload.entries.length <= demo.config.disciplines.length, 'Ungültige Meldung.');
  const removingOnly = payload.status === 'draft' && payload.entries.length < previous.entries.length &&
    payload.entries.every((entry) => previous.entries.some((start) => start.slotId === entry?.slotId &&
      start.lane === entry.lane && start.teamRequested === entry.teamRequested && (start.weapon ?? '') === (entry.weapon ?? '')));
  const closed = Object.values(demo.registrations).some(({ status }) => status === 'released');
  requireRule(removingOnly || (!demo.archived && (late || !expired(demo.config.event.reportUntil)) &&
    !expired(demo.config.event.reviewUntil)), 'Die Meldefrist ist abgelaufen.', 409);
  requireRule(!closed || removingOnly, 'Der Startplan ist bereits freigegeben.', 409);

  const entries = payload.entries.map((entry) => {
    const slot = demo.config.slots.find(({ id }) => id === entry?.slotId);
    const discipline = demo.config.disciplines.find(({ id }) => id === slot?.disciplineId);
    requireRule(discipline && hasLane(discipline, entry.lane) && typeof entry.teamRequested === 'boolean', 'Ungültiger Start.');
    const category = classFor(demo, member, discipline);
    requireRule(category, `${discipline.name}: Für dieses Mitglied ist keine Klasse zugeordnet.`);
    const check = qualification(demo, member, discipline, category, root);
    requireRule(!check.blocked, `${discipline.name}: Die Wettkampfleitung prüft noch die Regeln.`, 409);
     requireRule(removingOnly || check.passed, `${discipline.name}: ${check.reason || `Qualifikation fehlt (${check.minimum} Ringe).`}`, 409);
    requireRule(removingOnly || !check.teamOnly || entry.teamRequested, 'Nur mit der qualifizierten Mannschaft möglich.', 409);
    const code = entry.weapon ?? '';
    requireRule(typeof code === 'string' && /^[a-zA-Z0-9-]{0,24}$/.test(code.trim()),
      'Für die Waffenkennung bitte maximal 24 Buchstaben, Ziffern oder Bindestriche verwenden.');
    const prior = previous.entries.find((item) => resolveEntry(item, demo.config).discipline.id === discipline.id);
    return { slotId: slot.id, lane: entry.lane, teamRequested: entry.teamRequested, category, fee: check.fee, weapon: weaponKey(code),
      startNumber: prior?.startNumber };
  });
  if (!removingOnly && (entries.length || payload.status === 'submitted')) {
    const problem = submissionError(entries, { ...demo, weaponBookings: clubWeaponBookings(demo, member) });
    requireRule(!problem, problem, 409);
    const external = conflictsElsewhere(root?.events ?? [], demo, member, entries);
    requireRule(!external, external, 409);
  }
  demo.registrations[member.number] = { status: payload.status, entries, version: (previous.version ?? 0) + 1,
    question: payload.status === 'draft' ? previous.question : undefined };
  if (entries.length && payload.status === 'submitted' && federalQualification(demo, root)) {
    demo.source = qualificationSource(demo, root)?.id;
  }
}

function saveSelection(current, member, { days, status }, root) {
  requireRule(Array.isArray(days) && days.length && days.length <= root.events.length &&
    new Set(days.map((d) => d?.id)).size === days.length, 'Bitte prüfe die Wettkampftage.');
  const changed = [];
  const numbers = new Map();
  for (const item of days) {
    const day = root.events.find((d) => d.id === item?.id && d.series === current.series && !d.unpublished && !d.archived);
    requireRule(day, 'Dieser Tag gehört nicht zur offenen Meisterschaft.', 409);
    requireRule(Number.isInteger(item.version) && item.configVersion === (day.configVersion ?? 0),
      'Die Ausschreibung wurde geändert. Bitte prüfe die Auswahl erneut.', 409);
    day.members = root.members;
    for (const entry of day.registrations[member.number]?.entries ?? []) {
      numbers.set(resolveEntry(entry, day.config).discipline.id, entry.startNumber);
    }
    try {
      saveRegistration(day, member, { version: item.version, entries: item.entries, status }, root);
    } catch (error) {
      if (error instanceof RequestError) error.message = `${day.config.event.date.split('-').reverse().join('.')} · ${day.config.event.place}: ${error.message}`;
      throw error;
    }
    const reg = day.registrations[member.number];
    // Let subsequent days see tentative choices during validation only.
    reg.status = 'submitted';
    changed.push({ day, reg });
  }
  const used = new Set(changed.flatMap(({ reg }) => reg.entries.map((e) => e.startNumber)));
  for (const { day, reg } of changed) {
    reg.status = status;
    for (const entry of reg.entries) {
      const number = numbers.get(resolveEntry(entry, day.config).discipline.id);
      if (number && !used.has(number)) {
        entry.startNumber = number;
        used.add(number);
      }
    }
  }
}

function championshipStarts(day, root) {
  return root.events.filter((d) => !d.unpublished && d.series === day.series)
    .flatMap((d) => starts({ ...d, members: root.members }, ['submitted', 'confirmed', 'released']));
}

function teamIssue(group, root) {
  if (group.length !== 3) return `Mannschaft unvollständig (${group.length} von 3 Starts)`;
  const leader = teamLeader(group);
  if (group.some((r) => r.category !== leader.category &&
    qualification(r.day, r.member, r.discipline, r.category, root).teamOnly))
    return 'Nur in der nachgewiesenen Mannschaftsklasse qualifiziert';
  if (!group.every((r) => sameProgram(r.program, leader.program) && r.program.version === leader.program.version))
    return 'Unterschiedliche Wertungsprogramme';
  if (leader.team.startsWith('G') && group.every((r) => r.category === leader.category))
    return 'Für eine reine Klasse bitte eine M-Mannschaft wählen';
  const limit = Math.max(...group.map((r) =>
    r.discipline.classes.find((c) => c.name === leader.category)?.teamMinimum ?? 0));
  if (!limit) return '';
  const sources = group.map((r) => qualificationDays(r.day, root));
  const common = sources[0].filter((d) => sources.every((list) => list.includes(d)));
  const numbers = new Set(group.map((r) => r.member.number));
  const qualified = priorTeams(common, root, leader.discipline, leader.category, leader.program).some((team) =>
    team.every((r) => numbers.has(r.member.number)) && sum(team.map((r) => sum(r.series))) >= limit);
  return qualified ? '' : `Keine gemeinsame Mannschaftswertung ab ${limit} Ringen nachgewiesen`;
}

function clubTasks(day, reviewer, root) {
  const rows = championshipStarts(day, root).filter((r) => r.member.club === reviewer.club);
  const issues = {};
  const questions = {};
  for (const member of day.members) {
    if (member.club !== reviewer.club) continue;
    const reg = day.registrations[member.number];
    if (reg?.status === 'draft' && reg.question) questions[member.number] = reg.question;
  }
  for (const r of rows) {
    if (r.day.id !== day.id) continue;
    if (r.teamRequested && !r.team) issues[r.member.number] = 'Mannschaftswunsch offen';
    if (!qualification(day, r.member, r.discipline, r.category, root).passed) issues[r.member.number] = 'Qualifikation prüfen';
  }
  for (const group of teams(rows)) {
    // The club sees only its own starts in a district team.
    const issue = group[0].district ? '' : teamIssue(group, root);
    if (issue) for (const r of group) if (r.day.id === day.id) issues[r.member.number] = issue;
  }
  for (const r of rows) {
    if (r.day.id === day.id && r.registration.ruleCheck) issues[r.member.number] = 'Regelnachtrag einzeln prüfen';
  }
  const summary = root.events.filter((d) => d.series === day.series && !d.unpublished && !d.archived).map((d) => {
    const registrations = root.members.filter((m) => m.club === reviewer.club)
      .map((m) => d.registrations[m.number]).filter(Boolean);
    return { id: d.id, date: d.config.event.date, place: d.config.event.place,
      pending: registrations.filter((r) => r.status === 'submitted').length,
      questions: registrations.filter((r) => r.status === 'draft' && r.question).length };
  }).sort((a, b) => a.date.localeCompare(b.date));
  return { issues, questions, summary, people: new Set(rows.map((r) => r.member.number)).size,
    count: rows.length, teams: teams(rows).filter((g) => g.length === 3).length,
    roster: rows.filter((r) => r.teamRequested || r.team).map((r) => ({
    id: r.day.id, date: r.day.config.event.date, name: r.member.name, discipline: r.discipline.name,
    category: r.category, team: r.team, start: r.startNumber, status: r.registration.status,
  })) };
}

function checkUnlocked(day, reg, root) {
  requireRule(!reg.entries.some((e) => e.teamClass), 'Bitte zuerst die Sondermannschaft vom Landesschießwart auflösen lassen.', 409);
  const locked = teams(championshipStarts(day, root)).some((group) =>
    group.some((r) => r.registration === reg) && group.some((r) => r.registration.status === 'released'));
  requireRule(!locked, 'Ein Mannschaftsstart wurde bereits freigegeben. Bitte den Landesschießwart kontaktieren.', 409);
}

function reviewRegistration(demo, reviewer, { number, slotId, team, confirm, sendBack, reopen, question, ruleCheck } = {}, root) {
  const member = demo.members.find((entry) => entry.number === number);
  requireRule(member && member.club === reviewer.club, 'Diese Meldung gehört nicht zu deinem Verein.', 403);
  const registration = demo.registrations[number];
  if (reopen && registration?.status === 'confirmed') {
    checkUnlocked(demo, registration, root);
    requireRule(!expired(demo.config.event.reviewUntil), 'Die Prüffrist ist abgelaufen.', 409);
    registration.status = 'submitted';
    return;
  }
  if (sendBack && ['submitted', 'confirmed'].includes(registration?.status)) {
    checkUnlocked(demo, registration, root);
    registration.version = (registration.version ?? 0) + 1;
    requireRule(isText(question), 'Bitte die Rückfrage in höchstens 250 Zeichen formulieren.');
    requireRule(!expired(demo.config.event.reportUntil) && !expired(demo.config.event.reviewUntil),
      'Die Frist ist abgelaufen. Das Mitglied kann nicht erneut anmelden.', 409);
    registration.question = question.trim();
    for (const start of registration.entries) delete start.team;
    registration.status = 'draft';
    return;
  }
  requireRule(registration?.status === 'submitted', 'Die Meldung ist nicht mehr in Prüfung.', 409);
  if (confirm === true) {
    requireRule(!registration.ruleCheck || registration.ruleCheck === ruleCheck,
      'Bitte zuerst den aktuellen Regelnachtrag lesen und einzeln bestätigen.', 409);
    if (federalQualification(demo, root)) {
      requireRule(registration.entries.every((entry) => {
        const { discipline } = resolveEntry(entry, demo.config);
        return qualification(demo, member, discipline, entry.category, root).passed;
      }), 'Die Bundesqualifikation ist nicht mehr nachgewiesen. Bitte die Meldung prüfen.', 409);
    }
    delete registration.ruleCheck;
    registration.status = 'confirmed';
    return;
  }
  const entry = registration.entries.find((start) => start.slotId === slotId);
  requireRule(entry && typeof team === 'string' && /^([MG][1-9]\d?)?$/.test(team), 'Ungültige Mannschaftszuordnung.');
  requireRule(!team.startsWith('G') || mixedBand(resolveEntry(entry, demo.config).discipline.id, entry.category),
    'Für diese Klasse ist keine automatische gemischte Mannschaft vorgesehen.');
  entry.team = team;
  requireRule(!teams(championshipStarts(demo, root)).some((group) => group.length > 3 && group.some((r) => r.entry === entry)), 'Die Mannschaft ist bereits voll.', 409);
}

function teamProblems(day, root) {
  const problems = [];
  for (const member of root.members) {
    const reg = day.registrations[member.number];
    if (reg?.status !== 'confirmed') continue;
    const registrations = { ...day.registrations };
    delete registrations[member.number];
    const check = { ...day, registrations };
    const conflict = submissionError(reg.entries, { ...check, weaponBookings: clubWeaponBookings(check, member) }) ||
      conflictsElsewhere(root.events, day, member, reg.entries);
    if (conflict) problems.push(`${member.name}: ${conflict}`);
    for (const entry of reg.entries) {
      const { discipline } = resolveEntry(entry, day.config);
      const check = qualification(day, member, discipline, entry.category, root);
      if (classFor(day, member, discipline) !== entry.category || !check.passed || (check.teamOnly && !entry.team)) {
        problems.push(`${member.name} · ${discipline.name}: Klasse oder Qualifikation prüfen.`);
      }
    }
  }
  for (const group of teams(championshipStarts(day, root))) {
    if (!group.some((r) => r.day.id === day.id)) continue;
    const first = teamLeader(group);
    const reason = teamIssue(group, root) || (group.some((r) => r.registration.status === 'submitted')
      ? 'Vereinsbestätigung fehlt' : '');
    if (reason) problems.push(`${first.member.club} · ${first.discipline.name} · ${first.category} · ${first.team}: ${reason}.`);
  }
  return problems;
}

function editableStart(r) {
  return ['confirmed', 'released'].includes(r.registration.status) && !r.day.archived &&
    r.day.publication !== 'final' && !reserved(r) && !r.series?.length && !r.scoringStarted && !r.absent && !r.handedOver;
}

function lineupOptions(day, root) {
  const rows = championshipStarts(day, root);
  const describe = (r) => ({ start: r.startNumber, name: r.member.name, club: r.member.club, category: r.category,
    date: r.day.config.event.date, discipline: r.discipline.name, id: r.discipline.id });
  return {
    free: rows.filter((r) => !r.team && editableStart(r)).map(describe),
    groups: teams(rows).filter((g) => g.every(editableStart)).map((group) => ({
      team: group[0].team, district: group[0].district, category: teamLeader(group).category,
      roster: group.map(describe), released: group.some((r) => r.registration.status === 'released'),
    })),
  };
}

function changeLineup(day, user, body, root) {
  const { previous, selected, verified, reason } = body;
  requireRule(Array.isArray(previous) && Array.isArray(selected) && (previous.length || selected.length) && verified === true && isText(reason),
    'Bitte Prüfung vor dem ersten Schuss bestätigen und begründen.');
  const rows = championshipStarts(day, root);
  const old = teams(rows).find((g) => g.length === previous.length && g.every((r) => previous.includes(r.startNumber))) ?? [];
  requireRule(old.length === previous.length && old.every(editableStart), 'Die Aufstellung hat sich geändert oder wurde bereits gewertet.', 409);
  const first = old[0];
  const team = first?.team ?? body.team;
  const district = first?.district ?? body.district;
  const category = first?.teamClass ?? body.category;
  const next = rows.filter((r) => selected.includes(r.startNumber));
  requireRule(next.every((r) => editableStart(r) && (!r.team || old.includes(r))) &&
    (old.length || typeof team === 'string' && /^[AK]([1-9]\d?)$/.test(team)), 'Bitte freie bestätigte Starts wählen.', 409);
  for (const r of old) {
    requireRule(next.includes(r) || r.registration.status !== 'released' ||
      !qualification(r.day, r.member, r.discipline, r.category, root).teamOnly,
    'Ein bereits freigegebener Start ist nur über diese Mannschaft qualifiziert.', 409);
    delete r.entry.team;
    delete r.entry.teamClass;
    delete r.entry.district;
  }
  if (!selected.length) {
    requireRule(old.length && old.every((r) => r.registration.status === 'confirmed'), 'Freigegebene Mannschaften können nur umbesetzt werden.', 409);
    return;
  }
  const base = first ?? next[0];
  requireRule(!old.length || (old.length === 3 && old.filter((r) => next.includes(r)).length === 2),
    'Bitte genau einen Start ersetzen.');
  requireRule(selected.length === 3 && next.length === 3 && new Set(next.map((r) => r.member.number)).size === 3 &&
    next.every((r) => r.discipline.id === base.discipline.id && (team.startsWith('K') || r.member.club === base.member.club)),
  'Drei verschiedene Personen derselben Disziplin und Kameradschaft auswählen.');
  if (team.startsWith('K')) {
    requireRule(isText(district) && district.trim().length <= 80 && /^(?:Damen )?Senioren II?$|^Beh II?$/.test(category) &&
      next.every((r) => r.category === category), 'Kreisverband und gleiche Klasse Senioren I, Senioren II, Beh I oder Beh II erforderlich.');
  } else if (team.startsWith('A')) {
    requireRule(['Schützen', 'Klasse I'].includes(category) && next.some((r) => r.category === category) &&
      next.some((r) => r.category !== category) && next.every((r) =>
        (category === 'Klasse I' ? /^Klasse (I|II|III|IV)$/.test(r.category)
          : /^(Schützen|Alters|Senioren( I{1,2})?)$/.test(r.category) && r.discipline.id !== 'kk') &&
        r.discipline.classes.some((c) => c.name === category) &&
        qualification(r.day, r.member, r.discipline, category, root).passed),
    'Nur passende Auffüllungen in Schützen oder Klasse I mit nachgewiesener Qualifikation sind möglich.');
  } else {
    requireRule(next.every((r) => team.startsWith('G')
      ? mixedBand(r.discipline.id, r.category) === mixedBand(base.discipline.id, base.category)
      : r.category === base.category), 'Ersatz passt nicht zur Mannschaftsklasse.');
  }
  for (const r of next) {
    r.entry.team = team;
    if (/^[AK]/.test(team)) r.entry.teamClass = category;
    if (team.startsWith('K')) r.entry.district = district.trim();
  }
  const group = teams(championshipStarts(day, root)).find((g) => g.some((r) => r.entry === next[0].entry));
  requireRule(group.length === 3, 'Diese Mannschaftsnummer ist schon vergeben.', 409);
  const problem = teamIssue(group, root);
  requireRule(!problem, problem, 409);
}

function personalDay(day, number) {
  const reg = day.registrations[number];
  if (!reg?.entries.length) return {};
  const starts = reg.entries.map((entry) => resolveEntry(entry, day.config));
  return {
    hasRuleNote: day.ruleNotes?.some((note) => starts.some((s) => note.id === s.discipline.id)),
    question: !!reg.question, status: reg.status, count: starts.length,
    firstStart: Math.min(...starts.map((s) => s.slot.minutes)),
    amount: starts.reduce((total, s) => total + s.discipline.fee, 0),
  };
}

// A read snapshot owns fresh registration objects. Only occupancy is viewer-independent.
const lanePlans = new WeakMap();
function lanePlan(day) {
  if (!lanePlans.has(day.registrations)) {
    lanePlans.set(day.registrations, Object.fromEntries(day.config.slots.map((s) => [s.id, [...occupiedLanes(s, day)]])));
  }
  return lanePlans.get(day.registrations);
}

const publicRuleNotes = (day) => day.ruleNotes?.map(({ actor, affected, ...note }) => note);

function memberPlan(day, user, root) {
  const demo = { ...day, members: root.members };
  const reg = day.registrations[user.number] ?? emptyRegistration;
  const eligibleClasses = Object.fromEntries(day.config.disciplines.map((d) => [d.id, classFor(day, user, d)]));
  const { event, blocks, slots, disciplines } = day.config;
  const external = root.events.filter((d) => d.id !== day.id && !d.unpublished && d.config.event.date === event.date)
    .flatMap((d) => starts({ ...d, members: root.members }, ['submitted', 'confirmed', 'released']));
  return {
    eventId: day.id, configVersion: day.configVersion ?? 0, eligibleClasses, ruleNotes: publicRuleNotes(day),
    config: { event, blocks, slots: slots.map(({ occupied, ...s }) => s), disciplines: disciplines.map(({ classes, ...d }) => d) },
    registrations: { [user.number]: { status: reg.status, version: reg.version ?? 0, question: reg.question,
      entries: reg.entries.map(publicEntry) } },
    qualifications: Object.fromEntries(disciplines.map((d) => [d.id, qualification(day, user, d, eligibleClasses[d.id], root)])),
    weaponBookings: clubWeaponBookings(demo, user),
    external: external.filter((r) => r.member.number === user.number || (r.member.club === user.club && r.weapon) ||
      rangeKey(event.place) === rangeKey(r.day.config.event.place)).map((r) => ({
      ...startTiming(r, r.day.config.event), own: r.member.number === user.number,
      weapon: r.member.club === user.club ? r.weapon : undefined,
      ...(rangeKey(event.place) === rangeKey(r.day.config.event.place) && { lane: r.lane }),
    })),
    occupiedBySlot: lanePlan(demo),
    closed: !!day.archived || root.events.some((d) => d.series === day.series && d.publication === 'final') || expired(event.reportUntil) || expired(event.reviewUntil) ||
      Object.values(day.registrations).some((r) => r.status === 'released'),
  };
}

function snapshot(demo, user, root) {
  const privacy = root.mailLogin ? process.env.KYFF_PRIVACY_URL : undefined;
  if (root.mailLogin && !user) return { eventId: 'main', events: [], session: null, mailLogin: true, privacy };
  const role = user?.role;
  const admin = role === 'admin';
  if (demo.unpublished && !admin) demo = { ...root.events[0], members: root.members };
  const internal = admin || role === 'state';
  const office = ['scorer', 'control', 'range', 'cashier'].includes(role);
  const members = demo.members.filter((member) => role === 'admin' ||
    (office && demo.registrations[member.number]?.status === 'released') ||
    (role === 'club' && member.club === user.club) ||
    role === 'state' ||
    (role === 'member' && member.number === user.number));
  const config = role === 'admin' ? demo.config : {
    event: demo.config.event,
    blocks: demo.config.blocks,
    issuer: role === 'member' && demo.registrations[user.number]?.status === 'released' ? demo.config.issuer : null,
    slots: demo.config.slots.map(({ occupied, ...slot }) => slot),
    disciplines: demo.config.disciplines.map(({ classes, ...discipline }) => discipline),
  };
  const registrations = Object.fromEntries(members.flatMap(({ number }) => {
    const registration = demo.registrations[number];
    if (!registration || (role !== 'member' && registration.status === 'draft') ||
      (role === 'club' && registration.identity && registration.identity.club !== user.club)) return [];
    if (internal) return [[number, { ...registration, invoice: admin ? registration.invoice : undefined, entries: registration.entries.map(officeEntry) }]];
    if (office) return [[number, { status: registration.status, identity: registration.identity, invoice: role === 'cashier' ? registration.invoice : undefined,
      entries: registration.entries.map((entry) => role === 'scorer' ? officeEntry(entry) : ({
        ...publicEntry(entry), ...(role !== 'cashier' && { absent: entry.absent, present: entry.present, checked: entry.checked,
          targets: entry.targets, handedOver: entry.handedOver, evaluated: !!entry.series?.length || !!entry.scoringStarted }),
      })) }]];
    const invoice = registration.invoice;
     return [[number, { status: registration.status, identity: registration.identity, version: registration.version ?? 0, question: registration.question, ruleCheck: registration.ruleCheck,
      invoice: role === 'member' && invoice ? { number: invoice.number, date: invoice.date, due: invoice.due, paid: invoice.paid,
        cancelled: invoice.cancelled && { number: invoice.cancelled.number, date: invoice.cancelled.date, reason: invoice.cancelled.reason },
         recipient: invoice.recipient, ...balance(registration, demo.config) } : undefined,
      entries: registration.entries.map(publicEntry) }]];
  }));
  const eligibleClasses = role === 'member' ? Object.fromEntries(demo.config.disciplines.map((discipline) =>
    [discipline.id, classFor(demo, user, discipline)])) : {};
  const allRegistrations = Object.values(demo.registrations);
  const finalSeries = new Set(root.events.filter((d) => d.publication === 'final').map((d) => d.series));
  const visibleDays = root.events.filter((day) => admin || (!day.unpublished &&
    (!root.mailLogin || portalChampionship(day, root) || !!day.publication)));
  const finances = admin || role === 'cashier' ? visibleDays.filter((d) => d.series === demo.series).flatMap((d) =>
    Object.values(d.registrations).filter((r) => r.invoice).map((r) => balance(r, d.config))) : null;
  return {
    nextInvoice: admin ? nextInvoice(root) : undefined,
    devices: admin || role === 'scorer' ? root.devices ?? [] : undefined,
    financeTotals: finances?.reduce((acc, item) => {
      for (const k of Object.keys(acc)) acc[k] += item[k];
      return acc;
    }, { billed: 0, received: 0, open: 0, refund: 0 }),
    archive: role === 'member' ? archive(root, user.number) : undefined,
    awardTemplate: user ? templateFor(root, demo.series) : undefined,
    plan: role === 'member' ? visibleDays.filter((day) => day.series === demo.series && !day.archived)
      .map((day) => memberPlan(day, user, root)).sort((a, b) => a.config.event.date.localeCompare(b.config.event.date)) : undefined,
    championships: root.championships.filter((c) => visibleDays.some((day) => day.series === c.id)),
    unpublished: !!demo.unpublished,
    teamProblems: role === 'state' ? teamProblems(demo, root) : undefined,
    lineups: role === 'state' ? lineupOptions(demo, root) : undefined,
    clubTasks: role === 'club' ? clubTasks(demo, user, root) : undefined,
    ...resultView(demo, user, root, internal),
    recentScores: admin || role === 'scorer' ? [...new Set(root.audit.filter((a) => a.event === demo.id &&
      a.action === '/result' && a.actor === user.number).reverse().map((a) => a.startNumber))].slice(0, 5) : undefined,
    mailLogin: !!root.mailLogin,
    privacy,
    eventId: demo.id, series: demo.series, source: admin ? qualificationSource(demo, root)?.id : undefined,
    federal: isFederal(demo, root), requireLmQualification: !!federalQualification(demo, root),
    lmSources: admin && isFederal(demo, root) ? federalSources(demo, root).map((d) => ({
      id: d.id, name: root.championships.find((c) => c.id === d.series).name,
    })) : undefined,
    sourceLocked: root.events.some((d) => d.series === demo.series && d.source &&
      Object.values(d.registrations).some((r) => r.status !== 'draft' && r.entries.length)),
    archived: !!demo.archived, announcement: demo.announcement,
    events: visibleDays.map((day) => ({
      ...day.config.event, id: day.id, unpublished: !!day.unpublished, archived: !!day.archived, series: day.series,
      closed: day.archived || finalSeries.has(day.series) || expired(day.config.event.reportUntil) || expired(day.config.event.reviewUntil) ||
        Object.values(day.registrations).some((reg) => reg.status === 'released'),
      publication: day.publication, ...(role === 'member' && personalDay(day, user.number)) })),
    bookedElsewhere: role === 'member' && demo.series ? root.events.flatMap((day) => {
      const reg = day.registrations[user.number];
      if (day.id === demo.id || day.series !== demo.series || !reg || reg.status === 'draft') return [];
      return reg.entries.map((entry) => resolveEntry(entry, day.config).discipline.id);
    }) : [],
    expired: expired(demo.config.event.reportUntil) || expired(demo.config.event.reviewUntil),
    audit: admin ? root.audit.slice(-50).reverse() : undefined,
    exceptions: admin ? demo.exceptions : undefined,
    ruleHistory: admin ? demo.ruleHistory : undefined,
    ruleReview: internal ? demo.ruleReview : undefined,
    ruleNotes: internal ? demo.ruleNotes : user ? publicRuleNotes(demo) : undefined,
    blockedDisciplines: role === 'club' || role === 'state' ? demo.ruleReview?.disciplines.filter((d) => d.blocked).map((d) => d.id) : undefined,
    ruleStarts: admin && demo.ruleReview ? Object.values(demo.registrations).flatMap((reg) => reg.entries.map((entry) => ({
      id: resolveEntry(entry, demo.config).discipline.id, number: entry.startNumber, status: reg.status,
    }))) : undefined,
    publication: demo.publication ?? 'internal',
    qualifications: role === 'member' ? Object.fromEntries(demo.config.disciplines.map((d) =>
      [d.id, qualification(demo, user, d, eligibleClasses[d.id], root)])) : {},
    config, configVersion: demo.configVersion ?? 0, registrations, eligibleClasses,
    weaponBookings: role === 'member' ? clubWeaponBookings(demo, user) : [],
    session: user ? { number: user.number, role, roles: user.roles ?? [role], name: user.name, club: user.club } : null,
    organizations: admin ? root.organizations : undefined,
    startContact: user ? demo.startContact : undefined,
    members: members.map(({ number, name, club, street, postalCode, city, division, email, role: access, roles, membership, profileVersion }) => {
      if (role === 'member') return { number, name, club, street, postalCode, city, year: user.birthDate.slice(0, 4) };
      return admin ? { number, name, club, division, street, postalCode, city, email, access, roles, membership, profileVersion } :
        { number, name, club, ...(role !== 'club' && demo.registrations[number]?.identity), inactive: !!membership?.at(-1)?.until };
    }),
    configurationLocked: !!demo.archived || allRegistrations.some(({ entries }) => entries.length > 0),
    closed: !!demo.archived || (!!root.mailLogin && !portalChampionship(demo, root)) ||
      allRegistrations.some(({ status }) => status === 'released'),
    pending: role === 'state' ? allRegistrations.filter(({ status }) => status === 'submitted').length : 0,
    occupiedBySlot: lanePlan(demo),
  };
}

function seedDemo(scenario) {
  if (!['siegen', 'season'].includes(scenario)) return structuredClone(initialDemo);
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

function seedFor(scenario, mail) {
  return () => {
    if (!mail) return newSeason(seedDemo(scenario), scenario === 'season');
    const empty = newSeason(structuredClone(initialDemo), false);
    empty.mailLogin = true;
    empty.members = [];
    for (const slot of empty.events[0].config.slots) slot.occupied = [];
    return empty;
  };
}

export async function createPostgresApi(options, path, scenario = process.env.KYFF_SCENARIO, mail = configuredMail()) {
  const store = await postgresStore(options, seedFor(scenario, mail), path);
  return createApi(store, scenario, mail);
}

export function configuredApi() {
  return process.env.KYFF_STORAGE === 'postgres' ? createPostgresApi({}, process.env.KYFF_DATABASE) : createApi();
}

export function createApi(databasePath = process.env.KYFF_DATABASE ?? '.data/portal.sqlite', scenario = process.env.KYFF_SCENARIO, mail = configuredMail()) {
  const organizers = mail ? [mail.admin] : staff;
  const codes = mailCodes(mail);
  const seed = seedFor(scenario, mail);
  const store = typeof databasePath === 'string' ? sqliteStore(databasePath, seed) : databasePath;
  // Share only the in-flight read, never a response or a write transaction.
  let reading;
  function readTogether() {
    if (!reading) {
      const current = Promise.resolve(store.read()).finally(() => {
        if (reading === current) reading = undefined;
      });
      reading = current;
    }
    return reading;
  }
  function load(req, data) {
    const root = loadSeason(data);
    const demo = root.events.find(({ id }) => id === (req.query.event || 'main'));
    requireRule(demo, 'Wettkampftag nicht gefunden.', 404);
    demo.members = root.members;
    requireRule(!demo.unpublished || userFor(req, demo)?.role === 'admin', 'Wettkampftag nicht gefunden.', 404);
    return { root, demo };
  }
  const app = express();
  if (process.env.KYFF_PROXY === '1') app.set('trust proxy', 1);
  app.locals.close = store.close;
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
    const organizer = organizers.find(({ number }) => number === session.number && !demo.members.some((m) => m.number === number));
    if (organizer) return organizer;
    const member = demo.members.find(({ number }) => number === session.number);
    return member && member.role !== 'disabled' && member.roles.includes(session.role) ? { ...member, role: session.role } : null;
  }

  function mutate(role, operation) {
    return async (req, res) => {
      const saved = await store.update(req, (data) => {
        let { root, demo } = load(req, data);
        const user = userFor(req, demo);
        requireRule(user && [role].flat().includes(user.role), 'Für diese Aktion fehlt die Berechtigung.', user ? 403 : 401);
        requireRule(!demo.archived || ['/archive', '/copy', '/reset', '/payment', '/club-payment', '/statement', '/members', '/membership', '/organization', '/member-division', '/access'].includes(req.path), 'Dieser Wettkampftag ist archiviert.', 409);
        const previous = ['/result', '/control', '/move'].includes(req.path)
          ? demo.registrations[req.body.number]?.entries.find((e) => e.slotId === req.body.slotId) : null;
        const before = previous && { lane: previous.lane, targets: previous.targets, handedOver: previous.handedOver, series: previous.series,
          present: previous.present, checked: previous.checked, absent: previous.absent, shots: previous.shots,
          decision: previous.decision, note: previous.note };
        if (req.path === '/reset') {
          requireRule(!mail, 'Zurücksetzen ist nur in der Demo möglich.', 403);
          root = prepareSeason(seed());
          demo = root.events[0];
        } else {
          const next = operation(demo, user, req.body, root, req);
          if (next) demo = next;
        }
        prepareSeason(root);
        demo.members = root.members;
        const entry = demo.registrations[req.body?.number]?.entries?.find((e) => e.slotId === (req.body.nextSlot ?? req.body.slotId));
        root.audit.push({ at: new Date().toISOString(), event: demo.id, actor: user.number, role: user.role, action: req.path,
          championship: demo.series, before: before ?? undefined,
          days: req.path === '/selection' ? req.body.days.map((d) => d.id) : undefined,
          paperChecked: req.path === '/control' && user.role === 'range' && entry?.handedOver &&
            !entry.checked && req.body.paperChecked === true ? true : undefined,
          lineup: req.path === '/lineup' ? { previous: req.body.previous, selected: req.body.selected, reason: req.body.reason,
            verified: req.body.verified, ...(!req.body.previous.length && { team: req.body.team, category: req.body.category,
              district: req.body.team.startsWith('K') ? req.body.district.trim() : undefined }) } : undefined,
          reason: ['/result', '/publish', '/result-period', '/payment', '/invoice-sequence'].includes(req.path) && isText(req.body.reason) ? req.body.reason.trim() : undefined,
          sequence: req.path === '/invoice-sequence' ? { from: req.body.previous, to: req.body.next } : undefined,
           publication: req.publicationChange,
           membership: req.membershipChange,
          device: req.deviceAudit,
          targetsVerified: req.path === '/result' && req.body.targetsVerified === true ? true : undefined,
          after: before && entry ? { lane: entry.lane, targets: entry.targets, handedOver: entry.handedOver, series: entry.series,
            shots: entry.shots, decision: entry.decision, note: entry.note,
            present: entry.present, checked: entry.checked, absent: entry.absent, slot: entry.slotId } : undefined,
          startNumber: entry?.startNumber, revision: entry?.revision,
          series: req.path === '/result' ? entry?.series : undefined,
          roles: req.path === '/access' ? req.body.roles ?? [req.body.role] : undefined,
          confirmed: req.path === '/confirm-ready' ? req.body.items.map((item) => item.number) : undefined,
          subject: typeof req.body?.number === 'string' ? req.body.number.slice(0, 20) : undefined,
          slot: validId(req.body?.slotId) ? req.body.slotId : undefined });
        root.audit = root.audit.slice(-2000);
        const result = snapshot(demo, user, root);
        for (const day of root.events) delete day.members;
        return { result, root, demo, user, pdf: req.path === '/announcement' ? Buffer.from(req.body.pdf, 'base64') : undefined };
      });
      reading = undefined;
      const { result, root, demo, user } = saved;
      if (req.path === '/reset') for (const token of sessions.keys()) if (token !== req.sessionToken) sessions.delete(token);
      const changedAccounts = req.path === '/members' ? req.body.filter((m) => m.update).map((m) => m.number)
        : ['/access', '/membership'].includes(req.path) ? [req.body.number] : [];
      for (const number of changedAccounts) {
        codes.revoke(number);
        for (const [token, session] of sessions) if (session.number === number) sessions.delete(token);
      }
      const joint = req.publicationChange?.events?.length > 1;
      const event = req.path === '/selection' || joint ? { title: root.championships.find((c) => c.id === demo.series).name } : demo.config.event;
      const registrations = joint ? Object.fromEntries(resultDays(demo, root).flatMap((d) =>
        Object.entries(d.registrations).filter(([, r]) => r.status === 'released'))) : demo.registrations;
      void notify(mail, { ...demo, registrations, config: { ...demo.config, event }, members: root.members }, req.path, user, req.body ?? {});
      res.json(result);
    };
  }

  app.use(express.json({ limit: '8mb' }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && !req.is('application/json')) {
      res.status(415).json({ error: 'JSON-Anfrage erforderlich.' });
      return;
    }
    next();
  });

  app.get('/state', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    res.json(snapshot(demo, userFor(req, demo), root));
  });
  app.get('/proxy-disciplines', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    const user = userFor(req, demo);
    const member = demo.members.find((m) => m.number === req.query.number);
    requireRule(member && (user?.role === 'state' || user?.role === 'club' && member.club === user.club), 'Fremder Verein.', 403);
    const disciplines = demo.config.disciplines.filter((d) => {
      const category = classFor(demo, member, d);
      return category && !member.membership?.at(-1)?.until && qualification(demo, member, d, category, root).passed;
    }).map((d) => d.id);
    res.json(disciplines);
  });
  app.post('/members/preview', async (req, res) => {
    const { demo } = load(req, await store.read());
    requireRule(userFor(req, demo)?.role === 'admin', 'Für diese Aktion fehlt die Berechtigung.', 403);
    addMembers(demo, req.body, organizers, mail);
    res.json({ valid: true });
  });
  app.get('/download/:kind', async (req, res) => {
    const { demo, root } = load(req, await store.read());
    const user = userFor(req, demo);
    const { kind } = req.params;
    const roles = { cards: ['member', 'club', 'state', 'admin'], clubs: ['club', 'admin', 'cashier'],
      invoice: ['member', 'admin', 'cashier'], credit: ['member', 'admin', 'cashier'], reminder: ['admin', 'cashier'], awards: ['state', 'admin', 'member'],
      results: ['member', 'club', 'state', 'admin', 'control', 'range', 'scorer', 'cashier'] };
    requireRule(Object.hasOwn(roles, kind) && roles[kind].includes(user?.role), 'Kein Zugriff.', 403);
    if (kind === 'awards' || kind === 'results') return resultPdf(res, root, demo, user, kind === 'awards', req.query);
    if (kind === 'credit') requireRule((user.role !== 'member' || user.number === req.query.number) &&
      demo.registrations[req.query.number]?.invoice?.cancelled, 'Kein Storno.');
    pdf(res, demo, user, kind, req.query);
  });

  app.post('/login', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    const now = Date.now();
    for (const [key, attempt] of attempts) if (attempt.expires <= now) attempts.delete(key);
    for (const [key, session] of sessions) if (session.expires <= now) sessions.delete(key);
    const ip = req.ip;
    const { number, birthDate, code } = req.body ?? {};
    const key = mail && !code ? `issue:${ip}` : `verify:${ip}`;
    const attempt = attempts.get(key) ?? { count: 0, expires: now + 60_000 };
    requireRule(attempt.count < 12, 'Zu viele Anmeldeversuche. Bitte warte eine Minute.', 429);
    const account = demo.members.find((entry) => entry.number === number) ?? organizers.find((entry) => entry.number === number);
    const member = account && account.birthDate === birthDate && account.role !== 'disabled' ? account : null;
    if (mail && !code) {
      attempts.set(key, { ...attempt, count: attempt.count + 1 });
      if (member) void codes.issue(member);
      return res.json({ challenge: true });
    }
    if (!member || (mail && !codes.verify(member, code))) {
      attempts.set(key, { ...attempt, count: attempt.count + 1 });
      throw new RequestError(401, mail ? 'Bitte Mitgliedsnummer, Geburtsdatum und die Gültigkeit des Codes prüfen.' :
        'Mitgliedsnummer und Geburtsdatum passen nicht zusammen.');
    }
    userFor(req, demo);
    sessions.delete(req.sessionToken);
    const token = randomUUID();
    const role = member.roles?.[0] ?? member.role ?? 'member';
    sessions.set(token, { number: member.number, role, expires: now + sessionMs });
    res.cookie(cookieName, token, { httpOnly: true, sameSite: 'strict', path: '/', maxAge: sessionMs,
      secure: !!mail || process.env.KYFF_SECURE_COOKIE === '1' });
    res.json(snapshot(demo, { ...member, role }, root));
  });

  app.post('/role', async (req, res) => {
    const { demo, root } = load(req, await store.read());
    const user = userFor(req, demo);
    const role = req.body?.role;
    requireRule(user?.roles?.includes(role), 'Diese Aufgabe ist nicht freigeschaltet.', 403);
    sessions.get(req.sessionToken).role = role;
    res.json(snapshot(demo, { ...user, role }, root));
  });
  app.post('/logout', async (req, res) => {
    const { demo, root } = load(req, await store.read());
    userFor(req, demo);
    sessions.delete(req.sessionToken);
    res.clearCookie(cookieName, { path: '/' });
    res.json(snapshot(demo, null, root));
  });

  app.put('/registration', mutate('member', (day, user, body, root) => saveRegistration(day, user, body, root)));
  app.put('/selection', mutate('member', saveSelection));
  app.post('/withdraw', mutate('member', (day, user, body, root) => {
    const reg = day.registrations[user.number];
    requireRule(['confirmed', 'submitted'].includes(reg?.status) && !expired(day.config.event.reportUntil), 'Rücknahme nicht mehr möglich.', 409);
    checkUnlocked(day, reg, root);
    reg.version = (reg.version ?? 0) + 1;
    reg.status = 'draft';
    for (const entry of reg.entries) delete entry.team;
  }));
  app.post('/proxy', mutate(['club', 'state'], (day, user, body, root) => {
    const member = day.members.find((item) => item.number === body.number);
    requireRule(member && (user.role === 'state' || member.club === user.club), 'Fremder Verein.', 403);
    requireRule(!day.registrations[body.number]?.entries.length, 'Eine Meldung existiert bereits.', 409);
    saveRegistration(day, member, { entries: body.entries, status: 'submitted' }, root, user.role === 'state');
  }));
  app.post('/move', mutate('state', (day, user, body, root) => {
    const reg = day.registrations[body.number];
    const entry = reg?.entries.find((item) => item.slotId === body.slotId);
    const next = day.config.slots.find((item) => item.id === body.nextSlot);
    requireRule(entry && reg.status !== 'draft' && next && next.disciplineId === resolveEntry(entry, day.config).discipline.id &&
      !reserved(entry) && !entry.present && !entry.targets && !entry.handedOver && !entry.series?.length && !entry.scoringStarted &&
      !entry.absent && !day.publication, 'Dieser Start kann nicht verschoben werden.', 409);
    requireRule(body.revision === undefined || body.revision === (entry.revision ?? 0),
      'Dieser Start wurde inzwischen geändert. Bitte den Startplan neu öffnen.', 409);
    requireRule(next.id !== entry.slotId || body.lane !== entry.lane, 'Bitte einen anderen Durchgang oder Stand wählen.');
    const member = { ...day.members.find((item) => item.number === body.number), ...reg.identity };
    delete day.registrations[body.number];
    Object.assign(entry, { slotId: next.id, lane: body.lane });
    const problem = submissionError(reg.entries, { ...day, weaponBookings: clubWeaponBookings(day, member) }) ||
      conflictsElsewhere(root.events, day, member, reg.entries);
    requireRule(!problem, problem, 409);
    reg.version = (reg.version ?? 0) + 1;
    entry.revision = (entry.revision ?? 0) + 1;
    day.registrations[body.number] = reg;
  }));
  app.post('/review', mutate('club', reviewRegistration));
  app.post('/lineup', mutate('state', changeLineup));
  app.post('/confirm-ready', mutate('club', (day, user, { items }, root) => {
    requireRule(Array.isArray(items) && items.length && items.length <= day.members.length, 'Keine Anmeldungen ausgewählt.');
    const { issues } = clubTasks(day, user, root);
    for (const item of items) {
      const { number, entries } = item ?? {};
      const reg = day.registrations[number];
      requireRule(day.members.some((m) => m.number === number && m.club === user.club), 'Fremder Verein.', 403);
      requireRule(reg?.status === 'submitted' && !issues[number] && isDeepStrictEqual(entries, reg.entries),
        'Die Anmeldungen haben sich geändert. Bitte die Liste erneut prüfen.', 409);
      reviewRegistration(day, user, { number, confirm: true }, root);
    }
  }));
  app.post('/suggest', mutate('club', (day, user, body, root) => {
    const groups = new Map();
    for (const row of championshipStarts(day, root)) {
      if (row.member.club !== user.club) continue;
      const key = JSON.stringify([row.discipline.id, row.category]);
      if (!groups.has(key)) groups.set(key, { used: new Set(), waiting: [] });
      const group = groups.get(key);
      if (row.team) group.used.add(row.team);
      else if (!row.day.archived && row.teamRequested && row.registration.status === 'submitted') group.waiting.push(row.entry);
    }
    let assigned = 0;
    for (const { used, waiting } of groups.values()) {
      for (let n = 1; waiting.length >= 3 && n <= 20; n++) {
        if (used.has(`M${n}`)) continue;
        for (const entry of waiting.splice(0, 3)) entry.team = `M${n}`;
        assigned++;
      }
    }
    requireRule(assigned, 'Keine drei offenen Mannschaftswünsche in derselben Disziplin und Klasse gefunden.');
  }));
  app.post('/release', mutate('state', (demo, user, body, root) => {
    const registrations = Object.values(demo.registrations);
    requireRule(!registrations.some(({ status }) => status === 'submitted'), 'Es sind noch ungeprüfte Meldungen vorhanden.', 409);
    requireRule(registrations.some(({ status }) => status === 'confirmed'), 'Es sind keine bestätigten Meldungen vorhanden.', 409);
    const problems = teamProblems(demo, root);
    requireRule(!problems.length, problems[0], 409);
    root.sequence = nextInvoice(root) - 1;
    demo.registrations = releasePlan(demo, () => ++root.sequence).registrations;
  }));
  app.post('/rule-note', mutate('admin', (day, user, { configVersion, id, text, source, affected }, root) => {
    const discipline = day.config.disciplines.find((d) => d.id === id);
    requireRule(discipline && day.ruleReview?.disciplines.some((d) => d.id === id && !d.blocked) &&
      configVersion === day.configVersion && !expired(day.config.event.reviewUntil) && !day.publication &&
      !Object.values(day.registrations).some((reg) => reg.status === 'released'),
    'Regelstand geändert, Prüffrist abgelaufen oder Startplan bereits freigegeben.', 409);
    requireRule(isText(text) && isText(source), 'Bitte Nachtrag und Beschluss mit Fundstelle angeben.');
    const numbers = [];
    for (const reg of Object.values(day.registrations)) {
      const entry = reg.entries.find((e) => resolveEntry(e, day.config).discipline.id === id);
      if (!entry) continue;
      numbers.push(entry.startNumber);
      if (reg.status === 'draft') continue;
      checkUnlocked(day, reg, root);
      reg.status = 'submitted';
      reg.ruleCheck = configVersion + 1;
      reg.version = (reg.version ?? 0) + 1;
    }
    requireRule(numbers.length && Array.isArray(affected) && isDeepStrictEqual(numbers.sort(), [...affected].sort()),
      'Die betroffenen Starts haben sich geändert. Bitte nochmals prüfen.', 409);
    day.ruleNotes = [...(day.ruleNotes ?? []), { version: ++day.configVersion, id, name: discipline.name,
      text: text.trim(), source: source.trim(), actor: user.number, at: new Date().toISOString(), affected: numbers }];
  }));
  app.post('/rule-clearance', mutate('admin', (day, user, { configVersion, id, reason }) => {
    const item = day.ruleReview?.disciplines.find((d) => d.id === id);
    requireRule(item?.blocked && configVersion === day.configVersion && !day.publication &&
      !Object.values(day.registrations).some((r) => r.status === 'released'),
    'Regelstand geändert oder Startplan bereits freigegeben.', 409);
    requireRule(isText(reason), 'Bitte Entscheidung mit Fundstelle und verantwortlicher Stelle angeben.');
    day.ruleHistory = [...(day.ruleHistory ?? []), { version: configVersion, actor: user.number,
      replacedAt: new Date().toISOString(), disciplines: day.config.disciplines, review: structuredClone(day.ruleReview) }];
    Object.assign(item, { blocked: false, reason: reason.trim(), actor: user.number, at: new Date().toISOString() });
    day.configVersion++;
  }));
  app.put('/config', mutate('admin', (demo, user, { configVersion, review, ...config }, root) => {
    requireRule(configVersion === undefined || configVersion === (demo.configVersion ?? 0),
      'Die Einstellungen wurden inzwischen geändert. Bitte öffne den Termin erneut.', 409);
    requireRule(!Object.values(demo.registrations).some(({ entries }) => entries.length), 'Die Konfiguration ist gesperrt, solange Starts vorliegen.', 409);
    validateConfig(config);
    for (const other of root.events.filter((d) => d.id !== demo.id && d.series === demo.series && !d.unpublished)) {
      for (const d of config.disciplines) {
        const existing = other.config.disciplines.find((item) => item.id === d.id);
        if (!existing) continue;
        for (const { name } of d.classes) {
          if (!existing.classes.some((c) => c.name === name)) continue;
          const a = programFor(d, name), b = programFor(existing, name);
          requireRule(sameProgram(a, b) && a.version === b.version,
            `${d.name} · ${name}: Bitte dasselbe Programm wie am ${other.config.event.date} verwenden (${programLabel(b)}, ${b.version}).`, 409);
        }
      }
    }
    const championship = root.championships.find((c) => c.id === demo.series);
    requireRule(Number(config.event.date.slice(0, 4)) === championship.year,
      `Dieser Tag gehört zur Saison ${championship.year}. Für ein anderes Jahr bitte eine neue Meisterschaft anlegen.`);
    requireRule(!root.events.some((d) => d.id !== demo.id && ['title', 'place', 'date'].every((key) =>
      d.config.event[key] === config.event[key])), 'Dieser Termin besteht bereits. Bitte Name, Ort oder Datum ändern.', 409);
    if (review || demo.ruleReview || (demo.unpublished && championship.kind !== 'Sonstiger Wettkampf')) {
      requireRule(configVersion === (demo.configVersion ?? 0), 'Bitte die aktuelle Regelübersicht öffnen.', 409);
      const next = reviewedRules(championship, config, review, user);
      if (demo.ruleReview) {
        requireRule(isText(review.change), 'Bitte die Änderung am Regelstand begründen.');
        next.change = review.change.trim();
      }
      if (!demo.unpublished) demo.ruleHistory = [...(demo.ruleHistory ?? []), { version: demo.configVersion ?? 0,
        replacedAt: next.at, actor: user.number, disciplines: demo.config.disciplines, event: demo.config.event, review: demo.ruleReview }];
      demo.ruleReview = next;
    } else if (!isDeepStrictEqual(demo.config.disciplines, config.disciplines)) {
      demo.ruleHistory = [...(demo.ruleHistory ?? []), { version: demo.configVersion ?? 0,
        replacedAt: new Date().toISOString(), actor: user.number, disciplines: demo.config.disciplines }];
    }
    demo.config = config;
    demo.configVersion = (demo.configVersion ?? 0) + 1;
    delete demo.unpublished;
    for (const list of Object.values(demo.exceptions ?? {})) {
      for (const [id, exception] of Object.entries(list)) {
        const discipline = config.disciplines.find((d) => d.id === id);
        if (!discipline || (exception.category && !discipline.classes.some((c) => c.name === exception.category))) delete list[id];
      }
    }
  }));
  app.post('/members', mutate('admin', (demo, user, members) => addMembers(demo, members, organizers, mail)));
  app.post('/organization', mutate('admin', (day, user, { kind, name, parent }, root) => {
    const parentKinds = { land: ['bund'], district: ['land'], club: ['land', 'district'] };
    const parentOrg = root.organizations.find((org) => org.id === parent);
    requireRule(isText(name) && typeof kind === 'string' && Object.hasOwn(parentKinds, kind) &&
      parentKinds[kind].includes(parentOrg?.kind), 'Bitte Name und übergeordneten Verband prüfen.');
    requireRule(!root.organizations.some((org) => org.kind === kind && org.name.toLowerCase() === name.trim().toLowerCase() &&
      (kind === 'club' || org.parent === parent)), 'Diese Organisation ist bereits hinterlegt.', 409);
    const club = kind === 'club' ? root.members.find((m) => m.club.toLowerCase() === name.trim().toLowerCase())?.club : undefined;
    root.organizations.push({ id: randomUUID(), kind, name: club ?? name.trim(), parent });
  }));
  app.post('/membership', mutate('admin', (day, user, { number, organization, date, reason, profileVersion }, root, req) => {
    const member = root.members.find((m) => m.number === number);
    const target = root.organizations.find((org) => org.id === organization && org.kind === 'club');
    requireRule(member && member.number !== user.number && (member.profileVersion ?? 0) === profileVersion &&
      isDate(date) && date <= today() && isText(reason) &&
      (organization === '' || target && (target.name !== member.club || member.membership?.at(-1)?.until)),
    'Bitte Mitglied, Kameradschaft, Wirksamkeitsdatum und Begründung prüfen.');
    requireRule(!root.events.some((d) => ['submitted', 'confirmed'].includes(d.registrations[number]?.status)),
      'Vor einem Wechsel oder Austritt bitte laufende Meldungen zurücknehmen oder den Startplan freigeben.', 409);
    const currentOrganization = root.organizations.find((org) => org.kind === 'club' && org.name === member.club);
    const history = member.membership ?? [{ club: member.club, organization: currentOrganization?.id }];
    const last = history.at(-1);
    requireRule(date > (last.until ?? last.from ?? '') && (target || !last.until), 'Das Datum muss nach der letzten Änderung liegen.');
    if (!last.until) last.until = date;
    if (target) {
      history.push({ club: target.name, organization: target.id, from: date });
      member.club = target.name;
    }
    member.membership = history;
    member.profileVersion = (member.profileVersion ?? 0) + 1;
    member.roles = target ? member.roles.filter((role) => !['club', 'disabled'].includes(role)) : ['disabled'];
    if (!member.roles.length) member.roles = ['member'];
    member.role = member.roles[0];
    for (const d of root.events) {
      const draft = d.registrations[number];
      if (draft?.status !== 'draft') continue;
      for (const entry of draft.entries) delete entry.weapon;
      delete draft.question;
      draft.version = (draft.version ?? 0) + 1;
    }
    req.membershipChange = { from: last.club, to: target?.name, effective: date, reason: reason.trim() };
  }));
  app.post('/start-contact', mutate(['admin', 'state'], (day, user, { name, phone, email }) => {
    requireRule(isText(name) && isText(phone) && /^[+\d ()/-]{5,40}$/.test(phone) && validEmail(email),
      'Bitte Name, Telefonnummer und E-Mail für Rückfragen angeben.');
    day.startContact = { name: name.trim(), phone: phone.trim(), email: email.trim() };
  }));
  app.post('/access', mutate('admin', (demo, user, { number, role, email, roles = [role] }, root) => {
    const member = demo.members.find((m) => m.number === number);
    requireRule(member && number !== user.number && typeof role === 'string', 'Ungültiges Benutzerkonto.');
    if (role === 'delete') {
      requireRule(!root.events.some((d) => d.registrations[number]?.entries.length), 'Konto mit Starts kann nur gesperrt werden.');
      for (const day of root.events) {
        delete day.registrations[number];
        if (day.exceptions) delete day.exceptions[number];
      }
      root.members.splice(root.members.indexOf(member), 1);
      return;
    }
    requireRule((!mail && !email) || validEmail(email), 'Gültige E-Mail-Adresse erforderlich.');
    requireRule(!member.membership?.at(-1)?.until || role === 'disabled', 'Für dieses Mitglied zuerst einen Wiedereintritt erfassen.');
    requireRule(Array.isArray(roles) && roles[0] === role && new Set(roles).size === roles.length &&
      (role === 'disabled' ? roles.length === 1 : roles.every((r) => ['member', 'club', 'state', 'admin', 'scorer', 'control', 'range', 'cashier'].includes(r))), 'Bitte gültige Aufgaben wählen.');
    Object.assign(member, { role, roles, email, profileVersion: (member.profileVersion ?? 0) + 1 });
  }));
  app.patch('/member-division', mutate('admin', (demo, user, { number, division } = {}, root) => {
    const member = demo.members.find((entry) => entry.number === number);
    requireRule(member && ['', 'w', 'm', 'd'].includes(division), 'Ungültige Zuordnung.');
    requireRule(!root.events.some((day) => day.registrations[number]?.entries.length), 'Die Wertungsgruppe kann bei vorhandenen Starts nicht geändert werden.', 409);
    member.division = division;
  }));
  app.post('/reset', mutate('admin', () => {}));
  app.post('/copy', mutate('admin', (day, user, body, root) => {
    const { title, date, place, sameSeries } = body;
    requireRule(isText(title) && isText(place) && isDate(date) && root.events.length < 150, 'Bitte Titel, Ort und Datum prüfen.');
    requireRule(!root.events.some((d) => d.config.event.date === date && d.config.event.title === title && d.config.event.place === place),
      'Dieser Termin besteht bereits.', 409);
    const config = structuredClone(day.config);
    const target = body.championshipId || (sameSeries ? day.series : null);
    if (target !== day.series) {
      for (const discipline of config.disciplines) delete discipline.definition;
    }
    const { buffer = 0, controlLead, travel } = config.event;
    config.event = { title, date, place, buffer,
      ...(controlLead !== undefined && { controlLead }), ...(travel !== undefined && { travel }) };
    config.blocks = [];
    for (const slot of config.slots) slot.occupied = [];
    const id = randomUUID();
    const year = Number(date.slice(0, 4));
    if (target) {
      const championship = root.championships.find((c) => c.id === target);
      requireRule(championship && championship.year === year, 'Bitte wähle eine Meisterschaft aus dem Jahr des neuen Termins.');
      requireRule(!mail || ['Landesmeisterschaft', 'Bundesmeisterschaft'].includes(championship.kind),
        'Bitte eine Landes- oder Bundesmeisterschaft auswählen.');
      requireRule(root.events.some((d) => d.series === target && !d.archived) &&
        !root.events.some((d) => d.series === target && d.publication === 'final'),
      'Diese Meisterschaft ist archiviert oder bereits endgültig gewertet.', 409);
    } else {
      const { name = title, kind } = body;
      requireRule(isText(name) && (['Landesmeisterschaft', 'Bundesmeisterschaft'].includes(kind) || (!mail && kind === undefined)),
        'Bitte Name und Art der Meisterschaft angeben.');
      requireRule(!root.championships.some((c) => c.year === year && c.name.trim().toLowerCase() === name.trim().toLowerCase()),
        'Diese Meisterschaft gibt es bereits. Bitte wähle sie unter „Gehört zu“ aus.', 409);
      root.championships.push({ id, name: name.trim(), kind: kind ?? 'Sonstiger Wettkampf', year });
    }
    const next = { id, series: target || id, config, registrations: {}, unpublished: true };
    if (isFederal(next, root) && (!target ||
      root.events.some((d) => d.series === target && federalQualification(d, root)))) next.requireLmQualification = true;
    root.events.push(next);
    return next;
  }));
  app.post('/archive', mutate('admin', (day) => {
    requireRule(!starts(day).some(reserved), 'Ein Start wird noch ausgewertet.', 409);
    requireRule(!Object.values(day.registrations).some((r) => ['submitted', 'confirmed'].includes(r.status)), 'Noch offene Meldungen.', 409);
    day.archived = !day.archived;
  }));
  app.post('/announcement', mutate('admin', (day, user, { pdf }) => {
    requireRule(typeof pdf === 'string', 'Bitte PDF auswählen.');
    const data = Buffer.from(pdf, 'base64');
    requireRule(data.length <= 5 * 1024 * 1024 && data.subarray(0, 5).toString() === '%PDF-', 'Nur PDF bis 5 MB.');
    day.announcement = true;
  }));
  app.get('/announcement', async (req, res) => {
    const { demo } = load(req, await store.read());
    requireRule(!mail || userFor(req, demo), 'Bitte anmelden.', 401);
    const file = await store.pdf(demo.id);
    requireRule(file, 'Keine Ausschreibung.', 404);
    res.attachment('Ausschreibung.pdf').send(Buffer.from(file));
  });
  app.post('/template', mutate(['state', 'admin'], (day, user, { places, style, association, left, right }, root) => {
    requireRule(!root.events.some((d) => d.series === day.series && d.publication === 'final'), 'Meisterschaft bereits abgeschlossen.', 409);
    requireRule(isInteger(places, 0, 999) && ['green', 'blue'].includes(style) &&
      [association, left, right].every((v) => isText(v) && v.length <= 70), 'Bitte Urkundenvorlage prüfen.');
    root.templates ??= {};
    root.templates[day.series] = { places, style, association, left, right };
  }));
  app.post('/qualification', mutate('admin', (day, user, body, root) => {
    if (body.source !== undefined) {
      if (isFederal(day, root)) {
        const source = federalSources(day, root).find((d) => d.id === body.source);
        const days = root.events.filter((d) => d.series === day.series);
        const locked = days.some((d) => d.source && Object.values(d.registrations).some((r) => r.status !== 'draft' && r.entries.length));
        requireRule(source && !locked, 'Bitte eine frühere Landesmeisterschaft derselben Saison wählen. Eine verwendete Quelle kann nicht gewechselt werden.');
        for (const d of days) {
          d.source = source.id;
          d.requireLmQualification = true;
        }
        return;
      }
      requireRule(!Object.values(day.registrations).some((r) => r.entries.length) &&
        (!body.source || root.events.some((d) => d.id === body.source && !d.unpublished && d.series !== day.series &&
          d.config.event.date < day.config.event.date)), 'Quelle nicht zulässig oder bereits Starts vorhanden.');
      day.source = body.source;
      return;
    }
    const { number, disciplineId, score, approved, category, reason } = body;
    const discipline = day.config.disciplines.find((d) => d.id === disciplineId);
    requireRule(day.members.some((m) => m.number === number) && discipline && isText(reason) &&
      (!category || discipline.classes.some((c) => c.name === category)) &&
      (score === null || (Number.isFinite(score) && score >= 0 && score <= 10000)) &&
      !day.registrations[number]?.entries.some((entry) => resolveEntry(entry, day.config).discipline.id === disciplineId),
    'Nachweis, Klasse und vorhandene Starts prüfen.');
    const person = day.members.find((m) => m.number === number);
    const className = category || eligibleClass(discipline, day.config.event.date, person);
    const rule = discipline.classes.find((c) => c.name === className);
    const program = programFor(discipline, className);
    requireRule(rule && eligibleClass({ classes: [{ ...rule, manual: false }] }, day.config.event.date, person),
      'Alter oder Wertungsgruppe passen nicht zur gewählten Klasse.');
    requireRule(score === null || ((body.mode ?? 'whole') === program.mode && validScore(score, program, program.blocks)),
      `Der Nachweis muss zum Programm passen: ${programLabel(program)}.`);
    day.exceptions ??= {};
    day.exceptions[number] ??= {};
    day.exceptions[number][disciplineId] = { score, approved: approved === true, category, reason, program };
  }));
  app.post('/control', mutate(['control', 'range'], (day, user, body) => {
    const reg = day.registrations[body.number];
    const entry = reg?.entries.find((item) => item.slotId === body.slotId);
    requireRule(entry && !reserved(entry) && reg.status === 'released' && day.publication !== 'final' && !entry.series?.length && !entry.scoringStarted &&
      (body.revision ?? 0) === (entry.revision ?? 0), 'Dieser Start wurde bereits bearbeitet. Bitte neu prüfen.', 409);
    if (user.role === 'range') {
      requireRule(!entry.absent && !entry.handedOver, 'Nicht angetreten oder bereits an die Auswertung übergeben.', 409);
      requireRule(typeof body.targets === 'string' && body.targets.length <= 120 && body.targets.trim(), 'Bitte Scheibennummern eintragen.');
      entry.targets = body.targets.trim();
      if (body.handover === true) {
        requireRule(entry.checked || body.paperChecked === true, 'Bitte die Waffenkontrolle auf der Startkarte prüfen.');
        entry.handedOver = new Date().toISOString();
      }
    } else {
      const { present, checked, absent = false } = body;
      requireRule(!entry.handedOver && !(absent && entry.targets), 'Für diesen Start liegen bereits Scheiben vor.', 409);
      requireRule([present, checked, absent].every((v) => typeof v === 'boolean') && (!checked || present) &&
        !(absent && present), 'Bitte Anwesenheit und Waffenkontrolle prüfen.');
      Object.assign(entry, { checked, present, absent });
    }
    entry.revision = (entry.revision ?? 0) + 1;
  }));
  app.post('/device', mutate('admin', (day, user, body, root, req) => {
    const { type, label, model, software, connection } = body;
    requireRule(deviceTypes.includes(type) && [label, model, software, connection].every((v) => isText(v) && v.length <= 100),
      'Bitte Gerät, Hersteller und Modell, Softwareversion und Schnittstelle angeben.');
    root.devices ??= [];
    requireRule(!root.devices.some((d) => d.label.toLowerCase() === label.trim().toLowerCase()),
      'Diese Gerätebezeichnung ist schon vergeben.', 409);
    const device = { id: randomUUID(), type, label: label.trim(), model, software, connection };
    root.devices.push(device);
    req.deviceAudit = device;
  }));
  app.post('/reserve', async (req, res) => {
    const saved = await store.update(req, (data) => {
      const { demo, root } = load(req, data);
      const user = userFor(req, demo);
      requireRule(['admin', 'scorer'].includes(user?.role), 'Bitte als Auswerter anmelden.', user ? 403 : 401);
      const { desk, station, startNumber, number, slotId, revision, action } = req.body;
      requireRule(validId(desk) && isText(station) && station.length <= 30 && ['open', 'renew', 'release'].includes(action),
        'Bitte Arbeitsplatz angeben.');
      const reg = demo.registrations[number];
      const entry = reg?.entries.find((e) => e.slotId === slotId && e.startNumber === startNumber);
      requireRule(entry && reg.status === 'released' && !demo.archived && demo.publication !== 'final',
        'Die Karte ist für diesen Wettkampftag nicht zur Auswertung freigegeben.', 409);
      const owner = ownerKey(req);
      if (action === 'release') {
        if (entry.lease?.owner === owner) delete entry.lease;
      } else {
        requireRule((entry.revision ?? 0) === revision, 'Der Start wurde geändert. Bitte die Karte neu öffnen.', 409);
        if (reserved(entry)) requireRule(entry.lease.owner === owner, `In Bearbeitung: ${entry.lease.label}. Bitte die nächste Karte nehmen.`, 409);
        else requireRule(action === 'open', 'Reservierung abgelaufen. Bitte erneut reservieren.', 409);
        entry.lease = { owner, label: `${user.name} · ${station.trim()}`, until: Date.now() + 180000 };
      }
      delete demo.members;
      return { root, until: entry.lease?.until };
    });
    reading = undefined;
    res.json({ until: saved.until, serverTime: Date.now() });
  });
  app.post('/result', mutate(['admin', 'scorer'], (day, user, body, root, req) => {
    const reg = day.registrations[body.number];
    const entry = reg?.entries.find((item) => item.slotId === body.slotId);
    requireRule(entry && reg.status === 'released' && day.publication !== 'final', 'Der Start ist nicht freigegeben oder die Wertung ist abgeschlossen.', 409);
    requireRule(body.revision === (entry.revision ?? 0), 'Dieser Start wurde inzwischen geändert. Bitte die neuen Angaben prüfen.', 409);
    requireRule(entry.startNumber === body.startNumber && reserved(entry) && entry.lease.owner === ownerKey(req),
      'Keine gültige Reservierung. Bitte die Karte erneut reservieren.', 409);
    const { targets, present, checked, absent, shots, decision = '' } = body;
    if (body.device !== undefined) {
      const { source, record, verified } = body.device ?? {};
      requireRule(root.devices?.some((d) => d.id === source) && record && verified === true &&
        present && checked && !absent && !decision && targets === (entry.targets ?? ''), 'Gerät, Startkarte und Kontrolle prüfen.');
      const used = new Map(starts(day).filter((r) => r.deviceResult).map((r) => [r.deviceResult.id, r.startNumber]));
      const result = checkDevice(record, resolveEntry(entry, day.config), day.config.event.date, used);
      requireRule(!result.error, result.error, 409);
      requireRule(isDeepStrictEqual(result.series, body.series) && isDeepStrictEqual(result.shots, shots),
        'Werte stimmen nicht mit der Gerätedatei überein.');
      entry.deviceResult = { source, id: record.id, manual: record.start === '' };
      req.deviceAudit = entry.deviceResult;
    }
    requireRule(decision === '' || (typeof decision === 'string' && Object.hasOwn(decisions, decision) && !absent && isText(body.note)),
      'Bitte Rückfrage oder Entscheidung begründen.');
    let series = body.series;
    if (shots !== undefined) {
      const p = entry.program;
      requireRule(Array.isArray(shots) && shots.length <= p.blocks * p.size &&
        shots.every((n) => validScore(n, { ...p, size: 1 })), 'Anzahl und Ringwerte der Einzelschüsse prüfen.');
      series = shotSeries(shots, p);
    }
    requireRule([present, checked, absent].every((v) => typeof v === 'boolean') && typeof targets === 'string' && targets.length <= 120 &&
      Array.isArray(series) && (!(series.length || shots?.length) || (present && checked && !absent)) &&
      (!checked || present) && (!absent || (!present && !checked)), 'Anwesenheit, Kontrolle und Nichtantritt prüfen.');
    requireRule(series.length <= entry.program.blocks && series.every((n) => validScore(n, entry.program)),
      `Serien prüfen: ${programLabel(entry.program)}.`);
    requireRule(!needsReason(entry, series, shots, targets) || isText(body.reason), 'Bitte den Grund der Korrektur angeben.');
    const duplicate = !absent && targets && duplicateTargets(starts(day), resolveEntry(entry, day.config), targets);
    requireRule(!duplicate || body.targetsVerified === true || decision === 'review',
      `Scheibennummer auch bei Start ${duplicate?.startNumber}. Bitte prüfen oder zurückstellen.`, 409);
    if (decision || shots?.length || series.length || entry.series?.length) entry.scoringStarted = true;
    delete entry.lease;
    Object.assign(entry, { present, checked, absent, targets: targets.trim(), series, shots,
      decision: decision || undefined, note: decision ? body.note.trim() : undefined, revision: (entry.revision ?? 0) + 1 });
  }));
  app.post('/result-period', mutate('state', (day, user, body, root, req) => {
    const days = resultDays(day, root);
    requireRule(days.length && days.every((d) => !d.archived && d.publication !== 'final'),
      'Die Meisterschaft ist abgeschlossen oder archiviert.', 409);
    const last = days.at(-1).config.event.date;
    const { official = '', objection = '', correction = '' } = body;
    const federal = isFederal(day, root);
    requireRule([official, objection, correction].every((v) => v === '' || (isDate(v) && v >= last)) &&
      (!official || (federal && official <= today())), 'Fristen ab dem letzten Wettkampftag eintragen. Das offizielle Veröffentlichungsdatum darf nicht in der Zukunft liegen.');
    const before = root.resultPeriods?.[day.series];
    requireRule(body.revision === (before?.revision ?? 0), 'Die Fristen wurden inzwischen geändert. Bitte nochmals prüfen.', 409);
    const period = { revision: body.revision + 1, official, objection, correction: federal ? (official ? plusFortnight(official) : '') : correction };
    requireRule(!before || isText(body.reason), 'Bitte die Änderung der Fristen begründen.');
    root.resultPeriods ??= {};
    root.resultPeriods[day.series] = period;
    req.publicationChange = { period, before };
  }));
  app.post('/publish', mutate('state', (day, user, body, root, req) => {
    const { stage, reviewed, reason, version } = body;
    const days = resultDays(day, root);
    requireRule(days.includes(day), 'Es gibt noch keine freigegebenen Starts.', 409);
    const from = day.publication ?? 'internal';
    const reopen = from === 'final' && stage === 'preliminary';
    const whole = stage === 'final' || reopen;
    requireRule(reopen || (from === 'internal' && stage === 'preliminary') ||
      (from === 'preliminary' && ['internal', 'final'].includes(stage)), 'Diese Freigabe ist nicht möglich.', 409);
    if (whole) {
      const check = closingReview(day, root, days, board(day, days));
      requireRule(!check.archived && version === check.version, 'Archiv oder geänderte Wertung. Bitte die Abschlussprüfung erneut öffnen.', 409);
      if (reopen) {
        requireRule(isText(reason), 'Bitte die Wiedereröffnung begründen.');
      } else {
        requireRule(check.ready, 'Noch offene Starts, Fristen, Mannschaften, Rückfragen oder Bearbeitungen. Bitte die Abschlussprüfung beachten.', 409);
        requireRule(!check.ties.length || (reviewed === true && isText(reason)), 'Gleichstände prüfen und geteilte Plätze begründen.', 409);
      }
    }
    const affected = whole ? days : [day];
    req.publicationChange = { from, stage, events: affected.map((d) => d.id), reviewed: reviewed === true, version: whole ? version : undefined };
    for (const d of affected) {
      d.publication = stage === 'internal' ? null : stage;
      d.publicationRevision = (d.publicationRevision ?? 0) + 1;
    }
  }));
  app.post('/invoice-sequence', mutate('admin', (day, user, { next, previous, reason }, root) => {
    requireRule(isInteger(next, 1, 999999999) && previous === nextInvoice(root) && next > previous && isText(reason),
      'Bitte eine höhere freie Nummer und einen Grund angeben.', 409);
    root.sequence = next - 1;
  }));
  app.post('/payment', mutate(['admin', 'cashier'], (day, user, { number, status, reason, amount, version }) => {
    const reg = day.registrations[number];
    const invoice = reg?.invoice;
    requireRule(invoice && (!invoice.cancelled || status === 'refund') &&
      ['paid', 'partial', 'open', 'refund', 'cancelled'].includes(status), 'Keine passende Rechnung.');
    const { received, open, refund } = balance(reg, day.config);
    requireRule((version ?? 0) === (invoice.payments?.length ?? 0),
      'Die Buchungen haben sich geändert. Bitte prüfen.', 409);
    if (status === 'cancelled') {
      requireRule(isText(reason), 'Stornogrund fehlt.');
      invoice.cancelled = { reason, date: today(), number: `ST-${invoice.number}`, actor: user.number };
    } else if (status === 'open' || status === 'refund') {
      requireRule(isText(reason), 'Bitte die Korrektur oder Rückzahlung begründen.');
      book(reg, day, user, -(status === 'refund' ? refund : received), { reason, type: status === 'refund' ? 'Rückzahlung' : 'Korrektur' });
    } else {
      requireRule(status === 'paid' || amount > 0, 'Bitte einen positiven Betrag angeben.');
      book(reg, day, user, status === 'paid' ? open : amount, { type: 'Einzelzahlung' });
    }
  }));
  app.post('/club-payment', mutate(['admin', 'cashier'], (day, user, { club, amount }) => {
    const pending = Object.values(day.registrations).filter((reg) => reg.invoice && reg.identity?.club === club && balance(reg, day.config).open);
    const total = pending.reduce((value, reg) => value + balance(reg, day.config).open, 0);
    requireRule(total > 0 && total === amount, 'Der offene Betrag hat sich geändert. Bitte nochmals prüfen.', 409);
    for (const reg of pending) book(reg, day, user, balance(reg, day.config).open, { type: 'Vereinszahlung' });
  }));
  app.post('/statement', mutate(['admin', 'cashier'], (day, user, { rows }, root) => {
    requireRule(Array.isArray(rows) && rows.length && rows.length <= 1000, 'Bitte 1 bis 1000 Zahlungen auswählen.');
    const seen = new Set(root.events.flatMap((d) => Object.values(d.registrations)
      .flatMap((r) => r.invoice?.payments?.map((p) => p.bankId) ?? [])));
    const registrations = Object.values(day.registrations).filter((r) => r.invoice);
    const invoices = registrations.map((r) => r.invoice);
    const remaining = new Map(registrations.map((r) => [r.invoice.number, balance(r, day.config).open]));
    for (const row of rows) {
      requireRule(isText(row?.id) && isText(row.purpose) && isDate(row.date) && row.date <= today() &&
        Number.isSafeInteger(row.amount) && row.amount > 0, 'Buchungsdaten prüfen.');
      const bankId = createHash('sha256').update(row.id.trim()).digest('hex');
      requireRule(!seen.has(bankId), 'Buchung bereits importiert. Keine Zahlungen übernommen.', 409);
      seen.add(bankId);
      const invoice = matchInvoice(row.purpose, invoices);
      const reg = registrations.find((r) => r.invoice === invoice);
      requireRule(reg && invoice.number === row.number && remaining.get(row.number) === row.expected,
        'Zuordnung oder Restbetrag hat sich geändert. Auszug erneut prüfen.', 409);
      book(reg, day, user, row.amount, { type: 'Kontoauszug', bankId, date: row.date });
      if (invoice.paid) invoice.paid = row.date;
    }
  }));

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
