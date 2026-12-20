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

export function eligibleClass(discipline, eventDate, { birthDate, division }) {
  const age = Number(eventDate.slice(0, 4)) - Number(birthDate.slice(0, 4));
  const birthdayAge = age - Number(eventDate.slice(5) < birthDate.slice(5));
  const matches = discipline.classes?.filter((rule) =>
    !rule.manual && age >= rule.min && (rule.max == null || age <= rule.max) &&
    (!rule.division || rule.division === 'offen' || rule.division === division) &&
    (rule.minAgeOnDate == null || birthdayAge >= rule.minAgeOnDate)
  );
  return matches?.length === 1 ? matches[0].name : null;
}

export function resolveEntry(entry, config) {
  const slot = config.slots.find(({ id }) => id === entry.slotId);
  const discipline = config.disciplines.find(({ id }) => id === slot.disciplineId);
  return { ...entry, slot, discipline: entry.fee == null ? discipline : { ...discipline, fee: entry.fee } };
}

function overlaps(first, second) {
  return first.slot.minutes < second.slot.minutes + second.discipline.duration
    && second.slot.minutes < first.slot.minutes + first.discipline.duration;
}

export const rangeKey = (name) => name.trim().toLowerCase();
export function hasLane({ firstLane = 1, capacity }, lane) {
  return Number.isInteger(lane) && lane >= firstLane && lane < firstLane + capacity;
}

export function occupiedLanes(slot, { config, registrations, occupiedBySlot, external = [] }, memberNumber) {
  const target = resolveEntry({ slotId: slot.id }, config);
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
  const blocks = (entry) => rangeKey(entry.discipline.range) === rangeKey(target.discipline.range) && overlaps(entry, target);
  if (!occupiedBySlot) {
    for (const other of config.slots) {
      if (!other.occupied.length) continue;
      const discipline = config.disciplines.find(({ id }) => id === other.disciplineId);
      if (blocks({ slot: other, discipline })) other.occupied.forEach((lane) => occupied.add(lane));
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
  const { place, buffer, controlLead, travel } = event;
  return { minutes: slot.minutes, duration: discipline.duration, range: discipline.range, place, buffer, controlLead, travel };
}

export function startConflicts(first, second) {
  const [before, after] = first.minutes <= second.minutes ? [first, second] : [second, first];
  const differentArea = ['range', 'place'].some((key) =>
    before[key] && after[key] && rangeKey(before[key]) !== rangeKey(after[key]));
  const travel = differentArea ? Math.max(before.travel ?? 0, after.travel ?? 0) : 0;
  const gap = after.minutes - (after.controlLead ?? 0) - before.minutes - before.duration;
  return {
    own: gap < travel,
    weapon: gap < travel + Math.max(before.buffer ?? 0, after.buffer ?? 0),
  };
}

export function timeConflict(slot, entries, { config, weaponBookings = [], external = [] }, weapon = '') {
  const timing = (entry) => startTiming(resolveEntry(entry, config), config.event);
  const target = timing({ slotId: slot.id });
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

export function bookingError(slot, lane, entries, demo, memberNumber, weapon) {
  const { config } = demo;
  if (!slot) return 'Bitte wähle eine Startzeit.';
  const target = resolveEntry({ slotId: slot.id }, config);
  if (!hasLane(target.discipline, lane)) return 'Bitte wähle einen Stand.';
  const resolved = entries.map((entry) => resolveEntry(entry, config));
  if (resolved.some(({ discipline }) => discipline.id === slot.disciplineId)) return 'Diese Disziplin ist bereits in deiner Meldung.';
  const conflict = timeConflict(slot, entries, demo, weapon);
  if (conflict) return `${formatTime(slot.minutes)} Uhr: ${conflict}. Bitte wähle eine andere Startzeit.`;
  return occupiedLanes(slot, demo, memberNumber).has(lane) ? `Stand ${lane} ist bereits belegt.` : '';
}

export function submissionError(entries, demo) {
  for (const entry of entries) {
    const slot = demo.config.slots.find(({ id }) => id === entry.slotId);
    const error = bookingError(slot, entry.lane, entries.filter((other) => other !== entry), demo, undefined, entry.weapon);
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

function localDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function releasePlan(demo, nextNumber) {
  const issued = new Date();
  const due = new Date(issued);
  due.setDate(due.getDate() + demo.config.issuer.paymentDays);
  const registrations = { ...demo.registrations };
  let sequence = Object.values(registrations).filter(({ invoice }) => invoice).length;
  for (const [number, registration] of Object.entries(registrations)) {
    if (registration.status !== 'confirmed') continue;
    sequence += 1;
    registrations[number] = {
      ...registration,
      status: 'released',
      invoice: {
        number: `DEMO-${issued.getFullYear()}-${String(nextNumber ? nextNumber() : sequence).padStart(4, '0')}`,
        date: localDate(issued),
        due: localDate(due),
      },
    };
  }
  return { ...demo, registrations };
}
