import React, { useState } from 'react';
import { formatDate } from './demo';
import { formatRings, programLabel } from './scoring';
import { download } from './Operations';

const stages = { internal: 'Interne Wertung', preliminary: 'Vorläufige Ergebnisse', final: 'Endgültige Ergebnisse' };
const empty = { mine: false, kind: '', club: '', name: '', category: '', search: '' };
const clubs = (s) => [s.club, ...(s.roster ?? []).map((p) => p.club)];

function Ranking({ group, final }) {
  const rings = (n) => formatRings(n, group.program);
  return <article className="panel spaced ranking">
    <div className="eyebrow">{group.kind} · {group.scored} von {group.expected} {group.kind === 'Einzel' ? 'Starts' : 'Mannschaften'} gewertet</div>
    <h2>{group.name} · {group.category}</h2>
    <p>{programLabel(group.program)} · {group.program.version}</p>
    <div className="rank-row rank-head"><span>Platz</span><span>{group.kind === 'Einzel' ? 'Name' : 'Team'}</span><span>Verein</span>
      <span className="rank-series">{group.kind === 'Einzel' ? 'Serien' : 'Einzelringe'}</span><span>Ringe</span></div>
    {group.entries.map((s, i) => <details key={`${s.club}-${s.name}-${i}`} className={s.mine ? 'own-score' : undefined}>
      <summary className="rank-row">
        <strong>{s.rank ? `${s.rank}.` : '–'}</strong>
        <span>{s.name}{s.mine && <small>{s.roster ? 'Meine Mannschaft' : 'Mein Ergebnis'}</small>}
          {s.review && <small>{final ? 'Geteilter Platz' : 'Gleichstand · Prüfung offen'}</small>}</span>
        <span>{s.club}</span>
        <span className="rank-series">{s.series?.map(rings).join(' · ')}</span>
        <strong>{s.total != null ? rings(s.total) : '–'} <span className="print-controls" aria-hidden="true">⌄</span></strong>
        {s.status && <small className="rank-status">{s.status}</small>}
      </summary>
      <div className="rank-breakdown">
        {s.roster ? <>
          {s.roster.map((p, index) => <p key={index}>{p.name} · {p.club} · {formatDate(p.date)} · <strong>{p.total == null ? '–' : rings(p.total)}</strong></p>)}
          {s.spread != null && <p>Unterschied zwischen höchstem und niedrigstem Ergebnis: {rings(s.spread)} Ringe</p>}
        </> : <>
          <strong>{formatDate(s.date)}</strong>
          {s.series?.map((n, index) => <span key={index}>{index + 1}. Serie: <strong>{rings(n)}</strong></span>)}
        </>}
      </div>
    </details>)}
  </article>;
}

function Deadlines({ demo, command }) {
  const { closing: c, resultPeriod: period } = demo;
  const [notice, setNotice] = useState('');
  return <details className="office-row">
    <summary>Korrektur- und Einspruchsfristen festlegen</summary>
    <form key={period.revision ?? 0} onSubmit={async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.currentTarget));
      setNotice('');
      if (await command('/result-period', { ...body, revision: period.revision ?? 0 })) setNotice('Fristen für die Meisterschaft gespeichert.');
    }}>
      <p>Die Fristen gelten einschließlich des gewählten Tages, deutsche Zeit. Felder ohne vorgeschriebene Frist frei lassen.</p>
      {c.federal && <p>Die BM-Korrekturfrist endet 14 Tage nach der offiziellen vorläufigen Veröffentlichung durch den Sportausschuss. Ein lokaler Live-Start setzt die Frist nicht in Gang.</p>}
      <div className="fields">
        {c.federal ? <label>Offizielle Veröffentlichung am<input type="date" name="official" max={c.current} defaultValue={period.official} /></label> :
          <label>Korrekturen bis<input type="date" name="correction" defaultValue={period.correction} /></label>}
        <label>Einsprüche bis<input type="date" name="objection" defaultValue={period.objection} /></label>
        {Object.keys(period).length > 0 && <label>Grund der Änderung<input name="reason" required maxLength={250} /></label>}
      </div>
      <button className="secondary">Fristen speichern</button>
      <p role="status">{notice}</p>
    </form>
  </details>;
}

