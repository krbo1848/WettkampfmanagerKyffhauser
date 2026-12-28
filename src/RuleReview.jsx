import React, { useState } from 'react';
import { classAgeLabel, formatFee, formatTime } from './demo';
import { programFor, programLabel } from './scoring';

export function RuleNotes({ demo, entries }) {
  const notes = demo.ruleNotes?.filter((note) => !entries || entries.some((e) =>
    demo.config.slots.find((slot) => slot.id === e.slotId)?.disciplineId === note.id));
  if (!notes?.length) return null;
  return <section className="notice">
    <strong>Nachträge zur Ausschreibung · {demo.config.event.title}</strong>
    {notes.map((note) => <p key={note.version}>{note.name} · {new Date(note.at).toLocaleDateString('de-DE')}: {note.text}
      <br />Beschluss: {note.source}{note.affected && ` · Betroffene Starts: ${note.affected.join(', ')}`}</p>)}
  </section>;
}

export function RuleAmendment({ demo, command }) {
  const [id, select] = useState('');
  const affected = demo.ruleStarts?.filter((s) => s.id === id).map((s) => s.number) ?? [];
  if (!demo.ruleStarts?.length || demo.archived || demo.ruleStarts.some((s) => s.status === 'released')) return null;
  return <details>
    <summary>Nachtrag für bereits gemeldete Starts</summary>
    <form onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (!window.confirm(`Nachtrag für ${affected.length} Starts veröffentlichen und erneute Vereinsprüfung anfordern?`)) return;
      if (await command('/rule-note', { id, affected, configVersion: demo.configVersion, ...Object.fromEntries(new FormData(form)) })) {
        form.reset();
        select('');
      }
    }}>
      <p>Für ergänzende Hinweise, etwa einen zusätzlichen Nachweis. Eingereichte Meldungen gehen erneut zum Verein. Reservierungen bleiben bestehen. Klasse, Programm und Preis werden nicht umgeschrieben.</p>
      <label>Disziplin<select required value={id} onChange={(e) => select(e.target.value)}>
        <option value="">Bitte auswählen</option>
        {demo.config.disciplines.filter((d) => demo.ruleStarts.some((s) => s.id === d.id)).map((d) =>
          <option value={d.id} key={d.id}>{d.name}</option>)}
      </select></label>
      {id && <p>Betroffene Startnummern einschließlich Entwürfen: {affected.join(', ')}</p>}
      <label>Öffentlicher Hinweis<textarea name="text" required maxLength={250} /></label>
      <label>Öffentliche Fundstelle und zuständige Stelle<input name="source" required maxLength={250} /></label>
      <button className="button">Nachtrag veröffentlichen</button>
    </form>
  </details>;
}

export function ReviewRecord({ review }) {
  if (!review) return null;
  return <details className="office-row">
    <summary>{review.title} · geprüft am {new Date(review.at).toLocaleString('de-DE')}</summary>
    <p>{review.source}</p>
    <p>{review.authority} · erfasst durch {review.actor}</p>
    {review.change && <p>Änderung: {review.change}</p>}
    {review.deadlines.map((text) => <p key={text}>{text}</p>)}
    {review.deadlineDecision && <p>Fristen: {review.deadlineDecision}</p>}
    {review.disciplines.map((item) => <div key={item.id}>
      <strong>{item.name} · {item.reference ?? 'Eigene Ausschreibung'} · {item.blocked ? 'zurückgestellt' : 'freigegeben'}</strong>
      {item.issues.map((issue) => <p key={issue}>{issue}</p>)}
      {item.reason && <p>{item.reason} {item.actor && `· nachträglich erfasst durch ${item.actor} am ${new Date(item.at).toLocaleString('de-DE')}`}</p>}
    </div>)}
  </details>;
}

export function DisciplineDecision({ item, locked, value, change }) {
  const selected = value.decisions?.[item.id] ?? {};
  const update = (patch) => change({ ...value, decisions: { ...value.decisions, [item.id]: { ...selected, ...patch } } });
  return <>
    {!!item.issues.length && <ul className="notice">{item.issues.map((text) => <li key={text}>{text}</li>)}</ul>}
    {!locked && <>
      <label className="checkbox"><input type="checkbox" checked={!!selected.blocked} onChange={(e) => update({ blocked: e.target.checked })} />
        Zurückstellen – vorerst keine Anmeldungen für {item.name}</label>
      {!!item.issues.length && !selected.blocked && <label>Entscheidung und Fundstelle für {item.name}
        <input maxLength={250} value={selected.reason ?? ''} onChange={(e) => update({ reason: e.target.value })} />
      </label>}
    </>}
  </>;
}

