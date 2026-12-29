import React, { useState } from 'react';
import { formatDate, formatTime, outageMatches, parseTime, rangeKey, resolveEntry, startOutage } from './demo';

export function outageTitle(outage) {
  if (!outage.range) return 'Wettkampftag abgesagt';
  const place = `${outage.range} · ${outage.lane == null ? 'alle Stände' : `Stand ${outage.lane}`}`;
  return `${place} · ${formatTime(outage.start)} bis ${outage.end === 1440 ? '24:00' : formatTime(outage.end)} Uhr`;
}

export function PlanNotices({ demo, entries = [] }) {
  const cancelled = demo.outages?.find((outage) => !outage.range);
  const affected = entries.filter((entry) => startOutage(entry, demo));
  const moved = entries.filter((entry) => entry.cardVersion > 1 && !startOutage(entry, demo));
  return <>
    {cancelled && <p className="notice"><strong>Wettkampftag am {formatDate(demo.config.event.date)} {demo.cancelled ? 'endgültig abgesagt' : 'gesperrt'}:</strong> {demo.cancelled?.reason ?? cancelled.reason}</p>}
    {demo.cancelled && !!affected.length && <p className="notice">Die Starts dieses Tages entfallen. Etwaige Gutschriften stehen bei der ursprünglichen Rechnung.</p>}
    {!demo.cancelled && affected.map((entry) => <p key={entry.startNumber} className="notice">
      <strong>Start {entry.startNumber} · {resolveEntry(entry, demo.config).discipline.name}: Ersatz offen.</strong>
      {' '}Die Meldung bleibt erhalten. Bitte die bisherige Startkarte nicht verwenden.
      {!cancelled && ` Grund: ${startOutage(entry, demo).reason}`}
    </p>)}
    {!!moved.length && <p className="notice">
      Neue Einteilung für {moved.map(({ startNumber }) => `Start ${startNumber}`).join(', ')}.
      Bitte ältere Startkarten ersetzen.
    </p>}
  </>;
}

function Replacement({ demo, row, command }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function search() {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const response = await fetch(`/api/replacement?event=${encodeURIComponent(demo.eventId)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startNumber: row.startNumber }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setResult(data);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setLoading(false);
    }
  }
  return <>
    <button type="button" className="secondary" disabled={loading} onClick={search}>Freie Ersatzplätze suchen</button>
    {error && <p className="notice" role="alert">{error}</p>}
    {result && !result.options.length && <p role="status">Kein passender Ersatzplatz an den Terminen dieser Meisterschaft.</p>}
    {!!result?.options.length && <ul>
      {result.options.map(({ minutes, nextSlot, lane, targetEvent, targetVersion, date, place }) => <li key={`${targetEvent}:${nextSlot}:${lane}`}>
        <button type="button" className="text-button" onClick={async () => {
          if (!window.confirm(`Start ${row.startNumber} nach ${place} am ${formatDate(date)} um ${formatTime(minutes)} Uhr auf Stand ${lane} verschieben?`)) return;
          const saved = await command('/move', { number: row.member.number, startNumber: row.startNumber, slotId: row.slot.id,
            revision: result.revision, nextSlot, lane, targetEvent, targetVersion });
          if (!saved) setResult(null);
        }}>{formatDate(date)} · {place} · {formatTime(minutes)} Uhr · Stand {lane} übernehmen</button>
      </li>)}
    </ul>}
  </>;
}

export function WaitingList({ demo, command }) {
  const [offer, setOffer] = useState(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  async function find(wish) {
    setOffer(null);
    setNotice('');
    setLoading(true);
    try {
      const response = await fetch(`/api/waitlist/options?event=${encodeURIComponent(demo.eventId)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: wish.id }),
      });
      const { error, option } = await response.json();
      if (!response.ok) throw new Error(error);
      if (option) setOffer({ id: wish.id, ...option });
      else setNotice('Für diesen Eintrag ist derzeit kein passender Platz buchbar.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setLoading(false);
    }
  }
  return <details className="panel spaced">
    <summary><strong>Warteliste</strong> · {demo.waitlist?.length ?? 0}</summary>
    <p>Vergabe je Disziplin in der Reihenfolge der Vormerkungen. Zugeteilte Plätze gehen in die Vereinsprüfung.</p>
    {notice && <p role="status">{notice}</p>}
    {demo.waitlist?.map((wish) => <div key={wish.id} className="office-row">
      <strong>{wish.position}. · {demo.config.disciplines.find(({ id }) => id === wish.discipline)?.name} · {wish.name}</strong>
      <div className="import-form">
        {wish.position === 1 && <button className="secondary" disabled={loading} onClick={() => find(wish)}>Freien Platz prüfen</button>}
        {offer?.id === wish.id && <button className="button" onClick={async () => {
          await command('/waitlist', { ...offer, action: 'assign' });
          setOffer(null);
        }}>{formatTime(offer.minutes)} Uhr · Stand {offer.lane} zuteilen</button>}
        <button className="text-button" onClick={async () => {
          const reason = window.prompt('Warum wird die Vormerkung geschlossen?');
          if (reason?.trim() && await command('/waitlist', { id: wish.id, action: 'remove', reason })) setOffer(null);
        }}>Vormerkung schließen</button>
      </div>
    </div>)}
  </details>;
}

