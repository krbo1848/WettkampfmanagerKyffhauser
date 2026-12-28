import PDFDocument from 'pdfkit';
import { inflateSync } from 'node:zlib';
import { formatDate } from '../src/demo.js';
import { formatRings, programLabel } from '../src/scoring.js';
import { awardBackgroundBox, awardBackgroundLimit, awardBackgroundPixels, awardElementLimit, awardFields, awardImageHeight,
  awardImageLimit, awardImageMaxWidth, awardImagePixels, awardImageTotal, awardItems, awardLimits, awardPage as pageSize,
  awardSample, awardStyle, awardStyles, awardTower, awardWidth } from '../src/awardLayout.js';
import { board } from './results.js';
import { resultDays } from './publication.js';

export const templateFor = (root, id) => root.templates?.[id] ?? {
  places: 3, style: 'green', association: 'Kyffhäuserbund', left: 'Wettkampfleitung', right: 'Schießwart',
};

export function awardDates(root, day) {
  const days = resultDays(day, root);
  return (days.length ? days : root.events.filter((d) => d.series === day.series && !d.cancelled))
    .map((d) => d.config.event.date).sort();
}

const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const text = (value, limit) => typeof value === 'string' && value.trim() && value.length <= limit;
const record = (value) => value && typeof value === 'object' && !Array.isArray(value);

function validImage({ source, pixelWidth, pixelHeight }, maxPixels, maxLength) {
  if (!Number.isInteger(pixelWidth) || !inRange(pixelWidth, 1, maxPixels) ||
      !Number.isInteger(pixelHeight) || !inRange(pixelHeight, 1, maxPixels) ||
      typeof source !== 'string' || source.length > maxLength || !source.startsWith('data:image/png;base64,')) return false;
  const png = Buffer.from(source.slice(22), 'base64');
  if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.readUInt32BE(8) !== 13 || png.toString('ascii', 12, 16) !== 'IHDR' ||
      png.readUInt32BE(16) !== pixelWidth || png.readUInt32BE(20) !== pixelHeight ||
      png[24] !== 8 || ![2, 6].includes(png[25]) || png[26] || png[27] || png[28]) return false;
  const chunks = [];
  for (let offset = 33; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const next = offset + length + 12;
    if (next > png.length) return false;
    if (type === 'IDAT') chunks.push(png.subarray(offset + 8, next - 4));
    else if (type === 'IEND' && !length && next === png.length && chunks.length) {
      try {
        const row = 1 + pixelWidth * (png[25] === 6 ? 4 : 3);
        const pixels = inflateSync(Buffer.concat(chunks), { maxOutputLength: row * pixelHeight });
        if (pixels.length !== row * pixelHeight) return false;
        for (let i = 0; i < pixels.length; i += row) if (pixels[i] > 4) return false;
        return true;
      } catch {
        return false;
      }
    } else if (!['sRGB', 'pHYs', 'iCCP', 'gAMA', 'cHRM'].includes(type)) return false;
    offset = next;
  }
  return false;
}

function validPosition(field) {
  const { minX, maxX, minY, maxY } = awardLimits(field);
  return inRange(field.x, minX, maxX) && inRange(field.y, minY, maxY);
}

