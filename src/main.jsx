import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown, ArrowRight, CalendarDays, Check, ChevronRight, ClipboardList, Clock3,
  Flag, LayoutDashboard, ListChecks, MapPin, Printer, Settings, Trophy, UsersRound,
} from 'lucide-react';
import {
  bookingError, emptyRegistration, formatDate, formatFee, formatTime,
  occupiedLanes, rangeKey, resolveEntry, statusLabels, submissionError, timeConflict, totalFee, weaponKey,
} from './demo';
import Configuration from './Configuration';
import Invoice from './Invoice';
import { Calendar, Operations, ProxyForm, Results, download } from './Operations';
import './styles.css';

const navigation = [
  { id: 'overview', label: 'Übersicht', icon: LayoutDashboard },
  { id: 'calendar', label: 'Kalender', icon: CalendarDays },
  { id: 'registration', label: 'Meldung', icon: ClipboardList },
  { id: 'review', label: 'Prüfung & Freigabe', icon: ListChecks },
  { id: 'schedule', label: 'Startplan', icon: CalendarDays },
  { id: 'office', label: 'Wettkampfbüro', icon: ClipboardList },
  { id: 'results', label: 'Ergebnisse', icon: Trophy },
  { id: 'configuration', label: 'Konfiguration', icon: Settings },
];

const progress = [
  { title: 'Start melden', role: 'Mitglied', completed: ['submitted', 'confirmed', 'released'] },
  { title: 'Meldung prüfen', role: 'Vereinsschießwart', completed: ['confirmed', 'released'] },
  { title: 'Plan freigeben', role: 'Landesschießwart', completed: ['released'] },
];

function Tower({ className }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 80 80" fill="none" className={className}>
      <path d="M7 68h66M14 68l8-10h36l8 10M24 58v-7h32v7M28 51V32h24v19M25 32h30v-6h-5v-6h-7v6h-6v-6h-7v6h-5v6M37 20v-6l3-6 3 6v6M34 51V38h5v13m3 0V38h5v13" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}

function sharedSchedule(demo) {
  const groups = new Map();
  for (const slot of demo.config.slots) {
    const discipline = demo.config.disciplines.find(({ id }) => id === slot.disciplineId);
    const key = `${slot.minutes}:${discipline.duration}:${rangeKey(discipline.range)}`;
    if (!groups.has(key)) {
      groups.set(key, { slot, discipline, names: [], free: discipline.capacity - occupiedLanes(slot, demo).size });
    }
    groups.get(key).names.push(discipline.name);
  }
  return [...groups.values()].sort((a, b) => a.slot.minutes - b.slot.minutes);
}

function Overview({ demo, registration, navigate }) {
  const { event, disciplines } = demo.config;
  const memberAction = {
    draft: ['registration', 'Starts melden'],
    submitted: ['registration', 'Meine Meldung ansehen'],
    confirmed: ['registration', 'Meine Meldung ansehen'],
    released: ['schedule', 'Zum Startplan'],
  }[registration.status];
  const action = {
    admin: ['configuration', 'Konfiguration öffnen'],
    club: ['review', 'Zur Vereinsprüfung'],
    state: ['review', 'Zur Freigabe'],
  }[demo.session?.role] ?? memberAction;
  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <div className="eyebrow hero-label"><Flag size={14} /> WETTKAMPFORGANISATION</div>
          <h1>{event.title}</h1>
          <p>Von der ersten Meldung bis zum freigegebenen Startplan – alles an einem Ort.</p>
          <div className="hero-meta"><span><MapPin size={17} /> {event.place}</span><span><CalendarDays size={17} /> {formatDate(event.date)}</span></div>
          <button className="button hero-button" onClick={() => navigate(action[0])}>{action[1]} <ArrowRight size={17} /></button>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="art-ring"><Tower /></div></div>
      </section>
      <div className="metrics">
        <Metric icon={Trophy} label="Disziplinen" value={disciplines.length} />
        <Metric icon={Clock3} label="Durchgänge mit freiem Stand" value={sharedSchedule(demo).filter(({ free }) => free > 0).length} />
        <Metric icon={ClipboardList} label={registration.status === 'draft' ? 'Starts im Entwurf' : 'Gemeldete Starts'} value={registration.entries.length} />
      </div>
      <section className="panel">
        <div className="section-heading"><div><div className="eyebrow">ABLAUF</div><h2>Dein Weg zum Start</h2></div><Status registration={registration} /></div>
        <ol className="steps">
          {progress.map((step, index) => {
            const done = step.completed.includes(registration.status);
            return <li key={step.title}><span className={done ? 'step-number done' : 'step-number'}>{done ? <Check size={18} /> : index + 1}</span><div><strong>{step.title}</strong><small>{step.role}</small></div></li>;
          })}
        </ol>
      </section>
    </>
  );
}

