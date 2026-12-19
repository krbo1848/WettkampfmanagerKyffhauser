export const edition = 'KB 28.02.2023 · BM 2026';
export const modes = { whole: 'Ganze Ringe', tenth: 'Zehntelringe' };

// Scoring blocks are not paper targets (e.g. four five-shot targets at GK-L4).
export function standardProgram(id) {
  const blocks = id === 'em' ? 6 : /^(lipu|uhr|gk-l.*)$/.test(id) ? 2 : 3;
  return { version: edition, blocks, size: 10, mode: ['lga', 'kka'].includes(id) ? 'tenth' : 'whole' };
}

export function programFor(discipline, category) {
  const rule = discipline.classes?.find((c) => c.name === category);
  const base = discipline.program;
  return { ...base, blocks: rule?.blocks ?? base.blocks, mode: rule?.mode ?? base.mode };
}

export const maxBlock = (p) => p.size * (p.mode === 'tenth' ? 109 : 100) / 10;
export const formatRings = (n, p) => n.toLocaleString('de-DE', { minimumFractionDigits: p.mode === 'tenth' ? 1 : 0 });
export const programLabel = (p) => `${p.blocks * p.size} Schuss (${p.blocks} × ${p.size}) · ${modes[p.mode]}`;
export const sum = (series) => series.reduce((a, b) => a + Math.round(b * 10), 0) / 10;
export const validScore = (n, p, blocks = 1) => Number.isFinite(n) && n >= 0 &&
  Number.isInteger(n * (p.mode === 'tenth' ? 10 : 1)) && n * 10 <= Math.round(maxBlock(p) * blocks * 10);
export const sameProgram = (a, b) => a.blocks === b.blocks && a.size === b.size && a.mode === b.mode;
export const complete = ({ series, program }) => series?.length === program.blocks && series.every((n) => validScore(n, program));

// BM §4: mixed teams compete in the majority class. KK youth requires
// separate proof of the three-position programme, not an ordinary start.
export function mixedBand(id, category) {
  const band = ['Schüler I', 'Schüler II', 'Jungschützen', 'Junioren'].find((name) =>
    category === `${name} Mädchen` || category === `${name} Jungen`);
  if (id === 'kk' && ['Jungschützen', 'Junioren'].includes(band)) return null;
  return band || (['Damen Senioren II', 'Senioren II'].includes(category) ? 'Senioren II' : null);
}
