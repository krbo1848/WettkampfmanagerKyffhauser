import React, { useState } from 'react';
import Papa from 'papaparse';
import { formatTime, hasLane, parseTime, rangeKey } from './demo';
import { standplans } from './standplans';
import { withLimits } from './limits';
import { kyffhaeuserTemplates } from './kyffhaeuser-rules';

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
    const division = (row.Geschlecht ?? '').trim().toLowerCase();
    member.email = (row['E-Mail'] ?? '').trim();
    member.division = ({ weiblich: 'w', männlich: 'm', divers: 'd' })[division] ?? division;
    if (!['', 'w', 'm', 'd'].includes(member.division)) {
      throw new Error(`Datenzeile ${index + 1}: Für Geschlecht bitte w, m, d oder leer verwenden.`);
    }
    numbers.add(member.number);
    return member;
  });
}

function Members({ demo, save, changeDivision, command }) {
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    try {
      const members = importMembers(await file.text(), demo.members);
      if (await save(members)) setNotice(`${members.length} Mitglieder importiert.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel spaced">
      <h2>Mitglieder importieren</h2>
      <p>UTF-8-CSV mit Testdaten. Für getrennte Wertungen wird die Spalte „Geschlecht“ benötigt (w, m oder d). Ein fehlender Eintrag wird nicht aus dem Namen abgeleitet.</p>
      <p><a href={'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFFMitgliedsnummer;Geburtsdatum;Name;Verein;Straße;PLZ;Ort;Geschlecht;E-Mail\r\n2001;1985-01-15;Chris Test;Testverein;Musterweg 1;33330;Gütersloh;w;test@example.org\r\n')} download="mitglieder-vorlage.csv">CSV-Vorlage herunterladen</a></p>
      <form className="import-form" onSubmit={submit}>
        <label>Mitgliederdatei <input required type="file" accept=".csv,text/csv" onChange={(event) => { setFile(event.target.files[0]); setNotice(''); }} /></label>
        <button className="button" disabled={!file || busy}>CSV importieren</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      <div className="table-scroll"><table>
        <thead><tr><th>Mitgliedsnummer</th><th>Name</th><th>Verein / Kameradschaft</th><th>Geschlecht</th><th>Portalzugang</th></tr></thead>
        <tbody>{demo.members.map((member) => (
          <tr key={member.number}>
            <td>{member.number}</td><td>{member.name}</td><td>{member.club}</td>
            <td><select aria-label={`Geschlecht für ${member.name}`} value={member.division ?? ''}
              onChange={(event) => changeDivision({ number: member.number, division: event.target.value })}>
              <option value="">Nicht hinterlegt</option>
              <option value="w">Weiblich</option>
              <option value="m">Männlich</option>
              <option value="d">Divers</option>
            </select></td>
            <td><form className="import-form" onSubmit={(e) => {
              e.preventDefault();
              const v = Object.fromEntries(new FormData(e.currentTarget));
              if (v.role !== 'delete' || window.confirm(`${member.name} aus allen Wettkampftagen löschen?`)) {
                command('/access', { ...v, number: member.number });
              }
            }}>
              <input aria-label={`E-Mail ${member.name}`} type="email" name="email" defaultValue={member.email} placeholder="E-Mail" />
              <select name="role" aria-label={`Rolle ${member.name}`} defaultValue={member.access ?? 'member'}>
                <option value="member">Mitglied</option><option value="club">Vereinsschießwart</option>
                <option value="state">Landesschießwart</option><option value="admin">Verwaltung</option>
                <option value="disabled">Gesperrt</option><option value="delete">Löschen</option>
              </select>
              <button className="text-button">Speichern</button>
            </form></td>
          </tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

function fields(section, specs) {
  return specs.map(([name, label, type = 'text', options = {}]) => (
    <label key={name}>{label}{type === 'textarea' ?
      <textarea name={`${section}.${name}`} rows="3" required {...options} /> :
      <input name={`${section}.${name}`} type={type} required {...options} />}</label>
  ));
}

function readConfig(form, config, rows, ranges, blocks) {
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
  Object.assign(event, group('event', ['reportUntil', 'reviewUntil', 'submitUntil', 'resultsUntil']));
  event.buffer = Number(value('event.buffer'));
  const slots = [];
  if (new Set(ranges.map(({ name }) => rangeKey(name))).size !== ranges.length) {
    throw new Error('Stände: Bitte jeden Standbereich nur einmal anlegen.');
  }
  for (const area of ranges) {
    if (!rows.some((row) => row.area === area.id)) throw new Error(`${area.name}: Bitte eine Disziplin zuordnen oder den leeren Bereich entfernen.`);
  }
  for (const { id, reference, note, area, classes, times } of rows) {
    const values = group(id, ['name', 'duration', 'fee']);
    const { name } = values;
    const selected = ranges.find((item) => item.id === area);
    const range = selected.name.trim();
    const capacity = Number(selected.capacity);
    const firstLane = Number(selected.firstLane);
    const duration = Number(values.duration);
    if (!name || !range) throw new Error('Bitte Name und Standbereich je Disziplin ausfüllen.');
    const rules = classes.map(({ name, min, max, division, minAgeOnDate, fee, minimum, teamMinimum, manual }) => ({
      name: name.trim(), min: Number(min), max: max === '' || max == null ? null : Number(max),
      fee: fee === '' || fee == null ? null : Number(fee), minimum: Number(minimum || 0),
      manual: !!manual, teamMinimum: Number(teamMinimum || 0),
      division: division ?? 'offen', minAgeOnDate: minAgeOnDate === '' || minAgeOnDate == null ? null : Number(minAgeOnDate),
    }));
    disciplines.push({ id, name, range, classes: rules, firstLane, capacity, duration, fee: Math.round(Number(values.fee) * 100), reference, note });
    for (const time of times) {
      const minutes = parseTime(time);
      if (minutes + duration > 1440) throw new Error(`${name}: Ein Durchgang reicht über das Ende des Wettkampftags hinaus.`);
      const previous = config.slots.find((slot) => slot.disciplineId === id && slot.minutes === minutes);
      slots.push({
        id: previous?.id ?? crypto.randomUUID(), disciplineId: id, minutes,
        occupied: previous?.occupied.filter((lane) => hasLane({ firstLane, capacity }, lane)) ?? [],
      });
    }
  }
  return { event, issuer, disciplines, slots, blocks: blocks.map((block) => ({
    range: ranges.find((area) => area.id === block.area)?.name.trim(), lane: Number(block.lane),
    start: parseTime(block.start), end: parseTime(block.end),
  })) };
}

const sections = ['Wettkampf', 'Stände', 'Disziplinen', 'Startzeiten', 'Standpläne 2026', 'Rechnung', 'Mitglieder'];
const blankClass = { name: '', min: 0, max: null, division: 'offen' };

function PlanArchive({ rows, locked, useTimes }) {
  const [index, setIndex] = useState(0);
  const [club, setClub] = useState('');
  const [target, setTarget] = useState('');
  const plan = standplans[index];
  const clubs = [...new Set(plan.rows.flat().filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
  const gap = Math.min(...plan.times.slice(1).map((time, i) => parseTime(time) - parseTime(plan.times[i])));
  return <section className="panel spaced">
    <h2>Standeinteilung nach Kameradschaft</h2>
    <p>Vorlagen aus den PDF-Plänen 2026. Ein Strich bedeutet „kein Eintrag“ und sagt nichts über die aktuelle Buchbarkeit aus.</p>
    <div className="fields">
      <label>Standplan<select value={index} onChange={(e) => { setIndex(Number(e.target.value)); setClub(''); }}>
        {standplans.map(({ label }, i) => <option key={label} value={i}>{label}</option>)}
      </select></label>
      <label>Kameradschaft hervorheben<select value={club} onChange={(e) => setClub(e.target.value)}>
        <option value="">Alle Kameradschaften</option>
        {clubs.map((name) => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    {club && <p>{club}: {plan.rows.flat().filter((name) => name === club).length} Standbelegungen</p>}
    <div className="table-scroll"><table className="plan-grid" aria-label={plan.label}>
      <thead><tr><th>Startzeit</th>{Array.from({ length: plan.count }, (_, i) =>
        <th key={i}>Stand {i + 1}{plan.count === 4 && <small>{i === 3 ? '50 m' : '100 m'}</small>}</th>)}</tr></thead>
      <tbody>{plan.times.map((time, i) => <React.Fragment key={time}>
        {plan.changeover?.before === time && <tr><td className="changeover" colSpan={plan.count + 1}>{plan.changeover.text}</td></tr>}
        <tr><th scope="row">{time}</th>{plan.rows[i].map((name, j) =>
          <td key={j} className={club && name === club ? 'highlight' : ''}>{name || '–'}</td>)}</tr>
      </React.Fragment>)}</tbody>
    </table></div>
    <p>Nur Startzeiten übernehmen. Datum, Standnummern, Dauer und Vereinsbelegungen werden nicht übertragen. Kürzester Abstand: {gap} Minuten.</p>
    <div className="fields"><label>Zieldisziplin<select disabled={locked} value={target} onChange={(e) => setTarget(e.target.value)}>
      <option value="">Disziplin auswählen</option>
      {rows.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label></div>
    <button className="button" disabled={locked || !rows.some(({ id }) => id === target)}
      onClick={() => useTimes(target, plan.times, gap)}>Startzeiten im Entwurf ersetzen</button>
  </section>;
}

function ClassEditor({ rules, change }) {
  return <details className="class-editor">
    <summary>{rules.length} Wertungsklassen anzeigen und bearbeiten</summary>
    <p>Alter im Wettkampfjahr. „Bis“ leer lassen für unbegrenzt. „Am Starttag“ gilt nur bei zusätzlichem Mindestalter.</p>
    {rules.map((rule, index) => {
      const update = (key) => (event) => change(rules.map((item, i) => i === index ? { ...item, [key]: event.target.value } : item));
      return <div key={index} className="fields rule-row">
        <label>Klasse<input required value={rule.name} onChange={update('name')} /></label>
        <label>Von<input required type="number" min="0" max="120" value={rule.min} onChange={update('min')} /></label>
        <label>Bis<input type="number" min={rule.min} max="120" value={rule.max ?? ''} onChange={update('max')} /></label>
        <label>Wertung<select value={rule.division ?? 'offen'} onChange={update('division')}>
          <option value="offen">Offen</option><option value="w">Weiblich</option><option value="m">Männlich</option><option value="d">Divers</option>
        </select></label>
        <label>Am Starttag<input type="number" min="0" max="120" value={rule.minAgeOnDate ?? ''} onChange={update('minAgeOnDate')} /></label>
        <label>Startgeld (€)<input type="number" min="0" step=".01" placeholder="Standard" value={rule.fee == null ? '' : rule.fee / 100}
          onChange={(e) => change(rules.map((item, i) => i === index ? { ...item, fee: e.target.value === '' ? null : Math.round(e.target.value * 100) } : item))} /></label>
        <label>Qualifikation (Ringe)<input type="number" min="0" step=".1" value={rule.minimum ?? ''} onChange={update('minimum')} /></label>
        <label>Teamlimit<input type="number" min="0" step=".1" value={rule.teamMinimum ?? ''} onChange={update('teamMinimum')} /></label>
        <label>Nur mit Nachweis<input type="checkbox" checked={!!rule.manual} onChange={(e) => change(rules.map((item, i) => i === index ? { ...item, manual: e.target.checked } : item))} /></label>
        <button type="button" className="text-button" disabled={rules.length === 1} onClick={() => change(rules.filter((_, i) => i !== index))}>Entfernen</button>
      </div>;
    })}
      <button className="text-button" type="button" onClick={() => change([...rules, blankClass])}>+ Klasse hinzufügen</button>
      <button className="text-button" type="button" onClick={() => change([...rules, { ...blankClass, name: 'Beh I', min: 18, manual: true }])}>+ Sonderklasse mit Nachweis</button>
  </details>;
}

export default function Configuration({ demo, saveConfig, saveMembers, changeDivision, command }) {
  const { config } = demo;
  const locked = demo.configurationLocked;
  const [section, setSection] = useState('Wettkampf');
  const [ranges, setRanges] = useState(() => [...new Map(config.disciplines.map(({ range, capacity, firstLane = 1 }) =>
    [rangeKey(range), { id: rangeKey(range), name: range, capacity, firstLane }])).values()]);
  const [rows, setRows] = useState(() => config.disciplines.map((row) => ({
    ...row, area: rangeKey(row.range),
    times: config.slots.filter(({ disciplineId }) => disciplineId === row.id).map(({ minutes }) => formatTime(minutes)).sort(),
  })));
  const [templateId, setTemplateId] = useState('');
  const [blocks, setBlocks] = useState(() => (config.blocks ?? []).map((b) => ({
    area: rangeKey(b.range), lane: b.lane, start: formatTime(b.start), end: formatTime(b.end),
  })));
  const [notice, setNotice] = useState('');
  const updateRow = (id, patch) => setRows(rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  const updateRange = (id, patch) => setRanges(ranges.map((area) => area.id === id ? { ...area, ...patch } : area));
  function addRow(template = { id: crypto.randomUUID(), name: '', classes: [blankClass] }) {
    setRows([...rows, { ...template, area: ranges[0].id, duration: 45, times: ['09:00'] }]);
    setTemplateId('');
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (locked) return;
    try {
      if (await saveConfig(readConfig(new FormData(event.currentTarget), config, rows, ranges, blocks))) {
        setNotice('Konfiguration gespeichert.');
      } else setNotice('Nicht gespeichert. Bitte den Hinweis oben beachten.');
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
      <div className="page-heading"><div><div className="eyebrow">VERWALTUNG</div><h1>Konfiguration</h1></div></div>
      <nav className="config-nav" aria-label="Konfigurationsbereiche">
        {sections.map((name) => <button key={name} aria-current={section === name ? 'page' : undefined} onClick={() => setSection(name)}>{name}</button>)}
      </nav>
      {section === 'Mitglieder' && <Members demo={demo} save={saveMembers} changeDivision={changeDivision} command={command} />}
      <div hidden={section !== 'Standpläne 2026'}>
        <PlanArchive rows={rows} locked={locked} useTimes={(id, times, gap) => {
          updateRow(id, { times });
          setSection('Startzeiten');
          setNotice(`Zeiten übernommen. Bitte unter „Disziplinen“ die Dauer prüfen (maximal ${gap} Minuten) und anschließend speichern.`);
        }} />
      </div>
      <form hidden={section === 'Mitglieder' || section === 'Standpläne 2026'} onSubmit={submit} onChange={() => setNotice('')} onInvalidCapture={(event) => {
        event.preventDefault();
        const field = event.target;
        if (field !== field.form.querySelector('input:invalid, select:invalid')) return;
        setSection(field.closest('section').dataset.section);
        const details = field.closest('details');
        if (details) details.open = true;
        setNotice(field.validationMessage);
        requestAnimationFrame(() => field.focus());
      }}>
        {locked && <p className="notice spaced">Wettkampf und Rechnungsdaten sind gesperrt, solange Starts vorliegen. So ändern sich gebuchte Stände und Beträge nicht nachträglich.</p>}
        <fieldset className="configuration-set" disabled={locked}>
          <section className="panel spaced" data-section="Wettkampf" hidden={section !== 'Wettkampf'}>
            <h2>Wettkampf</h2>
            <div className="fields">{fields('event', [['title', 'Veranstaltung'], ['place', 'Austragungsort'], ['date', 'Wettkampftag', 'date']].map(([key, label, type]) => [key, label, type, { defaultValue: config.event[key] }]))}</div>
            <h3>Fristen und gemeinsame Waffen</h3>
            <p>Fristen gelten einschließlich des gewählten Tages (deutsche Zeit). Nach der Vereinsprüffrist werden ungeprüfte Reservierungen wieder zu Entwürfen.</p>
            <div className="fields">
              {fields('event', [['reportUntil', 'Meldeschluss'], ['reviewUntil', 'Vereinsprüfung bis'], ['submitUntil', 'Offizielle Abgabe'], ['resultsUntil', 'Ergebnisabgabe']]
                .map(([key, label]) => [key, label, 'date', { required: false, defaultValue: config.event[key] ?? '' }]))}
              <label>Übergabezeit in Minuten<input type="number" min="0" max="240" name="event.buffer" defaultValue={config.event.buffer ?? 0} /></label>
            </div>
          </section>
          <section className="panel spaced" data-section="Stände" hidden={section !== 'Stände'}>
            <h2>Standbereiche</h2>
            <p>Jeden Bereich einmal anlegen. Alle zugeordneten Disziplinen teilen sich dieselben Standnummern, auch bei versetzten Startzeiten.</p>
            {ranges.map((area) => {
              const assigned = rows.filter((row) => row.area === area.id);
              return <fieldset key={area.id} className="discipline-settings">
                <legend>{area.name || 'Neuer Bereich'}</legend>
                <div className="fields">
                  <label>Standbereich<input required value={area.name} placeholder="z. B. Luftdruck 10 m" onChange={(e) => updateRange(area.id, { name: e.target.value })} /></label>
                  <label>Erste Standnummer<input required type="number" min="1" max="999" value={area.firstLane} onChange={(e) => updateRange(area.id, { firstLane: e.target.value })} /></label>
                  <label>Anzahl Stände<input required type="number" min="1" max="100" value={area.capacity} onChange={(e) => updateRange(area.id, { capacity: e.target.value })} /></label>
                </div>
                <p>{assigned.length ? `Stand ${area.firstLane}${area.capacity > 1 ? `–${Number(area.firstLane) + Number(area.capacity) - 1}` : ''}: ${assigned.map((row) => row.name).join(' · ')}` : 'Noch keine Disziplin zugeordnet.'}</p>
                {assigned.length ? <button type="button" className="text-button" onClick={() => setSection('Disziplinen')}>Zuordnung ändern</button> :
                  <button type="button" className="text-button" onClick={() => setRanges(ranges.filter(({ id }) => id !== area.id))}>Bereich entfernen</button>}
              </fieldset>;
            })}
            <button type="button" className="text-button" onClick={() => setRanges([...ranges, { id: crypto.randomUUID(), name: '', firstLane: 1, capacity: 10 }])}>+ Standbereich hinzufügen</button>
            <h3>Umbauten und Sperrzeiten</h3>
            {blocks.map((block, index) => {
              const edit = (key) => (e) => setBlocks(blocks.map((b, i) => i === index ? { ...b, [key]: e.target.value } : b));
              return <div key={index} className="fields">
                <label>Bereich<select required value={block.area} onChange={edit('area')}>
                  {ranges.map((a) => <option value={a.id} key={a.id}>{a.name}</option>)}
                </select></label>
                <label>Standnummer (0 = alle)<input required type="number" min="0" value={block.lane} onChange={edit('lane')} /></label>
                <label>Von<input required type="time" value={block.start} onChange={edit('start')} /></label>
                <label>Bis<input required type="time" value={block.end} onChange={edit('end')} /></label>
                <button type="button" className="text-button" onClick={() => setBlocks(blocks.filter((_, i) => i !== index))}>Sperrung entfernen</button>
              </div>;
            })}
            <button type="button" className="text-button" onClick={() => setBlocks([...blocks, { area: ranges[0].id, lane: 0, start: '12:00', end: '12:30' }])}>+ Sperrzeit hinzufügen</button>
          </section>
          <section className="panel spaced" data-section="Disziplinen" hidden={section !== 'Disziplinen'}>
            <h2>Disziplinen und Klassen</h2>
            <p>Für parallele Starts wie Luftgewehr und Luftpistole denselben Standbereich auswählen.</p>
            <button type="button" className="text-button" onClick={() => {
              if (!window.confirm('Ringlimits für passende Standardklassen aus der BM-Tabelle 2026 ersetzen?')) return;
              setRows(rows.map((row) => ({ ...row, classes: withLimits(row.id, row.classes) })));
              setNotice('Limits für passende Klassen von LG, LP, KK, EM, SP, LG-A und KK-A übernommen. Bitte vor dem Speichern prüfen.');
            }}>Qualifikationslimits BM 2026 übernehmen</button>
            <div className="fields">
              <label>Kyffhäuser-Vorlage (BM 2026)
                <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                  <option value="">Disziplin auswählen</option>
                  {kyffhaeuserTemplates.filter(({ id }) => !rows.some((row) => row.id === id)).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            </div>
            <button type="button" className="button" disabled={!templateId} onClick={() => addRow(kyffhaeuserTemplates.find(({ id }) => id === templateId))}>Aus Vorlage hinzufügen</button>
            {rows.map((row) => (
              <fieldset key={row.id} className="discipline-settings">
                <legend>{row.name || 'Neue Disziplin'}</legend>
                {row.reference && <p>Vorlage: {row.reference}{row.note && ` · ${row.note}`}</p>}
                <div className="fields">
                  <label>Disziplin<input name={`${row.id}.name`} required value={row.name} onChange={(e) => updateRow(row.id, { name: e.target.value })} /></label>
                  <label>Standbereich<select value={row.area} onChange={(e) => updateRow(row.id, { area: e.target.value })}>
                    {ranges.map(({ id, name, capacity }) => <option key={id} value={id}>{name} · {capacity} Stände</option>)}
                  </select></label>
                  {fields(row.id, [
                    ['duration', 'Dauer in Minuten', 'number', { min: 1, max: 720, defaultValue: row.duration }],
                    ['fee', 'Startgeld in Euro', 'number', { min: 0, max: 9999, step: '.01', defaultValue: (row.fee ?? 0) / 100 }],
                  ])}
                </div>
                <ClassEditor rules={row.classes} change={(classes) => updateRow(row.id, { classes })} />
                <button className="text-button" type="button" disabled={rows.length === 1} onClick={() => setRows(rows.filter(({ id }) => id !== row.id))}>Disziplin entfernen</button>
              </fieldset>
            ))}
            <button type="button" className="text-button" onClick={() => addRow()}>+ Eigene Disziplin hinzufügen</button>
          </section>
          <section className="panel spaced" data-section="Startzeiten" hidden={section !== 'Startzeiten'}>
            <h2>Startzeiten</h2>
            <p>Gleiche Zeiten sind bei verschiedenen Disziplinen möglich. Jede Standnummer ist während eines Starts nur einmal buchbar.</p>
            {rows.map((row) => <fieldset className="discipline-settings" key={row.id}>
              <legend>{row.name} · {ranges.find(({ id }) => id === row.area).name}</legend>
              <div className="time-list">
                {row.times.map((time, index) => <div key={index}>
                  <input aria-label={`Startzeit ${index + 1} ${row.name}`} type="time" required value={time}
                    onChange={(e) => updateRow(row.id, { times: row.times.map((t, i) => index === i ? e.target.value : t) })} />
                  {row.times.length > 1 && <button aria-label={`${time} entfernen`} type="button" className="text-button"
                    onClick={() => updateRow(row.id, { times: row.times.filter((_, i) => index !== i) })}>×</button>}
                </div>)}
                <button type="button" className="text-button" onClick={() => updateRow(row.id, { times: [...row.times, ''] })}>+ Startzeit</button>
              </div>
              {rows.length > 1 && <select aria-label={`Startzeiten für ${row.name} übernehmen`} value="" onChange={(e) =>
                updateRow(row.id, { times: rows.find(({ id }) => id === e.target.value).times })}>
                <option disabled value="">Zeiten übernehmen von …</option>
                {rows.filter(({ id }) => id !== row.id).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>}
            </fieldset>)}
          </section>
          <section className="panel spaced" data-section="Rechnung" hidden={section !== 'Rechnung'}>
            <h2>Rechnung und Überweisung</h2>
            <div className="fields">{fields('issuer', issuerFields.map(([key, label, type, options]) => [key, label, type, { ...options, defaultValue: config.issuer[key] ?? '' }]))}</div>
          </section>
          <button className="button">Alle Einstellungen speichern</button>
        </fieldset>
        {notice && <p className="notice" role="status">{notice}</p>}
      </form>
    </>
  );
}
