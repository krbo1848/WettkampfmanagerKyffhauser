import React, { useEffect, useRef, useState } from 'react';
import { formatDate } from './demo';
import { awardBackgroundBox, awardBackgroundLimit, awardBackgroundPixels, awardElementLimit, awardField, awardFields,
  awardImageHeight, awardImageLimit, awardImageMaxWidth, awardImagePixels, awardImageTotal, awardItems, awardLimits,
  awardPage, awardSample, awardStyle, awardStyles, awardTower, awardWidth } from './awardLayout';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const nextId = () => `custom-${crypto.randomUUID()}`;
const editableText = { association: 'Verband', heading: 'Überschrift', left: 'Unterschrift links', right: 'Unterschrift rechts' };

async function awardRequest(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Die Urkundenvorlage konnte nicht geladen werden.');
  }
  return response;
}

async function prepareImage(file, background) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 10_000_000)
    throw new Error('Wähle ein PNG- oder JPG-Bild mit höchstens 10 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const maxPixels = background ? awardBackgroundPixels : awardImagePixels;
    const maxLength = background ? awardBackgroundLimit : awardImageLimit;
    let scale = Math.min(1, maxPixels / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    const ratio = bitmap.width / bitmap.height;
    if (background && (ratio < 1 / 20 || ratio > 20)) throw new Error('Wähle für den Hintergrund ein Bild im Hoch- oder Querformat.');
    for (let attempt = 0; attempt < (background ? 5 : 1); attempt += 1) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const source = canvas.toDataURL('image/png');
      const image = { source, pixelWidth: canvas.width, pixelHeight: canvas.height };
      if (source.length <= maxLength && (background || awardImageMaxWidth(image) >= 10)) return image;
      scale *= .8;
    }
    throw new Error('Das Bild ist zu detailreich oder zu schmal. Wähle eine kleinere oder zugeschnittene Datei.');
  } finally {
    bitmap.close();
  }
}

function Frame({ paths }) {
  return paths.map(({ path, color, width }, i) => <path key={i} d={path} fill="none" stroke={color} strokeWidth={width} />);
}

function Paper({ template, sample, selected, select, move, disabled }) {
  const canvas = useRef(null);
  const drag = useRef(null);
  if (!canvas.current) canvas.current = document.createElement('canvas').getContext('2d');
  const { ink, frame } = awardStyle(template.style);
  return <svg className="award-paper" viewBox={`0 0 ${awardPage.width} ${awardPage.height}`} aria-hidden="true"
    onPointerMove={(event) => {
      if (drag.current?.pointer !== event.pointerId) return;
      const { id, startX, startY, x, y } = drag.current;
      const scale = awardPage.width / event.currentTarget.getBoundingClientRect().width;
      move(id, { x: Math.round(x + (event.clientX - startX) * scale), y: Math.round(y + (event.clientY - startY) * scale) });
    }} onLostPointerCapture={() => { drag.current = null; }}>
    {template.background && <image data-award-background href={template.background.source} {...awardBackgroundBox(template.background)} />}
    {template.frame !== false && <Frame paths={frame} />}
    {template.tower !== false && <path d={awardTower} fill={ink} />}
    {awardItems(template, sample).map((field) => {
      const { id, x, y, size, signature, width, bold, type } = field;
      const image = type === 'image';
      const top = signature ? y - 13 : y;
      const maxWidth = image ? width : awardWidth(field);
      canvas.current.font = `${bold ? 'bold ' : ''}${size ?? 12}px Arial`;
      const lines = image ? [] : field.text.map((line) => {
        const label = line.replace(/\s+/g, ' ');
        return { label, width: canvas.current.measureText(label).width };
      });
      const boxWidth = image || signature ? maxWidth : Math.min(maxWidth, Math.max(36, ...lines.map((line) => line.width)));
      const height = image ? awardImageHeight(field) : size * (1.2 + (lines.length - 1) * 1.5) + (y - top);
      return <g key={id} className={disabled ? undefined : 'award-movable'} data-award-element={id}
        onPointerDown={(event) => {
          if (disabled || event.button !== 0 || drag.current) return;
          event.preventDefault();
          select(id);
          drag.current = { id, startX: event.clientX, startY: event.clientY, x, y, pointer: event.pointerId };
          event.currentTarget.ownerSVGElement.setPointerCapture(event.pointerId);
        }}>
        <rect x={x - boxWidth / 2 - 3} y={top - 2} width={boxWidth + 6} height={height + 4}
          fill="transparent" stroke={!disabled && id === selected ? '#bd4c23' : 'none'} strokeDasharray="4 3" />
        {image ? <image href={field.source} x={x - width / 2} y={y} width={width} height={height} />
          : <>
            {signature && <line x1={x - maxWidth / 2} x2={x + maxWidth / 2} y1={top} y2={top} stroke={ink} />}
            {lines.map(({ label, width: textWidth }, i) => <text key={i} x={x} y={y + size * (.73 + i * 1.5)}
              fontFamily="Arial, Helvetica, sans-serif" fontSize={size} fontWeight={bold ? 'bold' : 'normal'}
              textAnchor="middle" fill={ink} textLength={textWidth > maxWidth ? maxWidth : undefined}
              lengthAdjust="spacingAndGlyphs">{label}</text>)}
          </>}
      </g>;
    })}
  </svg>;
}

