import React, { useState } from 'react';
import { complete, formatRings, maxBlock, modes, programLabel, sum, validScore } from './scoring';
import { roleNames } from './roles';
import { formatDate, formatFee, formatTime, resolveEntry, statusLabels, totalFee } from './demo';

export function download(demo, kind, extra = {}) {
  return `/api/download/${kind}?${new URLSearchParams({ event: demo.eventId, ...extra })}`;
}

export function CardPrint({ demo, start, primary = false }) {
  const query = start ? { start, print: '1' } : { print: '1' };
  return <div className="import-form print-controls">
    <a className={primary ? 'button' : undefined} target="_blank" rel="noopener" href={download(demo, 'cards', query)}>
      {start ? `Nr. ${start} nachdrucken` : 'Startkarten drucken'} (A4)</a>
    <a target="_blank" rel="noopener" href={download(demo, 'cards', { ...query, paper: 'A5' })}>Einzelblatt A5</a>
  </div>;
}

function data(e) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
}

export function championshipGroups(demo) {
  const days = [...demo.events].sort((a, b) => a.date.localeCompare(b.date));
  const championships = demo.championships ?? [...new Map(days.map((day) => [day.series, {
    id: day.series, name: day.title, year: Number(day.date.slice(0, 4)),
  }])).values()];
  return championships.map((c) => ({ ...c, days: days.filter((d) => d.series === c.id) }))
    .sort((a, b) => b.year - a.year || a.days[0].date.localeCompare(b.days[0].date));
}

function AuditChange({ value }) {
  return <span>Stand {value.lane} · {value.present ? 'anwesend' : 'nicht anwesend'} · {value.checked ? 'kontrolliert' : 'nicht kontrolliert'}
    {value.targets && ` · Scheiben ${value.targets}`}{value.handedOver && ' · übergeben'} · {value.absent ? 'nicht angetreten' : value.series?.join(' / ') || 'noch keine Ringe'}</span>;
}

