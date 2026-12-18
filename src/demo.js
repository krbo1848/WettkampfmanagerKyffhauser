export const demoMember = {
  name: 'Alex Demoperson',
  club: 'Muster-Kameradschaft',
};

export const disciplines = [
  { id: 'lg', name: 'Luftgewehr', category: 'Demo-Klasse I', fee: 600, duration: 45, range: 'Stand A', capacity: 10 },
  { id: 'lp', name: 'Luftpistole', category: 'Demo-Klasse I', fee: 500, duration: 45, range: 'Stand B', capacity: 4 },
];

export const slots = [
  { id: 'lg-0900', disciplineId: 'lg', minutes: 540, occupied: 7 },
  { id: 'lg-1000', disciplineId: 'lg', minutes: 600, occupied: 10 },
  { id: 'lg-1100', disciplineId: 'lg', minutes: 660, occupied: 2 },
  { id: 'lp-0930', disciplineId: 'lp', minutes: 570, occupied: 2 },
  { id: 'lp-1030', disciplineId: 'lp', minutes: 630, occupied: 3 },
  { id: 'lp-1130', disciplineId: 'lp', minutes: 690, occupied: 0 },
];

const storageKey = 'kyffhaeuser-wettkampf:demo:v1';
export const initialDemo = { status: 'draft', entries: [] };
export const statusLabels = {
  draft: 'Noch nicht gemeldet',
  submitted: 'Vorläufig reserviert',
  confirmed: 'Vom Verein bestätigt',
  released: 'Startplan freigegeben',
};

export function loadDemo() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? initialDemo;
  } catch {
    return initialDemo;
  }
}

export function saveDemo(demo) {
  localStorage.setItem(storageKey, JSON.stringify(demo));
}

export function resolveEntry(entry) {
  const slot = slots.find(({ id }) => id === entry.slotId);
  const discipline = disciplines.find(({ id }) => id === slot.disciplineId);
  return { ...entry, slot, discipline };
}

export function available(slot, entries) {
  const { discipline } = resolveEntry({ slotId: slot.id });
  return discipline.capacity - slot.occupied - Number(entries.some(({ slotId }) => slotId === slot.id));
}

export function bookingError(slot, entries) {
  if (!slot) return 'Bitte wähle eine Startzeit.';
  if (entries.some((entry) => resolveEntry(entry).discipline.id === slot.disciplineId)) {
    return 'Diese Disziplin ist bereits in deiner Meldung.';
  }
  if (available(slot, entries) <= 0) return 'Dieser Durchgang ist ausgebucht.';
  const { discipline } = resolveEntry({ slotId: slot.id });
  const overlaps = entries.map(resolveEntry).some((entry) =>
    slot.minutes < entry.slot.minutes + entry.discipline.duration
    && entry.slot.minutes < slot.minutes + discipline.duration
  );
  return overlaps ? 'Die Startzeit überschneidet sich mit einem deiner Starts.' : '';
}

const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const formatFee = (cents) => euros.format(cents / 100);
export const totalFee = (entries) =>
  entries.map(resolveEntry).reduce((sum, { discipline }) => sum + discipline.fee, 0);

export function formatTime(minutes) {
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
  return `${hours}:${String(minutes % 60).padStart(2, '0')}`;
}
