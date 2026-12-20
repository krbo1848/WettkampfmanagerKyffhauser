import React, { useEffect, useRef, useState } from 'react';
import Papa from 'papaparse';
import { roleNames } from './roles';
import { formatDate, formatFee, formatTime, hasLane, parseTime, rangeKey } from './demo';
import { standplans } from './standplans';
import { withLimits } from './limits';
import { maxBlock, modes, programFor, programLabel, standardProgram } from './scoring';
import { inspectRules, ruleProfile } from './rulebook';
import { disciplineGuide, guideFields } from './discipline-guide';
import { ReviewRecord, RuleAmendment, RuleNotes, RuleReview } from './RuleReview';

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
  const people = new Map(existing.map((member) => [member.number, member]));
  const numbers = new Set();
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
    if (!/^\d{1,20}$/.test(member.number) || numbers.has(member.number)) {
      throw new Error(`Datenzeile ${index + 1}: Die Mitgliedsnummer ist ungültig oder doppelt angegeben.`);
    }
    const division = (row.Geschlecht ?? '').trim().toLowerCase();
    member.email = (row['E-Mail'] ?? '').trim();
    member.division = ({ weiblich: 'w', männlich: 'm', divers: 'd' })[division] ?? division;
    if (!['', 'w', 'm', 'd'].includes(member.division)) {
      throw new Error(`Datenzeile ${index + 1}: Für Geschlecht bitte w, m, d oder leer verwenden.`);
    }
    const previous = people.get(member.number);
    if (previous) {
      if (row.Aktion?.trim().toLowerCase() !== 'aktualisieren' || previous.club !== member.club) {
        throw new Error(`Mitglied ${member.number}: Für Änderungen „Aktualisieren“ angeben. Kameradschaftswechsel separat erfassen.`);
      }
      member.update = true;
      member.profileVersion = previous.profileVersion ?? 0;
    } else if (row.Aktion?.trim() && row.Aktion.trim().toLowerCase() !== 'neu') {
      throw new Error(`Mitglied ${member.number}: Keine vorhandene Mitgliedsnummer für die Änderung gefunden.`);
    }
    numbers.add(member.number);
    return member;
  });
}

const organizationNames = { bund: 'Bund', land: 'Landesverband', district: 'Kreisverband', club: 'Kameradschaft' };

