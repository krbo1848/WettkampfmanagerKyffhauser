import { kyffhaeuserTemplates, regionalOrdonnanzSections } from './kyffhaeuser-rules.js';

// Quotations from the KB-Schießsportordnung dated 28.02.2023.
// Line breaks and spacing are normalized. The source references are printed sections.
const airRifle = ['VII Nr. 2 a und j–k',
  'Zugelassen sind in den Disziplinen LG / LG A Druckluft-, Pressluft- und Co2- Langwaffen jeder Art, die den nachstehenden Bedingungen entsprechen.\n\n[…]\n\nScheiben: Deutsche Zehnerringscheibe Luftgewehr (XII. Scheiben Seite 51 -1)\nScheibenentfernung / Schusszahl: 10 m / 30 Schuss (Schüler 20 Schuss)'];
const airPistol = ['VII Nr. 4 a und g–h',
  'Zugelassen sind Luft -, Pressluft - und Co2 - Pistolen jeder Art im Kaliber 4,5 mm in handelsüblicher Form, Lauflänge Visierlinie Prüfkasten (420mm x 200mm x 50 mm)\n\n[…]\n\nScheiben: Zehnerringscheibe Luftpistole (XII. Scheiben Seite 51 – 2)\nScheibenentfernung / Schusszahl 10 m 30 Schuss (Schüler 20 Schuss)'];
const smallRifle = ['VII Nr. 1 a–b und j',
  'Zugelassen sind Einzelladerlangwaffen, die den nachstehenden Bedingungen entsprechen. Lauflänge mindestens 420 mm, maximal 762 mm einschließlich Laufverlängerung in den Disziplinen: KK – Dreistellungskampf / KK / KK A mit 30 Schuss und EM mit 60 Schuss.\nKaliber: .22 l.r.\n\n[…]\n\nScheiben: Zehnerringscheibe (XII. Scheiben Seite 53 – 1)\nScheibenentfernung / Schusszahl: 50 m / 30 Schuss.'];
const smallSemi = ['VII Nr. 1.1 a–b',
  'Disziplin analog zu Langwaffen Disziplinen GK – L1 bis GK L 6\nKaliber: .22 l.r.'];
const servicePistol = ['VII Nr. 15, GK-K1 a',
  'Waffen: Zugelassen sind alle serienmäßig hergestellten Selbstladepistolen deren Basismodell in einer regulären Behörde, Polizei - oder Armee geführt wurden oder werden.'];
const serviceRevolver = ['VII Nr. 15, GK-K2 a',
  'Waffen: Zugelassen sind Revolver mit oder ohne Spannabzug.'];

const airTarget = '10 m · Luftgewehr-Zehnerringscheibe (SpO 51/1)';
const pistolTarget = '10 m · Luftpistolen-Zehnerringscheibe (SpO 51/2)';
const smallTarget = '50 m · Zehnerringscheibe (SpO 53/1)';
const target25 = '25 m · Zehnerringscheibe (SpO 53/2)';
const serviceTarget = '25 m · Ordonnanzscheibe (SpO 54a/2)';
const reducedTarget = '50 m · reduzierte Ordonnanzscheibe (SpO 52/1)';
const smallCourse = '30 Wertungsschüsse; Anschlag und Zeit richten sich nach der Klasse.';
const specialCourse = 'Sonderübung. Maßgeblich sind die Bedingungen der Ausschreibung für diese Variante.';
const pistolCourse = '30 Wertungsschüsse, stehend frei. Drei Wertungsscheiben plus Probescheibe, 35 Minuten.';
const scopedCourse = '20 Wertungsschüsse mit Auflage; in Klasse IV sitzend statt liegend.';

