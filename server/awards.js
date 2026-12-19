import PDFDocument from 'pdfkit';
import { formatDate } from '../src/demo.js';
import { formatRings, programLabel } from '../src/scoring.js';
import { board } from './results.js';
import { resultDays } from './publication.js';

export const templateFor = (root, id) => root.templates?.[id] ?? {
  places: 3, style: 'green', association: 'Kyffhäuserbund', left: 'Wettkampfleitung', right: 'Schießwart',
};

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
  const ink = template.style === 'blue' ? '#183758' : '#12584e';
  function line(value, y, size, x = 45, width = 505, align = 'center') {
    const label = String(value).replace(/\s+/g, ' ');
    doc.fontSize(size);
    const scale = Math.min(1, width / (doc.widthOfString(label) || 1));
    doc.save().translate(x, y).scale(scale, 1).text(label, 0, 0, { align, width: width / scale, lineBreak: false }).restore();
  }
  for (const g of groups) {
    const subtitle = `${g.name} · ${g.category} · ${g.kind}`;
    const rings = (n) => formatRings(n, g.program);
    let y = 800;
    for (const s of g.scores) {
      if (awards) {
        doc.addPage().rect(28, 28, 539, 786).lineWidth(3).stroke(ink)
          .rect(35, 35, 525, 772).lineWidth(1).stroke('#bb9239');
        doc.fillColor(ink).path('M277 62 h10 v8 h6 v-8 h10 v8 h6 v-8 h10 v17 l-5 5 v22 h-12 v-14 h-8 v14 h-12 v-22 l-5 -5 z').fill();
        doc.font('Helvetica-Bold');
        line(template.association, 125, 19);
        line('URKUNDE', 172, 44);
        line(title, 247, 23);
        doc.font('Helvetica');
        line(dates, 282, 14);
        line(subtitle, 324, 18);
        doc.font('Helvetica-Bold');
        line(s.name, 375, 30);
        line(s.club, 419, 21);
        doc.font('Helvetica');
        s.roster?.forEach((p, i) => line(`${p.name} · ${rings(p.total)} Ringe`, 465 + i * 24, 16));
        doc.font('Helvetica-Bold');
        line(`${s.rank}. Platz`, 558, 34);
        line(`${rings(s.total)} Ringe`, 609, 22);
        doc.font('Helvetica');
        for (const [i, text] of [template.left, template.right].entries()) {
          const x = 65 + i * 255;
          doc.moveTo(x, 731).lineTo(x + 210, 731).stroke(ink);
          line(text, 744, 13, x, 210);
        }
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
