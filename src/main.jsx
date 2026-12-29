import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ReviewRecord, RuleNotes } from './RuleReview';
import { createRoot } from 'react-dom/client';
import QRCode from 'qrcode';
import {
  ArrowRight, CalendarDays, ChevronRight, ClipboardList, CheckCircle2, Clock3, MapPin, FileText,
  Archive as ArchiveIcon, CircleHelp, Flag, LayoutDashboard, ListChecks, Moon, Printer, Sun, Trophy,
  ChevronDown, Eye, LogOut, Pencil, Plus, Target, UsersRound, MessageCircleQuestion, Inbox,
} from 'lucide-react';
import {
  bookingError, classAgeLabel, controlTime, emptyRegistration, formatDate, formatFee, formatTime,
  durationFor, occupiedLanes, rangeKey, registrationPeriod, resolveEntry, startOutage, startTiming, statusLabels, timeConflict, weaponKey,
} from './demo';
import { matchesDiscipline, matchesSearch } from './search';
import { SearchField, SectionTitle } from './PortalUI';
import { roleNames } from './roles';
import Invoice from './Invoice';
import { AuditLog, Calendar, CardPrint, ClubReports, EventArchive, EventDocuments, InvoiceSequence, KingInterest,
  Operations, ProxyForm, Qualifications, StartContact, championshipGroups, download, inEventArchive } from './Operations';
import { DeviceSettings } from './DeviceImport';
import './styles.css';
import { programLabel, formatRings, mixedBand } from './scoring';
import DisciplineGuide from './DisciplineGuide';
import Login, { MailLogin } from './Login';
import AccountManagement from './AccountManagement';
import PortalHelp from './PortalHelp';
import { PlanNotices } from './StandPlanning';

const Configuration = lazy(() => import('./Configuration'));
const AwardEditor = lazy(() => import('./AwardEditor'));
const Results = lazy(() => import('./Leaderboard'));

const navigation = [
  { id: 'overview', label: 'Übersicht', icon: LayoutDashboard },
  { id: 'calendar', label: 'Kalender', icon: CalendarDays },
  { id: 'review', label: 'Meine Aufgaben', icon: ListChecks },
  { id: 'schedule', label: 'Startplan', icon: CalendarDays },
  { id: 'office', label: 'Wettkampfbüro', icon: ClipboardList },
  { id: 'results', label: 'Ergebnisse', icon: Trophy },
];

const setupSections = {
  eventSettings: 'Wettkampf',
  disciplineSettings: 'Disziplinen',
  rangeSettings: 'Stände',
  timeSettings: 'Startzeiten',
  deadlineSettings: 'Fristen',
  billingSettings: 'Abrechnung',
};

const administrationTools = {
  qualificationSettings: { title: 'Qualifikation und Sonderfreigaben', Component: Qualifications },
  documentSettings: { title: 'Ausschreibung, Kontakt und Archiv', Component: EventDocuments },
  awardSettings: { title: 'Urkunden gestalten', Component: AwardEditor },
  invoiceSettings: { title: 'Rechnungsnummern', Component: InvoiceSequence },
  deviceSettings: { title: 'Geräteliste', Component: DeviceSettings },
  accountSettings: { title: 'Kontoaktivierungen und E-Mail-Ausgang', Component: AccountManagement },
  audit: { title: 'Änderungsprotokoll', Component: AuditLog },
};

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

function AdminHome({ demo, navigate, dayPicker, area, setArea }) {
  const [query, setQuery] = useState('');
  const groups = [
    { id: 'plan', icon: CalendarDays, title: 'Termin und Standplanung', info: 'Ort, Stände, Startzeiten, Fristen', items: [
      ['eventSettings', 'Titel, Ort und Datum', 'Termin Wettkampftag Name Austragungsort Nachtrag'],
      ['rangeSettings', 'Stände und Sperrzeiten', 'Standbereich Standnummer Pause'],
      ['timeSettings', 'Start- und Kontrollzeiten', 'Startzeiten Puffer Wegezeit Waffenkontrolle'],
      ['deadlineSettings', 'Melde- und Prüffristen', 'Anmeldung Anmeldezeitraum Anmeldebeginn Meldeschluss Vereinsprüfung Abgabe'],
      ['schedule', 'Startplan ansehen', 'Standplan Durchgänge'],
      ['office', 'Stand- oder Tagesausfall melden', 'Absage Ersatz Sperrung Warteliste Umplanung'],
    ] },
    { id: 'rules', icon: Target, title: 'Disziplinen und Regeln', info: 'Klassen, Startgelder, Nachweise', items: [
      ['disciplineSettings', 'Disziplinen und Klassen', 'Startgeld Preis Gebühr Wertungsklasse Programm Dauer Regeln'],
      ['qualificationSettings', 'Qualifikation, Sonderfreigaben und Königsschießen', 'Nachweis Vorwettkampf Ringlimit'],
    ] },
    { id: 'documents', icon: FileText, title: 'Unterlagen und Abrechnung', info: 'Ausschreibung, Urkunden, Rechnungen', items: [
      ['documentSettings', 'Ausschreibung, Kontakt und Archiv', 'PDF Unterlagen Rückfragen'],
      ['awardSettings', 'Urkunden gestalten', 'Logo Unterschrift Stempel'],
      ['billingSettings', 'Rechnung und Überweisung', 'Abrechnung IBAN Bankverbindung Zahlungsziel Steuer'],
      ['invoiceSettings', 'Rechnungsnummern'],
    ] },
    { id: 'organization', icon: UsersRound, title: 'Mitglieder und Organisation', info: 'Verbände, Zugänge, Geräte, Protokoll', items: [
      ['members', 'Mitglieder, Verbände und Zugänge', 'Import CSV Rollen Verein Kameradschaft Austritt'],
      ...(demo.mailLogin ? [['accountSettings', 'Kontoaktivierungen und E-Mail-Ausgang']] : []),
      ['deviceSettings', 'Geräteliste'],
      ['audit', 'Änderungsprotokoll'],
    ] },
  ];
  const matches = groups.flatMap(({ items }) => items).filter(([, name, keywords = '']) =>
    matchesSearch(`${name} ${keywords}`, query));
  const links = (items) => <ul>{items.map(([target, name]) => <li key={target}>
    <button type="button" onClick={() => navigate(target)}>
      <strong>{name}</strong><ChevronRight size={18} aria-hidden />
    </button>
  </li>)}</ul>;
  return <div className="admin-home">
    <div className="page-heading">
      <h1>Verwaltung</h1>
      <button type="button" className="button" onClick={() => navigate('calendar')}><Plus size={20} />Wettkampf anlegen</button>
    </div>
    <section className="panel admin-context" aria-label="Wettkampftag und Schnellzugriff">
      {dayPicker}
      <button type="button" className="secondary" onClick={() => navigate('configuration')}>
        {demo.configurationLocked ? <Eye size={19} /> : <Pencil size={18} />}
        {demo.configurationLocked ? 'Wettkampf ansehen' : 'Wettkampf bearbeiten'}
      </button>
      {demo.configurationLocked && <small className="admin-lock">{demo.configurationLockReason}</small>}
    </section>
    <div className="admin-settings">
      <SearchField label="Einstellung suchen" hideLabel placeholder="Einstellung suchen, z. B. Startgeld"
        value={query} onChange={(e) => setQuery(e.target.value)} />
      {query.trim() ? <div className="panel">
        {!matches.length && <p role="status">Keine passende Einstellung gefunden.</p>}
        {links(matches)}
        <button type="button" onClick={() => setQuery('')}>Alle Bereiche anzeigen</button>
      </div> : groups.map(({ id, icon: Icon, title, info, items }) => <details key={id} open={area === id}>
      <summary onClick={(event) => {
        event.preventDefault();
        setArea(area === id ? '' : id);
      }}>
        <span className="icon-tile"><Icon size={23} aria-hidden /></span>
        <span><strong>{title}</strong><small>{info}</small></span>
        <ChevronDown size={20} aria-hidden />
      </summary>
      {links(items)}
    </details>)}
      <a href="/hilfe/#verwaltung" target="_blank" rel="noopener">Anleitung zur Verwaltung mit Bildern</a>
    </div>
  </div>;
}

function PageHeading({ section, title, description, children }) {
  return <div className="page-heading"><div><div className="eyebrow">{section}</div><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}

