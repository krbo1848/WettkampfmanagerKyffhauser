import React, { useState } from 'react';
import Papa from 'papaparse';
import { formatTime, parseTime } from './demo';

const memberColumns = {
  Mitgliedsnummer: 'number', Geburtsdatum: 'birthDate', Name: 'name', Verein: 'club',
  'Straße': 'street', PLZ: 'postalCode', Ort: 'city',
};

function importMembers(text, existing) {
  const parsed = Papa.parse(text, { header: true, skipEmptyLines: 'greedy', transformHeader: (name) => name.trim() });
  if (parsed.errors.length) throw new Error('Die CSV-Datei konnte nicht vollständig gelesen werden.');
  if (Object.keys(memberColumns).some((column) => !parsed.meta.fields?.includes(column))) {
    throw new Error('Die CSV-Spalten stimmen nicht mit der Vorlage überein.');
  }
  const numbers = new Set(existing.map(({ number }) => number));
  if (!parsed.data.length) throw new Error('Die Datei enthält keine Mitglieder.');
  return parsed.data.map((row, index) => {
    const member = Object.fromEntries(Object.entries(memberColumns).map(([column, key]) => [key, row[column].trim()]));
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(member.birthDate)) {
      member.birthDate = member.birthDate.split('.').reverse().join('-');
    }
    const birth = new Date(`${member.birthDate}T00:00:00Z`);
    const invalidDate = Number.isNaN(birth.valueOf()) || birth.toISOString().slice(0, 10) !== member.birthDate;
    if (Object.values(member).some((value) => !value) || invalidDate) {
      throw new Error(`Datenzeile ${index + 1}: Bitte alle Felder und das Geburtsdatum als JJJJ-MM-TT oder TT.MM.JJJJ angeben.`);
    }
    if (numbers.has(member.number)) throw new Error(`Die Mitgliedsnummer ${member.number} ist bereits vorhanden oder doppelt angegeben.`);
    numbers.add(member.number);
    return member;
  });
}

