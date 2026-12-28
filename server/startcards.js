import QRCode from 'qrcode';
import { controlTime, formatDate, formatTime } from '../src/demo.js';
import { programLabel } from '../src/scoring.js';

const ink = '#152c28';
const green = '#12584e';

function qr(doc, number) {
  // Keep the leading zeroes. Four blank modules surround the printed symbol.
  const { modules } = QRCode.create(number, { errorCorrectionLevel: 'H' });
  const unit = 84 / (modules.size + 8);
  doc.save().translate(320, 13).scale(unit).fillColor('black');
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x)) doc.rect(x + 4, y + 4, 1, 1);
    }
  }
  doc.fill().restore();
}

function card(doc, row, event) {
  const { member, slot, discipline, category, lane, team, teamClass, district, startNumber, program } = row;
  const width = 375;
  function text(value, x, y, maxWidth, size = 11, bold = false, color = ink) {
    const label = String(value).replace(/\s+/g, ' ').trim();
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
    if (doc.widthOfString(label) > maxWidth) {
      doc.fontSize(Math.max(8, size * maxWidth / doc.widthOfString(label)));
    }
    let end = label.length;
    while (end && doc.widthOfString(label.slice(0, end) + (end < label.length ? '...' : '')) > maxWidth) end--;
    doc.text(label.slice(0, end) + (end < label.length ? '...' : ''), x, y, { lineBreak: false });
  }
  function line(x, y, to) {
    doc.moveTo(x, y).lineTo(to, y).stroke(ink);
  }
  function check(x, title, marked) {
    doc.rect(x, 293, 12, 12).stroke(ink);
    if (marked) doc.moveTo(x + 2, 299).lineTo(x + 5, 303).lineTo(x + 11, 294).stroke(ink);
    text(title, x + 17, 295, 139, 10, true);
  }

  doc.lineWidth(0.8);
  qr(doc, startNumber);
  text('KYFFHÄUSERBUND   /   STARTKARTE', 22, 24, 290, 12, true, green);
  text(event.title, 22, 45, 296, 15, true);
  text(`Nr. ${startNumber}`, 22, 67, 296, 22, true);
  text(`Kartenversion ${row.cardVersion ?? 1}${row.cardVersion > 1 ? ' · ersetzt frühere Karten' : ''}`, 22, 86, 296, 8, true);
  line(22, 96, 397);
  text(member.name, 22, 105, width, 19, true);
  text(member.club, 22, 129, width, 12);
  text(discipline.name, 22, 151, width, 15, true, green);
  text(`Klasse: ${category}   /   ${discipline.range}`, 22, 171, width, 12);
  text(team ? `Mannschaft: ${district ? `KV ${district}` : member.club} ${team}${teamClass ? ` · ${teamClass}` : ''}` :
    'Einzelstart', 22, 189, width);
  text(`${formatDate(event.date)}   /   ${event.place}`, 22, 208, width, 12, true);

  const control = controlTime(slot, event);
  const times = [
    [control < 0 ? 'KONTROLLE · VORTAG' : 'KONTROLLE', formatTime(control)],
    ['START', formatTime(slot.minutes)], ['STAND', lane],
  ];
  times.forEach(([title, value], i) => {
    const x = 22 + i * 125;
    doc.rect(x, 230, 125, 50).fillAndStroke('#eff5f3', green);
    text(title, x + 10, 237, 105, 10, true, green);
    text(value, x + 10, 251, 105, 20, true);
  });
  check(22, 'Anwesend', row.present);
  check(121, 'Waffe in Ordnung', row.checked);
  check(264, 'Nicht angetreten', row.absent);
  text('Stempel Waffenkontrolle', 22, 313, 145, 11, true, green);
  doc.rect(22, 328, 145, 86).stroke(ink);
  text('SCHEIBENNUMMERN', 179, 313, 218, 11, true, green);
  if (row.targets) {
    // Preserve every number on a reprint, even for long lists without spaces.
    const label = row.targets.replace(/\s+/g, ' ');
    for (let i = 0; i < label.length; i += 30) {
      text(label.slice(i, i + 30), 179, 329 + i / 30 * 14, 218, 11, true);
    }
  } else {
    text('Von', 179, 342, 25);
    line(203, 354, 281);
    text('bis', 289, 342, 20);
    line(310, 354, 397);
    text('Weitere', 179, 368, 49);
    line(224, 380, 397);
  }
  text('Standaufsicht', 179, 394, 85);
  line(256, 406, 397);

  text('AUSWERTUNG', 22, 421, 100, 11, true, green);
  text(programLabel(program), 127, 421, 270, 11, true);
  const columns = Math.ceil(program.blocks / Math.ceil(program.blocks / 5));
  const height = Math.min(42, 94 / Math.ceil(program.blocks / columns));
  for (let i = 0; i < program.blocks; i++) {
    const x = 22 + (i % columns) * width / columns;
    const y = 440 + Math.floor(i / columns) * height;
    doc.rect(x, y, width / columns, height).stroke(ink);
    text(height < 30 ? `${i + 1}.` : `${i + 1}. Serie`, x + 4, y + 4, width / columns - 8, 9);
  }
  const bottom = 440 + Math.ceil(program.blocks / columns) * height + 21;
  text('Gesamt', 22, bottom, 60, 12, true);
  line(74, bottom + 12, 189);
  text('Geprüft', 202, bottom, 53, 12, true);
  line(253, bottom + 12, 397);
}

export function startCards(doc, rows, event, a5) {
  const perPage = a5 ? 1 : 2;
  rows.forEach((row, i) => {
    if (i % perPage === 0) {
      doc.addPage({ size: a5 ? 'A5' : 'A4', layout: a5 ? 'portrait' : 'landscape', margin: 0 });
      if (!a5) {
        const x = doc.page.width / 2;
        doc.save().dash(4, { space: 4 }).lineWidth(0.5).moveTo(x, 16).lineTo(x, doc.page.height - 16).stroke('#888888').restore();
      }
    }
    doc.save().translate((i % perPage) * doc.page.width / perPage, 0);
    card(doc, row, event);
    doc.restore();
  });
}