function Organizations({ demo, command }) {
  const [kind, setKind] = useState('land');
  const parents = { land: ['bund'], district: ['land'], club: ['land', 'district'] }[kind];
  return <details className="panel spaced">
    <summary>Verbandsstruktur pflegen</summary>
    <p>Für eine kreisfreie Kameradschaft den Landesverband direkt auswählen. Bestehende Kameradschaften mit ihrem bisherigen Namen hinterlegen.</p>
    <form className="fields" onSubmit={(event) => {
      event.preventDefault();
      command('/organization', { ...Object.fromEntries(new FormData(event.currentTarget)), kind });
    }}>
      <label>Ebene<select value={kind} onChange={(e) => setKind(e.target.value)}>
        {Object.keys(organizationNames).filter((key) => key !== 'bund').map((key) => <option key={key} value={key}>{organizationNames[key]}</option>)}
      </select></label>
      <label>Name<input name="name" required maxLength={250} /></label>
      <label>Gehört zu<select name="parent" key={kind} required defaultValue="">
        <option value="">Bitte auswählen</option>
        {demo.organizations.filter((org) => parents.includes(org.kind)).map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
      </select></label>
      <button className="button">Organisation hinzufügen</button>
    </form>
    <ul>{demo.organizations.filter((org) => org.parent).map((org) => <li key={org.id}>
      {org.name} ({organizationNames[org.kind]}) → {demo.organizations.find((parent) => parent.id === org.parent)?.name}
    </li>)}</ul>
  </details>;
}

function Membership({ demo, member, command }) {
  return <details>
    <summary>{member.membership?.at(-1)?.until ? 'Ausgetreten' : member.club} · Zugehörigkeit</summary>
    <ul>{(member.membership ?? [{ club: member.club }]).map(({ club, from, until }) => <li key={`${club}:${from}`}>
      {club}{from && ` · seit ${formatDate(from)}`}{until && ` · beendet am ${formatDate(until)}`}
    </li>)}</ul>
    {member.number !== demo.session.number && <form key={member.profileVersion} onSubmit={(event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      command('/membership', { ...values, organization: values.organization === 'exit' ? '' : values.organization,
        number: member.number, profileVersion: member.profileVersion ?? 0 });
    }}>
      <label>Neue Kameradschaft oder Austritt<select name="organization" required defaultValue="choose">
        <option value="choose" disabled>Bitte auswählen</option>
        {!member.membership?.at(-1)?.until && <option value="exit">Austritt</option>}
        {demo.organizations.filter((org) => org.kind === 'club' && (org.name !== member.club || member.membership?.at(-1)?.until))
          .map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
      </select></label>
      <label>Wirksam ab<input name="date" type="date" required /></label>
      <label>Begründung<input name="reason" required maxLength={250} /></label>
      <button className="button">Zugehörigkeit ändern</button>
    </form>}
  </details>;
}

function Members({ demo, save, validate, changeDivision, command }) {
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    try {
      if (!preview) {
        const members = importMembers(await file.text(), demo.members);
        if (members.length > 1000) throw new Error('Bitte bis zu 1.000 Mitglieder pro Datei importieren.');
        await validate(members);
        setPreview(members);
        setNotice('');
      } else if (await save(preview)) {
        setNotice(`${preview.length} Mitgliederdatensätze gespeichert.`);
        setPreview(null);
        setFile(null);
        event.target.reset();
      }
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <><Organizations demo={demo} command={command} /><section className="panel spaced">
      <h2>Mitglieder importieren</h2>
      <p>UTF-8-CSV. In „Aktion“ für vorhandene Nummern „Aktualisieren“ eintragen. Das aktualisiert Name, Anschrift und eine angegebene E-Mail. Wechsel und Austritt erfasst du in der Mitgliederliste.</p>
      <p><a href={'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFFMitgliedsnummer;Geburtsdatum;Name;Verein;Straße;PLZ;Ort;Geschlecht;E-Mail;Aktion\r\n2001;1985-01-15;Chris Test;Testverein;Musterweg 1;33330;Gütersloh;w;test@example.org;Neu\r\n')} download="mitglieder-vorlage.csv">CSV-Vorlage herunterladen</a></p>
      <form className="import-form" onSubmit={submit}>
        <label>Mitgliederdatei <input required type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => { setFile(event.target.files[0]); setNotice(''); setPreview(null); }} /></label>
        {preview && <details open><summary>{preview.length} Datensätze zur Prüfung</summary>
          <ul>{preview.map((m) => <li key={m.number}>{m.update ? 'Aktualisieren' : 'Neu'} · {m.number} · {m.name} · {m.club}</li>)}</ul>
        </details>}
        <button className="button" disabled={!file || busy}>{preview ? 'Import bestätigen' : 'Datei prüfen'}</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      <div className="table-scroll"><table>
        <thead><tr><th>Mitgliedsnummer</th><th>Name</th><th>Verein / Kameradschaft</th><th>Geschlecht</th><th>Portalzugang</th></tr></thead>
        <tbody>{demo.members.map((member) => (
          <tr key={member.number}>
            <td>{member.number}</td><td>{member.name}</td><td><Membership demo={demo} member={member} command={command} /></td>
            <td><select aria-label={`Geschlecht für ${member.name}`} value={member.division ?? ''}
              onChange={(event) => changeDivision({ number: member.number, division: event.target.value })}>
              <option value="">Nicht hinterlegt</option>
              <option value="w">Weiblich</option>
              <option value="m">Männlich</option>
              <option value="d">Divers</option>
            </select></td>
            <td>{member.number === demo.session.number ? 'Eigenes Konto' : <details>
              <summary>{(member.roles ?? [member.access ?? 'member']).map((r) => roleNames[r] ?? 'Gesperrt').join(', ')}</summary>
              <form key={JSON.stringify([member.email, member.roles])} onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const roles = form.get('status') === 'active' ? form.getAll('roles') : [form.get('status')];
              if (!roles.length) return setNotice('Bitte mindestens eine Aufgabe auswählen.');
              const v = { role: roles[0], roles, email: form.get('email') };
              if (v.role !== 'delete' || window.confirm(`${member.name} aus allen Wettkampftagen löschen?`)) {
                if (await command('/access', { ...v, number: member.number })) setNotice(`${member.name}: Zugang aktualisiert.`);
              }
            }}>
              <input aria-label={`E-Mail ${member.name}`} type="email" name="email" defaultValue={member.email} placeholder="E-Mail" />
              {Object.entries(roleNames).map(([id, name]) => <label className="checkbox" key={id}>
                <input type="checkbox" name="roles" value={id} defaultChecked={(member.roles ?? [member.access ?? 'member']).includes(id)} />{name}</label>)}
              <select name="status" aria-label={`Zugang ${member.name}`} defaultValue={member.access === 'disabled' ? 'disabled' : 'active'}>
                <option value="active">Aktiv</option>
                <option value="disabled">Gesperrt</option><option value="delete">Löschen</option>
              </select>
              <button className="button">Speichern</button>
            </form></details>}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </section></>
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
  for (const key of ['controlLead', 'travel']) {
    const minutes = value(`event.${key}`);
    if (minutes !== '') event[key] = Number(minutes);
  }
  const slots = [];
  if (new Set(ranges.map(({ name }) => rangeKey(name))).size !== ranges.length) {
    throw new Error('Stände: Bitte jeden Standbereich nur einmal anlegen.');
  }
  for (const area of ranges) {
    if (!rows.some((row) => row.area === area.id)) throw new Error(`${area.name}: Bitte eine Disziplin zuordnen oder den leeren Bereich entfernen.`);
  }
  for (const { id, reference, note, area, classes, times, program, definition } of rows) {
    const values = group(id, ['name', 'duration', 'fee']);
    const { name } = values;
    const selected = ranges.find((item) => item.id === area);
    const range = selected.name.trim();
    const capacity = Number(selected.capacity);
    const firstLane = Number(selected.firstLane);
    const duration = Number(values.duration);
    if (!name || !range) throw new Error('Bitte Name und Standbereich je Disziplin ausfüllen.');
    const rules = classes.map(({ name, min, max, division, minAgeOnDate, fee, minimum, teamMinimum, manual, mode, blocks }) => ({
      ...(mode && { mode }), ...(blocks && { blocks: Number(blocks) }),
      name: name.trim(), min: Number(min), max: max === '' || max == null ? null : Number(max),
      fee: fee === '' || fee == null ? null : Number(fee), minimum: Number(minimum || 0),
      manual: !!manual, teamMinimum: Number(teamMinimum || 0),
      division: division ?? 'offen', minAgeOnDate: minAgeOnDate === '' || minAgeOnDate == null ? null : Number(minAgeOnDate),
    }));
    disciplines.push({ id, name, range, classes: rules, program, firstLane, capacity, duration,
      fee: Math.round(Number(values.fee) * 100), reference, note,
      ...(definition && { definition: Object.fromEntries(guideFields.map(([key]) => [key, definition[key]?.trim() ?? ''])) }) });
    for (const time of times) {
      const minutes = parseTime(time);
      if (minutes < (event.controlLead ?? 0)) throw new Error(`${name}: Die Kontrolle muss am Wettkampftag liegen.`);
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

const sections = ['Wettkampf', 'Disziplinen', 'Stände', 'Startzeiten', 'Startgelder', 'Fristen', 'Übersicht'];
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

function ProgramEditor({ program, change }) {
  const field = (key) => (e) => change({ ...program, [key]: e.target.value });
  return <details className="class-editor">
    <summary>{programLabel(program)} · Programm ändern</summary>
    <p>Maximal {maxBlock(program).toLocaleString('de-DE')} Ringe je Serie, insgesamt {(maxBlock(program) * program.blocks).toLocaleString('de-DE')} Ringe. Abweichungen für einzelne Klassen stehen unter „Wertungsklassen“.</p>
    <div className="fields">
      <label>Serien<input type="number" required min="1" max="20" value={program.blocks || ''}
        onChange={(e) => change({ ...program, blocks: Number(e.target.value) })} /></label>
      <label>Schuss je Serie<select value={program.size} onChange={(e) => change({ ...program, size: Number(e.target.value) })}>
        <option>5</option><option>10</option></select></label>
      <label>Ringwertung<select value={program.mode} onChange={field('mode')}>
        {Object.entries(modes).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label>Stand der Sportordnung<input required maxLength={250} value={program.version} onChange={field('version')} /></label>
    </div>
  </details>;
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
        <label>Serien<input type="number" min="1" max="20" placeholder="Standard" value={rule.blocks ?? ''} onChange={update('blocks')} /></label>
        <label>Ringwertung<select value={rule.mode ?? ''} onChange={update('mode')}>
          <option value="">Wie Disziplin</option>
          {Object.entries(modes).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        <label>Qualifikation (Ringe)<input type="number" min="0" step=".1" value={rule.minimum ?? ''} onChange={update('minimum')} /></label>
        <label>Teamlimit<input type="number" min="0" step=".1" value={rule.teamMinimum ?? ''} onChange={update('teamMinimum')} /></label>
        <label>Nur mit Nachweis<input type="checkbox" checked={!!rule.manual} onChange={(e) => change(rules.map((item, i) => i === index ? { ...item, manual: e.target.checked } : item))} /></label>
        <button type="button" className="text-button" disabled={rules.length === 1} onClick={() => change(rules.filter((_, i) => i !== index))}>Entfernen</button>
      </div>;
    })}
      <button className="text-button" type="button" onClick={() => change([...rules, blankClass])}>+ Klasse hinzufügen</button>
      <button className="text-button" type="button" onClick={() => change([...rules, { ...blankClass, min: 18, manual: true }])}>+ Sonderklasse mit Nachweis</button>
  </details>;
}

export default function Configuration({ demo, saveConfig, saveMembers, validateMembers, changeDivision, command, navigate, membersOnly }) {
  const [config] = useState(demo.config);
  const [configVersion] = useState(demo.configVersion);
  const changed = configVersion !== demo.configVersion;
  const locked = demo.configurationLocked;
  const championship = demo.championships.find((c) => c.id === demo.series);
  const profile = ruleProfile(championship);
  const templates = profile.templates;
  const key = `setup:${demo.session.number}:${demo.eventId}`;
  const [saved] = useState(() => {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null');
    return !locked && data?.base === configVersion ? data : null;
  });
  const form = useRef(null);
  const heading = useRef(null);
  const [section, setSection] = useState(saved?.section ?? 'Wettkampf');
  const step = sections.indexOf(section);
  const [values, setValues] = useState(saved?.values ?? {});
  const [preview, setPreview] = useState(null);
  const [review, setReview] = useState(() => saved?.review ?? { decisions: Object.fromEntries(
    (demo.ruleReview?.disciplines ?? []).map(({ id, blocked }) => [id, { blocked }])) });
  const [dirty, setDirty] = useState(!!saved);
  const [ranges, setRanges] = useState(() => saved?.ranges ?? [...new Map(config.disciplines.map(({ range, capacity, firstLane = 1 }) =>
    [rangeKey(range), { id: rangeKey(range), name: range, capacity, firstLane }])).values()]);
  const [rows, setRows] = useState(() => saved?.rows?.every((row) => row.program) ? saved.rows : config.disciplines.map((row) => ({
    ...row, area: rangeKey(row.range),
    times: config.slots.filter(({ disciplineId }) => disciplineId === row.id).map(({ minutes }) => formatTime(minutes)).sort(),
  })));
  const [templateId, setTemplateId] = useState('');
  const [blocks, setBlocks] = useState(() => saved?.blocks ?? (config.blocks ?? []).map((b) => ({
    area: rangeKey(b.range), lane: b.lane, start: formatTime(b.start), end: formatTime(b.end),
  })));
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!dirty || locked) return;
    sessionStorage.setItem(key, JSON.stringify({ base: configVersion, values, rows, ranges, blocks, review,
      section: step >= 0 && step < 6 ? section : 'Fristen' }));
  }, [dirty, locked, key, values, rows, ranges, blocks, review, section, step, configVersion]);

  function go(name) {
    setSection(name);
    setNotice('');
    requestAnimationFrame(() => heading.current?.focus());
  }
  const updateRow = (id, patch) => setRows(rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  const updateRange = (id, patch) => setRanges(ranges.map((area) => area.id === id ? { ...area, ...patch } : area));
  function addRow(template = { id: crypto.randomUUID(), name: '', classes: [blankClass], program: { ...standardProgram(''), version: 'Eigene Ausschreibung' } }) {
    setRows([...rows, { ...template, area: ranges[0].id, duration: template.duration ?? 45, times: ['09:00'] }]);
    setTemplateId('');
    setNotice('');
  }

  function advance() {
    if (locked) {
      setPreview(config);
      return go(sections[step + 1]);
    }
    const field = form.current.querySelector(`${step === 5 ? '' : `section[data-section="${section}"] `}:is(input, select, textarea):invalid`);
    if (field) {
      go(field.closest('section').dataset.section);
      const details = field.closest('details');
      if (details) details.open = true;
      requestAnimationFrame(() => field.reportValidity());
      return;
    }
    if (section === 'Stände') {
      const empty = ranges.find((area) => !rows.some((row) => row.area === area.id));
      if (empty) return setNotice(`${empty.name}: Bitte eine Disziplin zuordnen oder den Bereich entfernen.`);
    }
    if (section === 'Startzeiten') {
      for (const row of rows) {
        const times = row.times.map(parseTime).sort((a, b) => a - b);
        const duration = Number(form.current.elements.namedItem(`${row.id}.duration`).value);
        if (times.some((t, i) => t + duration > 1440 || (i && t < times[i - 1] + duration)))
          return setNotice(`${row.name}: Bitte mindestens ${duration} Minuten Abstand lassen und vor Mitternacht enden.`);
      }
      if (blocks.some((b) => b.start >= b.end)) return setNotice('Bitte das Ende der Pause nach dem Beginn wählen.');
    }
    if (step < 5) return go(sections[step + 1]);
    try {
      const next = readConfig(new FormData(form.current), config, rows, ranges, blocks);
      const { reportUntil, reviewUntil } = next.event;
      if (reportUntil && reviewUntil && reportUntil > reviewUntil) return setNotice('Die Vereinsprüfung darf nicht vor dem Meldeschluss enden.');
      setPreview(next);
      setReview({ ...review, confirmed: false });
      go('Übersicht');
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function publish() {
    if (changed) return setNotice('Eine andere Person hat die Einstellungen geändert. Bitte öffne den Wettkampf erneut und prüfe die Änderungen.');
    if (locked || !preview) return;
    if (!review.confirmed || !review.authority?.trim()) return setNotice('Bitte die verantwortliche Stelle eintragen und die Prüfung bestätigen.');
    const report = inspectRules(profile, preview);
    if (report.deadlines.length && !review.deadlineDecision?.trim()) return setNotice('Bitte die Entscheidung zu den Fristen eintragen.');
    const missing = report.disciplines.find((d) => d.issues.length && !review.decisions?.[d.id]?.blocked && !review.decisions?.[d.id]?.reason?.trim());
    if (missing) return setNotice(`${preview.disciplines.find((d) => d.id === missing.id).name}: Bitte Entscheidung eintragen oder zurückstellen.`);
    if (demo.ruleReview && !review.change?.trim()) return setNotice('Bitte die Änderung am Regelstand begründen.');
    if (!window.confirm(`${preview.event.title} am ${formatDate(preview.event.date)} jetzt für alle sichtbar speichern?`)) return;
    if (await saveConfig({ ...preview, configVersion, review })) {
      setDirty(false);
      sessionStorage.removeItem(key);
      go('Fertig');
    } else setNotice('Nicht gespeichert. Bitte den Hinweis oben beachten.');
  }

  const issuerFields = [
    ['name', 'Rechnungsaussteller'], ['street', 'Straße und Hausnummer'], ['postalCode', 'Postleitzahl'],
    ['city', 'Ort'], ['taxId', 'Steuernummer oder USt-IdNr.'], ['paymentDays', 'Zahlungsziel in Tagen', 'number', { min: 0, max: 365 }],
    ['iban', 'IBAN', 'text', { required: false }], ['bic', 'BIC', 'text', { required: false }],
    ['vatRate', 'Umsatzsteuer in % (Startgelder brutto)', 'number', { min: 0, max: 100, step: '.01', required: false }],
    ['taxNote', 'Steuerhinweis (bei fehlendem Steuersatz)', 'text', { required: false }],
  ];

  if (membersOnly) return <Members demo={demo} save={saveMembers} validate={validateMembers} changeDivision={changeDivision} command={command} />;
  return (
    <>
      <div className="page-heading"><div><h1 ref={heading} tabIndex={-1}>{step < 0 ? section : 'Wettkampf einrichten'}</h1>
        {step >= 0 && <p className="step-count">Schritt {step + 1} von 7 · {section}</p>}
        {demo.unpublished && <p>Entwurf · Nur die Verwaltung sieht diesen Termin.</p>}
        {dirty && !locked && <p>Zwischengespeichert, solange dieser Tab geöffnet bleibt.</p>}
      </div></div>
      {section === 'Fertig' && <section className="panel"><h2>Der Termin ist veröffentlicht.</h2>
        <p>{demo.config.event.title} · {formatDate(demo.config.event.date)} · {demo.config.event.place}</p>
        <button className="button" onClick={() => navigate('calendar')}>Zum Kalender</button></section>}
      <div hidden={section !== 'Standpläne 2026'}>
        <button className="text-button" onClick={() => go('Startzeiten')}>← Zurück zu den Startzeiten</button>
        <PlanArchive rows={rows} locked={locked} useTimes={(id, times, gap) => {
          updateRow(id, { times });
          setDirty(true);
          go('Startzeiten');
          setNotice(`Zeiten übernommen. Bitte die Dauer prüfen (maximal ${gap} Minuten).`);
        }} />
      </div>
      {step === 0 && <section className="panel spaced">
        <h2>{profile.title}</h2>
        <p>{profile.source ?? 'Aktuelle Ausschreibung und Regelstand bitte selbst hinterlegen.'}</p>
        <ReviewRecord review={demo.ruleReview} />
        <RuleNotes demo={demo} />
        <RuleAmendment demo={demo} command={command} />
        {demo.ruleReview?.disciplines.filter((d) => d.blocked).map((d) => <form key={d.id} onSubmit={(e) => {
          e.preventDefault();
          command('/rule-clearance', { configVersion: demo.configVersion, id: d.id, reason: new FormData(e.target).get('reason') });
        }}>
          <p className="notice">{config.disciplines.find((item) => item.id === d.id)?.name} ist zurückgestellt. {d.issues.join(' ')}</p>
          {!demo.archived && !demo.ruleStarts?.some((s) => s.status === 'released') && <><label>Entscheidung mit Fundstelle und zuständiger Stelle<input name="reason" required maxLength={250} /></label>
            <button className="button">Unveränderte Disziplin freigeben</button></>}
        </form>)}
        {changed && <p className="notice">Regelstand geändert. Zum Bearbeiten den Termin erneut im Kalender öffnen.</p>}
      </section>}
      <form ref={form} hidden={step < 0} noValidate onSubmit={(e) => { e.preventDefault(); if (step < 6) advance(); }}
        onClick={(e) => { if (e.target.closest('fieldset button')) setDirty(true); }}
        onChange={(e) => {
          setNotice('');
          setDirty(true);
          if (e.target.name) setValues({ ...values, [e.target.name]: e.target.value });
      }}>
        {locked && <p className="notice spaced">Dieser Termin ist archiviert oder hat bereits Anmeldungen. Du kannst die Angaben ansehen oder im Kalender eine Kopie anlegen.</p>}
        <fieldset className="configuration-set" disabled={locked}>
          <section className="panel spaced" data-section="Wettkampf" hidden={section !== 'Wettkampf'}>
            <h2>Wann und wo findet der Wettkampf statt?</h2>
            <div className="fields">{fields('event', [['title', 'Veranstaltung'], ['place', 'Austragungsort'], ['date', 'Wettkampftag', 'date']].map(([key, label, type]) => [key, label, type, { defaultValue: values[`event.${key}`] ?? config.event[key] }]))}</div>
          </section>
          <section className="panel spaced" data-section="Fristen" hidden={section !== 'Fristen'}>
            <h2>Bis wann kann man sich anmelden?</h2>
            <p>Ohne Datum gilt keine automatische Frist.</p>
            <p>Fristen gelten einschließlich des gewählten Tages (deutsche Zeit). Nach der Vereinsprüffrist werden ungeprüfte Reservierungen wieder zu Entwürfen.</p>
            <div className="fields">
              {fields('event', [['reportUntil', 'Meldeschluss'], ['reviewUntil', 'Vereinsprüfung bis'], ['submitUntil', 'Offizielle Abgabe'], ['resultsUntil', 'Ergebnisabgabe']]
                .map(([key, label]) => [key, label, 'date', { required: false, defaultValue: values[`event.${key}`] ?? config.event[key] ?? '' }]))}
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
                {!assigned.length && <button type="button" className="text-button" onClick={() => {
                  if (blocks.some((b) => b.area === area.id) && !window.confirm('Auch die Pausen dieses Bereichs löschen?')) return;
                  setBlocks(blocks.filter((b) => b.area !== area.id));
                  setRanges(ranges.filter(({ id }) => id !== area.id));
                }}>Bereich entfernen</button>}
              </fieldset>;
            })}
            <button type="button" className="text-button" onClick={() => setRanges([...ranges, { id: crypto.randomUUID(), name: '', firstLane: 1, capacity: 10 }])}>+ Standbereich hinzufügen</button>
            <h3>Wo wird geschossen?</h3>
            <div className="fields">{rows.map((row) => <label key={row.id}>{row.name}
              <select value={row.area} onChange={(e) => updateRow(row.id, { area: e.target.value })}>
                {ranges.map(({ id, name, capacity }) => <option key={id} value={id}>{name} · {capacity} Stände</option>)}
              </select></label>)}</div>
          </section>
          <section className="panel spaced" data-section="Startzeiten" hidden={section !== 'Startzeiten'}>
             <h2>Kontrolle, Wege und Pausen</h2>
             <div className="fields">
               <label>Kontrolle: Minuten vor dem Start
                 <input type="number" min="0" max="240" name="event.controlLead"
                   defaultValue={values['event.controlLead'] ?? config.event.controlLead ?? ''} placeholder="30 (wie bisher)" />
               </label>
               <label>Wegezeit zwischen Bereichen oder Orten (Minuten)
                 <input type="number" min="0" max="240" name="event.travel"
                   defaultValue={values['event.travel'] ?? config.event.travel ?? ''} placeholder="0" />
               </label>
             </div>
             <p>Trägst du eine Kontrollzeit ein, hält das Portal diese Zeit bei eigenen Starts und gemeinsam genutzten Waffen frei. Ohne Eintrag bleibt die bisherige Planung mit 30 Minuten auf der Startkarte erhalten.</p>
             <label>Wie viele Minuten braucht die Waffenübergabe? <input type="number" min="0" max="240" name="event.buffer" defaultValue={values['event.buffer'] ?? config.event.buffer ?? 0} /></label>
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
            <button type="button" className="text-button" onClick={() => setBlocks([...blocks, { area: ranges[0].id, lane: 0, start: '12:00', end: '12:30' }])}>+ Pause oder Sperrzeit hinzufügen</button>
          </section>
          <section className="panel spaced" data-section="Disziplinen" hidden={section !== 'Disziplinen'}>
            <h2>Disziplinen und Klassen</h2>
            {!!demo.ruleHistory?.length && <details>
              <summary>Frühere Regelstände ansehen</summary>
              {demo.ruleHistory.map((item) => <details className="office-row" key={item.version}>
                <summary>Stand {item.version} · ersetzt am {new Date(item.replacedAt).toLocaleString('de-DE')} durch {item.actor}</summary>
                <ReviewRecord review={item.review} />
                {item.disciplines.map((d) => <details key={d.id}>
                  <summary>{d.name} · {d.program.version} · {programLabel(d.program)}</summary>
                  {d.classes.map((c) => <p key={c.name}>{c.name} · {c.min}–{c.max ?? 'offen'} Jahre · {programLabel(programFor(d, c.name))} · Limit Einzel / Mannschaft: {c.minimum || '–'} / {c.teamMinimum || '–'}</p>)}
                </details>)}
              </details>)}
            </details>}
            {!!templates.length && <>
            <p>Prüfe die Liste unten. Fehlt eine Disziplin? Wähle sie aus der Vorlage aus.</p>
            <button type="button" className="text-button" onClick={() => {
              let count = 0;
              setRows(rows.map((row) => {
                const template = templates.find((d) => d.id === row.id);
                const missing = template?.classes.filter((rule) => rule.manual &&
                  !row.classes.some((c) => c.name.trim().toLowerCase() === rule.name.toLowerCase())) ?? [];
                count += missing.length;
                return { ...row, classes: [...row.classes, ...missing] };
              }));
              setNotice(count ? `${count} Sonderklassen ergänzt. Bitte die Angaben prüfen.` : 'Alle vorgesehenen Sonderklassen sind bereits vorhanden.');
            }}>Fehlende Sonderklassen Beh I und Beh II ergänzen</button>
            {profile.federal && <button type="button" className="text-button" onClick={() => {
              if (!window.confirm('Ringlimits für passende Standardklassen aus der BM-Tabelle 2026 ersetzen?')) return;
              let skipped = 0;
              setRows(rows.map((row) => ({ ...row, classes: withLimits(row.id, row.classes).map((rule, i) => {
                if (rule === row.classes[i]) return rule;
                const p = programFor(row, rule.name), standard = standardProgram(row.id);
                if (p.mode === standard.mode && p.blocks * p.size === standard.blocks * standard.size) return rule;
                skipped++;
                return row.classes[i];
              }) })));
              setNotice(`BM-Limits für passende Klassen übernommen. ${skipped} wegen abweichender Schusszahl oder Ringwertung übersprungen.`);
            }}>Qualifikationslimits BM 2026 übernehmen</button>}
            <div className="fields">
              <label>Kyffhäuser-Vorlage ({profile.title})
                <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                  <option value="">Disziplin auswählen</option>
                  {templates.filter(({ id }) => !rows.some((row) => row.id === id)).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            </div>
            <button type="button" className="button" disabled={!templateId} onClick={() => addRow(templates.find(({ id }) => id === templateId))}>Aus Vorlage hinzufügen</button>
            </>}
            {rows.map((row) => (
              <fieldset key={row.id} className="discipline-settings">
                <legend>{row.name || 'Neue Disziplin'}</legend>
                {row.reference && <p>Vorlage: {row.reference}{row.note && ` · ${row.note}`}</p>}
                {templates.some((t) => t.id === row.id) && <button type="button" className="text-button" onClick={() => {
                  if (!window.confirm('Klassen, Wertung und bekannte Preise ersetzen? Startzeiten und Standbereich bleiben erhalten.')) return;
                  const t = templates.find((item) => item.id === row.id);
                  updateRow(row.id, { ...t, duration: t.duration ?? row.duration, fee: t.fee ?? row.fee });
                  for (const [name, value] of [['duration', t.duration], ['fee', t.fee == null ? null : t.fee / 100]]) {
                    if (value != null) form.current.elements.namedItem(`${row.id}.${name}`).value = value;
                  }
                  setValues(Object.fromEntries(new FormData(form.current)));
                }}>{profile.title} für diese Disziplin übernehmen</button>}
                <div className="fields">
                  <label>Disziplin<input name={`${row.id}.name`} required value={row.name} onChange={(e) => updateRow(row.id, { name: e.target.value })} /></label>
                </div>
                <details className="discipline-guide">
                  <summary>Beschreibung für Teilnehmende</summary>
                  {row.definition ? <>
                    {guideFields.map(([key, label, maxLength]) => <label key={key}>{label}
                      <textarea required maxLength={maxLength} rows={key === 'excerpt' ? 6 : 2}
                        value={row.definition[key] ?? ''} onChange={(e) =>
                          updateRow(row.id, { definition: { ...row.definition, [key]: e.target.value } })} />
                    </label>)}
                    <button type="button" className="text-button" onClick={() => updateRow(row.id, { definition: undefined })}>Eigene Beschreibung entfernen</button>
                  </> : <>
                    <p>{disciplineGuide(row, championship) ? 'Die Kurzfassung und der Originalauszug der Vorlage werden angezeigt.' :
                      'Bitte die Kurzfassung und einen wörtlichen Auszug mit Fundstelle aus der gültigen Regelquelle hinterlegen.'}</p>
                    <button type="button" className="secondary" onClick={() => {
                      const guide = disciplineGuide(row, championship);
                      updateRow(row.id, { definition: Object.fromEntries(guideFields.map(([key]) => [key, guide?.[key] ?? ''])) });
                    }}>Beschreibung bearbeiten</button>
                  </>}
                </details>
                <ProgramEditor program={row.program} change={(program) => updateRow(row.id, { program })} />
                <ClassEditor rules={row.classes} change={(classes) => updateRow(row.id, { classes })} />
                <button className="text-button" type="button" disabled={rows.length === 1} onClick={() => {
                  if (window.confirm(`${row.name || 'Diese Disziplin'} mit allen Klassen und Zeiten entfernen?`)) setRows(rows.filter(({ id }) => id !== row.id));
                }}>Disziplin entfernen</button>
              </fieldset>
            ))}
            <button type="button" className="text-button" onClick={() => addRow()}>+ Eigene Disziplin hinzufügen</button>
          </section>
          <section className="panel spaced" data-section="Startzeiten" hidden={section !== 'Startzeiten'}>
            <h2>Startzeiten</h2>
            <button type="button" className="text-button" onClick={() => go('Standpläne 2026')}>Zeiten aus einem Standplan von 2026 übernehmen</button>
            <p>Gleiche Zeiten sind bei verschiedenen Disziplinen möglich. Jede Standnummer ist während eines Starts nur einmal buchbar.</p>
            {rows.map((row) => <fieldset className="discipline-settings" key={row.id}>
              <legend>{row.name} · {ranges.find(({ id }) => id === row.area).name}</legend>
              {fields(row.id, [['duration', 'Dauer in Minuten', 'number', { min: 1, max: 720, defaultValue: values[`${row.id}.duration`] ?? row.duration }]])}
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
          <section className="panel spaced" data-section="Startgelder" hidden={section !== 'Startgelder'}>
            <h2>Wie viel kostet ein Start?</h2>
            <p>Abweichende Beträge für einzelne Klassen stehen in Schritt 2.</p>
            <div className="fields">{rows.map((row) => fields(row.id, [['fee', `${row.name} in Euro`, 'number',
              { min: 0, max: 9999, step: '.01', defaultValue: values[`${row.id}.fee`] ?? (row.fee ?? 0) / 100 }]]))}</div>
            <h2>Rechnung und Überweisung</h2>
            <div className="fields">{fields('issuer', issuerFields.map(([key, label, type, options]) => [key, label, type, { ...options, defaultValue: values[`issuer.${key}`] ?? config.issuer[key] ?? '' }]))}</div>
          </section>
        </fieldset>
        {section === 'Übersicht' && preview && <section className="panel">
          <h2>{preview.event.title}</h2>
          <p>{formatDate(preview.event.date)} · {preview.event.place}</p>
          {preview.disciplines.map((d) => <div className="office-row" key={d.id}>
            <strong>{d.name} · {formatFee(d.fee)}</strong>
            <p>{programLabel(d.program)} · {d.program.version}</p>
            <p>{d.range} · Stand {d.firstLane ?? 1} bis {(d.firstLane ?? 1) + d.capacity - 1} · {d.duration} Minuten</p>
            <p>Starts: {preview.slots.filter((s) => s.disciplineId === d.id).map((s) => formatTime(s.minutes)).sort().join(', ')} Uhr</p>
          </div>)}
          {preview.blocks?.map((b, i) => <p key={i}>Pause: {b.range} · {b.lane ? `Stand ${b.lane}` : 'alle Stände'} · {formatTime(b.start)} bis {formatTime(b.end)} Uhr</p>)}
           <p>Kontrolle: {preview.event.controlLead ?? 30} Minuten vor dem Start{preview.event.controlLead == null && ' (nur auf der Startkarte)'}
             {' · '}Wegezeit: {preview.event.travel ?? 0} Minuten · Waffenübergabe: {preview.event.buffer ?? 0} Minuten</p>
          <p>Rechnung: {preview.issuer.name} · Zahlungsziel: {preview.issuer.paymentDays} Tage</p>
          <p>Meldeschluss: {preview.event.reportUntil ? formatDate(preview.event.reportUntil) : 'ohne Frist'} · Vereinsprüfung: {preview.event.reviewUntil ? formatDate(preview.event.reviewUntil) : 'ohne Frist'}</p>
          <p>Offizielle Abgabe: {preview.event.submitUntil ? formatDate(preview.event.submitUntil) : 'ohne Frist'} · Ergebnisabgabe: {preview.event.resultsUntil ? formatDate(preview.event.resultsUntil) : 'ohne Frist'}</p>
          <RuleReview report={locked && demo.ruleReview || inspectRules(profile, preview)} config={preview}
            previous={demo.ruleReview} locked={locked} value={review} change={setReview} />
          {!locked && <div className="config-nav">{sections.slice(0, 6).map((name) =>
            <button type="button" key={name} onClick={() => go(name)}>{name} ändern</button>)}</div>}
        </section>}
        {notice && <p className="notice" role="status">{notice}</p>}
        <div className="panel-actions">
          <button type="button" className="text-button" onClick={() => step ? go(sections[step - 1]) : navigate('calendar')}>← Zurück{!step && ' zum Kalender'}</button>
          {step < 6 ? <button className="button" type="submit">Weiter: {sections[step + 1]} →</button>
            : !locked && <button className="button" type="button" onClick={publish}>{demo.unpublished ? 'Termin veröffentlichen' : 'Änderungen speichern'}</button>}
        </div>
      </form>
    </>
  );
}
