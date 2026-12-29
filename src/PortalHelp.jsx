import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, CircleHelp, Inbox, MessageSquareWarning, X } from 'lucide-react';
import { SectionTitle } from './PortalUI';
import { formatDate } from './demo';
import { roleNames } from './roles';

const json = (method, body) => ({ method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });

function IssueForm({ event, page, request }) {
  const [submitted, setSubmitted] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const id = useRef(null);

  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    id.current ??= crypto.randomUUID();
    setWorking(true);
    setError('');
    try {
      await request('/issue-reports', json('POST', {
        id: id.current, page, subject: form.get('subject'), description: form.get('description'),
      }));
      setSubmitted(true);
    } catch (problem) {
      setError(problem instanceof TypeError ? 'Keine Verbindung. Deine Eingaben sind noch im Formular.' : problem.message);
    } finally {
      setWorking(false);
    }
  }

  if (submitted) return <p className="notice" role="status">Die Fehlermeldung wurde gespeichert. Die Verwaltung kann sie im Portal öffnen.</p>;
  return <form onSubmit={submit}>
    <p>Beschreibe kurz, was du getan hast, was passiert ist und was du erwartet hast.</p>
    <p><strong>Seite:</strong> {page}<br /><strong>Ausgewählter Wettkampftag:</strong> {formatDate(event.date)} · {event.title}</p>
    <fieldset className="issue-fields" disabled={working}>
      <label>Betreff<input name="subject" required maxLength={120} placeholder="Zum Beispiel: Vorschau öffnet sich nicht" /></label>
      <label>Was ist passiert?<textarea name="description" rows={5} required maxLength={3000} /></label>
      <small>Bitte keine Passwörter, Anmeldecodes oder fremden Mitgliedsdaten eingeben.</small>
      <button className="button">{working ? 'Wird gesendet …' : 'Fehler melden'}</button>
    </fieldset>
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

function IssueInbox({ request }) {
  const [reports, setReports] = useState(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(null);
  const [showResolved, setShowResolved] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    request('/issue-reports', { signal: abort.signal }).then((result) => setReports(result.reports))
      .catch((problem) => { if (!abort.signal.aborted) setError(problem.message); });
    return () => abort.abort();
  }, [request]);

  async function resolve(id) {
    setWorking(id);
    setError('');
    try {
      const { report } = await request('/issue-reports', json('PATCH', { id }));
      setReports((current) => current.map((entry) => entry.id === id ? report : entry));
    } catch (problem) {
      setError(problem.message);
    } finally {
      setWorking(null);
    }
  }

  const visible = reports?.filter((report) => !!report.resolvedAt === showResolved);
  return <>
    {error && <p className="error" role="alert">{error}</p>}
    {!reports && !error && <p role="status">Fehlermeldungen werden geladen …</p>}
    {reports && <>
      <div className="config-nav spaced" role="group" aria-label="Status der Fehlermeldungen">
        <button type="button" aria-pressed={!showResolved}
          onClick={() => setShowResolved(false)}>Offen ({reports.filter((report) => !report.resolvedAt).length})</button>
        <button type="button" aria-pressed={showResolved}
          onClick={() => setShowResolved(true)}>Erledigt ({reports.filter((report) => report.resolvedAt).length})</button>
      </div>
      {!visible.length && <p>Keine {showResolved ? 'erledigten' : 'offenen'} Fehlermeldungen.</p>}
      {visible.map((report) => <details className="issue-entry" key={report.id}>
        <summary>{report.subject}</summary>
        <p>{report.description}</p>
        <small>{new Date(report.at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })} · {roleNames[report.role]} · {report.actor}
          <br />{report.page} · {formatDate(report.date)} · {report.day}</small>
        {!report.resolvedAt && <div className="import-form">
          <button type="button" className="secondary" disabled={working !== null} onClick={() => resolve(report.id)}>
            Als erledigt markieren
          </button>
        </div>}
      </details>)}
    </>}
  </>;
}

export default function PortalHelp({ event, eventId, page, admin, request }) {
  const menu = useRef(null);
  const dialog = useRef(null);
  const summary = useRef(null);
  const [view, setView] = useState(null);
  const send = useCallback((path, options) => request(path, options, eventId), [request, eventId]);

  function show(next) {
    menu.current.open = false;
    setView(next);
    dialog.current.showModal();
  }

  return <>
    <details ref={menu} className="portal-help"
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false;
          summary.current.focus();
        }
      }}>
      <summary ref={summary}><CircleHelp size={18} aria-hidden="true" /> Hilfe</summary>
      <div className="portal-help-links">
        <a href="/hilfe/" target="_blank" rel="noopener" onClick={() => { menu.current.open = false; }}><BookOpen size={19} />Hilfe &amp; Handbuch</a>
        <button type="button" onClick={() => show('report')}><MessageSquareWarning size={19} />Fehler melden</button>
        {admin && <button type="button" onClick={() => show('inbox')}><Inbox size={19} />Gemeldete Fehler</button>}
      </div>
    </details>
    <dialog ref={dialog} className="issue-dialog" aria-labelledby="issue-heading" onClose={() => {
      setView(null);
      summary.current.focus();
    }}>
      <div className="issue-heading"><SectionTitle icon={view === 'inbox' ? Inbox : MessageSquareWarning} id="issue-heading">{view === 'inbox' ? 'Gemeldete Fehler' : 'Fehler melden'}</SectionTitle>
        <button type="button" className="text-button" aria-label="Schließen" onClick={() => dialog.current.close()}><X size={21} /></button>
      </div>
      {view === 'report' && <IssueForm event={event} page={page} request={send} />}
      {view === 'inbox' && <IssueInbox request={send} />}
    </dialog>
  </>;
}
