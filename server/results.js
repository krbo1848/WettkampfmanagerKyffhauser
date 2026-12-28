import { resolveEntry } from '../src/demo.js';
import { complete, finished, mixedBand, sameProgram, sum } from '../src/scoring.js';

export function starts(day, statuses = ['released']) {
  if (day.cancelled) return [];
  const rows = [];
  for (const member of day.members) {
    const registration = day.registrations[member.number];
    if (!statuses.includes(registration?.status)) continue;
    for (const entry of registration.entries) {
      rows.push({ day, member: { ...member, ...registration.identity }, registration, entry, ...resolveEntry(entry, day.config) });
    }
  }
  return rows.sort((a, b) => a.slot.minutes - b.slot.minutes || a.lane - b.lane);
}

export function teams(rows) {
  const groups = new Map();
  for (const row of rows.filter(({ team }) => team)) {
    const band = row.team.startsWith('G') ? mixedBand(row.discipline.id, row.category) : row.category;
    const key = JSON.stringify([row.day.series, row.district ?? row.member.club, row.discipline.id,
      row.teamClass ?? band, row.team]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()];
}

export function teamLeader(group) {
  if (group[0].teamClass) return group.find((r) => r.category === r.teamClass) ?? group[0];
  return group.find((r) => group.filter((other) => other.category === r.category).length >= 2) ?? group[0];
}

function reverseBlocks(values, size) {
  const blocks = [];
  for (let end = values.length; end > 0; end -= size) blocks.push(sum(values.slice(Math.max(0, end - size), end)));
  return blocks;
}

// Sportordnung 10 b/d. Only compare shots if available for the entire tied set.
function rank({ scores, program, kind }) {
  const buckets = new Map();
  for (const s of scores) {
    s.order = [s.total, ...(kind === 'Mannschaft' ? [-s.spread] :
      reverseBlocks(s.series, program.size === 5 && program.blocks % 2 === 0 ? 2 : 1))];
    const key = s.order.join('/');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(s);
  }
  if (kind === 'Einzel') for (const tied of buckets.values()) {
    if (tied.length < 2) continue;
    if (program.size === 5) for (const s of tied) s.order.push(...s.series.toReversed());
    if (!tied.every((s) => s.shots?.length === program.blocks * program.size)) continue;
    for (const s of tied) {
      const counts = Array(11).fill(0);
      for (const n of s.shots) counts[10 - Math.floor(n)]++;
      s.order.push(...reverseBlocks(s.shots, 5), ...counts, ...s.shots.toReversed());
    }
  }
  function compare(a, b) {
    for (let i = 0; i < a.order.length; i++) {
      if (a.order[i] !== b.order[i]) return b.order[i] - a.order[i];
    }
    return 0;
  }
  scores.sort(compare);
  for (const [i, score] of scores.entries()) {
    const previous = scores[i - 1];
    const equal = previous && !compare(previous, score);
    score.rank = equal ? previous.rank : i + 1;
    if (equal) previous.review = score.review = true;
  }
  for (const s of scores) {
    delete s.order;
    delete s.shots;
  }
}

export function board(day, days = [day], viewer) {
  const rows = days.flatMap((d) => starts({ ...d, members: day.members }));
  const groups = new Map();
  const person = (r) => ({ name: r.member.name, club: r.member.club, mine: !!viewer && r.member.number === viewer,
    date: r.day.config.event.date, total: complete(r) ? sum(r.series) : null });
  function groupFor(row, kind) {
    const { version, blocks, size, mode } = row.program;
    const key = JSON.stringify([row.discipline.id, row.category, kind, version, blocks, size, mode]);
    if (!groups.has(key)) groups.set(key, { key, name: row.discipline.name, category: row.category, kind,
      program: row.program, scores: [], expected: 0, pending: [] });
    const group = groups.get(key);
    group.expected++;
    return group;
  }
  for (const row of rows) {
    const group = groupFor(row, 'Einzel');
    if (complete(row)) group.scores.push({ ...person(row), series: row.series, shots: row.shots });
    else if (viewer && row.member.number === viewer) group.pending.push({ ...person(row),
      status: row.absent ? 'Nicht angetreten' : finished(row) ? 'Ohne Wertung' : 'Ergebnis noch offen' });
  }
  for (const group of teams(rows)) {
    const leader = teamLeader(group);
    const table = groupFor(leader, 'Mannschaft');
    const roster = group.map(person);
    const team = { name: leader.team, club: leader.district ? `KV ${leader.district}` : leader.member.club,
      mine: roster.some((p) => p.mine), roster };
    if (group.length !== 3 || !group.every((r) => complete(r) && sameProgram(r.program, leader.program) &&
      r.program.version === leader.program.version)) {
      const excluded = group.some((r) => finished(r) && !complete(r));
      table.pending.push({ ...team, status: excluded ? 'Ohne Mannschaftswertung' :
        `Noch unvollständig · ${group.filter(complete).length} von 3 Ergebnissen` });
      continue;
    }
    const totals = group.map(({ series }) => sum(series));
    table.scores.push({ ...team, series: totals, total: sum(totals),
      spread: Math.round((Math.max(...totals) - Math.min(...totals)) * 10) / 10 });
  }
  const tables = [...groups.values()];
  for (const table of tables) rank(table);
  return {
    groups: tables.filter((g) => g.scores.length || g.pending.length),
    progress: { scored: rows.filter(complete).length, absent: rows.filter((r) => r.absent).length,
      open: rows.filter((r) => !finished(r)).length, excluded: rows.filter((r) => r.decision && finished(r)).length },
    days: days.map((d) => ({ id: d.id, date: d.config.event.date, title: d.config.event.title })),
    stage: days.every((d) => d.publication === 'final') ? 'final' : days.every((d) => d.publication) ? 'preliminary' : 'internal',
  };
}

export function standings(day, days = [day]) {
  return board(day, days).groups.filter((g) => g.scores.length);
}
