import { kyffhaeuserTemplates, regionalOrdonnanzSections } from './kyffhaeuser-rules.js';
import { withLimits } from './limits.js';
import { programFor, sameProgram } from './scoring.js';
import { disciplineGuide } from './discipline-guide.js';

// Local entry fees in cents, not the federal share. Missing prices need a decision.
const prices = { lg: 900, lp: 900, lipu: 500, kk: 1000, em: 1000, fp: 1000,
  'sp-kk': 1000, 'sp-gk': 1000, 'gk-k1a': 1000, 'gk-k2a': 1000, 'gk-k1a-su': 1000,
  'gk-l2': 1400, 'gk-l3': 1400, 'gk-l4': 1400, 'gk-l3-su': 1400 };

export function ruleProfile(championship) {
  const { kind, year } = championship;
  const regional = kind === 'Landesmeisterschaft';
  const federal = kind === 'Bundesmeisterschaft';
  if (year !== 2026 || !(regional || federal)) return {
    title: `${kind} ${year} · eigene Ausschreibung`, templates: [], year, kind,
  };
  const title = regional ? 'LM Westfalen-Lippe 2026' : 'BM 2026';
  const templates = kyffhaeuserTemplates.filter(({ id }) =>
    !regional || !/^(gk-|uhr)/.test(id) || regionalOrdonnanzSections[id]).map((base) => {
    const { id } = base;
    const program = { ...base.program };
    if (regional) Object.assign(program, { version: `KB 28.02.2023 · ${title}`, mode: 'whole' });
    if (!regional && ['lg-su-auflage', 'kk-su-auflage'].includes(id)) program.mode = 'tenth';
    const reference = !regional ? base.reference : regionalOrdonnanzSections[id] ? `${title} § ${regionalOrdonnanzSections[id]}`
      : id === 'fp' ? `${title} § 7.8 und Altersliste S. 12` : base.reference.replace('BM 2026', title);
    let classes = regional ? base.classes : withLimits(id, base.classes);
    if (regional && id === 'lipu') classes = [
      { name: '9 Jahre', min: 9, max: 9, division: 'offen' },
      { name: 'Schüler I', min: 10, max: 12, division: 'offen' },
    ];
    classes = classes.map((rule) => rule.name.startsWith('Schüler') ? { ...rule, fee: 500 } : rule);
    const template = { ...base, classes, reference, program, fee: prices[id] };
    const duration = Math.max(...classes.map((c) => course(regional, template, c).minutes ?? 0));
    return { ...template, duration: duration || undefined };
  });
  return { title, regional, federal, year, kind, templates,
    source: `KB-Sportordnung 28.02.2023 VIII/IX · ${title} §§ 1–9 · ${regional
      ? 'Altersklassen S. 12 · Vorwettkampf nach Ziff. 1/5'
      : 'LV Aktuell II/2026 S. 2–3 · Qualifikationstabelle Januar 2026'}` };
}

export function classCatalog(profile, id) {
  const template = profile.templates.find((item) => item.id === id);
  if (template) return { classes: template.classes, source: `${template.reference} · KB-Sportordnung 28.02.2023` };

  const base = kyffhaeuserTemplates.find((item) => item.id === id);
  // Lichtpunkt and Freie Pistole need the applicable Ausschreibung for their age groups.
  if (!base || ['lipu', 'fp'].includes(id)) return null;
  const section = id === 'lpa' ? 'VIII/9 d)' : id.startsWith('gk-') || id === 'uhr' ? 'IX, S. 42 b' : 'IX, S. 42 a';
  return {
    source: `KB-Sportordnung 28.02.2023 · ${section}`,
    classes: base.classes.map(({ name, min, max, division, minAgeOnDate, manual }) =>
      ({ name, min, max, division, minAgeOnDate, manual })),
  };
}

// Paper targets exclude practice targets. A booking slot may include extra changeover time.
function course(regional, d, c) {
  const { id } = d;
  const student = c.name.startsWith('Schüler');
  const fourth = c.name === 'Klasse IV';
  const make = (minutes, targets, position) => ({ minutes, targets, position });
  if (/^(lg|kk)-su-/.test(id)) return make(null, null, id.endsWith('frei') ? 'stehend frei' : 'sitzend aufgelegt');
  if (id === 'lipu') return make(40, 20, 'stehend aufgelegt');
  if (id === 'lg' || id === 'lga') return make(student ? 40 : 55, student ? 20 : 30,
    id === 'lga' ? 'stehend aufgelegt' : c.name.startsWith('Schüler I ') ? 'stehend frei oder Pendelschnur' :
      c.manual || c.min >= 51 || c.name === 'Damen Alters' ? 'gemäß Sportordnung VIII' : 'stehend frei');
  if (id === 'lp' || id === 'lpa') return make(student ? 40 : 55, student ? null : 6,
    id === 'lpa' ? 'Auflage nach VII.4.i' : 'stehend frei, einhändig');
  if (id === 'kk') {
    if (['Jungschützen Jungen', 'Junioren Jungen', 'Schützen'].includes(c.name)) return make(75, 15, 'Dreistellungskampf');
    return make(55, 15, c.manual ? 'gemäß Schießbuch' : c.min >= 51 || c.name === 'Damen Alters'
      ? 'gemäß Sportordnung VIII' : 'liegend frei');
  }
  if (id === 'kka') return make(55, 15, 'stehend aufgelegt');
  if (id === 'em') return make(100, 30, 'liegend frei');
  if (id === 'fp' || id.startsWith('sp-')) return make(id === 'fp' ? 75 : 55, 3, 'stehend frei, einhändig');
  if (id.startsWith('gk-k')) return make(35, 3, 'stehend frei, ein- oder beidhändig');
  if (id === 'uhr') return make(35, 4, 'stehend aufgelegt');
  if (id === 'gk-l-kw') return make(10, 2, fourth ? 'stehend aufgelegt' : 'stehend frei');
  const special = regional && id === 'gk-l3-su';
  return make(special ? 20 : 35, special || ['gk-l2', 'gk-l3'].includes(id) ? 2 : 4,
    `${fourth ? 'sitzend' : 'liegend'} ${id === 'gk-l4' ? 'frei' : 'aufgelegt'}`);
}

