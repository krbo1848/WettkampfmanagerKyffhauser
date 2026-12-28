import { resolveEntry } from './demo.js';

export function invoiceLines(registration, config) {
  return registration.invoice?.lines ?? registration.entries.filter((entry) => !entry.invoiceEvent).map((entry) => {
    const { discipline } = resolveEntry(entry, config);
    return { startNumber: entry.startNumber, name: discipline.name, category: entry.category, fee: discipline.fee };
  });
}

export function balance(registration, config) {
  const { invoice } = registration;
  const amount = invoiceLines(registration, config).reduce((sum, { fee }) => sum + fee, 0);
  const received = invoice.payments?.reduce((sum, p) => sum + p.amount, 0) ?? (invoice.paid ? amount : 0);
  const billed = invoice.cancelled ? 0 : amount - (invoice.credits ?? []).reduce((sum, credit) => sum + credit.amount, 0);
  return { amount, received, billed, open: Math.max(0, billed - received), refund: Math.max(0, received - billed) };
}

export function transfer(issuer, invoice, cents) {
  const iban = issuer.iban.replace(/\s/g, '').toUpperCase();
  const bic = issuer.bic.replace(/\s/g, '').toUpperCase();
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 99999999999 || invoice.cancelled ||
      !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) || (iban.startsWith('DE') && iban.length !== 22) ||
      (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) ||
      !/^[^\r\n]{1,70}$/.test(issuer.name) || !/^[A-Z0-9-]{1,140}$/.test(invoice.number)) return '';
  let remainder = 0;
  for (const char of iban.slice(4) + iban.slice(0, 4)) {
    const n = parseInt(char, 36);
    remainder = (remainder * (n < 10 ? 10 : 100) + n) % 97;
  }
  if (remainder !== 1) return '';
  const payload = ['BCD', '002', '1', 'SCT', bic, issuer.name, iban, `EUR${(cents / 100).toFixed(2)}`, '', '', invoice.number].join('\n');
  return new TextEncoder().encode(payload).length <= 331 ? payload : '';
}

export function cents(text) {
  const value = String(text).trim();
  if (!/^\+?\d+(?:[,.]\d{1,2})?$/.test(value) && !/^\+?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(value)) return null;
  const amount = Math.round(Number(value.includes(',') ? value.replaceAll('.', '').replace(',', '.') : value) * 100);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export function matchInvoice(purpose, invoices) {
  const tokens = String(purpose).toUpperCase().match(/[A-Z0-9-]+/g) ?? [];
  const refs = tokens.filter((s) => /^[A-Z0-9]+-\d{4}-\d+$/.test(s));
  return refs.length === 1 ? invoices.find((i) => i.number === refs[0]) : undefined;
}