export default function StandPlanning({ demo, rows, command }) {
  const [scope, setScope] = useState('range');
  const [range, setRange] = useState(demo.config.disciplines[0]?.range ?? '');
  const [preview, setPreview] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const { outages } = demo;
  const ranges = [...new Map(demo.config.disciplines.map((d) => [rangeKey(d.range), d.range])).values()];
  const lanes = [...new Set(demo.config.disciplines.filter((d) => rangeKey(d.range) === rangeKey(range)).flatMap((d) =>
    Array.from({ length: d.capacity }, (_, i) => (d.firstLane ?? 1) + i)))].sort((a, b) => a - b);
  const pending = demo.cancelled ? [] : rows.filter((row) => row.reg.status !== 'draft' && startOutage(row, demo));
  const cancelled = outages.some((outage) => !outage.range);
  const locked = demo.cancelled || demo.archived || demo.events.some((day) => day.series === demo.series && day.publication === 'final');
  function showPreview(outage, final = false) {
    setNotice('');
    setReason('');
    setPreview({ outage, final, affected: rows.filter((row) => row.reg.status !== 'draft' && outageMatches(outage, row)) });
  }
  const { outage: previewOutage, affected, final } = preview ?? {};
  return <details className="panel spaced" open={preview || pending.length || notice ? true : undefined}>
    <summary><strong>Stand- oder Tagesausfall</strong>{pending.length > 0 && ` · ${pending.length} Starts ohne Ersatz`}</summary>
    {outages.map((outage) => <div key={outage.id} className="office-row">
      <strong>{demo.cancelled && !outage.range ? 'Wettkampftag endgültig abgesagt' : outageTitle(outage)}</strong><span>{demo.cancelled && !outage.range ? demo.cancelled.reason : outage.reason}</span>
      {!locked && !preview && <button type="button" className="text-button" onClick={() => showPreview(outage)}>Sperrung aufheben</button>}
      {!locked && !preview && !outage.range && demo.publication === 'internal' &&
        <button type="button" className="secondary" onClick={() => showPreview(outage, true)}>Endgültige Absage vorbereiten</button>}
    </div>)}
    {!locked && !preview && !cancelled && <form onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setNotice('');
      if (scope === 'day') return showPreview({ scope });
      const start = parseTime(data.get('start'));
      const end = data.get('end') ? parseTime(data.get('end')) : 1440;
      if (start >= end) return setNotice('Das Ausfallende muss nach dem Beginn liegen.');
      showPreview({ scope, range, lane: data.get('lane') ? Number(data.get('lane')) : null, start, end });
    }}>
      <div className="fields">
        <label>Was fällt aus?<select value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="range">Ein Stand oder Standbereich</option><option value="day">Der ganze Wettkampftag</option>
        </select></label>
        {scope === 'range' && <>
          <label>Standbereich<select value={range} onChange={(event) => setRange(event.target.value)}>
            {ranges.map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label>Standnummer<select key={range} name="lane"><option value="">Alle Stände im Bereich</option>
            {lanes.map((lane) => <option key={lane}>{lane}</option>)}
          </select></label>
          <label>Beginn<input name="start" type="time" defaultValue="00:00" required /></label>
          <label>Ende (leer: Tagesende)<input name="end" type="time" /></label>
        </>}
      </div>
      <button type="submit" className="secondary">Betroffene Starts prüfen</button>
    </form>}
    {preview && <form onSubmit={async (event) => {
      event.preventDefault();
      setSaving(true);
      const saved = await command(final ? '/cancel-day' : '/outage', {
        ...previewOutage, reason, affected: affected.map((row) => `${row.startNumber}:${row.revision ?? 0}`),
      });
      setSaving(false);
      if (saved) {
        setNotice(final ? 'Tag endgültig abgesagt. Gutschriften wurden bei den ursprünglichen Rechnungen erfasst.' :
          previewOutage.id ? 'Sperrung aufgehoben.' : 'Ausfall gespeichert. Die betroffenen Meldungen bleiben erhalten.');
        setPreview(null);
        setReason('');
      }
    }}>
      <h3>{final ? 'Wettkampftag endgültig absagen' : previewOutage.id ? 'Sperrung aufheben' : 'Ausfall prüfen'}</h3>
      <p>{affected.length} betroffene Starts. {final
        ? 'Diese Starts entfallen endgültig. Das Portal erstellt Gutschriften. Die Kasse erfasst ausgeführte Rückzahlungen.'
        : 'Die Meldungen bleiben bestehen.'}</p>
      {!!affected.length && <ul>{affected.map((row) => <li key={row.startNumber}>
        Nr. {row.startNumber} · {row.member.name} · {row.discipline.name} · {formatTime(row.slot.minutes)} Uhr · Stand {row.lane}
      </li>)}</ul>}
      <label>{final ? 'Grund für die endgültige Absage' : previewOutage.id ? 'Grund für die Aufhebung' : 'Grund für den Ausfall (für Betroffene sichtbar)'}
        <input required maxLength={250} value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <div className="panel-actions">
        <button type="button" className="secondary" disabled={saving} onClick={() => { setPreview(null); setReason(''); }}>Zurück</button>
        <button type="submit" className="button" disabled={saving}>{final ? 'Tag endgültig absagen' : previewOutage.id ? 'Sperrung aufheben' : 'Ausfall speichern'}</button>
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {!!pending.length && <section>
      <h3>Starts ohne Ersatz</h3>
      {cancelled && <p>Für diesen Tag kann nur an anderen Terminen Ersatz gefunden werden.</p>}
      {demo.publication !== 'internal' && <p>Bitte die Ergebnisliste zuerst wieder auf intern stellen.</p>}
      {pending.map((row) => <div className="office-row" key={row.startNumber}>
        <strong>Nr. {row.startNumber} · {row.member.name}</strong>
        <span>{row.discipline.name} · {formatTime(row.slot.minutes)} Uhr · Stand {row.lane}</span>
        {!locked && demo.publication === 'internal' && <Replacement key={row.revision ?? 0} demo={demo} row={row} command={command} />}
      </div>)}
    </section>}
  </details>;
}