function Publication({ demo, command }) {
  const { closing: c, publication, progress, config } = demo;
  if (!c || !progress || demo.archived) return null;
  if (publication === 'final') return <details className="panel spaced print-controls">
    <summary>Abgeschlossene Meisterschaft wieder öffnen</summary>
    <form onSubmit={(e) => {
      e.preventDefault();
      if (window.confirm('Alle gewerteten Tage wieder zur Bearbeitung öffnen? Die Ergebnisse sind anschließend vorläufig.'))
        command('/publish', { stage: 'preliminary', version: c.version, reason: new FormData(e.currentTarget).get('reason') });
    }}>
      <div className="fields"><label>Grund der Wiedereröffnung<input required name="reason" maxLength={250} /></label></div>
      <button className="secondary" disabled={c.archived}>Meisterschaft wieder öffnen</button>
    </form>
  </details>;
  return <section className="panel spaced print-controls">
    <h2>Freigabe · {formatDate(config.event.date)} · {config.event.title}</h2>
    <div className="import-form">{publication === 'internal' ?
      <button className="button" onClick={() => command('/publish', { stage: 'preliminary' })}>Live-Ergebnisse für alle angemeldeten Benutzer öffnen</button> :
      <button className="text-button" onClick={() => command('/publish', { stage: 'internal' })}>Live-Ergebnisse dieses Tages ausblenden</button>}
    </div>
    <Deadlines demo={demo} command={command} />
    <details className="office-row">
      <summary>Abschlussprüfung der Meisterschaft · {c.open} Starts offen</summary>
      <ul className="closing-list">
        {[
          [!c.pending.length, c.pending.length ? `Startpläne offen: ${c.pending.join(', ')}` : 'Alle gemeldeten Starts freigegeben'],
          [!c.hidden.length, c.hidden.length ? `Noch intern: ${c.hidden.join(', ')}` : 'Alle Wettkampftage mit Starts veröffentlicht'],
          [!c.open, `${c.total - c.open} von ${c.total} Starts bearbeitet · ${c.scored} Ergebnisse · ${c.absent} Nichtantritte`],
          [!c.active, `${c.active} Starts in Bearbeitung`], [!c.questions, `${c.questions} offene Rückfragen`],
          [!c.invalid, `${c.teams} Mannschaften · ${c.invalid} fehlerhafte Aufstellungen · ${c.unranked} ohne vollständiges Ergebnis`],
          [!c.waiting && !c.missingDate && !c.invalidDate, c.invalidDate ? 'Frist liegt vor dem letzten Wettkampftag' :
            c.missingDate ? 'Offizielles BM-Veröffentlichungsdatum fehlt oder liegt vor dem letzten Wettkampftag' : c.waiting ? 'Frist läuft noch' : 'Keine laufende Frist'],
          [!c.ties.length, c.ties.length ? 'Ringgleichheit prüfen, gegebenenfalls Scheiben und Teiler vergleichen' : 'Keine ungeklärten Gleichstände'],
          ...(c.archived ? [[false, 'Zuerst archivierte Tage wieder öffnen lassen']] : []),
        ].map(([ok, label]) => <li key={label} className={ok ? '' : 'notice'}>{ok ? '✓' : '!'} {label}</li>)}
      </ul>
      <form key={c.version} onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        if (window.confirm('Die gesamte Meisterschaft endgültig freigeben und die Ergebniseingabe sperren?'))
          command('/publish', { stage: 'final', version: c.version, reviewed: fields.has('reviewed'), reason: fields.get('reason') });
      }}>
        {!!c.ties.length && <>
          {c.ties.map((label, i) => <p key={i}>{label}</p>)}
          <label className="checkbox"><input type="checkbox" required name="reviewed" />Gleichstände geprüft und geteilte Plätze bestätigt</label>
          <div className="fields"><label>Begründung der Entscheidung<input required name="reason" maxLength={250} /></label></div>
        </>}
        <button className="button" disabled={!c.ready || publication !== 'preliminary'}>Meisterschaft endgültig freigeben</button>
      </form>
    </details>
  </section>;
}

