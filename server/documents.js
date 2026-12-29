import PDFDocument from 'pdfkit';
import { formatDate, formatFee, startOutage } from '../src/demo.js';
import QRCode from 'qrcode';
import { balance, invoiceLines, transfer } from '../src/billing.js';
import { starts } from './results.js';
import { startCards } from './startcards.js';

export function pdf(res, day, user, kind, query) {
  const { event, issuer } = day.config;
  const candidates = kind === 'cards' ? starts(day).filter((row) => !startOutage(row, day)) : day.members.flatMap((member) => {
    const registration = day.registrations[member.number];
    return registration?.invoice ? [{ member: { ...member, ...registration.identity }, registration }] : [];
  });
  const rows = candidates.filter(({ member, slot, startNumber }) =>
    (user.role !== 'member' || member.number === user.number) && (user.role !== 'club' || user.club === member.club) &&
    (!query.number || member.number === query.number) && (!query.slot || kind !== 'cards' || slot.id === query.slot) &&
    (kind !== 'cards' || query.start === undefined || startNumber === query.start))
    .filter((row) => kind !== 'reminder' || balance(row.registration, day.config).open);
  if (!rows.length) return res.sendStatus(404);
  const doc = new PDFDocument({ size: 'A4', margin: 48, autoFirstPage: false });
  if (kind === 'cards') {
    const name = rows.length === 1 ? `Startkarte-${rows[0].startNumber}` : `Startkarten-${event.date}`;
    res.type('pdf').set('Content-Disposition', `${query.print === '1' ? 'inline' : 'attachment'}; filename="${name}.pdf"`);
  } else res.attachment(`${kind}-${event.date}.pdf`);
  doc.pipe(res);
  function page(title) {
    doc.addPage().font('Helvetica-Bold').fillColor('#15574b').fontSize(23).text(title);
    doc.fontSize(13).text(`${event.title} · ${formatDate(event.date)}`).font('Helvetica').fillColor('#17372d')
      .fontSize(11).text(event.place).moveDown();
  }
  if (kind === 'cards') {
    startCards(doc, rows, event, query.paper === 'A5');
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
        const { number, cancelled } = registration.invoice;
        const amounts = balance(registration, day.config);
        open += amounts.open;
        const status = cancelled ? 'storniert' : amounts.open ? `offen: ${formatFee(amounts.open)}` :
          amounts.billed ? 'bezahlt' : 'kein offener Betrag';
        doc.text(`${number} · ${member.name} · ${formatFee(amounts.billed)} · ${status}` +
          (amounts.refund ? ` · zurückzuzahlen: ${formatFee(amounts.refund)}` : ''));
      }
      doc.moveDown().fontSize(15).text(`Offene Startgelder: ${formatFee(open)}`);
    }
  } else {
    const invoices = new Map(rows.map((r) => [r.member.number, r]));
    for (const { member, registration } of invoices.values()) {
      const invoice = registration.invoice;
      const { street, postalCode, city } = invoice.recipient ?? member;
      const credit = kind === 'credit' ? (query.credit ? invoice.credits.find((c) => c.number === query.credit) : invoice.cancelled) : null;
      const { open, received, refund } = balance(registration, day.config);
      page(`${credit ? query.credit ? 'Gutschrift' : 'Stornorechnung' : kind === 'reminder' ? 'Zahlungserinnerung' : 'Rechnung'} ${credit?.number ?? invoice.number}`);
      doc.text('MUSTER · Keine Zahlung erforderlich').moveDown()
        .text(`${issuer.name} · ${issuer.street} · ${issuer.postalCode} ${issuer.city}`).text(`Steuer-Nr.: ${issuer.taxId}`).moveDown()
        .text(`${member.name} · Mitglied ${member.number}`).text(street).text(`${postalCode} ${city}`).moveDown()
        .text(`Rechnungsdatum: ${formatDate(credit?.date ?? invoice.date)}`).moveDown();
      if (credit) doc.text(`Korrektur zu ${invoice.number}: ${credit.reason}`);
      const sign = credit ? -1 : 1;
      const credited = new Set(invoice.credits?.flatMap((c) => c.lines.map((line) => line.startNumber)));
      const lines = credit?.lines ?? invoiceLines(registration, day.config).filter((line) => !credit || !credited.has(line.startNumber));
      for (const { name, category, fee } of lines.filter((line) => line.fee)) {
        doc.text(`1 × Startgeld ${name} · ${category}     ${formatFee(sign * fee)}`);
      }
      const total = sign * lines.reduce((amount, { fee }) => amount + fee, 0);
      if (issuer.vatRate != null) {
        const net = Math.round(total / (1 + issuer.vatRate / 100));
        doc.moveDown().text(`Netto ${formatFee(net)} · Umsatzsteuer ${issuer.vatRate} %: ${formatFee(total - net)}`);
      }
      doc.moveDown().fontSize(15).text(`Gesamt: ${formatFee(total)}`).fontSize(11).text(issuer.taxNote);
      if (credit) continue;
      for (const item of invoice.credits ?? []) doc.moveDown().text(`${item.number} · Gutschrift ${formatFee(item.amount)}`);
      if (invoice.cancelled) doc.moveDown().text(`Storniert · ${invoice.cancelled.number}`);
      else doc.moveDown().text(`Bezahlt: ${formatFee(received)} · Offen: ${formatFee(open)}`);
      if (refund) doc.text(`Zurückzuzahlen: ${formatFee(refund)}`);
      if (open) {
        doc.text(`Fällig am ${formatDate(invoice.due)} · ${issuer.name}`)
          .text(`IBAN ${issuer.iban} · BIC ${issuer.bic}`).text(`Verwendungszweck: ${invoice.number}`);
        const payload = transfer(issuer, invoice, open);
        if (payload) {
          if (doc.y > 650) doc.addPage();
          const { modules } = QRCode.create(payload, { errorCorrectionLevel: 'M' });
          const unit = 120 / (modules.size + 8);
          doc.save().translate(48, doc.y).scale(unit).fillColor('black');
          for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) {
            if (modules.get(y, x)) doc.rect(x + 4, y + 4, 1, 1);
          }
          doc.fill().restore();
        }
      }
    }
  }
  doc.end();
}
