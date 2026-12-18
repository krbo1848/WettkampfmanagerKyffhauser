import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown, ArrowRight, CalendarDays, Check, ChevronRight, ClipboardList, Clock3,
  Flag, LayoutDashboard, ListChecks, MapPin, Printer, Settings, Trophy, UsersRound,
} from 'lucide-react';
import {
  bookingError, emptyRegistration, formatDate, formatFee, formatTime, initialDemo,
  loadDemo, occupiedLanes, releasePlan, resolveEntry, saveDemo, statusLabels, submissionError, totalFee,
} from './demo';
import Configuration from './Configuration';
import Invoice from './Invoice';
import './styles.css';

const navigation = [
  { id: 'overview', label: 'Übersicht', icon: LayoutDashboard },
  { id: 'registration', label: 'Meldung', icon: ClipboardList },
  { id: 'review', label: 'Prüfung & Freigabe', icon: ListChecks },
  { id: 'schedule', label: 'Startplan', icon: CalendarDays },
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

function Overview({ demo, registration, navigate }) {
  const { event, disciplines, slots } = demo.config;
  const action = {
    draft: ['registration', 'Starts melden'],
    submitted: ['review', 'Zur Vereinsprüfung'],
    confirmed: ['review', 'Zur Freigabe'],
    released: ['schedule', 'Zum Startplan'],
  }[registration.status];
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
        <Metric icon={Clock3} label="Durchgänge mit freiem Stand" value={slots.filter((slot) => occupiedLanes(slot, demo).size < resolveEntry({ slotId: slot.id }, demo.config).discipline.capacity).length} />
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
          {entries.map((entry) => resolveEntry(entry, config)).map(({ slot, discipline, lane, teamRequested, team }) => (
            <tr key={slot.id}>
              <td><strong>{discipline.name}</strong><small>{discipline.category}</small></td>
              <td>{formatTime(slot.minutes)} Uhr</td>
              <td><strong>Stand {lane}</strong><small>{discipline.range}</small></td>
              <td>
                {updateTeam ? (
                  <select aria-label={`Mannschaft für ${discipline.name}`} value={team ?? ''} onChange={(event) => updateTeam(slot.id, event.target.value)}>
                    <option value="">{teamRequested ? 'Gewünscht · offen' : 'Kein Wunsch'}</option>
                    <option value="M1">M1</option><option value="M2">M2</option>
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

function Registration({ demo, member, registration, change, navigate }) {
  const { config } = demo;
  const { disciplines, slots } = config;
  const [disciplineId, setDisciplineId] = useState(disciplines[0].id);
  const [slotId, setSlotId] = useState('');
  const [lane, setLane] = useState(null);
  const [teamRequested, setTeamRequested] = useState(false);
  const [notice, setNotice] = useState('');
  const draft = registration.status === 'draft';
  const closed = Object.values(demo.registrations).some(({ status }) => status === 'released');
  const discipline = disciplines.find(({ id }) => id === disciplineId);
  const slot = slots.find(({ id }) => id === slotId);
  const occupied = slot ? occupiedLanes(slot, demo, member.number) : new Set();

  function add(event) {
    event.preventDefault();
    const error = bookingError(slot, lane, registration.entries, demo, member.number);
    if (error) {
      setNotice(error);
      return;
    }
    if (change({ ...registration, entries: [...registration.entries, { slotId, lane, teamRequested }] })) {
      setLane(null);
      setTeamRequested(false);
      setNotice('Start zum Entwurf hinzugefügt.');
    }
  }

  return (
    <>
      <PageHeading section="MITGLIED" title="Meine Meldung" description={`${member.name} · ${member.club}`}><Status registration={registration} /></PageHeading>
      {draft && closed && <p className="notice spaced">Der Startplan ist freigegeben. Neue Meldungen sind geschlossen.</p>}
      {draft && !closed && (
        <section className="panel spaced">
          <h2>Start hinzufügen</h2>
          <form onSubmit={add}>
            <div className="fields">
              <label>Disziplin<select value={disciplineId} onChange={(event) => { setDisciplineId(event.target.value); setSlotId(''); setLane(null); setNotice(''); }}>
                {disciplines.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select></label>
              <label>Startzeit<select required value={slotId} onChange={(event) => { setSlotId(event.target.value); setLane(null); setNotice(''); }}>
                <option value="">Zeit auswählen</option>
                {slots.filter((time) => time.disciplineId === disciplineId).sort((a, b) => a.minutes - b.minutes).map((time) => {
                  const free = discipline.capacity - occupiedLanes(time, demo, member.number).size;
                  return <option key={time.id} value={time.id}>{formatTime(time.minutes)} Uhr · {free > 0 ? `${free} frei` : 'ausgebucht'}</option>;
                })}
              </select></label>
            </div>
            <p className="form-detail">{discipline.range} · {discipline.duration} Minuten · {formatFee(discipline.fee)} Startgeld</p>
            {slot && <fieldset className="lane-picker">
              <legend>Stand für {discipline.name} um {formatTime(slot.minutes)} Uhr wählen</legend>
              <div className="lane-grid">
                {Array.from({ length: discipline.capacity }, (_, index) => {
                  const number = index + 1;
                  const blocked = occupied.has(number);
                  return <button key={number} type="button" className="lane-tile" disabled={blocked} aria-pressed={lane === number} onClick={() => { setLane(number); setNotice(''); }}>
                    <strong>Stand {number}</strong><small>{blocked ? 'Belegt' : lane === number ? 'Ausgewählt' : 'Frei'}</small>
                  </button>;
                })}
              </div>
            </fieldset>}
            <label className="checkbox"><input type="checkbox" checked={teamRequested} onChange={(event) => setTeamRequested(event.target.checked)} /> Ich möchte in einer Mannschaft starten.</label>
            <button className="button" type="submit" disabled={!lane}>Start hinzufügen <ArrowDown size={16} /></button>
          </form>
        </section>
      )}
      <section className="panel">
        <div className="section-heading"><h2>Gewählte Starts</h2><strong>{formatFee(totalFee(registration.entries, config))}</strong></div>
        {registration.entries.length ? <EntryTable entries={registration.entries} config={config} draft={draft} remove={(id) => {
          if (change({ ...registration, entries: registration.entries.filter(({ slotId }) => slotId !== id) })) setNotice('');
        }} /> : <p className="empty">Du hast noch keine Starts hinzugefügt.</p>}
        {draft && !closed && <div className="panel-actions"><button className="button" disabled={!registration.entries.length} onClick={() => {
          const error = submissionError(registration.entries, demo);
          if (error) setNotice(error);
          else if (change({ ...registration, status: 'submitted' })) navigate('review');
        }}>Meldung einreichen <ArrowRight size={17} /></button></div>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </section>
    </>
  );
}

function Review({ demo, change, updateRegistration, member, navigate }) {
  const submittedMembers = demo.members.filter(({ number }) =>
    (demo.registrations[number]?.status ?? 'draft') !== 'draft'
  );
  const [selected, setSelected] = useState(member?.number);
  const target = submittedMembers.find(({ number }) => number === selected) ?? submittedMembers[0];
  const registration = demo.registrations[target?.number] ?? emptyRegistration;
  const pending = submittedMembers.filter(({ number }) => demo.registrations[number].status === 'submitted').length;
  const update = (next) => updateRegistration(target.number, next);
  const details = {
    draft: 'Reiche zuerst eine Meldung ein, damit der Verein sie prüfen kann.',
    submitted: 'Prüfe die reservierten Starts und ordne bei Bedarf eine Mannschaft zu.',
    confirmed: 'Der Verein hat die Meldung bestätigt. Jetzt kann der Landesverband den Startplan freigeben.',
    released: 'Der Startplan ist freigegeben. Startkarten und Abrechnungsvorschau sind verfügbar.',
  };
  return (
    <>
      <PageHeading section="ORGANISATION" title="Prüfung & Freigabe" description="In der Demo kannst du die Meldungen aller Vereine prüfen."><Status registration={registration} /></PageHeading>
      <section className="panel">
        <div className="section-heading"><h2>{registration.status === 'confirmed' || registration.status === 'released' ? 'Landesschießwart' : 'Vereinsschießwart'}</h2><UsersRound size={23} /></div>
        <p>{details[registration.status]}</p>
        {target && <label>Meldung <select value={target.number} onChange={(event) => setSelected(event.target.value)}>
          {submittedMembers.map(({ number, name, club }) => <option key={number} value={number}>{name} · {club}</option>)}
        </select></label>}
        {!!registration.entries.length && <EntryTable entries={registration.entries} config={demo.config} updateTeam={registration.status === 'submitted' ? (id, team) => update({
          ...registration, entries: registration.entries.map((entry) => entry.slotId === id ? { ...entry, team } : entry),
        }) : undefined} />}
        {registration.status === 'confirmed' && pending > 0 && <p>Vor der Freigabe müssen noch {pending} Meldung(en) geprüft werden.</p>}
        <div className="panel-actions">
          {registration.status === 'draft' && <button className="button" onClick={() => navigate('registration')}>Zur Meldung <ArrowRight size={17} /></button>}
          {registration.status === 'submitted' && <button className="button" onClick={() => update({ ...registration, status: 'confirmed' })}>Meldung bestätigen <Check size={17} /></button>}
          {registration.status === 'confirmed' && <button className="button" disabled={pending > 0} onClick={() => {
            if (change(releasePlan(demo))) navigate('schedule');
          }}>Startplan freigeben <Check size={17} /></button>}
          {registration.status === 'released' && <button className="button" onClick={() => navigate('schedule')}>Zum Startplan <ArrowRight size={17} /></button>}
        </div>
      </section>
    </>
  );
}

function StartCards({ entries, member, config }) {
  return entries.map((entry) => resolveEntry(entry, config)).map(({ slot, discipline, lane, team }, index) => (
    <article key={slot.id} className="start-card">
      <div className="eyebrow">DEMO · STARTKARTE {String(index + 1).padStart(2, '0')}</div>
      <h3>{discipline.name}</h3>
      <p>{config.event.title} · {formatDate(config.event.date)}</p>
      <dl>
        <div><dt>Name</dt><dd>{member.name}</dd></div>
        <div><dt>Verein / Kameradschaft</dt><dd>{member.club}</dd></div>
      </dl>
      <p>{discipline.category} · {discipline.range}{team && ` · Mannschaft ${team}`}</p>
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
              <tbody>{[...config.slots].sort((a, b) => a.minutes - b.minutes).map((slot) => {
                const { discipline } = resolveEntry({ slotId: slot.id }, config);
                return <tr key={slot.id}><td>{formatTime(slot.minutes)} Uhr</td><td>{discipline.name}</td><td>{discipline.range}</td><td>{discipline.capacity - occupiedLanes(slot, demo).size} von {discipline.capacity}</td></tr>;
              })}</tbody>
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
          {document === 'cards' ? <div className="cards"><StartCards entries={entries} member={member} config={config} /></div> :
            <Invoice config={config} member={member} invoice={registration.invoice} entries={entries} />}
        </section>
      )}
    </>
  );
}

function Login({ members, onLogin }) {
  const [notice, setNotice] = useState('');
  return (
    <>
      <PageHeading section="MITGLIED" title="Mitglied anmelden" description="Für die Vorschau stehen zwei Testkonten zur Verfügung." />
      <section className="panel">
        <form onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const member = members.find(({ number, birthDate }) => number === data.get('number').trim() && birthDate === data.get('birthDate'));
          if (member) onLogin(member.number);
          else setNotice('Mitgliedsnummer und Geburtsdatum passen nicht zusammen.');
        }}>
          <div className="fields">
            <label>Mitgliedsnummer<input name="number" autoComplete="username" required /></label>
            <label>Geburtsdatum<input name="birthDate" type="date" autoComplete="bday" required /></label>
          </div>
          <button className="button">Anmelden <ArrowRight size={17} /></button>
          {notice && <p className="notice" role="alert">{notice}</p>}
        </form>
        <p>Testkonten: <strong>1001</strong> oder <strong>1002</strong> · Geburtsdatum jeweils <strong>01.01.1980</strong>.</p>
      </section>
    </>
  );
}

function App() {
  const [demo, setDemo] = useState(loadDemo);
  const [page, setPage] = useState('overview');
  const [error, setError] = useState('');
  const [memberNumber, setMemberNumber] = useState(null);
  const member = demo.members.find(({ number }) => number === memberNumber);
  const registration = demo.registrations[memberNumber] ?? emptyRegistration;

  function change(next) {
    try {
      saveDemo(next);
      setDemo(next);
      setError('');
      return true;
    } catch {
      setError('Der Browser konnte den Demostand nicht speichern. Prüfe, ob lokaler Speicher verfügbar ist.');
      return false;
    }
  }

  function navigate(next) {
    setPage(next);
    window.scrollTo(0, 0);
  }

  function updateRegistration(number, next) {
    return change({ ...demo, registrations: { ...demo.registrations, [number]: next } });
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('overview')}><Tower className="brand-mark" /><span><strong>Kyffhäuser</strong><small>WETTKAMPFPORTAL</small></span></button>
        <nav aria-label="Hauptnavigation">
          <div className="nav-label">ORGANISATION</div>
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={19} /><span>{label}</span>{page === id && <ChevronRight className="nav-chevron" size={16} />}</button>
          ))}
        </nav>
        <div className="sidebar-footer"><Flag size={16} /><span>Interne Projektvorschau</span></div>
      </aside>
      <div className="workspace">
        <header className="topbar"><span>Wettkampfverwaltung</span><div className="account">
          <span className="demo-badge"><span /> Demomodus</span>
          {member ? <><span>{member.name}</span><button className="text-button" onClick={() => { setMemberNumber(null); navigate('overview'); }}>Abmelden</button></> :
            <button className="text-button" onClick={() => navigate('registration')}>Mitglied anmelden</button>}
        </div></header>
        <main className="content">
          {error && <p className="error" role="alert">{error}</p>}
          {page === 'overview' && <Overview demo={demo} registration={registration} navigate={navigate} />}
          {page === 'registration' && (member ? <Registration demo={demo} member={member} registration={registration} change={(next) => updateRegistration(member.number, next)} navigate={navigate} /> :
            <Login members={demo.members} onLogin={setMemberNumber} />)}
          {page === 'review' && <Review demo={demo} change={change} updateRegistration={updateRegistration} member={member} navigate={navigate} />}
          {page === 'schedule' && <Schedule demo={demo} member={member} registration={registration} />}
          {page === 'configuration' && <Configuration demo={demo} change={change} />}
          <footer className="page-footer"><span>Beispieldaten · lokal in diesem Browser</span><button className="text-button" onClick={() => {
            if (window.confirm('Konfiguration, Mitglieder und Meldungen dieser Demo zurücksetzen?') && change(initialDemo)) {
              setMemberNumber(null);
              navigate('overview');
            }
          }}>Demo zurücksetzen</button></footer>
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
