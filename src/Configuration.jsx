import React, { useEffect, useRef, useState } from 'react';
import Papa from 'papaparse';
import { roleNames } from './roles';
import { classAgeLabel, formatDate, formatFee, formatTime, hasLane, parseTime, rangeKey, registrationPeriod, registrationStartError, routeKey } from './demo';
import { standplans } from './standplans';
import { withLimits } from './limits';
import { kyffhaeuserTemplates } from './kyffhaeuser-rules';
import { maxBlock, modes, programFor, programLabel, standardProgram } from './scoring';
import { classCatalog, inspectDiscipline, inspectRules, ruleProfile } from './rulebook';
import { disciplineGuide, guideFields } from './discipline-guide';
import { CalendarDays, Clock3, FileText, MapPin, Target, UsersRound } from 'lucide-react';
import { matchesDiscipline, matchesSearch } from './search';
import { SearchField, SectionTitle } from './PortalUI';
import { DisciplineDecision, ReviewRecord, RuleAmendment, RuleNotes, RuleReview } from './RuleReview';

const memberColumns = {
  Mitgliedsnummer: 'number', Geburtsdatum: 'birthDate', Name: 'name', Verein: 'club',
  'Straße': 'street', PLZ: 'postalCode', Ort: 'city',
};

function importMembers(text, existing) {
  const parsed = Papa.parse(text, { header: true, skipEmptyLines: 'greedy', transformHeader: (name) => name.trim() });
  if (parsed.errors.length || parsed.meta.renamedHeaders) throw new Error('Die CSV-Datei konnte nicht vollständig gelesen werden. Bitte auch doppelte Spalten prüfen.');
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
  const [query, setQuery] = useState('');
  const visible = demo.members.filter((m) => matchesSearch(`${m.number} ${m.name} ${m.club}`, query));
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
    <>
      <div className="page-heading"><h1>Mitglieder und Zugänge</h1></div>
      <Organizations demo={demo} command={command} />
      <details className="panel spaced">
      <summary>Mitglieder importieren</summary>
      <p>UTF-8-CSV. In „Aktion“ für vorhandene Nummern „Aktualisieren“ eintragen. Das aktualisiert Name, Anschrift und eine angegebene E-Mail. Wechsel und Austritt erfasst du in der Mitgliederliste.</p>
      <p><a href={'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFFMitgliedsnummer;Geburtsdatum;Name;Verein;Straße;PLZ;Ort;Geschlecht;E-Mail;Aktion\r\n2001;1985-01-15;Chris Test;Testverein;Musterweg 1;33330;Gütersloh;w;test@example.org;Neu\r\n')} download="mitglieder-vorlage.csv">CSV-Vorlage herunterladen</a></p>
      <form className="import-form" onSubmit={submit}>
        <label>Mitgliederdatei <input required type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => { setFile(event.target.files[0]); setNotice(''); setPreview(null); }} /></label>
        {preview && <details open><summary>{preview.length} Datensätze zur Prüfung</summary>
          <ul>{preview.map((m) => <li key={m.number}>{m.update ? 'Aktualisieren' : 'Neu'} · {m.number} · {m.name} · {m.club}</li>)}</ul>
        </details>}
        <button className="button" disabled={!file || busy}>{preview ? 'Import bestätigen' : 'Datei prüfen'}</button>
      </form>
      </details>
      {notice && <p className="notice spaced" role="status">{notice}</p>}
      <section className="panel spaced">
      <SectionTitle icon={UsersRound}>Mitglieder ({visible.length})</SectionTitle>
      <SearchField label="Mitglied suchen" placeholder="Nummer, Name oder Verein" value={query} onChange={(e) => setQuery(e.target.value)} />
      {!visible.length && <p role="status">{query ? 'Kein passendes Mitglied gefunden.' : 'Noch keine Mitglieder vorhanden.'}</p>}
      {!!visible.length && <div className="table-scroll entry-table members-table"><table>
        <thead><tr><th>Mitglied</th><th>Verein / Kameradschaft</th><th>Geschlecht</th><th>Portalzugang</th></tr></thead>
        <tbody>{visible.map((member) => (
          <tr key={member.number}>
            <td><strong>{member.name}</strong><small>Nr. {member.number}</small></td>
            <td><Membership demo={demo} member={member} command={command} /></td>
            <td data-label="Geschlecht"><select aria-label={`Geschlecht für ${member.name}`} value={member.division ?? ''}
              onChange={(event) => changeDivision({ number: member.number, division: event.target.value })}>
              <option value="">Nicht hinterlegt</option>
              <option value="w">Weiblich</option>
              <option value="m">Männlich</option>
              <option value="d">Divers</option>
            </select></td>
            <td data-label="Portalzugang">{member.number === demo.session.number ? 'Eigenes Konto' : <details>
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
               {demo.mailLogin && <p><small>{member.accountEmail ? `Bestätigte Konto-Adresse: ${member.accountEmail}` : 'Konto noch nicht aktiviert'}
                 . Die Adresse aus den Stammdaten dient zur Prüfung bei der Aktivierung.</small></p>}
               <input aria-label={`E-Mail ${member.name}`} type="email" name="email" defaultValue={member.email} placeholder="E-Mail aus den Stammdaten" />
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
      </table></div>}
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

function readClasses(classes) {
  return classes.map(({ name, min, max, birthYears, division, minAgeOnDate, fee, minimum, teamMinimum, manual, mode, blocks, size, duration }) => ({
    ...(mode && { mode }), ...(blocks && { blocks: Number(blocks) }), ...(size && { size: Number(size) }),
    ...(duration && { duration: Number(duration) }),
    name: name.trim(),
    ...(birthYears ? { birthYears: { from: birthYears.from ? Number(birthYears.from) : null, to: birthYears.to ? Number(birthYears.to) : null } }
      : { min: Number(min), max: max === '' || max == null ? null : Number(max) }),
    fee: fee === '' || fee == null ? null : Number(fee), minimum: Number(minimum || 0),
    manual: !!manual, teamMinimum: Number(teamMinimum || 0),
    division: division ?? 'offen', minAgeOnDate: minAgeOnDate === '' || minAgeOnDate == null ? null : Number(minAgeOnDate),
  }));
}

const longestDuration = (duration, classes) => Math.max(Number(duration), ...classes.map((rule) => Number(rule.duration || 0)));
const routeFields = [
  ['fromPlace', 'Vom Ort'], ['fromRange', 'Vom Standbereich'], ['toPlace', 'Zum Ort'], ['toRange', 'Zum Standbereich'],
];

function readConfig(form, config, rows, ranges, blocks, routes) {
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
  Object.assign(event, group('event', ['reportFrom', 'reportUntil', 'reviewUntil', 'submitUntil', 'resultsUntil']));
  event.buffer = Number(value('event.buffer'));
  for (const key of ['controlLead', 'travel']) {
    const minutes = value(`event.${key}`);
    if (minutes !== '') event[key] = Number(minutes);
  }
  if (routes.length) {
    event.routes = routes.map((route) => ({
      ...Object.fromEntries(routeFields.map(([key]) => [key, route[key].trim()])),
      minutes: Number(route.minutes),
    }));
    if (new Set(event.routes.map(routeKey)).size !== event.routes.length) throw new Error('Bitte jede Wege-Verbindung nur einmal eintragen.');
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
    disciplines.push({ id, name, range, classes: readClasses(classes), program, firstLane, capacity, duration,
      fee: Math.round(Number(values.fee) * 100), reference: reference?.trim() || undefined, note,
      ...(definition && { definition: Object.fromEntries(guideFields.map(([key]) => [key, definition[key]?.trim() ?? ''])) }) });
    for (const time of times) {
      const minutes = parseTime(time);
      if (minutes < (event.controlLead ?? 0)) throw new Error(`${name}: Die Kontrolle muss am Wettkampftag liegen.`);
      if (minutes + longestDuration(duration, classes) > 1440) throw new Error(`${name}: Ein Durchgang reicht über das Ende des Wettkampftags hinaus.`);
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

const sections = ['Wettkampf', 'Disziplinen', 'Stände', 'Startzeiten', 'Abrechnung', 'Fristen', 'Übersicht'];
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

function ClassCatalog({ catalog, rules, change }) {
  const [choices, setChoices] = useState(new Map());
  const panel = useRef(null);
  const keyFor = (name) => name.trim().toLowerCase();
  const configured = new Set(rules.map(({ name }) => keyFor(name)));
  const additions = catalog.classes.filter(({ name }) => choices.get(keyFor(name)) === true && !configured.has(keyFor(name)));
  const removals = rules.filter(({ name }) => choices.get(keyFor(name)) === false);
  const emptyClass = rules.length === 1 && Object.keys(rules[0]).length === Object.keys(blankClass).length &&
    Object.entries(blankClass).every(([key, value]) => rules[0][key] === value);
  const count = (emptyClass ? 0 : rules.length) + additions.length - removals.length;

  return <details className="config-options config-catalog class-catalog" ref={panel} onChange={(event) => event.stopPropagation()}>
    <summary>Wertungsklassen aus der Sportordnung auswählen</summary>
    <p>{catalog.source}. Die Auswahl gilt für diese Disziplin an diesem Wettkampftag.</p>
    <div className="config-catalog-list">{catalog.classes.map((rule) => {
      const key = keyFor(rule.name);
      return <label key={key}>
        <input type="checkbox" checked={choices.get(key) ?? configured.has(key)}
          onChange={(event) => setChoices(new Map(choices).set(key, event.target.checked))} />
        <span><strong>{rule.name}</strong> <small>· {classAgeLabel(rule)}
          {rule.minAgeOnDate != null && ` · ab ${rule.minAgeOnDate}. Geburtstag`}{rule.manual && ' · Nachweis nötig'}</small></span>
      </label>;
    })}</div>
    <p role="status">{count} ausgewählt · {additions.length} hinzufügen · {removals.length} abwählen</p>
    {!count && <p>Wähle mindestens eine Wertungsklasse aus.</p>}
    <button className="button" type="button" disabled={!count || !(additions.length || removals.length)} onClick={() => {
      change([...(emptyClass ? [] : rules.filter((rule) => !removals.includes(rule))), ...additions]);
      setChoices(new Map());
      panel.current.open = false;
      panel.current.querySelector('summary').focus();
    }}>Klassenauswahl übernehmen</button>
  </details>;
}

function ClassEditor({ id, rules, change, year, locked, catalog }) {
  const list = useRef(null);
  function add(rule) {
    change([...rules, rule]);
    requestAnimationFrame(() => {
      const last = list.current?.lastElementChild;
      if (!last) return;
      last.open = true;
      last.querySelector('input')?.focus();
    });
  }
  return <div className="class-editor">
    <h3>Wertungsklassen</h3>
    {!locked && catalog && <ClassCatalog catalog={catalog} rules={rules} change={change} />}
    <div ref={list} className="class-list">
    {rules.map((rule, index) => {
      const patch = (fields) => change(rules.map((item, i) => i === index ? { ...item, ...fields } : item));
      const update = (key) => (event) => patch({ [key]: event.target.value });
      const years = rule.birthYears;
      return <details key={index} name={`classes-${id}`} className="class-option">
        <summary><strong>{rule.name || 'Neue Klasse'}</strong>
          <small>{years && !years.from && !years.to ? 'Geburtsjahrgänge offen' : classAgeLabel(rule)}
            {rule.fee != null && ` · ${formatFee(rule.fee)}`}{rule.manual && ' · Nachweis nötig'}</small>
        </summary>
        <div className="fields">
          <label>Klasse<input required value={rule.name} onChange={update('name')} /></label>
          <label>Altersregel<select value={years ? 'year' : 'age'} onChange={(e) => patch(e.target.value === 'year'
            ? { birthYears: { from: '', to: '' } }
            : { birthYears: undefined, min: rule.min ?? 0, max: rule.max ?? null })}>
            <option value="age">Alter im Wettkampfjahr</option><option value="year">Feste Geburtsjahrgänge</option>
          </select></label>
          {years ? <>
            <label>Geburtsjahr von<input type="number" min="1900" max={years.to || year} required={!years.to}
              value={years.from ?? ''} onChange={(e) => patch({ birthYears: { ...years, from: e.target.value } })} /></label>
            <label>Geburtsjahr bis<input type="number" min={years.from || 1900} max={year} required={!years.from}
              value={years.to ?? ''} onChange={(e) => patch({ birthYears: { ...years, to: e.target.value } })} /></label>
          </> : <>
            <label>Alter von<input required type="number" min="0" max="120" value={rule.min} onChange={update('min')} /></label>
            <label>Alter bis<input type="number" min={rule.min} max="120" placeholder="Offen" value={rule.max ?? ''} onChange={update('max')} /></label>
          </>}
          <label>Wertung<select value={rule.division ?? 'offen'} onChange={update('division')}>
            <option value="offen">Offen</option><option value="w">Weiblich</option><option value="m">Männlich</option><option value="d">Divers</option>
          </select></label>
          <label>Mindestalter am Starttag<input type="number" min="0" max="120" value={rule.minAgeOnDate ?? ''} onChange={update('minAgeOnDate')} /></label>
          <label>Startgeld (€)<input type="number" min="0" step=".01" placeholder="Standard" value={rule.fee == null ? '' : rule.fee / 100}
            onChange={(e) => patch({ fee: e.target.value === '' ? null : Math.round(e.target.value * 100) })} /></label>
        </div>
        <details className="class-extras">
          <summary>Abweichendes Programm und Nachweise</summary>
          <div className="fields">
            <label>Serien<input type="number" min="1" max="20" placeholder="Standard" value={rule.blocks ?? ''} onChange={update('blocks')} /></label>
            <label>Schuss je Serie<select value={rule.size ?? ''} onChange={update('size')}>
              <option value="">Wie Disziplin</option><option value="5">5</option><option value="10">10</option>
            </select></label>
            <label>Ringwertung<select value={rule.mode ?? ''} onChange={update('mode')}>
              <option value="">Wie Disziplin</option>
              {Object.entries(modes).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
            <label>Qualifikation (Ringe)<input type="number" min="0" step=".1" value={rule.minimum ?? ''} onChange={update('minimum')} /></label>
            <label>Teamlimit<input type="number" min="0" step=".1" value={rule.teamMinimum ?? ''} onChange={update('teamMinimum')} /></label>
            <label>Durchgangsdauer dieser Klasse (Minuten)<input type="number" min="1" max="720" placeholder="Wie Disziplin"
              value={rule.duration ?? ''} onChange={update('duration')} /></label>
          </div>
          <label className="checkbox"><input type="checkbox" checked={!!rule.manual} onChange={(e) => patch({ manual: e.target.checked })} /> Nur mit Nachweis</label>
        </details>
        {!locked && rules.length > 1 && <button type="button" className="text-button" onClick={() => change(rules.filter((_, i) => i !== index))}>Klasse entfernen</button>}
      </details>;
    })}
    </div>
    {!locked && <div className="config-nav">
      <button type="button" onClick={() => add(blankClass)}>Eigene Klasse hinzufügen</button>
      <button type="button" onClick={() => add({ ...blankClass, min: 18, manual: true })}>Eigene Sonderklasse hinzufügen</button>
    </div>}
  </div>;
}

function FeeChanges({ current, preview }) {
  const changes = preview.disciplines.flatMap((discipline) => {
    const previous = current.disciplines.find(({ id }) => id === discipline.id);
    if (!previous) return [];
    const fees = [{ label: 'Standard', before: previous.fee, after: discipline.fee }];
    for (const rule of discipline.classes) {
      const oldRule = previous.classes.find(({ name }) => name === rule.name);
      if (oldRule && (oldRule.fee != null || rule.fee != null)) {
        fees.push({ label: rule.name, before: oldRule.fee ?? previous.fee, after: rule.fee ?? discipline.fee });
      }
    }
    return fees.filter(({ before, after }) => before !== after)
      .map((fee) => ({ ...fee, id: discipline.id, name: discipline.name }));
  });
  if (!changes.length) return null;
  return <section aria-labelledby="fee-changes">
    <h3 id="fee-changes">Geänderte Startgelder</h3>
    <ul>{changes.map(({ id, name, label, before, after }) => <li key={`${id}:${label}`}>
      {name} · {label}: {formatFee(before)} → <strong>{formatFee(after)}</strong>
    </li>)}</ul>
  </section>;
}

function DisciplineCatalog({ rows, templates, apply }) {
  const [query, setQuery] = useState('');
  const [changes, setChanges] = useState(new Map());
  const panel = useRef(null);
  const configured = new Map(rows.map((row) => [row.id, row]));
  const catalog = [...kyffhaeuserTemplates.map((entry) => configured.get(entry.id) ?? entry),
    ...rows.filter(({ id }) => !kyffhaeuserTemplates.some((entry) => entry.id === id))];
  const added = catalog.filter(({ id }) => changes.get(id) === true && !configured.has(id));
  const removed = rows.filter(({ id }) => changes.get(id) === false);
  const count = rows.length + added.length - removed.length;
  const visible = catalog.filter((item) => matchesDiscipline(item, query));

  return <details className="config-options config-catalog discipline-catalog" ref={panel} onChange={(event) => event.stopPropagation()}>
    <summary>Disziplinen für diesen Tag an- und abwählen <small>· {rows.length} im Entwurf</small></summary>
    <p>Hake die Disziplinen an, die an diesem Tag angeboten werden. Änderungen gelten nur für den oben ausgewählten Wettkampftag. Wo keine passende Jahresvorlage vorliegt, werden nur Name und Kennung übernommen.</p>
    <SearchField label="Katalog durchsuchen" value={query} placeholder="z. B. Luftgewehr oder Ordonnanz"
      onChange={(event) => setQuery(event.target.value)} />
    {!visible.length && <p role="status">Keine Disziplin im Katalog gefunden.</p>}
    <div className="config-catalog-list">{visible.map(({ id, name }) =>
      <label key={id}><input type="checkbox" checked={changes.get(id) ?? configured.has(id)}
        onChange={(event) => setChanges(new Map(changes).set(id, event.target.checked))} />
        <span><strong>{name || 'Neue Disziplin'}</strong>
          {name && !/^[a-f0-9-]{36}$/i.test(id) && id.toUpperCase() !== name && <small> · {id.toUpperCase()}</small>}</span>
      </label>
    )}</div>
    <p role="status">{count} ausgewählt · {added.length} hinzufügen · {removed.length} abwählen</p>
    {!!removed.length && <p>Beim Übernehmen entfallen die Klassen und Startzeiten von {removed.map(({ name }) => name || 'Neue Disziplin').join(', ')} an diesem Tag.</p>}
    {!count && <p>Mindestens eine Disziplin muss für den Wettkampftag ausgewählt bleiben.</p>}
    <button className="button" type="button" disabled={!count || !(added.length || removed.length)} onClick={() => {
      apply(added.map(({ id, name }) => templates.find((item) => item.id === id) ?? { id, name, fee: null }),
        removed.map(({ id }) => id));
      setChanges(new Map());
      setQuery('');
      panel.current.open = false;
      panel.current.querySelector('summary').focus();
    }}>Auswahl für diesen Tag übernehmen</button>
  </details>;
}

export default function Configuration({ demo, saveConfig, saveMembers, validateMembers, changeDivision, command, navigate, membersOnly, initialSection }) {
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
  const [section, setSection] = useState(initialSection ?? (saved?.section === 'Startgelder' ? 'Abrechnung' : saved?.section ?? 'Wettkampf'));
  const [disciplineQuery, setDisciplineQuery] = useState('');
  const [wasUnpublished] = useState(demo.unpublished);
  const step = sections.indexOf(section);
  const [values, setValues] = useState(saved?.values ?? {});
  const [preview, setPreview] = useState(null);
  const [beforeReview, setBeforeReview] = useState('Fristen');
  const [review, setReview] = useState(() => saved?.review ?? { decisions: Object.fromEntries(
    (demo.ruleReview?.disciplines ?? []).map(({ id, blocked }) => [id, { blocked }])) });
  const [dirty, setDirty] = useState(!!saved);
  const [ranges, setRanges] = useState(() => saved?.ranges ?? [...new Map(config.disciplines.map(({ range, capacity, firstLane = 1 }) =>
    [rangeKey(range), { id: rangeKey(range), name: range, capacity, firstLane }])).values()]);
  const [rows, setRows] = useState(() => saved?.rows?.every((row) => row.program) ? saved.rows : config.disciplines.map((row) => ({
    ...row, area: rangeKey(row.range),
    times: config.slots.filter(({ disciplineId }) => disciplineId === row.id).map(({ minutes }) => formatTime(minutes)).sort(),
  })));
  const disciplineMatches = (row) => matchesDiscipline(row, disciplineQuery);
  const [blocks, setBlocks] = useState(() => saved?.blocks ?? (config.blocks ?? []).map((b) => ({
    area: rangeKey(b.range), lane: b.lane, start: formatTime(b.start), end: formatTime(b.end),
  })));
  const [routes, setRoutes] = useState(() => saved?.routes ?? config.event.routes ?? []);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!dirty || locked) return;
    sessionStorage.setItem(key, JSON.stringify({ base: configVersion, values, rows, ranges, blocks, routes, review,
      section: step >= 0 && step < 6 ? section : 'Fristen' }));
  }, [dirty, locked, key, values, rows, ranges, blocks, routes, review, section, step, configVersion]);

  function go(name) {
    setSection(name);
    setNotice('');
    requestAnimationFrame(() => heading.current?.focus());
  }
  const updateRow = (id, patch) => setRows(rows.map((row) => row.id === id ? { ...row, ...patch } : row));
  const updateRange = (id, patch) => setRanges(ranges.map((area) => area.id === id ? { ...area, ...patch } : area));
  const durationFor = (row) => values[`${row.id}.duration`] ?? row.duration;
  const feeFor = (row) => values[`${row.id}.fee`] ?? (row.fee === null ? '' : (row.fee ?? 0) / 100);
  function openDiscipline(id) {
    setDisciplineQuery('');
    requestAnimationFrame(() => {
      const editor = form.current?.querySelector(`[data-discipline-editor="${CSS.escape(id)}"]`);
      if (!editor) return;
      editor.open = true;
      editor.querySelector('summary')?.focus();
    });
  }

  function applyDisciplines(selection, removed = []) {
    const remaining = rows.filter(({ id }) => !removed.includes(id));
    const additions = selection.map((template) => ({
      ...template, classes: template.classes ?? [blankClass],
      program: template.program ?? { ...standardProgram(''), version: 'Eigene Ausschreibung' },
      area: remaining[0]?.area ?? ranges[0].id, duration: template.duration ?? 45, times: ['09:00'],
    }));
    const next = [...remaining, ...additions];
    setRows(next);
    if (removed.length) {
      setValues(Object.fromEntries(Object.entries(values).filter(([key]) => !removed.some((id) => key.startsWith(`${id}.`)))));
      setReview({ ...review, decisions: Object.fromEntries(Object.entries(review.decisions ?? {}).filter(([id]) => !removed.includes(id))) });
      setRanges(ranges.filter(({ id }) => next.some((row) => row.area === id) ||
        !rows.some((row) => row.area === id) || blocks.some((block) => block.area === id)));
    }
    setNotice(`Auswahl für diesen Tag übernommen: ${next.length} ${next.length === 1 ? 'Disziplin' : 'Disziplinen'}.${additions.length
      ? ' Bitte Standbereiche und Startzeiten der hinzugefügten Disziplinen prüfen.' : ''}`);
    setDirty(true);
    if (additions.length === 1) openDiscipline(additions[0].id);
  }

  function advance(toReview = false) {
    if (toReview || step === 5) setBeforeReview(section);
    if (locked) {
      setPreview(config);
      return go(toReview ? 'Übersicht' : sections[step + 1]);
    }
    const checkAll = toReview || step === 5;
    const field = form.current.querySelector(`${checkAll ? '' : `section[data-section="${section}"] `}:is(input, select, textarea):invalid`);
    if (field) {
      setDisciplineQuery('');
      go(field.closest('section').dataset.section);
      for (let details = field.closest('details'); details; details = details.parentElement.closest('details')) {
        details.open = true;
      }
      requestAnimationFrame(() => field.reportValidity());
      return;
    }
    if (section === 'Stände' || checkAll) {
      const empty = ranges.find((area) => !rows.some((row) => row.area === area.id));
      if (empty) {
        go('Stände');
        return setNotice(`${empty.name}: Bitte eine Disziplin zuordnen oder den Bereich entfernen.`);
      }
    }
    if (section === 'Startzeiten' || checkAll) {
      for (const row of rows) {
        const times = row.times.map(parseTime).sort((a, b) => a - b);
         const duration = longestDuration(form.current.elements.namedItem(`${row.id}.duration`).value, row.classes);
        if (times.some((t, i) => t + duration > 1440 || (i && t < times[i - 1] + duration))) {
          go('Startzeiten');
          return setNotice(`${row.name}: Bitte mindestens ${duration} Minuten Abstand lassen und vor Mitternacht enden.`);
        }
      }
      if (blocks.some((b) => b.start >= b.end)) {
        go('Stände');
        return setNotice('Bitte das Ende der Pause nach dem Beginn wählen.');
      }
    }
    if (!checkAll) return go(sections[step + 1]);
    try {
       const next = readConfig(new FormData(form.current), config, rows, ranges, blocks, routes);
       const { reportUntil, reviewUntil } = next.event;
       const startError = registrationStartError(next.event);
       if (startError) {
         go('Fristen');
         return setNotice(startError);
       }
      if (reportUntil && reviewUntil && reportUntil > reviewUntil) {
        go('Fristen');
        return setNotice('Die Vereinsprüfung darf nicht vor dem Meldeschluss enden.');
      }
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
    const report = inspectRules(profile, preview);
    if (report.deadlines.length && !review.deadlineDecision?.trim()) return setNotice('Bitte die Entscheidung zu den Fristen eintragen.');
    const missing = report.disciplines.find((d) => d.issues.length && !review.decisions?.[d.id]?.blocked && !review.decisions?.[d.id]?.reason?.trim());
    if (missing) {
      const details = form.current.querySelector(`[data-discipline-review="${CSS.escape(missing.id)}"]`);
      if (details) {
        details.open = true;
        details.querySelector('input[maxlength]')?.focus();
      }
      return setNotice(`${missing.name}: Bitte Entscheidung eintragen oder zurückstellen.`);
    }
    if (!review.confirmed || !review.authority?.trim()) return setNotice('Bitte die verantwortliche Stelle eintragen und die Prüfung bestätigen.');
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
      <div className="page-heading">
        <h1 ref={heading} tabIndex={-1}>{step < 0 || initialSection ? section : locked ? 'Wettkampf ansehen' : 'Wettkampf einrichten'}</h1>
        {step >= 0 && <label className="step-jump">{initialSection ? 'Bereich wechseln' : `Schritt ${step + 1} von ${sections.length}`}
          <select aria-label="Bereich wechseln" value={section} onChange={(e) => {
            const target = e.target.value;
            if (target === 'Übersicht') advance(true);
            else go(target);
          }}>
            {sections.map((name, i) => <option key={name} value={name}>{i + 1}. {name === 'Übersicht' && !locked ? 'Prüfung und Freigabe' : name}</option>)}
          </select>
        </label>}
      </div>
      {step >= 0 && !initialSection && <progress className="progress" value={step + 1} max={sections.length} aria-label="Wettkampf einrichten" />}
      {demo.unpublished && <p className="draft-info"><span className="status">Entwurf</span> Nur für die Verwaltung sichtbar.</p>}
      {dirty && !locked && <p className="draft-info" role="status">In diesem Tab vorgemerkt. Erst nach der Freigabe für Mitglieder sichtbar.</p>}
       {section === 'Fertig' && <section className="panel"><h2>{wasUnpublished ? 'Der Termin ist veröffentlicht.' : 'Die Änderungen sind gespeichert und veröffentlicht.'}</h2>
         <p>{demo.config.event.title} · {formatDate(demo.config.event.date)} · {demo.config.event.place}</p>
          <button className="button" onClick={() => navigate('overview')}>Zur Verwaltung</button></section>}
       {section === 'Disziplinen' && <div className="panel">
          <SearchField label="Disziplinen dieses Termins durchsuchen" value={disciplineQuery}
            placeholder="z. B. Ordonnanz oder GK-L2" onChange={(event) => setDisciplineQuery(event.target.value)} />
          {!rows.some(disciplineMatches) && <p role="status">Keine Disziplin dieses Termins passt zur Suche.</p>}
       </div>}
      {section === 'Standpläne 2026' && <div>
        <button className="text-button" onClick={() => go('Startzeiten')}>← Zurück zu den Startzeiten</button>
        <PlanArchive rows={rows} locked={locked} useTimes={(id, times, gap) => {
          updateRow(id, { times });
          setDirty(true);
          go('Startzeiten');
          setNotice(`Zeiten übernommen. Bitte die Dauer prüfen (maximal ${gap} Minuten).`);
        }} />
      </div>}
      {step === 0 && <section className="panel spaced">
        <details>
          <summary>{profile.title} · Regelgrundlage</summary>
          <p>{profile.source ?? 'Aktuelle Ausschreibung und Regelstand bitte selbst hinterlegen.'}</p>
          <ReviewRecord review={demo.ruleReview} />
        </details>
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
        {changed && <p className="notice">Regelstand geändert. Zum Bearbeiten den Termin in der Verwaltung erneut öffnen.</p>}
      </section>}
      <form ref={form} hidden={step < 0} noValidate onSubmit={(e) => { e.preventDefault(); if (step < 6) advance(!!initialSection); }}
        onClick={(e) => { if (e.target.closest('fieldset button')) setDirty(true); }}
        onChange={(e) => {
          setNotice('');
          setDirty(true);
          if (e.target.name) setValues({ ...values, [e.target.name]: e.target.value });
      }}>
         {locked && <p className="notice spaced">{demo.configurationLockReason}</p>}
        <fieldset className="configuration-set" disabled={locked}>
          <section className="panel spaced" data-section="Wettkampf" hidden={section !== 'Wettkampf'}>
            <SectionTitle icon={MapPin}>Wann und wo findet der Wettkampf statt?</SectionTitle>
            <div className="fields">{fields('event', [['title', 'Veranstaltung'], ['place', 'Austragungsort'], ['date', 'Wettkampftag', 'date']].map(([key, label, type]) => [key, label, type, { defaultValue: values[`event.${key}`] ?? config.event[key] }]))}</div>
          </section>
          <section className="panel spaced" data-section="Fristen" hidden={section !== 'Fristen'}>
             <SectionTitle icon={CalendarDays}>Wann kann man sich anmelden?</SectionTitle>
             <p>Anmeldebeginn und Meldeschluss zählen mit (deutsche Zeit). Nach der Vereinsprüffrist werden ungeprüfte Reservierungen wieder zu Entwürfen.</p>
            <div className="fields">
               {fields('event', [['reportFrom', 'Anmeldebeginn'], ['reportUntil', 'Meldeschluss'], ['reviewUntil', 'Vereinsprüfung bis'], ['submitUntil', 'Offizielle Abgabe'], ['resultsUntil', 'Ergebnisabgabe']]
                .map(([key, label]) => [key, label, 'date', { required: false, defaultValue: values[`event.${key}`] ?? config.event[key] ?? '' }]))}
            </div>
             <details className="config-options"><summary>Was gilt ohne Anmeldebeginn oder Meldeschluss?</summary>
              <p>Ohne Anmeldebeginn öffnet die Anmeldung mit der Freigabe. Ohne Meldeschluss gibt es keinen eigenen Stichtag für Meldungen.</p>
            </details>
          </section>
          <section className="panel spaced" data-section="Stände" hidden={section !== 'Stände'}>
            <SectionTitle icon={Target}>Standbereiche</SectionTitle>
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
             <h3>Pausen und Sperrzeiten</h3>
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
             <SectionTitle icon={Target}>Disziplinen und Klassen</SectionTitle>
             <p><strong>{formatDate(values['event.date'] ?? config.event.date)} · {values['event.place'] ?? config.event.place}</strong></p>
             {!locked && <DisciplineCatalog rows={rows} templates={templates} apply={applyDisciplines} />}
              <p>Öffne eine Disziplin: Unter <strong>Wertungsklassen</strong> änderst du die Klassenauswahl. Bei <strong>Standard-Startgeld</strong> steht der Preis für einen Start, sofern bei der Klasse kein anderer Preis eingetragen ist.</p>
            {!!demo.ruleHistory?.length && <details>
              <summary>Frühere Regelstände ansehen</summary>
              {demo.ruleHistory.map((item) => <details className="office-row" key={item.version}>
                <summary>Stand {item.version} · ersetzt am {new Date(item.replacedAt).toLocaleString('de-DE')} durch {item.actor}</summary>
                <ReviewRecord review={item.review} />
                {item.disciplines.map((d) => <details key={d.id}>
                  <summary>{d.name} · {d.program.version} · {programLabel(d.program)}</summary>
                  {d.classes.map((c) => <p key={c.name}>{c.name} · {classAgeLabel(c)} · {programLabel(programFor(d, c.name))} · Limit Einzel / Mannschaft: {c.minimum || '–'} / {c.teamMinimum || '–'}</p>)}
                </details>)}
              </details>)}
            </details>}
             {!!templates.length && !locked && <details className="config-options">
              <summary>Sammeländerungen für vorhandene Disziplinen</summary>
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
             </details>}
             <div className="discipline-config-list">{rows.map((row) => {
               const name = row.name || 'Neue Disziplin';
               const fee = feeFor(row);
               const calculated = inspectDiscipline(profile, { ...row, classes: readClasses(row.classes),
                 reference: row.reference?.trim() || undefined, duration: Number(durationFor(row)), fee: Math.round(Number(fee) * 100) });
               const savedRule = demo.ruleReview?.disciplines.find(({ id }) => id === row.id);
               const item = locked && savedRule ? savedRule : { ...calculated, id: row.id, name };
               const decision = review.decisions?.[row.id];
               const status = locked && savedRule ? savedRule.blocked ? 'Zurückgestellt' : 'Freigegeben'
                 : decision?.blocked ? 'Zurückgestellt'
                 : item.issues.length ? decision?.reason?.trim() ? 'Entscheidung erfasst' : 'Entscheidung offen'
                 : 'Keine Hinweise';
               const template = templates.find(({ id }) => id === row.id);
                return <details key={row.id} name="configured-discipline" data-discipline-editor={row.id} hidden={!disciplineMatches(row)}>
                 <summary>
                   <span className="discipline-config-summary">
                     <strong>{name}</strong>
                     <small>{row.classes.length} {row.classes.length === 1 ? 'Klasse' : 'Klassen'} · {fee === '' ? 'Startgeld fehlt' : `Standard: ${formatFee(Math.round(Number(fee) * 100))}`}</small>
                     <span className="discipline-config-status">{status}</span>
                   </span>
                 </summary>
                 <div className="discipline-config-body">
                 <div className="fields">
                   <label>Disziplin<input name={`${row.id}.name`} required value={row.name} onChange={(e) => updateRow(row.id, { name: e.target.value })} /></label>
                   {fields(row.id, [
                     ['fee', 'Standard-Startgeld (€)', 'number', { min: 0, max: 9999, step: '.01', defaultValue: fee }],
                     ['duration', 'Durchgangsdauer (Minuten)', 'number', { min: 1, max: 720, defaultValue: durationFor(row) }],
                   ])}
                 </div>
                  <ClassEditor id={row.id} rules={row.classes} change={(classes) => updateRow(row.id, { classes })}
                    year={championship.year} locked={locked} catalog={classCatalog(profile, row.id)} />
                 <ProgramEditor program={row.program} change={(program) => updateRow(row.id, { program })} />
                 <details className="discipline-guide">
                   <summary>Beschreibung für Teilnehmende</summary>
                   {row.definition ? <>
                     {guideFields.map(([key, label, maxLength]) => <label key={key}>{label}
                       <textarea required maxLength={maxLength} rows={key === 'excerpt' ? 6 : 2}
                         value={row.definition[key] ?? ''} onChange={(e) =>
                           updateRow(row.id, { definition: { ...row.definition, [key]: e.target.value } })} />
                     </label>)}
                     {!locked && <button type="button" className="text-button" onClick={() => updateRow(row.id, { definition: undefined })}>Eigene Beschreibung entfernen</button>}
                   </> : <>
                     <p>{disciplineGuide(row, championship) ? 'Die Kurzfassung und der Originalauszug der Vorlage werden angezeigt.' :
                       'Bitte die Kurzfassung und einen wörtlichen Auszug mit Fundstelle aus der gültigen Regelquelle hinterlegen.'}</p>
                     {!locked && <button type="button" className="secondary" onClick={() => {
                       const guide = disciplineGuide(row, championship);
                       updateRow(row.id, { definition: Object.fromEntries(guideFields.map(([key]) => [key, guide?.[key] ?? ''])) });
                     }}>Beschreibung bearbeiten</button>}
                   </>}
                 </details>
                 <details className="config-options">
                   <summary>Fundstelle und Regelprüfung · {status}</summary>
                   <label>Fundstelle in dieser Ausschreibung<input maxLength={250} value={row.reference ?? ''}
                     onChange={(e) => updateRow(row.id, { reference: e.target.value })} /></label>
                   {!item.issues.length && <p>Der Regelvergleich meldet keine offenen Hinweise.</p>}
                   {locked && savedRule?.reason && <p>{savedRule.reason}</p>}
                   <DisciplineDecision item={item} locked={locked} value={review} change={setReview} />
                 </details>
                 {(row.note || !locked && (template || rows.length > 1)) && <details className="config-options">
                   <summary>Vorlage und weitere Aktionen</summary>
                  {row.note && <p>{row.note}</p>}
                   {!locked && template && <button type="button" className="text-button" onClick={() => {
                     if (!window.confirm('Klassen, Wertung und bekannte Preise ersetzen? Startzeiten und Standbereich bleiben erhalten.')) return;
                     updateRow(row.id, { ...template, duration: template.duration ?? row.duration, fee: template.fee ?? row.fee });
                     for (const [key, value] of [['duration', template.duration], ['fee', template.fee == null ? null : template.fee / 100]]) {
                       if (value != null) form.current.elements.namedItem(`${row.id}.${key}`).value = value;
                     }
                     setValues(Object.fromEntries(new FormData(form.current)));
                     setDirty(true);
                   }}>{profile.title} für diese Disziplin übernehmen</button>}
                    {!locked && rows.length > 1 && <button className="text-button" type="button" onClick={() => {
                      if (!window.confirm(`${name} mit allen Klassen und Zeiten entfernen?`)) return;
                      applyDisciplines([], [row.id]);
                   }}>Disziplin entfernen</button>}
                 </details>}
                 </div>
               </details>;
             })}</div>
              {!locked && <button type="button" className="secondary" onClick={() => applyDisciplines([{ id: crypto.randomUUID(), name: '' }])}>Eigene Disziplin hinzufügen</button>}
          </section>
           <section className="panel spaced" data-section="Startzeiten" hidden={section !== 'Startzeiten'}>
            <SectionTitle icon={Clock3}>Startzeiten</SectionTitle>
             <button type="button" className="text-button" onClick={() => go('Standpläne 2026')}>Zeiten aus einem Standplan von 2026 übernehmen</button>
             <p>Gleiche Zeiten sind bei verschiedenen Disziplinen möglich. Jede Standnummer ist während eines Starts nur einmal buchbar.</p>
             <h3>Kontrollzeiten und Zeitpuffer</h3>
             <div className="fields">
               <label>Kontrolle: Minuten vor dem Start
                 <input type="number" min="0" max="240" name="event.controlLead"
                   defaultValue={values['event.controlLead'] ?? config.event.controlLead ?? ''} placeholder="30 (wie bisher)" />
               </label>
               <label>Wegezeit zwischen Bereichen oder Orten (Minuten)
                 <input type="number" min="0" max="240" name="event.travel"
                   defaultValue={values['event.travel'] ?? config.event.travel ?? ''} placeholder="0" />
               </label>
               <label>Waffenübergabe (Minuten)
                 <input type="number" min="0" max="240" name="event.buffer" defaultValue={values['event.buffer'] ?? config.event.buffer ?? 0} />
               </label>
             </div>
              <p>Trägst du eine Kontrollzeit ein, hält das Portal diese Zeit bei eigenen Starts und gemeinsam genutzten Waffen frei. Ohne Eintrag bleibt die bisherige Planung mit 30 Minuten auf der Startkarte erhalten.</p>
              <details className="config-options">
                <summary>Wegezeiten für einzelne Verbindungen</summary>
                <p>Gilt in beide Richtungen. Verwende die Orts- und Bereichsnamen aus den jeweiligen Standplänen.</p>
                {routes.map((route, index) => {
                  const edit = (key, value) => setRoutes(routes.map((item, i) => i === index ? { ...item, [key]: value } : item));
                  return <fieldset key={index}><legend>Verbindung {index + 1}</legend><div className="fields">
                    {routeFields.map(([key, label]) => <label key={key}>{label}<input required maxLength={250}
                      value={route[key]} onChange={(e) => edit(key, e.target.value)} /></label>)}
                    <label>Minuten<input type="number" min="0" max="240" required value={route.minutes}
                      onChange={(e) => edit('minutes', e.target.value)} /></label>
                  </div><button type="button" className="text-button" onClick={() => {
                    setDirty(true);
                    setRoutes(routes.filter((_, i) => i !== index));
                  }}>Verbindung entfernen</button></fieldset>;
                })}
                <button type="button" className="secondary" onClick={() => {
                  setDirty(true);
                  const place = form.current.elements.namedItem('event.place').value;
                  setRoutes([...routes, { fromPlace: place, fromRange: ranges[0]?.name ?? '', toPlace: place, toRange: '', minutes: '' }]);
                }}>Verbindung hinzufügen</button>
              </details>
            {rows.map((row) => <fieldset className="discipline-settings" key={row.id}>
              <legend>{row.name} · {ranges.find(({ id }) => id === row.area).name}</legend>
                <p>Durchgangsdauer: {durationFor(row)} Minuten, maximal {longestDuration(durationFor(row), row.classes)} Minuten mit Klassenabweichung
                 {!locked && <button type="button" className="text-button" onClick={() => {
                   go('Disziplinen');
                   openDiscipline(row.id);
                 }}>Dauer ändern</button>}</p>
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
           <section className="panel spaced" data-section="Abrechnung" hidden={section !== 'Abrechnung'}>
             <SectionTitle icon={FileText}>Rechnung und Überweisung</SectionTitle>
            <div className="fields">{fields('issuer', issuerFields.map(([key, label, type, options]) => [key, label, type, { ...options, defaultValue: values[`issuer.${key}`] ?? config.issuer[key] ?? '' }]))}</div>
          </section>
        </fieldset>
         {section === 'Übersicht' && preview && <section className="panel">
           <h2>{preview.event.title}</h2>
           <p>{formatDate(preview.event.date)} · {preview.event.place}</p>
           <p>{registrationPeriod(preview.event) || 'Anmeldung ohne Datumsgrenzen'}</p>
           {!locked && <FeeChanges current={config} preview={preview} />}
           <details className="config-options">
             <summary>Zeiten, Fristen und Rechnung</summary>
             {preview.blocks?.map((b, i) => <p key={i}>Pause: {b.range} · {b.lane ? `Stand ${b.lane}` : 'alle Stände'} · {formatTime(b.start)} bis {formatTime(b.end)} Uhr</p>)}
              <p>Kontrolle: {preview.event.controlLead ?? 30} Minuten vor dem Start{preview.event.controlLead == null && ' (nur auf der Startkarte)'}
                {' · '}Wegezeit: {preview.event.travel ?? 0} Minuten · Waffenübergabe: {preview.event.buffer ?? 0} Minuten</p>
              {preview.event.routes?.map((route) => <p key={routeKey(route)}>{route.fromPlace} · {route.fromRange} ↔ {route.toPlace} · {route.toRange}: {route.minutes} Minuten</p>)}
             <p>Rechnung: {preview.issuer.name} · Zahlungsziel: {preview.issuer.paymentDays} Tage</p>
              <p>Vereinsprüfung: {preview.event.reviewUntil ? formatDate(preview.event.reviewUntil) : 'ohne Frist'}</p>
             <p>Offizielle Abgabe: {preview.event.submitUntil ? formatDate(preview.event.submitUntil) : 'ohne Frist'} · Ergebnisabgabe: {preview.event.resultsUntil ? formatDate(preview.event.resultsUntil) : 'ohne Frist'}</p>
           </details>
          <RuleReview report={locked && demo.ruleReview || inspectRules(profile, preview)} config={preview}
            previous={demo.ruleReview} locked={locked} value={review} change={setReview} />
        </section>}
        {notice && <p className="notice" role="status">{notice}</p>}
        <div className="panel-actions">
          {step === 6 ? <button type="button" className="text-button" onClick={() => go(beforeReview)}>← Zurück zu {beforeReview}</button>
            : !initialSection && step > 0 && <button type="button" className="text-button" onClick={() => go(sections[step - 1])}>← Zurück</button>}
          {step < 6 ? initialSection ? <button className="button" type="button" onClick={() => advance(true)}>{locked ? 'Übersicht ansehen' : 'Zur Prüfung und Freigabe'}</button>
            : <button className="button" type="submit">Weiter: {sections[step + 1]} →</button>
            : !locked && <button className="button" type="button" onClick={publish}>{demo.unpublished ? 'Termin veröffentlichen' : 'Änderungen speichern'}</button>}
        </div>
      </form>
    </>
  );
}
