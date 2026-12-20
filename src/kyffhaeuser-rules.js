import { standardProgram } from './scoring.js';

// Administrative class data: KB-Sportordnung 28.02.2023, IX (42a/b);
// BM-Ausschreibung 01.04.2026, §§ 6–9. No schedule or fees are imported.
const generalClasses = [
  [10, 11, 'Schüler I Mädchen', 'Schüler I Jungen'],
  [12, 14, 'Schüler II Mädchen', 'Schüler II Jungen'],
  [15, 17, 'Jungschützen Mädchen', 'Jungschützen Jungen'],
  [18, 20, 'Junioren Mädchen', 'Junioren Jungen'],
  [21, 40, 'Damen', 'Schützen'],
  [41, 50, 'Damen Alters', 'Alters'],
  [51, 60, 'Damen Senioren', 'Senioren'],
  [61, 70, 'Damen Senioren I', 'Senioren I'],
  [71, null, 'Damen Senioren II', 'Senioren II'],
].flatMap(([min, max, women, men]) => [
  { min, max, name: women, division: 'w' },
  { min, max, name: men, division: 'm' },
]);

const openClass = (name, min, max, minAgeOnDate = null) =>
  ({ name, min, max, division: 'offen', minAgeOnDate });

const ageBands = [
  openClass('Klasse I', 18, 40, 18),
  openClass('Klasse II', 41, 60),
  openClass('Klasse III', 61, 70),
  openClass('Klasse IV', 71, null),
];

const fromAge = (age) => generalClasses.filter(({ min }) => min >= age);
export const regionalOrdonnanzSections = { 'gk-k1a': '8.1.1', 'gk-k2a': '8.1.2', 'gk-k1a-su': '8.1.3',
  'gk-l2': '8.2.1', 'gk-l3': '8.2.2', 'gk-l4': '8.2.3', 'gk-l3-su': '8.2.4' };

const template = (id, name, classes, reference, note) => {
  const rules = classes.map((rule) => rule.min < 15 && ['lg', 'lp', 'lga'].includes(id)
    ? { ...rule, blocks: 2 } : rule);
  if (['lg', 'lp', 'lga', 'lpa', 'kk', 'kka', 'em', 'sp-kk', 'sp-gk'].includes(id)) {
    rules.push({ ...openClass('Beh I', 18, 50), manual: true }, { ...openClass('Beh II', 51, null), manual: true });
  }
  return { id, name, classes: rules, reference, note, program: standardProgram(id) };
};

export const kyffhaeuserTemplates = [
  template('lg', 'Luftgewehr', generalClasses, 'BM 2026 § 7.1'),
  template('lga', 'Luftgewehr Auflage', generalClasses, 'BM 2026 §§ 7.2–7.2.1'),
  template('lg-su-frei', 'Luftgewehr stehend frei (SÜ)', fromAge(21), 'BM 2026 § 7.1.1'),
  template('lg-su-auflage', 'Luftgewehr sitzend Auflage (SÜ)', fromAge(21), 'BM 2026 § 7.1.1'),
  template('lipu', 'Lichtpunktschießen', [
    openClass('Klasse A', 6, 7), openClass('Klasse B', 8, 9), openClass('Klasse C', 10, 11),
  ], 'BM 2026 § 7.3'),
  template('lp', 'Luftpistole', generalClasses, 'BM 2026 § 7.4'),
  template('lpa', 'Luftpistole Auflage', [openClass('Auflage ab 61', 61, null)], 'BM 2026 § 7.4'),
  template('kk', 'Kleinkalibergewehr', fromAge(15), 'BM 2026 § 7.5'),
  template('kk-su-frei', 'Kleinkalibergewehr stehend frei (SÜ)', fromAge(21), 'BM 2026 § 7.5.1'),
  template('kk-su-auflage', 'Kleinkalibergewehr sitzend Auflage (SÜ)', fromAge(21), 'BM 2026 § 7.5.1'),
  template('kka', 'Kleinkalibergewehr Auflage', fromAge(15), 'BM 2026 § 7.5.2'),
  template('em', 'Englisch Match', fromAge(15), 'BM 2026 § 7.6'),
  template('sp-kk', 'Sportpistole Kleinkaliber', fromAge(15), 'BM 2026 § 7.7'),
  template('sp-gk', 'Sportpistole Großkaliber', fromAge(15), 'BM 2026 § 7.7'),
  template('fp', 'Freie Pistole', [openClass('Klasse I', 18, 50), openClass('Klasse II', 51, null)], 'BM 2026 §§ 6 und 7.8',
    'Die Klassenuntergrenze ist widersprüchlich. Für 15–17 Jahre erfolgt keine automatische Zuordnung.'),
  ...[
    ['gk-k1', 'GK-K1', '8.1.1'], ['gk-k1a', 'GK-K1A', '8.1.2'],
    ['gk-k2a', 'GK-K2A', '8.1.3'], ['gk-k1a-su', 'GK-K1A (SÜ)', '8.1.4'],
    ['gk-l4', 'GK-L4', '8.2.1'], ['gk-l3', 'GK-L3', '8.2.2'], ['gk-l2', 'GK-L2', '8.2.3'],
    ['gk-l1', 'GK-L1', '8.2.4'], ['gk-l3-su', 'GK-L3 (SÜ)', '8.2.5'],
    ['uhr', 'UHR', '9.1'], ['gk-l-kw', 'GK-L-Kw', '9.2'],
  ].map(([id, name, section]) => template(id, name, ageBands, `BM 2026 § ${section}, Sportordnung IX/42b`)),
];
