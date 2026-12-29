import React, { useEffect, useRef, useState } from 'react';
import { ChartColumn, ScanLine } from 'lucide-react';
import { SectionTitle } from './PortalUI';
import { formatTime } from './demo';
import { DeviceImport } from './DeviceImport';
import { complete, decisions, duplicateTargets, finished, formatRings, maxBlock, needsReason, programLabel, shotSeries, sum, validScore } from './scoring';

function status(row) {
  if (row.editing) return `In Bearbeitung: ${row.editing}`;
  if (row.absent) return 'Nicht angetreten';
  if (row.decision) return `${decisions[row.decision]}: ${row.note}`;
  if (complete(row)) return `${formatRings(sum(row.series), row.program)} Ringe`;
  if (row.shots?.length) return `${row.shots.length} Schüsse erfasst`;
  if (row.series?.length) return `${row.series.length} von ${row.program.blocks} Serien`;
  return row.handedOver ? 'Übergeben' : 'Offen';
}

function item(row) {
  return `${row.startNumber} · ${row.member.name} · ${row.discipline.name} · ${formatTime(row.slot.minutes)} · ${status(row)}`;
}

export function ScoreOverview({ rows, open }) {
  const missing = rows.filter((r) => !finished(r));
  const questions = rows.filter((r) => r.decision === 'review');
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.discipline.id)) groups.set(r.discipline.id, []);
    groups.get(r.discipline.id).push(r);
  }
  return <>
    <SectionTitle icon={ChartColumn}>Auswertung · {missing.length} von {rows.length} Starts offen</SectionTitle>
    {!!rows.length && <progress className="progress" value={rows.length - missing.length} max={rows.length} aria-label="Bearbeitete Starts" />}
    <div className="table-scroll entry-table"><table><thead><tr>
      {['Disziplin', 'Starts', 'Erfasst', 'Nicht angetreten', 'Abbruch / Disq.', 'Offen'].map((s) => <th key={s}>{s}</th>)}
    </tr></thead><tbody>{[...groups.values()].map((group) => <tr key={group[0].discipline.id}>
      <td><strong>{group[0].discipline.name}</strong></td><td data-label="Starts">{group.length}</td><td data-label="Erfasst">{group.filter(complete).length}</td>
      <td data-label="Nicht angetreten">{group.filter((r) => r.absent).length}</td><td data-label="Abbruch / Disq.">{group.filter((r) => r.decision && finished(r)).length}</td>
      <td data-label="Offen">{group.filter((r) => !finished(r)).length}</td>
    </tr>)}</tbody></table></div>
    {[[questions, 'Rückfragen'], [missing, 'Fehlende Ergebnisse']].map(([list, label]) => <details className="office-row" key={label}>
      <summary>{label} ({list.length})</summary>
      {list.map((row) => <div key={row.startNumber}>{open ?
        <button className="text-button" onClick={() => open(row)}>{item(row)}</button> : <p>{item(row)}</p>}</div>)}
    </details>)}
  </>;
}

