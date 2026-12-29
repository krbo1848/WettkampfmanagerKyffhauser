import React, { useEffect, useState } from 'react';
import { CalendarPlus, CalendarDays, ClipboardCheck, ReceiptText, ScanLine, Target, Trophy } from 'lucide-react';
import { SearchField, SectionTitle, SummaryFigures } from './PortalUI';
import { decisions, formatRings, modes, programLabel } from './scoring';
import { ScoreDesk, ScoreOverview } from './ScoreDesk';
import { roleNames } from './roles';
import { formatDate, formatFee, formatTime, registrationPeriod, resolveEntry, startOutage, statusLabels } from './demo';
import { balance, cents } from './billing';
import { statement } from './statement';
import DisciplineGuide from './DisciplineGuide';
import StandPlanning, { outageTitle, WaitingList } from './StandPlanning';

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
    .filter(({ days }) => days.length)
    .sort((a, b) => b.year - a.year || a.days[0].date.localeCompare(b.days[0].date));
}

export const inEventArchive = (day) => day.archived || day.cancelled || day.publication === 'final';

export function EventArchive({ demo, selectDay, command, busy }) {
  const admin = demo.session.role === 'admin';
  const groups = championshipGroups(demo).filter(({ days }) => days.some(inEventArchive));
  return <>
    <div className="page-heading"><div><h1>Wettkampfarchiv</h1>
      <p>Abgeschlossene, abgesagte und archivierte Wettkampftage, nach Meisterschaft und Jahr geordnet.</p></div></div>
    {!groups.length && <p className="panel empty">Im Archiv sind noch keine Wettkampftage.</p>}
    {groups.map((group) => {
      const days = group.days.filter(inEventArchive);
      return <details className="panel spaced" key={group.id}>
        <summary><span className="archive-title"><span className="icon-tile"><Trophy size={22} aria-hidden /></span>
          <span><strong>{group.name}</strong><small>{group.year} · {days.length} {days.length === 1 ? 'Tag' : 'Tage'}</small></span>
        </span></summary>
        {days.map((day) => <div key={day.id} className="office-row">
          <strong>{formatDate(day.date)} · {day.title}</strong>
          <p>{day.place} · <span className="status">{day.archived ? 'Archiviert' : day.cancelled ? 'Abgesagt' : 'Endgültige Ergebnisse'}</span></p>
          <div className="import-form">
            {day.publication && <button className="secondary" disabled={busy} onClick={() => selectDay(day.id, 'results')}>Ergebnisse ansehen</button>}
            {day.hasInvoice && <button className="text-button" disabled={busy} onClick={() => selectDay(day.id, 'invoice')}>Meine Rechnung</button>}
            {(admin || demo.session.role === 'cashier') && <button className="text-button" disabled={busy}
              onClick={() => selectDay(day.id, 'office')}>Wettkampfbüro / Abrechnung</button>}
            {admin && <button className="text-button" disabled={busy}
              onClick={() => selectDay(day.id, 'documentSettings')}>Unterlagen und Archivstatus</button>}
          </div>
        </div>)}
        {admin && group.days.some((day) => !day.archived) && (group.days.every((day) => day.archiveReady)
          ? <button className="secondary" disabled={busy} onClick={() => {
            if (window.confirm(`${group.name}: Alle Wettkampftage archivieren? Ergebnisse und Unterlagen bleiben abrufbar.`)) {
              command('/archive', { scope: 'championship' }, 'POST', days[0].id);
            }
          }}>Ganze Meisterschaft archivieren</button>
          : <p>Die Meisterschaft hat noch offene Tage. Diese bleiben in der laufenden Übersicht.</p>)}
      </details>;
    })}
  </>;
}

function AuditChange({ value }) {
  return <span>Stand {value.lane} · {value.present ? 'anwesend' : 'nicht anwesend'} · {value.checked ? 'kontrolliert' : 'nicht kontrolliert'}
    {value.targets && ` · Scheiben ${value.targets}`}{value.handedOver && ' · übergeben'} · {value.absent ? 'nicht angetreten' : value.series?.join(' / ') || 'noch keine Ringe'}
    {value.shots?.length > 0 && ` · Schüsse: ${value.shots.join(' / ')}`}
    {value.decision && ` · ${decisions[value.decision]}: ${value.note}`}</span>;
}

export function Calendar({ demo, command, selectDay, navigate, busy }) {
  const admin = demo.session?.role === 'admin';
  const [target, setTarget] = useState('');
  const [templateId, setTemplateId] = useState(demo.eventId);
  const groups = championshipGroups(demo);
  const selected = groups.find((c) => c.id === target);
  const template = demo.events.find((day) => day.id === templateId);
  const source = groups.find((c) => c.id === demo.series);
  const currentGroups = !admin && championshipGroups({ ...demo, events: demo.events.filter((day) => !inEventArchive(day)) });
  return <>
    <div className="page-heading"><h1>{admin ? 'Wettkampf anlegen' : 'Meisterschaften'}</h1></div>
    {!admin && currentGroups.map((group) => <section key={group.id} className="spaced">
      <h2>{group.name}</h2>
      <div className="calendar-grid">{group.days.map((day) => (
        <button key={day.id} className="panel day" aria-pressed={day.id === demo.eventId} onClick={() => selectDay(day.id)}>
          <strong>{formatDate(day.date)} {day.archived && '· Archiv'}</strong>
          <h3>{day.title}</h3><p>{day.place}</p>
          {registrationPeriod(day) && <small>{registrationPeriod(day)}</small>}
          {day.status && <span className="status">{statusLabels[day.status]}</span>}
        </button>
      ))}</div>
    </section>)}
    {admin && <section className="panel spaced new-event">
          <SectionTitle icon={CalendarPlus}>{selected ? 'Weiterer Wettkampftag' : 'Erster Wettkampftag'}</SectionTitle>
         <form onSubmit={async (e) => {
           const values = data(e);
           if (!selected && !values.title.trim()) values.title = values.name.trim();
           const next = await command('/copy', values, 'POST', templateId);
           if (next) navigate('configuration');
         }}>
          <p>Für einen weiteren Tag wähle hier die bestehende Meisterschaft.</p>
          <label>Gehört zu <select name="championshipId" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Neue Meisterschaft</option>
             {groups.filter((c) => c.kind !== 'Sonstiger Wettkampf' && c.days.some((d) => !d.archived) &&
               !c.days.some((d) => d.publication === 'final')).map((c) => <option key={c.id} value={c.id}>
              {c.year} · {c.name}</option>)}
          </select></label>
          {!selected ? <div className="fields">
            <label>Name der Meisterschaft<input name="name" required maxLength={250} placeholder="z. B. Landesmeisterschaft 2027" /></label>
            <label>Art<select name="kind" defaultValue={source?.kind}>
              {['Landesmeisterschaft', 'Bundesmeisterschaft'].map((kind) => <option key={kind}>{kind}</option>)}
            </select></label>
          </div> : <p>Alle Tage werden gemeinsam gewertet. Pro Person und Disziplin ist ein Start möglich.</p>}
          <div className="fields">
            <label>Ort<input required name="place" defaultValue={demo.config.event.place} /></label>
            <label>Neuer Wettkampftag<input required type="date" name="date" min={selected && `${selected.year}-01-01`} max={selected && `${selected.year}-12-31`} /></label>
          </div>
          <label>Titel des Wettkampftags{!selected && ' (optional)'}<input required={!!selected} name="title"
            placeholder={selected ? 'z. B. Landesmeisterschaft Siegen' : 'Sonst wie Name der Meisterschaft'} /></label>
          <label>Vorlage für den neuen Termin
            <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {!template && <option value={templateId} disabled>Bitte Vorlage wählen</option>}
              {groups.map((group) => <optgroup key={group.id} label={group.name}>
                {group.days.map((day) => <option key={day.id} value={day.id}>{formatDate(day.date)} · {day.title}</option>)}
              </optgroup>)}
            </select>
          </label>
          <small>Übernimmt Disziplinen, Zeiten, Stände und Rechnungsdaten. Fristen legst du neu fest.</small>
          <p>Nur die Verwaltung sieht den Entwurf, bis du ihn veröffentlichst.</p>
          <button className="button" disabled={busy || !template}>Als Entwurf anlegen und weiter</button>
        </form>
    </section>}
  </>;
}