export function RuleReview({ report, config, previous, locked, value, change }) {
  const field = (key, label) => <label>{label}
    <input maxLength={250} value={value[key] ?? ''} onChange={(e) => change({ ...value, [key]: e.target.value })} />
  </label>;
  const pending = report.disciplines.filter((item) => {
    const decision = value.decisions?.[item.id];
    return item.issues.length && !decision?.blocked && !decision?.reason?.trim();
  }).length;
  return <>
    <h3>Regelprüfung · {report.title}</h3>
    <p>{report.source ?? 'Keine hinterlegte Jahresvorlage. Bitte die aktuelle Ausschreibung je Disziplin angeben.'}</p>
    <p>Je Klasse gelten das Alter im Wettkampfjahr oder die festgelegten Geburtsjahrgänge. Ein Mindestalter am Starttag wird zusätzlich geprüft. Angaben mit „Vorlage“ dienen dem Vergleich.</p>
    {report.source && <p>Teilnahme am Vorwettkampf gesondert prüfen. Ein fehlendes Ringlimit ist kein Teilnahmenachweis.</p>}
    {report.deadlines.map((text) => <p className="notice" key={text}>{text}</p>)}
    {!locked && !!report.deadlines.length && field('deadlineDecision', 'Welche Fristen wurden vereinbart? Entscheidung und Fundstelle')}
    <h3>Disziplinen {pending > 0 && !locked && <small>· {pending} {pending === 1 ? 'offene Entscheidung' : 'offene Entscheidungen'}</small>}</h3>
    {report.disciplines.map((item, index) => {
      const d = config.disciplines[index];
      const decision = value.decisions?.[item.id];
      let status = 'Keine Hinweise';
      if (locked && report.at) status = item.blocked ? 'Zurückgestellt' : 'Freigegeben';
      else if (decision?.blocked) status = 'Zurückgestellt';
      else if (item.issues.length) status = decision?.reason?.trim() ? 'Entscheidung erfasst' : 'Entscheidung offen';
      const times = config.slots.filter(({ disciplineId }) => disciplineId === d.id).map(({ minutes }) => formatTime(minutes)).sort();
      return <details key={d.id} name="discipline-review" className="discipline-review" data-discipline-review={d.id}>
        <summary><strong>{d.name}</strong><small>{formatFee(d.fee)} · {status}</small></summary>
        <div className="discipline-review-body">
          <p>{item.reference ?? 'Eigene Ausschreibung'} · {programLabel(d.program)} · {d.program.version}</p>
          <p>{d.range} · Stand {d.firstLane ?? 1} bis {(d.firstLane ?? 1) + d.capacity - 1} · {d.duration} Minuten</p>
          <p>Starts: {times.join(', ')} Uhr</p>
        <details><summary>{d.classes.length} Klassen, Nachweise und Bedingungen</summary>
          {d.classes.map((c) => {
            const ref = item.conditions.find((r) => r.name === c.name);
            return <p key={c.name}><strong>{c.name}</strong> · {classAgeLabel(c)} · {c.division ?? 'offen'}
              {c.minAgeOnDate && ` · am Starttag mindestens ${c.minAgeOnDate}`}{c.manual && ' · nur mit Nachweis'}
              {' · '}{programLabel(programFor(d, c.name))} · {formatFee(c.fee ?? d.fee)}
              {' · '}Limit Einzel / Mannschaft: {c.minimum || '–'} / {c.teamMinimum || '–'}
              {ref && ` · Vorlage: ${ref.position}, ${ref.minutes ?? '?'} Min., ${ref.targets ?? '?'} Scheiben`}</p>;
          })}
        </details>
        {locked && item.reason && <p>{item.reason}</p>}
        <DisciplineDecision item={item} locked={locked} value={value} change={change} />
        </div>
      </details>;
    })}
    {!locked && <>
      {previous && field('change', 'Was hat sich geändert und warum?')}
      {field('authority', 'Wer hat die Regeln fachlich freigegeben? Name oder zuständige Stelle und Beschluss')}
      <label><input type="checkbox" checked={!!value.confirmed} onChange={(e) => change({ ...value, confirmed: e.target.checked })} />
        {' '}Ich habe die Angaben mit der Ausschreibung und den Entscheidungen abgeglichen.</label>
    </>}
  </>;
}