function AwardTemplate({ demo, command }) {
  const [saved, setSaved] = useState(false);
  const template = demo.awardTemplate;
  return <details className="panel spaced print-controls">
    <summary>Urkunden für die Meisterschaft einrichten</summary>
    <form onChange={() => setSaved(false)} onSubmit={async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.currentTarget));
      setSaved(!!await command('/template', { ...data, places: Number(data.places) }));
    }}>
      <p>Für Einzel- und Mannschaftswertungen. Bei geteilten Plätzen erhalten alle auf diesem Platz eine Urkunde.</p>
      <div className="fields">
        <label>Bis einschließlich Platz (0 = keine)<input type="number" min="0" max="999" required name="places" defaultValue={template.places} /></label>
        <label>Vorlage<select name="style" defaultValue={template.style}>
          <option value="green">Turm · Grün und Gold</option><option value="blue">Turm · Blau und Gold</option>
        </select></label>
        {[['association', 'Verband'], ['left', 'Unterschrift links'], ['right', 'Unterschrift rechts']].map(([key, title]) =>
          <label key={key}>{title}<input required maxLength={70} name={key} defaultValue={template[key]} /></label>)}
      </div>
      <button className="button">Vorlage speichern</button>
      {saved && <p role="status">Vorlage gespeichert.</p>}
    </form>
  </details>;
}