export function EventDocuments({ demo, command }) {
  const { event } = demo.config;
  const [message, setMessage] = useState('');
  return <>
    <StartContact demo={demo} command={command} />
    <details className="panel spaced">
        <summary>Ausschreibung und Archiv · {event.title} · {formatDate(event.date)}</summary>
        {demo.announcement && <p><a href={`/api/announcement?event=${demo.eventId}`}>Hinterlegte Ausschreibung (PDF)</a></p>}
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
        <button className="text-button" disabled={!demo.unpublished && !demo.events.find((day) => day.id === demo.eventId)?.archiveReady} onClick={() => {
          if (window.confirm(`${event.title} am ${formatDate(event.date)} ${demo.archived ? 'wieder öffnen' : 'archivieren'}?`)) command('/archive');
        }}>{demo.archived ? 'Archivierung aufheben' : 'Wettkampftag archivieren'}</button>
    </details>
  </>;
}

export function AuditLog({ demo }) {
  return <details className="panel"><summary>Änderungsprotokoll · letzte 50 Aktionen</summary>
        {demo.audit.map((item, i) => <div key={i} className="office-row">
          <strong>{auditLabels[item.action] ?? item.action} {item.subject}{item.startNumber && ` · Start ${item.startNumber}`}</strong>
          {item.device && <p>{item.device.label ?? demo.devices.find((d) => d.id === item.device.source)?.label}
            {item.device.source && ` · ${item.device.id} · ${item.device.manual ? 'Manuell zugeordnet' : 'Über Startnummer zugeordnet'}`}</p>}
          <p>{new Date(item.at).toLocaleString('de-DE')} · {item.actor} {roleNames[item.role]} · {demo.events.find((day) => day.id === item.event)?.title}</p>
           {item.membership && <p>{item.membership.from} → {item.membership.to ?? 'Austritt'} · ab {formatDate(item.membership.effective)} · {item.membership.reason}</p>}
           {item.planning?.outage && <p>{item.planning.kind === 'reopen' ? 'Aufgehoben · ' : ''}{item.planning.kind === 'cancel'
             ? 'Wettkampftag endgültig abgesagt' : outageTitle(item.planning)} · {item.planning.reason}
             {!!item.planning.starts.length && ` · Starts ${item.planning.starts.join(', ')}`}</p>}
           {item.planning?.kind === 'move' && item.after && <p>
             {demo.events.find((day) => day.id === item.planning.from)?.title} · {item.before.slot} / Stand {item.before.lane} →
             {' '}{demo.events.find((day) => day.id === item.planning.to)?.title} · {item.after.slot} / Stand {item.after.lane}</p>}
           {item.planning?.credits?.length > 0 && <p>Gutschriften: {item.planning.credits.join(', ')}</p>}
           {item.planning?.wish && <p>{item.planning.number} · {item.planning.kind === 'wait-assigned' ? 'Platz zugeteilt' : item.planning.reason}</p>}
          {item.publication && <>
            {item.publication.stage && <p>{item.publication.stage === 'final' ? 'Endgültig freigegeben' :
              item.publication.stage === 'internal' ? 'Ausgeblendet' : item.publication.from === 'final' ? 'Wiedereröffnet' : 'Live veröffentlicht'}
              {' · '}{item.publication.events.length} Wettkampftag(e)</p>}
            {[item.publication.before, item.publication.period].map((period, i) => period && <p key={i}>{i ? 'Fristen' : 'Vorher'}:
              {' '}Offiziell {period.official || '–'} · Korrekturen {period.correction || '–'} · Einsprüche {period.objection || '–'}</p>)}
            {item.reason && <p>Begründung: {item.reason}</p>}
          </>}
          {item.before && item.after ? <>
            <p>Vorher: <AuditChange value={item.before} /></p><p>Danach: <AuditChange value={item.after} /></p>
            {item.paperChecked && <p>Standaufsicht hat den Kontrollvermerk auf der Papierkarte geprüft.</p>}
            {item.reason && <p>Korrektur: {item.reason}</p>}
            {item.targetsVerified && <p>Doppelte Scheibennummer geprüft.</p>}
          </> : item.series?.join(' / ')} {item.roles?.map((r) => roleNames[r] ?? r).join(', ')}
        </div>)}
  </details>;
}

export function StartContact({ demo, command }) {
  const contact = demo.startContact;
  if (!command) return contact && <p className="notice print-controls">
    Rückfragen zum Startplan: {contact.name} · <a href={`tel:${contact.phone}`}>{contact.phone}</a> · <a href={`mailto:${contact.email}`}>{contact.email}</a>
  </p>;
  if (demo.archived) return null;
  return <details className="panel spaced">
    <summary>Rückfragen zum Startplan · {demo.config.event.title}</summary>
    <p>Dieser Kontakt ist im Startplan für angemeldete Teilnehmer sichtbar.</p>
    <form className="fields" key={JSON.stringify([demo.eventId, contact])} onSubmit={(e) => command('/start-contact', data(e))}>
      <label>Name<input name="name" required maxLength={250} defaultValue={contact?.name} /></label>
      <label>Telefon<input name="phone" type="tel" required maxLength={40} defaultValue={contact?.phone} /></label>
      <label>E-Mail<input name="email" type="email" required defaultValue={contact?.email} /></label>
      <button className="button">Rückkontakt speichern</button>
    </form>
  </details>;
}

