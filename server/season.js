import { eligibleClass, initialDemo, parseTime, resolveEntry, startConflicts, startTiming } from '../src/demo.js';
import { kyffhaeuserTemplates } from '../src/kyffhaeuser-rules.js';
import { standplans } from '../src/standplans.js';
import { siegenDemo } from './siegen.js';
import { programFor, validScore } from '../src/scoring.js';

const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' });
export const today = () => berlin.format(new Date());
export const expired = (date) => Boolean(date && date < today());

function guetersloh(date, level) {
  const day = date.split('-').reverse().join('.');
  const plans = standplans.filter(({ label }) => label.includes(day));
  const config = structuredClone(initialDemo.config);
  config.event = { title: `${level} Gütersloh 2026`, place: 'Brunnenstraße 71, Gütersloh', date };
  config.disciplines = [];
  config.slots = [];
  for (const id of ['lg', 'lp', 'lga', 'lpa', 'lipu', 'kk', 'kka', 'em', 'sp-kk', 'sp-gk', 'fp', 'gk-k1a', 'gk-k2a']) {
    const air = id.startsWith('l');
    const plan = plans.find(({ label }) => label.endsWith(air ? 'LG' : 'KK/GK'));
    const template = kyffhaeuserTemplates.find((rule) => rule.id === id);
    config.disciplines.push({
      ...template, range: air ? 'Luftdruck' : 'KK/GK', capacity: plan.count,
      duration: air ? 45 : 40, fee: id === 'lipu' ? 500 : air ? 900 : 1000,
      classes: template.classes.map((rule) => rule.name.startsWith('Schüler') ? { ...rule, fee: 500 } : rule),
    });
    for (const time of plan.times) {
      config.slots.push({ id: `${id}-${time.replace(':', '')}`, disciplineId: id, minutes: parseTime(time), occupied: [] });
    }
  }
  return config;
}

export function newSeason(seed, full) {
  const { members, ...day } = seed;
  const events = [{ ...day, id: 'main' }];
  if (full) {
    events[0].series = 'bm-2026';
    const july = siegenDemo().config;
    july.event = { ...july.event, title: 'Landesmeisterschaft Siegen 2026', date: '2026-07-04' };
    events.push({ id: 'lm-siegen', series: 'lm-2026', config: july, registrations: {} });
    const example = events[1];
    members.push({ ...members[0], number: '1006', name: 'Sam Beispiel', birthDate: '1996-01-01' });
    for (const [i, number] of ['1003', '1004', '1006'].entries()) {
      const cat = eligibleClass(july.disciplines[0], july.event.date, members.find((m) => m.number === number));
      example.registrations[number] = {
        status: 'released', invoice: { number: `DEMO-2026-000${i + 1}`, date: '2026-06-15', due: '2026-06-29' },
        entries: [{ slotId: 'gk-l2-0900', lane: i + 1, category: cat, teamRequested: true, team: 'M1',
          fee: 1400, present: true, checked: true, targets: `${i * 2 + 1}–${i * 2 + 2}`,
          series: [[90, 94], [90, 93], [92, 96]][i] }],
      };
    }
    example.publication = 'preliminary';
    for (const date of ['2026-06-27', '2026-06-28', '2026-09-05', '2026-09-06']) {
      const lm = date.startsWith('2026-06');
      events.push({ id: date, series: lm ? 'lm-2026' : 'bm-2026', registrations: {},
        config: guetersloh(date, lm ? 'Landesmeisterschaft' : 'Bundesmeisterschaft') });
    }
  }
  return { members, events, audit: [], sequence: full ? 3 : 0 };
}