export function checkedAwardTemplate(body) {
  const { places, style, association, left, right, heading = 'URKUNDE', frame = true, tower = true,
    layout = {}, elements = [], background = null } = body ?? {};
  if (!Number.isInteger(places) || !inRange(places, 0, 999) || typeof style !== 'string' || !Object.hasOwn(awardStyles, style) ||
      ![association, left, right, heading].every((value) => text(value, 70)) ||
      typeof frame !== 'boolean' || typeof tower !== 'boolean' || !record(layout) ||
      !Array.isArray(elements) || elements.length > awardElementLimit) return null;
  if (background !== null && (!record(background) || !['cover', 'contain'].includes(background.fit) ||
      !inRange(background.pixelWidth / background.pixelHeight, 1 / 20, 20) ||
      !validImage(background, awardBackgroundPixels, awardBackgroundLimit))) return null;

  const positions = {};
  for (const [id, value] of Object.entries(layout)) {
    if (!Object.hasOwn(awardFields, id) || !record(value)) return null;
    const { x, y, size, hidden } = value;
    if (!inRange(size, 8, 72) || typeof hidden !== 'boolean' || !validPosition({ ...awardFields[id], x, y, size })) return null;
    positions[id] = { x, y, size, hidden };
  }
  const custom = [];
  const ids = new Set();
  let bytes = 0;
  for (const element of elements) {
    if (!record(element)) return null;
    const { id, label, type, x, y, width, size, bold, source, pixelWidth, pixelHeight } = element;
    if (typeof id !== 'string' || !/^custom-[a-z0-9-]{1,60}$/.test(id) || ids.has(id) || !text(label, 70)) return null;
    const common = { id, label: label.trim(), type, x, y, width };
    if (type === 'image') {
      if (typeof source !== 'string' || (bytes += source.length) > awardImageTotal || !validImage(element, awardImagePixels, awardImageLimit) ||
          !inRange(width, 10, awardImageMaxWidth(element)) || !validPosition(element)) return null;
      custom.push({ ...common, source, pixelWidth, pixelHeight });
    } else {
      if (type !== 'text' || !text(element.text, 160) || typeof bold !== 'boolean' || !inRange(width, 60, 505) ||
          !inRange(size, 8, 72) || !validPosition(element)) return null;
      custom.push({ ...common, text: element.text.trim(), size, bold });
    }
    ids.add(id);
  }
  return { places, style, association: association.trim(), left: left.trim(), right: right.trim(),
    heading: heading.trim(), frame, tower, layout: positions, elements: custom,
    background: background && { source: background.source, pixelWidth: background.pixelWidth,
      pixelHeight: background.pixelHeight, fit: background.fit } };
}

function pdfLine(doc, value, y, size, x = 45, width = 505, align = 'center') {
  const label = String(value).replace(/\s+/g, ' ');
  doc.fontSize(size);
  const scale = Math.min(1, width / (doc.widthOfString(label) || 1));
  doc.save().translate(x, y).scale(scale, 1).text(label, 0, 0, { align, width: width / scale, lineBreak: false }).restore();
}

function awardPage(doc, template, data, images) {
  const { ink, frame } = awardStyle(template.style);
  doc.addPage();
  function drawImage(id, source, { x, y, width, height }) {
    if (!images.has(id)) images.set(id, doc.openImage(Buffer.from(source.slice(22), 'base64')));
    doc.image(images.get(id), x, y, { width, height });
  }
  if (template.background) {
    doc.save().rect(0, 0, pageSize.width, pageSize.height).clip();
    drawImage('background', template.background.source, awardBackgroundBox(template.background));
    doc.restore();
  }
  if (template.frame !== false) {
    for (const { path, color, width } of frame) doc.path(path).lineWidth(width).stroke(color);
  }
  if (template.tower !== false) doc.fillColor(ink).path(awardTower).fill();
  doc.fillColor(ink);
  for (const field of awardItems(template, data)) {
    if (field.type === 'image') {
      drawImage(field.id, field.source, { x: field.x - field.width / 2, y: field.y,
        width: field.width, height: awardImageHeight(field) });
      continue;
    }
    const width = awardWidth(field);
    const x = field.x - width / 2;
    if (field.signature) doc.moveTo(x, field.y - 13).lineTo(x + width, field.y - 13).stroke(ink);
    doc.font(field.bold ? 'Helvetica-Bold' : 'Helvetica');
    field.text.forEach((value, i) => pdfLine(doc, value, field.y + i * field.size * 1.5, field.size, x, width));
  }
}

export function awardPreviewPdf(res, root, day, template, team) {
  const championship = root.championships.find((c) => c.id === day.series);
  const dates = awardDates(root, day).map(formatDate).join(' · ');
  const doc = new PDFDocument({ autoFirstPage: false, size: 'A4', margin: 0 });
  res.type('pdf');
  doc.pipe(res);
  awardPage(doc, template, awardSample(championship.name, dates, team), new Map());
  doc.fillColor('#444444').font('Helvetica-Bold');
  pdfLine(doc, 'MUSTER · KEINE OFFIZIELLE URKUNDE', 818, 10);
  doc.end();
}

