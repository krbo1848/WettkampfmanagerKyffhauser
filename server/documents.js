import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { formatDate, formatFee, formatTime, totalFee } from '../src/demo.js';
import { starts, standings } from './results.js';

const guetersloh = ['lipu', 'lg', 'lg-su-frei', 'lga', 'lp', 'lpa', 'kk', 'kk-su-frei', 'kka', 'em',
  'sp-kk', 'sp-gk', 'fp', 'gk-k1', 'gk-k1a', 'gk-k1a-su', 'gk-k2a', 'gk-l3-su'];

export async function workbook(day, user) {
  const { event, disciplines } = day.config;
  const rows = starts(day, ['confirmed', 'released']).filter(({ member }) => user.role !== 'club' || member.club === user.club);
  const book = new ExcelJS.Workbook();
  const details = book.addWorksheet('Startliste');
  details.addRow(['Verein', 'Name', 'Mitglied-Nr.', 'Jahrgang', 'Disziplin', 'Klasse', 'Mannschaft', 'Datum', 'Start', 'Bereich', 'Stand', 'Kennung', 'Startgeld EUR']);
  const columns = /Siegen/i.test(event.place) || disciplines.every((d) => ['gk-l2', 'gk-l3', 'gk-l4'].includes(d.id))
    ? ['', '', 'gk-l2', 'gk-l3', 'gk-l4'] : [...guetersloh];
  for (const { id } of disciplines) if (!columns.includes(id)) columns.push(id);
  const clubs = new Map();
  for (const { member, slot, discipline, category, lane, team, weapon } of rows) {
    const year = Number(member.birthDate.slice(0, 4));
    details.addRow([member.club, member.name, member.number, year, discipline.name, category, team, formatDate(event.date),
      formatTime(slot.minutes), discipline.range, lane, weapon, discipline.fee / 100]);
    if (!clubs.has(member.club)) {
      const sheet = book.addWorksheet(`Meldebogen ${clubs.size + 1}`, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0 } });
      sheet.getCell('B3').value = `${event.title} · ${formatDate(event.date)}`;
      sheet.getCell('B4').value = event.place;
      sheet.getCell('A5').value = 'Landesverband';
      sheet.getCell('B5').value = 'Westfalen-Lippe';
      sheet.getCell('A7').value = 'Kameradschaft';
      sheet.getCell('B7').value = member.club;
      sheet.getRow(9).values = ['Name', 'Mitglied-Nr.', 'Jahrgang', 'Klasse', '', '', 'Samstag', 'Sonntag'];
      columns.forEach((id, i) => { sheet.getCell(10, i + 9).value = disciplines.find((d) => d.id === id)?.name ?? id.toUpperCase(); });
      sheet.getRow(10).height = 70;
      sheet.getRow(10).alignment = { wrapText: true, vertical: 'bottom' };
      sheet.getRow(13).height = 4;
      clubs.set(member.club, { sheet, entries: new Map() });
    }
    const { sheet, entries } = clubs.get(member.club);
    const key = JSON.stringify([member.number, category]);
    if (!entries.has(key)) {
      const weekday = new Date(event.date).getUTCDay();
      const row = sheet.getRow(entries.size + 14);
      row.values = [member.name, member.number, year, category, '', '', weekday === 6 ? 'X' : '', weekday === 0 ? 'X' : ''];
      entries.set(key, row);
    }
    entries.get(key).getCell(columns.indexOf(discipline.id) + 9).value = team || 'X';
  }
  for (const sheet of book.worksheets) {
    sheet.columns.forEach((column, i) => { column.width = i < 4 ? 25 : sheet === details ? 20 : 13; });
    sheet.getRow(sheet === details ? 1 : 9).font = { bold: true };
  }
  return book.xlsx.writeBuffer();
}

