import { kyffhaeuserTemplates } from './kyffhaeuser-rules.js';

const lg = kyffhaeuserTemplates.find(({ id }) => id === 'lg');
const lp = kyffhaeuserTemplates.find(({ id }) => id === 'lp');

export const initialConfig = {
  event: { title: 'Bundesmeisterschaft Gütersloh 2026', place: 'Gütersloh', date: '2026-09-05' },
  issuer: {
    name: 'Wettkampforganisation Musterverein', street: 'Musterweg 1', postalCode: '33330',
    city: 'Gütersloh', taxId: 'DEMO', paymentDays: 14, iban: '', bic: '', vatRate: null,
    taxNote: 'Steuerliche Behandlung vor Echtbetrieb festlegen.',
  },
  disciplines: [
    { ...lg, fee: 600, duration: 45, range: 'Luftdruck 10 m', capacity: 10 },
    { ...lp, fee: 500, duration: 45, range: 'Luftdruck 10 m', capacity: 10 },
  ],
  slots: [
    { id: 'lg-0900', disciplineId: 'lg', minutes: 540, occupied: [2, 5, 8] },
    { id: 'lg-1000', disciplineId: 'lg', minutes: 600, occupied: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    { id: 'lg-1100', disciplineId: 'lg', minutes: 660, occupied: [1, 2] },
    { id: 'lp-0900', disciplineId: 'lp', minutes: 540, occupied: [] },
    { id: 'lp-1000', disciplineId: 'lp', minutes: 600, occupied: [] },
    { id: 'lp-1100', disciplineId: 'lp', minutes: 660, occupied: [] },
  ],
};

const demoMember = {
  number: '1001', birthDate: '1980-01-01', division: 'w', name: 'Alex Demoperson', club: 'Muster-Kameradschaft',
  street: 'Beispielstraße 12', postalCode: '33330', city: 'Gütersloh',
};
export const emptyRegistration = { status: 'draft', entries: [] };
export const initialDemo = {
  config: initialConfig,
  members: [demoMember, { ...demoMember, number: '1002', birthDate: '1970-01-01', division: 'm', name: 'Kim Beispiel', club: 'Beispiel-Schützenverein' }],
  registrations: {},
};

export const statusLabels = {
  draft: 'Noch nicht gemeldet',
  submitted: 'Vorläufig reserviert',
  confirmed: 'Vom Verein bestätigt',
  released: 'Startplan freigegeben',
};

export function classAgeBounds(rule, year) {
  if (!rule.birthYears) return { min: rule.min, max: rule.max };
  const { from, to } = rule.birthYears;
  return { min: to == null ? 0 : year - to, max: from == null ? null : year - from };
}

export function classAgeLabel(rule) {
  if (rule.birthYears) {
    const { from, to } = rule.birthYears;
    if (from == null) return `Geburtsjahr bis ${to}`;
    if (to == null) return `Geburtsjahr ab ${from}`;
    return `Geburtsjahr ${from === to ? from : `${from}–${to}`}`;
  }
  return rule.max == null ? `ab ${rule.min} Jahren` : `${rule.min}–${rule.max} Jahre`;
}

export function eligibleClass(discipline, eventDate, { birthDate, division }) {
  const year = Number(eventDate.slice(0, 4));
  const age = year - Number(birthDate.slice(0, 4));
  const birthdayAge = age - Number(eventDate.slice(5) < birthDate.slice(5));
  const matches = discipline.classes?.filter((rule) => {
    const { min, max } = classAgeBounds(rule, year);
    return !rule.manual && age >= min && (max == null || age <= max) &&
      (!rule.division || rule.division === 'offen' || rule.division === division) &&
      (rule.minAgeOnDate == null || birthdayAge >= rule.minAgeOnDate);
  });
  return matches?.length === 1 ? matches[0].name : null;
}

export function durationFor(discipline, category) {
  if (category) return discipline.classes?.find((rule) => rule.name === category)?.duration ??
    discipline.classDurations?.[category] ?? discipline.duration;
  return Math.max(discipline.duration, ...Object.values(discipline.classDurations ?? {}),
    ...(discipline.classes ?? []).map((rule) => rule.duration ?? 0));
}

export function resolveEntry(entry, config) {
  const slot = config.slots.find(({ id }) => id === entry.slotId);
  const discipline = config.disciplines.find(({ id }) => id === slot.disciplineId);
  return { ...entry, slot, discipline: { ...discipline, fee: entry.fee ?? discipline.fee,
    duration: durationFor(discipline, entry.category) } };
}

function overlaps(first, second) {
  return first.slot.minutes < second.slot.minutes + second.discipline.duration
    && second.slot.minutes < first.slot.minutes + first.discipline.duration;
}

export const rangeKey = (name) => name.trim().toLowerCase();
export function hasLane({ firstLane = 1, capacity }, lane) {
  return Number.isInteger(lane) && lane >= firstLane && lane < firstLane + capacity;
}

export function outageMatches(outage, { slot, discipline, lane }) {
  return !outage.range || (rangeKey(outage.range) === rangeKey(discipline.range) &&
    (outage.lane == null || outage.lane === lane) &&
    slot.minutes < outage.end && outage.start < slot.minutes + discipline.duration);
}

export function startOutage(entry, { config, outages = [] }) {
  return outages.length ? outages.find((outage) => outageMatches(outage, resolveEntry(entry, config))) : undefined;
}

export function occupiedLanes(slot, { config, registrations, occupiedBySlot, external = [], outages = [], eligibleClasses }, memberNumber, category = eligibleClasses?.[slot.disciplineId]) {
  const target = resolveEntry({ slotId: slot.id, category }, config);
  const occupied = new Set(occupiedBySlot?.[slot.id]);
  for (const other of external) {
    if (other.range && rangeKey(other.range) === rangeKey(target.discipline.range) &&
      hasLane(target.discipline, other.lane) && other.minutes < slot.minutes + target.discipline.duration &&
      slot.minutes < other.minutes + other.duration) occupied.add(other.lane);
  }
  for (const block of config.blocks ?? []) {
    if (rangeKey(block.range) !== rangeKey(target.discipline.range) || block.end <= slot.minutes ||
      block.start >= slot.minutes + target.discipline.duration) continue;
    for (let i = 0; i < target.discipline.capacity; i += 1) {
      const lane = (target.discipline.firstLane ?? 1) + i;
      if (!block.lane || block.lane === lane) occupied.add(lane);
    }
  }
  for (let i = 0; outages.length && i < target.discipline.capacity; i++) {
    const lane = (target.discipline.firstLane ?? 1) + i;
    if (outages.some((outage) => outageMatches(outage, { ...target, lane }))) occupied.add(lane);
  }
  const blocks = (entry) => rangeKey(entry.discipline.range) === rangeKey(target.discipline.range) && overlaps(entry, target);
  if (!occupiedBySlot) {
    for (const other of config.slots) {
      if (!other.occupied.length) continue;
      if (blocks(resolveEntry({ slotId: other.id }, config))) other.occupied.forEach((lane) => occupied.add(lane));
    }
  }
  for (const [number, registration] of Object.entries(registrations)) {
    if (registration.status === 'draft' && number !== memberNumber) continue;
    for (const entry of registration.entries.map((entry) => resolveEntry(entry, config))) {
      if (blocks(entry)) occupied.add(entry.lane);
    }
  }
  return occupied;
}

export const weaponKey = (code) => code.trim().toUpperCase();

export const controlTime = (slot, event) => slot.minutes - (event.controlLead ?? 30);

export function startTiming({ slot, discipline }, event) {
  const { place, buffer, controlLead, travel, routes } = event;
  return { minutes: slot.minutes, duration: discipline.duration, range: discipline.range, place, buffer, controlLead, travel, routes };
}

export const routeEndpoint = (place = '', range = '') => JSON.stringify([rangeKey(place), rangeKey(range)]);
export function routeKey(route) {
  return JSON.stringify([routeEndpoint(route.fromPlace, route.fromRange), routeEndpoint(route.toPlace, route.toRange)].sort());
}

export function startConflicts(first, second) {
  const [before, after] = first.minutes <= second.minutes ? [first, second] : [second, first];
  const differentArea = ['range', 'place'].some((key) =>
    before[key] && after[key] && rangeKey(before[key]) !== rangeKey(after[key]));
  let travel = 0;
  if (differentArea) {
    const key = routeKey({ fromPlace: before.place, fromRange: before.range, toPlace: after.place, toRange: after.range });
    const routes = [...(before.routes ?? []), ...(after.routes ?? [])].filter((route) => routeKey(route) === key);
    travel = routes.length ? Math.max(...routes.map(({ minutes }) => minutes)) : Math.max(before.travel ?? 0, after.travel ?? 0);
  }
  const gap = after.minutes - (after.controlLead ?? 0) - before.minutes - before.duration;
  return {
    own: gap < travel,
    weapon: gap < travel + Math.max(before.buffer ?? 0, after.buffer ?? 0),
  };
}

export function timeConflict(slot, entries, { config, weaponBookings = [], external = [], eligibleClasses }, weapon = '', category = eligibleClasses?.[slot.disciplineId]) {
  const timing = (entry) => startTiming(resolveEntry(entry, config), config.event);
  const target = timing({ slotId: slot.id, category });
  if (entries.some((entry) => startConflicts(target, timing(entry)).own)) return 'Eigener Start, Kontrolle oder Wegezeit';
  const code = weaponKey(weapon);
  for (const other of external) {
    const conflict = startConflicts(target, other);
    if (other.own && conflict.own) return 'Eigener Start, Kontrolle oder Wegezeit';
    if (code && other.weapon === code && conflict.weapon) return `Waffe ${code} belegt`;
  }
  if (code && [...entries, ...weaponBookings].some((entry) => entry.weapon === code && startConflicts(target, timing(entry)).weapon)) {
    return `Waffe ${code} belegt`;
  }
  return '';
}

export function bookingError(slot, lane, entries, demo, memberNumber, weapon, category = demo.eligibleClasses?.[slot?.disciplineId]) {
  const { config } = demo;
  if (!slot) return 'Bitte wähle eine Startzeit.';
  const target = resolveEntry({ slotId: slot.id }, config);
  if (!hasLane(target.discipline, lane)) return 'Bitte wähle einen Stand.';
  if (startOutage({ slotId: slot.id, lane, category }, demo)) return `Stand ${lane} ist für diesen Durchgang gesperrt.`;
  const resolved = entries.map((entry) => resolveEntry(entry, config));
  if (resolved.some(({ discipline }) => discipline.id === slot.disciplineId)) return 'Diese Disziplin ist bereits in deiner Meldung.';
  const conflict = timeConflict(slot, entries, demo, weapon, category);
  if (conflict) return `${formatTime(slot.minutes)} Uhr: ${conflict}. Bitte wähle eine andere Startzeit.`;
  return occupiedLanes(slot, demo, memberNumber, category).has(lane) ? `Stand ${lane} ist bereits belegt.` : '';
}

export function submissionError(entries, demo) {
  for (const entry of entries) {
    const slot = demo.config.slots.find(({ id }) => id === entry.slotId);
    const error = bookingError(slot, entry.lane, entries.filter((other) => other !== entry), demo, undefined, entry.weapon, entry.category);
    if (error) return error;
  }
  return entries.length ? '' : 'Bitte wähle mindestens einen Start.';
}

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const formatFee = (cents) => euros.format(cents / 100);
export const totalFee = (entries, config) =>
  entries.reduce((sum, entry) => sum + resolveEntry(entry, config).discipline.fee, 0);

export function formatTime(minutes) {
  const time = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
}

export function parseTime(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function formatDate(date) {
  return date ? date.split('-').reverse().join('.') : '–';
}

export function registrationPeriod({ reportFrom, reportUntil }) {
  if (reportFrom && reportUntil) return `Anmeldung vom ${formatDate(reportFrom)} bis ${formatDate(reportUntil)}`;
  if (reportFrom) return `Anmeldung ab ${formatDate(reportFrom)}`;
  if (reportUntil) return `Anmeldung bis ${formatDate(reportUntil)}`;
  return '';
}

export function registrationStartError({ reportFrom, reportUntil, reviewUntil, date }) {
  if (reportFrom && (reportFrom > date || (reportUntil && reportFrom > reportUntil) || (reviewUntil && reportFrom > reviewUntil))) {
    return 'Der Anmeldebeginn darf nicht nach dem Meldeschluss, der Vereinsprüffrist oder dem Wettkampftag liegen.';
  }
  return '';
}

const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' });
export const berlinDate = () => berlin.format(new Date());

export function releasePlan(demo, nextNumber) {
  const issued = berlinDate();
  const due = new Date(`${issued}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + demo.config.issuer.paymentDays);
  const registrations = { ...demo.registrations };
  let sequence = Object.values(registrations).filter(({ invoice }) => invoice).length;
  for (const [number, registration] of Object.entries(registrations)) {
    if (registration.status !== 'confirmed') continue;
    sequence += 1;
    registrations[number] = {
      ...registration,
      status: 'released',
      invoice: {
        number: `DEMO-${issued.slice(0, 4)}-${String(nextNumber ? nextNumber() : sequence).padStart(4, '0')}`,
        date: issued,
        due: due.toISOString().slice(0, 10),
      },
    };
  }
  return { ...demo, registrations };
}
