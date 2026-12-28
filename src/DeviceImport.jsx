import React, { useState } from 'react';
import { checkDevice, deviceFile, deviceHeader, deviceTypes } from './device';
import { formatRings } from './scoring';
import { formatTime } from './demo';

function DeviceList({ command, select }) {
  return <details className="office-row">
    <summary>Gerät hinzufügen</summary>
    <form onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const result = await command('/device', Object.fromEntries(new FormData(form)));
      if (result) {
        select?.(result.devices.at(-1).id);
        form.reset();
        form.parentElement.open = false;
      }
    }}>
      <div className="fields">
        <label>Geräteart<select name="type">{deviceTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
        {Object.entries({ label: 'Bezeichnung und Ort', model: 'Hersteller und Modell', software: 'Software und Version',
          connection: 'Schnittstelle oder Exportformat' }).map(([name, label]) =>
          <label key={name}>{label}<input name={name} required maxLength={100} /></label>)}
      </div>
      <button className="secondary">Gerät speichern</button>
    </form>
  </details>;
}

export function DeviceSettings({ demo, command }) {
  return <section className="panel">
    <p>Die Geräteliste gilt für alle Meisterschaften. Ergebnisse werden am Wettkampftag in der Auswertung eingelesen.</p>
    {demo.devices.length ? <ul>
      {demo.devices.map(({ id, type, label, model, software, connection }) =>
        <li key={id}><strong>{label}</strong> · {type} · {model} · {software} · {connection}</li>)}
    </ul> : <p>Noch keine Geräte eingetragen.</p>}
    {demo.archived ? <p>Zum Eintragen eines neuen Geräts einen aktiven Wettkampftag auswählen.</p> : <DeviceList command={command} />}
  </section>;
}

function Preview({ item, starts, used, date, save, busy }) {
  const [number, setNumber] = useState('');
  const { record, duplicate } = item;
  const row = starts.get(record.start || number.padStart(6, '0'));
  const result = checkDevice(record, row, date, used);
  const issue = duplicate ? 'Ergebnis-ID oder Startnummer mehrfach in der Datei. Bitte Datei prüfen.' :
    result.error || (row.editing && `In Bearbeitung: ${row.editing}`);
  return <div className="office-row">
    <strong>{record.id} · {record.discipline} · {record.total ?? '–'} Ringe</strong>
    {!record.start && !duplicate && !used.has(record.id) && <label className="import-form">Startnummer von der Karte
      <input inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value.trim())} /></label>}
    {row ? <p>{row.startNumber} · {row.reg.identity?.name ?? row.member.name} · {row.discipline.name} · Stand {row.lane} · {formatTime(row.slot.minutes)} Uhr</p>
      : record.start && <p>Start {record.start}</p>}
    {issue ? <p>{issue}</p> : <>
      <p>Serien: {result.series.map((n) => formatRings(n, row.program)).join(' · ')}</p>
      {result.shots && <details><summary>Einzelschüsse anzeigen</summary>{result.shots.map((n) => formatRings(n, row.program)).join(' · ')}</details>}
      <button className="button" disabled={busy} onClick={() => save(record, row, result)}>Start {row.startNumber} übernehmen</button>
    </>}
  </div>;
}

