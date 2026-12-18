import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown, ArrowRight, CalendarDays, Check, ChevronRight, ClipboardList, Clock3,
  FileText, Flag, LayoutDashboard, ListChecks, MapPin, Printer, Trophy, UsersRound,
} from 'lucide-react';
import {
  available, bookingError, demoMember, disciplines, formatFee, formatTime, initialDemo,
  loadDemo, resolveEntry, saveDemo, slots, statusLabels, totalFee,
} from './demo';
import './styles.css';

const navigation = [
  { id: 'overview', label: 'Übersicht', icon: LayoutDashboard },
  { id: 'registration', label: 'Meldung', icon: ClipboardList },
  { id: 'review', label: 'Prüfung & Freigabe', icon: ListChecks },
  { id: 'schedule', label: 'Startplan', icon: CalendarDays },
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

function Overview({ demo, navigate }) {
  const action = {
    draft: ['registration', 'Starts melden'],
    submitted: ['review', 'Zur Vereinsprüfung'],
    confirmed: ['review', 'Zur Freigabe'],
    released: ['schedule', 'Zum Startplan'],
  }[demo.status];
  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <div className="eyebrow hero-label"><Flag size={14} /> WETTKAMPFORGANISATION</div>
          <h1>Bundesmeisterschaft<br />Gütersloh 2026</h1>
          <p>Von der ersten Meldung bis zum freigegebenen Startplan – alles an einem Ort.</p>
          <div className="hero-meta"><span><MapPin size={17} /> Gütersloh</span><span><CalendarDays size={17} /> Beispielwettkampf</span></div>
          <button className="button hero-button" onClick={() => navigate(action[0])}>{action[1]} <ArrowRight size={17} /></button>
        </div>
        <div className="hero-art" aria-hidden="true"><div className="art-ring"><Tower /></div></div>
      </section>
      <div className="metrics">
        <Metric icon={Trophy} label="Disziplinen" value={disciplines.length} />
        <Metric icon={Clock3} label="Buchbare Durchgänge" value={slots.filter((slot) => available(slot, demo.entries) > 0).length} />
        <Metric icon={ClipboardList} label={demo.status === 'draft' ? 'Starts im Entwurf' : 'Gemeldete Starts'} value={demo.entries.length} />
      </div>
      <section className="panel">
        <div className="section-heading"><div><div className="eyebrow">ABLAUF</div><h2>Dein Weg zum Start</h2></div><Status demo={demo} /></div>
        <ol className="steps">
          {progress.map((step, index) => {
            const done = step.completed.includes(demo.status);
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

function Status({ demo }) {
  return <span className="status">{statusLabels[demo.status]}</span>;
}

function PageHeading({ section, title, description, children }) {
  return <div className="page-heading"><div><div className="eyebrow">{section}</div><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}

function EntryTable({ entries, draft, remove, updateTeam }) {
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>Disziplin</th><th>Uhrzeit</th><th>Stand</th><th>Mannschaft</th><th>Startgeld</th>{draft && <th>Aktion</th>}</tr></thead>
        <tbody>
          {entries.map(resolveEntry).map(({ slot, discipline, teamRequested, team }) => (
            <tr key={slot.id}>
              <td><strong>{discipline.name}</strong><small>{discipline.category}</small></td>
              <td>{formatTime(slot.minutes)} Uhr</td>
              <td>{discipline.range}</td>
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

function Registration({ demo, change, navigate }) {
  const [disciplineId, setDisciplineId] = useState(disciplines[0].id);
  const [slotId, setSlotId] = useState('');
  const [teamRequested, setTeamRequested] = useState(false);
  const [notice, setNotice] = useState('');
  const draft = demo.status === 'draft';
  const discipline = disciplines.find(({ id }) => id === disciplineId);

  function add(event) {
    event.preventDefault();
    const error = bookingError(slots.find(({ id }) => id === slotId), demo.entries);
    if (error) {
      setNotice(error);
      return;
    }
    if (change({ ...demo, entries: [...demo.entries, { slotId, teamRequested }] })) {
      setSlotId('');
      setTeamRequested(false);
      setNotice('Start zum Entwurf hinzugefügt.');
    }
  }

  return (
    <>
      <PageHeading section="MITGLIED" title="Meine Meldung" description={`${demoMember.name} · ${demoMember.club}`}><Status demo={demo} /></PageHeading>
      {draft && (
        <section className="panel spaced">
          <h2>Start hinzufügen</h2>
          <form onSubmit={add}>
            <div className="fields">
              <label>Disziplin<select value={disciplineId} onChange={(event) => { setDisciplineId(event.target.value); setSlotId(''); setNotice(''); }}>
                {disciplines.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select></label>
              <label>Startzeit<select required value={slotId} onChange={(event) => { setSlotId(event.target.value); setNotice(''); }}>
                <option value="">Zeit auswählen</option>
                {slots.filter((slot) => slot.disciplineId === disciplineId).map((slot) => {
                  const free = available(slot, demo.entries);
                  return <option key={slot.id} value={slot.id} disabled={free === 0}>{formatTime(slot.minutes)} Uhr · {free > 0 ? `${free} frei` : 'ausgebucht'}</option>;
                })}
              </select></label>
            </div>
            <p className="form-detail">{discipline.range} · {discipline.duration} Minuten · {formatFee(discipline.fee)} Startgeld</p>
            <label className="checkbox"><input type="checkbox" checked={teamRequested} onChange={(event) => setTeamRequested(event.target.checked)} /> Ich möchte in einer Mannschaft starten.</label>
            <button className="button" type="submit">Start hinzufügen <ArrowDown size={16} /></button>
            {notice && <p className="notice" role="status">{notice}</p>}
          </form>
        </section>
      )}
      <section className="panel">
        <div className="section-heading"><h2>Gewählte Starts</h2><strong>{formatFee(totalFee(demo.entries))}</strong></div>
        {demo.entries.length ? <EntryTable entries={demo.entries} draft={draft} remove={(id) => {
          if (change({ ...demo, entries: demo.entries.filter(({ slotId }) => slotId !== id) })) setNotice('');
        }} /> : <p className="empty">Du hast noch keine Starts hinzugefügt.</p>}
        {draft && <div className="panel-actions"><button className="button" disabled={!demo.entries.length} onClick={() => {
          if (change({ ...demo, status: 'submitted' })) navigate('review');
        }}>Meldung einreichen <ArrowRight size={17} /></button></div>}
      </section>
    </>
  );
}

function Review({ demo, change, navigate }) {
  const details = {
    draft: 'Reiche zuerst eine Meldung ein, damit der Verein sie prüfen kann.',
    submitted: 'Prüfe die reservierten Starts und ordne bei Bedarf eine Mannschaft zu.',
    confirmed: 'Der Verein hat die Meldung bestätigt. Jetzt kann der Landesverband den Startplan freigeben.',
    released: 'Der Startplan ist freigegeben. Startkarten und Abrechnungsvorschau sind verfügbar.',
  };
  return (
    <>
      <PageHeading section="ORGANISATION" title="Prüfung & Freigabe" description="In der Demo kannst du beide Rollen ausprobieren."><Status demo={demo} /></PageHeading>
      <section className="panel">
        <div className="section-heading"><h2>{demo.status === 'confirmed' || demo.status === 'released' ? 'Landesschießwart' : 'Vereinsschießwart'}</h2><UsersRound size={23} /></div>
        <p>{details[demo.status]}</p>
        {!!demo.entries.length && demo.status !== 'draft' && <EntryTable entries={demo.entries} updateTeam={demo.status === 'submitted' ? (id, team) => change({
          ...demo, entries: demo.entries.map((entry) => entry.slotId === id ? { ...entry, team } : entry),
        }) : undefined} />}
        <div className="panel-actions">
          {demo.status === 'draft' && <button className="button" onClick={() => navigate('registration')}>Zur Meldung <ArrowRight size={17} /></button>}
          {demo.status === 'submitted' && <button className="button" onClick={() => change({ ...demo, status: 'confirmed' })}>Meldung bestätigen <Check size={17} /></button>}
          {demo.status === 'confirmed' && <button className="button" onClick={() => {
            if (change({ ...demo, status: 'released' })) navigate('schedule');
          }}>Startplan freigeben <Check size={17} /></button>}
          {demo.status === 'released' && <button className="button" onClick={() => navigate('schedule')}>Zum Startplan <ArrowRight size={17} /></button>}
        </div>
      </section>
    </>
  );
}

function StartCards({ entries }) {
  return entries.map(resolveEntry).map(({ slot, discipline, team }, index) => (
    <article key={slot.id} className="start-card">
      <div className="eyebrow">DEMO · STARTKARTE {String(index + 1).padStart(2, '0')}</div>
      <h3>{discipline.name}</h3>
      <p>{demoMember.name} · {demoMember.club}</p>
      <p>{discipline.category} · {discipline.range}{team && ` · Mannschaft ${team}`}</p>
      <dl><div><dt>Kontrollzeit</dt><dd>{formatTime(slot.minutes - 30)} Uhr</dd></div><div><dt>Startzeit</dt><dd>{formatTime(slot.minutes)} Uhr</dd></div></dl>
      <p className="write-in">Scheibennummern: __________________________________</p>
    </article>
  ));
}

function Schedule({ demo }) {
  const [document, setDocument] = useState('cards');
  const released = demo.status === 'released';
  const entries = [...demo.entries].sort((a, b) => resolveEntry(a).slot.minutes - resolveEntry(b).slot.minutes);
  return (
    <>
      <PageHeading section="WETTKAMPFTAG" title="Startplan" description="Gütersloh · Beispielwettkampf 2026"><Status demo={demo} /></PageHeading>
      <section className="panel spaced">
        <h2>{released ? 'Freigegebene Starts' : 'Geplante Durchgänge'}</h2>
        {released ? <EntryTable entries={entries} /> : (
          <>
            <p>Persönliche Startkarten sind nach der Freigabe verfügbar.</p>
            <div className="table-scroll"><table>
              <thead><tr><th>Uhrzeit</th><th>Disziplin</th><th>Stand</th><th>Freie Plätze</th></tr></thead>
              <tbody>{[...slots].sort((a, b) => a.minutes - b.minutes).map((slot) => {
                const { discipline } = resolveEntry({ slotId: slot.id });
                return <tr key={slot.id}><td>{formatTime(slot.minutes)} Uhr</td><td>{discipline.name}</td><td>{discipline.range}</td><td>{available(slot, demo.entries)} von {discipline.capacity}</td></tr>;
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
          {document === 'cards' ? <div className="cards"><StartCards entries={entries} /></div> : (
            <article className="invoice">
              <div className="eyebrow">DEMO · KEINE ZAHLUNG ERFORDERLICH</div>
              <h2><FileText size={22} /> Persönliche Abrechnung</h2>
              <p>{demoMember.name} · {demoMember.club}</p>
              <ul>{entries.map(resolveEntry).map(({ slot, discipline }) => <li key={slot.id}>{discipline.name}<strong>{formatFee(discipline.fee)}</strong></li>)}</ul>
              <p className="invoice-total">Gesamt<strong>{formatFee(totalFee(entries))}</strong></p>
              <small>Zahlungsart für den späteren Betrieb: Überweisung.</small>
            </article>
          )}
        </section>
      )}
    </>
  );
}

function App() {
  const [demo, setDemo] = useState(loadDemo);
  const [page, setPage] = useState('overview');
  const [error, setError] = useState('');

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
        <header className="topbar"><span>Wettkampfverwaltung</span><span className="demo-badge"><span /> Demomodus</span></header>
        <main className="content">
          {error && <p className="error" role="alert">{error}</p>}
          {page === 'overview' && <Overview demo={demo} navigate={navigate} />}
          {page === 'registration' && <Registration demo={demo} change={change} navigate={navigate} />}
          {page === 'review' && <Review demo={demo} change={change} navigate={navigate} />}
          {page === 'schedule' && <Schedule demo={demo} />}
          <footer className="page-footer"><span>Beispieldaten · lokal in diesem Browser</span>{(demo.entries.length > 0 || demo.status !== 'draft') && <button className="text-button" onClick={() => {
            if (window.confirm('Alle Meldungen in dieser Demo zurücksetzen?') && change(initialDemo)) navigate('overview');
          }}>Demo zurücksetzen</button>}</footer>
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
