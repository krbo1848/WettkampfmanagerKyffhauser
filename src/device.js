import Papa from 'papaparse';
import { programLabel, shotSeries, sum, validScore } from './scoring.js';

export const deviceHeader = 'Ergebnis-ID;Datum;Startnummer;Disziplin;Stand;Wertung;Art;Werte;Gesamt';
export const deviceTypes = ['Elektronische Anlage', 'Auswertemaschine', 'Auswertungssoftware'];

// Keep source identifiers as strings, including leading zeroes.
export function deviceFile(text) {
  const parsed = Papa.parse(text.replace(/\r\n?/g, '\n'), { skipEmptyLines: 'greedy', transform: (s) => s.trim(),
    delimitersToGuess: [';', ',', '\t'], preview: 1002 });
  const [header, ...lines] = parsed.data;
  const fields = deviceHeader.split(';');
  if (parsed.errors.length || !lines.length || lines.length > 1000 || header.length !== fields.length ||
    !fields.every((field) => header.includes(field)) || lines.some((line) => line.length !== fields.length))
    throw new Error('Bitte die CSV-Vorlage mit 1 bis 1.000 vollständigen Zeilen verwenden.');
  const number = (s) => /^\d{1,4}([.,]\d)?$/.test(s) ? Number(s.replace(',', '.')) : null;
  const rows = lines.map((line) => {
    const [id, date, start, discipline, lane, mode, kind, values, total] = fields.map((f) => line[header.indexOf(f)]);
    return { id, date, start: start && start.padStart(6, '0'), discipline, lane, mode, kind,
      values: values.split(/\s+/).map(number), total: number(total) };
  });
  const ids = new Set(), duplicates = new Set();
  for (const { id, start } of rows) {
    for (const key of [`id:${id}`, start && `start:${start}`].filter(Boolean)) {
      if (ids.has(key)) duplicates.add(key);
      ids.add(key);
    }
  }
  return rows.map((record) => ({ record,
    duplicate: duplicates.has(`id:${record.id}`) || duplicates.has(`start:${record.start}`) }));
}

// Shared by preview and server. Only a missing start number allows a manual match.
export function checkDevice(record, row, date, used) {
  const { id, start, discipline, lane, mode, kind, values, total } = record;
  if (typeof id !== 'string' || !/^[A-Za-z0-9._:-]{1,80}$/.test(id)) return { error: 'Ergebnis-ID prüfen.' };
  if (record.date !== date) return { error: 'Anderer Wettkampftag. Datum prüfen.' };
  if (used.has(id)) return { error: `Bereits übernommen für Start ${used.get(id)}.` };
  if (!row || (start !== '' && start !== row.startNumber)) return { error: 'Keine passende Startnummer an diesem Tag.' };
  if (discipline !== row.discipline.id || (lane !== '' && lane !== String(row.lane)))
    return { error: 'Disziplin oder Stand stimmt nicht mit dem Startplan überein.' };
  if (row.absent || row.decision || row.scoringStarted || row.series?.length || row.shots?.length || row.deviceResult)
    return { error: 'Schon bearbeitet. Änderungen über die Startkarte vornehmen.' };
  const p = row.program;
  const single = kind === 'Schüsse';
  const limit = single ? { ...p, size: 1 } : p;
  if (mode !== (p.mode === 'whole' ? 'Ganz' : 'Zehntel') || (!single && kind !== 'Serien') ||
    !Array.isArray(values) || values.length !== p.blocks * (single ? p.size : 1) ||
    !values.every((n) => validScore(n, limit))) return { error: `Werte prüfen: ${programLabel(p)}.` };
  if (sum(values) !== total) return { error: 'Gesamt stimmt nicht mit der Summe überein.' };
  return single ? { shots: values, series: shotSeries(values, p) } : { series: values };
}