export function DeviceImport({ demo, rows, station, reserve, command }) {
  const { devices, eventId, config } = demo;
  const [source, setSource] = useState('');
  const [items, setItems] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const device = devices.find((d) => d.id === source);
  const starts = new Map(rows.map((r) => [r.startNumber, r]));
  const used = new Map(rows.filter((r) => r.deviceResult).map((r) => [r.deviceResult.id, r.startNumber]));
  const template = [deviceHeader, ...rows.filter((r) => !r.absent && !r.decision && !r.scoringStarted && !r.series?.length)
    .map((r) => `;${config.event.date};${r.startNumber};${r.discipline.id};${r.lane};${r.program.mode === 'whole' ? 'Ganz' : 'Zehntel'};Serien;;`)].join('\r\n');

  function select(id) {
    setSource(id);
    setItems([]);
    setMessage('');
  }

  async function read(file) {
    setItems([]);
    setMessage('');
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 2000000) throw new Error('Die Datei darf höchstens 2 MB groß sein.');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      setItems(deviceFile(text));
    } catch (e) {
      setMessage(e instanceof TypeError ? 'Bitte die Datei als UTF-8 speichern.' : e.message);
    } finally { setBusy(false); }
  }

  async function save(record, row, result) {
    let cardVersion;
    if (row.cardVersion > 1) {
      const readVersion = window.prompt(`Start ${row.startNumber} wurde umgeplant. Welche Kartenversion steht auf deiner Startkarte?`);
      if (readVersion === null) return;
      cardVersion = Number(readVersion);
      if (cardVersion !== row.cardVersion) return setMessage(`Bitte die aktuelle Startkarte (Version ${row.cardVersion}) verwenden.`);
    }
    if (!window.confirm(`${device.label} · ${record.id}\n${row.startNumber} · ${row.reg.identity?.name ?? row.member.name} · ${record.total} Ringe\nStartkarte, Anwesenheit und Kontrollstempel geprüft? Ergebnis jetzt speichern?`)) return;
    const id = { number: row.member.number, slotId: row.slot.id, startNumber: row.startNumber, revision: row.revision ?? 0,
      desk: crypto.getRandomValues(new Uint32Array(4)).join('-'), station };
    setBusy(true);
    setMessage('');
    try {
      await reserve(eventId, id, 'open');
      const saved = await command('/result', { ...id, ...result, present: true, checked: true, absent: false, cardVersion,
        targets: row.targets ?? '', device: { source, record, verified: true } });
      if (saved) setMessage(`Start ${row.startNumber} gespeichert.`);
      else {
        await reserve(eventId, id, 'release');
        setMessage('Bitte Meldung oben prüfen und den aktuellen Stand vergleichen.');
      }
    } catch (e) {
      setMessage(e instanceof TypeError ? 'Keine Verbindung. Bitte nach dem Verbinden den Stand prüfen.' : e.message);
    } finally { setBusy(false); }
  }

  return <details className="panel spaced device-import">
    <summary>Ergebnisse aus einer Gerätedatei übernehmen</summary>
    {demo.session.role === 'admin' && !busy && <DeviceList command={command} select={select} />}
    {!devices.length ? <p>Die Verwaltung muss zuerst ein Gerät im Wettkampfbüro unter „Kontrolle & Ringe“ eintragen.</p> :
      <label className="import-form">Gerät auswählen
        <select value={source} disabled={busy} onChange={(e) => select(e.target.value)}>
          <option value="">Bitte wählen</option>
          {devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
      </label>}
    {device && <p>{device.type} · {device.model} · {device.software} · {device.connection}</p>}
    <p>Portalformat CSV · <a download="Ergebnisse.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(template + '\r\n')}`}>Vorlage für offene Starts herunterladen</a></p>
    <p>Beispiel für zwei Serien: Werte „90 94“, Gesamt „184“. Eine eigene Ergebnis-ID je Zeile verwenden.</p>
    {device && <label className="import-form">CSV-Datei auswählen
      <input key={source} type="file" accept=".csv,.tsv,.txt" disabled={busy} onChange={(e) => read(e.target.files[0])} /></label>}
    {message && <p className="notice" role="status">{message}</p>}
    {device && !!items.length && <>
      <h3>Vorschau · {items.length} Einträge</h3>
      <p>Bitte die Angaben mit der Startkarte vergleichen. Erst nach Bestätigung wird der einzelne Start gespeichert.</p>
      {items.map((item, index) => <Preview key={index} item={item} starts={starts} used={used}
        date={config.event.date} busy={busy} save={save} />)}
    </>}
  </details>;
}