export function Results({ demo, command }) {
  const [daily, setDaily] = useState(false);
  const [filter, setFilter] = useState(empty);
  const combined = !daily && !!demo.overall;
  const { session, config, resultPeriod: period } = demo;
  const stage = combined ? demo.overall.stage : demo.publication;
  const progress = combined ? demo.overall.progress : demo.progress;
  const tables = combined ? [...demo.combined, ...demo.overall.waiting] : [...demo.standings, ...(demo.waiting ?? [])];
  const entries = (g) => [...g.scores, ...g.pending];
  const search = filter.search.trim().toLowerCase();
  const visible = tables.filter((g) => ['kind', 'name', 'category'].every((key) => !filter[key] || filter[key] === g[key]))
    .map((g) => ({ ...g, scored: g.scores.length, entries: entries(g).filter((s) =>
      (!filter.mine || s.mine) && (!filter.club || clubs(s).includes(filter.club)) &&
      [s, ...(s.roster ?? [])].some((p) => p.name.toLowerCase().includes(search))) }))
    .filter((g) => g.entries.length);
  const choices = {
    name: tables.map((g) => g.name), category: tables.map((g) => g.category),
    club: tables.flatMap(entries).flatMap(clubs),
  };
  const update = (patch) => setFilter({ ...filter, ...patch });
  const title = demo.championships.find((c) => c.id === demo.series)?.name;
  const leadership = ['state', 'admin'].includes(session.role);
  if (!leadership && stage === 'internal') return <section className="panel"><h1>Noch keine Ergebnisse veröffentlicht</h1></section>;
  return <div className="print-panel leaderboard">
    <section className="panel spaced">
      <div className="eyebrow">{title}</div>
      <h1>{stages[stage]}</h1>
      <p>{combined ? demo.overall.days.map((d) => `${formatDate(d.date)} · ${d.title}`).join(' / ') :
        `${formatDate(config.event.date)} · ${config.event.title}`}</p>
      {stage === 'preliminary' && <p className="notice">Unter Vorbehalt · Ergebnisse und Platzierungen können sich noch ändern.</p>}
      {stage === 'internal' && <p className="notice">Nur für die Wettkampfleitung · enthält unveröffentlichte Ergebnisse.</p>}
      {daily && demo.overall && <p className="notice">Die Plätze beziehen sich nur auf diesen Tag. Für die Meisterschaft zählt die Gesamtwertung.</p>}
      {progress && <p><strong>{progress.scored} Ergebnisse · {progress.open} Starts offen</strong>
        {' · '}{progress.absent} nicht angetreten{progress.excluded > 0 && ` · ${progress.excluded} abgebrochen oder disqualifiziert`}</p>}
      {period?.correction && <p>Korrekturen bis einschließlich {formatDate(period.correction)}</p>}
      {period?.objection && <p>Einsprüche bis einschließlich {formatDate(period.objection)}</p>}
      {demo.refreshedAt && <small>Zuletzt aktualisiert: {new Date(demo.refreshedAt).toLocaleTimeString('de-DE')} Uhr</small>}
      <div className="import-form print-controls">
        {demo.overall && <button className="secondary" onClick={() => { setDaily(!daily); setFilter(empty); }}>
          {combined ? `Nur ${formatDate(config.event.date)} anzeigen` : 'Gesamte Meisterschaft anzeigen'}</button>}
        {tables.length > 0 && <button className="text-button" onClick={() => window.print()}>Ergebnisliste drucken</button>}
        {stage === 'final' && tables.some((g) => g.scores.length) &&
          <a href={download(demo, 'results')}>Gesamtergebnis (PDF)</a>}
      </div>
    </section>
    {leadership && stage !== 'final' && !demo.archived && <AwardTemplate demo={demo} command={command} />}
    {session.role === 'state' && <Publication demo={demo} command={command} />}
    <section className="panel spaced print-controls">
      <div className="config-nav">
        <button aria-pressed={filter.mine} onClick={() => setFilter({ ...empty, mine: !filter.mine })}>Meine Ergebnisse</button>
        {session.club && <button aria-pressed={filter.club === session.club} onClick={() => setFilter({ ...empty,
          club: filter.club === session.club ? '' : session.club })}>Meine Kameradschaft</button>}
        {['Einzel', 'Mannschaft'].map((kind) => <button key={kind} aria-pressed={filter.kind === kind}
          onClick={() => update({ kind: filter.kind === kind ? '' : kind })}>{kind === 'Einzel' ? 'Einzelwertung' : 'Mannschaftswertung'}</button>)}
      </div>
      <div className="fields">
        {[['name', 'Disziplin'], ['category', 'Klasse'], ['club', 'Verein']].map(([key, label]) =>
          <label key={key}>{label}<select value={filter[key]} onChange={(e) => update({ [key]: e.target.value })}>
            <option value="">Alle</option>
            {[...new Set([...choices[key], filter[key]].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de')).map((v) =>
              <option key={v}>{v}</option>)}
          </select></label>)}
        <label>Schütze suchen<input type="search" value={filter.search} onChange={(e) => update({ search: e.target.value })} /></label>
      </div>
      <button className="text-button" onClick={() => setFilter(empty)}>Alle Ergebnisse anzeigen</button>
      {stage === 'final' && (!daily || !demo.overall) && <div className="import-form">
        {visible.some((g) => g.entries.some((s) => s.rank)) &&
          <a href={download(demo, 'results', filter)}>Ergebnisliste der Auswahl (PDF)</a>}
        {(leadership || session.role === 'member') && visible.some((g) =>
          g.entries.some((s) => s.rank <= demo.awardTemplate.places && (leadership || s.mine))) &&
          <a className="button" href={download(demo, 'awards', filter)}>{leadership ? 'Urkunden der Auswahl' : 'Meine Urkunden'} (PDF)</a>}
      </div>}
      <p>Tippe auf ein Ergebnis, um die Serien oder die Mannschaft zu sehen.</p>
    </section>
    {!visible.length && <p role="status" className="panel">{filter.mine ? 'Für dich liegt in dieser Auswahl noch kein Ergebnis vor.' :
      tables.length ? 'Keine passenden Ergebnisse. Bitte die Auswahl prüfen.' : 'Noch keine Ergebnisse erfasst.'}</p>}
    {visible.map((g) => <Ranking key={g.key} group={g} final={stage === 'final'} />)}
  </div>;
}