function Members({ demo, save }) {
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    try {
      const members = importMembers(await file.text(), demo.members);
      if (save(members)) setNotice(`${members.length} Mitglieder importiert.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel spaced">
      <h2>Mitglieder importieren</h2>
      <p>UTF-8-CSV aus Excel oder der Vereinsverwaltung. Bitte nur Testdaten verwenden.</p>
      <p><a href={'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFFMitgliedsnummer;Geburtsdatum;Name;Verein;Straße;PLZ;Ort\r\n2001;1985-01-15;Chris Test;Testverein;Musterweg 1;33330;Gütersloh\r\n')} download="mitglieder-vorlage.csv">CSV-Vorlage herunterladen</a></p>
      <form className="import-form" onSubmit={submit}>
        <label>Mitgliederdatei <input required type="file" accept=".csv,text/csv" onChange={(event) => { setFile(event.target.files[0]); setNotice(''); }} /></label>
        <button className="button" disabled={!file || busy}>CSV importieren</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      <div className="table-scroll"><table>
        <thead><tr><th>Mitgliedsnummer</th><th>Name</th><th>Verein / Kameradschaft</th></tr></thead>
        <tbody>{demo.members.map((member) => <tr key={member.number}><td>{member.number}</td><td>{member.name}</td><td>{member.club}</td></tr>)}</tbody>
      </table></div>
    </section>
  );
}

function fields(section, specs) {
  return specs.map(([name, label, type = 'text', options = {}]) => (
    <label key={name}>{label}<input name={`${section}.${name}`} type={type} required {...options} /></label>
  ));
}

function readConfig(form, config, rows) {
  const value = (key) => String(form.get(key) ?? '').trim();
  const group = (name, keys) => Object.fromEntries(keys.map((key) => [key, value(`${name}.${key}`)]));
  const event = group('event', ['title', 'place', 'date']);
  const issuer = group('issuer', ['name', 'street', 'postalCode', 'city', 'taxId', 'iban', 'bic', 'paymentDays', 'taxNote', 'vatRate']);
  issuer.paymentDays = Number(issuer.paymentDays);
  issuer.vatRate = issuer.vatRate === '' ? null : Number(issuer.vatRate);
  if (Object.values(event).some((item) => !item) || !issuer.name || !issuer.street || !issuer.postalCode || !issuer.city || !issuer.taxId || !issuer.taxNote && issuer.vatRate === null) {
    throw new Error('Bitte die Anschriften, Veranstaltungsdaten und die Steuerangabe vollständig ausfüllen.');
  }

  const disciplines = [];
  const slots = [];
  for (const { id } of rows) {
    const values = group(id, ['name', 'range', 'category', 'capacity', 'duration', 'fee', 'times']);
    const { name, range, category } = values;
    const capacity = Number(values.capacity);
    const duration = Number(values.duration);
    if (!name || !range || !category) throw new Error('Bitte Name, Standbereich und Wertungsklasse je Disziplin ausfüllen.');
    const times = values.times.split(/[,;\s]+/).filter(Boolean);
    if (!times.length || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
      throw new Error(`${name}: Bitte Startzeiten im Format HH:MM durch Kommas trennen.`);
    }
    disciplines.push({ id, name, range, category, capacity, duration, fee: Math.round(Number(values.fee) * 100) });
    for (const time of times) {
      const minutes = parseTime(time);
      if (minutes + duration > 1440) throw new Error(`${name}: Ein Durchgang reicht über das Ende des Wettkampftags hinaus.`);
      const previous = config.slots.find((slot) => slot.disciplineId === id && slot.minutes === minutes);
      slots.push({
        id: previous?.id ?? `${id}-${minutes}`, disciplineId: id, minutes,
        occupied: previous?.occupied.filter((lane) => lane <= capacity) ?? [],
      });
    }
  }
  for (const [index, slot] of slots.entries()) {
    const discipline = disciplines.find(({ id }) => id === slot.disciplineId);
    const conflict = slots.slice(0, index).some((other) => {
      const previous = disciplines.find(({ id }) => id === other.disciplineId);
      return previous.range.toLowerCase() === discipline.range.toLowerCase()
        && slot.minutes < other.minutes + previous.duration && other.minutes < slot.minutes + discipline.duration;
    });
    if (conflict) throw new Error(`Durchgänge in ${discipline.range} überschneiden sich (${formatTime(slot.minutes)} Uhr).`);
  }
  return { event, issuer, disciplines, slots };
}

export default function Configuration({ demo, change }) {
  const { config } = demo;
  const locked = Object.values(demo.registrations).some(({ entries }) => entries.length);
  const [rows, setRows] = useState(config.disciplines);
  const [notice, setNotice] = useState('');

  function submit(event) {
    event.preventDefault();
    if (locked) return;
    try {
      if (change({ ...demo, config: readConfig(new FormData(event.currentTarget), config, rows) })) {
        setNotice('Konfiguration gespeichert.');
      }
    } catch (error) {
      setNotice(error.message);
    }
  }

  const issuerFields = [
    ['name', 'Rechnungsaussteller'], ['street', 'Straße und Hausnummer'], ['postalCode', 'Postleitzahl'],
    ['city', 'Ort'], ['taxId', 'Steuernummer oder USt-IdNr.'], ['paymentDays', 'Zahlungsziel in Tagen', 'number', { min: 0, max: 365 }],
    ['iban', 'IBAN', 'text', { required: false }], ['bic', 'BIC', 'text', { required: false }],
    ['vatRate', 'Umsatzsteuer in % (Startgelder brutto)', 'number', { min: 0, max: 100, step: '.01', required: false }],
    ['taxNote', 'Steuerhinweis (bei fehlendem Steuersatz)', 'text', { required: false }],
  ];

  return (
    <>
      <div className="page-heading"><div><div className="eyebrow">VERWALTUNG</div><h1>Konfiguration</h1><p>Wettkampf, Rechnungen und Mitgliederdaten für den Demobetrieb.</p></div></div>
      <Members demo={demo} save={(members) => change({ ...demo, members: [...demo.members, ...members] })} />
      {locked && <p className="notice spaced">Wettkampf und Rechnungsdaten sind gesperrt, solange Starts vorliegen. So ändern sich gebuchte Stände und Beträge nicht nachträglich.</p>}
      <form onSubmit={submit}>
        <fieldset className="configuration-set" disabled={locked}>
          <section className="panel spaced">
            <h2>Wettkampf</h2>
            <div className="fields">{fields('event', [['title', 'Veranstaltung'], ['place', 'Austragungsort'], ['date', 'Wettkampftag', 'date']].map(([key, label, type]) => [key, label, type, { defaultValue: config.event[key] }]))}</div>
          </section>
          <section className="panel spaced">
            <h2>Disziplinen, Durchgänge und Stände</h2>
            {rows.map((row) => (
              <fieldset key={row.id} className="discipline-settings">
                <legend>{row.name || 'Neue Disziplin'}</legend>
                <div className="fields">
                  {fields(row.id, [
                    ['name', 'Disziplin', 'text', { defaultValue: row.name }],
                    ['range', 'Standbereich', 'text', { defaultValue: row.range }],
                    ['category', 'Wertungsklasse', 'text', { defaultValue: row.category }],
                    ['capacity', 'Anzahl Stände', 'number', { min: 1, max: 100, defaultValue: row.capacity }],
                    ['duration', 'Dauer in Minuten', 'number', { min: 1, max: 720, defaultValue: row.duration }],
                    ['fee', 'Startgeld in Euro', 'number', { min: 0, max: 9999, step: '.01', defaultValue: (row.fee ?? 0) / 100 }],
                    ['times', 'Startzeiten (z. B. 09:00, 10:00)', 'text', { defaultValue: config.slots.filter(({ disciplineId }) => disciplineId === row.id).map(({ minutes }) => formatTime(minutes)).join(', ') }],
                  ])}
                </div>
                <button className="text-button" type="button" disabled={rows.length === 1} onClick={() => setRows(rows.filter(({ id }) => id !== row.id))}>Disziplin entfernen</button>
              </fieldset>
            ))}
            <button type="button" className="text-button" onClick={() => setRows([...rows, { id: crypto.randomUUID(), capacity: 10, duration: 45 }])}>Disziplin hinzufügen</button>
          </section>
          <section className="panel spaced">
            <h2>Rechnung und Überweisung</h2>
            <div className="fields">{fields('issuer', issuerFields.map(([key, label, type, options]) => [key, label, type, { ...options, defaultValue: config.issuer[key] ?? '' }]))}</div>
          </section>
          <button className="button">Konfiguration speichern</button>
        </fieldset>
        {notice && <p className="notice" role="status">{notice}</p>}
      </form>
    </>
  );
}