export function Calendar({ demo, command, selectDay }) {
  const { event } = demo.config;
  const admin = demo.session?.role === 'admin';
  const [message, setMessage] = useState('');
  const [target, setTarget] = useState('');
  const groups = championshipGroups(demo);
  const selected = groups.find((c) => c.id === target);
  const active = groups.find((c) => c.id === demo.series);
  return <>
    <div className="page-heading"><h1>Meisterschaften</h1></div>
    {!admin && groups.map((group) => <section key={group.id} className="spaced">
      <h2>{group.name}</h2>
      <div className="calendar-grid">{group.days.map((day) => (
        <button key={day.id} className="panel day" aria-pressed={day.id === demo.eventId} onClick={() => selectDay(day.id)}>
          <strong>{formatDate(day.date)} {day.archived && '· Archiv'}</strong>
          <h3>{day.title}</h3><p>{day.place}</p>
          {day.reportUntil && <small>Meldeschluss {formatDate(day.reportUntil)}</small>}
          {day.status && <span className="status">{statusLabels[day.status]}</span>}
        </button>
      ))}</div>
    </section>)}
    {admin && <>
      {demo.unpublished && <section className="panel spaced"><h2>{event.title}</h2><p>Dieser Termin ist noch ein Entwurf.</p>
        <button className="button" onClick={() => selectDay(demo.eventId, 'configuration')}>Entwurf fortsetzen</button></section>}
      <section className="panel spaced">
        <h2>Neuen Wettkampftag anlegen</h2>
        <p>Vorlage: <strong>{event.title} · {formatDate(event.date)}</strong></p>
        <p>Der Tag oben liefert nur die Vorlage für Disziplinen, Zeiten, Stände und Rechnungsdaten.</p>
        <form onSubmit={async (e) => {
          const values = data(e);
          const next = await command('/copy', values);
          if (next) selectDay(next.eventId, 'configuration');
        }}>
          <label>Gehört zu <select name="championshipId" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Neue Meisterschaft</option>
            {groups.map((c) => <option key={c.id} value={c.id} disabled={c.days.every((d) => d.archived) || c.days.some((d) => d.publication === 'final')}>
              {c.year} · {c.name}</option>)}
          </select></label>
          {!selected ? <div className="fields">
            <label>Name der Meisterschaft<input name="name" required maxLength={250} placeholder="z. B. Landesmeisterschaft 2027" /></label>
            <label>Art<select name="kind" defaultValue={active?.kind}>
              {['Landesmeisterschaft', 'Bundesmeisterschaft', 'Sonstiger Wettkampf'].map((kind) => <option key={kind}>{kind}</option>)}
            </select></label>
          </div> : <p className="notice">Gemeinsame Wertung mit {selected.days.length} weiteren Terminen. Pro Person und Disziplin ist ein Start möglich.</p>}
          <div className="fields">
            <label>Wettkampf am neuen Ort<input required name="title" placeholder="z. B. Landesmeisterschaft Siegen" /></label>
            <label>Ort<input required name="place" defaultValue={event.place} /></label>
            <label>Neuer Wettkampftag<input required type="date" name="date" min={selected && `${selected.year}-01-01`} max={selected && `${selected.year}-12-31`} /></label>
          </div>
          <button className="button">Als Entwurf anlegen und weiter</button>
        </form>
      </section>
      {groups.map((group) => <details className="panel spaced" key={group.id} open={group.id === demo.series}>
        <summary>{group.name} · {group.days.length} {group.days.length === 1 ? 'Termin' : 'Termine'}</summary>
        {group.days.map((day) => <div key={day.id} className="office-row">
          <strong>{formatDate(day.date)} · {day.title}</strong><p>{day.place}{day.archived && ' · Archiv'}</p>
          <button className="text-button" onClick={() => selectDay(day.id, 'configuration')}>
            {day.unpublished ? 'Entwurf fortsetzen' : 'Einstellungen ansehen'}</button>
        </div>)}
      </details>)}
      <details className="panel spaced">
        <summary>Ausschreibung und Archiv · {event.title} · {formatDate(event.date)}</summary>
        <form className="import-form" onSubmit={(e) => {
          const { file } = data(e);
          if (file.size > 5242880) return setMessage('Die PDF ist größer als 5 MB.');
          const reader = new FileReader();
          reader.onload = async () => {
            if (await command('/announcement', { pdf: reader.result.split(',')[1] })) setMessage('Ausschreibung gespeichert.');
          };
          reader.readAsDataURL(file);
        }}>
          <label>Ausschreibung <input required name="file" type="file" accept=".pdf" /></label>
          <button className="button" disabled={demo.archived}>PDF hinterlegen</button>
        </form>
        <p role="status">{message}</p>
        <button className="text-button" onClick={() => {
          if (window.confirm(`${event.title} am ${formatDate(event.date)} ${demo.archived ? 'wieder öffnen' : 'archivieren'}?`)) command('/archive');
        }}>{demo.archived ? 'Archivierung aufheben' : 'Wettkampftag archivieren'}</button>
      </details>
      <details className="panel"><summary>Änderungsprotokoll · letzte 50 Aktionen</summary>
        {demo.audit.map((item, i) => <div key={i} className="office-row">
          <strong>{auditLabels[item.action] ?? item.action} {item.subject}{item.startNumber && ` · Start ${item.startNumber}`}</strong>
          <p>{new Date(item.at).toLocaleString('de-DE')} · {item.actor} {roleNames[item.role]} · {demo.events.find((day) => day.id === item.event)?.title}</p>
          {item.before && item.after ? <>
            <p>Vorher: <AuditChange value={item.before} /></p><p>Danach: <AuditChange value={item.after} /></p>
            {item.paperChecked && <p>Standaufsicht hat den Kontrollvermerk auf der Papierkarte geprüft.</p>}
          </> : item.series?.join(' / ')} {item.roles?.map((r) => roleNames[r] ?? r).join(', ')}
        </div>)}
      </details>
    </>}
  </>;
}

const auditLabels = {
  '/copy': 'Termin angelegt', '/config': 'Wettkampf eingerichtet', '/result': 'Ergebnis gespeichert',
  '/control': 'Kontrolle gespeichert', '/move': 'Start verschoben', '/access': 'Zugang geändert',
  '/registration': 'Anmeldung gespeichert', '/review': 'Vereinsprüfung', '/release': 'Startplan freigegeben',
  '/withdraw': 'Anmeldung zurückgezogen', '/proxy': 'Stellvertretend angemeldet', '/publish': 'Ergebnisfreigabe geändert',
  '/confirm-ready': 'Anmeldungen bestätigt', '/payment': 'Zahlung geändert', '/club-payment': 'Vereinszahlung',
  '/archive': 'Archivstatus geändert', '/reset': 'Demo zurückgesetzt', '/members': 'Mitglieder importiert',
  '/qualification': 'Qualifikation geändert', '/member-division': 'Wertungsgruppe geändert',
  '/suggest': 'Mannschaften vorgeschlagen', '/announcement': 'Ausschreibung gespeichert',
};

