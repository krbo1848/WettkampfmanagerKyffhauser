import Papa from 'papaparse';
import { cents, matchInvoice } from './billing.js';
import { berlinDate } from './demo.js';

export function statement(text, invoices) {
  const parsed = Papa.parse(text, {
    header: true, skipEmptyLines: 'greedy', transformHeader: (s) => s.trim().toLowerCase(),
    transform: (s) => s.trim(), delimitersToGuess: [';', ',', '\t'],
  });
  const columns = parsed.meta.fields ?? [];
  const id = ['buchungs-id', 'umsatz-id', 'transaktions-id'].find((s) => columns.includes(s));
  const date = ['buchungstag', 'buchungsdatum', 'datum'].find((s) => columns.includes(s));
  if (!id || !date || !columns.includes('verwendungszweck') || !columns.includes('betrag') ||
      parsed.errors.length || parsed.meta.renamedHeaders || !parsed.data.length || parsed.data.length > 1000)
    throw new Error('CSV mit Kopfzeile und 1 bis 1000 Buchungen prüfen. Benötigt: Buchungs-ID, Buchungstag, Verwendungszweck, Betrag.');
  const ids = new Set();
  const duplicates = new Set();
  for (const row of parsed.data) {
    if (ids.has(row[id])) duplicates.add(row[id]);
    ids.add(row[id]);
  }
  const today = berlinDate();
  return parsed.data.map((r) => {
    const purpose = r.verwendungszweck;
    const item = matchInvoice(purpose, invoices);
    const amount = cents(r.betrag);
    const currency = r.währung ?? r.waehrung ?? r.currency ?? 'EUR';
    const booked = r[date].replace(/^(\d\d)\.(\d\d)\.(\d{4})$/, '$3-$2-$1');
    const parsedDate = new Date(`${booked}T00:00:00Z`);
    const problem = !amount || currency !== 'EUR' || /^(S|SOLL)$/i.test(r['soll/haben'] ?? '') ? 'Kein Euro-Eingang' :
      !r[id] || duplicates.has(r[id]) || r[id].length > 250 ? 'Buchungs-ID fehlt oder doppelt' :
      !/^\d{4}-\d\d-\d\d$/.test(booked) || !Number.isFinite(parsedDate.valueOf()) ||
        parsedDate.toISOString().slice(0, 10) !== booked || booked > today ? 'Datum prüfen' :
      !item || purpose.length > 250 ? 'Keine eindeutige Rechnung an diesem Tag' :
      amount > item.open ? 'Betrag höher als offener Posten' : '';
    return { id: r[id], date: booked, purpose, number: item?.number, expected: item?.open, amount, problem };
  });
}
