import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { sqliteStore } from './storage.js';
import { postgresStore } from './postgres.js';
import express from 'express';
import {
  bookingError, classAgeBounds, durationFor, eligibleClass, emptyRegistration, formatDate, formatTime, hasLane, initialDemo, occupiedLanes, outageMatches, rangeKey,
  registrationStartError, releasePlan, resolveEntry, routeEndpoint, routeKey, startOutage, startTiming, submissionError, weaponKey,
} from '../src/demo.js';
import { siegenDemo } from './siegen.js';
import { conflictsElsewhere, expired, loadSeason, newSeason, prepareSeason, today } from './season.js';
import { board, starts, teamLeader, teams } from './results.js';
import { archive, awardDates, awardPreviewPdf, checkedAwardTemplate, resultPdf, templateFor } from './awards.js';
import { balance, invoiceLines, matchInvoice } from '../src/billing.js';
import { inspectRules, ruleProfile } from '../src/rulebook.js';
import { guideFields } from '../src/discipline-guide.js';
import { checkDevice, deviceTypes } from '../src/device.js';
import { closingReview, isFederal, plusFortnight, resultDays, resultView } from './publication.js';
import { complete, decisions, duplicateTargets, mixedBand, modes, needsReason, programFor, programLabel, sameProgram, shotSeries, sum, validScore } from '../src/scoring.js';
import { pdf } from './documents.js';
import { configuredMail, mailCodes, queueMail, queueNotice, validEmail } from './mail.js';
import { accountVersion, activeAccount, emailAddress, makePassword, matchesPassword, needsMailCode, openActivation, validPassword } from './accounts.js';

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
const loginCookie = 'kyff_login';
const passwordCookie = 'kyff_password_grant';
const codeMs = 5 * 60_000;
const approvalMs = 7 * 86_400_000;
const sessionMs = 8 * 60 * 60 * 1000;

function authCookie(req, name) {
  const prefix = `${name}=`;
  const value = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
  return /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(value ?? '') ? value : undefined;
}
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