const guides = {
  lg: ['Einzellader-Luftgewehr', airTarget, 'Stehend frei oder nach Klassenregel. Schüler: 20 Wertungsschüsse, sonst 30.', airRifle],
  lga: ['Einzellader-Luftgewehr mit zugelassener Auflage', airTarget, 'Mit Auflage; Schüler: 20 Wertungsschüsse, sonst 30.', airRifle],
  'lg-su-frei': ['Einzellader-Luftgewehr', airTarget, `Stehend frei. ${specialCourse}`, airRifle],
  'lg-su-auflage': ['Einzellader-Luftgewehr mit zugelassener Auflage', airTarget, `Sitzend mit Auflage. ${specialCourse}`, airRifle],
  lipu: ['Lichtpunkt- oder IR-Sportgerät in Gewehrform; keine scharfe Munition', '10 m · in der Ausschreibung benannte Lichtpunkt-Zielanlage',
    '20 Wertungsversuche, stehend mit Auflage. Die zugelassenen Altersklassen stehen in der Ausschreibung.',
    ['VII Nr. 3 a', 'Zugelassen sind alle handelsüblichen Lichtpunktsimulatoren als Einzellader-Langwaffen, gemäß Richtlinien von VI. Nr. 2 Druckluftwaffen.']],
  lp: ['Einzellader-Luftpistole', pistolTarget, 'Stehend, einhändig und ohne Auflage. Schüler: 20 Wertungsschüsse, sonst 30.', airPistol],
  lpa: ['Einzellader-Luftpistole mit zugelassener Auflage', pistolTarget, 'Eigene Auflageklasse ab 61 Jahren; mögliche Nachweise mit der Wettkampfleitung klären. 30 Wertungsschüsse.', airPistol],
  kk: ['Kleinkaliber-Einzelladergewehr', smallTarget, smallCourse, smallRifle],
  kka: ['Kleinkaliber-Einzelladergewehr mit zugelassener Auflage', smallTarget, '30 Wertungsschüsse mit Auflage; die Klassenregel bestimmt die Haltung.', smallRifle],
  'kk-su-frei': ['Kleinkaliber-Einzelladergewehr', smallTarget, `Stehend frei. ${specialCourse}`, smallRifle],
  'kk-su-auflage': ['Kleinkaliber-Einzelladergewehr mit zugelassener Auflage', smallTarget, `Sitzend mit Auflage. ${specialCourse}`, smallRifle],
  em: ['Kleinkaliber-Einzelladergewehr nach den Englisch-Match-Regeln', smallTarget,
    '60 Wertungsschüsse. Im Regelfall liegend frei; zugelassene Klassenabweichungen stehen in der Ausschreibung.',
    ['VIII Nr. 9 b', 'Kleinkaliber: Standardgewehr und Freie Waffe - Engl. Match:\nAb J Sch M alle Klassen: liegend freihändig nach VIII / 1.\nAb Da Sen Klasse: auch sitzend freihändig: nach VIII / 4.']],
  'sp-kk': ['Kleinkaliber-Sportpistole oder zugelassener Kleinkaliber-Sportrevolver', target25, '30 Wertungsschüsse, stehend frei und einhändig. Drei Wertungsscheiben plus Probescheibe.',
    ['VII Nr. 5 a und h', 'Zugelassen sind halbautomatische Pistolen und Revolver die den Schießvorschriften entsprechen, im Kaliber .22 l.r. (5,6 mm).\n\n[…]\n\nScheiben: Zehnerringscheibe (XII. Scheiben Seite 53 – 2)\nScheibenentfernung / Schusszahl: 25 m / 30 Schuss']],
  'sp-gk': ['Großkaliber-Sportpistole oder zugelassener Sportrevolver', target25,
    '30 Wertungsschüsse, stehend frei und einhändig. Drei Wertungsscheiben plus Probescheibe.',
    ['VII Nr. 6 a und m', 'Zugelassen sind halbautomatische Pistolen oder Revolver, die den Sicherheitsvorschriften entsprechen, im Kaliber .32 S & W – .45 ACP\n\n[…]\n\nScheiben: Zehnerringscheibe (XII. Scheiben Seite 53 – 2\nScheibenentfernung / Schusszahl: 25 m / 30 Schuss']],
  fp: ['Freie Pistole gemäß Sportordnung', '50 m · Zehnerringscheibe (SpO 53/2)',
    '30 Wertungsschüsse, stehend frei und einhändig. Bei unklarer Alterszulassung vor der Meldung nachfragen.',
    ['VII Nr. 7 h', 'Scheiben: Zehnerringscheibe (XII. Scheiben Seite 53 – 2)\nScheibenentfernung / Schusszahl: 50 m / 30 Schuss']],
  'gk-k1': ['Ordonnanz-Selbstladepistole nach GK-K1', serviceTarget, pistolCourse, servicePistol],
  'gk-k1a': ['Ordonnanz-Selbstladepistole nach GK-K1A', serviceTarget, pistolCourse, servicePistol],
  'gk-k2a': ['Ordonnanzrevolver nach GK-K2A', serviceTarget, pistolCourse, serviceRevolver],
  'gk-k1a-su': ['Kleinkaliber-Selbstladepistole der GK-K1A-Sonderübung', serviceTarget, pistolCourse, servicePistol],
  'gk-l1': ['Ordonnanzgewehr, bis Ende 1963 dienstlich eingeführt, oder zulässiger Nachbau', reducedTarget, scopedCourse,
    ['VII Nr. 14, GK-L1 g', 'Scheiben: Zehnerringscheibe (XII Scheiben 50 m Seite 52 - 1 oder 100 m Seite 53 - 2 oder 54 a- 2)\nScheibenentfernung: 50 m oder 100 m']],
  'gk-l2': ['Ordonnanzgewehr mit Dienstwaffennachweis (Einführung nach dem 31.12.1963) oder zulässiger ziviler Nachbau',
    '100 m · reduzierte Großkaliber-Zehnerringscheibe (SpO 54a/1), nicht 54a/2 wie bei GK-L3',
    `Zwei Wertungsscheiben mit je zehn Schüssen plus Probescheibe, insgesamt 35 Minuten. ${scopedCourse}`,
    ['VII Nr. 14, GK-L2 a und g–h',
      'Zugelassen sind Repetierwaffen - oder Halbautomaten die nach dem 31.12.1963 dienstlich bei Armee, Polizei oder Behörden eingeführt wurden oder sind, sowie auf den entsprechenden Systemen beruhende zivile Nachbauten. […] Der Nachweis der Einführung als Dienstwaffe obliegt dem Schützen. […]\n\nScheiben: Zehnerringscheibe (XII Scheiben Seite 54 - 1 oder 54 a - 1)\nScheibenentfernung: 100 m oder 300 m\nSchusszahl / Schießzeit: 5 Probeschüsse innerhalb von 5 Minuten\n20 Wertungsschüsse innerhalb von 30 Minuten.']],
  'gk-l3': ['Serienmäßige Großkaliber-Selbstladebüchse nach GK-L3', '100 m · Zehnerringscheibe (SpO 54a/2)', scopedCourse,
    ['VII Nr. 14, GK-L3 g', 'Scheiben: Zehnerringscheibe (XII. Scheiben 50 m Seite 52 - 1 oder 100 m Seite 53 - 2 oder Scheibe 54 a - 2)\nScheibenentfernung: 50 m oder 100 m']],
  'gk-l4': ['Ordonnanz-Repetierbüchse bis Ende 1963 mit offener Originalvisierung', reducedTarget,
    '20 Wertungsschüsse ohne Auflage, vier Wertungsscheiben plus Probescheibe. Klasse IV sitzt, die anderen Klassen liegen.',
    ['VII Nr. 14, GK-L4 e–f', 'Visierung: Die Visierung muss dem Original entsprechen.\nAnschlagsart: Liegend frei.']],
  'gk-l3-su': ['Kleinkaliber-Selbstladebüchse für die GK-L3-Sonderübung', reducedTarget, scopedCourse, smallSemi],
  uhr: ['Unterhebelrepetierer gemäß Ausschreibung', reducedTarget,
    '20 Wertungsschüsse stehend mit Auflage, vier Wertungsscheiben plus Probescheibe.',
    ['VII Nr. 9 h', 'Scheibenentfernung/ Scheibe: 50 m oder 100 m Zehnerringscheibe (XII Scheiben 50 m Seite 52 – 1 oder 100 m Seite 53 – 2) (54 a 1 + 2)']],
  'gk-l-kw': ['Serienmäßige Selbstlade-Langwaffe im Kurzwaffenkaliber', '25 m · reduzierte Ordonnanzscheibe (SpO 52/1)',
    '20 Wertungsschüsse auf zwei Scheiben plus Probescheibe, 10 Minuten. Klasse IV mit Auflage, die übrigen Klassen frei.',
    ['VII Nr. 9.1 a', 'Waffe: Zugelassen sind serienmäßig hergestellte halbautomatische Langwaffen in Kurzwaffenkalibern.']],
};