export function pdf(res, day, user, kind, query) {
  const { event, issuer } = day.config;
  const rows = starts(day).filter(({ member, slot }) =>
    (user.role !== 'member' || member.number === user.number) && (user.role !== 'club' || user.club === member.club) &&
    (!query.number || member.number === query.number) && (!query.slot || kind !== 'cards' || slot.id === query.slot));
  if (!rows.length) return res.sendStatus(404);
  const doc = new PDFDocument({ size: 'A4', margin: 48, autoFirstPage: false });
  res.attachment(`${kind}-${event.date}.pdf`);
  doc.pipe(res);
  function page(title) {
    doc.addPage().font('Helvetica-Bold').fillColor('#15574b').fontSize(23).text(title);
    doc.fontSize(13).text(`${event.title} · ${formatDate(event.date)}`).font('Helvetica').fillColor('#17372d')
      .fontSize(11).text(event.place).moveDown();
  }
  if (kind === 'cards') {
    for (const { member, slot, discipline, lane, category, team, targets } of rows) {
      page('Startkarte');
      doc.fontSize(17).text(member.name).fontSize(13).text(`${member.club} · Nr. ${member.number}`).moveDown()
        .text(`${discipline.name} · ${category} ${team ?? ''}`).text(`${discipline.range} · Stand ${lane}`)
        .text(`Kontrolle ${formatTime(slot.minutes - 30)} Uhr · Start ${formatTime(slot.minutes)} Uhr`).moveDown(2)
        .text(`Scheibennummern: ${targets || '__________________________________'}`);
    }
  } else if (kind === 'clubs') {
    const clubs = new Map();
    for (const { member, registration } of rows) {
      if (!clubs.has(member.club)) clubs.set(member.club, new Map());
      clubs.get(member.club).set(member.number, { member, registration });
    }
    for (const [club, entries] of clubs) {
      page('Vereinsabrechnung · Muster');
      doc.fontSize(15).text(club).fontSize(11).text('Sammelübersicht der Einzelrechnungen · keine zusätzliche Rechnung').moveDown();
      let open = 0;
      for (const { member, registration } of entries.values()) {
        const { number, paid, cancelled } = registration.invoice;
        const amount = totalFee(registration.entries, day.config);
        if (!paid && !cancelled) open += amount;
        doc.text(`${number} · ${member.name} · ${formatFee(amount)} · ${cancelled ? 'storniert' : paid ? 'bezahlt' : 'offen'}`);
      }
      doc.moveDown().fontSize(15).text(`Offene Startgelder: ${formatFee(open)}`);
    }
  } else if (kind === 'invoice' || kind === 'credit') {
    const invoices = new Map(rows.map((r) => [r.member.number, r]));
    for (const { member, registration } of invoices.values()) {
      const invoice = registration.invoice;
      const credit = kind === 'credit' ? invoice.cancelled : null;
      page(`${credit ? 'Stornorechnung' : 'Rechnung'} ${credit?.number ?? invoice.number}`);
      doc.text('MUSTER · Keine Zahlung erforderlich').moveDown()
        .text(`${issuer.name} · ${issuer.street} · ${issuer.postalCode} ${issuer.city}`).text(`Steuer-Nr.: ${issuer.taxId}`).moveDown()
        .text(`${member.name} · Mitglied ${member.number}`).text(member.street).text(`${member.postalCode} ${member.city}`).moveDown()
        .text(`Rechnungsdatum: ${formatDate(credit?.date ?? invoice.date)}`).moveDown();
      if (credit) doc.text(`Storno zu ${invoice.number}: ${credit.reason}`);
      const sign = credit ? -1 : 1;
      for (const row of rows.filter((r) => r.member.number === member.number && r.discipline.fee)) {
        doc.text(`1 × Startgeld ${row.discipline.name} · ${row.category}     ${formatFee(sign * row.discipline.fee)}`);
      }
      const total = sign * totalFee(registration.entries, day.config);
      if (issuer.vatRate != null) {
        const net = Math.round(total / (1 + issuer.vatRate / 100));
        doc.moveDown().text(`Netto ${formatFee(net)} · Umsatzsteuer ${issuer.vatRate} %: ${formatFee(total - net)}`);
      }
      doc.moveDown().fontSize(15).text(`Gesamt: ${formatFee(total)}`).fontSize(11).text(issuer.taxNote);
      if (!credit) doc.moveDown().text(`Überweisung bis ${formatDate(invoice.due)} an ${issuer.name}`)
        .text(`IBAN ${issuer.iban} · BIC ${issuer.bic}`).text(`Verwendungszweck: ${invoice.number}`);
    }
  } else {
    for (const group of standings(day)) {
      for (const score of group.scores.filter((s) => s.rank <= 3)) {
        page('Urkunde');
        doc.moveDown(5).fontSize(26).text(score.name, { align: 'center' }).fontSize(16).text(score.club, { align: 'center' })
          .moveDown(2).text(`${group.name} · ${group.category} · ${group.kind}`, { align: 'center' })
          .moveDown().fontSize(22).text(`${score.rank}. Platz · ${score.total} Ringe`, { align: 'center' });
      }
    }
  }
  doc.end();
}