export function Qualifications({ demo, command }) {
  const [notice, setNotice] = useState('');
  const [disciplineId, setDiscipline] = useState(demo.config.disciplines[0].id);
  const discipline = demo.config.disciplines.find((d) => d.id === disciplineId);
  return <section className="panel spaced">
    <h2>Qualifikation und Sonderfreigaben</h2>
    <p>Für die Übernahme müssen Disziplin, Serien und Ringwertung übereinstimmen. Es zählen nur endgültige Ergebnisse.</p>
    <div className="fields"><label>Ergebnisse übernehmen aus<select disabled={demo.configurationLocked} value={demo.source ?? ''} onChange={(e) => command('/qualification', { source: e.target.value })}>
      <option value="">Nur manuelle Nachweise</option>
      {demo.events.filter((day) => day.date < demo.config.event.date).map((day) => <option value={day.id} key={day.id}>{day.title} · {formatDate(day.date)}</option>)}
    </select></label></div>
    <form onSubmit={async (e) => {
      const v = data(e);
      if (await command('/qualification', { ...v, disciplineId, score: v.score === '' ? null : Number(v.score), approved: !!v.approved })) setNotice('Nachweis gespeichert.');
    }}>
      <div className="fields">
        <label>Mitglied<select name="number" required>{demo.members.map((m) => <option key={m.number} value={m.number}>{m.name} · {m.number}</option>)}</select></label>
        <label>Disziplin<select value={disciplineId} onChange={(e) => setDiscipline(e.target.value)}>{demo.config.disciplines.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>Nachgewiesene Ringe<input type="number" step=".1" min="0" name="score" /></label>
        <label>Wertung des Nachweises<select name="mode" key={disciplineId} defaultValue={discipline.program.mode}>
          {Object.entries(modes).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        <label>Klassenfreigabe<select key={disciplineId} name="category"><option value="">Automatische Klasse</option>{discipline.classes.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label>Nachweis / Begründung<input name="reason" required maxLength="250" /></label>
      </div>
      <label className="checkbox"><input type="checkbox" name="approved" /> Ausnahme vom Ringlimit genehmigt</label>
      <button className="button">Nachweis speichern</button>
      <p role="status">{notice}</p>
    </form>
    {Object.entries(demo.exceptions ?? {}).flatMap(([number, list]) => Object.entries(list).map(([id, item]) =>
      <p key={number + id}>{number} · {id} · {item.category || 'Automatisch'} · {item.score ?? '–'} Ringe · {item.program ? programLabel(item.program) : 'Bitte Wertung neu bestätigen'} {item.approved && '· Ausnahme'} · {item.reason}</p>))}
  </section>;
}

export function ProxyForm({ demo, command }) {
  const [entries, setEntries] = useState([]);
  const [notice, setNotice] = useState('');
  const available = demo.members.filter((member) => !demo.registrations[member.number]);
  if (!available.length || demo.closed) return null;
  return <details className="panel spaced">
    <summary>{demo.session.role === 'state' ? 'Nachmeldung erfassen' : 'Mitglied ohne Portalzugang melden'}</summary>
    <form onSubmit={async (e) => {
      const v = data(e);
      const next = entries.map((_, i) => ({ slotId: v[`slot${i}`], lane: Number(v[`lane${i}`]), weapon: v[`weapon${i}`], teamRequested: !!v[`team${i}`] }));
      if (await command('/proxy', { number: v.number, entries: next })) {
        setEntries([]);
        setNotice('Meldung zur Vereinsprüfung eingereicht.');
      }
    }}>
      <label>Mitglied <select required name="number">{available.map((m) => <option key={m.number} value={m.number}>{m.name} · {m.club}</option>)}</select></label>
      {entries.map((key, i) => <div className="fields" key={key}>
        <label>Durchgang<select required name={`slot${i}`}>{demo.config.slots.map((slot) => {
          const { discipline: d } = resolveEntry({ slotId: slot.id }, demo.config);
          const free = Array.from({ length: d.capacity }, (_, j) => j + (d.firstLane ?? 1)).filter((lane) => !demo.occupiedBySlot[slot.id].includes(lane));
          return <option key={slot.id} value={slot.id} disabled={!free.length}>{d.name} · {formatTime(slot.minutes)} · frei: {free.join(', ')}</option>;
        })}</select></label>
        <label>Stand<input type="number" name={`lane${i}`} min="1" required /></label>
        <label>Gemeinsame Kennung (optional)<input name={`weapon${i}`} /></label>
        <label>Mannschaft gewünscht<input type="checkbox" name={`team${i}`} /></label>
        <button type="button" className="text-button" onClick={() => setEntries(entries.filter((k) => k !== key))}>Entfernen</button>
      </div>)}
      <div className="import-form">
        <button type="button" className="text-button" onClick={() => setEntries([...entries, crypto.randomUUID()])}>+ Start hinzufügen</button>
        <button className="button" disabled={!entries.length}>Einreichen</button>
      </div>
      <p role="status">{notice}</p>
    </form>
  </details>;
}

function ResultForm({ row, command }) {
  const [notice, setNotice] = useState('');
  const [edit, setEdit] = useState(null);
  const current = edit ?? row;
  const stale = edit && edit.revision !== row.revision;
  const p = row.program;
  const values = Array.from({ length: p.blocks }, (_, i) => current.series?.[i] ?? '');
  const numbers = values.filter((s) => String(s).trim()).map((s) => Number(String(s).replace(',', '.')));
  const gap = values.some((s, i) => !String(s).trim() && values.slice(i + 1).some((n) => String(n).trim()));
  const invalid = numbers.some((n) => !validScore(n, p));
  const partial = numbers.length > 0 && numbers.length < p.blocks;
  function update(changes) {
    setNotice('');
    setEdit({ ...current, ...changes });
  }
  return <form onSubmit={async (e) => {
    const v = data(e);
    if (gap || stale || invalid) return;
    if (await command('/result', { number: row.member.number, slotId: row.slot.id, revision: current.revision, targets: v.targets, series: numbers,
      checked: !!v.checked, present: !!v.present, absent: !!v.absent })) {
      setEdit(null);
      setNotice(partial ? 'Zwischenstand gespeichert. Noch nicht in der Rangliste.' : 'Gespeichert.');
    }
  }}>
    <p><strong>{programLabel(p)}</strong> · {p.version}</p>
    {row.handedOver && <p>Am Stand übergeben: {new Date(row.handedOver).toLocaleString('de-DE')} · Scheiben {row.targets}</p>}
    {row.handedOver && !row.checked && <p className="notice">Bitte Anwesenheit und Waffenkontrolle von der Papierkarte übernehmen.</p>}
    <p>Höchstens {formatRings(maxBlock(p), p)} Ringe je Serie.</p>
    <div className="import-form">
      {[['present', 'Anwesend'], ['checked', 'Waffenkontrolle'], ['absent', 'Nicht angetreten']].map(([key, title]) =>
        <label key={key}><input type="checkbox" name={key} checked={!!current[key]} onChange={(e) => update({ [key]: e.target.checked })} /> {title}</label>)}
    </div>
    <div className="fields">
      <label>Scheibennummern<input name="targets" value={current.targets ?? ''} onChange={(e) => update({ targets: e.target.value })} /></label>
      {values.map((value, i) => <label key={i}>{i + 1}. Serie
        <input inputMode={p.mode === 'whole' ? 'numeric' : 'decimal'} pattern={p.mode === 'whole' ? '[0-9]{1,3}' : '[0-9]{1,3}([.,][0-9])?'} value={String(value).replace('.', ',')}
          onChange={(e) => update({ series: values.with(i, e.target.value) })} /></label>)}
    </div>
    <p><strong>Summe: {invalid ? '–' : formatRings(sum(numbers), p)} Ringe</strong> · {numbers.length} von {p.blocks} Serien</p>
    {invalid && <p role="alert">Bitte {modes[p.mode]} von 0 bis {formatRings(maxBlock(p), p)} eintragen.</p>}
    {gap && <p role="alert">Bitte die Serien der Reihe nach eintragen.</p>}
    {stale && <p role="alert">Dieser Start wurde an einem anderen Arbeitsplatz geändert. Deine Eingaben sind noch sichtbar.
      {' '}<button type="button" className="text-button" onClick={() => setEdit(null)}>Eigene Eingaben verwerfen und aktuellen Stand laden</button></p>}
    <button className="button" disabled={gap || stale || invalid}>{partial ? 'Zwischenstand speichern' : 'Start speichern'}</button> <span role="status">{notice}</span>
  </form>;
}

function LaneTable({ demo, rows }) {
  const { disciplines, slots } = demo.config;
  const areas = new Map(disciplines.map((d) => [d.range.trim().toLowerCase(), d]));
  const clubs = [...new Set(rows.map(({ member }) => member.club))].sort();
  return <details className="office-row">
    <summary>Grafische Standeinteilung nach Kameradschaft</summary>
    {[...areas].map(([key, area]) => {
      const ids = disciplines.filter((d) => d.range.trim().toLowerCase() === key).map((d) => d.id);
      const times = [...new Set(slots.filter((s) => ids.includes(s.disciplineId)).map((s) => s.minutes))].sort((a, b) => a - b);
      const lanes = Array.from({ length: area.capacity }, (_, i) => (area.firstLane ?? 1) + i);
      return <div key={key} className="table-scroll">
        <h3>{area.range}</h3>
        <table className="plan-grid">
          <thead><tr><th>Zeit</th>{lanes.map((n) => <th key={n}>Stand {n}</th>)}</tr></thead>
          <tbody>{times.map((time) => <tr key={time}>
            <th>{formatTime(time)}</th>
            {lanes.map((n) => {
              const row = rows.find((r) => ids.includes(r.discipline.id) && r.lane === n && r.slot.minutes <= time && time < r.slot.minutes + r.discipline.duration);
              const blocked = slots.some((s) => ids.includes(s.disciplineId) && s.minutes === time && demo.occupiedBySlot[s.id].includes(n));
              return row ? <td key={n} style={{ background: `hsl(${clubs.indexOf(row.member.club) * 137 + 155} 48% 90%)` }}>
                <strong>{row.member.name}</strong><small>{row.member.club}</small><small>{row.discipline.name} · {formatTime(row.slot.minutes)}</small>
              </td> : <td key={n}>{blocked ? 'Belegt / gesperrt' : '–'}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>;
    })}
  </details>;
}

function stationStatus(row) {
  if (row.absent) return 'Nicht angetreten';
  if (row.evaluated || row.series?.length || row.scoringStarted) return 'In Auswertung';
  if (row.handedOver) return 'Übergeben';
  if (row.targets) return 'Scheiben erfasst';
  if (row.checked) return 'Waffe geprüft';
  return row.present ? 'Anwesend' : 'Anwesenheit offen';
}

function StationForm({ row, role, command, locked }) {
  const [edit, setEdit] = useState(null);
  const [notice, setNotice] = useState('');
  const current = edit ?? row;
  const stale = edit && edit.revision !== row.revision;
  const range = role === 'range';
  function update(values) {
    setNotice('');
    setEdit({ ...current, ...values });
  }
  async function save(changes) {
    if (await command('/control', { number: row.member.number, slotId: row.slot.id, revision: current.revision, ...changes })) {
      setEdit(null);
      setNotice(changes.handover ? 'Übergabe gespeichert.' : 'Gespeichert.');
    }
  }
  const readOnly = locked || row.evaluated || row.handedOver || (range && row.absent);
  return <>
    <p>{row.checked ? 'Waffenkontrolle in Ordnung' : 'Keine digitale Waffenkontrolle'}
      {row.targets && ` · Scheiben ${row.targets}`}{row.handedOver && ` · Übergabe ${new Date(row.handedOver).toLocaleString('de-DE')}`}</p>
    {stale && <p role="alert">Dieser Start wurde inzwischen geändert. <button className="text-button" onClick={() => setEdit(null)}>Aktuellen Stand laden</button></p>}
    {!readOnly && (range ? <form onSubmit={(e) => {
      e.preventDefault();
      const handover = e.nativeEvent.submitter?.value === 'handover';
      if (handover && !window.confirm('Startkarte und Scheiben an das Auswertungsbüro übergeben?')) return;
      save({ targets: current.targets, handover, paperChecked: !!current.paperChecked });
    }}>
      <div className="fields"><label>Scheibennummern<input required maxLength={120} value={current.targets ?? ''}
        placeholder="z. B. 101–106, 109" onChange={(e) => update({ targets: e.target.value })} /></label></div>
      {!row.checked && <label className="checkbox"><input type="checkbox" checked={!!current.paperChecked}
        onChange={(e) => update({ paperChecked: e.target.checked })} />Waffenkontrolle auf der Papierkarte bestätigt</label>}
      <div className="panel-actions">
        <button className="secondary" disabled={stale}>Scheiben speichern</button>
        <button className="button" value="handover" disabled={stale || !(row.checked || current.paperChecked)}>An Auswertung übergeben</button>
      </div>
    </form> : <div className="import-form">
      <button className="secondary" disabled={row.present && !row.checked} onClick={() => save({ present: true, checked: false })}>
        {row.checked ? 'Kontrolle zurücknehmen' : 'Anwesend'}</button>
      <button className="button" disabled={row.checked} onClick={() => save({ present: true, checked: true })}>Anwesend und Waffe geprüft</button>
      {!row.targets && <button className="text-button" onClick={() => {
        if (row.absent || window.confirm(`${row.member.name} für diesen Start als nicht angetreten melden?`))
          save({ present: false, checked: false, absent: !row.absent });
      }}>{row.absent ? 'Nichtantritt aufheben' : 'Nicht angetreten'}</button>}
    </div>)}
    {notice && <p role="status">{notice}</p>}
  </>;
}

export function Operations({ demo, command }) {
  const { role } = demo.session;
  const admin = role === 'admin';
  const [view, setView] = useState(role === 'cashier' ? 'Rechnungen' : role === 'scorer' ? 'Kontrolle & Ringe' : 'Standplan');
  const [filter, setFilter] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const station = role === 'control' || role === 'range';
  const rows = demo.members.flatMap((member) => {
    const reg = demo.registrations[member.number];
    return (reg?.entries ?? []).map((entry) => ({ member, reg, ...resolveEntry(entry, demo.config) }));
  }).sort((a, b) => a.slot.minutes - b.slot.minutes || a.lane - b.lane);
  const released = rows.filter(({ reg }) => reg.status === 'released');
  const open = (r) => !r.absent && !r.evaluated && !r.handedOver && (role === 'range' || !r.checked);
  const search = filter.trim().toLowerCase();
  const exact = /^\d{6,}$/.test(search);
  const visible = rows.filter((row) => exact ? row.startNumber === search :
    (!station || !onlyOpen || open(row)) && [row.member.name, row.member.club, row.discipline.name, row.category, formatTime(row.slot.minutes), row.startNumber ?? '']
      .some((value) => value.toLowerCase().includes(search)));
  return <>
    <div className="page-heading"><h1>{admin || role === 'state' ? 'Wettkampfbüro' : roleNames[role]}</h1></div>
    {admin && <nav className="config-nav spaced">{['Standplan', 'Kontrolle & Ringe', 'Rechnungen', 'Qualifikation'].map((name) =>
      <button key={name} aria-current={view === name ? 'page' : undefined} onClick={() => setView(name)}>{name}</button>)}</nav>}
    {view === 'Qualifikation' ? <Qualifications demo={demo} command={command} /> : <section className="panel spaced">
      <div className="import-form">
        {(admin || role === 'state') && !!released.length && <CardPrint demo={demo} />}
        {admin && !!released.length && <a href={download(demo, 'invoice')}>Alle Rechnungen (PDF)</a>}
      </div>
      {!rows.length && <p>{station || role === 'scorer' ? 'Für diesen Tag sind keine Starts freigegeben.' : 'Noch keine eingereichten Meldungen.'}</p>}
      {view === 'Standplan' && !station && <LaneTable demo={demo} rows={rows} />}
      {view === 'Standplan' && !!released.length && <>
        <h2>Wettkampftag · {formatDate(demo.config.event.date)}</h2>
        <p>Starts: {released.length} · Anwesend: {released.filter((r) => r.present).length} · Waffe geprüft: {released.filter((r) => r.checked).length}
          {' '}· Nicht angetreten: {released.filter((r) => r.absent).length} · Übergeben: {released.filter((r) => r.handedOver).length}</p>
        {station && <label className="checkbox"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
          Nur offene {role === 'control' ? 'Kontrollen' : 'Übergaben'} ({released.filter(open).length})</label>}
      </>}
      {view !== 'Rechnungen' && <>
        <div className="fields"><label>Startnummer oder Name<input type="search" placeholder="z. B. 000123" value={filter}
          onFocus={(e) => e.target.select()} onChange={(e) => setFilter(e.target.value)} /></label></div>
        {search && !visible.length && <p role="status">Kein passender Start. Bitte Wettkampftag und Startnummer prüfen.</p>}
      </>}
      {view === 'Standplan' && visible.map((r) => <details className="office-row" key={r.startNumber} open={exact}>
        <summary><strong>{formatTime(r.slot.minutes)} · {r.discipline.range} · Stand {r.lane}</strong> — {r.member.name} · {r.discipline.name}
          <small>Nr. {r.startNumber} · {r.member.club} · {r.category}{r.team && ` · ${r.team}`}{r.weapon && ` · ${r.weapon}`} · {r.reg.status === 'released' ? stationStatus(r) : statusLabels[r.reg.status]}</small></summary>
        {(admin || role === 'state') && r.reg.status === 'released' && <CardPrint demo={demo} start={r.startNumber} />}
        {station && <StationForm row={r} role={role} command={command} locked={demo.archived || demo.publication === 'final'} />}
        {role === 'state' && !demo.archived && demo.publication === 'internal' && <form onSubmit={(e) => {
          const v = data(e);
          command('/move', { number: r.member.number, slotId: r.slot.id, nextSlot: v.nextSlot, lane: Number(v.lane) });
        }}>
          <div className="fields">
            <label>Neuer Durchgang<select name="nextSlot" defaultValue={r.slot.id}>{demo.config.slots.filter((s) => s.disciplineId === r.discipline.id)
              .map((s) => <option value={s.id} key={s.id}>{formatTime(s.minutes)} Uhr · {r.discipline.capacity - demo.occupiedBySlot[s.id].length} frei</option>)}</select></label>
            <label>Stand<input type="number" required name="lane" defaultValue={r.lane} /></label>
          </div><button className="button">Start verschieben</button>
        </form>}
      </details>)}
      {view === 'Kontrolle & Ringe' && <>
        <p>Nur freigegebene Starts. Serien in Schussreihenfolge eintragen. Eine leere Eingabe speichert nur die Kontrolle.</p>
        {visible.filter((r) => r.reg.status === 'released').map((r) => <details key={r.startNumber} className="office-row" open={exact}>
          <summary>Nr. {r.startNumber} · {formatTime(r.slot.minutes)} · Stand {r.lane} · {r.member.name} · {r.discipline.name} · {r.absent ? 'Nicht angetreten' :
            complete(r) ? `${formatRings(sum(r.series), r.program)} Ringe` : r.series?.length ? `${r.series.length} von ${r.program.blocks} Serien` : stationStatus(r)}</summary>
          {demo.publication !== 'final' && !demo.archived ? <ResultForm row={r} command={command} /> : <p>Wertung abgeschlossen.</p>}
        </details>)}
      </>}
      {view === 'Rechnungen' && <Payments demo={demo} command={command} />}
    </section>}
  </>;
}

function Payments({ demo, command }) {
  const [onlyOpen, setOpen] = useState(false);
  const invoices = demo.members.flatMap((m) => {
    const reg = demo.registrations[m.number];
    return reg?.invoice ? [{ ...reg.invoice, member: m, amount: totalFee(reg.entries, demo.config) }] : [];
  });
  const open = invoices.filter((i) => !i.paid && !i.cancelled && i.amount);
  const clubs = [...new Set(open.map((i) => i.member.club))];
  return <>
    <p><strong>{open.length} offen · {formatFee(open.reduce((sum, i) => sum + i.amount, 0))}</strong></p>
    {invoices.length > 0 && <details className="office-row">
      <summary>Vereinsweise abrechnen</summary>
      <a href={download(demo, 'clubs')}>Sammelübersichten (PDF)</a>
      {clubs.map((club) => {
        const amount = open.filter((i) => i.member.club === club).reduce((a, i) => a + i.amount, 0);
        return <p key={club}>{club} · {formatFee(amount)} <button className="text-button" onClick={() => {
          if (window.confirm(`${formatFee(amount)} für ${club} als bezahlt buchen?`)) command('/club-payment', { club, amount });
        }}>Vereinszahlung verbuchen</button></p>;
      })}
    </details>}
    <label><input type="checkbox" checked={onlyOpen} onChange={(e) => setOpen(e.target.checked)} /> Nur offene Posten</label>
    {(onlyOpen ? open : invoices).map((item) => {
      const number = item.member.number;
      return <div key={item.number} className="office-row">
        <strong>{item.member.name} · {item.member.club} · {formatFee(item.amount)}</strong>
        <p>{item.cancelled ? `Storniert · ${item.cancelled.reason}` : item.paid ? `Bezahlt am ${formatDate(item.paid)}` : `Fällig ${formatDate(item.due)}`}</p>
        <div className="import-form">
          <a href={download(demo, 'invoice', { number })}>{item.number}</a>
          {item.cancelled ? <a href={download(demo, 'credit', { number })}>Stornorechnung</a> : <>
            <button className="text-button" onClick={() => command('/payment', { number, status: item.paid ? 'open' : 'paid' })}>{item.paid ? 'Zahlung zurücknehmen' : 'Zahlung verbuchen'}</button>
            <button className="text-button" onClick={() => {
              const reason = window.prompt('Rechnung vollständig stornieren – Grund:');
              if (reason) command('/payment', { number, status: 'cancelled', reason });
            }}>Stornieren</button>
          </>}
        </div>
      </div>;
    })}
  </>;
}

export function Results({ demo, command }) {
  const [combined, setCombined] = useState(false);
  const { publication } = demo;
  const standings = combined && demo.combined ? demo.combined : demo.standings;
  const state = demo.session.role === 'state';
  const ties = standings.some((group) => group.scores.some((score) => score.review));
  const labels = { internal: state || demo.session.role === 'admin' ? 'Interne Wertung' : 'Noch keine Ergebnisse veröffentlicht', preliminary: 'Vorläufige Ergebnisse', final: 'Endgültige Ergebnisse' };
  return <section className="panel print-panel">
    <div className="eyebrow">{demo.config.event.title} · {formatDate(demo.config.event.date)}</div>
    <h1>{combined ? demo.championships?.find((c) => c.id === demo.series)?.name ?? 'Zwischenstand · mehrere Wettkampftage' : labels[publication]}</h1>
    {!combined && demo.progress && <p>{demo.progress.scored} Ergebnisse · {demo.progress.absent} nicht angetreten · {demo.progress.open} Starts offen</p>}
    {(publication === 'preliminary' || combined) && <p className="notice">Unter Vorbehalt · Ergebnisse und Platzierungen können sich noch ändern.</p>}
    <div className="import-form print-controls">
      {demo.combined && <button className="text-button" onClick={() => setCombined(!combined)}>{combined ? 'Zur Tageswertung' : 'Meisterschaft zusammenfassen'}</button>}
      {!combined && <>
      {state && publication === 'internal' && <button className="button" disabled={!demo.progress} onClick={() => command('/publish', { stage: 'preliminary' })}>Live-Ergebnisse für alle angemeldeten Benutzer öffnen</button>}
      {state && publication === 'preliminary' && <>
        <button className="text-button" onClick={() => command('/publish', { stage: 'internal' })}>Live-Ergebnisse ausblenden</button>
        <button className="button" disabled={!!demo.progress?.open} onClick={() => {
          if (window.confirm(ties ? 'Gleichstände geprüft und geteilte Plätze bestätigt? Endgültig abschließen?' : 'Wertung endgültig abschließen?')) command('/publish', { stage: 'final', reviewed: ties });
        }}>Endgültig freigeben</button>
      </>}
      {publication === 'final' && standings.length > 0 && ['admin', 'state'].includes(demo.session.role) && <a href={download(demo, 'awards')}>Urkunden (PDF)</a>}
      </>}
      {!!standings.length && <button className="text-button" onClick={() => window.print()}>Ergebnislisten drucken</button>}
    </div>
    {!standings.length && <p>Es liegen noch keine sichtbaren Ergebnisse vor.</p>}
    {standings.map((group, i) => <div key={i} className="office-row">
      <h2>{group.name} · {group.category} · {group.kind}</h2>
      <p>{programLabel(group.program)} · {group.program.version}</p>
      <div className="table-scroll entry-table"><table>
        <thead><tr><th>Platz</th><th>Name</th><th>Verein</th><th>Serien / Einzelringe</th><th>Summe</th></tr></thead>
        <tbody>{group.scores.map((s, j) => <tr key={j}><td data-label="Platz">{s.rank} {s.review && (publication === 'final' ? 'geteilt' : '· prüfen')}</td><td>{s.name}</td>
          <td>{s.club}</td><td data-label="Ringe">{s.series.map((n) => formatRings(n, group.program)).join(' · ')}{s.spread != null && ` (Δ ${formatRings(s.spread, group.program)})`}</td><td data-label="Summe"><strong>{formatRings(s.total, group.program)}</strong></td></tr>)}</tbody>
      </table></div>
    </div>)}
  </section>;
}