const registrationUpcoming = ({ reportFrom }) => Boolean(reportFrom && reportFrom > today());
const registrationExpired = ({ reportUntil, reviewUntil }) => expired(reportUntil) || expired(reviewUntil);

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
  invoice.paid = !invoice.cancelled && amount === open
    ? invoice.payments.reduce((latest, payment) => payment.date > latest ? payment.date : latest, '') : null;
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
  requireRule([event.reportFrom, event.reportUntil, event.reviewUntil, event.submitUntil, event.resultsUntil].every((date) => !date || isDate(date)) &&
    (!event.reportUntil || !event.reviewUntil || event.reportUntil <= event.reviewUntil) &&
    [event.buffer, event.controlLead, event.travel].every((minutes) => isInteger(minutes ?? 0, 0, 240)),
  'Fristen oder Zeitpuffer ungültig. Die Vereinsprüfung muss nach dem Meldeschluss enden.');
  const startError = registrationStartError(event);
  requireRule(!startError, startError);
  const routes = new Set();
  requireRule(Array.isArray(event.routes ?? []) && (event.routes ?? []).length <= 100, 'Bitte Wegezeiten prüfen.');
  for (const route of event.routes ?? []) {
    requireRule([route?.fromPlace, route?.fromRange, route?.toPlace, route?.toRange].every(isText) &&
      isInteger(route.minutes, 0, 240) &&
      routeEndpoint(route.fromPlace, route.fromRange) !== routeEndpoint(route.toPlace, route.toRange) &&
      !routes.has(routeKey(route)), 'Wegezeit: Bitte unterschiedliche Endpunkte, Minuten und doppelte Verbindungen prüfen.');
    routes.add(routeKey(route));
  }
  requireRule(['name', 'street', 'postalCode', 'city', 'taxId'].every((key) => isText(issuer?.[key])) &&
    isInteger(issuer.paymentDays, 0, 365) &&
    ['iban', 'bic', 'taxNote'].every((key) => typeof issuer[key] === 'string' && issuer[key].length <= 250) &&
    (issuer.vatRate == null ? isText(issuer.taxNote) : Number.isFinite(issuer.vatRate) && issuer.vatRate >= 0 && issuer.vatRate <= 100),
  'Bitte gültige Rechnungsdaten angeben.');
  requireRule(Array.isArray(disciplines) && disciplines.length > 0 && disciplines.length <= 100, 'Bitte mindestens eine Disziplin angeben.');
  const byId = new Map();
  const capacities = new Map();
  const year = Number(event.date.slice(0, 4));
  for (const discipline of disciplines) {
    requireRule(validId(discipline?.id) && !byId.has(discipline.id) &&
      [discipline.name, discipline.range].every(isText) && isInteger(discipline.capacity, 1, 100) &&
      isInteger(discipline.duration, 1, 720) && isInteger(discipline.fee, 0, 999900) &&
      (discipline.reference == null || isText(discipline.reference)),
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
      const { name, division = 'offen', minAgeOnDate, birthYears } = entry ?? {};
      requireRule(isInteger(entry?.fee ?? 0, 0, 999900) && Number.isFinite(entry?.minimum ?? 0) &&
        (entry?.minimum ?? 0) >= 0 && Number.isFinite(entry?.teamMinimum ?? 0) && (entry?.teamMinimum ?? 0) >= 0 &&
        typeof (entry?.manual ?? false) === 'boolean' && (entry.duration == null || isInteger(entry.duration, 1, 720)),
      'Ungültiges Klassenstartgeld, Qualifikationslimit oder Durchgangsdauer.');
      requireRule(isText(name) && !classes.has(name.toLowerCase()) && ['offen', 'w', 'm', 'd'].includes(division),
        `${discipline.name}: Ungültige oder doppelte Klasse.`);
      if (birthYears !== undefined) {
        requireRule(birthYears && (birthYears.from != null || birthYears.to != null) &&
          (birthYears.from == null || isInteger(birthYears.from, 1900, year)) &&
          (birthYears.to == null || isInteger(birthYears.to, birthYears.from ?? 1900, year)),
        `${discipline.name} · ${name}: Bitte gültige Geburtsjahrgänge angeben.`);
      } else {
        requireRule(isInteger(entry.min, 0, 120) && (entry.max === null || isInteger(entry.max, entry.min, 120)),
          `${discipline.name} · ${name}: Bitte gültige Altersgrenzen angeben.`);
      }
      const { min, max } = classAgeBounds(entry, year);
      requireRule(minAgeOnDate == null || isInteger(minAgeOnDate, 0, Math.min(max ?? 120, 120)),
        `${discipline.name} · ${name}: Bitte Mindestalter am Starttag prüfen.`);
      classes.add(name.toLowerCase());
      const program = programFor(discipline, name);
      requireRule(isInteger(program.blocks, 1, 20) && [5, 10].includes(program.size) &&
        typeof program.mode === 'string' && Object.hasOwn(modes, program.mode) &&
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
      isInteger(slot.minutes, event.controlLead ?? 0, 1440 - durationFor(discipline)) && Array.isArray(slot.occupied) &&
      slot.occupied.every((lane) => hasLane(discipline, lane)), 'Ungültiger Durchgang.');
    ids.add(slot.id);
    const schedule = scheduled.get(discipline.id) ?? [];
    schedule.push({ start: slot.minutes, end: slot.minutes + durationFor(discipline) });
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

function addMembers(demo, additions, organizers) {
  requireRule(Array.isArray(additions) && additions.length > 0 && additions.length <= 1000, 'Bitte bis zu 1.000 Mitglieder pro Datei importieren.');
  const numbers = new Map([...demo.members, ...organizers].map((member) => [member.number, member]));
  const seen = new Set();
  const keys = ['name', 'street', 'postalCode', 'city', 'club'];
  for (const member of additions) {
    requireRule(typeof member?.number === 'string' && /^\d{1,20}$/.test(member.number) &&
      isDate(member.birthDate) && member.birthDate <= today() && keys.every((key) => isText(member[key])) &&
      (member.email == null || typeof member.email === 'string') &&
      [undefined, '', 'w', 'm', 'd'].includes(member.division), 'Ungültige Mitgliedsdaten.');
    requireRule(!seen.has(member.number), `Mitgliedsnummer ${member.number} steht mehrfach in der Datei.`, 409);
    seen.add(member.number);
    const previous = numbers.get(member.number);
    const email = member.email?.trim() || (member.update ? previous?.email : '') || '';
    requireRule(!email || validEmail(email), 'Ungültige E-Mail-Adresse.');
    if (member.update === true) {
      requireRule(previous && demo.members.includes(previous) && previous.birthDate === member.birthDate &&
        previous.club === member.club.trim() && (previous.profileVersion ?? 0) === member.profileVersion,
      `Mitglied ${member.number}: Geburtsdatum, Kameradschaft oder Datenstand prüfen. Wechsel separat erfassen.`, 409);
      requireRule(!previous.account || !needsMailCode(previous) || previous.role === 'disabled' ||
        previous.account.email === emailAddress(email),
      `Mitglied ${member.number}: Bei Organisationsaufgaben müssen Stamm- und Konto-Adresse übereinstimmen.`, 409);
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
    return registration.entries.filter(({ weapon }) => weapon).map((entry) => {
      const { discipline, slotId, category, weapon } = resolveEntry(entry, demo.config);
      return { weapon, slotId, ...(discipline.classes?.some((rule) => rule.duration != null) && { category }) };
    });
  });
}

function canMoveStart(entry) {
  return entry && !reserved(entry) && !entry.present && !entry.checked && !entry.targets && !entry.handedOver &&
    !entry.series?.length && !entry.scoringStarted && !entry.absent;
}

function affectedStarts(day, outages = day.outages ?? []) {
  if (!outages.length || day.cancelled) return [];
  return Object.entries(day.registrations).flatMap(([number, reg]) => reg.status === 'draft' ? [] :
    reg.entries.filter((entry) => startOutage(entry, { config: day.config, outages })).map((entry) => ({ number, reg, entry })));
}

function archiveReady(day) {
  return day.archived || day.cancelled || day.publication === 'final' || (!day.unpublished && expired(day.config.event.date) &&
    !Object.values(day.registrations).some((reg) => reg.status !== 'draft' && reg.entries.length));
}

function checkArchive(day, root) {
  requireRule(day.unpublished || archiveReady(day), 'Dieser Wettkampftag ist noch nicht abgeschlossen.', 409);
  requireRule(!affectedStarts(day).length, 'Bitte zuerst die vom Ausfall betroffenen Starts klären.', 409);
  requireRule(!day.archived || (!anotherPlanOutage(day, root) &&
    !day.outages?.some((outage) => outage.range && competingPlan(day, root, outage))),
  'Am gleichen Ort ist ein Ausfall aktiv, der mehrere Pläne betrifft.', 409);
  requireRule(!starts(day).some(reserved), 'Ein Start wird noch ausgewertet.', 409);
  requireRule(day.cancelled || (!day.waitlist?.length &&
    !Object.values(day.registrations).some((r) => ['submitted', 'confirmed'].includes(r.status))),
  'Noch offene Meldungen oder Vormerkungen.', 409);
}

function sharesVenue(config, other) {
  return config.event.date === other.event.date && rangeKey(config.event.place) === rangeKey(other.event.place);
}

function clashesWithOutage(config, outage) {
  return config.slots.some((slot) => {
    const { discipline } = resolveEntry({ slotId: slot.id }, config);
    return (outage.lane == null || hasLane(discipline, outage.lane)) &&
      outageMatches(outage, { slot, discipline, lane: outage.lane });
  });
}

function anotherPlanOutage(day, root, config = day.config) {
  return root.events.some((other) => other.id !== day.id && !other.unpublished && !other.archived &&
    sharesVenue(config, other.config) && other.outages?.some((outage) => outage.range && clashesWithOutage(config, outage)));
}

function competingPlan(day, root, outage) {
  return root.events.some((other) => other.id !== day.id && !other.unpublished && !other.archived &&
    sharesVenue(day.config, other.config) && clashesWithOutage(other.config, outage));
}

function slotCheck(day, root, member, otherEntries, candidate, excluded) {
  const { number } = member;
  const registrations = { ...day.registrations };
  delete registrations[number];
  const validation = { ...day, registrations };
  validation.weaponBookings = clubWeaponBookings(validation, member);
  return (slot, lane) => bookingError(slot, lane, otherEntries, validation, undefined, candidate.weapon ?? '', candidate.category) ||
    conflictsElsewhere(root.events, day, member, [{ ...candidate, slotId: slot.id, lane }], excluded);
}

function replacementCheck(day, target, root, number, reg, entry) {
  const member = root.members.find((item) => item.number === number);
  const nextReg = target.registrations[number];
  if (target.series !== day.series || target.unpublished || target.archived || target.publication || target.cancelled) return null;
  if (target !== day) {
    if (reg.status === 'submitted' && expired(target.config.event.reviewUntil)) return null;
    // A replacement may not silently close a day with outstanding registrations,
    // or add an unconfirmed start to a plan that has already been released.
    const registrations = Object.values(target.registrations);
    if (reg.status === 'released'
      ? target.waitlist?.length || registrations.some((r) => ['submitted', 'confirmed'].includes(r.status))
      : registrations.some((r) => r.status === 'released')) return null;
    if ((nextReg?.entries.length || nextReg?.invoice) && nextReg.status !== reg.status) return null;
    if (root.mailLogin && expired(target.config.event.date)) return null;
    if (nextReg?.ruleCheck || reg.ruleCheck || (nextReg?.identity && reg.identity && !isDeepStrictEqual(nextReg.identity, reg.identity))) return null;
    const id = resolveEntry(entry, day.config).discipline.id;
    const discipline = target.config.disciplines.find((item) => item.id === id);
    if (!discipline || classFor(target, member, discipline) !== entry.category) return null;
    const check = qualification(target, member, discipline, entry.category, root);
    if (entry.qualificationPending || !check.passed || (check.teamOnly && !entry.team) ||
      check.program.version !== entry.program.version || !sameProgram(check.program, entry.program)) return null;
  }
  return slotCheck({ ...target, members: root.members }, root, { ...member, ...reg.identity, number },
    (nextReg?.entries ?? []).filter((item) => item !== entry), entry, entry);
}

function freeOptions(day, discipline, problem, limit, near = 0) {
  const options = [];
  const slots = day.config.slots.filter(({ disciplineId }) => disciplineId === discipline.id)
    .sort((a, b) => Math.abs(a.minutes - near) - Math.abs(b.minutes - near) || a.minutes - b.minutes);
  for (const slot of slots) {
    const first = discipline.firstLane ?? 1;
    for (let lane = first; hasLane(discipline, lane); lane++) {
      if (!problem(slot, lane)) options.push({ nextSlot: slot.id, lane, minutes: slot.minutes });
      if (options.length === limit) return options;
    }
  }
  return options;
}

function planRecipients(day, root, affected) {
  const numbers = new Set(affected.map(({ number }) => number));
  const clubs = new Set(affected.map(({ number, reg }) => reg.identity?.club ?? day.members.find((m) => m.number === number)?.club));
  return root.members.filter((member) => numbers.has(member.number) ||
    (member.club && clubs.has(member.club) && member.roles.includes('club')));
}

function classFor(demo, member, discipline) {
  const category = demo.exceptions?.[member.number]?.[discipline.id]?.category;
  const rule = discipline.classes.find((c) => c.name === category);
  return eligibleClass(rule ? { classes: [{ ...rule, manual: false }] } : discipline, demo.config.event.date, member);
}

function federalSources(demo, root) {
  const first = firstCompetitionDate(demo, root);
  const sources = new Map();
  for (const day of root.events) {
    if (day.unpublished || day.cancelled || day.config.event.date >= first || day.config.event.date.slice(0, 4) !== first.slice(0, 4)) continue;
    if (!sources.has(day.series) && root.championships.some((c) => c.id === day.series && c.kind === 'Landesmeisterschaft') &&
      !root.events.some((d) => d.series === day.series && !d.unpublished && !d.cancelled && d.config.event.date >= first)) {
      sources.set(day.series, day);
    }
  }
  return [...sources.values()];
}

function firstCompetitionDate(day, root) {
  return root.events.filter((d) => d.series === day.series && !d.unpublished && !d.cancelled)
    .map((d) => d.config.event.date).sort()[0] ?? day.config.event.date;
}

function checkQualificationDates(day, root) {
  const proofs = root.lmParticipation?.[day.series]?.proofs;
  if (proofs) {
    const first = firstCompetitionDate(day, root);
    requireRule(Object.values(proofs).every((list) => Object.values(list).every((proof) => proof.date < first)),
      'Der neue Termin liegt vor oder auf einem bereits bestätigten Vorwettkampf. Bitte die Nachweise prüfen.', 409);
  }
  for (const bm of root.events) {
    if (!bm.source || bm.cancelled || !isFederal(bm, root) ||
      !Object.values(bm.registrations).some((reg) => reg.status !== 'draft' && reg.entries.length)) continue;
    const source = root.events.find((d) => d.id === bm.source);
    if (day.series !== bm.series && day.series !== source?.series) continue;
    requireRule(qualificationSource(bm, root),
      'Dieser Termin würde die bereits verwendete LM-Qualifikation ungültig machen. Die LM muss vor der BM liegen.', 409);
  }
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

const isLand = (day, root) => root?.championships.some((c) => c.id === day.series && c.kind === 'Landesmeisterschaft');
const needsParticipation = (day, root) => !!root?.lmParticipation?.[day.series]?.required;

function preliminaryRows(demo, root) {
  const source = qualificationSource(demo, root);
  if (!source || qualificationDays(demo, root).length) return [];
  return resultDays(source, root).filter((d) => d.publication === 'preliminary').flatMap((day) =>
    starts({ ...day, members: root.members }).filter((row) => complete(row) && row.program.version !== 'Altbestand')
      .map((row) => ({ day, row })));
}

function preliminaryApproval(demo, day, entry, root) {
  const proof = root.preliminaryProofs?.[demo.series]?.[entry.startNumber];
  return proof?.event === day.id && proof.revision === (entry.revision ?? 0) &&
    proof.publicationRevision === (day.publicationRevision ?? 0) ? proof : null;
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
  const external = root?.lmParticipation?.[demo.series]?.proofs?.[member.number]?.[discipline.id];
  const exception = demo.exceptions?.[member.number]?.[discipline.id] ?? external;
  const previous = qualificationDays(demo, root);
  const performances = previous.flatMap((day) => (day.registrations[member.number]?.status === 'released' ? day.registrations[member.number].entries : [])
    .filter((entry) => complete(entry) && resolveEntry(entry, day.config).discipline.id === discipline.id));
  const requireLm = federalQualification(demo, root);
  const source = requireLm && !previous.length && root.preliminaryProofs?.[demo.series] ? qualificationSource(demo, root) : null;
  const provisional = source && resultDays(source, root).filter((day) => day.publication === 'preliminary' &&
    day.registrations[member.number]?.status === 'released').flatMap((day) => day.registrations[member.number].entries
    .filter((entry) => complete(entry) && entry.program.version !== 'Altbestand' && sameProgram(entry.program, program) &&
      resolveEntry(entry, day.config).discipline.id === discipline.id && preliminaryApproval(demo, day, entry, root))
    .map((entry) => ({ number: entry.startNumber, score: sum(entry.series) }))).sort((a, b) => b.score - a.score)[0];
  const scores = performances.filter((entry) => sameProgram(entry.program, program) && entry.program.version !== 'Altbestand')
    .map((entry) => sum(entry.series));
  const score = provisional ? provisional.score : scores.length ? Math.max(...scores) : null;
  const compatible = exception?.program && sameProgram(exception.program, program);
  const manual = compatible ? exception.score : null;
  const teamMinimum = rule?.teamMinimum ?? 0;
  const team = teamMinimum && priorTeams(previous, root, discipline, category, program)
    .find((group) => group.some((r) => r.member.number === member.number));
  const teamScore = team ? sum(team.map((r) => sum(r.series))) : null;
  const individualScore = requireLm ? Math.max(score ?? -1, manual ?? -1) : manual ?? score ?? -1;
  const individual = individualScore >= minimum || (!requireLm && !minimum) || !!(compatible && exception.approved);
  const teamOnly = !individual && teamScore !== null && teamScore >= teamMinimum;
  const useManual = manual != null && (!requireLm || score === null || (score < minimum && manual >= minimum));
  const proof = provisional ? 'Freigegebenes vorläufiges LM-Einzelergebnis' : compatible && exception.approved ? 'Sonderzulassung vom Ringlimit' :
    useManual || external ? 'Externer Nachweis' : score != null ? 'Endgültiges Ergebnis' : minimum ? 'Nachweis fehlt' : 'Kein Einzellimit';
  const review = demo.ruleReview?.disciplines.find((d) => d.id === discipline.id);
  const condition = review?.conditions.find((c) => c.name === category);
  const reason = needsParticipation(demo, root) && !external ? 'Der bestätigte Vorwettkampf-Nachweis für diese Disziplin fehlt.'
    : requireLm && (!previous.length && !provisional ? 'Es liegt noch kein endgültiges oder ausdrücklich freigegebenes vorläufiges LM-Einzelergebnis vor.'
    : !performances.length && !provisional ? 'Für dich liegt in dieser Disziplin kein gültiges LM-Ergebnis vor.'
      : !individual && !teamOnly ? (score === null && manual == null ? 'Die LM-Wertung passt nicht zum Programm der Bundesmeisterschaft.'
        : 'Das Ergebnis reicht für die Bundesqualifikation nicht aus.') : '');
  return { program, fee: rule?.fee ?? discipline.fee, minimum, teamMinimum, score: useManual ? manual : score,
    proof, provisional: provisional?.number, teamScore, teamOnly, reason, passed: !review?.blocked && !reason && (individual || teamOnly),
    ...(review && { blocked: review.blocked, reference: review.reference, condition,
      age: Number(demo.config.event.date.slice(0, 4)) - Number(member.birthDate.slice(0, 4)),
       min: rule?.min, max: rule?.max, birthYears: rule?.birthYears, manual: rule?.manual, minAgeOnDate: rule?.minAgeOnDate }) };
}

function dependentQualifications(day, root, path) {
  const federal = path === '/preliminary-proof';
  if (!federal && (!['/result', '/publish'].includes(path) || !isLand(day, root))) return [];
  return root.events.flatMap((target) => {
    if (target.archived || target.cancelled || target.publication === 'final' ||
        (federal ? target.series !== day.series : qualificationSource(target, root)?.series !== day.series)) return [];
    return Object.entries(target.registrations).flatMap(([number, reg]) => {
      if (reg.status === 'draft') return [];
      const member = root.members.find((m) => m.number === number);
      if (!member) return [];
      return reg.entries.flatMap((entry) => {
        const { discipline } = resolveEntry(entry, target.config);
        const before = qualification(target, member, discipline, entry.category, root);
        return (before.passed && (before.provisional || path === '/publish')) || entry.qualificationPending
          ? [{ target, member, reg, entry, discipline }] : [];
      });
    });
  });
}

function updateDependentQualifications(items, root) {
  const affected = new Map();
  for (const { target, member, reg, entry, discipline } of items) {
    const pending = !qualification(target, member, discipline, entry.category, root).passed;
    if (pending === !!entry.qualificationPending) continue;
    if (pending) entry.qualificationPending = true;
    else delete entry.qualificationPending;
    reg.version = (reg.version ?? 0) + 1;
    const key = `${target.id}:${member.number}`;
    affected.set(key, { event: target.id, number: member.number, club: member.club, pending: pending || affected.get(key)?.pending || false });
  }
  return [...affected.values()];
}

function saveRegistration(demo, member, payload, root, late = false, append = false) {
  requireRule(!demo.cancelled, 'Dieser Wettkampftag wurde endgültig abgesagt.', 409);
  requireRule(!root?.mailLogin || portalChampionship(demo, root), 'Anmeldungen gibt es nur für Landes- und Bundesmeisterschaften.', 409);
  requireRule(activeAccount(member), 'Dieses Mitglied ist gesperrt oder ausgetreten.', 409);
  requireRule(!root?.events.some((d) => d.series === demo.series && d.publication === 'final'),
    'Die Meisterschaft ist bereits abgeschlossen.', 409);
  const previous = demo.registrations[member.number] ?? emptyRegistration;
  requireRule(payload?.version === undefined || payload.version === (previous.version ?? 0),
    'Die Anmeldung wurde an einem anderen Gerät geändert. Bitte prüfe deine Auswahl erneut.', 409);
  requireRule(append ? ['submitted', 'confirmed'].includes(previous.status) : previous.status === 'draft',
    append ? 'Diese Meldung kann nicht mehr ergänzt werden.' : 'Diese Meldung wurde bereits eingereicht.', 409);
  requireRule(['draft', 'submitted'].includes(payload?.status) && Array.isArray(payload.entries) &&
    (append ? payload.status === 'submitted' && payload.entries.length === 1 &&
      previous.entries.length < demo.config.disciplines.length : payload.entries.length <= demo.config.disciplines.length),
    'Ungültige Meldung.');
  const removingOnly = payload.status === 'draft' && payload.entries.length < previous.entries.length &&
    payload.entries.every((entry) => previous.entries.some((start) => start.slotId === entry?.slotId &&
      start.lane === entry.lane && start.teamRequested === entry.teamRequested && (start.weapon ?? '') === (entry.weapon ?? '')));
  const closed = Object.values(demo.registrations).some(({ status }) => status === 'released');
  requireRule(removingOnly || !registrationUpcoming(demo.config.event),
    `Die Anmeldung öffnet am ${formatDate(demo.config.event.reportFrom)}.`, 409);
  requireRule(removingOnly || (!demo.archived && (late || !expired(demo.config.event.reportUntil)) &&
    !expired(demo.config.event.reviewUntil)), 'Die Meldefrist ist abgelaufen.', 409);
  requireRule(!closed || removingOnly, 'Der Startplan ist bereits freigegeben.', 409);
  if (append) checkUnlocked(demo, previous, root);

  const added = payload.entries.map((entry) => {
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
  const entries = append ? [...previous.entries, ...added] : added;
  if (!removingOnly && (entries.length || payload.status === 'submitted')) {
    const validation = { ...demo, registrations: { ...demo.registrations } };
    delete validation.registrations[member.number];
    const problem = submissionError(entries, { ...validation, weaponBookings: clubWeaponBookings(validation, member) });
    requireRule(!problem, problem, 409);
    const external = conflictsElsewhere(root?.events ?? [], demo, member, entries);
    requireRule(!external, external, 409);
    if (payload.status === 'submitted') {
      for (const entry of added) {
        const { discipline } = resolveEntry(entry, demo.config);
        const first = demo.waitlist?.find((wish) => wish.discipline === discipline.id);
        requireRule(!first || first.number === member.number, `${discipline.name}: Freie Plätze werden zuerst der Warteliste angeboten.`, 409);
      }
    }
  }
  demo.registrations[member.number] = { ...(append && previous), status: payload.status, entries, version: (previous.version ?? 0) + 1,
    question: payload.status === 'draft' ? previous.question : undefined };
  if (entries.length && payload.status === 'submitted' && federalQualification(demo, root)) {
    demo.source = qualificationSource(demo, root)?.id;
  }
}

function removeBookedWishes(day, number, root) {
  const booked = new Set(championshipStarts(day, root).filter((row) => row.member.number === number).map((row) => row.discipline.id));
  for (const target of root.events.filter((item) => item.series === day.series && item.waitlist?.length)) {
    target.waitlist = target.waitlist.filter((wish) => wish.number !== number || !booked.has(wish.discipline));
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
      saveRegistration(day, member, { version: item.version, entries: item.entries, status }, root, false, item.append === true);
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
  if (status === 'draft') {
    // Two tabs may have saved different days since the selection was opened.
    // Check the final set, so moving a draft between days remains atomic.
    const selected = new Set(changed.flatMap(({ day, reg }) =>
      reg.entries.map((e) => resolveEntry(e, day.config).discipline.id)));
    for (const other of root.events) {
      const reg = other.registrations[member.number];
      if (other.series !== current.series || other.archived || other.cancelled || reg?.status !== 'draft' ||
        registrationExpired(other.config.event) || Object.values(other.registrations).some((r) => r.status === 'released')) continue;
      requireRule(!reg.entries.some((e) => selected.has(resolveEntry(e, other.config).discipline.id)),
        'Für diese Disziplin ist schon ein Entwurf an einem anderen Tag gespeichert. Bitte die Auswahl erneut prüfen.', 409);
    }
  }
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

function waitingOptions(day, root, wish) {
  const member = root.members.find(({ number }) => number === wish.number);
  const discipline = day.config.disciplines.find(({ id }) => id === wish.discipline);
  const reg = day.registrations[wish.number] ?? emptyRegistration;
  if (!activeAccount(member) || !discipline || day.archived || day.cancelled || day.publication ||
    registrationUpcoming(day.config.event) || expired(day.config.event.reviewUntil) || reg.status === 'released' ||
    Object.values(day.registrations).some(({ status }) => status === 'released')) return null;
  const category = classFor(day, member, discipline);
  const check = category && qualification(day, member, discipline, category, root);
  if (!check?.passed || (check.teamOnly && !wish.teamRequested)) return null;
  const problem = slotCheck(day, root, member, reg.entries, { category, weapon: wish.weapon });
  return freeOptions(day, discipline, problem, 1);
}

function championshipStarts(day, root) {
  return root.events.filter((d) => !d.unpublished && d.series === day.series)
    .flatMap((d) => starts({ ...d, members: root.members }, ['submitted', 'confirmed', 'released']));
}

function clubReports(day, root, club) {
  if (day.cancelled) return [];
  const groups = new Map();
  for (const [number, reg] of Object.entries(day.registrations)) {
    if (reg.status === 'draft') continue;
    const name = reg.identity?.club ?? root.members.find((m) => m.number === number)?.club;
    if (!name || (club !== undefined && name !== club)) continue;
    if (!groups.has(name)) groups.set(name, new Map());
    const disciplines = groups.get(name);
    for (const entry of reg.entries) {
      const { discipline } = resolveEntry(entry, day.config);
      if (!disciplines.has(discipline.id)) disciplines.set(discipline.id, { id: discipline.id, name: discipline.name, entries: [] });
      disciplines.get(discipline.id).entries.push(entry);
    }
  }
  return [...groups].map(([club, disciplines]) => {
    const declared = day.clubReports?.find((item) => item.club === club);
    const org = root.organizations.find((item) => item.kind === 'club' && item.name === club);
    const parent = root.organizations.find((item) => item.id === org?.parent);
    const land = parent?.kind === 'land' ? parent : root.organizations.find((item) => item.id === parent?.parent);
    return { club, district: parent?.kind === 'district' ? parent.name : parent?.kind === 'land' ? 'Kreisfrei' : '',
      land: land?.name, contact: declared?.contact, version: declared?.version ?? 0,
      disciplines: [...disciplines.values()].map(({ id, name, entries }) => {
        const roster = entries.map((e) => `${e.startNumber}:${e.weapon ?? ''}`).sort().join('|');
        const saved = declared?.counts.find((item) => item.id === id);
        const shared = new Set(entries.map((e) => e.weapon).filter(Boolean));
        return { id, name, roster, starts: entries.length, shared: shared.size,
          count: saved?.count, stale: !!saved && saved.roster !== roster };
      }),
    };
  });
}

function kingInterest(day, user, root) {
  const setup = root.kingShooting?.[day.series];
  if (!setup?.enabled || !user) return undefined;
  const series = root.events.filter((d) => d.series === day.series && !d.unpublished && !d.cancelled);
  const days = series.filter((d) => !d.archived);
  const open = !series.some((d) => d.publication === 'final') && days.some((d) =>
    !registrationUpcoming(d.config.event) && !registrationExpired(d.config.event) &&
    !Object.values(d.registrations).some((reg) => reg.status === 'released'));
  if (user.role === 'member') return { open, requested: setup.members?.includes(user.number) ?? false };
  if (!['admin', 'club', 'state'].includes(user.role)) return undefined;
  const entries = root.members.filter((member) => setup.members?.includes(member.number) && days.some((d) => {
    const reg = d.registrations[member.number];
    return reg && reg.status !== 'draft' && reg.entries.length && (user.role !== 'club' || (reg.identity?.club ?? member.club) === user.club);
  })).map(({ number, name, club }) => ({ number, name, club }));
  return { open, entries };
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
    if (!day.cancelled && reg?.status === 'draft' && reg.question) questions[member.number] = reg.question;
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
  const summary = root.events.filter((d) => d.series === day.series && !d.unpublished && !d.archived && !d.cancelled).map((d) => {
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

function reviewRegistration(demo, reviewer, { number, slotId, team, confirm, sendBack, reopen, question, ruleCheck, version } = {}, root) {
  const member = demo.members.find((entry) => entry.number === number);
  requireRule(member && member.club === reviewer.club, 'Diese Meldung gehört nicht zu deinem Verein.', 403);
  const registration = demo.registrations[number];
  requireRule(version === undefined || version === (registration?.version ?? 0),
    'Die Meldung wurde ergänzt oder geändert. Bitte erneut prüfen.', 409);
  if (reopen && registration?.status === 'confirmed') {
    checkUnlocked(demo, registration, root);
    requireRule(!expired(demo.config.event.reviewUntil), 'Die Prüffrist ist abgelaufen.', 409);
    registration.status = 'submitted';
    registration.version = (registration.version ?? 0) + 1;
    return;
  }
  if (sendBack && ['submitted', 'confirmed'].includes(registration?.status)) {
    checkUnlocked(demo, registration, root);
    registration.version = (registration.version ?? 0) + 1;
    requireRule(isText(question), 'Bitte die Rückfrage in höchstens 250 Zeichen formulieren.');
    requireRule(!registrationUpcoming(demo.config.event) && !registrationExpired(demo.config.event),
      'Die Anmeldung ist geschlossen. Das Mitglied kann derzeit nicht erneut anmelden.', 409);
    registration.question = question.trim();
    for (const start of registration.entries) delete start.team;
    registration.status = 'draft';
    return;
  }
  requireRule(registration?.status === 'submitted', 'Die Meldung ist nicht mehr in Prüfung.', 409);
  if (confirm === true) {
    requireRule(!registration.ruleCheck || registration.ruleCheck === ruleCheck,
      'Bitte zuerst den aktuellen Regelnachtrag lesen und einzeln bestätigen.', 409);
    if (federalQualification(demo, root) || needsParticipation(demo, root)) {
      requireRule(registration.entries.every((entry) => {
    const { discipline } = resolveEntry(entry, demo.config);
        return qualification(demo, member, discipline, entry.category, root).passed;
      }), 'Die Qualifikation ist nicht nachgewiesen. Bitte die Meldung prüfen.', 409);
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
  registration.version = (registration.version ?? 0) + 1;
  requireRule(!teams(championshipStarts(demo, root)).some((group) => group.length > 3 && group.some((r) => r.entry === entry)), 'Die Mannschaft ist bereits voll.', 409);
}

function teamProblems(day, root) {
  const problems = [];
  if (day.cancelled) return problems;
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
  if (!reg?.entries.length) return reg?.invoice ? { hasInvoice: true, status: reg.status, count: 0 } : {};
  const starts = reg.entries.map((entry) => resolveEntry(entry, day.config));
  return {
    hasInvoice: !!reg.invoice,
    hasRuleNote: day.ruleNotes?.some((note) => starts.some((s) => note.id === s.discipline.id)),
    hasOutage: starts.some((entry) => startOutage(entry, day)),
    replacedCard: reg.status === 'released' && starts.some(({ cardVersion }) => cardVersion > 1),
    qualificationPending: starts.some((s) => s.qualificationPending),
    question: !!reg.question, status: reg.status, count: starts.length,
    firstStart: Math.min(...starts.map((s) => s.slot.minutes)),
    amount: starts.reduce((total, s) => total + s.discipline.fee, 0),
  };
}

function configurationLock(day) {
  if (day.archived) return 'Dieser Tag ist archiviert.';
  if (day.cancelled) return 'Dieser Tag wurde endgültig abgesagt.';
  if (day.outages?.length) return 'Für diesen Tag ist eine Sperrung aktiv. Du kannst sie im Wettkampfbüro bearbeiten.';
  if (day.waitlist?.length) return 'Für diesen Tag gibt es Vormerkungen. Bitte zuerst die Warteliste im Wettkampfbüro klären.';
  if (Object.values(day.registrations).some((reg) => reg.entries.length || reg.invoice))
    return 'Für diesen Tag sind bereits Starts oder Rechnungen gespeichert. Deshalb kannst du die Grundeinstellungen nur ansehen.';
  return '';
}

// A read snapshot owns fresh registration objects. Only occupancy is viewer-independent.
const lanePlans = new WeakMap();
function lanePlan(day, eligibleClasses) {
  if (day.config.disciplines.some((discipline) => discipline.classes.some((rule) => rule.duration != null))) {
    return Object.fromEntries(day.config.slots.map((slot) => [slot.id, [...occupiedLanes(slot, { ...day, eligibleClasses })]]));
  }
  if (!lanePlans.has(day.registrations)) {
    lanePlans.set(day.registrations, Object.fromEntries(day.config.slots.map((s) => [s.id, [...occupiedLanes(s, day)]])));
  }
  return lanePlans.get(day.registrations);
}

const publicRuleNotes = (day) => day.ruleNotes?.map(({ actor, affected, ...note }) => note);
const queuedDisciplines = (day) => [...new Set(day.waitlist?.map((wish) => wish.discipline))];

function waitingView(day, user, root) {
  if (!user || !['admin', 'state', 'member'].includes(user.role)) return undefined;
  const positions = new Map();
  return (day.waitlist ?? []).flatMap(({ id, number, discipline, at }) => {
    const position = (positions.get(discipline) ?? 0) + 1;
    positions.set(discipline, position);
    if (user.role === 'member' && number !== user.number) return [];
    return [{ id, discipline, at, position, ...(user.role !== 'member' &&
      { name: root.members.find((member) => member.number === number)?.name }) }];
  });
}

function memberPlan(day, user, root) {
  const demo = { ...day, members: root.members };
  const reg = day.registrations[user.number] ?? emptyRegistration;
  const eligibleClasses = Object.fromEntries(day.config.disciplines.map((d) => [d.id, classFor(day, user, d)]));
  const { event, blocks, slots, disciplines } = day.config;
  const external = root.events.filter((d) => d.id !== day.id && !d.unpublished && d.config.event.date === event.date)
    .flatMap((d) => starts({ ...d, members: root.members }, ['submitted', 'confirmed', 'released']));
  return {
    eventId: day.id, configVersion: day.configVersion ?? 0, eligibleClasses, ruleNotes: publicRuleNotes(day), outages: day.outages ?? [],
    waitlist: waitingView(day, user, root), queuedDisciplines: queuedDisciplines(day), cancelled: day.cancelled,
    config: { event, blocks, slots: slots.map(({ occupied, ...s }) => s), disciplines: disciplines.map(publicDiscipline) },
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
    occupiedBySlot: lanePlan(demo, eligibleClasses),
    closed: !!day.archived || day.outages?.some((outage) => !outage.range) ||
      root.events.some((d) => d.series === day.series && d.publication === 'final') || registrationUpcoming(event) || registrationExpired(event) ||
      Object.values(day.registrations).some((r) => r.status === 'released'),
  };
}

function publicDiscipline({ classes, ...discipline }) {
  return { ...discipline, classDurations: Object.fromEntries(classes.filter((rule) => rule.duration != null)
    .map(({ name, duration }) => [name, duration])) };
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
    disciplines: demo.config.disciplines.map(publicDiscipline),
  };
  const registrations = Object.fromEntries(members.flatMap(({ number }) => {
    const registration = demo.registrations[number];
    if (!registration || (demo.cancelled && role === 'club') || (role !== 'member' && registration.status === 'draft') ||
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
        lines: invoice.lines, credits: invoice.credits,
        cancelled: invoice.cancelled && { number: invoice.cancelled.number, date: invoice.cancelled.date, reason: invoice.cancelled.reason },
         recipient: invoice.recipient, ...balance(registration, demo.config) } : undefined,
      entries: registration.entries.map(publicEntry) }]];
  }));
  const eligibleClasses = role === 'member' ? Object.fromEntries(demo.config.disciplines.map((discipline) =>
    [discipline.id, classFor(demo, user, discipline)])) : {};
  const allRegistrations = Object.values(demo.registrations);
  const lock = configurationLock(demo);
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
    awardTemplate: user ? { places: templateFor(root, demo.series).places } : undefined,
    plan: role === 'member' ? visibleDays.filter((day) => day.series === demo.series && !day.archived)
      .map((day) => memberPlan(day, user, root)).sort((a, b) => a.config.event.date.localeCompare(b.config.event.date)) : undefined,
    championships: root.championships.filter((c) => visibleDays.some((day) => day.series === c.id)),
    unpublished: !!demo.unpublished,
    teamProblems: role === 'state' ? teamProblems(demo, root) : undefined,
    lineups: role === 'state' ? lineupOptions(demo, root) : undefined,
    clubTasks: role === 'club' ? clubTasks(demo, user, root) : undefined,
    activations: root.mailLogin && (admin || role === 'club') ? members.flatMap((member) => {
      const request = openActivation(member);
      return request && !request.approvedBy && (admin || !needsMailCode(member)) ? [{
        id: request.id, number: member.number, name: member.name, club: member.club, email: request.email,
      }] : [];
    }) : undefined,
    outgoingMail: admin && root.mailLogin ? (root.mailQueue ?? []).slice(0, 100).map(({ id, to, subject, at, failed }) =>
      ({ id, to, subject, at, failed })) : undefined,
    clubReports: internal || role === 'club' ? clubReports(demo, root, role === 'club' ? user.club ?? '' : undefined) : undefined,
    kingSetup: admin ? root.kingShooting?.[demo.series]?.enabled ?? false : undefined,
    kingInterest: kingInterest(demo, user, root),
    ...resultView(demo, user, root, internal, teamIssue),
    recentScores: admin || role === 'scorer' ? [...new Set(root.audit.filter((a) => a.event === demo.id &&
      a.action === '/result' && a.actor === user.number).reverse().map((a) => a.startNumber))].slice(0, 5) : undefined,
    mailLogin: !!root.mailLogin,
    privacy,
    eventId: demo.id, series: demo.series, source: admin ? qualificationSource(demo, root)?.id : undefined,
    federal: isFederal(demo, root), requireLmQualification: !!federalQualification(demo, root),
    requireParticipation: needsParticipation(demo, root), land: isLand(demo, root),
    lmParticipation: admin ? root.lmParticipation?.[demo.series] : undefined,
    preliminaryResults: admin && federalQualification(demo, root) ? preliminaryRows(demo, root).map(({ day, row }) => ({
      number: row.startNumber, name: row.member.name, discipline: row.discipline.name, score: sum(row.series), program: row.program,
      date: day.config.event.date, revision: row.revision ?? 0, publicationRevision: day.publicationRevision ?? 0,
      approved: !!preliminaryApproval(demo, day, row, root),
    })) : undefined,
    lmSources: admin && isFederal(demo, root) ? federalSources(demo, root).map((d) => ({
      id: d.id, name: root.championships.find((c) => c.id === d.series).name,
    })) : undefined,
    sourceLocked: root.events.some((d) => d.series === demo.series && d.source &&
      Object.values(d.registrations).some((r) => r.status !== 'draft' && r.entries.length)),
    archived: !!demo.archived, announcement: demo.announcement,
    outages: demo.outages ?? [],
    cancelled: demo.cancelled,
    waitlist: waitingView(demo, user, root),
    queuedDisciplines: role === 'member' ? queuedDisciplines(demo) : undefined,
    planBlocked: internal ? affectedStarts(demo).length : undefined,
    events: visibleDays.map((day) => ({
      ...day.config.event, id: day.id, unpublished: !!day.unpublished, archived: !!day.archived, series: day.series,
      cancelled: !!day.cancelled,
      archiveReady: admin ? Boolean(archiveReady(day)) : undefined,
      registrationUpcoming: registrationUpcoming(day.config.event),
      closed: day.archived || day.outages?.some((outage) => !outage.range) || finalSeries.has(day.series) ||
        registrationUpcoming(day.config.event) || registrationExpired(day.config.event) ||
        Object.values(day.registrations).some((reg) => reg.status === 'released'),
      publication: day.publication, ...(role === 'member' && personalDay(day, user.number)) })),
    bookedElsewhere: role === 'member' && demo.series ? root.events.flatMap((day) => {
      const reg = day.registrations[user.number];
      if (day.id === demo.id || day.series !== demo.series || day.cancelled || !reg || reg.status === 'draft') return [];
      return reg.entries.map((entry) => resolveEntry(entry, day.config).discipline.id);
    }) : [],
    registrationUpcoming: registrationUpcoming(demo.config.event),
    expired: registrationExpired(demo.config.event),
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
    members: members.map(({ number, name, club, street, postalCode, city, division, email, account, role: access, roles, membership, profileVersion }) => {
      if (role === 'member') return { number, name, club, street, postalCode, city, year: user.birthDate.slice(0, 4) };
      return admin ? { number, name, club, division, street, postalCode, city, email, accountEmail: account?.email, access, roles, membership, profileVersion } :
        { number, name, club, ...(role !== 'club' && demo.registrations[number]?.identity), inactive: !activeAccount({ role: access, membership }) };
    }),
    configurationLocked: !!lock,
    configurationLockReason: admin ? lock : undefined,
    closed: !!demo.archived || !!demo.cancelled || finalSeries.has(demo.series) ||
      (!!root.mailLogin && !portalChampionship(demo, root)) ||
      allRegistrations.some(({ status }) => status === 'released'),
    pending: role === 'state' && !demo.cancelled ? allRegistrations.filter(({ status }) => status === 'submitted').length : 0,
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
  const demoMembers = mail ? [] : seed().members;

  function sessionSnapshot(day, user, root) {
    const state = snapshot(day, user, root);
    if (user || mail || root.mailLogin) return state;
    const members = demoMembers.filter(({ number, birthDate }) => root.members.some((member) =>
      member.number === number && member.birthDate === birthDate && member.role !== 'disabled' && member.roles[0] === 'member'));
    const availableStaff = staff.filter(({ number }) => !root.members.some((member) => member.number === number));
    state.demoLogins = [...members, ...availableStaff].map(({ number, birthDate, name, role = 'member' }) =>
      ({ number, birthDate, name, role }));
    return state;
  }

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
  // Transaction and permission checks use the canonical route name.
  app.enable('case sensitive routing');
  app.enable('strict routing');
  if (process.env.KYFF_PROXY === '1') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const sessions = new Map();
  const attempts = new Map();
  const passwordGrants = new Map();
  const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/', secure: !!mail || process.env.KYFF_SECURE_COOKIE === '1' };
  let deriving = 0;
  let sending;
  let closed = false;

  function flushMail() {
    if (!mail || closed || sending) return;
    sending = (async () => {
      const root = loadSeason(await store.read());
      const jobs = (root.mailQueue ?? []).filter((item) => !item.failed && (item.next ?? 0) <= Date.now()).slice(0, 20);
      for (const job of jobs) {
        if (closed) break;
        const latest = loadSeason(await store.read());
        const member = latest.members.find(({ number }) => number === job.number);
        const approval = member && openActivation(member);
        const destination = job.approval
          ? (approval?.id === job.approval && approval.approvedBy ? approval.email : null)
          : member?.account?.email;
        let failed = false;
        if (activeAccount(member) && destination === job.to) {
          try {
            await mail.send(job.to, job.subject, job.text, job.id);
          } catch {
            failed = true;
          }
        }
        await store.update({ path: '/mail-delivery' }, (data) => {
          const current = loadSeason(data);
          const item = current.mailQueue?.find(({ id }) => id === job.id);
          if (item && failed) {
            item.attempts += 1;
            item.failed = item.attempts >= 3;
            item.next = Date.now() + item.attempts * 60_000;
          } else if (item) {
            current.mailQueue = current.mailQueue.filter(({ id }) => id !== job.id);
          }
          return { root: current };
        });
        reading = undefined;
      }
    })().catch(() => console.error('E-Mail-Ausgang konnte nicht verarbeitet werden.')).finally(() => { sending = undefined; });
  }
  const mailTimer = mail && setInterval(flushMail, 30_000).unref();
  app.locals.close = async () => {
    closed = true;
    if (mailTimer) clearInterval(mailTimer);
    await sending;
    await store.close();
  };
  flushMail();

  function userFor(req, demo) {
    const token = authCookie(req, cookieName);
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
    return activeAccount(member) && member.roles.includes(session.role) &&
      (!mail || session.revision === member.account?.revision) ? { ...member, role: session.role } : null;
  }

  function revokeSessions(number) {
    codes.revoke(number);
    for (const [grant, value] of passwordGrants) if (value.number === number) passwordGrants.delete(grant);
    for (const [token, session] of sessions) if (session.number === number) sessions.delete(token);
  }

  function signIn(req, res, demo, root, member) {
    userFor(req, demo);
    sessions.delete(req.sessionToken);
    const token = randomUUID();
    const role = member.roles?.[0] ?? member.role ?? 'member';
    sessions.set(token, { number: member.number, role, revision: member.account?.revision, expires: Date.now() + sessionMs });
    res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionMs });
    if (mail) res.clearCookie(loginCookie, cookieOptions);
    res.json(snapshot(demo, { ...member, role }, root));
  }

  function throttle(req, res, action, limit = 12) {
    const now = Date.now();
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key);
    for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
    for (const [key, value] of passwordGrants) if (value.expires <= now) passwordGrants.delete(key);
    const key = `${action}:${req.ip}`;
    const attempt = attempts.get(key) ?? { count: 0, expires: now + 60_000 };
    if (attempt.count >= limit) res.set('Retry-After', String(Math.ceil((attempt.expires - now) / 1000)));
    requireRule(attempt.count < limit, 'Zu viele Anmeldeversuche. Bitte warte eine Minute.', 429);
    attempts.set(key, { ...attempt, count: attempt.count + 1 });
    return key;
  }

  function issueCode(req, res, identity, purpose, version) {
    const browser = authCookie(req, loginCookie) ?? randomUUID();
    res.cookie(loginCookie, browser, { ...cookieOptions, maxAge: codeMs });
    if (identity?.email) void codes.issue(identity, browser, purpose, version);
    res.json({ challenge: true });
  }

  function verifyCode(req, identity, purpose, version) {
    const browser = authCookie(req, loginCookie);
    const code = req.body?.code;
    requireRule(identity && browser && typeof code === 'string' && /^\d{6}$/.test(code) &&
      codes.verify(identity, browser, code, purpose, version),
    'Bitte prüfe den Code und verwende denselben Browser. Fordere bei Bedarf einen neuen Code an.', 401);
  }

  async function passwordWork(operation) {
    requireRule(deriving < 2, 'Gerade laufen mehrere Anmeldungen. Bitte versuche es gleich erneut.', 429);
    deriving += 1;
    try { return await operation(); } finally { deriving -= 1; }
  }

  function mutate(role, operation) {
    return async (req, res) => {
      const saved = await store.update(req, (data) => {
        let { root, demo } = load(req, data);
        const user = userFor(req, demo);
        requireRule(user && [role].flat().includes(user.role), 'Für diese Aktion fehlt die Berechtigung.', user ? 403 : 401);
         requireRule(!demo.archived || ['/archive', '/copy', '/reset', '/payment', '/club-payment', '/statement', '/members', '/membership', '/organization', '/member-division', '/access', '/device', '/invoice-sequence'].includes(req.path), 'Dieser Wettkampftag ist archiviert.', 409);
         requireRule(!demo.cancelled || !['/outage', '/review', '/withdraw', '/confirm-ready', '/release', '/club-report',
           '/config', '/rule-note', '/suggest'].includes(req.path), 'Dieser Wettkampftag wurde endgültig abgesagt.', 409);
        const dependent = dependentQualifications(demo, root, req.path);
        const previous = ['/result', '/control', '/move'].includes(req.path)
          ? demo.registrations[req.body.number]?.entries.find((e) => e.slotId === req.body.slotId) : null;
         const before = previous && { slot: previous.slotId, lane: previous.lane, targets: previous.targets, handedOver: previous.handedOver, series: previous.series,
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
        const qualificationChanges = updateDependentQualifications(dependent, root);
        demo.members = root.members;
        const entry = req.movedEntry ??
          demo.registrations[req.body?.number]?.entries?.find((e) => e.slotId === (req.body.nextSlot ?? req.body.slotId));
        root.audit.push({ at: new Date().toISOString(), event: demo.id, actor: user.number, role: user.role, action: req.path,
          championship: demo.series, before: before ?? undefined,
           days: req.path === '/selection' ? req.body.days.map((d) => d.id) : req.archivedDays,
          paperChecked: req.path === '/control' && user.role === 'range' && entry?.handedOver &&
            !entry.checked && req.body.paperChecked === true ? true : undefined,
          lineup: req.path === '/lineup' ? { previous: req.body.previous, selected: req.body.selected, reason: req.body.reason,
            verified: req.body.verified, ...(!req.body.previous.length && { team: req.body.team, category: req.body.category,
              district: req.body.team.startsWith('K') ? req.body.district.trim() : undefined }) } : undefined,
           reason: ['/result', '/publish', '/result-period', '/payment', '/invoice-sequence', '/qualification', '/preliminary-proof', '/lm-participation', '/king-setup'].includes(req.path) && isText(req.body.reason) ? req.body.reason.trim() : undefined,
           qualification: req.qualificationAudit,
           qualificationChanges: qualificationChanges.length ? qualificationChanges : undefined,
          sequence: req.path === '/invoice-sequence' ? { from: req.body.previous, to: req.body.next } : undefined,
           publication: req.publicationChange,
           planning: req.planningChange,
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
         const joint = req.publicationChange?.events?.length > 1;
         const event = req.path === '/selection' || joint
           ? { title: root.championships.find((c) => c.id === demo.series).name } : demo.config.event;
         const registrations = joint ? Object.fromEntries(resultDays(demo, root).flatMap((d) =>
           Object.entries(d.registrations).filter(([, r]) => r.status === 'released'))) : demo.registrations;
         let queued = queueNotice(root, mail, { ...demo, registrations, config: { ...demo.config, event }, members: root.members },
           req.path, user, req.body ?? {});
         for (const change of qualificationChanges) {
           const target = root.events.find((d) => d.id === change.event);
           const recipients = root.members.filter((m) => m.number === change.number || (m.club === change.club && m.roles.includes('club')));
           queued = queueNotice(root, mail, { ...target, members: recipients }, '/qualification-update', user, change) || queued;
         }
         if (req.planningRecipients?.length) {
           queued = queueNotice(root, mail, { ...demo, members: req.planningRecipients }, '/planning-update', user, req.planningChange) || queued;
         }
         const result = snapshot(demo, user, root);
         for (const day of root.events) delete day.members;
          return { result, root, demo, queued, pdf: req.path === '/announcement' ? Buffer.from(req.body.pdf, 'base64') : undefined };
      });
      reading = undefined;
       if (req.path === '/reset') for (const token of sessions.keys()) if (token !== req.sessionToken) sessions.delete(token);
      const changedAccounts = req.path === '/members' ? req.body.filter((m) => m.update).map((m) => m.number)
        : ['/access', '/membership'].includes(req.path) ? [req.body.number] : [];
       for (const number of changedAccounts) revokeSessions(number);
       if (saved.queued) flushMail();
       res.json(saved.result);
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
    res.json(sessionSnapshot(demo, userFor(req, demo), root));
  });
  app.get('/issue-reports', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    requireRule(userFor(req, demo)?.role === 'admin', 'Kein Zugriff auf die Fehlermeldungen.', 403);
    res.json({ reports: root.issueReports ?? [] });
  });
  app.post('/issue-reports', async (req, res) => {
    await store.update(req, (data) => {
      const { demo, root } = load(req, data);
      const user = userFor(req, demo);
      requireRule(user, 'Bitte melde dich erneut an.', 401);
      const { id, page, subject, description } = req.body ?? {};
      requireRule(typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) &&
        isText(page) && page.length <= 100 && isText(subject) && subject.length <= 120 &&
        typeof description === 'string' && description.trim() && description.length <= 3000,
      'Bitte gib einen Betreff und eine Beschreibung des Fehlers ein.');
      root.issueReports ??= [];
      const previous = root.issueReports.find((report) => report.id === id);
      requireRule(!previous || previous.actor === user.number, 'Bitte öffne das Meldeformular erneut.', 409);
      if (!previous) {
        const now = new Date();
        const recent = root.issueReports.filter((report) => report.actor === user.number &&
          Date.parse(report.at) > now.getTime() - 3_600_000).length;
        requireRule(recent < 10, 'Du hast in der letzten Stunde bereits zehn Fehler gemeldet.', 429);
        root.issueReports.unshift({
          id, at: now.toISOString(), subject: subject.trim(), description: description.trim(), page: page.trim(),
          actor: user.number, role: user.role, day: demo.config.event.title, date: demo.config.event.date,
        });
      }
      delete demo.members;
      return { root };
    });
    reading = undefined;
    res.json({ received: true });
  });
  app.patch('/issue-reports', async (req, res) => {
    const saved = await store.update(req, (data) => {
      const { demo, root } = load(req, data);
      requireRule(userFor(req, demo)?.role === 'admin', 'Kein Zugriff auf die Fehlermeldungen.', 403);
      const report = root.issueReports?.find(({ id }) => id === req.body?.id);
      requireRule(report, 'Fehlermeldung nicht gefunden.', 404);
      report.resolvedAt ??= new Date().toISOString();
      delete demo.members;
      return { root, report };
    });
    reading = undefined;
    res.json({ report: saved.report });
  });
  app.get('/proxy-disciplines', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    const user = userFor(req, demo);
    const member = demo.members.find((m) => m.number === req.query.number);
    requireRule(member && (user?.role === 'state' || user?.role === 'club' && member.club === user.club), 'Fremder Verein.', 403);
    const disciplines = demo.config.disciplines.filter((d) => {
      const category = classFor(demo, member, d);
      return category && activeAccount(member) && qualification(demo, member, d, category, root).passed;
    }).map((d) => d.id);
    res.json(disciplines);
  });
  app.post('/members/preview', async (req, res) => {
    const { demo } = load(req, await store.read());
    requireRule(userFor(req, demo)?.role === 'admin', 'Für diese Aktion fehlt die Berechtigung.', 403);
    addMembers(demo, req.body, organizers);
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
    if (kind === 'credit') {
      const invoice = demo.registrations[req.query.number]?.invoice;
      requireRule((user.role !== 'member' || user.number === req.query.number) &&
        (req.query.credit ? invoice?.credits?.some((credit) => credit.number === req.query.credit) : invoice?.cancelled),
      'Kein Korrekturbeleg.', 404);
    }
    pdf(res, demo, user, kind, req.query);
  });

  app.post('/login', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    const { number, birthDate, code } = req.body ?? {};
    const key = throttle(req, res, code == null ? 'anmeldebeginn' : 'anmeldecode');
    const account = mail ? (mail.admin.number === number ? mail.admin : null)
      : demo.members.find((entry) => entry.number === number) ?? organizers.find((entry) => entry.number === number);
    const member = activeAccount(account) && account.birthDate === birthDate ? account : null;
    if (mail && code == null) return issueCode(req, res, member);
    if (mail) verifyCode(req, member);
    else requireRule(member, 'Mitgliedsnummer und Geburtsdatum passen nicht zusammen.', 401);
    if (!mail) attempts.delete(key);
    signIn(req, res, demo, root, member);
  });

  function memberByEmail(root, email) {
    return email ? root.members.find((member) => activeAccount(member) && member.account?.email === email) : undefined;
  }

  function emailInUse(root, email, number) {
    return emailAddress(mail.admin.email) === email || root.members.some((member) => member.number !== number && member.account?.email === email);
  }

  function activationMember(root, body, email) {
    if (!email || emailInUse(root, email, body.number)) return null;
    const member = root.members.find(({ number }) => number === body.number);
    if (!activeAccount(member) || member.account || member.birthDate !== body.birthDate) return null;
    return !needsMailCode(member) || emailAddress(member.email) === email ? member : null;
  }

  function mayActivate(member, email) {
    const request = openActivation(member);
    return emailAddress(member.email) === email || (request?.email === email && !!request.approvedBy);
  }

  app.post(['/account/activate', '/account/recover'], async (req, res) => {
    requireRule(mail, 'Konten sind nur im Mailbetrieb verfügbar.', 404);
    const activation = req.path.endsWith('/activate');
    const { code } = req.body ?? {};
    const email = emailAddress(req.body?.email);
    throttle(req, res, code == null ? 'kontocode-anfordern' : 'kontocode-pruefen');
    requireRule(email, 'Bitte gib eine gültige E-Mail-Adresse ein.');
    const root = loadSeason(await store.read());
    const member = activation ? activationMember(root, req.body, email) : memberByEmail(root, email);
    const identity = member && { number: member.number, email };
    const purpose = activation ? 'Registrierungscode' : 'Code zum Zurücksetzen des Passworts';
    const version = member && accountVersion(member);
    if (code == null) return issueCode(req, res, identity, purpose, version);
    verifyCode(req, identity, purpose, version);
    if (activation && !mayActivate(member, email)) {
      await store.update(req, (data) => {
        const current = loadSeason(data);
        const candidate = activationMember(current, req.body, email);
        requireRule(candidate && accountVersion(candidate) === version, 'Bitte starte die Kontoaktivierung erneut.', 409);
        if (openActivation(candidate)?.email !== email) {
          candidate.activation = { id: randomUUID(), email, club: candidate.club, profileVersion: candidate.profileVersion ?? 0,
            expires: Date.now() + approvalMs };
        }
        return { root: current };
      });
      reading = undefined;
      return res.json({ challenge: true, approvalPending: true });
    }
    const previousGrant = authCookie(req, passwordCookie);
    passwordGrants.delete(previousGrant);
    const token = randomUUID();
    passwordGrants.set(token, { number: member.number, email, version, activation, expires: Date.now() + codeMs });
    res.cookie(passwordCookie, token, { ...cookieOptions, maxAge: codeMs });
    res.json({ challenge: true, setPassword: true });
  });

  app.post('/account/password', async (req, res) => {
    requireRule(mail, 'Konten sind nur im Mailbetrieb verfügbar.', 404);
    throttle(req, res, 'passwort-setzen');
    const token = authCookie(req, passwordCookie);
    const grant = passwordGrants.get(token);
    requireRule(grant, 'Die Freigabe ist abgelaufen. Bitte fordere einen neuen Code an.', 401);
    requireRule(validPassword(req.body?.password), 'Das Passwort muss zwischen 15 und 128 Zeichen lang sein.');
    const password = await passwordWork(() => makePassword(req.body.password));
    await store.update(req, (data) => {
      const root = loadSeason(data);
      const member = root.members.find(({ number }) => number === grant.number);
      requireRule(passwordGrants.get(token) === grant && grant.expires > Date.now() && activeAccount(member) &&
        accountVersion(member) === grant.version && (grant.activation
          ? !member.account && mayActivate(member, grant.email) && !emailInUse(root, grant.email, member.number)
          : member.account?.email === grant.email), 'Die Freigabe ist nicht mehr gültig. Bitte starte erneut.', 409);
      member.account = { email: grant.email, ...password, revision: randomUUID() };
      delete member.activation;
      return { root };
    });
    reading = undefined;
    revokeSessions(grant.number);
    res.clearCookie(passwordCookie, cookieOptions);
    res.clearCookie(loginCookie, cookieOptions);
    res.json({ challenge: true, passwordSaved: true });
  });

  app.post('/account/sign-in', async (req, res) => {
    requireRule(mail, 'Konten sind nur im Mailbetrieb verfügbar.', 404);
    const { email: input, password, code } = req.body ?? {};
    throttle(req, res, code == null ? 'passwort-anmelden' : 'aufgabencode');
    const email = emailAddress(input);
    const { demo, root } = load(req, await store.read());
    const member = memberByEmail(root, email);
    const purpose = 'Anmeldecode für deine Aufgabe';
    if (code != null) {
      verifyCode(req, member && { number: member.number, email }, purpose, member && accountVersion(member));
      return signIn(req, res, demo, root, member);
    }
    requireRule(typeof password === 'string' && password.length <= 128 &&
      await passwordWork(() => matchesPassword(password, member?.account)),
    'E-Mail-Adresse oder Passwort stimmt nicht.', 401);
    const current = load(req, await store.read());
    const account = memberByEmail(current.root, email);
    requireRule(account?.number === member.number && accountVersion(account) === accountVersion(member),
      'Das Konto hat sich geändert. Bitte melde dich erneut an.', 409);
    if (needsMailCode(account)) return issueCode(req, res, { number: account.number, email }, purpose, accountVersion(account));
    signIn(req, res, current.demo, current.root, account);
  });

  app.post(['/account/approval', '/mail/retry'], async (req, res) => {
    requireRule(mail, 'Konten sind nur im Mailbetrieb verfügbar.', 404);
    const saved = await store.update(req, (data) => {
      const { demo, root } = load(req, data);
      const user = userFor(req, demo);
      const retry = req.path === '/mail/retry';
      requireRule(user && (user.role === 'admin' || (!retry && user.role === 'club')), 'Keine Berechtigung.', user ? 403 : 401);
      if (retry) {
        const job = root.mailQueue?.find(({ id }) => id === req.body?.id);
        requireRule(job?.failed, 'Diese E-Mail steht nicht zur Wiederholung bereit.', 409);
        Object.assign(job, { attempts: 0, failed: false, next: 0 });
      } else {
        const member = root.members.find(({ number }) => number === req.body?.number);
        const request = member && openActivation(member);
        requireRule(member && (user.role === 'admin' || (member.club === user.club && !needsMailCode(member))),
          'Diese Aktivierung gehört nicht zu deinen Aufgaben.', 403);
        requireRule(request && request.id === req.body.id && !request.approvedBy &&
          ['approve', 'reject'].includes(req.body.action), 'Bitte lade die Aktivierungen erneut.', 409);
        if (req.body.action === 'approve') {
          requireRule(!emailInUse(root, request.email, member.number), 'Die Adresse gehört bereits zu einem anderen Portal-Konto.', 409);
          request.approvedBy = user.number;
          request.expires = Date.now() + approvalMs;
          queueMail(root, mail, member, 'Wettkampfportal · Konto freigegeben',
            'Deine E-Mail-Adresse wurde freigegeben. Öffne „Konto aktivieren“ erneut, fordere einen neuen Code an und setze dein Passwort.', request);
        } else {
          delete member.activation;
        }
        root.audit.push({ at: new Date().toISOString(), event: demo.id, actor: user.number, role: user.role,
          action: '/account/approval', subject: member.number, decision: req.body.action });
        root.audit = root.audit.slice(-2000);
      }
      const result = snapshot(demo, user, root);
      delete demo.members;
      return { root, result };
    });
    reading = undefined;
    flushMail();
    res.json(saved.result);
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
    res.clearCookie(cookieName, cookieOptions);
    if (mail) {
      passwordGrants.delete(authCookie(req, passwordCookie));
      res.clearCookie(loginCookie, cookieOptions);
      res.clearCookie(passwordCookie, cookieOptions);
    }
    res.json(sessionSnapshot(demo, null, root));
  });

  app.put('/registration', mutate('member', (day, user, body, root) => {
    saveRegistration(day, user, body, root);
    if (body.status === 'submitted') removeBookedWishes(day, user.number, root);
  }));
  app.put('/selection', mutate('member', (day, user, body, root) => {
    saveSelection(day, user, body, root);
    if (body.status === 'submitted') removeBookedWishes(day, user.number, root);
  }));
  app.post('/withdraw', mutate('member', (day, user, body, root) => {
    const reg = day.registrations[user.number];
    requireRule(body.version === undefined || body.version === (reg?.version ?? 0),
      'Deine Meldung wurde inzwischen geändert. Bitte prüfe alle Starts erneut.', 409);
    requireRule(['confirmed', 'submitted'].includes(reg?.status) && !registrationUpcoming(day.config.event) &&
      !registrationExpired(day.config.event), 'Rücknahme nicht möglich.', 409);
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
    removeBookedWishes(day, member.number, root);
  }));
  app.post('/waitlist', mutate(['member', 'admin', 'state'], (day, user, body, root, req) => {
    const queue = day.waitlist ?? [];
    const { action, discipline, id } = body;
    const wish = queue.find((item) => item.id === id);
    requireRule(!day.cancelled && !root.events.some((item) => item.series === day.series && item.publication === 'final'),
      'Dieser Wettkampftag ist abgeschlossen.', 409);
    if (action === 'join') {
      requireRule(user.role === 'member' && !day.unpublished && day.outages?.every((item) => item.range) !== false &&
        !registrationUpcoming(day.config.event) && !registrationExpired(day.config.event) && typeof body.teamRequested === 'boolean' &&
        typeof body.weapon === 'string' && /^[a-zA-Z0-9-]{0,24}$/.test(body.weapon),
      'Eine Vormerkung ist derzeit nicht möglich.', 409);
      requireRule(!root.events.some((item) => item.series === day.series &&
        item.waitlist?.some((entry) => entry.number === user.number && entry.discipline === discipline)) &&
        !championshipStarts(day, root).some((row) => row.member.number === user.number && row.discipline.id === discipline),
      'Diese Disziplin ist bereits gemeldet oder vorgemerkt.', 409);
      const request = { id: randomUUID(), number: user.number, discipline, weapon: weaponKey(body.weapon),
        teamRequested: body.teamRequested, at: new Date().toISOString() };
      const options = waitingOptions(day, root, request);
      requireRule(options && (!options.length || queue.some((item) => item.discipline === discipline)),
        'Bitte einen freien Start buchen oder Klasse und Qualifikation prüfen.', 409);
      day.waitlist = [...queue, request];
      return;
    }
    requireRule(wish && (user.role !== 'member' || wish.number === user.number), 'Dieser Wartelisteneintrag ist nicht verfügbar.', 404);
    if (action === 'assign') {
      requireRule(user.role !== 'member' && queue.find((item) => item.discipline === wish.discipline) === wish,
        'Bitte den ersten Wartelisteneintrag dieser Disziplin bearbeiten.', 409);
      const [option] = waitingOptions(day, root, wish) ?? [];
      requireRule(option && option.nextSlot === body.nextSlot && option.lane === body.lane,
        'Der freie Platz hat sich geändert. Bitte erneut prüfen.', 409);
      const member = root.members.find(({ number }) => number === wish.number);
      const reg = day.registrations[wish.number] ?? emptyRegistration;
      requireRule(reg.status !== 'draft' || !reg.entries.length,
        'Das Mitglied muss zuerst seinen Meldeentwurf einreichen oder leeren.', 409);
      const entry = { slotId: option.nextSlot, lane: option.lane, weapon: wish.weapon, teamRequested: wish.teamRequested };
      const append = reg.status !== 'draft';
      saveRegistration(day, member, { entries: append ? [entry] : [...reg.entries, entry], status: 'submitted' }, root, true, append);
      removeBookedWishes(day, wish.number, root);
    } else {
      requireRule(action === 'remove' && (user.role === 'member' || isText(body.reason)), 'Bitte die Entfernung begründen.');
      day.waitlist = queue.filter((item) => item !== wish);
    }
    req.planningChange = { kind: action === 'assign' ? 'wait-assigned' : 'wait-removed', wish: wish.id, number: wish.number,
      reason: isText(body.reason) ? body.reason.trim() : undefined };
    if (user.role !== 'member') req.planningRecipients = planRecipients(day, root,
      [{ number: wish.number, reg: day.registrations[wish.number] ?? emptyRegistration }]);
  }));
  app.post('/waitlist/options', async (req, res) => {
    const { demo: day, root } = load(req, await readTogether());
    requireRule(['admin', 'state'].includes(userFor(req, day)?.role), 'Für diese Aktion fehlt die Berechtigung.', 403);
    const wish = day.waitlist?.find(({ id }) => id === req.body.id);
    requireRule(wish && day.waitlist.find((item) => item.discipline === wish.discipline) === wish,
      'Bitte die Warteliste erneut öffnen.', 409);
    res.json({ option: waitingOptions(day, root, wish)?.[0] ?? null });
  });
  app.post('/outage', mutate(['admin', 'state'], (day, user, body, root, req) => {
    const { id, scope, range, lane, start, end, reason, affected } = body;
    requireRule(!root.events.some((d) => d.series === day.series && d.publication === 'final'),
      'Die Meisterschaft ist bereits abgeschlossen.', 409);
    requireRule(isText(reason), 'Bitte einen Grund angeben.');
    const active = day.outages ?? [];
    let outage = active.find((item) => item.id === id);
    if (id !== undefined) {
      requireRule(outage, 'Dieser Ausfall ist nicht mehr aktiv.', 409);
    } else {
      requireRule(['day', 'range'].includes(scope), 'Bitte Wettkampftag oder Standbereich wählen.');
      outage = { id: randomUUID(), at: new Date().toISOString(), reason: reason.trim() };
      if (scope === 'range') {
        const areas = typeof range === 'string' ? day.config.disciplines.filter((d) => rangeKey(d.range) === rangeKey(range)) : [];
        requireRule(areas.length && (lane === null || areas.some((d) => hasLane(d, lane))) &&
          isInteger(start, 0, 1439) && isInteger(end, start + 1, 1440),
        'Bitte Standbereich, Standnummer und Zeit prüfen.');
        Object.assign(outage, { range: areas[0].range, lane, start, end });
        requireRule(!competingPlan(day, root, outage),
        'Dieser Stand wird zeitgleich von einem anderen Wettkampftag genutzt. Bitte beide Pläne gemeinsam klären.', 409);
      }
      requireRule(!active.some((item) => !item.range || (item.range === outage.range && item.lane === outage.lane &&
        item.start === outage.start && item.end === outage.end)), 'Diese Sperrung besteht bereits.', 409);
    }
    const starts = affectedStarts(day, [outage]);
    const versions = starts.map(({ entry }) => `${entry.startNumber}:${entry.revision ?? 0}`).sort();
    requireRule(Array.isArray(affected) && isDeepStrictEqual(versions, [...affected].sort()),
      'Die betroffenen Starts haben sich geändert. Bitte die Liste erneut prüfen.', 409);
    requireRule(id || starts.every(({ entry }) => canMoveStart(entry)),
      'Mindestens ein betroffener Start ist bereits in Bearbeitung oder abgeschlossen. Bitte den Ausfall zeitlich eingrenzen.', 409);
    day.outages = id ? active.filter((item) => item !== outage) : [...active, outage];
    req.planningChange = { kind: id ? 'reopen' : 'outage', outage: outage.id, range: outage.range, lane: outage.lane,
      start: outage.start, end: outage.end, reason: reason.trim(), starts: starts.map(({ entry }) => entry.startNumber) };
    req.planningRecipients = planRecipients(day, root, starts);
  }));
  app.post('/cancel-day', mutate(['admin', 'state'], (day, user, { id, reason, affected }, root, req) => {
    const outage = day.outages?.find((item) => item.id === id && !item.range);
    requireRule(outage && !day.cancelled && !day.publication && isText(reason) &&
      !root.events.some((item) => item.series === day.series && item.publication === 'final'),
    'Bitte erst den ganzen Tag sperren und den Grund der endgültigen Absage dokumentieren.', 409);
    const remaining = affectedStarts(day);
    const versions = remaining.map(({ entry }) => `${entry.startNumber}:${entry.revision ?? 0}`).sort();
    requireRule(Array.isArray(affected) && isDeepStrictEqual(versions, [...affected].sort()) &&
      remaining.every(({ entry }) => canMoveStart(entry)), 'Die betroffenen Starts haben sich geändert. Bitte erneut prüfen.', 409);
    const displaced = teams(championshipStarts(day, root))
      .filter((group) => group.some((row) => row.day.id === day.id))
      .flatMap((group) => group.filter((row) => row.day.id !== day.id));
    requireRule(displaced.every((row) => {
      const check = qualification(row.day, row.member, row.discipline, row.category, root);
      return check.passed && !check.teamOnly;
    }), 'Eine betroffene Mannschaft enthält nur als Mannschaft qualifizierte Starts. Bitte zuerst die Startberechtigung klären.', 409);
    for (const { entry, registration } of displaced) {
      delete entry.team;
      delete entry.teamClass;
      delete entry.district;
      entry.teamRequested = false;
      registration.version = (registration.version ?? 0) + 1;
    }
    const refunds = new Map();
    for (const { number, entry } of remaining) {
      const origin = entry.invoiceEvent ? root.events.find((item) => item.id === entry.invoiceEvent) : day;
      const registration = origin.registrations[number];
      const invoice = registration?.invoice;
      if (!invoice || invoice.cancelled) continue;
      const line = invoiceLines(registration, origin.config).find(({ startNumber }) => startNumber === entry.startNumber);
      if (!line?.fee) continue;
      if (!refunds.has(invoice)) refunds.set(invoice, []);
      refunds.get(invoice).push(line);
    }
    for (const [invoice, lines] of refunds) {
      invoice.credits ??= [];
      invoice.credits.push({ number: `GS-${invoice.number}-${invoice.credits.length + 1}`, date: today(),
        reason: reason.trim(), lines, amount: lines.reduce((sum, line) => sum + line.fee, 0) });
    }
    day.cancelled = { at: new Date().toISOString(), by: user.number, reason: reason.trim() };
    req.planningRecipients = planRecipients(day, root, [...remaining, ...(day.waitlist ?? []).map(({ number }) => ({ number, reg: emptyRegistration })),
      ...displaced.map((row) => ({ number: row.member.number, reg: row.registration }))]);
    day.waitlist = [];
    req.planningChange = { kind: 'cancel', outage: id, reason: day.cancelled.reason, starts: remaining.map(({ entry }) => entry.startNumber),
      affectedTeams: displaced.map(({ startNumber }) => startNumber), credits: [...refunds.keys()].map((invoice) => invoice.credits.at(-1).number) };
  }));
  app.post('/replacement', async (req, res) => {
    const { demo: day, root } = load(req, await readTogether());
    requireRule(['admin', 'state'].includes(userFor(req, day)?.role), 'Für diese Aktion fehlt die Berechtigung.', 403);
    const { startNumber } = req.body ?? {};
    const start = affectedStarts(day).find(({ entry }) => entry.startNumber === startNumber);
    requireRule(start && !day.archived && !day.publication && canMoveStart(start.entry) &&
      !root.events.some((target) => target.series === day.series && target.publication === 'final'),
    'Dieser Start kann nicht umgeplant werden.', 409);
    const { number, reg, entry } = start;
    const { slot: previous, discipline } = resolveEntry(entry, day.config);
    const targets = [day, ...root.events.filter((item) => item !== day && item.series === day.series)
      .sort((a, b) => a.config.event.date.localeCompare(b.config.event.date))];
    const options = targets.flatMap((target) => {
      const problem = replacementCheck(day, target, root, number, reg, entry);
      if (!problem) return [];
      const next = target.config.disciplines.find(({ id }) => id === discipline.id);
      const { date, place } = target.config.event;
      return freeOptions(target, next, problem, target === day ? 6 : 3, previous.minutes)
        .map((option) => ({ ...option, targetEvent: target.id, targetVersion: target.configVersion ?? 0, date, place }));
    });
    res.json({ revision: entry.revision ?? 0, options });
  });
  app.post('/move', mutate(['admin', 'state'], (day, user, body, root, req) => {
    const reg = day.registrations[body.number];
    const entry = reg?.entries.find((item) => item.slotId === body.slotId);
    const target = body.targetEvent === undefined ? day : root.events.find((item) => item.id === body.targetEvent);
    const next = target?.config.slots.find((item) => item.id === body.nextSlot);
    requireRule(canMoveStart(entry) && reg.status !== 'draft' && next && next.disciplineId === resolveEntry(entry, day.config).discipline.id &&
      !day.publication && !day.cancelled && !root.events.some((item) => item.series === day.series && item.publication === 'final'),
    'Dieser Start kann nicht verschoben werden.', 409);
    requireRule((body.startNumber === undefined || body.startNumber === entry.startNumber) &&
      (body.targetVersion === undefined || body.targetVersion === (target.configVersion ?? 0)) &&
      ((target === day && body.revision === undefined) || body.revision === (entry.revision ?? 0)),
      'Dieser Start wurde inzwischen geändert. Bitte den Startplan neu öffnen.', 409);
    requireRule(target !== day || next.id !== entry.slotId || body.lane !== entry.lane, 'Bitte einen anderen Durchgang oder Stand wählen.');
    const check = replacementCheck(day, target, root, body.number, reg, entry);
    requireRule(check, 'Termin, Meldestatus, Klasse, Programm oder Qualifikation passen am Ersatztermin nicht.', 409);
    const problem = check(next, body.lane);
    requireRule(!problem, problem, 409);
    const position = (date, place, minutes, lane) => `${formatDate(date)} · ${place} · ${formatTime(minutes)} Uhr · Stand ${lane}`;
    const previous = resolveEntry(entry, day.config).slot;
    req.planningChange = { kind: 'move', starts: [entry.startNumber], from: day.id, to: target.id, number: body.number,
      previous: position(day.config.event.date, day.config.event.place, previous.minutes, entry.lane),
      next: position(target.config.event.date, target.config.event.place, next.minutes, body.lane) };
    req.planningRecipients = planRecipients(day, root, [{ number: body.number, reg }]);
    if (target !== day) {
      if (reg.invoice && !entry.invoiceEvent) {
        reg.invoice.lines = invoiceLines(reg, day.config);
        entry.invoiceEvent = day.id;
      }
      const current = target.registrations[body.number];
      target.source ??= day.source;
      target.registrations[body.number] = {
        ...current, identity: current?.identity ?? reg.identity, status: reg.status,
        version: (current?.version ?? 0) + 1, entries: [...(current?.entries ?? []), entry],
      };
      reg.entries = reg.entries.filter((item) => item !== entry);
      if (!reg.entries.length && !reg.invoice) reg.status = 'draft';
      req.movedEntry = entry;
    }
    Object.assign(entry, { slotId: next.id, lane: body.lane, cardVersion: (entry.cardVersion ?? 1) + 1 });
    reg.version = (reg.version ?? 0) + 1;
    entry.revision = (entry.revision ?? 0) + 1;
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
  app.post('/club-report', mutate('club', (day, user, { contact, version, counts }, root, req) => {
    const report = clubReports(day, root, user.club ?? '')[0];
    requireRule(report && day.publication !== 'final' && isText(contact?.name) &&
      typeof contact.phone === 'string' && /^[+\d][\d ()/-]{4,39}$/.test(contact.phone.trim()) &&
      validEmail(contact.email), 'Bitte Rückkontakt und aktive Meldungen prüfen.');
    requireRule(version === report.version && Array.isArray(counts) && counts.length === report.disciplines.length &&
      report.disciplines.every(({ id, roster, starts, shared }) =>
        counts.some((item) => item?.id === id && item.roster === roster && isInteger(item.count, shared, starts))),
    'Die Starts oder Angaben haben sich geändert. Bitte die tatsächliche Anzahl erneut prüfen.', 409);
    day.clubReports ??= [];
    day.clubReports = day.clubReports.filter((item) => item.club !== user.club);
    day.clubReports.push({ club: user.club, version: version + 1,
      contact: { name: contact.name.trim(), phone: contact.phone.trim(), email: contact.email.trim() },
      counts: counts.map(({ id, roster, count }) => ({ id, roster, count })),
    });
    req.qualificationAudit = { club: user.club, counts: counts.map(({ id, count }) => ({ id, count })) };
  }));
  app.post('/king-setup', mutate('admin', (day, user, { enabled, reason }, root) => {
    const setup = root.kingShooting?.[day.series];
    requireRule(portalChampionship(day, root) && typeof enabled === 'boolean' && isText(reason) && !setup?.members?.length &&
      !root.events.some((d) => d.series === day.series && (d.publication === 'final' || d.archived)),
    'Bitte Ausschreibung und offene Meisterschaft prüfen. Vorhandene Wünsche verhindern eine nachträgliche Änderung.', 409);
    root.kingShooting ??= {};
    root.kingShooting[day.series] = { enabled, reason: reason.trim(), by: user.number, at: new Date().toISOString(), members: [] };
  }));
  app.post('/king-interest', mutate(['member', 'club'], (day, user, { number, requested }, root) => {
    const member = user.role === 'member' ? user : root.members.find((m) => m.number === number && m.club === user.club);
    requireRule(member && typeof requested === 'boolean' && kingInterest(day, user, root)?.open &&
      root.events.some((d) => d.series === day.series && !d.unpublished && !d.archived && !d.cancelled &&
        d.registrations[member.number]?.entries.length && (user.role === 'member' || d.registrations[member.number].status !== 'draft') &&
        (user.role === 'member' || !d.registrations[member.number].identity || d.registrations[member.number].identity.club === user.club)),
    'Der Wunsch ist nur bei einer gespeicherten Meldung und offener Frist möglich.', 409);
    const selection = new Set(root.kingShooting[day.series].members);
    if (requested) selection.add(member.number);
    else selection.delete(member.number);
    root.kingShooting[day.series].members = [...selection];
  }));
  app.post('/suggest', mutate('club', (day, user, body, root) => {
    const groups = new Map();
    for (const row of championshipStarts(day, root)) {
      if (row.member.club !== user.club) continue;
      const key = JSON.stringify([row.discipline.id, row.category]);
      if (!groups.has(key)) groups.set(key, { used: new Set(), waiting: [] });
      const group = groups.get(key);
      if (row.team) group.used.add(row.team);
      else if (!row.day.archived && row.teamRequested && row.registration.status === 'submitted') group.waiting.push(row);
    }
    let assigned = 0;
    for (const { used, waiting } of groups.values()) {
      for (let n = 1; waiting.length >= 3 && n <= 20; n++) {
        if (used.has(`M${n}`)) continue;
        for (const { entry, registration } of waiting.splice(0, 3)) {
          entry.team = `M${n}`;
          registration.version = (registration.version ?? 0) + 1;
        }
        assigned++;
      }
    }
    requireRule(assigned, 'Keine drei offenen Mannschaftswünsche in derselben Disziplin und Klasse gefunden.');
  }));
  app.post('/release', mutate('state', (demo, user, body, root) => {
    const registrations = Object.values(demo.registrations);
    requireRule(!demo.waitlist?.length, 'Bitte zuerst die Warteliste bearbeiten.', 409);
    requireRule(!affectedStarts(demo).length, 'Vor der Freigabe müssen alle vom Ausfall betroffenen Starts geklärt werden.', 409);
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
    const lock = configurationLock(demo);
    requireRule(!lock, lock, 409);
    validateConfig(config);
    requireRule(!anotherPlanOutage(demo, root, config), 'Der neue Plan überschneidet sich mit einem aktiven Ausfall am gleichen Ort.', 409);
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
    checkQualificationDates(demo, root);
    for (const list of Object.values(demo.exceptions ?? {})) {
      for (const [id, exception] of Object.entries(list)) {
        const discipline = config.disciplines.find((d) => d.id === id);
        if (!discipline || (exception.category && !discipline.classes.some((c) => c.name === exception.category))) delete list[id];
      }
    }
  }));
  app.post('/members', mutate('admin', (demo, user, members) => addMembers(demo, members, organizers)));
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
    requireRule(!root.events.some((d) => !d.cancelled && ['submitted', 'confirmed'].includes(d.registrations[number]?.status)),
      'Vor einem Wechsel oder Austritt bitte laufende Meldungen zurücknehmen oder den Startplan freigeben.', 409);
    requireRule(!root.events.some((d) => d.waitlist?.some((wish) => wish.number === number)),
      'Vor einem Wechsel oder Austritt bitte die Vormerkungen auf der Warteliste klären.', 409);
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
      requireRule(!root.events.some((d) => d.registrations[number]?.entries.length || d.registrations[number]?.invoice),
        'Konten mit Starts oder Rechnungen können nur gesperrt werden.');
      requireRule(!root.events.some((d) => d.waitlist?.some((wish) => wish.number === number)),
        'Bitte vor dem Löschen die Vormerkungen auf der Warteliste klären.', 409);
      for (const day of root.events) {
        delete day.registrations[number];
        if (day.exceptions) delete day.exceptions[number];
      }
      for (const policy of Object.values(root.lmParticipation ?? {})) {
        if (policy.proofs) delete policy.proofs[number];
      }
      for (const setup of Object.values(root.kingShooting ?? {})) {
        if (setup.members) setup.members = setup.members.filter((value) => value !== number);
      }
      if (root.mailQueue) root.mailQueue = root.mailQueue.filter((job) => job.number !== number);
      root.members.splice(root.members.indexOf(member), 1);
      return;
    }
    requireRule(typeof email === 'string' && (!email || validEmail(email)), 'Ungültige E-Mail-Adresse.');
    requireRule(!member.membership?.at(-1)?.until || role === 'disabled', 'Für dieses Mitglied zuerst einen Wiedereintritt erfassen.');
    requireRule(Array.isArray(roles) && roles[0] === role && new Set(roles).size === roles.length &&
      (role === 'disabled' ? roles.length === 1 : roles.every((r) => ['member', 'club', 'state', 'admin', 'scorer', 'control', 'range', 'cashier'].includes(r))), 'Bitte gültige Aufgaben wählen.');
    requireRule(!mail || ['disabled', 'member'].includes(role) && roles.length === 1 ||
      (email && (!member.account || member.account.email === emailAddress(email))),
    'Für Organisationsaufgaben bitte die vertrauenswürdige E-Mail-Adresse hinterlegen. Bei aktivierten Konten muss sie mit der Konto-Adresse übereinstimmen.', 409);
    Object.assign(member, { role, roles, email, profileVersion: (member.profileVersion ?? 0) + 1 });
  }));
  app.patch('/member-division', mutate('admin', (demo, user, { number, division } = {}, root) => {
    const member = demo.members.find((entry) => entry.number === number);
    requireRule(member && ['', 'w', 'm', 'd'].includes(division), 'Ungültige Zuordnung.');
    requireRule(!root.events.some((day) => day.registrations[number]?.entries.length || day.waitlist?.some((wish) => wish.number === number)),
      'Die Wertungsgruppe kann bei vorhandenen Starts oder Vormerkungen nicht geändert werden.', 409);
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
  app.post('/archive', mutate('admin', (day, user, body, root, req) => {
    if (body.scope === 'championship') {
      const days = root.events.filter((item) => item.series === day.series);
      requireRule(days.every(archiveReady), 'Die Meisterschaft enthält noch offene Wettkampftage oder Entwürfe.', 409);
      const pending = days.filter((item) => !item.archived);
      for (const item of pending) checkArchive({ ...item, members: root.members }, root);
      for (const item of pending) item.archived = true;
      req.archivedDays = pending.map((item) => item.id);
      return;
    }
    checkArchive(day, root);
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
  app.get('/template', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    requireRule(['state', 'admin'].includes(userFor(req, demo)?.role), 'Kein Zugriff.', 403);
    const template = templateFor(root, demo.series);
    res.json({
      template,
      dates: awardDates(root, demo),
      locked: demo.archived || root.events.some((d) => d.series === demo.series && d.publication === 'final'),
    });
  });
  app.post('/template/preview', async (req, res) => {
    const { demo, root } = load(req, await readTogether());
    requireRule(['state', 'admin'].includes(userFor(req, demo)?.role), 'Kein Zugriff.', 403);
    const template = checkedAwardTemplate(req.body?.template);
    requireRule(template, 'Bitte prüfe Texte, Positionen und Bilder der Urkundenvorlage.');
    awardPreviewPdf(res, root, demo, template, req.body?.team === true);
  });
  app.post('/template', mutate(['state', 'admin'], (day, user, body, root) => {
    requireRule(!root.events.some((d) => d.series === day.series && d.publication === 'final'), 'Meisterschaft bereits abgeschlossen.', 409);
    const previous = templateFor(root, day.series);
    const revision = previous.revision ?? 0;
    requireRule(body?.revision === undefined || body.revision === revision,
      'Die Urkundenvorlage wurde inzwischen geändert. Öffne den Editor erneut, um die gespeicherte Fassung zu laden.', 409);
    const template = checkedAwardTemplate({
      heading: previous.heading, frame: previous.frame, tower: previous.tower,
      layout: previous.layout, elements: previous.elements, background: previous.background, ...body,
    });
    requireRule(template, 'Bitte prüfe Texte, Positionen und Bilder der Urkundenvorlage.');
    root.templates ??= {};
    root.templates[day.series] = { ...template, revision: revision + 1 };
  }));
  app.post('/lm-participation', mutate('admin', (day, user, { required, reason }, root) => {
    requireRule(isLand(day, root) && typeof required === 'boolean' && isText(reason) &&
      !root.events.some((d) => d.series === day.series && Object.values(d.registrations).some((reg) => reg.entries.length)),
    'Die Nachweispflicht für die LM kann nur vor der ersten gespeicherten Meldung mit Fundstelle festgelegt werden.', 409);
    root.lmParticipation ??= {};
    root.lmParticipation[day.series] = { ...root.lmParticipation[day.series], required, reason: reason.trim(),
      by: user.number, at: new Date().toISOString() };
  }));
  app.post('/preliminary-proof', mutate('admin', (day, user, { number, revision, publicationRevision, approved, reason }, root, req) => {
    requireRule(federalQualification(day, root) && typeof approved === 'boolean' && isText(reason) &&
      !root.events.some((d) => d.series === day.series && (d.publication === 'final' || d.archived)),
    'Freigabe nur für eine offene BM mit LM-Quelle. Bitte Beschluss und Fundstelle angeben.', 409);
    const result = preliminaryRows(day, root).find(({ row }) => row.startNumber === number);
    requireRule(result && revision === (result.row.revision ?? 0) && publicationRevision === (result.day.publicationRevision ?? 0),
      'Das vorläufige Einzelergebnis hat sich geändert. Bitte neu prüfen.', 409);
    const source = qualificationSource(day, root);
    for (const target of root.events.filter((d) => d.series === day.series)) target.source = source.id;
    root.preliminaryProofs ??= {};
    const proofs = root.preliminaryProofs[day.series] ??= {};
    const proof = { event: result.day.id, revision, publicationRevision, reason: reason.trim(), by: user.number, at: new Date().toISOString() };
    if (approved) proofs[number] = proof;
    else delete proofs[number];
    req.qualificationAudit = { number, approved, ...proof };
  }));
  app.post('/qualification', mutate('admin', (day, user, body, root, req) => {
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
    const { number, disciplineId, score, approved, category, reason, participation } = body;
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
    if (participation !== undefined) {
      const { date, route, authority } = participation ?? {};
      const days = root.events.filter((d) => d.series === day.series);
      const firstDate = firstCompetitionDate(day, root);
      requireRule(isLand(day, root) && isDate(date) && date < firstDate && date <= today() &&
        date.slice(0, 4) === firstDate.slice(0, 4) && ['regular', 'authorized'].includes(route) && isText(authority) &&
        !days.some((d) => d.registrations[number]?.entries.some((e) => resolveEntry(e, d.config).discipline.id === disciplineId)),
      'Vorwettkampf vor der LM derselben Saison, bestätigende Stelle und vorhandene Meldungen prüfen.');
      const affiliation = person.membership?.find((m) => (!m.from || m.from <= date) && (!m.until || date < m.until));
      const club = root.organizations.find((org) => org.kind === 'club' && (affiliation?.organization
        ? org.id === affiliation.organization : org.name === (affiliation?.club ?? (!person.membership?.length && person.club))));
      const parent = root.organizations.find((org) => org.id === club?.parent);
      requireRule(club && ['district', 'land'].includes(parent?.kind), 'Am Vorwettkampftag fehlt eine passende Kameradschaftszugehörigkeit.');
      root.lmParticipation ??= {};
      const policy = root.lmParticipation[day.series] ??= {};
      policy.proofs ??= {};
      policy.proofs[number] ??= {};
      policy.proofs[number][disciplineId] = {
        date, route, authority: authority.trim(), club: club.name, organizer: parent.kind === 'district' ? parent.name : club.name,
        level: parent.kind === 'district' ? 'Kreismeisterschaft' : 'Kreisfreie Vereinsmeisterschaft', score, approved: approved === true,
        reason: reason.trim(), program, by: user.number, at: new Date().toISOString(),
      };
      req.qualificationAudit = { number, disciplineId, date, route, organizer: policy.proofs[number][disciplineId].organizer };
    }
    day.exceptions ??= {};
    day.exceptions[number] ??= {};
    day.exceptions[number][disciplineId] = { score, approved: approved === true, category, reason, program };
  }));
  app.post('/control', mutate(['control', 'range'], (day, user, body) => {
    const reg = day.registrations[body.number];
    const entry = reg?.entries.find((item) => item.slotId === body.slotId);
    requireRule(entry && !reserved(entry) && reg.status === 'released' && day.publication !== 'final' && !entry.series?.length && !entry.scoringStarted &&
      (body.revision ?? 0) === (entry.revision ?? 0), 'Dieser Start wurde bereits bearbeitet. Bitte neu prüfen.', 409);
    requireRule(!startOutage(entry, day), 'Dieser Start ist wegen eines Ausfalls gesperrt.', 409);
    requireRule((user.role !== 'range' && body.present !== true) || !(entry.cardVersion > 1) ||
      body.cardVersion === entry.cardVersion, 'Bitte die Kartenversion der aktuellen Startkarte prüfen.', 409);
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
        requireRule(!startOutage(entry, demo), 'Dieser Start ist wegen eines Ausfalls gesperrt.', 409);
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
    requireRule(!startOutage(entry, day), 'Dieser Start ist wegen eines Ausfalls gesperrt.', 409);
    requireRule(body.revision === (entry.revision ?? 0), 'Dieser Start wurde inzwischen geändert. Bitte die neuen Angaben prüfen.', 409);
    requireRule(entry.startNumber === body.startNumber && reserved(entry) && entry.lease.owner === ownerKey(req),
      'Keine gültige Reservierung. Bitte die Karte erneut reservieren.', 409);
    const { targets, present, checked, absent, shots, decision = '' } = body;
    requireRule(absent === true || !(entry.cardVersion > 1) ||
      body.cardVersion === entry.cardVersion, 'Bitte die Kartenversion der aktuellen Startkarte prüfen.', 409);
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
      const check = closingReview(day, root, days, board(day, days), teamIssue);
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
      requireRule(balance(reg, day.config).billed > 0 || !invoice.credits?.length, 'Die Rechnung ist bereits vollständig gutgeschrieben.', 409);
      invoice.cancelled = { reason, date: today(), number: `ST-${invoice.number}`, actor: user.number };
    } else if (status === 'open' || status === 'refund') {
      requireRule(isText(reason), 'Bitte die Korrektur oder Rückzahlung begründen.');
      requireRule(status !== 'refund' || amount === undefined || amount === refund, 'Der Erstattungsbetrag hat sich geändert.', 409);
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