export default function AwardEditor({ demo, command }) {
  const [loaded, setLoaded] = useState(null);
  const [draft, setDraft] = useState(null);
  const [selected, setSelected] = useState('heading');
  const [team, setTeam] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [pdf, setPdf] = useState('');
  const url = `/api/template?${new URLSearchParams({ event: demo.eventId })}`;

  useEffect(() => {
    const abort = new AbortController();
    awardRequest(url, { signal: abort.signal }).then((response) => response.json()).then((data) => {
      setLoaded(data);
      setDraft(data.template);
    }).catch((problem) => { if (!abort.signal.aborted) setError(problem.message); });
    return () => abort.abort();
  }, [url]);
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf); }, [pdf]);

  if (!draft) return <p role={error ? 'alert' : 'status'}>{error || 'Urkundenvorlage wird geladen …'}</p>;
  const elements = draft.elements ?? [];
  const field = awardField(draft, selected);
  const builtIn = Object.hasOwn(awardFields, selected);
  const image = field.type === 'image';
  const dates = loaded.dates.map(formatDate).join(' · ');
  const title = demo.championships.find((championship) => championship.id === demo.series)?.name ?? demo.config.event.title;
  const liveLocked = demo.archived || demo.events.some((day) => day.series === demo.series && day.publication === 'final');
  const locked = loaded.locked || liveLocked;
  const limits = awardLimits(field);
  const hasChanges = draft !== loaded.template;

  function invalidate() {
    setPdf('');
    setNotice('');
    setError('');
  }

  function change(update) {
    invalidate();
    setDraft((current) => ({ ...current, ...update }));
  }

  function updateField(key, update) {
    invalidate();
    setDraft((current) => {
      const next = { ...awardField(current, key), ...update };
      const { minX, maxX, minY, maxY } = awardLimits(next);
      next.x = clamp(next.x, minX, maxX);
      next.y = clamp(next.y, minY, maxY);
      if (Object.hasOwn(awardFields, key)) {
        const { x, y, size, hidden = false } = next;
        return { ...current, layout: { ...current.layout, [key]: { x, y, size, hidden } } };
      }
      return { ...current, elements: current.elements.map((element) => element.id === key ? next : element) };
    });
  }

  function add(element) {
    const id = nextId();
    change({ elements: [...elements, { id, x: 297, y: 650 + (elements.length % 4) * 20, ...element }] });
    setSelected(id);
  }

  async function addPicture(event, background = false) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    invalidate();
    setWorking(true);
    try {
      const picture = await prepareImage(file, background);
      if (background) {
        change({ background: { ...picture, fit: draft.background?.fit ?? 'cover' } });
      } else {
        const used = elements.reduce((sum, entry) => sum + (entry.source?.length ?? 0), 0);
        if (used + picture.source.length > awardImageTotal) throw new Error('Die Bilder benötigen zusammen zu viel Speicherplatz.');
        const width = Math.min(110, awardImageMaxWidth(picture), Math.max(10, Math.floor(90 * picture.pixelWidth / picture.pixelHeight)));
        const imageCount = elements.filter((element) => element.type === 'image').length;
        add({ ...picture, type: 'image', label: file.name.slice(0, 70), width,
          x: imageCount % 2 === 0 ? 115 : 480, y: 64 + Math.floor(imageCount / 2) * 42 });
      }
    } catch (problem) {
      setError(problem.message || 'Das Bild konnte nicht geöffnet werden.');
    } finally {
      setWorking(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    setWorking(true);
    invalidate();
    try {
      if (await command('/template', { ...draft, revision: draft.revision ?? 0 })) {
        const saved = { ...draft, revision: (draft.revision ?? 0) + 1 };
        setLoaded({ ...loaded, template: saved });
        setDraft(saved);
        setNotice('Urkundenvorlage gespeichert.');
      }
    } finally {
      setWorking(false);
    }
  }

  async function preview() {
    setWorking(true);
    invalidate();
    try {
      const response = await awardRequest(`/api/template/preview?${new URLSearchParams({ event: demo.eventId })}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ team, template: draft }),
      });
      setPdf(URL.createObjectURL(await response.blob()));
      setNotice('Muster-PDF ist bereit.');
    } catch (problem) {
      setError(problem.message);
    } finally {
      setWorking(false);
    }
  }

  function restoreLayout() {
    if (!window.confirm('Positionen und Gestaltung zurücksetzen und den Hintergrund sowie alle eigenen Elemente aus dem Entwurf entfernen?')) return;
    setSelected('heading');
    change({ frame: true, tower: true, style: 'green', layout: {}, elements: [], background: null });
  }

  const slider = (key, label, min, max) => <label>{label}: {Math.round(field[key])}
    <input type="range" min={min} max={max} value={Math.round(field[key])}
      onChange={(event) => updateField(selected, { [key]: Number(event.target.value) })} />
  </label>;

  return <div className="award-editor">
    <p>Diese Vorlage gilt für die gesamte <strong>{title}</strong>. Name, Platz und Ergebnis trägt das Portal später automatisch ein.</p>
    {locked && <p className="notice">Die Vorlage ist für diesen archivierten oder abgeschlossenen Wettkampf nur lesbar.</p>}
    <form onSubmit={save}>
      <div className="award-workspace">
        <div>
          <label>Muster anzeigen<select value={team ? 'team' : 'single'} disabled={working}
            onChange={(event) => { invalidate(); setTeam(event.target.value === 'team'); }}>
            <option value="single">Einzelurkunde</option><option value="team">Mannschaftsurkunde</option>
          </select></label>
          <fieldset disabled={locked || working} className="award-controls">
            <legend>Designvorlage auswählen</legend>
            <div className="award-presets">
              {Object.entries(awardStyles).map(([id, style]) => <label key={id} className="award-preset">
                <input type="radio" name="award-style" value={id} checked={draft.style === id}
                  onChange={() => change({ style: id, frame: true })} />
                <svg viewBox={`0 0 ${awardPage.width} ${awardPage.height}`} aria-hidden="true">
                  <Frame paths={style.frame.map((path) => ({ ...path, width: path.width * 4 }))} />
                  <text x="298" y="445" textAnchor="middle" fill={style.ink} fontSize="156" fontWeight="bold">Aa</text>
                </svg>
                <span>{style.label}</span>
              </label>)}
            </div>
          </fieldset>
          <Paper template={draft} sample={awardSample(title, dates, team)} selected={selected}
            select={setSelected} move={updateField} disabled={locked || working} />
        </div>
        <div>
          <fieldset disabled={locked || working} className="award-controls">
            <legend>Urkundenhintergrund</legend>
            <label>{draft.background ? 'Hintergrundbild ersetzen' : 'Eigenes Hintergrundbild'}
              <input type="file" accept="image/png,image/jpeg" onChange={(event) => addPicture(event, true)} /></label>
            <small>PNG oder JPG. Für A4 eignet sich ein Bild im Hochformat, zum Beispiel 1748 × 2480 Pixel.</small>
            {draft.background && <>
              <label>Bild an A4 anpassen<select value={draft.background.fit}
                onChange={(event) => change({ background: { ...draft.background, fit: event.target.value } })}>
                <option value="cover">Seite füllen (Bildrand kann wegfallen)</option>
                <option value="contain">Ganzes Bild zeigen (weiße Ränder möglich)</option>
              </select></label>
              <button type="button" className="text-button" onClick={() => change({ background: null })}>Hintergrund entfernen</button>
            </>}
          </fieldset>
          {!locked && <p>Ziehe ein Element auf dem Blatt an die gewünschte Stelle. Über <strong>Element auswählen</strong> kannst du es auch mit der Tastatur bearbeiten.</p>}
          <fieldset disabled={locked || working} className="award-controls">
            <legend>Element bearbeiten</legend>
            <label>Element auswählen<select value={selected} onChange={(event) => setSelected(event.target.value)}>
              {Object.entries(awardFields).map(([id, entry]) => <option key={id} value={id}>{entry.label}</option>)}
              {elements.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            {editableText[selected] && <label>{editableText[selected]}<input required maxLength={70}
              value={draft[selected] ?? 'URKUNDE'} onChange={(event) => change({ [selected]: event.target.value })} /></label>}
            {!builtIn && <label>Bezeichnung im Editor<input required maxLength={70} value={field.label}
              onChange={(event) => updateField(selected, { label: event.target.value })} /></label>}
            {!builtIn && !image && <label>Text auf der Urkunde<input required maxLength={160} value={field.text}
              onChange={(event) => updateField(selected, { text: event.target.value })} /></label>}
            {slider('x', 'Mitte von links (pt)', limits.minX, limits.maxX)}
            {slider('y', 'Abstand von oben (pt)', limits.minY, limits.maxY)}
            {image ? slider('width', 'Bildbreite (pt)', 10, awardImageMaxWidth(field)) : slider('size', 'Schriftgröße (pt)', 8, 72)}
            {!builtIn && !image && <label className="checkbox"><input type="checkbox" checked={field.bold}
              onChange={(event) => updateField(selected, { bold: event.target.checked })} />Fettschrift</label>}
            {builtIn ? <label className="checkbox"><input type="checkbox" checked={!field.hidden}
              onChange={(event) => updateField(selected, { hidden: !event.target.checked })} />Auf der Urkunde anzeigen</label>
              : <button type="button" className="text-button" onClick={() => {
                setSelected('heading');
                change({ elements: elements.filter(({ id }) => id !== selected) });
              }}>Element entfernen</button>}
          </fieldset>
          <fieldset disabled={locked || working || elements.length >= awardElementLimit} className="award-controls">
            <legend>Eigenes Element hinzufügen</legend>
            <button type="button" className="secondary" onClick={() => add({
              type: 'text', label: 'Eigenes Textfeld', text: 'Eigener Text', size: 18, width: 505, bold: false,
            })}>Text hinzufügen</button>
            <label>Logo, Stempel oder Unterschrift als Bild
              <input type="file" accept="image/png,image/jpeg" onChange={(event) => addPicture(event)} /></label>
            <small>PNG oder JPG. Für einen durchsichtigen Hintergrund nimm eine transparente PNG-Datei.</small>
          </fieldset>
          <fieldset disabled={locked || working} className="award-controls">
            <legend>Ganze Urkunde</legend>
            <label>Urkunden bis einschließlich Platz (0 = keine)<input type="number" min="0" max="999" required
              value={draft.places} onChange={(event) => change({ places: event.target.value === '' ? '' : event.target.valueAsNumber })} /></label>
            <label className="checkbox"><input type="checkbox" checked={draft.frame !== false}
              onChange={(event) => change({ frame: event.target.checked })} />Rahmen anzeigen</label>
            <label className="checkbox"><input type="checkbox" checked={draft.tower !== false}
              onChange={(event) => change({ tower: event.target.checked })} />Vorgegebenes Turm-Symbol anzeigen</label>
            {!locked && <button type="button" className="text-button" onClick={restoreLayout}>Gestaltung zurücksetzen</button>}
          </fieldset>
        </div>
      </div>
      <div className="import-form">
        <button type="button" className="secondary" disabled={working} onClick={preview}>Muster-PDF erstellen</button>
        {!locked && <button className="button" disabled={working || !hasChanges}>Vorlage speichern</button>}
        {!locked && hasChanges && <span>Ungespeicherte Änderungen</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {pdf && <div className="award-pdf">
        <a href={pdf} target="_blank" rel="noopener">Muster-PDF öffnen</a>
        <a href={pdf} download="Musterurkunde.pdf">Muster-PDF herunterladen</a>
        <iframe src={pdf} title="Musterurkunde als A4-PDF" />
      </div>}
    </form>
  </div>;
}