export const guideFields = [
  ['equipment', 'Welche Waffe oder welches Sportgerät?', 500],
  ['target', 'Welche Scheibe und Entfernung?', 500],
  ['course', 'Was erwartet mich beim Start?', 1000],
  ['source', 'Fundstelle des Originaltexts', 250],
  ['excerpt', 'Wörtlicher Auszug', 6000],
];

export function disciplineGuide(discipline, championship) {
  if (discipline.definition) return { ...discipline.definition, eventSource: discipline.reference };
  const { year, kind } = championship ?? {};
  const regional = kind === 'Landesmeisterschaft';
  const { id } = discipline;
  const item = Object.hasOwn(guides, id) ? guides[id] : null;
  if (!item || year !== 2026 || !(regional || kind === 'Bundesmeisterschaft')) return null;
  const regionalSection = regionalOrdonnanzSections[id];
  if (regional && /^(gk-|uhr)/.test(id) && !regionalSection) return null;
  const federalSource = kyffhaeuserTemplates.find((template) => template.id === id).reference;
  const eventSource = !regional ? federalSource : regionalSection ? `LM Westfalen-Lippe 2026 § ${regionalSection}`
    : federalSource.replace('BM 2026', 'LM Westfalen-Lippe 2026');
  let [equipment, target, course, [section, excerpt]] = item;
  let eventExcerpt;
  if (discipline.id === 'lipu' && !regional) target = '10 m · LG-Kyffhäuserscheibe (SpO 51/1)';
  if (discipline.id === 'gk-l2') {
    equipment += regional
      ? '. Bei einem Halbautomaten vorab die Zulassung für diesen Termin beim Landesschießwart klären.'
      : '. Die BM-Ausschreibung 2026 nennt hier ausdrücklich eine Repetierbüchse.';
    eventExcerpt = regional
      ? '8.2.1 GK – L 2 100 m\nKlasse I - IV: 20 Schuss, liegend aufgelegt (Klasse 4 = sitzend aufgelegt)\n2 Scheiben je 10 Schuss + Probescheibe, 35 Min., Visierung: ZF unbegrenzt\nKaliber .223 Rem. – 8mm, Scheibe gem. SPO 54a/1'
      : '8.2.3 GK – L 2 100 m Scheibe gem. SPO 54 a/1\nKlasse 1- 4 , 20 Schuss, liegend aufgelegt (Klasse 4 = sitzend aufgelegt) 2 Scheiben je 10 Schuß\n+Probescheibe 35 Min. , Repetierbüchse, Visierung : ZF unbegrenzt Kaliber 5,56 - 8mm';
  }
  if (discipline.id === 'gk-l3-su') {
    course += regional
      ? ' Zwei Wertungsscheiben plus Probescheibe, 20 Minuten.'
      : ' Vier Wertungsscheiben plus Probescheibe, 35 Minuten.';
  }
  return { equipment, target, course, source: `KB-Schießsportordnung 28.02.2023 · ${section}`, excerpt, eventSource, eventExcerpt };
}