function Metric({ icon: Icon, label, value }) {
  return <div className="metric"><span className="metric-icon"><Icon size={20} /></span><div><strong>{value}</strong><small>{label}</small></div></div>;
}

function Status({ registration }) {
  return <span className="status">{statusLabels[registration.status]}</span>;
}

function PageHeading({ section, title, description, children }) {
  return <div className="page-heading"><div><div className="eyebrow">{section}</div><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}

function EntryTable({ entries, config, draft, remove, updateTeam }) {
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>Disziplin</th><th>Uhrzeit</th><th>Stand</th><th>Mannschaft</th><th>Startgeld</th>{draft && <th>Aktion</th>}</tr></thead>
        <tbody>
          {entries.map((entry) => resolveEntry(entry, config)).map(({ slot, discipline, category, lane, weapon, teamRequested, team }) => (
            <tr key={slot.id}>
              <td><strong>{discipline.name}</strong><small>{category}</small>{weapon && <small>Geteilt: {weapon}</small>}</td>
              <td>{formatTime(slot.minutes)} Uhr<small>Kontrolle {formatTime(slot.minutes - 30)} Uhr</small></td>
              <td><strong>Stand {lane}</strong><small>{discipline.range}</small></td>
              <td>
                {updateTeam ? (
                  <select aria-label={`Mannschaft für ${discipline.name}`} value={team ?? ''} onChange={(event) => updateTeam(slot.id, event.target.value)}>
                    <option value="">{teamRequested ? 'Gewünscht · offen' : 'Kein Wunsch'}</option>
                    {Array.from({ length: 20 }, (_, i) => <option key={i}>{`M${i + 1}`}</option>)}
                  </select>
                ) : (team || (teamRequested ? 'Gewünscht' : '–'))}
              </td>
              <td>{formatFee(discipline.fee)}</td>
              {draft && <td><button className="text-button" aria-label={`${discipline.name} entfernen`} onClick={() => remove(slot.id)}>Entfernen</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Registration({ demo, member, registration, change, command }) {
  const { config } = demo;
  const { disciplines, slots } = config;
  const [selectedId, setDisciplineId] = useState('');
  const [slotId, setSlotId] = useState('');
  const [lane, setLane] = useState(null);
  const [teamRequested, setTeamRequested] = useState(false);
  const [weaponChoice, setWeaponChoice] = useState('');
  const [newCode, setNewCode] = useState('');
  const weapon = weaponChoice === '+' ? weaponKey(newCode) : weaponChoice;
  const codes = [...new Set([...demo.weaponBookings, ...registration.entries].map((entry) => entry.weapon).filter(Boolean))];
  const [notice, setNotice] = useState('');
  const draft = registration.status === 'draft';
  const closed = demo.closed || demo.expired;
  const discipline = disciplines.find(({ id }) => id === selectedId) ??
    disciplines.find(({ id }) => demo.eligibleClasses[id]) ?? disciplines[0];
  const disciplineId = discipline.id;
  const sharedWith = disciplines.filter((other) => other.id !== disciplineId && rangeKey(other.range) === rangeKey(discipline.range));
  const category = demo.eligibleClasses[disciplineId];
  const qualification = demo.qualifications[disciplineId];
  const slot = slots.find(({ id }) => id === slotId);
  const occupied = slot ? occupiedLanes(slot, demo, member.number) : new Set();
  const conflict = slot && timeConflict(slot, registration.entries, demo, weapon);
  function clearTime() {
    setSlotId('');
    setLane(null);
    setNotice('');
  }

  async function add(event) {
    event.preventDefault();
    const error = bookingError(slot, lane, registration.entries, demo, member.number, weapon);
    if (error) {
      setNotice(error);
      return;
    }
    if (await change({ ...registration, entries: [...registration.entries, { slotId, lane, teamRequested, weapon }] })) {
      clearTime();
      setWeaponChoice('');
      setNewCode('');
      setTeamRequested(false);
      setNotice('Start zum Entwurf hinzugefügt.');
    }
  }

  return (
    <>
      <PageHeading section="MITGLIED" title="Meine Meldung" description={`${member.name} · Nr. ${member.number} · Jahrgang ${member.year} · ${member.club}`}><Status registration={registration} /></PageHeading>
      <p className="spaced"><strong>{config.event.title} · {formatDate(config.event.date)}</strong><br />{config.event.place}</p>
      {draft && closed && <p className="notice spaced">Neue Meldungen sind für diesen Tag geschlossen.</p>}
      {!draft && !closed && <button className="text-button spaced" onClick={() => {
        if (window.confirm('Zurück zum Entwurf? Stand und gemeinsame Waffe werden freigegeben.')) command('/withdraw');
      }}>Zur Änderung zurückziehen</button>}
      {draft && !closed && (
        <section className="panel spaced">
          <h2>Start hinzufügen</h2>
          <form onSubmit={add}>
            <div className="fields">
              <label>Disziplin<select value={disciplineId} onChange={(event) => { setDisciplineId(event.target.value); clearTime(); }}>
                {disciplines.map(({ id, name }) => <option key={id} value={id}>{name}{!demo.eligibleClasses[id] && ' · keine Klasse zugeordnet'}</option>)}
              </select></label>
              <label>Waffe<select value={weaponChoice} onChange={(event) => { setWeaponChoice(event.target.value); clearTime(); }}>
                <option value="">Ich teile keine Waffe</option>
                {codes.map((code) => <option key={code} value={code}>Geteilt · {code}</option>)}
                <option value="+">Neue gemeinsame Kennung</option>
              </select></label>
              {weaponChoice === '+' && <label>Gemeinsame Kennung<input required pattern="[a-zA-Z0-9\-]{1,24}" maxLength="24"
                placeholder="z. B. VEREIN-1" value={newCode} onChange={(e) => { setNewCode(e.target.value); clearTime(); }} /></label>}
              <label>Startzeit<select required disabled={!category || !qualification.passed || (weaponChoice === '+' && !weapon)} value={slotId} onChange={(event) => { setSlotId(event.target.value); setLane(null); setNotice(''); }}>
                <option value="">Zeit auswählen</option>
                {slots.filter((time) => time.disciplineId === disciplineId).sort((a, b) => a.minutes - b.minutes).map((time) => {
                  const free = discipline.capacity - occupiedLanes(time, demo, member.number).size;
                  const blocked = timeConflict(time, registration.entries, demo, weapon);
                  return <option key={time.id} value={time.id} disabled={!!blocked}>{formatTime(time.minutes)} Uhr · {blocked || (free > 0 ? `${free} frei` : 'ausgebucht')}</option>;
                })}
              </select></label>
            </div>
            {weaponChoice && <p className="form-detail">Alle im Verein, die dieselbe Waffe teilen, wählen dieselbe Kennung. Mit dem Einreichen ist sie für die Dauer des Starts reserviert.</p>}
            {conflict && <p className="notice" role="alert">{conflict}. Bitte wähle eine andere Zeit.</p>}
            <p className="class-tag">{category ? `Deine Wertungsklasse: ${category}` : 'Für dich ist in dieser Disziplin keine Klasse hinterlegt. Bitte beim Verein nachfragen.'}</p>
            {!!qualification.minimum && <p>Qualifikation: {qualification.score ?? 'kein Ergebnis'} / {qualification.minimum} Ringe · {qualification.passed ? 'zugelassen' : 'Nachweis erforderlich'}</p>}
            <p className="form-detail">{discipline.range} · {discipline.duration} Minuten · {formatFee(qualification.fee)} Startgeld</p>
            {sharedWith.length > 0 && <p className="form-detail">Gemeinsame Stände mit {sharedWith.map(({ name }) => name).join(', ')}.</p>}
            {slot && !conflict && <fieldset className="lane-picker">
              <legend>Stand für {discipline.name} um {formatTime(slot.minutes)} Uhr wählen</legend>
              <div className="lane-grid">
                {Array.from({ length: discipline.capacity }, (_, index) => {
                  const number = index + (discipline.firstLane ?? 1);
                  const blocked = occupied.has(number);
                  return <button key={number} type="button" className="lane-tile" disabled={blocked} aria-pressed={lane === number} onClick={() => { setLane(number); setNotice(''); }}>
                    <strong>Stand {number}</strong><small>{blocked ? 'Belegt' : lane === number ? 'Ausgewählt' : 'Frei'}</small>
                  </button>;
                })}
              </div>
            </fieldset>}
            <label className="checkbox"><input type="checkbox" checked={teamRequested} onChange={(event) => setTeamRequested(event.target.checked)} /> Ich möchte in einer Mannschaft starten.</label>
            <button className="button" type="submit" disabled={!lane || !!conflict || occupied.has(lane)}>Start hinzufügen <ArrowDown size={16} /></button>
          </form>
        </section>
      )}
      <section className="panel">
        <div className="section-heading"><h2>Gewählte Starts</h2><strong>{formatFee(totalFee(registration.entries, config))}</strong></div>
        {registration.entries.length ? <EntryTable entries={registration.entries} config={config} draft={draft} remove={async (id) => {
          if (await change({ ...registration, entries: registration.entries.filter(({ slotId }) => slotId !== id) })) setNotice('');
        }} /> : <p className="empty">Du hast noch keine Starts hinzugefügt.</p>}
        {draft && !closed && <div className="panel-actions"><button className="button" disabled={!registration.entries.length} onClick={async () => {
          const error = submissionError(registration.entries, demo);
          if (error) setNotice(error);
          else if (await change({ ...registration, status: 'submitted' })) setNotice('Meldung eingereicht. Deine Stände sind vorläufig reserviert.');
        }}>Meldung einreichen <ArrowRight size={17} /></button></div>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </section>
    </>
  );
}

function Review({ demo, review, release, navigate, command }) {
  const submittedMembers = demo.members.filter(({ number }) =>
    (demo.registrations[number]?.status ?? 'draft') !== 'draft'
  );
  const [selected, setSelected] = useState(null);
  const target = submittedMembers.find(({ number }) => number === selected) ?? submittedMembers[0];
  const registration = demo.registrations[target?.number] ?? emptyRegistration;
  const isState = demo.session.role === 'state';
  const pending = demo.pending;
  const details = {
    draft: 'Es sind noch keine Meldungen eingegangen.',
    submitted: 'Prüfe die reservierten Starts und ordne bei Bedarf eine Mannschaft zu.',
    confirmed: 'Der Verein hat die Meldung bestätigt. Jetzt kann der Landesverband den Startplan freigeben.',
    released: 'Der Startplan ist freigegeben. Startkarten und Abrechnungsvorschau sind verfügbar.',
  };
  return (
    <>
      <PageHeading section="ORGANISATION" title="Prüfung & Freigabe" description={isState ? 'Meldungen aller Vereine und gemeinsamer Startplan.' : `Meldungen für ${demo.session.club}.`}><Status registration={registration} /></PageHeading>
      <ProxyForm demo={demo} command={command} />
      <div className="import-form spaced">
        <a href={download(demo, 'excel')}>Geprüfte Meldungen als Excel</a>
        {demo.closed && <a href={download(demo, 'cards')}>Startkarten gesammelt (PDF)</a>}
        {!isState && demo.closed && <a href={download(demo, 'clubs')}>Vereinsabrechnung (PDF)</a>}
        {!isState && !demo.closed && <button className="text-button" onClick={() => command('/suggest')}>Dreierteams aus Wünschen vorschlagen</button>}
      </div>
      <section className="panel">
        <div className="section-heading"><h2>{isState ? 'Landesschießwart' : 'Vereinsschießwart'}</h2><UsersRound size={23} /></div>
        <p>{details[registration.status]}</p>
        {target && <label>Meldung <select value={target.number} onChange={(event) => setSelected(event.target.value)}>
          {submittedMembers.map(({ number, name, club }) => <option key={number} value={number}>{name} · {club}</option>)}
        </select></label>}
        {!!registration.entries.length && <EntryTable entries={registration.entries} config={demo.config}
          updateTeam={!isState && registration.status === 'submitted' ? (slotId, team) => review({ number: target.number, slotId, team }) : undefined} />}
        {isState && pending > 0 && <p>Vor der Freigabe müssen noch {pending} Meldung(en) geprüft werden.</p>}
        <div className="panel-actions">
          {!isState && registration.status === 'confirmed' && <button className="text-button" onClick={() => review({ number: target.number, reopen: true })}>Mannschaft erneut prüfen</button>}
          {!isState && ['submitted', 'confirmed'].includes(registration.status) && <button className="text-button" onClick={() => review({ number: target.number, sendBack: true })}>Zur Korrektur zurückgeben</button>}
          {!isState && registration.status === 'submitted' && <button className="button" onClick={() => review({ number: target.number, confirm: true })}>Meldung bestätigen <Check size={17} /></button>}
          {isState && !demo.closed && submittedMembers.length > 0 && <button className="button" disabled={pending > 0} onClick={async () => {
            if (await release()) navigate('schedule');
          }}>Startplan freigeben <Check size={17} /></button>}
          {registration.status === 'released' && <button className="button" onClick={() => navigate('schedule')}>Zum Startplan <ArrowRight size={17} /></button>}
        </div>
      </section>
    </>
  );
}

function StartCards({ entries, member, config }) {
  return entries.map((entry) => resolveEntry(entry, config)).map(({ slot, discipline, category, lane, team }, index) => (
    <article key={slot.id} className="start-card">
      <div className="eyebrow">DEMO · STARTKARTE {String(index + 1).padStart(2, '0')}</div>
      <h3>{discipline.name}</h3>
      <p>{config.event.title} · {formatDate(config.event.date)}</p>
      <dl>
        <div><dt>Name</dt><dd>{member.name}</dd></div>
        <div><dt>Verein / Kameradschaft</dt><dd>{member.club}</dd></div>
      </dl>
      <p>{category} · {discipline.range}{team && ` · Mannschaft ${team}`}</p>
      <dl><div><dt>Kontrollzeit</dt><dd>{formatTime(slot.minutes - 30)} Uhr{slot.minutes < 30 && ' (Vortag)'}</dd></div><div><dt>Startzeit</dt><dd>{formatTime(slot.minutes)} Uhr</dd></div><div><dt>Gebuchter Stand</dt><dd>Stand {lane}</dd></div></dl>
      <p className="write-in">Scheibennummern: __________________________________</p>
    </article>
  ));
}

function Schedule({ demo, member, registration }) {
  const [document, setDocument] = useState('cards');
  const { config } = demo;
  const released = registration.status === 'released';
  const entries = [...registration.entries].sort((a, b) => resolveEntry(a, config).slot.minutes - resolveEntry(b, config).slot.minutes);
  return (
    <>
      <PageHeading section="WETTKAMPFTAG" title="Startplan" description={`${config.event.place} · ${formatDate(config.event.date)}`}><Status registration={registration} /></PageHeading>
      <section className="panel spaced">
        <h2>{released ? 'Freigegebene Starts' : 'Geplante Durchgänge'}</h2>
        {released ? <EntryTable entries={entries} config={config} /> : (
          <>
            <p>Persönliche Startkarten sind nach der Freigabe verfügbar.</p>
            <div className="table-scroll"><table>
              <thead><tr><th>Uhrzeit</th><th>Disziplin</th><th>Standbereich</th><th>Freie Stände</th></tr></thead>
              <tbody>{sharedSchedule(demo).map(({ slot, discipline, names, free }) => (
                <tr key={slot.id}><td>{formatTime(slot.minutes)} Uhr<small>{discipline.duration} Minuten</small></td><td>{names.join(' / ')}</td><td>{discipline.range}</td><td>{free} von {discipline.capacity}</td></tr>
              ))}</tbody>
            </table></div>
          </>
        )}
      </section>
      {released && (
        <section className="panel print-panel">
          <div className="section-heading print-controls">
            <div className="document-tabs" aria-label="Dokument wählen">
              <button className="text-button" aria-pressed={document === 'cards'} onClick={() => setDocument('cards')}>Startkarten</button>
              <button className="text-button" aria-pressed={document === 'invoice'} onClick={() => setDocument('invoice')}>Abrechnung</button>
            </div>
            <button className="button" onClick={() => window.print()}><Printer size={17} /> Drucken / als PDF speichern</button>
          </div>
          <div className="import-form print-controls">
            <a href={download(demo, 'cards')}>Startkarten als PDF</a>
            <a href={download(demo, 'invoice')}>Rechnung als PDF</a>
            {registration.invoice.cancelled && <a href={download(demo, 'credit', { number: member.number })}>Stornorechnung</a>}
          </div>
          {document === 'cards' ? <div className="cards"><StartCards entries={entries} member={member} config={config} /></div> :
            <Invoice config={config} member={member} invoice={registration.invoice} entries={entries} />}
        </section>
      )}
    </>
  );
}

function Login({ onLogin, siegen, mailLogin }) {
  const [challenge, setChallenge] = useState(false);
  return (
    <>
      <PageHeading section="PORTAL" title="Anmelden" description={mailLogin ? 'Du erhältst einen einmaligen Code an deine hinterlegte E-Mail-Adresse.' : 'Für die Vorschau stehen Testkonten für Mitglieder und Organisation bereit.'} />
      <section className="panel">
        <form onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          onLogin({ number: data.get('number').trim(), birthDate: data.get('birthDate'), code: data.get('code') }).then((result) => {
            if (result?.challenge) setChallenge(true);
          });
        }}>
          <div className="fields">
            <label>Mitgliedsnummer<input name="number" autoComplete="username" required /></label>
            <label>Geburtsdatum<input name="birthDate" type="date" autoComplete="bday" required /></label>
            {challenge && <label>Einmalcode (5 Minuten gültig)<input name="code" required inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" /></label>}
          </div>
          <button className="button">{mailLogin && !challenge ? 'Code anfordern' : 'Anmelden'} <ArrowRight size={17} /></button>
          {challenge && <button type="button" className="text-button" onClick={() => setChallenge(false)}>Zurück</button>}
        </form>
        {!mailLogin && <>
        <p>Mitglieder: <strong>1001</strong> (01.01.1980) und <strong>1002</strong> (01.01.1970).</p>
        {siegen && <p>Siegen-Test: <strong>1003</strong> (01.01.1994) mit vorbereitetem Entwurf oder <strong>1004</strong> (01.01.1990) für eine neue Meldung. Gemeinsame Waffe: VEREIN-1.</p>}
        <p>Organisation: <strong>9001</strong> und <strong>9004</strong> (Vereine), <strong>9002</strong> (Landesschießwart), <strong>9003</strong> (Verwaltung) – jeweils 01.01.1980.</p>
        </>}
      </section>
    </>
  );
}

function App() {
  const [demo, setDemo] = useState(null);
  const [page, setPage] = useState('overview');
  const [error, setError] = useState('');
  const writing = useRef(false);
  const refreshVersion = useRef(0);
  const selected = useRef(sessionStorage.getItem('eventId') || 'main');

  async function refresh() {
    if (writing.current) return;
    const version = ++refreshVersion.current;
    try {
      const state = await request('/state', undefined, selected.current);
      if (version === refreshVersion.current) setDemo(state);
    } catch {
      if (version === refreshVersion.current) {
        if (selected.current !== 'main') {
          selected.current = 'main';
          sessionStorage.removeItem('eventId');
          return refresh();
        }
        setError('Das Wettkampfportal konnte den Server nicht erreichen.');
      }
    }
  }

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => {
      window.clearInterval(timer);
      refreshVersion.current += 1;
    };
  }, []);

  async function command(path, body = {}, method = 'POST') {
    if (writing.current) return null;
    writing.current = true;
    refreshVersion.current += 1;
    setError('');
    try {
      const state = await request(path, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }, demo.eventId);
      if (state.challenge) return state;
      selected.current = state.eventId;
      sessionStorage.setItem('eventId', state.eventId);
      setDemo(state);
      return state;
    } catch (problem) {
      try {
        setDemo(await request('/state', undefined, demo.eventId));
      } catch {
        // Keep the last known display while the server is unreachable.
      }
      setError(problem.message);
      return null;
    } finally {
      writing.current = false;
    }
  }

  function navigate(next) {
    setPage(next);
    window.scrollTo(0, 0);
  }

  async function selectDay(id, next = 'overview') {
    if (writing.current) return;
    selected.current = id;
    sessionStorage.setItem('eventId', id);
    setError('');
    await refresh();
    navigate(next);
  }

  if (!demo) return <main className="content"><p role="status">{error || 'Wettkampfportal wird geladen …'}</p></main>;
  const session = demo.session;
  const member = session?.role === 'member' ? demo.members[0] : null;
  const registration = demo.registrations[member?.number] ?? emptyRegistration;
  const canReview = session?.role === 'club' || session?.role === 'state';
  const canConfigure = session?.role === 'admin';
  const visibleNavigation = navigation.filter(({ id }) =>
    (id !== 'review' || canReview) && (id !== 'configuration' || canConfigure) &&
    (id !== 'office' || canConfigure || session?.role === 'state') && (id !== 'results' || session) &&
    (id !== 'registration' || !session || member));
  const currentPage = visibleNavigation.some(({ id }) => id === page) ? page : 'overview';

  async function login(credentials) {
    const state = await command('/login', credentials);
    if (!state || state.challenge) return state;
    const role = state.session.role;
    navigate(role === 'member' ? 'registration' : role === 'admin' ? 'configuration' : 'review');
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('overview')}><Tower className="brand-mark" /><span><strong>Kyffhäuser</strong><small>WETTKAMPFPORTAL</small></span></button>
        <nav aria-label="Hauptnavigation">
          <div className="nav-label">ORGANISATION</div>
          {visibleNavigation.map(({ id, label, icon: Icon }) => (
            <button key={id} aria-current={currentPage === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={19} /><span>{label}</span>{currentPage === id && <ChevronRight className="nav-chevron" size={16} />}</button>
          ))}
        </nav>
        <div className="sidebar-footer"><Flag size={16} /><span>Interne Projektvorschau</span></div>
      </aside>
      <div className="workspace">
        <header className="topbar"><span>Wettkampfverwaltung</span><div className="account">
          {!demo.mailLogin && <span className="demo-badge"><span /> Demomodus</span>}
          {session ? <><span>{session.name}</span><button className="text-button" onClick={async () => { if (await command('/logout')) navigate('overview'); }}>Abmelden</button></> :
            <button className="text-button" onClick={() => navigate('registration')}>Zum Login</button>}
        </div></header>
        <main className="content" key={`${demo.eventId}-${session?.number ?? ''}`}>
          <div className="event-switch spaced">
            <label>Wettkampftag<select value={demo.eventId} onChange={(e) => selectDay(e.target.value, currentPage)}>
              {[...demo.events].sort((a, b) => a.date.localeCompare(b.date)).map((day) => <option value={day.id} key={day.id}>{formatDate(day.date)} · {day.title}{day.archived && ' · Archiv'}</option>)}
            </select></label>
            {demo.announcement && <a href={`/api/announcement?event=${demo.eventId}`}>Ausschreibung (PDF)</a>}
            {demo.config.event.reportUntil && <small>Meldeschluss {formatDate(demo.config.event.reportUntil)}</small>}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {currentPage === 'calendar' && <Calendar demo={demo} selectDay={selectDay} command={command} />}
          {currentPage === 'office' && <Operations demo={demo} command={command} />}
          {currentPage === 'results' && <Results demo={demo} command={command} />}
          {currentPage === 'overview' && <Overview demo={demo} registration={registration} navigate={navigate} />}
          {currentPage === 'registration' && (member ? <Registration demo={demo} member={member} registration={registration} command={command} change={(next) => command('/registration', next, 'PUT')} /> :
            <Login onLogin={login} mailLogin={demo.mailLogin} siegen={demo.config.event.title === 'Bundesmeisterschaft Siegen 2026'} />)}
          {currentPage === 'review' && <Review demo={demo} command={command} review={(next) => command('/review', next)} release={() => command('/release')} navigate={navigate} />}
          {currentPage === 'schedule' && <Schedule demo={demo} member={member} registration={registration} />}
          {currentPage === 'configuration' && <Configuration demo={demo} command={command} saveConfig={(next) => command('/config', next, 'PUT')}
            saveMembers={(members) => command('/members', members)}
            changeDivision={(next) => command('/member-division', next, 'PATCH')} />}
          <footer className="page-footer"><span>{demo.mailLogin ? 'Kyffhäuser Wettkampfportal' : 'Beispieldaten · gemeinsam auf dem Server gespeichert'}</span>{canConfigure && !demo.mailLogin &&
            <button className="text-button" onClick={async () => {
              if (window.confirm('Alle Wettkampftage, Mitglieder, Dokumente, Ergebnisse und Meldungen dieser Demo zurücksetzen?') && await command('/reset')) navigate('overview');
            }}>Demo zurücksetzen</button>}
          </footer>
        </main>
      </div>
    </div>
  );
}

async function request(path, options, eventId) {
  const response = await fetch(`/api${path}?event=${encodeURIComponent(eventId)}`, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Die Anfrage ist fehlgeschlagen.');
  return result;
}

createRoot(document.getElementById('root')).render(<App />);
