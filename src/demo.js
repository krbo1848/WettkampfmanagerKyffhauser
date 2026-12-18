export const initialConfig = {
  event: { title: 'Bundesmeisterschaft Gütersloh 2026', place: 'Gütersloh', date: '2026-09-19' },
  issuer: {
    name: 'Wettkampforganisation Musterverein', street: 'Musterweg 1', postalCode: '33330',
    city: 'Gütersloh', taxId: 'DEMO', paymentDays: 14, iban: '', bic: '',
    taxNote: 'Steuerliche Behandlung vor Echtbetrieb festlegen.',
  },
  disciplines: [
    { id: 'lg', name: 'Luftgewehr', category: 'Demo-Klasse I', fee: 600, duration: 45, range: 'Standbereich A', capacity: 10 },
    { id: 'lp', name: 'Luftpistole', category: 'Demo-Klasse I', fee: 500, duration: 45, range: 'Standbereich B', capacity: 4 },
  ],
  slots: [
    { id: 'lg-0900', disciplineId: 'lg', minutes: 540, occupied: [2, 5, 8] },
    { id: 'lg-1000', disciplineId: 'lg', minutes: 600, occupied: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    { id: 'lg-1100', disciplineId: 'lg', minutes: 660, occupied: [1, 2] },
    { id: 'lp-0930', disciplineId: 'lp', minutes: 570, occupied: [1, 2] },
    { id: 'lp-1030', disciplineId: 'lp', minutes: 630, occupied: [1, 2, 3] },
    { id: 'lp-1130', disciplineId: 'lp', minutes: 690, occupied: [] },
  ],
};

const demoMember = {
  number: '1001', birthDate: '1980-01-01', name: 'Alex Demoperson', club: 'Muster-Kameradschaft',
  street: 'Beispielstraße 12', postalCode: '33330', city: 'Gütersloh',
};
export const emptyRegistration = { status: 'draft', entries: [] };
export const initialDemo = {
  config: initialConfig,
  members: [demoMember, { ...demoMember, number: '1002', name: 'Kim Beispiel', club: 'Beispiel-Schützenverein' }],
  registrations: {},
};

const storageKey = 'kyffhaeuser-wettkampf:demo:v2';
export const statusLabels = {
  draft: 'Noch nicht gemeldet',
  submitted: 'Vorläufig reserviert',
  confirmed: 'Vom Verein bestätigt',
  released: 'Startplan freigegeben',
};

export function loadDemo() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return JSON.parse(saved);
    const previous = JSON.parse(localStorage.getItem('kyffhaeuser-wettkampf:demo:v1'));
    if (!previous?.entries.length) return initialDemo;
    const occupiedCounts = [7, 10, 2, 2, 3, 0];
    const config = {
      ...initialConfig,
      slots: initialConfig.slots.map((slot, index) => ({
        ...slot, occupied: Array.from({ length: occupiedCounts[index] }, (_, lane) => lane + 1),
      })),
    };
    const registration = {
      ...previous,
      entries: previous.entries.map((entry) => ({
        ...entry,
        lane: config.slots.find(({ id }) => id === entry.slotId).occupied.length + 1,
      })),
    };
    const migrated = { ...initialDemo, config, registrations: { [demoMember.number]: registration } };
    return previous.status === 'released'
      ? releasePlan({ ...migrated, registrations: { [demoMember.number]: { ...registration, status: 'confirmed' } } })
      : migrated;
  } catch {
    return initialDemo;
  }
}

export function saveDemo(demo) {
  localStorage.setItem(storageKey, JSON.stringify(demo));
}

export function resolveEntry(entry, config) {
  const slot = config.slots.find(({ id }) => id === entry.slotId);
  const discipline = config.disciplines.find(({ id }) => id === slot.disciplineId);
  return { ...entry, slot, discipline };
}

function overlaps(first, second) {
  return first.slot.minutes < second.slot.minutes + second.discipline.duration
    && second.slot.minutes < first.slot.minutes + first.discipline.duration;
}

export function occupiedLanes(slot, { config, registrations }, memberNumber) {
  const target = resolveEntry({ slotId: slot.id }, config);
  const occupied = new Set(slot.occupied);
  for (const [number, registration] of Object.entries(registrations)) {
    if (registration.status === 'draft' && number !== memberNumber) continue;
    for (const entry of registration.entries.map((entry) => resolveEntry(entry, config))) {
      if (entry.discipline.range === target.discipline.range && overlaps(entry, target)) occupied.add(entry.lane);
    }
  }
  return occupied;
}

export function bookingError(slot, lane, entries, demo, memberNumber) {
  const { config } = demo;
  if (!slot) return 'Bitte wähle eine Startzeit.';
  const target = resolveEntry({ slotId: slot.id }, config);
  if (!Number.isInteger(lane) || lane < 1 || lane > target.discipline.capacity) return 'Bitte wähle einen Stand.';
  const resolved = entries.map((entry) => resolveEntry(entry, config));
  if (resolved.some(({ discipline }) => discipline.id === slot.disciplineId)) return 'Diese Disziplin ist bereits in deiner Meldung.';
  if (resolved.some((entry) => overlaps(entry, target))) return 'Die Startzeit überschneidet sich mit einem deiner Starts.';
  return occupiedLanes(slot, demo, memberNumber).has(lane) ? `Stand ${lane} ist bereits belegt.` : '';
}

export function submissionError(entries, demo) {
  for (const entry of entries) {
    const slot = demo.config.slots.find(({ id }) => id === entry.slotId);
    const error = bookingError(slot, entry.lane, entries.filter((other) => other !== entry), demo, undefined);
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

export function releasePlan(demo) {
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
        number: `DEMO-${issued.getFullYear()}-${String(sequence).padStart(4, '0')}`,
        date: localDate(issued),
        due: localDate(due),
      },
    };
  }
  return { ...demo, registrations };
}