const auditLabels = {
  '/device': 'Gerät eingetragen',
  '/invoice-sequence': 'Rechnungsnummernkreis geändert',
  '/template': 'Urkundenvorlage geändert', '/statement': 'Kontoauszug gebucht',
  '/result-period': 'Ergebnisfristen festgelegt',
  '/copy': 'Termin angelegt', '/config': 'Wettkampf eingerichtet', '/result': 'Ergebnis gespeichert',
  '/control': 'Kontrolle gespeichert', '/move': 'Start verschoben', '/outage': 'Standplan wegen Ausfall geändert', '/access': 'Zugang geändert',
  '/registration': 'Anmeldung gespeichert', '/review': 'Vereinsprüfung', '/release': 'Startplan freigegeben',
  '/withdraw': 'Anmeldung zurückgezogen', '/proxy': 'Stellvertretend angemeldet', '/publish': 'Ergebnisfreigabe geändert',
  '/confirm-ready': 'Anmeldungen bestätigt', '/payment': 'Zahlung geändert', '/club-payment': 'Vereinszahlung',
  '/archive': 'Archivstatus geändert', '/reset': 'Demo zurückgesetzt', '/members': 'Mitglieder importiert',
  '/qualification': 'Qualifikation geändert', '/lm-participation': 'Nachweispflicht geändert',
  '/preliminary-proof': 'Vorläufigen LM-Nachweis geprüft', '/member-division': 'Wertungsgruppe geändert',
  '/club-report': 'Rückkontakt und Bestandszahlen geändert',
  '/king-setup': 'Königsschießen eingerichtet', '/king-interest': 'Teilnahmewunsch Königsschießen geändert',
  '/suggest': 'Mannschaften vorgeschlagen', '/announcement': 'Ausschreibung gespeichert',
  '/rule-note': 'Regelnachtrag veröffentlicht', '/rule-clearance': 'Disziplin nach Prüfung freigegeben',
  '/membership': 'Zugehörigkeit geändert', '/organization': 'Organisation hinzugefügt', '/start-contact': 'Rückkontakt gespeichert',
};

function PreliminaryProofs({ results, command }) {
  const [number, select] = useState('');
  const result = results.find((r) => r.number === number);
  return <section className="office-row">
    <h3>Vorläufige LM-Einzelergebnisse</h3>
    <p>Nur ausdrücklich freigegebene Einzelwerte zählen. Ändert sich das Ergebnis, muss es neu freigegeben werden.</p>
    {!results.length ? <p>Aus der zugeordneten LM liegen keine vorläufigen Einzelwerte zur Freigabe vor.</p> :
      <form onSubmit={async (e) => {
        const { reason } = data(e);
        const { number, revision, publicationRevision, approved } = result;
        if (await command('/preliminary-proof', { number, revision, publicationRevision, approved: !approved, reason })) select('');
      }}>
        <div className="fields">
          <label>LM-Start<select required value={number} onChange={(e) => select(e.target.value)}>
            <option value="">Bitte auswählen</option>
            {results.map((r) => <option value={r.number} key={r.number}>Nr. {r.number} · {r.name} · {r.discipline} · {formatDate(r.date)}
              {' · '}{formatRings(r.score, r.program)} Ringe{r.approved && ' · freigegeben'}</option>)}
          </select></label>
          <label>Beschluss und Fundstelle<input name="reason" maxLength="250" required /></label>
        </div>
        <button className="button" disabled={!result}>{result?.approved ? 'Freigabe zurücknehmen' : 'Einzelwert für diese BM freigeben'}</button>
      </form>}
  </section>;
}

