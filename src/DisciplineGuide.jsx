import React from 'react';
import { disciplineGuide, guideFields } from './discipline-guide';

export default function DisciplineGuide({ discipline, championship, open, note, compact }) {
  const guide = disciplineGuide(discipline, championship);
  return <details className="discipline-guide" open={open}>
    <summary aria-label={compact ? `${discipline.name}: Waffe, Scheibe und Ablauf` : undefined}>
      {!compact && `${discipline.name}: `}Waffe, Scheibe und Ablauf
    </summary>
    {!guide ? <p>Für diesen Termin ist noch keine Disziplinbeschreibung hinterlegt. Bitte frage vor der Anmeldung bei der Wettkampfleitung nach.</p> : <>
      {note && <p>{note}</p>}
      <dl>
        {guideFields.slice(0, 3).map(([key, label]) => <div key={key}>
          <dt>{label}</dt><dd>{guide[key]}</dd>
        </div>)}
      </dl>
      {guide.eventSource && <p><strong>Ausschreibung:</strong> {guide.eventSource}</p>}
      <details>
        <summary>Originaltext und Fundstelle lesen</summary>
        <p><strong>{guide.source}</strong> · Auszug</p>
        <blockquote>{guide.excerpt}</blockquote>
        {guide.eventExcerpt && <>
          <p><strong>{guide.eventSource}</strong> · Auszug</p>
          <blockquote>{guide.eventExcerpt}</blockquote>
        </>}
        <p>Für deinen Start gelten die Ausschreibung des Termins und veröffentlichte Regelnachträge. Die Kurzfassung dient zur Orientierung.</p>
      </details>
    </>}
  </details>;
}