export function archive(root, number) {
  return root.championships.flatMap((c) => {
    const days = resultDays({ series: c.id }, root);
    if (!days.some((d) => d.registrations[number]?.status === 'released') ||
        !days.every((d) => d.publication === 'final')) return [];
    const { places } = templateFor(root, c.id);
    const rows = board(root, days, number).groups.flatMap((g) =>
      [...g.scores, ...g.pending].filter((s) => s.mine).map((s) => ({
        name: g.name, kind: g.kind, category: g.category, club: s.club, rank: s.rank,
        result: s.status ?? `${formatRings(s.total, g.program)} Ringe`, award: s.rank <= places,
      })));
    return [{ event: days[0].id, year: c.year, title: c.name, rows }];
  }).sort((a, b) => b.year - a.year);
}

export function resultPdf(res, root, day, user, awards, query) {
  const days = resultDays(day, root);
  if (!days.includes(day) || days.some((d) => d.publication !== 'final')) return res.sendStatus(409);
  const template = templateFor(root, day.series);
  const title = root.championships.find((c) => c.id === day.series).name;
  const dates = days.map((d) => formatDate(d.config.event.date)).join(' · ');
  const personal = awards && user.role === 'member';
  const groups = board(day, days, user.number).groups
    .filter((g) => ['name', 'kind', 'category'].every((k) => !query[k] || g[k] === query[k]))
    .map((g) => ({ ...g, scores: g.scores.filter((s) => (!awards || s.rank <= template.places) &&
      (!(personal || query.mine === 'true') || s.mine) &&
      (!query.club || [s, ...(s.roster ?? [])].some((p) => p.club === query.club)) &&
      (!query.search || [s, ...(s.roster ?? [])].some((p) => p.name.toLowerCase().includes(String(query.search).trim().toLowerCase())))) }))
    .filter((g) => g.scores.length);
  if (!groups.length) return res.sendStatus(404);
  const doc = new PDFDocument({ autoFirstPage: false, size: 'A4', margin: 0 });
  res.attachment(`${awards ? 'Urkunden' : 'Ergebnisliste'}-${days[0].config.event.date}.pdf`);
  doc.pipe(res);
  const { ink } = awardStyle(template.style);
  const line = (...args) => pdfLine(doc, ...args);
  const images = new Map();
  for (const g of groups) {
    const subtitle = `${g.name} · ${g.category} · ${g.kind}`;
    const rings = (n) => formatRings(n, g.program);
    let y = 800;
    for (const s of g.scores) {
      if (awards) {
        awardPage(doc, template, { title, dates, subtitle, name: s.name, club: s.club, rank: s.rank, total: rings(s.total),
          roster: s.roster?.map((p) => `${p.name} · ${rings(p.total)} Ringe`) ?? [] }, images);
        continue;
      }
      if (y > 740) {
        doc.addPage().fillColor(ink).font('Helvetica-Bold');
        line(title, 40, 21);
        line(`Endgültige Gesamtwertung · ${dates}`, 72, 12);
        line(subtitle, 106, 17);
        line(programLabel(g.program), 132, 11);
        line('Platz', 165, 12, 42, 42);
        line('Name / Kameradschaft', 165, 12, 95, 360, 'left');
        line('Ringe', 165, 12, 468, 80, 'right');
        y = 192;
      }
      doc.font('Helvetica-Bold');
      line(s.rank, y, 13, 42, 42);
      line(`${s.name} · ${s.club}`, y, 13, 95, 360, 'left');
      line(rings(s.total), y, 13, 468, 80, 'right');
      doc.font('Helvetica');
      line(s.roster ? s.roster.map((p) => `${p.name} (${rings(p.total)})`).join(' · ') :
        s.series.map(rings).join(' · '), y + 20, 11, 95, 453, 'left');
      y += 50;
    }
  }
  doc.end();
}