async function reserve(eventId, id, action) {
  const response = await fetch(`/api/reserve?event=${encodeURIComponent(eventId)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: action === 'release',
    body: JSON.stringify({ ...id, action }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  // The workstation clock may differ from the server clock.
  return data.until && Date.now() + (data.until - data.serverTime);
}

const problem = (e) => e instanceof TypeError ? 'Keine Verbindung zum Server.' : e.message;

export function ScoreDesk({ demo, rows, command, offline }) {
  const [station, setStation] = useState(() => localStorage.getItem('scoreStation') || `PC ${Math.floor(Math.random() * 900 + 100)}`);
  const [card, setCard] = useState(null);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const scan = useRef(null);
  const pending = useRef(false);
  const timer = useRef(null);
  const locked = demo.archived || demo.publication === 'final';
  const find = (number) => rows.find((r) => r.startNumber === number);
  const text = query.trim().toLowerCase();
  const matches = text ? rows.filter((r) => [r.member.name, r.member.club, r.startNumber].some((v) => v?.toLowerCase().includes(text))) : [];

  async function open(row) {
    clearTimeout(timer.current);
    if (pending.current || card) return;
    setNotice('');
    setError('');
    if (!row) {
      setError('Keine freigegebene Karte mit dieser Nummer. Bitte Wettkampftag und Startnummer prüfen.');
      scan.current?.select();
      return;
    }
    if (locked) return setNotice(`${item(row)} · Wertung abgeschlossen.`);
    const id = { number: row.member.number, slotId: row.slot.id, startNumber: row.startNumber, revision: row.revision ?? 0,
      desk: crypto.getRandomValues(new Uint32Array(4)).join('-'), station };
    pending.current = true;
    try {
      const until = await reserve(demo.eventId, id, 'open');
      if (!scan.current) {
        await reserve(demo.eventId, id, 'release');
        return;
      }
      setCard({ row, id, until });
      setQuery('');
    } catch (e) {
      setError(problem(e));
      scan.current?.select();
    } finally { pending.current = false; }
  }

  useEffect(() => {
    if (!card && /^\d{6,}$/.test(text)) {
      timer.current = setTimeout(() => open(find(text)), 350);
      return () => clearTimeout(timer.current);
    }
  }, [query]);

  if (card) return <Editor card={card} rows={rows} eventId={demo.eventId} command={command} offline={offline}
    stale={locked || !find(card.id.startNumber) || (find(card.id.startNumber)?.revision ?? 0) !== card.id.revision}
    close={(message) => { setNotice(message); setError(''); setCard(null); }} />;

  return <>
    <section className="panel spaced">
      <SectionTitle icon={ScanLine}>Startkarte scannen</SectionTitle>
      <form onSubmit={(e) => { e.preventDefault(); open(find(text.padStart(6, '0'))); }}>
        <div className="fields"><label>Startnummer oder Name
          <input autoFocus data-scan ref={scan} className="score-number" autoComplete="off" placeholder="z. B. 000123"
            value={query} onFocus={(e) => e.target.select()} onChange={(e) => { setQuery(e.target.value); setError(''); setNotice(''); }} />
        </label><label>Arbeitsplatz<input maxLength={30} value={station} onFocus={(e) => e.target.select()} onChange={(e) => {
          setStation(e.target.value); localStorage.setItem('scoreStation', e.target.value);
        }} /></label></div>
        <button className="button" disabled={!/^\d+$/.test(text)}>Start öffnen</button>
      </form>
      {notice && <p role="status" className="notice">{notice}</p>}
      {error && <p role="alert" className="score-warning">{error}</p>}
      {!rows.length && <p>Für diesen Tag sind keine Starts freigegeben.</p>}
      {text && !matches.length && !error && <p>Kein Treffer für diesen Wettkampftag.</p>}
      {!text && !!demo.recentScores?.length && <h3>Meine letzten Auswertungen</h3>}
      {(text ? matches : demo.recentScores?.map(find).filter(Boolean) ?? []).map((r) =>
        <div key={r.startNumber}><button className="text-button" onClick={() => open(r)}>{item(r)}</button></div>)}
    </section>
    {!locked && <DeviceImport demo={demo} rows={rows} station={station} reserve={reserve} command={command} />}
    {!!rows.length && <section className="panel spaced"><ScoreOverview rows={rows} open={open} /></section>}
  </>;
}

function Editor({ card, rows, eventId, command, offline, stale, close }) {
  const { row, id } = card;
  const p = row.program;
  const [until, setUntil] = useState(card.until);
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [single, setSingle] = useState(!!row.shots);
  const [values, setValues] = useState(() => (row.shots ?? row.series ?? []).map((n) => formatRings(n, p)));
  const [targets, setTargets] = useState(row.targets ?? '');
  const [verified, setVerified] = useState('');
  const [checked, setChecked] = useState(!!row.checked);
  const [outcome, setOutcome] = useState(row.absent ? 'absent' : row.decision ?? '');
  const [note, setNote] = useState(row.note ?? '');
  const [reason, setReason] = useState('');
  const [cardVersion, setCardVersion] = useState('');
  const dirty = useRef(false);
  const activity = useRef(false);
  const released = useRef(false);
  const form = useRef(null);
  const save = useRef(null);
  const count = p.blocks * (single ? p.size : 1);
  const limit = single ? { ...p, size: 1 } : p;
  const numbers = values.map((v) => !v ? null : /^\d{1,3}([.,]\d)?$/.test(v) ? Number(v.replace(',', '.')) : NaN);
  const scores = numbers.filter((v) => v !== null);
  const gap = numbers.slice(0, scores.length).includes(null);
  const invalid = scores.some((n) => !validScore(n, limit));
  const series = single ? shotSeries(scores, p) : scores;
  const absent = outcome === 'absent';
  const decision = absent ? '' : outcome;
  const duplicate = !absent && duplicateTargets(rows, row, targets);
  const duplicateKey = duplicate && `${duplicate.startNumber}:${duplicate.targets}`;
  const correction = needsReason(row, series, single ? scores : undefined, targets);
  const partial = !outcome && scores.length < count;
  const blocked = stale || !until || busy || invalid || gap || (scores.length > 0 && (!checked || absent)) ||
    (duplicate && verified !== duplicateKey && decision !== 'review') || (decision && !note.trim()) || (correction && !reason.trim()) ||
    (!outcome && !scores.length) || (!absent && row.cardVersion > 1 && Number(cardVersion) !== row.cardVersion);

  async function hold(action) {
    try {
      setUntil(await reserve(eventId, id, action));
      setWarning('');
    } catch (e) {
      setWarning(problem(e));
      if (!(e instanceof TypeError)) setUntil(0);
    }
  }
  useEffect(() => {
    const timer = setInterval(() => {
      if (!until || busy || stale) return;
      if (Date.now() >= until) setUntil(0);
      else if (activity.current) {
        activity.current = false;
        hold('renew');
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [until, busy, stale]);
  useEffect(() => {
    const leave = (e) => { if (dirty.current) { e.preventDefault(); e.returnValue = true; } };
    window.addEventListener('beforeunload', leave);
    return () => {
      window.removeEventListener('beforeunload', leave);
      if (!released.current) reserve(eventId, id, 'release').catch(() => {});
    };
  }, []);

  function focusScore(index = 0) {
    const input = form.current.querySelectorAll('[data-score]')[index];
    if (input) { input.focus(); input.select(); }
    else save.current?.focus();
  }
  async function submit(e) {
    e.preventDefault();
    if (blocked) return;
    setBusy(true);
    const result = await command('/result', { ...id, present: !absent && (checked || !!row.present), checked: !absent && checked,
      absent, series, shots: single ? scores : undefined, targets, targetsVerified: !!duplicate && verified === duplicateKey,
      decision, note, reason, cardVersion: Number(cardVersion) });
    if (result) {
      released.current = true;
      close(`Start ${id.startNumber} gespeichert · ${absent ? 'Nicht angetreten' : decisions[decision] ||
        (partial ? 'Zwischenstand' : `${formatRings(sum(series), p)} Ringe`)}. Nächste Karte scannen.`);
    } else {
      setPending(true);
      setBusy(false);
      if (Date.now() >= until) setUntil(0);
    }
  }
  return <section className="panel spaced">
    <h2>{id.startNumber} · {row.member.name} · {row.discipline.name}</h2>
    <p>{row.member.club} · {row.category} {row.team} · Stand {row.lane} · {formatTime(row.slot.minutes)} Uhr · {id.station}</p>
    <p>{programLabel(p)} · {p.version}{row.handedOver && ` · Übergeben um ${new Date(row.handedOver).toLocaleTimeString('de-DE')}`}</p>
    {finished(row) && <p className="notice">Bereits ausgewertet: {status({ ...row, editing: null })}. Änderungen bitte begründen.</p>}
    {row.note && <p className="notice">{decisions[row.decision]}: {row.note}</p>}
    <form ref={form} onSubmit={submit} onChange={() => { dirty.current = true; }}
      onKeyDown={() => { activity.current = true; }} onPointerDown={() => { activity.current = true; }}>
      <fieldset disabled={busy} className="score-entry">
        <div className="fields">
          {!absent && row.cardVersion > 1 && <label>Kartenversion vom Papier (aktuell: {row.cardVersion})
            <input inputMode="numeric" value={cardVersion} onChange={(e) => setCardVersion(e.target.value)} />
          </label>}
          <label>Scheibennummern<input maxLength={120} value={targets} autoFocus={checked && !targets && !absent}
            onChange={(e) => { setTargets(e.target.value); setVerified(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); focusScore(); } }} /></label>
          <label>Wertung<select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="">Ringe erfassen</option><option value="absent">Nicht angetreten</option>
            {Object.entries(decisions).map(([v, label]) => <option value={v} key={v}>{label}</option>)}
          </select></label>
        </div>
        {duplicate && <label className="checkbox notice"><input type="checkbox" checked={verified === duplicateKey} onChange={(e) => setVerified(e.target.checked ? duplicateKey : '')} />
          Scheibe auch bei Start {duplicate.startNumber}. Ich habe beide Karten geprüft.</label>}
        {!absent && (checked ? <p>Anwesend · Waffe geprüft</p> :
          <button type="button" className="secondary" autoFocus onClick={() => {
            dirty.current = true; setChecked(true);
            if (targets) focusScore(); else form.current.querySelector('input').focus();
          }}>Anwesenheit und Kontrollstempel auf der Startkarte bestätigen</button>)}
        {checked && !absent && !row.checked && <button type="button" className="text-button" onClick={() => setChecked(false)}>Bestätigung zurücknehmen</button>}
        <div className="import-form">
          <button type="button" className="text-button" onClick={() => {
            if (scores.length && !window.confirm('Bisherige Ringangaben im Formular löschen und Eingabeart wechseln?')) return;
            dirty.current = true; setSingle(!single); setValues([]);
          }}>{single ? 'Serien eingeben' : 'Einzelschüsse eingeben'}</button>
          <span>Je {single ? 'Schuss' : 'Serie'} höchstens {formatRings(maxBlock(limit), p)} · Weiter mit Enter</span>
        </div>
        <div className="score-grid">
          {Array.from({ length: count }, (_, i) => <label key={i}>{i + 1}. {single ? 'Schuss' : 'Serie'}
            <input data-score autoFocus={i === 0 && checked && !!targets && !absent} inputMode={p.mode === 'whole' ? 'numeric' : 'decimal'}
              aria-invalid={numbers[i] != null && !validScore(numbers[i], limit)} value={values[i] ?? ''} onFocus={(e) => e.target.select()}
              onChange={(e) => setValues(Array.from({ length: count }, (_, j) => i === j ? e.target.value.replace('.', ',') : values[j] ?? ''))}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (validScore(numbers[i], limit)) focusScore(i + 1);
              }} />
          </label>)}
        </div>
        {single && !gap && !invalid && <p>Serien: {series.map((n) => formatRings(n, p)).join(' · ') || 'noch keine vollständig'}</p>}
        <p className="score-total">Summe: {invalid || gap ? '–' : formatRings(sum(scores), p)} von {formatRings(sum(Array(p.blocks).fill(maxBlock(p))), p)} Ringen</p>
        {!absent && !invalid && !gap && scores.length === p.blocks && <p>Bitte vor dem Speichern die Summe mit „Gesamt“ auf der Startkarte vergleichen.</p>}
        {invalid && <p role="alert">Bitte Ringwerte und Dezimalstellen prüfen.</p>}
        {gap && <p role="alert">Bitte der Reihe nach eintragen. Für einen Fehlschuss 0 eingeben.</p>}
        {absent && !!scores.length && <p role="alert">Bei Nichtantritt bitte alle Ringe entfernen.</p>}
        {partial && <p>Unvollständig · Zwischenstände zählen noch nicht für die Rangliste.</p>}
        <div className="fields">
          {decision && <label>Rückfrage oder Begründung<input maxLength={250} value={note} onChange={(e) => setNote(e.target.value)} /></label>}
          {correction && <label>Grund der Korrektur<input maxLength={250} value={reason} onChange={(e) => setReason(e.target.value)} /></label>}
        </div>
        {stale ? <p role="alert">Start inzwischen geändert oder abgeschlossen. Deine Eingaben bleiben bis zum Schließen sichtbar.
          {' '}Aktueller Stand: {rows.filter((r) => r.startNumber === id.startNumber).map(status).join() || 'nicht mehr verfügbar'}.</p> :
          (!until || warning) && <p role="alert">{warning || 'Reservierung abgelaufen.'} <button type="button" className="secondary" onClick={() => hold('open')}>Erneut reservieren</button></p>}
        {(pending || offline) && <p role="alert">Speicherung nicht bestätigt. Eingaben bleiben in diesem Formular. Bitte Verbindung und aktuellen Stand prüfen.</p>}
        <div className="panel-actions">
          <button type="button" className="text-button" onClick={() => {
            if (!dirty.current || window.confirm('Eingaben verwerfen und Karte schließen?')) close('');
          }}>Abbrechen</button>
          {!outcome && <button type="button" className="secondary" onClick={() => {
            dirty.current = true; setOutcome('review');
          }}>Zur Prüfung zurückstellen</button>}
          <button ref={save} className="button" disabled={!!blocked}>{partial ? 'Zwischenstand speichern' : 'Speichern und nächste Karte'}</button>
        </div>
      </fieldset>
    </form>
  </section>;
}
