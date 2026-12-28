export const awardPage = { width: 595.28, height: 841.89 };
export const awardTower = 'M277 62 h10 v8 h6 v-8 h10 v8 h6 v-8 h10 v17 l-5 5 v22 h-12 v-14 h-8 v14 h-12 v-22 l-5 -5 z';
const gold = '#bb9239';
const doubleFrame = (ink, accent = gold) => [
  { path: 'M28 28H567V814H28Z', color: ink, width: 3 },
  { path: 'M35 35H560V807H35Z', color: accent, width: 1 },
];
export const awardStyles = {
  green: { label: 'Grün und Gold', ink: '#12584e', frame: doubleFrame('#12584e') },
  blue: { label: 'Blau und Gold', ink: '#183758', frame: doubleFrame('#183758') },
  burgundy: { label: 'Weinrot · Schmuckrahmen', ink: '#6f2535', frame: [
    ...doubleFrame('#6f2535', '#a97c4a'),
    { path: 'M42 70Q70 70 70 42 M525 42Q525 70 553 70 M42 772Q70 772 70 800 M525 800Q525 772 553 772',
      color: '#a97c4a', width: 2 },
  ] },
  classic: { label: 'Schwarz · Klassisch', ink: '#252525', frame: [
    { path: 'M33 33H562V809H33Z', color: '#252525', width: 1.5 },
  ] },
  modern: { label: 'Schiefer · Moderne Linien', ink: '#253e50', frame: [
    { path: 'M35 30H560 M35 812H560', color: '#253e50', width: 5 },
    { path: 'M35 39H560 M35 803H560', color: '#7b9ba8', width: 1.5 },
  ] },
  corners: { label: 'Violett · Zier-Ecken', ink: '#493463', frame: [
    { path: 'M33 115V33H115 M480 33H562V115 M33 727V809H115 M480 809H562V727', color: '#493463', width: 4 },
    { path: 'M41 101V41H101 M494 41H554V101 M41 741V801H101 M494 801H554V741', color: gold, width: 1.5 },
  ] },
};
export const awardStyle = (style) => Object.hasOwn(awardStyles, style) ? awardStyles[style] : awardStyles.green;
export const awardElementLimit = 12;
export const awardImageLimit = 1_000_000;
export const awardImageTotal = 2_500_000;
export const awardImagePixels = 800;
export const awardBackgroundLimit = 4_500_000;
export const awardBackgroundPixels = 2480;

export function awardBackgroundBox({ pixelWidth, pixelHeight, fit }) {
  const scale = (fit === 'cover' ? Math.max : Math.min)(awardPage.width / pixelWidth, awardPage.height / pixelHeight);
  const width = pixelWidth * scale;
  const height = pixelHeight * scale;
  return { x: (awardPage.width - width) / 2, y: (awardPage.height - height) / 2, width, height };
}

export const awardFields = {
  association: { label: 'Verband', x: 297.5, y: 125, width: 505, size: 19, bold: true },
  heading: { label: 'Überschrift', x: 297.5, y: 172, width: 505, size: 44, bold: true },
  title: { label: 'Meisterschaft', x: 297.5, y: 247, width: 505, size: 23, bold: true },
  dates: { label: 'Wettkampfdaten', x: 297.5, y: 282, width: 505, size: 14 },
  subtitle: { label: 'Disziplin und Wertungsklasse', x: 297.5, y: 324, width: 505, size: 18 },
  name: { label: 'Name / Mannschaft', x: 297.5, y: 375, width: 505, size: 30, bold: true },
  club: { label: 'Kameradschaft', x: 297.5, y: 419, width: 505, size: 21, bold: true },
  roster: { label: 'Mannschaftsmitglieder', x: 297.5, y: 465, width: 505, size: 16, lines: 3 },
  rank: { label: 'Platz', x: 297.5, y: 558, width: 505, size: 34, bold: true },
  total: { label: 'Ringzahl', x: 297.5, y: 609, width: 505, size: 22, bold: true },
  left: { label: 'Unterschrift links', x: 170, y: 744, width: 210, size: 13, signature: true },
  right: { label: 'Unterschrift rechts', x: 425, y: 744, width: 210, size: 13, signature: true },
};

export function awardField(template, key) {
  return Object.hasOwn(awardFields, key)
    ? { ...awardFields[key], ...template.layout?.[key] }
    : template.elements?.find((element) => element.id === key);
}

export function awardLimits(field) {
  if (field.type === 'image') {
    const height = awardImageHeight(field);
    return {
      minX: Math.ceil(36 + field.width / 2), maxX: Math.floor(awardPage.width - 36 - field.width / 2),
      minY: 36, maxY: Math.floor(awardPage.height - 36 - height),
    };
  }
  return {
    minX: 66, maxX: Math.floor(awardPage.width - 66),
    minY: field.signature ? 49 : 36,
    maxY: Math.floor(awardPage.height - 36 - field.size * 1.5 * (field.lines ?? 1)),
  };
}

export const awardWidth = (field) => Math.min(field.width, 2 * (Math.min(field.x, awardPage.width - field.x) - 36));
export const awardImageHeight = (field) => field.width * field.pixelHeight / field.pixelWidth;
export const awardImageMaxWidth = (field) => Math.min(505, Math.floor(750 * field.pixelWidth / field.pixelHeight));

export function awardContent(template, data) {
  return {
    association: template.association, heading: template.heading ?? 'URKUNDE',
    title: data.title, dates: data.dates, subtitle: data.subtitle, name: data.name, club: data.club,
    roster: data.roster, rank: `${data.rank}. Platz`, total: `${data.total} Ringe`,
    left: template.left, right: template.right,
  };
}

export function awardSample(title, dates, team) {
  return {
    title, dates, subtitle: `Beispieldisziplin · Beispielklasse · ${team ? 'Mannschaft' : 'Einzel'}`,
    name: team ? 'Musterkameradschaft 1' : 'Alex Musterperson', club: 'Musterkameradschaft',
    roster: team ? ['Alex Musterperson · 290 Ringe', 'Kim Musterperson · 285 Ringe', 'Toni Musterperson · 282 Ringe'] : [],
    rank: 1, total: team ? '857' : '290',
  };
}

export function awardItems(template, data) {
  const content = awardContent(template, data);
  return [
    ...Object.keys(awardFields).map((id) => {
      const field = awardField(template, id);
      return { id, ...field, text: [content[id]].flat().filter(Boolean) };
    }),
    ...(template.elements ?? []).map((field) => field.type === 'text' ? { ...field, text: [field.text] } : field),
  ].filter((field) => !field.hidden && (field.type === 'image' || field.text.length));
}