function EntryTable({ entries, config, updateTeam }) {
  return (
    <div className="table-scroll entry-table">
      <table>
        <thead><tr><th>Disziplin</th><th>Uhrzeit</th><th>Stand</th><th>Mannschaft</th><th>Startgeld</th></tr></thead>
        <tbody>
          {entries.map((entry) => resolveEntry(entry, config)).map(({ slot, discipline, category, lane, weapon, teamRequested, team }) => (
            <tr key={slot.id}>
              <td><strong>{discipline.name}</strong><small>{category}</small>{weapon && <small>Geteilt: {weapon}</small>}</td>
              <td>{formatTime(slot.minutes)} Uhr<small>Kontrolle {formatTime(controlTime(slot, config.event))} Uhr</small></td>
              <td><strong>Stand {lane}</strong><small>{discipline.range}</small></td>
              <td data-label="Mannschaft">
                {updateTeam ? (
                  <select aria-label={`Mannschaft für ${discipline.name}`} value={team ?? ''} onChange={(event) => updateTeam(slot.id, event.target.value)}>
                    <option value="">{teamRequested ? 'Gewünscht · offen' : 'Kein Wunsch'}</option>
                    {Array.from({ length: 20 }, (_, i) => <option key={i}>{`M${i + 1}`}</option>)}
                    {mixedBand(discipline.id, category) && <optgroup label="Gemischt · Mehrheitsklasse">
                      {Array.from({ length: 20 }, (_, i) => <option value={`G${i + 1}`} key={i}>Gemischt {i + 1}</option>)}
                    </optgroup>}
                  </select>
                ) : (team || (teamRequested ? 'Gewünscht' : '–'))}
              </td>
              <td data-label="Startgeld">{formatFee(discipline.fee)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const memberMessages = {
  draft: 'Deine Auswahl ist gespeichert. Erst beim Abschicken werden deine Stände reserviert.',
  submitted: 'Deine Anmeldung ist angekommen. Dein Verein prüft sie jetzt. Du musst nichts weiter tun.',
  confirmed: 'Dein Verein hat deine Anmeldung bestätigt. Sobald der Startplan fertig ist, findest du hier deine Startkarten.',
  released: 'Der Startplan steht fest. Deine Startkarten und deine Rechnung sind bereit.',
};

function selectionKey(number, day) {
  return `selection:${number}:${day}`;
}

function longDate(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function DayCard({ day, selectDay, results, featured }) {
  const released = day.status === 'released';
  const control = controlTime({ minutes: day.firstStart }, day);
  const draft = day.status === 'draft';
  const period = registrationPeriod(day);
  const message = day.cancelled && !results ? 'Dieser Wettkampftag wurde abgesagt.'
    : results ? day.publication === 'final' ? 'Endgültige Ergebnisse' : 'Unter Vorbehalt'
    : released && !day.count ? 'Deine Rechnung bleibt bei diesem Termin.'
    : released && !day.hasInvoice ? 'Deine Ersatzstartkarte ist bereit. Die Rechnung findest du beim ursprünglichen Termin.'
    : day.registrationUpcoming && !released ? 'Anmeldung noch nicht geöffnet.'
    : day.closed && (!day.status || draft) ? 'Anmeldung geschlossen.'
    : day.question ? 'Dein Verein hat eine Rückfrage.'
    : day.unfinished ? 'Dein Stand ist noch nicht reserviert.'
    : memberMessages[day.status] ?? 'Anmeldung geöffnet.';
  const action = day.question ? 'Rückfrage lesen' : draft && !day.closed ? 'Anmeldung fortsetzen'
    : day.status && !day.closed ? 'Anmeldung ansehen oder ergänzen'
    : day.status ? 'Anmeldung ansehen' : day.closed ? 'Startplan ansehen' : 'Jetzt teilnehmen';
  return <article className={`panel event-card${featured ? ' featured' : ''}`}>
    <div>
      <div className="day-date"><CalendarDays size={21} />{longDate(day.date)} {day.archived && '· Archiv'}</div>
      <h3>{day.title}</h3>
      <div className="day-date"><MapPin size={21} />{day.place}</div>
      <p>{message}</p>
      {!results && !day.cancelled && period && <small>{period}</small>}
      {day.hasRuleNote && !results && <p className="notice">Bitte den Nachtrag in deiner Anmeldung lesen.</p>}
      {day.hasOutage && !results && <p className="notice">Ein Start ist vom Ausfall betroffen. Bitte den aktuellen Plan prüfen.</p>}
      {day.replacedCard && !results && <p className="notice">Neue Startkarte verfügbar. Bitte ältere Karten ersetzen.</p>}
      {day.qualificationPending && !results && <p className="notice">Ein LM-Nachweis muss erneut geprüft werden. Bitte wende dich an deinen Verein.</p>}
      {!results && !day.cancelled && day.count > 0 && <div className="day-summary">
        <strong>{day.count} {day.count === 1 ? 'Start' : 'Starts'} · {formatFee(day.amount)}</strong>
        {!day.hasOutage && <div><Clock3 size={19} />{day.count > 1 ? 'Erster Start' : 'Start'}: {formatTime(day.firstStart)} Uhr</div>}
        {released && !day.hasOutage && <div>Waffenkontrolle: {formatTime(control)} Uhr{control < 0 && ' am Vortag'}</div>}
      </div>}
    </div>
    <div className="day-actions">
      {!results && (released ? <>
          {day.count > 0 && !day.cancelled && <button className="button" onClick={() => selectDay(day.id, 'schedule')}>Meine Startkarten</button>}
         {day.hasInvoice && <button className="secondary" onClick={() => selectDay(day.id, 'invoice')}><FileText size={20} />Rechnung ansehen</button>}
      </> : <button className="button" onClick={() => selectDay(day.id, !day.status && day.closed ? 'schedule' : 'registration')}>{action} <ArrowRight size={20} /></button>)}
      {day.publication && <button className={results ? 'button' : 'text-button'} onClick={() => selectDay(day.id, 'results')}>
        {day.publication === 'final' ? 'Ergebnisse ansehen' : 'Live-Ergebnisse ansehen'}</button>}
    </div>
  </article>;
}

function Archive({ demo }) {
  return <details className="panel spaced">
    <summary><strong>Mein Wettkampfarchiv ({demo.archive.length})</strong></summary>
    {!demo.archive.length && <p>Hier findest du deine Ergebnisse und Urkunden nach der endgültigen Freigabe.</p>}
    {demo.archive.map(({ title, event, year, rows }) => <section className="office-row" key={event}>
      <h3>{year} · {title}</h3>
      {rows.map((r, i) => <p key={i}><strong>{r.rank && `${r.rank}. Platz · `}{r.result}</strong><br />
        {r.name} · {r.category} · {r.kind} · {r.club}</p>)}
      <div className="import-form">
        {rows.some((r) => r.award) && <a className="button" href={download(demo, 'awards', { event })}>Meine Urkunden (PDF)</a>}
        {rows.some((r) => r.rank) && <a href={download(demo, 'results', { event })}>Ergebnisliste (PDF)</a>}
      </div>
    </section>)}
  </details>;
}

function MemberHome({ demo, selectDay, page, navigate }) {
  const days = demo.events.filter((day) => !inEventArchive(day))
    .map((day) => !day.closed && !day.status && sessionStorage.getItem(selectionKey(demo.session.number, day.id))
    ? { ...day, status: 'draft', unfinished: true } : day).sort((a, b) => a.date.localeCompare(b.date));
  const mine = days.filter((d) => d.status && !d.archived && !(d.closed && d.status === 'draft'));
  const open = championshipGroups({ ...demo, events: days.filter((d) => !d.status && !d.closed) });
  const results = page === 'published';
  const home = page === 'overview';
  const priority = (day) => day.question ? 0 : day.status === 'draft' ? 1 : day.id === demo.eventId ? 2 : day.publication === 'final' ? 4 : 3;
  const next = mine.sort((a, b) => priority(a) - priority(b))[0];
  if (home) return <div className="member-home">
    <h1>Hallo, {demo.session.name}!</h1>
    <p>{demo.session.club}</p>
    {next ? <section>
      <h2>{next.question ? 'Bitte prüfe deine Anmeldung' : next.status === 'draft' ? 'Hier geht es weiter' : 'Dein Wettkampf'}</h2>
      <DayCard day={next} selectDay={selectDay} featured />
      {mine.length > 1 && <details className="panel more-days">
        <summary>Weitere Anmeldungen ({mine.length - 1})</summary>
        {mine.slice(1).map((day) => <DayCard key={day.id} day={day} selectDay={selectDay} />)}
      </details>}
    </section> : <section className="panel first-task">
      <SectionTitle icon={Target}>{open.length ? 'Wo möchtest du teilnehmen?' : 'Keine offene Anmeldung'}</SectionTitle>
      {open.length ? open.map((group) => <div key={group.id} className="open-event">
        <div><strong>{group.name}</strong>
          <div>{[...new Set(group.days.map((d) => d.place))].join(' · ')} · {group.days.length === 1
            ? formatDate(group.days[0].date) : `${group.days.length} Termine`}</div>
        </div>
        <button className="button" onClick={() => selectDay(group.days[0].id, 'registration')}>
          Jetzt teilnehmen <ArrowRight size={20} />
        </button>
      </div>) : <p>Laufende Termine stehen unter Wettkämpfe. Abgeschlossene Termine findest du im Archiv.</p>}
    </section>}
    <div className="home-actions">
      <button onClick={() => navigate('calendar')}><span className="icon-tile"><CalendarDays /></span>Alle Wettkämpfe<ChevronRight /></button>
      <button onClick={() => navigate('published')}><span className="icon-tile"><Trophy /></span>Ergebnisse ansehen<ChevronRight /></button>
    </div>
    {!!demo.archive.length && <Archive demo={demo} />}
  </div>;
  const groups = results ? [['Ergebnisse', days.filter((d) => d.publication).reverse()]]
    : championshipGroups({ ...demo, events: days }).map((group) => [group.name, group.days]);
  return <div className="member-home">
    <h1>{results ? 'Ergebnisse' : 'Wähle deine Meisterschaft'}</h1>
    {results && <Archive demo={demo} />}
    <p>{results ? 'Hier findest du veröffentlichte Wertungen laufender Meisterschaften.' :
      'Wähle eine Meisterschaft und drücke „Jetzt teilnehmen“. Im nächsten Schritt wählst du zuerst die Disziplin, danach den Termin.'}</p>
    {demo.events.some(inEventArchive) && <button className="secondary" onClick={() => navigate('archive')}>Wettkampfarchiv öffnen</button>}
    {!groups.some(([, events]) => events.length) && <p className="notice">{results ? 'Keine veröffentlichten Wertungen für laufende Meisterschaften.' : 'Zurzeit gibt es keine laufenden Wettkämpfe.'}</p>}
    {groups.map(([label, events]) => events.length > 0 && <section key={events[0].id}>
      {!results && <h2>{label}</h2>}
      {!results && events.some((d) => !d.closed && (!d.status || d.status === 'draft')) && <div className="panel">
        {events.filter((d) => !d.closed && (!d.status || d.status === 'draft')).map((d) =>
          <p key={d.id}>{formatDate(d.date)} · {d.place}{registrationPeriod(d) && ` · ${registrationPeriod(d)}`}</p>)}
        <button className="button" onClick={() => selectDay((events.find((d) => !d.closed && d.status === 'draft') ??
          events.find((d) => !d.closed && !d.status)).id, 'registration')}>
          {events.some((d) => !d.closed && d.status === 'draft') ? 'Anmeldung fortsetzen' : 'Jetzt teilnehmen'} <ArrowRight /></button>
      </div>}
      {events.filter((d) => results || d.closed || (d.status && d.status !== 'draft')).map((day) =>
        <DayCard key={day.id} day={day} selectDay={selectDay} results={results} />)}
    </section>)}
  </div>;
}

function Registration({ demo: portal, member, command, navigate }) {
  const key = selectionKey(member.number, portal.eventId);
  const reg = (day) => day.registrations[member.number] ?? emptyRegistration;
  const [sent, setSent] = useState('');
  const status = reg(portal).status;
  const closed = portal.events.find((d) => d.id === portal.eventId)?.closed ?? portal.expired;
  const days = closed ? [portal] : portal.plan.filter((d) => !d.closed);
  const rows = days.flatMap((day) => reg(day).entries.map((entry) => ({ day, ...resolveEntry(entry, day.config) })));
  const chosen = rows.map((r) => r.discipline.id);
  const booked = portal.bookedElsewhere;
  const available = [...new Map(days.flatMap((d) => d.config.disciplines.filter(({ id }) =>
    d.eligibleClasses[id] && !chosen.includes(id) && !booked.includes(id)).map((item) => [item.id, item]))).values()];
  const [saved] = useState(() => {
    const item = JSON.parse(sessionStorage.getItem(key) || 'null');
    const day = days.find((d) => d.eventId === item?.dayId);
    return day && !closed && day.qualifications[item.selectedId]?.passed &&
      !booked.includes(item.selectedId) && item.version === (reg(day).version ?? 0) &&
      (!item.slotId || day.config.slots.some((s) => s.id === item.slotId && s.disciplineId === item.selectedId)) ? item : null;
  });
  const [dayId, setDayId] = useState(saved?.dayId ?? portal.eventId);
  const current = days.find((d) => d.eventId === dayId) ?? days[0] ?? portal;
  const { config } = current;
  const { disciplines, slots } = config;
  const registration = reg(current);
  const [selectedId, setDisciplineId] = useState(saved?.selectedId ?? '');
  const [slotId, setSlotId] = useState(saved?.slotId ?? '');
  const [lane, setLane] = useState(saved?.lane ?? null);
  const [teamRequested, setTeamRequested] = useState(saved?.teamRequested ?? false);
  const [weaponChoice, setWeaponChoice] = useState(saved?.weaponChoice ?? '');
  const [newCode, setNewCode] = useState(saved?.newCode ?? '');
  const [editing, setEditing] = useState(saved?.editing ?? '');
  const options = (id) => days.filter((d) => d.eligibleClasses[id] && (!editing || reg(d).status === 'draft'));
  const qualificationRequired = portal.requireLmQualification || portal.requireParticipation;
  const selectable = qualificationRequired ? available.filter(({ id }) =>
    days.some((day) => day.qualifications[id]?.passed)) : available;
  const [query, setQuery] = useState('');
  const filtered = query.trim() ? selectable.filter((item) => matchesDiscipline(item, query)) : selectable;
  const [editVersion, setEditVersion] = useState(saved?.editVersion);
  const [custom, setCustom] = useState(false);
  const original = rows.find((r) => r.startNumber === editing);
  const championship = portal.championships.find((c) => c.id === portal.series);
  const demo = { ...current, external: [...(current.external ?? []), ...rows.filter((r) =>
    r.day !== current && reg(r.day).status === 'draft' && r.startNumber !== editing &&
    r.day.config.event.date === config.event.date).map((r) => ({
    ...startTiming(r, r.day.config.event), own: true, weapon: r.weapon,
  }))] };
  const weapon = weaponChoice === '+' ? weaponKey(newCode) : weaponChoice;
  const codes = [...new Set([...days.flatMap((d) => d.weaponBookings), ...rows].map((entry) => entry.weapon).filter(Boolean))];
  const [notice, setNotice] = useState('');
  const [step, setStep] = useState(saved?.step ?? (rows.length ? 4 : 1));
  useEffect(() => {
    if (closed || ![2, 3].includes(step)) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify({ step, selectedId, slotId, lane, teamRequested, weaponChoice, newCode,
      editing, editVersion, dayId, version: registration.version ?? 0 }));
  }, [closed, key, step, selectedId, slotId, lane, teamRequested, weaponChoice, newCode, editing, editVersion, dayId, registration.version]);
  const others = registration.entries.filter((entry) => entry.startNumber !== editing);
  const review = closed || step === 4;
  const append = registration.status !== 'draft';
  const drafts = days.filter((d) => reg(d).status === 'draft' && reg(d).entries.length);
  function selection(day, entries = reg(day).entries) {
    return { id: day.eventId, configVersion: day.configVersion, version: reg(day).version ?? 0, entries };
  }
  function change(items, status = 'draft') {
    return command('/selection', { days: items, status }, 'PUT');
  }
  function go(next) {
    setNotice('');
    setStep(next);
    window.scrollTo(0, 0);
  }
  const discipline = disciplines.find(({ id }) => id === selectedId) ??
    disciplines.find(({ id }) => demo.eligibleClasses[id]) ?? disciplines[0];
  const disciplineId = discipline.id;
  const qualification = demo.qualifications[disciplineId];
  const slot = slots.find(({ id }) => id === slotId);
  const occupied = slot ? occupiedLanes(slot, demo) : new Set();
  const conflict = slot && timeConflict(slot, others, demo, weapon);
  const times = slots.filter((time) => time.disciplineId === disciplineId).sort((a, b) => a.minutes - b.minutes);
  const queued = current.queuedDisciplines?.includes(disciplineId);
  const ownWish = current.waitlist?.find((wish) => wish.discipline === disciplineId);
  const priority = queued && ownWish?.position !== 1;
  const noFreeTime = step === 3 && times.every((time) =>
    occupiedLanes(time, demo).size >= discipline.capacity || timeConflict(time, others, demo, weapon));
  function chooseTime(time) {
    const taken = occupiedLanes(time, demo);
    for (let i = 0; i < discipline.capacity; i++) {
      const number = (discipline.firstLane ?? 1) + i;
      if (taken.has(number)) continue;
      setSlotId(time.id);
      setLane(number);
      setNotice('');
      return true;
    }
    return false;
  }
  function suggest() {
    let blocked;
    for (const time of times) {
      const reason = timeConflict(time, others, demo, weapon);
      if (reason) {
        blocked ??= `${formatTime(time.minutes)} Uhr: ${reason}.`;
      } else if (chooseTime(time)) {
        if (blocked) setNotice(`${blocked} Der nächste passende Start ist um ${formatTime(time.minutes)} Uhr.`);
        return;
      }
    }
    setSlotId('');
    setLane(null);
    setNotice('Es gibt keine passende freie Startzeit.');
  }
  function clearTime() {
    setSlotId('');
    setLane(null);
    setNotice('');
  }

  async function add(event) {
    event.preventDefault();
    const error = bookingError(slot, lane, others, demo, undefined, weapon);
    if ((editing && (append || !original || reg(original.day).version !== editVersion)) ||
        current.eventId !== dayId || selectedId !== disciplineId) {
      setEditing('');
      go(rows.length ? 4 : 1);
      setNotice('Dieser Start wurde inzwischen geändert. Bitte prüfe deine Auswahl.');
      return;
    }
    if (error) {
      setNotice(error);
      return;
    }
    const start = { slotId, lane, teamRequested: qualification.teamOnly || teamRequested, weapon };
    const items = [append ? { ...selection(current, [start]), append: true } : selection(current, [...others, start])];
    if (original && original.day !== current) items.push(selection(original.day, reg(original.day).entries.filter((e) => e.startNumber !== editing)));
    if (await change(items, append ? 'submitted' : 'draft')) {
      if (append) setSent('Weitere Disziplin angemeldet');
      clearTime();
      setEditing('');
      setWeaponChoice('');
      setNewCode('');
      setTeamRequested(false);
      go(4);
    }
  }

  return (
    <>
      <div className="registration-title"><h1>{championship?.name ?? config.event.title}</h1>
        {(step === 3 || (days.length === 1 && step !== 2)) && <p>{longDate(config.event.date)} · {config.event.place}</p>}</div>
      {days.map((d) => <React.Fragment key={d.eventId}><RuleNotes demo={d} />
        <PlanNotices demo={d} entries={reg(d).entries} />
      </React.Fragment>)}
      {portal.plan?.flatMap((day) => day.waitlist?.map((wish) => <div key={wish.id} className="notice">
        <strong>Warteliste · {day.config.disciplines.find(({ id }) => id === wish.discipline)?.name} · {formatDate(day.config.event.date)}</strong>
        <p>Platz {wish.position} auf der Liste. Die Vormerkung reserviert keinen Stand.</p>
        <button className="text-button" onClick={() => command('/waitlist', { action: 'remove', id: wish.id }, 'POST', day.eventId)}>Vormerkung zurückziehen</button>
      </div>) ?? [])}
      {days.filter((d) => reg(d).question).map((d) => <div key={d.eventId} className="notice"><strong>Rückfrage deines Vereins · {formatDate(d.config.event.date)}</strong>
        <p>{reg(d).question}</p>{!closed && 'Prüfe deine Auswahl und schicke die Anmeldung erneut ab.'}</div>)}
      {!closed && (!review || drafts.length > 0) && <div className="step-count" role="status">Schritt {step} von 4 · {['Disziplin', 'Teilnahme', 'Zeit und Stand', 'Prüfen'][step - 1]}
        <progress value={step} max="4" aria-label="Anmeldung" /></div>}
      {review && (sent || status !== 'draft') && <section className="success-panel spaced" role="status">
        <CheckCircle2 size={32} /><h2>{sent || statusLabels[status]}</h2>
        <p>{sent ? 'Dein Verein prüft die Meldung. Deine gemeldeten Stände bleiben reserviert.' : memberMessages[status]}</p>
      </section>}
       {closed && <p className="notice spaced">{portal.registrationUpcoming ? `${registrationPeriod(portal.config.event)}.` :
         'Neue Meldungen sind für diesen Tag geschlossen.'}</p>}
      {!review && (
        <section className="panel spaced">
          {step === 1 && <>
            <SectionTitle icon={Target}>Was möchtest du schießen?</SectionTitle>
            <p>{portal.requireLmQualification ? 'Du kannst nur Disziplinen auswählen, für die du ein gültiges LM-Ergebnis hast und qualifiziert bist.' :
              portal.requireParticipation ? 'Du kannst Disziplinen mit bestätigtem Vorwettkampf-Nachweis auswählen.' :
              'Wähle eine Disziplin. Weitere kannst du danach hinzufügen.'}</p>
            {(selectable.length > 4 || query) && <SearchField label="Disziplin suchen" value={query}
              placeholder="Name oder Kürzel, z. B. LG" onChange={(e) => setQuery(e.target.value)} />}
            {!!selectable.length && !filtered.length && <p role="status">Keine passende Disziplin.
              <button className="text-button" onClick={() => setQuery('')}>Alle anzeigen</button></p>}
            <div className="discipline-list">{filtered.map(({ id, name }) => {
              const choices = options(id);
              const first = choices.find((d) => d.qualifications[id].passed) ?? choices[0];
              const q = first.qualifications[id];
              return <div className="discipline-row" key={id}><button className="lane-tile" disabled={!q.passed} onClick={() => {
                if (selectedId !== id) { setWeaponChoice(''); setNewCode(''); setTeamRequested(false); }
                setDayId(first.eventId); setDisciplineId(id); clearTime(); go(2);
              }}>
                 <span className="discipline-row-heading"><strong>{name}</strong><strong>{formatFee(q.fee)}</strong>
                   {q.passed && <ChevronRight size={19} aria-hidden />}</span>
                 <span>{first.eligibleClasses[id]} · {choices.length === 1 ? formatDate(first.config.event.date) : `${choices.length} Termine`} · {programLabel(q.program)}</span>
                {(q.minimum > 0 || q.score != null) && <span>{q.proof}{q.score != null && `: ${formatRings(q.score, q.program)} Ringe`}
                  {q.minimum > 0 && ` · Einzellimit ${formatRings(q.minimum, q.program)}`}</span>}
                {q.teamMinimum > 0 && <span>Mannschaft: {q.teamScore == null ? 'Nachweis fehlt' : formatRings(q.teamScore, q.program)}
                  {' · '}Limit {formatRings(q.teamMinimum, q.program)}{q.teamOnly && ' · Nur mit diesem Team'}</span>}
                {q.blocked ? <span>Die Wettkampfleitung prüft noch die Regeln.</span> :
                  !q.passed && <span>Nachweis über {formatRings(q.minimum, q.program)} Ringe fehlt. Bitte beim Verein nachfragen.</span>}
              </button>
                 <DisciplineGuide discipline={first.config.disciplines.find((d) => d.id === id)} championship={championship} compact
                  note={choices.length > 1 ? `Angaben für ${longDate(first.config.event.date)} · ${first.config.event.place}` : undefined} />
              </div>;
            })}</div>
            {qualificationRequired && !selectable.length && <p className="notice">Für dich sind derzeit keine weiteren Disziplinen freigegeben.</p>}
            {qualificationRequired && selectable.length < available.length && <details>
              <summary>Warum fehlen Disziplinen?</summary>
              <ul>{available.filter((item) => !selectable.includes(item)).map(({ id, name }) => {
                const first = options(id)[0];
                const { reason, blocked } = first.qualifications[id];
                return <li key={id}><strong>{name}:</strong> {blocked ? 'Die Wettkampfleitung prüft noch die Regeln.' : reason}
                  <DisciplineGuide discipline={first.config.disciplines.find((d) => d.id === id)} championship={championship}
                    note={`Angaben für ${longDate(first.config.event.date)} · ${first.config.event.place}`} />
                </li>;
              })}</ul>
            </details>}
            {!!booked.length && <p>Bereits an einem anderen Tag gemeldete Disziplinen sind ausgeblendet.</p>}
            {!available.length && <p>Für deine Wertungsklasse gibt es keine weiteren Disziplinen.</p>}
            {!!chosen.length && <button className="text-button" onClick={() => go(4)}>Zurück zu meiner Auswahl</button>}
          </>}
          {step === 2 && <form onSubmit={(e) => {
            e.preventDefault();
            go(3);
            setCustom(false);
            if (!slot || !lane || conflict || occupied.has(lane)) suggest();
          }}>
            <h2>{discipline.name}</h2>
            {options(disciplineId).length === 1 ? <p>{longDate(config.event.date)} · {config.event.place} · {formatFee(qualification.fee)}</p> :
            <fieldset className="choices day-choices"><legend>Wann und wo möchtest du starten?</legend>
              {options(disciplineId).map((d) => <button type="button" key={d.eventId} aria-pressed={current === d}
                disabled={!d.qualifications[disciplineId].passed} onClick={() => { setDayId(d.eventId); clearTime(); }}>
                {longDate(d.config.event.date)} · {d.config.event.place} · {formatFee(d.qualifications[disciplineId].fee)}
                {!d.qualifications[disciplineId].passed && (d.qualifications[disciplineId].blocked ? ' · Regeln in Prüfung' : ' · Nachweis fehlt')}</button>)}
            </fieldset>}
            <DisciplineGuide key={current.eventId} discipline={discipline} championship={championship} />
            {qualification.age != null && current.eligibleClasses[disciplineId] && <details className="office-row">
              <summary>Warum starte ich in dieser Klasse?</summary>
              <p>{current.eligibleClasses[disciplineId]} · {qualification.age} Jahre im Wettkampfjahr · {classAgeLabel(qualification)}
                {qualification.minAgeOnDate && ` · am Starttag mindestens ${qualification.minAgeOnDate}`}
                {qualification.manual && ' · Klasse mit Nachweis'}</p>
              <p>{programLabel(qualification.program)} · {qualification.proof}</p>
              <p>{qualification.program.version} · {qualification.reference}</p>
              {qualification.condition && <p>Vorlage: {qualification.condition.position}
                {qualification.condition.minutes && ` · ${qualification.condition.minutes} Minuten`}
                {qualification.condition.targets && ` · ${qualification.condition.targets} Scheiben`}</p>}
            </details>}
            {qualification.teamOnly ? <p className="notice">Du bist über die Mannschaft qualifiziert. Dein Verein muss dieselbe Dreiergruppe melden.</p> :
            <fieldset className="choices"><legend>Möchtest du in einer Mannschaft starten?</legend>
              <button type="button" aria-pressed={!teamRequested} onClick={() => setTeamRequested(false)}>Nur einzeln</button>
              <button type="button" aria-pressed={teamRequested} onClick={() => setTeamRequested(true)}>Ja, gerne</button>
            </fieldset>}
            <fieldset className="choices"><legend>Teilst du die Waffe mit jemandem?</legend>
              <button type="button" aria-pressed={!weaponChoice} onClick={() => { setWeaponChoice(''); clearTime(); }}>Nein</button>
              <button type="button" aria-pressed={!!weaponChoice} onClick={() => { if (!weaponChoice) { setWeaponChoice(codes.length ? '?' : '+'); clearTime(); } }}>Ja</button>
            </fieldset>
            {weaponChoice && <div className="fields">
              {!!codes.length && <label>Welche Waffe?<select required value={weaponChoice === '?' ? '' : weaponChoice} onChange={(event) => { setWeaponChoice(event.target.value); clearTime(); }}>
                <option value="" disabled>Bitte auswählen</option>
                {codes.map((code) => <option key={code} value={code}>{code}</option>)}
                <option value="+">Andere Waffe</option>
              </select></label>}
              {weaponChoice === '+' && <label>Gemeinsame Kennung<input required pattern="[a-zA-Z0-9\-]{1,24}" maxLength="24"
                placeholder="z. B. VEREIN-1" value={newCode} onChange={(e) => { setNewCode(e.target.value); clearTime(); }} /></label>}
            </div>}
            {weaponChoice && <p>Wählt für dieselbe Waffe dieselbe Kennung. So könnt ihr nacheinander starten.</p>}
            <div className="panel-actions"><button type="button" className="text-button" onClick={() => { go(editing ? 4 : 1); setEditing(''); }}>Zurück</button>
              <button className="button">Weiter zur Startzeit <ArrowRight size={20} /></button></div>
          </form>}
          {step === 3 && <form onSubmit={add}>
            <h2>Passt diese Startzeit?</h2>
             <p>{discipline.name} · {durationFor(discipline, demo.eligibleClasses[disciplineId])} Minuten · {formatFee(qualification.fee)}</p>
            {slot && lane && !conflict && !occupied.has(lane) ? <div className="suggestion" role="status">
              <strong>{formatTime(slot.minutes)} Uhr · Stand {lane}</strong>
              <div>{discipline.range}</div>
              <div>Waffenkontrolle: {formatTime(controlTime(slot, config.event))} Uhr{controlTime(slot, config.event) < 0 && ' am Vortag'}</div>
            </div> : <button className="button" type="button" onClick={suggest}>Freien Stand suchen</button>}
            <button type="button" className="text-button" aria-expanded={custom} onClick={() => setCustom(!custom)}>
              {custom ? 'Auswahl schließen' : 'Andere Zeit oder anderen Stand wählen'}</button>
            {custom && <fieldset className="lane-picker"><legend>Startzeit wählen</legend>
              <div className="lane-grid">
                {times.map((time) => {
                  const free = discipline.capacity - occupiedLanes(time, demo).size;
                  const blocked = timeConflict(time, others, demo, weapon);
                  return <button type="button" className="lane-tile" key={time.id} aria-pressed={slotId === time.id} onClick={() => chooseTime(time)}
                    disabled={!!blocked || free <= 0}><strong>{formatTime(time.minutes)}</strong><small>{blocked || (free > 0 ? `${free} frei` : 'belegt')}</small></button>;
                })}
              </div></fieldset>}
            {(conflict || occupied.has(lane)) && <p className="notice" role="alert">Dieser Start ist nicht mehr frei. Bitte wähle erneut.</p>}
            {custom && slot && !conflict && <fieldset className="lane-picker">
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
             {append && <p>Deine bisherigen Stände bleiben reserviert. Dein Verein prüft die ergänzte Meldung.</p>}
             {priority && <p className="notice">Freie Plätze werden zuerst der Warteliste angeboten.</p>}
             {!editing && !ownWish && (noFreeTime || priority) && <button type="button" className="secondary" onClick={async () => {
               if (await command('/waitlist', { action: 'join', discipline: disciplineId, weapon,
                 teamRequested: qualification.teamOnly || teamRequested }, 'POST', current.eventId)) go(4);
             }}>Auf die Warteliste setzen</button>}
            <div className="panel-actions"><button type="button" className="text-button" onClick={() => go(2)}>Zurück</button>
               <button className="button" type="submit" disabled={!slot || !lane || !!conflict || occupied.has(lane) || priority}>
                {append ? 'Disziplin verbindlich hinzufügen' : 'Weiter zur Übersicht'} <ArrowRight size={20} /></button></div>
          </form>}
        </section>
      )}
      {review && <section className="panel">
        <div className="section-heading"><h2>Meine Starts</h2><strong>{formatFee(rows.reduce((sum, r) => sum + r.discipline.fee, 0))}</strong></div>
        {!closed && drafts.length > 0 && <p>{memberMessages.draft}</p>}
        {rows.map(({ day, startNumber, slot, discipline, lane, category, team, teamRequested, weapon, qualificationPending }) =>
          <div className="office-row" key={startNumber}>
            <div>{longDate(day.config.event.date)} · {day.config.event.place}</div>
            <strong>{discipline.name} · {formatFee(discipline.fee)}</strong>
            <div>{formatTime(slot.minutes)} Uhr · Stand {lane} · {discipline.range}</div>
            <div>{category} · {team || (teamRequested ? 'Mannschaft gewünscht' : 'Einzelstart')}{weapon && ` · Waffe ${weapon}`}</div>
            <div>{statusLabels[reg(day).status]}</div>
            {qualificationPending && <p className="notice">Dein LM-Nachweis muss erneut geprüft werden. Bitte deinen Verein kontaktieren.</p>}
            {reg(day).status === 'draft' && !closed && <div className="import-form"><button className="secondary" onClick={() => {
              setDayId(day.eventId);
              setEditing(startNumber);
              setEditVersion(reg(day).version);
              setDisciplineId(discipline.id);
              setSlotId(slot.id);
              setLane(lane);
              setTeamRequested(!!teamRequested);
              setWeaponChoice(weapon || '');
              setNewCode('');
              go(2);
            }}>Start ändern</button><button className="text-button" onClick={async () => {
              if (!window.confirm(`${discipline.name} um ${formatTime(slot.minutes)} Uhr aus deiner Auswahl entfernen?`)) return;
              const entries = reg(day).entries.filter((e) => e.startNumber !== startNumber);
              if (await change([selection(day, entries)])) go(rows.length > 1 ? 4 : 1);
            }}>Start entfernen</button></div>}
          </div>)}
        <div className="panel-actions">
          {!closed && !!selectable.length && <button className={drafts.length ? 'secondary' : 'button'} onClick={() => {
            setSent(''); setEditing(''); setDisciplineId(''); setQuery(''); go(1);
          }}>Weitere Disziplin hinzufügen</button>}
          {!closed && drafts.length > 0 && <button className="button" onClick={async () => {
            if (await change(drafts.map((d) => selection(d)), 'submitted')) { setSent('Anmeldung abgeschickt'); go(4); }
          }}>Anmeldung abschicken <ArrowRight size={17} /></button>}
          {(sent || status !== 'draft' || closed) && <button className="text-button" onClick={() => navigate('overview')}>Zur Startseite</button>}
        </div>
        {portal.kingInterest && rows.length > 0 && <div className="office-row">
          <strong>Königsschießen</strong>
          <p>{portal.kingInterest.requested ? 'Dein Teilnahmewunsch ist gespeichert.' : 'Wenn du teilnehmen möchtest, reicht ein Wunsch für die ganze Meisterschaft.'}</p>
          {portal.kingInterest.open && <button className="secondary"
            onClick={() => command('/king-interest', { requested: !portal.kingInterest.requested })}>
            {portal.kingInterest.requested ? 'Teilnahmewunsch zurücknehmen' : 'Teilnahme vormerken'}</button>}
        </div>}
        {!closed && days.filter((d) => ['submitted', 'confirmed'].includes(reg(d).status)).map((day) =>
          <details className="office-row" key={day.eventId}><summary>Starts am {formatDate(day.config.event.date)} · {day.config.event.place} ändern oder entfernen</summary>
            <p>Alle Reservierungen für diesen Termin werden aufgehoben. Danach musst du die Anmeldung erneut abschicken.</p>
            <button className="text-button" onClick={async () => {
              if (window.confirm(`Anmeldung für ${day.config.event.title} am ${formatDate(day.config.event.date)} zurückziehen und Stände freigeben?`) &&
                await command('/withdraw', { version: reg(day).version }, 'POST', day.eventId)) { setSent(''); go(4); }
            }}>Anmeldung zurückziehen</button>
          </details>)}
      </section>}
      {notice && <p className="notice" role="status">{notice}</p>}
    </>
  );
}

function ClubReview({ demo, review, command, selectDay }) {
  const { questions, issues } = demo.clubTasks ?? { questions: {}, issues: {} };
  const { roster, summary, count, teams } = demo.clubTasks;
  const [notice, setNotice] = useState('');
  const [asking, setAsking] = useState(null);
  const people = demo.members.map((m) => ({ ...m, reg: demo.registrations[m.number] }));
  const pending = people.filter((m) => m.reg?.status === 'submitted');
  const ready = pending.filter((m) => !issues[m.number]);
  const tabs = {
    pending: ['Neue Anmeldungen', pending, Inbox],
    teams: ['Mannschaften', people.filter((m) => m.reg?.entries.some((e) => e.teamRequested || e.team)), UsersRound],
    questions: ['Rückfragen', people.filter((m) => questions[m.number]), MessageCircleQuestion],
    confirmed: ['Bestätigt', people.filter((m) => ['confirmed', 'released'].includes(m.reg?.status)), CheckCircle2],
  };
  const [view, setView] = useState(() => {
    if (pending.length) return 'pending';
    if (tabs.questions[1].length) return 'questions';
    return demo.closed || tabs.confirmed[1].length ? 'confirmed' : 'pending';
  });
  const canEdit = !demo.archived && !demo.closed;
  async function confirmReady() {
    const items = ready.map(({ number, reg }) => ({ number, entries: reg.entries }));
    if (!window.confirm(`Diese Anmeldungen verbindlich bestätigen?\n${ready.map((m) => m.name).join(', ')}`)) return;
    if (await command('/confirm-ready', { items })) setNotice(`Bestätigte Anmeldungen: ${items.length}.`);
  }
  return <>
    <PageHeading section="MEINE KAMERADSCHAFT" title={demo.session.club} description={demo.championships.find((c) => c.id === demo.series)?.name} />
    {summary.filter((d) => d.id !== demo.eventId && (d.pending || d.questions)).map((d) =>
        <button key={d.id} className="text-button" onClick={() => selectDay(d.id, 'review')}>
          {formatDate(d.date)} · {d.place}: {d.pending} zu prüfen · {d.questions} Rückfragen →</button>)}
    <div className="club-tasks spaced">
      {Object.entries(tabs).map(([id, [label, rows, Icon]]) => <button key={id} aria-pressed={view === id}
        onClick={() => { setView(id); setNotice(''); setAsking(null); }}>
        <Icon size={21} aria-hidden /><strong>{id === 'teams' ? roster.length : rows.length}</strong><span>{label}</span>
      </button>)}
    </div>
    <section className="panel spaced">
      <h2>{tabs[view][0]}</h2>
      {view === 'pending' && canEdit && demo.clubTasks && ready.length > 0 && <>
        <p>Nur Anmeldungen ohne offene Prüfpunkte werden gemeinsam bestätigt.</p>
        <button className="button" onClick={confirmReady}>Alle geprüften Anmeldungen bestätigen ({ready.length})</button>
      </>}
      {view === 'teams' && <>
        <p>Alle Wettkampftage · Starts mit Mannschaftswunsch oder Zuordnung: {roster.length}. Die Vorschläge berücksichtigen je drei Personen derselben Disziplin und Klasse.</p>
        {[...roster].sort((a,b) => `${a.discipline} ${a.team}`.localeCompare(`${b.discipline} ${b.team}`, 'de')).map((r) =>
          <div className="office-row" key={r.start}>
            <strong>{r.discipline} · {r.team || 'Offen'} · {r.category}</strong>
            <div>{r.name} · {formatDate(r.date)} · {statusLabels[r.status]}</div>
            {r.id !== demo.eventId && <button className="text-button" onClick={() => selectDay(r.id, 'review')}>Zu diesem Tag</button>}
          </div>)}
      </>}
      {view === 'teams' && !demo.archived && roster.some((r) => !r.team && r.status === 'submitted') && <button className="button" onClick={async () => {
        if (await command('/suggest')) setNotice('Vorschläge eingetragen. Prüfe die Zuordnungen vor dem Bestätigen.');
      }}>Dreiermannschaften vorschlagen</button>}
      {view === 'questions' && <p>Hier stehen die Rückfragen, auf die noch eine erneute Anmeldung aussteht.</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {view === 'teams' && <h3>Zuordnung am {formatDate(demo.config.event.date)} bearbeiten</h3>}
      {!tabs[view][1].length && <p>Keine Einträge für diesen Wettkampftag.</p>}
      {tabs[view][1].map(({ number, name, reg }) => view === 'questions'
        ? <div className="office-row" key={number}><strong>{name}</strong><p>{questions[number]}</p></div>
        : <details className="office-row" key={number}>
          <summary>{name} · {reg.entries.length} {reg.entries.length === 1 ? 'Start' : 'Starts'}
            <small>{reg.entries.some((e) => e.teamRequested || e.team) ? 'Mannschaft' : 'Einzel'} · {issues[number] || (reg.status === 'submitted' ? 'In Ordnung' : statusLabels[reg.status])}</small>
          </summary>
           <RuleNotes demo={demo} entries={reg.entries} />
           <PlanNotices demo={demo} entries={reg.entries} />
          <EntryTable entries={reg.entries} config={demo.config} updateTeam={canEdit && reg.status === 'submitted'
            ? (slotId, team) => review({ number, slotId, team, version: reg.version }) : undefined} />
          {reg.status === 'released' && reg.entries.map((entry) => <div key={entry.startNumber}>
            <strong>{resolveEntry(entry, demo.config).discipline.name}</strong>
            {!startOutage(entry, demo) && <CardPrint demo={demo} start={entry.startNumber} />}
          </div>)}
          {canEdit && <div className="panel-actions">
            {reg.status === 'submitted' ? <button className="button" onClick={async () => {
              if (issues[number] && !window.confirm(reg.ruleCheck ? 'Nachtrag gelesen und Anmeldung erneut geprüft?' : `${issues[number]}. Trotzdem einzeln bestätigen?`)) return;
              if (await review({ number, confirm: true, ruleCheck: reg.ruleCheck, version: reg.version })) setNotice(`${name}: Anmeldung bestätigt.`);
            }}>Anmeldung bestätigen</button> : <button className="text-button" onClick={() => review({ number, reopen: true, version: reg.version })}>Mannschaft erneut prüfen</button>}
             {!demo.registrationUpcoming && !demo.expired && <button className="text-button" onClick={() => setAsking(asking === number ? null : number)}>Rückfrage stellen</button>}
          </div>}
           {asking === number && canEdit && !demo.registrationUpcoming && !demo.expired && <form onSubmit={async (event) => {
            event.preventDefault();
            const question = new FormData(event.currentTarget).get('question');
            if (await review({ number, sendBack: true, question, version: reg.version })) {
              setAsking(null);
              setNotice(`${name}: Zur Korrektur zurückgegeben.`);
            }
          }}>
            <label>Was soll {name} überprüfen?<textarea name="question" required maxLength={250} /></label>
            <p>Der Stand und die Waffe werden frei. Das Mitglied muss sich erneut anmelden.</p>
            <button className="button">Zur Korrektur zurückgeben</button>
          </form>}
        </details>)}
    </section>
    {canEdit && <ProxyForm demo={demo} command={command} />}
    {people.some((m) => m.reg?.status === 'released') && <div className="import-form"><CardPrint demo={demo} />
      <a href={download(demo, 'clubs')}>Vereinsabrechnung (PDF)</a></div>}
    <p className="spaced">Teilnehmer: {demo.clubTasks.people} · Starts: {count} · Vollständige Dreiergruppen: {teams}</p>
    <ClubReports demo={demo} command={command} />
    <KingInterest demo={demo} command={command} />
  </>;
}

function Lineups({ lineups: { free, groups }, command }) {
  const [mode, setMode] = useState('');
  const [notice, setNotice] = useState('');
  const group = groups.find((g) => g.roster.map((r) => r.start).join(',') === mode);
  const special = mode === 'A' || mode === 'K';
  const describe = (r) => `${r.name} · ${r.category} · ${r.club} · ${formatDate(r.date)} · Nr. ${r.start}`;
  if (!groups.length && free.length < 3 && !notice) return null;
  return <details className="panel spaced">
    <summary>Mannschaften ändern · Ersatz, Auffüllung und Kreisverband</summary>
    <p>Alle Wettkampftage. Wähle bestätigte oder freigegebene Einzelstarts. Bei Ersatz bleibt der bisherige Einzelstart bestehen.</p>
    <label>Mannschaft<select value={mode} onChange={(e) => { setMode(e.target.value); setNotice(''); }}>
      <option value="">Bitte auswählen</option>
      {groups.map((g) => {
        const key = g.roster.map((r) => r.start).join(',');
        return <option key={key} value={key}>{g.roster[0].discipline} · {g.category} · {g.district ?? g.roster[0].club} · {g.team}</option>;
      })}
      <option value="A">Neue aufgefüllte Mannschaft</option>
      <option value="K">Neue Kreisverbandsmannschaft</option>
    </select></label>
    {(group || special) && <form key={mode} onSubmit={async (e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const dissolve = e.nativeEvent.submitter?.value === 'remove';
      if (dissolve && !window.confirm('Mannschaft auflösen? Alle Einzelstarts bleiben erhalten.')) return;
      const selected = group ? group.roster.map((r) => r.start === data.get('out') ? data.get('in') : r.start) : data.getAll('start');
      if (await command('/lineup', { previous: group?.roster.map((r) => r.start) ?? [], selected: dissolve ? [] : selected,
        team: mode + data.get('number'), category: data.get('category'), district: data.get('district'),
        verified: data.has('verified'), reason: data.get('reason') })) {
        setMode(''); setNotice(dissolve ? 'Mannschaft aufgelöst.' : 'Aufstellung gespeichert. Bitte betroffene Startkarten neu drucken.');
      }
    }}>
      {special ? <>
        <div className="fields">
          <label>Nummer<input type="number" name="number" min="1" max="99" defaultValue="1" required /></label>
          {mode === 'K' && <label>Kreisverband<input name="district" required maxLength="80" /></label>}
          <label>Mannschaftsklasse<select name="category">{(mode === 'K'
            ? ['Senioren I', 'Damen Senioren I', 'Senioren II', 'Damen Senioren II', 'Beh I', 'Beh II']
            : ['Schützen', 'Klasse I']).map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        {[1,2,3].map((n) => <label key={n}>{n}. Start<select required name="start">
          <option value="">Bitte auswählen</option>
          {free.map((r) => <option key={r.start} value={r.start}>{r.discipline} · {describe(r)}</option>)}
        </select></label>)}
      </> : <>
        <label>Wer scheidet aus?<select name="out">{group.roster.map((r) => <option key={r.start} value={r.start}>{describe(r)}</option>)}</select></label>
        <label>Wer rückt nach?<select name="in"><option value="">Bitte auswählen</option>
          {free.filter((r) => r.id === group.roster[0].id).map((r) => <option key={r.start} value={r.start}>{describe(r)}</option>)}
        </select></label>
      </>}
      <label>Begründung / Nachweis<input required name="reason" maxLength="250" /></label>
      <label><input type="checkbox" required name="verified" /> Noch kein erster Schuss der Beteiligten. Startberechtigung, gleicher Anschlag, Vorrang der Stammklasse und ggf. Kreiszugehörigkeit geprüft.</label>
      <div className="panel-actions"><button className="button">{group ? 'Ersatz eintragen' : 'Mannschaft bilden'}</button>
        {group && !group.released && <button className="text-button" value="remove">Mannschaft auflösen</button>}</div>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}

function Review({ demo, release, navigate, command }) {
  const submittedMembers = demo.members.filter(({ number }) =>
    (demo.registrations[number]?.status ?? 'draft') !== 'draft'
  );
  const { pending, teamProblems = [], progress } = demo;
  const confirmed = submittedMembers.filter((m) => demo.registrations[m.number].status === 'confirmed');
  const count = confirmed.reduce((sum, m) => sum + demo.registrations[m.number].entries.length, 0);
  const [filter, setFilter] = useState('');
  const ready = !demo.closed && !pending && !teamProblems.length && !demo.planBlocked && !demo.waitlist.length && count > 0;
  const advice = demo.cancelled ? 'Dieser Tag wurde abgesagt.' : demo.archived ? 'Dieser Tag ist archiviert.' : demo.planBlocked
    ? `${demo.planBlocked} Starts sind vom Ausfall betroffen. Bitte im Wettkampfbüro klären.` : demo.closed
    ? progress ? `Der Startplan ist freigegeben. Noch ${progress.open} Starts ohne Ergebnis.` : 'Die Anmeldung ist geschlossen.'
    : demo.waitlist.length ? 'Bitte zuerst die Warteliste im Wettkampfbüro klären.'
    : pending ? 'Bitte die unten genannten Vereine um Prüfung ihrer Anmeldungen.'
    : teamProblems.length ? 'Bitte die folgenden Punkte vor der Freigabe klären.'
    : ready ? 'Alle Vereine haben bestätigt. Prüfe jetzt die Standbelegung.' : 'Es liegen noch keine Anmeldungen vor.';
  return (
    <>
      <PageHeading section="LANDESSCHIESSWART" title="Meine Aufgaben" description={demo.config.event.title} />
      <RuleNotes demo={demo} />
      <section className="panel spaced">
        <SectionTitle icon={ListChecks}>{demo.closed ? 'Wettkampftag' : 'Startplan prüfen'}</SectionTitle>
        <p role="status">{advice}</p>
        {!demo.closed && <p>Offene Anmeldungen: {pending} · Bestätigte Starts: {count}</p>}
        {teamProblems.map((message) => <p className="notice" key={message}>{message}</p>)}
        <div className="panel-actions">
          <button className={ready || progress ? 'secondary' : 'button'} onClick={() => navigate('office')}>Standbelegung ansehen</button>
          {ready && <button className="button" onClick={async () => {
            if (window.confirm(`${count} Starts am ${formatDate(demo.config.event.date)} freigeben? Die Anmeldung endet. Startkarten und Rechnungen werden erstellt.`)) await release();
          }}>Startplan freigeben</button>}
          {progress && <><CardPrint demo={demo} />
            <button className="button" onClick={() => navigate('results')}>Zur Ergebnisliste</button></>}
        </div>
      </section>
      <ReviewRecord review={demo.ruleReview} />
      <StartContact demo={demo} command={command} />
      {!demo.archived && <Lineups lineups={demo.lineups} command={command} />}
      {submittedMembers.length > 0 && <section className="panel spaced">
        <SectionTitle icon={UsersRound}>Anmeldungen nach Verein</SectionTitle>
        <SearchField label="Name oder Verein suchen" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {['submitted', 'confirmed', 'released'].map((status) => {
          const people = submittedMembers.filter((m) => demo.registrations[m.number].status === status &&
            `${m.name} ${m.club}`.toLowerCase().includes(filter.toLowerCase())).sort((a,b) => a.club.localeCompare(b.club, 'de'));
          return people.length > 0 && <div key={status}><h3>{status === 'submitted' ? 'Verein muss noch prüfen' : statusLabels[status]} ({people.length})</h3>
            {people.map((m) => <details className="office-row" key={m.number}>
              <summary>{m.club} · {m.name}</summary><EntryTable entries={demo.registrations[m.number].entries} config={demo.config} />
            </details>)}</div>;
        })}
      </section>}
      <ProxyForm demo={demo} command={command} />
    </>
  );
}

function StartCode({ number }) {
  const { modules } = QRCode.create(number, { errorCorrectionLevel: 'H' });
  const size = modules.size + 8;
  return <svg className="start-code" role="img" aria-label={`QR-Code für Start ${number}`}
    viewBox={`-4 -4 ${size} ${size}`} shapeRendering="crispEdges">
    <rect x="-4" y="-4" width={size} height={size} fill="white" />
    {Array.from(modules.data, (on, i) => on ? <rect key={i} x={i % modules.size} y={Math.floor(i / modules.size)} width="1" height="1" /> : null)}
  </svg>;
}

function StartCards({ entries, member, demo }) {
  const { config } = demo;
  return entries.map((entry) => resolveEntry(entry, config)).map(({ slot, discipline, category, lane, team, startNumber, program, cardVersion }) => (
    <article key={slot.id} className="start-card">
      <StartCode number={startNumber} />
      <div className="eyebrow">Startkarte · Nr. {startNumber} · Kartenversion {cardVersion ?? 1}</div>
      <h3>{discipline.name}</h3>
      <p>{config.event.title} · {formatDate(config.event.date)}</p>
      <dl>
        <div><dt>Name</dt><dd>{member.name}</dd></div>
        <div><dt>Verein / Kameradschaft</dt><dd>{member.club}</dd></div>
      </dl>
      <p>{category} · {discipline.range}{team && ` · Mannschaft ${team}`}</p>
      <p>{programLabel(program)}</p>
      <dl><div><dt>Kontrollzeit</dt><dd>{formatTime(controlTime(slot, config.event))} Uhr{controlTime(slot, config.event) < 0 && ' (Vortag)'}</dd></div><div><dt>Startzeit</dt><dd>{formatTime(slot.minutes)} Uhr</dd></div><div><dt>Gebuchter Stand</dt><dd>Stand {lane}</dd></div></dl>
      <CardPrint demo={demo} start={startNumber} />
    </article>
  ));
}

function Schedule({ demo, member, registration, invoice }) {
  const [tab, setDocument] = useState(invoice ? 'invoice' : 'cards');
  const document = registration.invoice ? tab : 'cards';
  const { config } = demo;
  const released = registration.status === 'released';
  const participant = { ...member, ...registration.identity, ...registration.invoice?.recipient };
  const entries = [...registration.entries].sort((a, b) => resolveEntry(a, config).slot.minutes - resolveEntry(b, config).slot.minutes);
  const printable = entries.filter((entry) => !startOutage(entry, demo));
  const canPrint = document !== 'cards' || printable.length > 0;
  return (
    <>
      <PageHeading section={config.event.title} title={released ? document === 'cards' ? 'Meine Startkarten' : 'Meine Rechnung' : 'Startplan'} description={`${config.event.place} · ${formatDate(config.event.date)}`} />
      <StartContact demo={demo} />
      <PlanNotices demo={demo} entries={entries} />
      {entries.some((entry) => entry.qualificationPending) && <p className="notice">
        Ein LM-Nachweis muss erneut geprüft werden. Bitte kläre vor dem Wettkampf mit deinem Verein, welchen Start das betrifft.
      </p>}
      {!released && <section className="panel spaced">
        <h2>Geplante Durchgänge</h2>
            <p>Persönliche Startkarten sind nach der Freigabe verfügbar.</p>
            <div className="table-scroll"><table>
              <thead><tr><th>Uhrzeit</th><th>Disziplin</th><th>Standbereich</th><th>Freie Stände</th></tr></thead>
              <tbody>{sharedSchedule(demo).map(({ slot, discipline, names, free }) => (
                <tr key={slot.id}><td>{formatTime(slot.minutes)} Uhr<small>{discipline.duration} Minuten</small></td><td>{names.join(' / ')}</td><td>{discipline.range}</td><td>{free} von {discipline.capacity}</td></tr>
              ))}</tbody>
            </table></div>
      </section>}
      {released && (
        <section className="panel print-panel">
          <div className="section-heading print-controls">
            <div className="config-nav" role="group" aria-label="Dokument wählen">
              <button aria-pressed={document === 'cards'} onClick={() => setDocument('cards')}>Startkarten</button>
               {registration.invoice && <button aria-pressed={document === 'invoice'} onClick={() => setDocument('invoice')}>Rechnung</button>}
            </div>
             {document === 'cards' ? printable.length > 0 && <CardPrint demo={demo} primary /> :
              <button className="button" onClick={() => window.print()}><Printer size={17} /> Drucken / als PDF speichern</button>}
          </div>
          <div className="import-form print-controls">
             {canPrint && <a href={download(demo, document)}>{document === 'cards' ? 'Startkarten' : 'Rechnung'} als PDF herunterladen</a>}
             {registration.invoice?.cancelled && <a href={download(demo, 'credit', { number: member.number })}>Stornorechnung</a>}
             {registration.invoice?.credits?.map(({ number }) => <a key={number} href={download(demo, 'credit', { number: member.number, credit: number })}>Gutschrift {number}</a>)}
          </div>
           {document === 'cards' ? printable.length > 0 && <>
            <p className="print-controls">Auf A4 passen zwei Karten nebeneinander. Einseitig drucken und an der gestrichelten Linie trennen. Bitte bringe die Karten zur Waffenkontrolle mit.</p>
             <div className="cards"><StartCards entries={printable} member={participant} demo={demo} /></div></> :
            <Invoice config={config} member={participant} invoice={registration.invoice} entries={entries} />}
        </section>
      )}
    </>
  );
}

function ThemeSwitch() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  function toggle() {
    const theme = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try { localStorage.setItem('kyff-theme', theme); } catch { /* Session-only when storage is disabled. */ }
  }
  const label = dark ? 'Hellmodus' : 'Dunkelmodus';
  return <button type="button" className="theme-switch" onClick={toggle} title={label} aria-label={label}>
    {dark ? <Sun aria-hidden size={20} /> : <Moon aria-hidden size={20} />}
    <span>{dark ? 'Hell' : 'Dunkel'}</span>
  </button>;
}

function App() {
  const [demo, setDemo] = useState(null);
  const [page, setPage] = useState('overview');
  const [adminArea, setAdminArea] = useState('');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const refreshVersion = useRef(0);
  const selected = useRef(sessionStorage.getItem('eventId') || 'main');

  async function refresh() {
    if (writing.current) return;
    const version = ++refreshVersion.current;
    try {
      const state = await request('/state', { signal: AbortSignal.timeout(20000) }, selected.current);
      if (version === refreshVersion.current) {
        setOffline(false);
        setDemo(state);
        return state.eventId;
      }
    } catch (problem) {
      if (version === refreshVersion.current) {
        if (problem.status === 404 && selected.current !== 'main') {
          selected.current = 'main';
          sessionStorage.removeItem('eventId');
          return refresh();
        }
        setOffline(true);
      }
    }
  }

  useEffect(() => {
    let active = true, refreshing = false;
    let timer;
    async function poll() {
      window.clearTimeout(timer);
      if (document.hidden || refreshing) return;
      refreshing = true;
      await refresh();
      refreshing = false;
      if (active && !document.hidden) timer = window.setTimeout(poll, 3000);
    }
    document.addEventListener('visibilitychange', poll);
    poll();
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', poll);
      window.clearTimeout(timer);
      refreshVersion.current += 1;
    };
  }, []);

  async function command(path, body = {}, method = 'POST', eventId = demo.eventId) {
    if (writing.current) return null;
    writing.current = true;
    setBusy(true);
    refreshVersion.current += 1;
    setError('');
    try {
       const state = await request(path, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }, eventId);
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
      setError(problem instanceof TypeError ? 'Keine Verbindung. Bitte prüfe nach dem Verbinden, ob deine Änderung gespeichert wurde.' : problem.message);
      return null;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function navigate(next) {
    setError('');
    setPage(next);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => (document.querySelector('[data-scan]') ?? document.querySelector('main'))?.focus({ preventScroll: true }));
  }

  async function selectDay(id, next = 'overview') {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    refreshVersion.current += 1;
    setError('');
    try {
      const state = await request('/state', undefined, id);
      selected.current = id;
      sessionStorage.setItem('eventId', id);
      setDemo(state);
      navigate(next);
    } catch (problem) {
      setError(problem.message);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const connection = offline && <p className="notice" role="alert">Keine Verbindung. Wir versuchen es automatisch erneut.</p>;
  if (!demo) return <main className="content">{connection || <p role="status">Wettkampfportal wird geladen …</p>}</main>;
  const session = demo.session;
  if (!session) return <main className="welcome">
    <div className="welcome-brand"><Tower className="brand-mark" /><div>Kyffhäuser<strong>Wettkampfportal</strong></div></div>
    <div className="login-content">
    {connection}
    {error && <p className="error" role="alert">{error}</p>}
    {demo.mailLogin
      ? <MailLogin submit={signIn} busy={busy} clearError={() => setError('')}><ThemeSwitch /></MailLogin>
      : <Login onLogin={(credentials) => signIn('/login', credentials)} demoLogins={demo.demoLogins} busy={busy}><ThemeSwitch /></Login>}
    {demo.privacy && <a href={demo.privacy} target="_blank" rel="noreferrer">Datenschutz und Kontakt</a>}
    </div>
  </main>;
  const member = session?.role === 'member' ? demo.members[0] : null;
  const registration = demo.registrations[member?.number] ?? emptyRegistration;
  const canReview = session?.role === 'club' || session?.role === 'state';
  const canConfigure = session?.role === 'admin';
  const officeOnly = ['scorer', 'cashier', 'control', 'range'].includes(session.role);
  const isAdminPage = canConfigure && (['calendar', 'schedule', 'configuration', 'members'].includes(page) ||
    Object.hasOwn(setupSections, page) || Object.hasOwn(administrationTools, page));
  const visibleNavigation = [...(member ? [
    { id: 'overview', label: 'Startseite', icon: LayoutDashboard },
    { id: 'calendar', label: 'Wettkämpfe', icon: CalendarDays },
    { id: 'published', label: 'Ergebnisse', icon: Trophy },
  ] : navigation.filter(({ id }) => canConfigure ? ['overview', 'office', 'results'].includes(id)
    : officeOnly ? ['office', 'results'].includes(id) : (!canReview || id !== 'overview') &&
    (id !== 'review' || canReview) &&
    (id !== 'office' || canConfigure || session?.role === 'state') && (id !== 'schedule' || session.role === 'club'))),
  { id: 'archive', label: 'Archiv', icon: ArchiveIcon }];
  const home = officeOnly ? 'office' : canReview ? 'review' : 'overview';
  const currentPage = (member && ['schedule', 'invoice', 'registration', 'results'].includes(page)) || isAdminPage ||
    visibleNavigation.some(({ id }) => id === page) ? page : home;
  const initialSection = isAdminPage && setupSections[currentPage];
  const adminTool = isAdminPage && administrationTools[currentPage];
  const memberHome = member && ['overview', 'calendar', 'published'].includes(currentPage);
  const adminHome = canConfigure && currentPage === 'overview';
  const helpPage = adminHome ? 'Verwaltung' : adminTool?.title || initialSection ||
    (member ? { overview: 'Startseite', calendar: 'Wettkämpfe', registration: 'Anmeldung', invoice: 'Meine Rechnung' }[currentPage] : null) ||
    visibleNavigation.find(({ id }) => id === currentPage)?.label ||
    { calendar: 'Wettkampf anlegen', schedule: 'Startplan', configuration: 'Wettkampf einrichten',
      members: 'Mitglieder', results: 'Ergebnisse' }[currentPage] || 'Wettkampfportal';
  const globalSettings = canConfigure && ['members', 'accountSettings', 'deviceSettings', 'invoiceSettings', 'audit'].includes(currentPage);
  const activeGroups = !member && championshipGroups({ ...demo, events: demo.events.filter((day) => !inEventArchive(day)) });
  const archivedSelection = !member && demo.events.find((day) => day.id === demo.eventId && inEventArchive(day));
  const dayPicker = !member && <label>Wettkampftag
    <span className="day-picker">
      <CalendarDays size={20} aria-hidden />
      <span aria-hidden="true">{demo.unpublished && 'Entwurf · '}{formatDate(demo.config.event.date)} · {demo.config.event.title}{archivedSelection && ' · Archiv'}</span>
      <ChevronDown size={18} aria-hidden />
      <select aria-label="Wettkampftag" disabled={busy} value={demo.eventId} onChange={(e) => selectDay(e.target.value, currentPage)}>
    {activeGroups.map((group) => <optgroup key={group.id} label={group.name}>
      {group.days.map((day) => <option value={day.id} key={day.id}>{day.unpublished && 'Entwurf · '}{formatDate(day.date)} · {day.title}{day.archived && ' · Archiv'}</option>)}
    </optgroup>)}
    {archivedSelection && <optgroup label="Aus dem Archiv">
      <option value={archivedSelection.id}>{formatDate(archivedSelection.date)} · {archivedSelection.title}</option>
    </optgroup>}
      </select>
    </span>
  </label>;

  async function signIn(path, credentials) {
    const state = await command(path, credentials);
    if (!state || state.challenge) return state;
    const role = state.session.role;
    navigate(['member', 'admin'].includes(role) ? 'overview' : 'review');
  }

  return (
    <div className={member ? 'app personal' : 'app'}>
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('overview')}><Tower className="brand-mark" /><span><strong>Kyffhäuser</strong><small>WETTKAMPFPORTAL</small></span></button>
        <nav aria-label="Hauptnavigation">
          <div className="nav-label">{member ? 'MEIN BEREICH' : session ? 'ORGANISATION' : 'WETTKAMPFPORTAL'}</div>
           {visibleNavigation.map(({ id, label, icon: Icon }) => {
             const active = currentPage === id || (id === 'overview' && isAdminPage) ||
               (member && ({ registration: 'calendar', results: 'published', schedule: 'overview', invoice: 'overview' })[currentPage] === id);
             const title = id === 'overview' && canConfigure ? 'Verwaltung' : label;
             const short = { office: 'Büro', review: 'Aufgaben', schedule: 'Plan' }[id];
             return <button key={id} aria-label={title} aria-current={active ? 'page' : undefined} onClick={() => navigate(id)}>
               <Icon size={20} /><span className={short ? 'wide-label' : undefined}>{title}</span>
               {short && <span className="compact-label">{short}</span>}
               {active && <ChevronRight className="nav-chevron" size={16} />}
             </button>;
           })}
          <a className="help-link" href="/hilfe/" target="_blank" rel="noopener"><CircleHelp size={19} /><span>Hilfe &amp; Handbuch</span></a>
        </nav>
        <div className="sidebar-footer"><Flag size={16} /><span>{demo.mailLogin ? 'Wettkampfportal' : 'Interne Projektvorschau'}</span></div>
      </aside>
      <div className="workspace">
        <header className="topbar"><div className="account">
          <span className="account-name" title={session.name}>{session.name}</span>
          {!demo.mailLogin && <span className="demo-badge"><span /> Demomodus</span>}
          {session.roles?.length > 1 && <label>Meine Aufgabe <select disabled={busy} value={session.role} onChange={async (e) => {
            if (await command('/role', { role: e.target.value })) navigate('overview');
          }}>{session.roles.map((r) => <option key={r} value={r}>{roleNames[r]}</option>)}</select></label>}
          <ThemeSwitch />
           <button className="logout" title="Abmelden" aria-label="Abmelden" onClick={async () => { if (await command('/logout')) navigate('overview'); }}>
             <LogOut size={19} /><span>Abmelden</span>
           </button>
           <PortalHelp key={`${session.number}:${session.role}`} event={demo.config.event} eventId={demo.eventId}
             page={helpPage} admin={canConfigure} request={request} />
        </div></header>
        <main className="content" tabIndex={-1} key={`${demo.eventId}-${session.number}-${session.role}`}>
          {member && currentPage !== 'registration' && <RuleNotes demo={demo} entries={demo.registrations[member.number]?.entries ?? []} />}
           <div className="context-bar">
           {currentPage !== home && !memberHome && <button className="text-button" onClick={() => navigate(member && currentPage === 'results' ? 'published' : home)}>
             ← Zurück {canConfigure ? 'zur Verwaltung' : canReview ? 'zu meinen Aufgaben' : member && currentPage === 'results' ? 'zu den Ergebnissen' : 'zur Startseite'}</button>}
           {!memberHome && !adminHome && !globalSettings && !['archive', 'calendar'].includes(currentPage) && <div className="event-switch">
             {dayPicker}
             {!isAdminPage && demo.announcement && <a href={`/api/announcement?event=${demo.eventId}`}>Ausschreibung (PDF)</a>}
              {!isAdminPage && registrationPeriod(demo.config.event) && <small>{registrationPeriod(demo.config.event)}</small>}
           </div>}
           </div>
           {connection}
          {busy && <p className="busy" role="status">Bitte warten …</p>}
          {error && <div className="error" role="alert">{error}<button className="text-button" onClick={() => setError('')}>Schließen</button></div>}
          <Suspense fallback={<p role="status">Bereich wird geladen …</p>}>
          {memberHome && <MemberHome demo={demo} selectDay={selectDay} page={currentPage} navigate={navigate} />}
          {currentPage === 'archive' && <EventArchive demo={demo} selectDay={selectDay} command={command} busy={busy} />}
           {!member && currentPage === 'calendar' && <Calendar demo={demo} selectDay={selectDay} command={command} navigate={navigate} busy={busy} />}
          {currentPage === 'office' && <Operations key={`${demo.eventId}:${session.number}:${session.role}`} demo={demo} command={command} offline={offline} />}
           {currentPage === 'results' && <Results demo={demo} command={command} />}
            {adminHome && <AdminHome demo={demo} navigate={navigate} dayPicker={dayPicker} area={adminArea} setArea={setAdminArea} />}
           {adminTool && <>
             <PageHeading section="VERWALTUNG" title={adminTool.title} />
                {currentPage === 'awardSettings'
                  ? <section className="panel"><adminTool.Component demo={demo} command={command} /></section>
                 : <adminTool.Component demo={demo} command={command} />}
              {currentPage === 'audit' && !demo.mailLogin && <details className="panel spaced">
                <summary>Demodaten zurücksetzen</summary>
                <p>Setzt die gesamte lokale Beispielsaison zurück.</p>
                <button type="button" className="text-button" onClick={async () => {
                  if (window.confirm('Alle Wettkampftage, Mitglieder, Dokumente, Ergebnisse und Meldungen dieser Demo zurücksetzen?') &&
                    await command('/reset')) navigate('overview');
                }}>Demo zurücksetzen</button>
              </details>}
           </>}
           {currentPage === 'registration' && <Registration key={demo.eventId} demo={demo} member={member} navigate={navigate} command={command} />}
          {currentPage === 'review' && (session.role === 'club'
             ? <>
               {demo.activations && <AccountManagement demo={demo} command={command} />}
               <ClubReview key={demo.eventId} demo={demo} selectDay={selectDay} command={command} review={(next) => command('/review', next)} />
             </>
            : <Review key={demo.eventId} demo={demo} command={command} release={() => command('/release')} navigate={navigate} />)}
          {['schedule', 'invoice'].includes(currentPage) && <Schedule key={currentPage} invoice={currentPage === 'invoice'} demo={demo} member={member} registration={registration} />}
            {isAdminPage && (initialSection || ['configuration', 'members'].includes(currentPage)) &&
             <Configuration key={currentPage} initialSection={initialSection}
             membersOnly={currentPage === 'members'} navigate={navigate} demo={demo} command={command} saveConfig={(next) => command('/config', next, 'PUT')}
            saveMembers={(members) => command('/members', members)}
            validateMembers={(members) => request('/members/preview', { method: 'POST', body: JSON.stringify(members),
              headers: { 'Content-Type': 'application/json' } }, demo.eventId)}
            changeDivision={(next) => command('/member-division', next, 'PATCH')} />}
          </Suspense>
          <footer className="page-footer"><span>{demo.mailLogin ? 'Kyffhäuser Wettkampfportal' : 'Beispieldaten · gemeinsam auf dem Server gespeichert'}</span>
            {demo.privacy && <a href={demo.privacy} target="_blank" rel="noreferrer">Datenschutz und Kontakt</a>}
          </footer>
        </main>
      </div>
    </div>
  );
}

async function request(path, options, eventId) {
  const response = await fetch(`/api${path}?event=${encodeURIComponent(eventId)}`, options);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error ?? 'Die Anfrage ist fehlgeschlagen.'), { status: response.status });
  return result;
}

let theme;
try { theme = localStorage.getItem('kyff-theme'); } catch { /* Use the system preference. */ }
document.documentElement.dataset.theme = ['light', 'dark'].includes(theme) ? theme :
  (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
createRoot(document.getElementById('root')).render(<App />);