export function Qualifications({ demo, command }) {
  const [notice, setNotice] = useState('');
  const [disciplineId, setDiscipline] = useState(demo.config.disciplines[0].id);
  const discipline = demo.config.disciplines.find((d) => d.id === disciplineId);
  const [recordParticipation, setRecordParticipation] = useState(false);
  return <section className="panel spaced">
    <SectionTitle icon={ClipboardCheck}>Qualifikation und Sonderfreigaben</SectionTitle>
    <p>{demo.federal ? 'Für die Bundesmeisterschaft zählen Teilnahme und Qualifikation in derselben Disziplin. Ist genau eine frühere Landesmeisterschaft dieser Saison vorhanden, wird sie automatisch verwendet. Bei mehreren bitte die passende auswählen.'
      : 'Für externe Nachweise oder Klassenfreigaben bitte die Begründung hinterlegen.'} Für ein Mannschaftslimit ist dieselbe gewertete Dreiergruppe erforderlich.</p>
    <div className="fields"><label>Ergebnisse übernehmen aus<select disabled={demo.federal ? demo.sourceLocked : demo.configurationLocked} value={demo.source ?? ''} onChange={(e) => command('/qualification', { source: e.target.value })}>
      <option value="" disabled={demo.federal}>{demo.federal ? 'Landesmeisterschaft auswählen' : 'Nur manuelle Nachweise'}</option>
      {demo.federal ? demo.lmSources.map((source) => <option value={source.id} key={source.id}>{source.name}</option>) :
        demo.events.filter((day) => !day.unpublished && day.series !== demo.series && day.date < demo.config.event.date).map((day) => <option value={day.id} key={day.id}>{day.title} · {formatDate(day.date)}</option>)}
    </select></label></div>
    {demo.federal && <PreliminaryProofs results={demo.preliminaryResults ?? []} command={command} />}
    {(demo.land || demo.federal) && <details className="office-row">
      <summary>Königsschießen anbieten</summary>
      <p>{demo.kingSetup ? 'Das Portal nimmt pro Person einen Teilnahmewunsch für die gesamte Meisterschaft an.'
        : 'Teilnahmewünsche für diese Meisterschaft sind noch nicht aktiviert.'}</p>
      <form onSubmit={async (e) => {
        const { reason } = data(e);
        if (await command('/king-setup', { enabled: !demo.kingSetup, reason })) setNotice('Angebot gespeichert.');
      }}>
        <div className="fields"><label>Ausschreibung oder Beschluss<input name="reason" maxLength="250" required /></label></div>
        <button className="secondary">{demo.kingSetup ? 'Angebot deaktivieren' : 'Angebot aktivieren'}</button>
      </form>
    </details>}
    {demo.land && <section className="office-row">
      <h3>Teilnahme am Vorwettkampf</h3>
      <p>{demo.requireParticipation ? 'Für diese LM ist ein bestätigter Teilnahmebeleg je Disziplin erforderlich, auch ohne Ringlimit.'
        : 'Für diese LM ist die verpflichtende Teilnahmeprüfung noch nicht aktiviert.'}</p>
      <form onSubmit={async (e) => {
        const { reason } = data(e);
        if (await command('/lm-participation', { required: !demo.requireParticipation, reason })) setNotice('Nachweispflicht gespeichert.');
      }}>
        <div className="fields"><label>Entscheidung und Fundstelle<input name="reason" required maxLength="250" /></label></div>
        <button className="secondary">{demo.requireParticipation ? 'Nachweispflicht aufheben' : 'Nachweispflicht für diese LM aktivieren'}</button>
      </form>
    </section>}
    <form onSubmit={async (e) => {
      const { date, route, authority, ...v } = data(e);
      if (await command('/qualification', { ...v, disciplineId, score: v.score === '' ? null : Number(v.score), approved: !!v.approved,
        ...(recordParticipation && { participation: { date, route, authority } }) })) setNotice('Nachweis gespeichert.');
    }}>
      {demo.land && <label className="checkbox"><input type="checkbox" checked={recordParticipation}
        onChange={(e) => setRecordParticipation(e.target.checked)} /> Teilnahme am Vorwettkampf bestätigen</label>}
      <div className="fields">
        <label>Mitglied<select name="number" required>{demo.members.map((m) => <option key={m.number} value={m.number}>{m.name} · {m.number}</option>)}</select></label>
        <label>Disziplin<select value={disciplineId} onChange={(e) => setDiscipline(e.target.value)}>{demo.config.disciplines.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>Nachgewiesene Ringe<input type="number" step=".1" min="0" name="score" /></label>
        <label>Wertung des Nachweises<select name="mode" key={disciplineId} defaultValue={discipline.program.mode}>
          {Object.entries(modes).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        <label>Klassenfreigabe<select key={disciplineId} name="category"><option value="">Automatische Klasse</option>{discipline.classes.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label>{recordParticipation ? 'Fundstelle des Teilnahmebelegs' : 'Nachweis / Begründung'}<input name="reason" required maxLength="250" /></label>
        {recordParticipation && <>
          <label>Datum des Vorwettkampfs<input type="date" name="date" required /></label>
          <label>Qualifikationsweg<select name="route"><option value="regular">Regulärer Vorwettkampf</option>
            <option value="authorized">Ausdrücklich genehmigter verkürzter Weg</option></select></label>
          <label>Bestätigende Stelle; bei verkürztem Weg mit Beschluss<input name="authority" required maxLength="250" /></label>
        </>}
      </div>
      <label className="checkbox"><input type="checkbox" name="approved" /> Ausnahme vom Ringlimit genehmigt</label>
      <button className="button">Nachweis speichern</button>
      <p role="status">{notice}</p>
    </form>
    {Object.entries(demo.exceptions ?? {}).flatMap(([number, list]) => Object.entries(list).map(([id, item]) =>
       <p key={number + id}>{number} · {id} · {item.category || 'Automatisch'} · {item.score ?? '–'} Ringe · {item.program ? programLabel(item.program) : 'Bitte Wertung neu bestätigen'} {item.approved && '· Ausnahme'} · {item.reason}</p>))}
    {Object.entries(demo.lmParticipation?.proofs ?? {}).flatMap(([number, list]) => Object.entries(list).map(([id, item]) =>
      <p key={number + id}>{number} · {id} · {formatDate(item.date)} · {item.route === 'authorized' ? 'Genehmigter verkürzter Weg' : item.level}
        {' · '}{item.organizer} · {item.authority} · {item.reason}</p>))}
  </section>;
}

function ProxyStart({ demo, disciplines, entries, entry, index, change, remove }) {
  const { disciplineId, slotId, lane } = entry;
  const discipline = disciplines.find((d) => d.id === disciplineId);
  const slots = discipline ? demo.config.slots.filter((slot) => slot.disciplineId === disciplineId)
    .sort((a, b) => a.minutes - b.minutes) : [];
  function freeLanes(id) {
    const taken = new Set(demo.occupiedBySlot[id]);
    return Array.from({ length: discipline.capacity }, (_, i) => (discipline.firstLane ?? 1) + i)
      .filter((n) => !taken.has(n));
  }
  const slot = slots.find((s) => s.id === slotId);
  const free = slot ? freeLanes(slot.id) : [];
  const stale = lane && !free.includes(lane);
  return <fieldset className="discipline-settings">
    <legend>Start {index + 1}</legend>
    <div className="fields">
      <label>Disziplin<select required name={`discipline${index}`} value={discipline?.id ?? ''}
        onChange={(e) => change({ disciplineId: e.target.value, slotId: '', lane: null })}>
        <option value="" disabled>Bitte auswählen</option>
        {disciplines.map((d) => <option key={d.id} value={d.id}
          disabled={entries.some((other) => other !== entry && other.disciplineId === d.id)}>{d.name}</option>)}
      </select></label>
      <label>Durchgang<select required name={`slot${index}`} disabled={!discipline} value={slot?.id ?? ''}
        onChange={(e) => change({ slotId: e.target.value, lane: freeLanes(e.target.value)[0] })}>
        <option value="" disabled>Startzeit wählen</option>
        {slots.map(({ id, minutes }) => {
          const count = freeLanes(id).length;
          return <option key={id} value={id} disabled={!count}>{formatTime(minutes)} Uhr · {count ? `${count} frei` : 'belegt'}</option>;
        })}
      </select></label>
      <label>Stand<select required name={`lane${index}`} disabled={!slot} value={stale ? '' : lane ?? ''}
        onChange={(e) => change({ lane: Number(e.target.value) })}>
        <option value="" disabled>Stand wählen</option>
        {free.map((n) => <option key={n} value={n}>Stand {n}</option>)}
      </select></label>
      <label>Gemeinsame Kennung (optional)<input name={`weapon${index}`} /></label>
      <label className="checkbox"><input type="checkbox" name={`team${index}`} />Mannschaft gewünscht</label>
      <button type="button" className="text-button" onClick={remove}>Start entfernen</button>
    </div>
    {stale && <p className="notice" role="alert">Stand {lane} ist nicht mehr frei. Bitte erneut wählen.</p>}
  </fieldset>;
}

export function ProxyForm({ demo, command }) {
  const [entries, setEntries] = useState([]);
  const [notice, setNotice] = useState('');
  const [number, setNumber] = useState('');
  const [qualified, setQualified] = useState(null);
  const available = demo.members.filter((member) => !member.inactive && !demo.registrations[member.number]);
  const selectedNumber = available.some((m) => m.number === number) ? number : '';
  useEffect(() => {
    if (number && !selectedNumber) {
      setEntries([]);
      setNumber('');
      setQualified(null);
      setNotice('Das gewählte Mitglied ist nicht mehr verfügbar. Bitte erneut auswählen.');
    }
  }, [number, selectedNumber]);
  useEffect(() => {
    if (!number || number !== selectedNumber) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ event: demo.eventId, number });
    fetch(`/api/proxy-disciplines?${params}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Die Startberechtigung konnte nicht geprüft werden.');
      setQualified({ number, event: demo.eventId, ids: await response.json() });
    }).catch((error) => {
      if (!controller.signal.aborted) setNotice(error.message);
    });
    return () => controller.abort();
  }, [demo.eventId, demo.configVersion, number, selectedNumber]);
  if (!available.length || demo.closed || demo.outages.some((outage) => !outage.range)) return null;
  if (demo.registrationUpcoming || (demo.session.role === 'club' && demo.expired)) {
    return <p className="notice spaced">{demo.registrationUpcoming ? `${registrationPeriod(demo.config.event)}.` : 'Die Meldefrist ist abgelaufen.'}</p>;
  }
  const eligible = qualified?.number === selectedNumber && qualified.event === demo.eventId ? qualified.ids : [];
  const championship = demo.championships.find((c) => c.id === demo.series);
  const disciplines = demo.config.disciplines.filter((d) => eligible.includes(d.id) && !demo.blockedDisciplines?.includes(d.id));
  return <details className="panel spaced">
    <summary>{demo.session.role === 'state' ? 'Nachmeldung erfassen' : 'Mitglied ohne Portalzugang melden'}</summary>
    <form onSubmit={async (e) => {
      const v = data(e);
      if (!selectedNumber || v.number !== selectedNumber) return;
      const next = entries.map((_, i) => ({ slotId: v[`slot${i}`], lane: Number(v[`lane${i}`]), weapon: v[`weapon${i}`], teamRequested: !!v[`team${i}`] }));
      if (await command('/proxy', { number: v.number, entries: next })) {
        setEntries([]);
        setNumber('');
        setQualified(null);
        setNotice('Meldung zur Vereinsprüfung eingereicht.');
      }
    }}>
      <label>Mitglied <select required name="number" value={selectedNumber} onChange={(e) => {
        setNumber(e.target.value); setEntries([]); setQualified(null); setNotice('');
      }}>
        <option value="">Bitte auswählen</option>
        {available.map((m) => <option key={m.number} value={m.number}>{m.name} · {m.club}</option>)}
      </select></label>
      {number && qualified && !disciplines.length && <p>Für dieses Mitglied ist noch keine Disziplin freigegeben.</p>}
      {!!disciplines.length && <details className="office-row">
        <summary>Disziplinen nachlesen</summary>
        {disciplines.map((discipline) => <DisciplineGuide key={discipline.id} discipline={discipline} championship={championship} />)}
      </details>}
      {entries.map((entry, i) => <ProxyStart key={entry.key} demo={demo} disciplines={disciplines} entries={entries}
        entry={entry} index={i} change={(patch) => setEntries(entries.map((item) => item === entry ? { ...item, ...patch } : item))}
        remove={() => setEntries(entries.filter((item) => item !== entry))} />)}
      <div className="import-form">
        <button type="button" className="text-button" disabled={!selectedNumber || entries.length >= disciplines.length}
          onClick={() => setEntries([...entries, { key: crypto.randomUUID() }])}>+ Start hinzufügen</button>
        <button className="button" disabled={!selectedNumber || !entries.length}>Einreichen</button>
      </div>
      <p role="status">{notice}</p>
    </form>
  </details>;
}

export function ClubReports({ demo, command }) {
  const [notice, setNotice] = useState('');
  const canEdit = demo.session.role === 'club' && !demo.archived && demo.publication !== 'final';
  if (!demo.clubReports?.length) return null;
  return <details className="panel spaced">
    <summary><strong>Rückkontakt und Waffenanzahl je Disziplin</strong></summary>
    <p>Hier zählt die tatsächliche Stückzahl für diesen Tag. Dieselbe gemeinsam genutzte Waffe zählt in einer Disziplin einmal.</p>
    {demo.clubReports.map(({ club, land, district, contact, version, disciplines }) =>
      <section key={club} className="office-row">
        <h3>{club}</h3>
        <p>{land || 'Landesverband fehlt'} · {district || 'Kreiszuordnung fehlt'}</p>
        {canEdit ? <form key={version} onSubmit={async (e) => {
          const v = data(e);
          const counts = disciplines.map(({ id, roster }) => ({ id, roster, count: Number(v[id]) }));
          if (await command('/club-report', { version, counts, contact: { name: v.contactName, phone: v.contactPhone, email: v.contactEmail } })) {
            setNotice('Rückkontakt und Waffenanzahl gespeichert.');
          }
        }}>
          <div className="fields">
            <label>Name für die Rücksendung des Startplans<input required name="contactName" defaultValue={contact?.name} maxLength="250" /></label>
            <label>Handy<input required type="tel" name="contactPhone" defaultValue={contact?.phone} maxLength="40" /></label>
            <label>E-Mail<input required type="email" name="contactEmail" defaultValue={contact?.email} maxLength="254" /></label>
          </div>
          <div className="fields">{disciplines.map(({ id, name, starts, shared, count, stale }) =>
            <label key={id}>{name} · {starts} Starts{shared > 0 && ` · ${shared} gemeinsame Kennungen`}
              <input aria-label={`Waffenanzahl ${name}`} type="number" name={id} min={shared} max={starts} required defaultValue={count} />
              {stale && <small>Starts geändert, bitte Zahl erneut prüfen.</small>}
            </label>)}</div>
          <button className="button">Meldedaten speichern</button>
        </form> : <>
          <p>{contact ? `${contact.name} · ${contact.phone} · ${contact.email}` : 'Rückkontakt für Startpläne fehlt.'}</p>
          <ul>{disciplines.map(({ id, name, starts, count, stale }) =>
            <li key={id}>{name} · {starts} Starts · {count == null ? 'Waffenanzahl fehlt' : `${count} Waffen`}{stale && ' · bitte erneut prüfen'}</li>)}</ul>
        </>}
      </section>)}
    {notice && <p role="status">{notice}</p>}
  </details>;
}

export function KingInterest({ demo, command }) {
  const { kingInterest } = demo;
  if (!kingInterest) return null;
  const club = demo.session.role === 'club';
  return <details className="panel spaced">
    <summary><strong>Königsschießen · Teilnahmewünsche ({kingInterest.entries.length})</strong></summary>
    <p>Die Liste gilt für alle Orte und Tage dieser Meisterschaft. Wünsche ohne eingereichten Start erscheinen nach der Meldung.</p>
    <ul>{kingInterest.entries.map(({ number, name, club: memberClub }) =>
      <li key={number}>{name} · {memberClub} · {number}</li>)}</ul>
    {club && kingInterest.open && <form onSubmit={(e) => {
      const { number, desired } = data(e);
      command('/king-interest', { number, requested: desired === 'yes' });
    }}>
      <div className="fields">
        <label>Gemeldetes Mitglied<select name="number" required>
          <option value="">Bitte auswählen</option>
          {demo.members.filter((m) => ['submitted', 'confirmed', 'released'].includes(demo.registrations[m.number]?.status))
            .map(({ number, name }) => <option value={number} key={number}>{name} · {number}</option>)}
        </select></label>
        <label>Teilnahme<select name="desired"><option value="yes">Gewünscht</option><option value="no">Zurücknehmen</option></select></label>
      </div>
      <button className="secondary">Wunsch speichern</button>
    </form>}
  </details>;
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
               return row ? <td key={n} className={row.outage ? 'changeover' : undefined}
                 style={row.outage ? undefined : { background: `hsl(${clubs.indexOf(row.member.club) * 137 + 155} 48% 90%)` }}>
                 <strong>{row.member.name}</strong><small>{row.member.club}</small><small>{row.discipline.name} · {formatTime(row.slot.minutes)}</small>
                 {row.outage && <small>Ausfall · Ersatz offen</small>}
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
  const [cardVersion, setCardVersion] = useState('');
  const current = edit ?? row;
  const stale = edit && edit.revision !== row.revision;
  const range = role === 'range';
  const needsCard = row.cardVersion > 1 && Number(cardVersion) !== row.cardVersion;
  function update(values) {
    setNotice('');
    setEdit({ ...current, ...values });
  }
  async function save(changes) {
    if (await command('/control', { number: row.member.number, slotId: row.slot.id, revision: current.revision,
      cardVersion: Number(cardVersion), ...changes })) {
      setEdit(null);
      setNotice(changes.handover ? 'Übergabe gespeichert.' : 'Gespeichert.');
    }
  }
  const readOnly = locked || row.evaluated || row.handedOver || (range && row.absent);
  return <>
    <p>{row.checked ? 'Waffenkontrolle in Ordnung' : 'Keine digitale Waffenkontrolle'}
      {row.targets && ` · Scheiben ${row.targets}`}{row.handedOver && ` · Übergabe ${new Date(row.handedOver).toLocaleString('de-DE')}`}</p>
    {stale && <p role="alert">Dieser Start wurde inzwischen geändert. <button className="text-button" onClick={() => setEdit(null)}>Aktuellen Stand laden</button></p>}
    {!readOnly && row.cardVersion > 1 && <label>Kartenversion vom Papier (aktuell: {row.cardVersion})
      <input inputMode="numeric" value={cardVersion} onChange={(event) => setCardVersion(event.target.value)} />
    </label>}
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
         <button className="secondary" disabled={stale || needsCard}>Scheiben speichern</button>
         <button className="button" value="handover" disabled={stale || needsCard || !(row.checked || current.paperChecked)}>An Auswertung übergeben</button>
      </div>
    </form> : <div className="import-form">
       <button className="secondary" disabled={needsCard || (row.present && !row.checked)} onClick={() => save({ present: true, checked: false })}>
        {row.checked ? 'Kontrolle zurücknehmen' : 'Anwesend'}</button>
       <button className="button" disabled={needsCard || row.checked} onClick={() => save({ present: true, checked: true })}>Anwesend und Waffe geprüft</button>
      {!row.targets && <button className="text-button" onClick={() => {
        if (row.absent || window.confirm(`${row.member.name} für diesen Start als nicht angetreten melden?`))
          save({ present: false, checked: false, absent: !row.absent });
      }}>{row.absent ? 'Nichtantritt aufheben' : 'Nicht angetreten'}</button>}
    </div>)}
    {notice && <p role="status">{notice}</p>}
  </>;
}

const officeViews = [
  ['Standplan', Target], ['Kontrolle & Ringe', ScanLine], ['Rechnungen', ReceiptText], ['Qualifikation', ClipboardCheck],
];

export function Operations({ demo, command, offline }) {
  const { role } = demo.session;
  const admin = role === 'admin';
  const canPlan = admin || role === 'state';
  const [view, setView] = useState(role === 'cashier' ? 'Rechnungen' : role === 'scorer' ? 'Kontrolle & Ringe' : 'Standplan');
  const [filter, setFilter] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const station = role === 'control' || role === 'range';
  const rows = demo.members.flatMap((member) => {
    const reg = demo.registrations[member.number];
    return (reg?.entries ?? []).map((entry) => ({ member: { ...member, ...reg.identity }, reg, ...resolveEntry(entry, demo.config),
      outage: startOutage(entry, demo) }));
  }).sort((a, b) => a.slot.minutes - b.slot.minutes || a.lane - b.lane);
  const released = rows.filter(({ reg }) => reg.status === 'released');
  const active = released.filter((row) => !row.outage);
  const open = (r) => !r.outage && !r.absent && !r.evaluated && !r.handedOver && (role === 'range' || !r.checked);
  const search = filter.trim().toLowerCase();
  const exact = /^\d{6,}$/.test(search);
  const visible = rows.filter((row) => exact ? row.startNumber === search :
    (!station || !onlyOpen || open(row)) && [row.member.name, row.member.club, row.discipline.name, row.category, formatTime(row.slot.minutes), row.startNumber ?? '']
      .some((value) => value.toLowerCase().includes(search)));
  return <>
    <div className="page-heading"><h1>{admin || role === 'state' ? 'Wettkampfbüro' : roleNames[role]}</h1></div>
    {admin && <nav className="config-nav office-nav spaced" aria-label="Wettkampfbüro">{officeViews.map(([name, Icon]) =>
      <button key={name} aria-current={view === name ? 'page' : undefined} onClick={() => setView(name)}>
        <Icon size={20} aria-hidden />{name}
      </button>)}</nav>}
    {view === 'Standplan' && canPlan && <StandPlanning demo={demo} rows={rows} command={command} />}
    {view === 'Standplan' && canPlan && !demo.archived && !demo.cancelled && <WaitingList demo={demo} command={command} />}
    {view === 'Standplan' && canPlan && <ClubReports demo={demo} />}
    {view === 'Standplan' && canPlan && <KingInterest demo={demo} />}
    {view === 'Kontrolle & Ringe' && active.length !== released.length && <p className="notice">
      {released.length - active.length} Starts sind wegen eines Ausfalls gesperrt.
    </p>}
    {view === 'Kontrolle & Ringe' ? <ScoreDesk demo={demo} rows={active} command={command} offline={offline} /> :
      view === 'Qualifikation' ? <Qualifications demo={demo} command={command} /> : <section className="panel spaced">
      {view === 'Standplan' && canPlan && !!active.length && <CardPrint demo={demo} primary />}
      {!rows.length && <p>{station || role === 'scorer' ? 'Für diesen Tag sind keine Starts freigegeben.' : 'Noch keine eingereichten Meldungen.'}</p>}
      {view === 'Standplan' && !station && !!released.length && <ScoreOverview rows={released} />}
      {view === 'Standplan' && !station && <LaneTable demo={demo} rows={rows} />}
      {view === 'Standplan' && !!released.length && <>
        <SectionTitle icon={CalendarDays}>Wettkampftag · {formatDate(demo.config.event.date)}</SectionTitle>
        <SummaryFigures items={[
          ['Starts', released.length], ['Anwesend', released.filter((r) => r.present).length],
          ['Waffe geprüft', released.filter((r) => r.checked).length], ['Nicht angetreten', released.filter((r) => r.absent).length],
          ['Übergeben', released.filter((r) => r.handedOver).length],
        ]} />
        {station && <label className="checkbox"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
          Nur offene {role === 'control' ? 'Kontrollen' : 'Übergaben'} ({released.filter(open).length})</label>}
      </>}
      {view !== 'Rechnungen' && <>
        <SearchField label="Startnummer oder Name" placeholder="z. B. 000123" value={filter}
          onFocus={(e) => e.target.select()} onChange={(e) => setFilter(e.target.value)} />
        {search && !visible.length && <p role="status">Kein passender Start. Bitte Wettkampftag und Startnummer prüfen.</p>}
      </>}
      {view === 'Standplan' && visible.map((r) => <details className="office-row" key={r.startNumber} open={exact}>
        <summary><strong>{formatTime(r.slot.minutes)} · {r.discipline.range} · Stand {r.lane}</strong> — {r.member.name} · {r.discipline.name}
          <small>Nr. {r.startNumber} · {r.member.club} · {r.category}{r.team && ` · ${r.team}`}{r.weapon && ` · ${r.weapon}`} · {r.outage
            ? 'Ausfall · Ersatz offen' : r.reg.status === 'released' ? stationStatus(r) : statusLabels[r.reg.status]}
            {r.cardVersion > 1 && ` · Kartenversion ${r.cardVersion}`}
            {r.qualificationPending && ' · LM-Nachweis erneut prüfen'}</small></summary>
        {r.outage && <p className="notice">{r.outage.reason} · Bisherige Startkarte nicht verwenden.</p>}
        {canPlan && r.reg.status === 'released' && !r.outage && <CardPrint demo={demo} start={r.startNumber} />}
        {station && !r.outage && <StationForm key={r.cardVersion ?? 1} row={r} role={role} command={command}
          locked={demo.archived || demo.publication === 'final'} />}
        {canPlan && !demo.archived && demo.publication === 'internal' && !demo.outages.some((outage) => !outage.range) && <form onSubmit={(e) => {
          const v = data(e);
          command('/move', { number: r.member.number, startNumber: r.startNumber, slotId: r.slot.id, revision: r.revision ?? 0, nextSlot: v.nextSlot, lane: Number(v.lane) });
        }}>
          <div className="fields">
            <label>Neuer Durchgang<select name="nextSlot" defaultValue={r.slot.id}>{demo.config.slots.filter((s) => s.disciplineId === r.discipline.id)
              .map((s) => <option value={s.id} key={s.id}>{formatTime(s.minutes)} Uhr · {r.discipline.capacity - demo.occupiedBySlot[s.id].length} frei</option>)}</select></label>
            <label>Stand<input type="number" required name="lane" defaultValue={r.lane}
              min={r.discipline.firstLane ?? 1} max={(r.discipline.firstLane ?? 1) + r.discipline.capacity - 1} /></label>
          </div><button className="button">Start verschieben</button>
        </form>}
      </details>)}
      {view === 'Rechnungen' && <Payments demo={demo} command={command} />}
    </section>}
  </>;
}

function Statement({ invoices, command }) {
  const [rows, setRows] = useState([]);
  const [message, setMessage] = useState('');
  const selected = rows.filter((r) => r.selected);
  const count = `${selected.length} ${selected.length === 1 ? 'Zahlung' : 'Zahlungen'}`;
  const overpaid = selected.some((r) => selected.reduce((n, other) =>
    n + (other.number === r.number ? other.amount : 0), 0) > r.expected);
  return <details className="office-row">
    <summary>Kontoauszug einlesen</summary>
    <p>CSV in UTF-8 für diesen Wettkampftag. Nur Euro-Eingänge mit einer eindeutigen Rechnungsnummer im Verwendungszweck auswählen.</p>
    <p>Beispiel: Buchungs-ID;Buchungstag;Verwendungszweck;Betrag<br />TX123;01.07.2026;DEMO-2026-0001;14,00</p>
    <label>CSV auswählen<input type="file" accept=".csv,text/csv" onChange={async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      setRows([]); setMessage('');
      if (!file) return;
      try {
        if (file.size > 2000000) throw new Error('Bitte eine Datei bis 2 MB auswählen.');
        setRows(statement(await file.text(), invoices));
      } catch (error) { setMessage(error.message); }
    }} /></label>
    {rows.map((r, i) => <label className="checkbox" key={i}>
      <input type="checkbox" disabled={!!r.problem} checked={!!r.selected} onChange={(e) =>
        setRows(rows.map((item) => item === r ? { ...r, selected: e.target.checked } : item))} />
      {r.id} · {r.date} · {r.number ?? '–'} · {r.amount && formatFee(r.amount)} {r.problem || (r.amount < r.expected ? ' · Teilzahlung' : '')}
    </label>)}
    {overpaid && <p role="alert">Für eine Rechnung ist mehr als der offene Betrag ausgewählt.</p>}
    {!!rows.length && <button className="button" disabled={!selected.length || overpaid} onClick={async () => {
      if (await command('/statement', { rows: selected })) {
        setRows([]); setMessage(`${count} gebucht.`);
      }
    }}>{count} buchen · {formatFee(selected.reduce((n, r) => n + r.amount, 0))}</button>}
    {message && <p role="status">{message}</p>}
  </details>;
}

export function InvoiceSequence({ demo, command }) {
  if (!demo.nextInvoice) return null;
  return <details className="office-row">
      <summary>Rechnungsnummernkreis · nächste Nummer {demo.nextInvoice}</summary>
      <p>DEMO-Jahr-Nummer · fortlaufend für alle Meisterschaften. Nur erhöhen, wenn bereits außerhalb des Portals Nummern vergeben wurden.</p>
      <form className="fields" key={demo.nextInvoice} onSubmit={(e) => {
        const values = data(e);
        if (window.confirm(`Für alle Meisterschaften ab Nummer ${values.next} fortfahren?`))
          command('/invoice-sequence', { next: Number(values.next), previous: demo.nextInvoice, reason: values.reason });
      }}>
        <label>Nächste Nummer<input type="number" name="next" min={demo.nextInvoice + 1} max="999999999" required /></label>
        <label>Grund<input name="reason" maxLength="250" required /></label>
        <button className="secondary">Nummer erhöhen</button>
      </form>
  </details>;
}

function Payments({ demo, command }) {
  const [onlyOpen, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const totals = demo.financeTotals;
  const invoices = demo.members.flatMap((m) => {
    const reg = demo.registrations[m.number];
    return reg?.invoice ? [{ ...reg.invoice, member: { ...m, ...reg.identity }, ...balance(reg, demo.config) }] : [];
  });
  const open = invoices.filter((i) => i.open);
  const clubs = [...new Set(open.map((i) => i.member.club))];
  return <>
    <SectionTitle icon={ReceiptText}>{demo.championships.find((c) => c.id === demo.series)?.name} · alle Tage</SectionTitle>
    <SummaryFigures items={[
      ['Gesamt', formatFee(totals.billed)], ['Eingegangen', formatFee(totals.received)], ['Offen', formatFee(totals.open)],
      ...(totals.refund > 0 ? [['Zurückzuzahlen', formatFee(totals.refund)]] : []),
    ]} />
    {demo.session.role === 'admin' && !!invoices.length && <a href={download(demo, 'invoice')}>Alle Rechnungen (PDF)</a>}
    <InvoiceSequence demo={demo} command={command} />
    <h3>{formatDate(demo.config.event.date)} · {open.length} offen · {formatFee(open.reduce((sum, i) => sum + i.open, 0))}</h3>
    {!!open.length && <><Statement invoices={invoices} command={command} />
      <a href={download(demo, 'reminder')}>Zahlungserinnerungen für offene Rechnungen (PDF)</a></>}
    {invoices.length > 0 && <details className="office-row">
      <summary>Vereinsweise abrechnen</summary>
      <a href={download(demo, 'clubs')}>Sammelübersichten (PDF)</a>
      {clubs.map((club) => {
        const amount = open.filter((i) => i.member.club === club).reduce((a, i) => a + i.open, 0);
        return <p key={club}>{club} · {formatFee(amount)} <button className="text-button" onClick={() => {
          if (window.confirm(`${formatFee(amount)} für ${club} als bezahlt buchen?`)) command('/club-payment', { club, amount });
        }}>Vereinszahlung verbuchen</button></p>;
      })}
    </details>}
    <SearchField label="Name, Verein oder Rechnungsnummer" value={search} onChange={(e) => setSearch(e.target.value)} />
    <label className="checkbox"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOpen(e.target.checked)} /> Nur offene Posten</label>
    {(onlyOpen ? open : invoices).filter((i) => [i.member.name, i.member.club, i.number].some((s) =>
      s.toLowerCase().includes(search.trim().toLowerCase()))).map((item) => {
      const number = item.member.number;
      const book = (status, extra) => command('/payment', { number, status, version: item.payments?.length ?? 0, ...extra });
      return <div key={item.number} className="office-row">
        <strong>{item.member.name} · {item.member.club} · {formatFee(item.amount)}</strong>
         <p>{item.cancelled ? `Storniert · ${item.cancelled.reason}` : item.credits?.length && !item.open
           ? 'Kein offener Betrag nach Gutschrift' : item.paid ? `Bezahlt am ${formatDate(item.paid)}` : `Fällig ${formatDate(item.due)}`}</p>
        <p>Erhalten {formatFee(item.received)} · Offen {formatFee(item.open)}{item.refund > 0 && ` · Zurückzuzahlen ${formatFee(item.refund)}`}</p>
        {!!item.payments?.length && <details><summary>Buchungen ansehen</summary>{item.payments.map((p, i) =>
          <p key={i}>{formatDate(p.date)} · {p.type} · {formatFee(p.amount)} {p.reason}</p>)}</details>}
        {item.open > 0 && <form className="import-form" onSubmit={(e) => {
          e.preventDefault();
          const amount = cents(new FormData(e.currentTarget).get('amount'));
          if (!amount || amount > item.open) return window.alert('Bitte einen Betrag bis zum offenen Rest eingeben.');
          if (window.confirm(`${formatFee(amount)} für ${item.member.name} verbuchen?`)) book('partial', { amount });
        }}>
          <label>Zahlung in Euro<input name="amount" key={item.open} inputMode="decimal" required defaultValue={(item.open / 100).toFixed(2).replace('.', ',')} /></label>
          <button className="button">Zahlung verbuchen</button>
          <a href={download(demo, 'reminder', { number })}>Erinnerung (PDF)</a>
        </form>}
        <div className="import-form">
           <a href={download(demo, 'invoice', { number })}>{item.number}</a>
           {item.credits?.map((credit) => <a key={credit.number} href={download(demo, 'credit', { number, credit: credit.number })}>
             {credit.number} · {formatFee(credit.amount)}</a>)}
          {item.cancelled ? <a href={download(demo, 'credit', { number })}>Stornorechnung</a> : <>
            {item.received > 0 && <button className="text-button" onClick={() => {
              const reason = window.prompt(`Alle Zahlungen (${formatFee(item.received)}) zurücknehmen – Grund:`);
              if (reason) book('open', { reason });
            }}>Zahlungen korrigieren</button>}
            <button className="text-button" onClick={() => {
              const reason = window.prompt('Rechnung vollständig stornieren – Grund:');
              if (reason) book('cancelled', { reason });
            }}>Stornieren</button>
          </>}
          {item.refund > 0 && <button className="text-button" onClick={() => {
            const reason = window.prompt(`Bereits zurücküberwiesene ${formatFee(item.refund)} erfassen – Beleg:`);
             if (reason) book('refund', { reason, amount: item.refund });
          }}>Rückzahlung erfassen</button>}
        </div>
      </div>;
    })}
  </>;
}