export function prepareSeason(data) {
  const root = data.events ? data : newSeason(data, false);
  for (const member of root.members) member.roles ??= [member.role ?? 'member'];
  root.organizations ??= [{ id: 'bund', kind: 'bund', name: 'Kyffhäuserbund' }];
  root.championships ??= [];
  root.startSequence ??= 0;
  const used = new Set();
  const people = new Map(root.members.map((m) => [m.number, m]));
  for (const day of root.events) {
    for (const [number, reg] of Object.entries(day.registrations)) {
      if (reg.status === 'released' && !reg.identity && people.has(number)) {
        const { name, club } = people.get(number);
        reg.identity = { name, club };
      }
      if (reg.invoice && !reg.invoice.recipient && people.has(number)) {
        const { street, postalCode, city } = people.get(number);
        reg.invoice.recipient = { street, postalCode, city };
      }
      for (const { startNumber } of reg.entries) {
        if (startNumber == null) continue;
        if (!/^\d{6,}$/.test(startNumber) || !Number.isSafeInteger(Number(startNumber)) || used.has(startNumber))
          throw new Error('Doppelte oder ungültige Startnummer im Datenbestand.');
        used.add(startNumber);
        root.startSequence = Math.max(root.startSequence, Number(startNumber));
      }
    }
  }
  for (const day of root.events) {
    day.series ??= day.id;
    for (const d of day.config.disciplines) {
      if (d.program) continue;
      const template = kyffhaeuserTemplates.find((t) => t.id === d.id);
      d.program = template ? { ...template.program } : { version: 'Altbestand', mode: 'whole', blocks: 3, size: 10 };
      for (const c of d.classes) {
        const rule = template?.classes.find((r) => r.name === c.name);
        if (rule?.blocks) c.blocks = rule.blocks;
      }
    }
    if (!root.championships.some((c) => c.id === day.series)) {
      const { title, date } = day.config.event;
      const year = Number(date.slice(0, 4));
      const kind = /^(Landesmeisterschaft|Bundesmeisterschaft)\b/.exec(title)?.[1] ?? 'Sonstiger Wettkampf';
      const name = ['lm-2026', 'bm-2026'].includes(day.series) ? `${kind} ${year}` : title;
      root.championships.push({ id: day.series, name, kind, year });
    }
    for (const reg of Object.values(day.registrations)) {
      for (const entry of reg.entries) {
        entry.startNumber ??= String(++root.startSequence).padStart(6, '0');
        if (!entry.program) {
          const { discipline } = resolveEntry(entry, day.config);
          const p = programFor(discipline, entry.category);
          const values = entry.series ?? [];
          if (values.length && (values.length > p.blocks || values.some((n) => !validScore(n, p)) ||
            (day.publication === 'final' && values.length !== p.blocks))) {
            p.version = 'Altbestand';
            p.blocks = values.length;
            if (values.some((n) => !validScore(n, p))) p.mode = 'tenth';
          }
          entry.program = p;
        }
      }
    }
  }
  return root;
}

export function loadSeason(data) {
  const root = prepareSeason(data);
  for (const day of root.events) {
    if (day.cancelled || !expired(day.config.event.reviewUntil)) continue;
    for (const registration of Object.values(day.registrations)) {
      if (registration.status === 'submitted') {
        registration.status = 'draft';
        registration.version = (registration.version ?? 0) + 1;
        for (const entry of registration.entries) delete entry.team;
      }
    }
  }
  return root;
}

export function conflictsElsewhere(days, current, member, entries, excluded) {
  for (const day of days) {
    if (day.id === current.id || day.cancelled) continue;
    const sameSeries = current.series && current.series === day.series;
    const sameDate = current.config.event.date === day.config.event.date;
    if (!sameSeries && !sameDate) continue;
    for (const [number, registration] of Object.entries(day.registrations)) {
      if (registration.status === 'draft') continue;
      const own = member.number === number;
      const sameClub = (registration.identity?.club ?? current.members.find((m) => m.number === number)?.club) === member.club;
      for (const other of registration.entries.filter((entry) => entry !== excluded).map((entry) => resolveEntry(entry, day.config))) {
        for (const start of entries.map((entry) => resolveEntry(entry, current.config))) {
          if (sameSeries && own && start.discipline.id === other.discipline.id) return `${start.discipline.name} ist bereits an einem anderen Wettkampftag gemeldet.`;
          if (!sameDate) continue;
          const distance = Math.max(start.slot.minutes - other.slot.minutes - other.discipline.duration,
            other.slot.minutes - start.slot.minutes - start.discipline.duration);
          const conflict = startConflicts(startTiming(start, current.config.event), startTiming(other, day.config.event));
          if (conflict.own && own) return 'Start, Kontrolle oder Wegezeit überschneiden sich mit einer anderen Veranstaltung.';
          if (conflict.weapon && sameClub && start.weapon && start.weapon === other.weapon) return 'Die Waffe ist bei einer anderen Veranstaltung belegt.';
          if (distance < 0 && current.config.event.place.trim().toLowerCase() === day.config.event.place.trim().toLowerCase()
            && start.discipline.range.trim().toLowerCase() === other.discipline.range.trim().toLowerCase()
            && start.lane === other.lane) return 'Stand bei einer anderen Veranstaltung belegt.';
        }
      }
    }
  }
  return '';
}