export function inspectDiscipline(profile, d) {
  const t = profile.templates.find((item) => item.id === d.id);
  const issues = new Set();
  const conditions = [];
  const reference = d.reference ?? d.definition?.source ?? t?.reference;
  if (!t) return { reference, issues: [disciplineGuide(d, profile)
    ? 'Eigene Disziplin: Fundstelle und Bedingungen bestätigen.'
    : 'Eigene Disziplin: Kurzfassung und Originaltext mit Fundstelle fehlen.'], conditions };
  if (d.id === 'fp') issues.add('Freie Pistole: 15 oder 18 Jahre? Altersliste und § 7.8 widersprechen sich.');
  if (profile.regional && d.id === 'lipu') issues.add('Lichtpunkt: § 2, § 7.3 und Altersliste nennen unterschiedliche Schülerklassen.');
  if (profile.federal && /^(gk-|uhr)/.test(d.id)) issues.add('§ 6: Ordonnanz-Jahrgänge weichen von den Altersgrenzen ab.');
  if (profile.regional && ['lg', 'lga', 'kka'].includes(d.id))
    issues.add('§ 3: Bei Gleichstand 298–300 letzte zehn Schüsse separat in Zehnteln prüfen. Manuelle Prüfung festlegen.');
  if (!t.fee) issues.add('Preis nicht eindeutig ausgewiesen.');
  if (d.name !== t.name) issues.add(`Abweichende Bezeichnung. Vorlage: ${t.name}.`);
  if (d.program.version !== t.program.version) issues.add(`Anderer Regelstand als ${t.program.version}.`);
  if (d.reference !== t.reference) issues.add(`Fundstelle prüfen: ${t.reference}.`);
  for (const c of d.classes) {
    const ref = t.classes.find((r) => r.name === c.name);
    if (!ref) { issues.add(`${c.name}: eigene Klasse.`); continue; }
    const details = course(profile.regional, t, ref);
    conditions.push({ name: c.name, ...details });
    if (!details.minutes || !details.targets) issues.add('Zeit oder Scheibenzahl laut ergänzender Ausschreibung klären.');
    if (d.duration < details.minutes) issues.add(`Durchgang kürzer als ${details.minutes} Minuten.`);
    if (!sameProgram(programFor(d, c.name), programFor(t, c.name))) issues.add(`${c.name}: Schusszahl, Serien oder Wertung abweichend.`);
    if (c.birthYears || ['min', 'max', 'division', 'minAgeOnDate', 'manual'].some((k) => (c[k] ?? false) !== (ref[k] ?? false)))
      issues.add(`${c.name}: Alter, Wertungsgruppe oder Nachweispflicht abweichend.`);
    if (['minimum', 'teamMinimum'].some((k) => (c[k] ?? 0) !== (ref[k] ?? 0))) issues.add(`${c.name}: abweichende Qualifikationsgrenzen.`);
    const price = ref.fee ?? t.fee;
    if (price != null && (c.fee ?? d.fee) !== price) issues.add(`Startgeld abweichend (Vorlage: ${price / 100} €).`);
  }
  if (t.classes.some((ref) => !d.classes.some((c) => c.name === ref.name))) issues.add('Nicht alle Vorlagenklassen angeboten.');
  return { reference, issues: [...issues], conditions };
}

export function inspectRules(profile, config) {
  const event = config.event;
  const deadlines = [];
  if (profile.federal) {
    const limit = new Date(Date.parse(event.date) - 28 * 86400000).toISOString().slice(0, 10);
    deadlines.push(`LV: Meldeschluss 23.08.2026. BM § 12: Abgabe vier Wochen vorher (${limit.split('-').reverse().join('.')}). Abweichung mit dem LSW klären.`);
  }
  if (profile.regional) {
    const date = { '2026-06-27': '2026-05-17', '2026-06-28': '2026-05-17', '2026-07-04': '2026-05-31' }[event.date];
    if (!date || date !== event.reportUntil) deadlines.push(date ? `LM § 1: Meldeschluss ${date.split('-').reverse().join('.')}.` : 'Termin nicht in der LM-Ausschreibung 2026.');
  }
  if ([event.reportUntil, event.reviewUntil, event.submitUntil].some((date) => date > event.date) ||
      (event.submitUntil && [event.reportUntil, event.reviewUntil].some((date) => date > event.submitUntil)))
    deadlines.push('Meldung, Vereinsprüfung, offizielle Abgabe und Starttag sind nicht in zeitlicher Reihenfolge.');
  return { title: profile.title, source: profile.source, deadlines,
    disciplines: config.disciplines.map((d) => ({ id: d.id, name: d.name, ...inspectDiscipline(profile, d) })) };
}
