import { resolveEntry } from '../src/demo.js';
import { complete, mixedBand, sameProgram, sum } from '../src/scoring.js';

export function starts(day, statuses = ['released']) {
  const rows = [];
  for (const member of day.members) {
    const registration = day.registrations[member.number];
    if (!statuses.includes(registration?.status)) continue;
    for (const entry of registration.entries) {
      rows.push({ day, member, registration, entry, ...resolveEntry(entry, day.config) });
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

function compare(a, b) {
  if (a.total !== b.total) return b.total - a.total;
  if (a.spread != null) return a.spread - b.spread;
  if (a.series.length !== b.series.length) return 0;
  for (let i = a.series.length - 1; i >= 0; i--) {
    if (a.series[i] !== b.series[i]) return b.series[i] - a.series[i];
  }
  return 0;
}

export function standings(day, days = [day]) {
  const rows = days.flatMap((d) => starts({ ...d, members: day.members }));
  const groups = new Map();
  function add(row, kind, score) {
    const { version, blocks, size, mode } = row.program;
    const key = JSON.stringify([row.discipline.id, row.category, kind, version, blocks, size, mode]);
    if (!groups.has(key)) groups.set(key, { name: row.discipline.name, category: row.category, kind, program: row.program, scores: [] });
    groups.get(key).scores.push({ ...score, club: kind === 'Mannschaft' && row.district ? `KV ${row.district}` : row.member.club });
  }
  for (const row of rows) {
    if (complete(row)) add(row, 'Einzel', { name: row.member.name, series: row.series, total: sum(row.series) });
  }
  for (const group of teams(rows)) {
    if (group.length !== 3 || !group.every((r) => complete(r) && sameProgram(r.program, group[0].program) &&
      r.program.version === group[0].program.version)) continue;
    const totals = group.map(({ series }) => sum(series));
    add(teamLeader(group), 'Mannschaft', { name: group[0].team, series: totals, total: sum(totals),
      spread: Math.round((Math.max(...totals) - Math.min(...totals)) * 10) / 10 });
  }
  for (const { scores } of groups.values()) {
    scores.sort(compare);
    for (const [i, score] of scores.entries()) {
      const previous = scores[i - 1];
      const equal = previous && !compare(previous, score);
      score.rank = equal ? previous.rank : i + 1;
      if (equal) previous.review = score.review = true;
    }
  }
  return [...groups.values()];
}
