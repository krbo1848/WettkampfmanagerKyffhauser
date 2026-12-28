import React, { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { invoiceLines, transfer } from './billing';
import { formatDate, formatFee } from './demo';

function Address({ name, street, postalCode, city }) {
  return <address><strong>{name}</strong><br />{street}<br />{postalCode} {city}</address>;
}

export default function Invoice({ config, member, invoice, entries }) {
  const { event, issuer } = config;
  const lines = invoiceLines({ entries, invoice }, config);
  const total = lines.reduce((amount, { fee }) => amount + fee, 0);
  const code = transfer(issuer, invoice, invoice.open);
  const canvas = useRef(null);
  useEffect(() => {
    if (code) QRCode.toCanvas(canvas.current, code, { width: 184, errorCorrectionLevel: 'M' });
  }, [code]);
  const rate = issuer.vatRate;
  const net = rate == null ? total : Math.round(total / (1 + rate / 100));
  return (
    <article className="invoice">
      <header className="invoice-header">
        <div><div className="eyebrow">MUSTER · KEINE ZAHLUNG ERFORDERLICH</div><h2>Rechnung</h2><p>{event.title}</p></div>
        <div><small>Rechnungsaussteller</small><Address {...issuer} /><small>Steuernummer / USt-IdNr.: {issuer.taxId}</small></div>
      </header>
      <div className="invoice-details">
        <div><small>Rechnungsempfänger</small><Address {...member} /></div>
        <dl>
          <div><dt>Rechnungsnummer</dt><dd>{invoice.number}</dd></div>
          <div><dt>Rechnungsdatum</dt><dd>{formatDate(invoice.date)}</dd></div>
          <div><dt>Leistungsdatum</dt><dd>{formatDate(event.date)}</dd></div>
          <div><dt>Mitgliedsnummer</dt><dd>{member.number}</dd></div>
        </dl>
      </div>
      <table className="invoice-items">
        <thead><tr><th>Leistung</th><th>Menge</th><th>Einzelpreis</th><th>Betrag</th></tr></thead>
        <tbody>
          {lines.filter(({ fee }) => fee > 0).map(({ startNumber, name, fee }) => (
            <tr key={startNumber}><td>Startgeld · {name}</td><td>1</td><td>{formatFee(fee)}</td><td>{formatFee(fee)}</td></tr>
          ))}
          {total === 0 && <tr><td>Keine gebührenpflichtigen Starts</td><td>–</td><td>–</td><td>{formatFee(0)}</td></tr>}
        </tbody>
      </table>
      {rate != null && <>
        <p className="invoice-total">Nettobetrag<strong>{formatFee(net)}</strong></p>
        <p className="invoice-total">Umsatzsteuer ({rate.toLocaleString('de-DE')} %)<strong>{formatFee(total - net)}</strong></p>
      </>}
      <p className="invoice-total"><strong>Gesamtbetrag</strong><strong>{formatFee(total)}</strong></p>
      {issuer.taxNote && <p className="form-detail">{issuer.taxNote}</p>}
      {invoice.credits?.map(({ number, amount }) => <p key={number}>Gutschrift {number}: {formatFee(amount)}</p>)}
      <p><strong>{invoice.cancelled ? 'Storniert' : `Bezahlt: ${formatFee(invoice.received)} · Offen: ${formatFee(invoice.open)}`}</strong></p>
      {invoice.refund > 0 && <p>Zurückzuzahlen: {formatFee(invoice.refund)}</p>}
      {invoice.open > 0 && <div className="invoice-payment">
        <h3>Zahlungsdaten für die Vorschau</h3>
        <dl>
          <div><dt>Zahlungsart</dt><dd>Überweisung</dd></div>
          <div><dt>Fällig am</dt><dd>{formatDate(invoice.due)}</dd></div>
          <div><dt>Kontoinhaber</dt><dd>{issuer.name}</dd></div>
          {issuer.iban && <div><dt>IBAN</dt><dd>{issuer.iban}</dd></div>}
          {issuer.bic && <div><dt>BIC</dt><dd>{issuer.bic}</dd></div>}
          <div><dt>Verwendungszweck</dt><dd>{invoice.number}</dd></div>
        </dl>
        {code && <canvas ref={canvas} aria-label="Überweisungs-QR-Code für den offenen Betrag" />}
      </div>}
    </article>
  );
}
