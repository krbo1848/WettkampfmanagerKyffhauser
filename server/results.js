import { resolveEntry } from '../src/demo.js';

export function starts(day, statuses = ['released']) {
  const rows = [];
  for (const member of day.members) {
    const registration = day.registrations[member.number];
    if (!statuses.includes(registration?.status)) continue;
    for (const entry of registration.entries) {
      rows.push({ member, registration, entry, ...resolveEntry(entry, day.config) });
    }
  }
  return rows.sort((a, b) => a.slot.minutes - b.slot.minutes || a.lane - b.lane);
}

export const sum = (series) => series.reduce((a, b) => a + Math.round(b * 10), 0) / 10;

export function teams(rows) {
  const groups = new Map();
  for (const row of rows.filter(({ team }) => team)) {
    const key = JSON.stringify([row.member.club, row.discipline.id, row.category, row.team]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()];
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
    const key = JSON.stringify([row.discipline.id, row.category, kind]);
    if (!groups.has(key)) groups.set(key, { name: row.discipline.name, category: row.category, kind, scores: [] });
    groups.get(key).scores.push({ ...score, club: row.member.club });
  }
  for (const row of rows) {
    if (row.series?.length) add(row, 'Einzel', { name: row.member.name, series: row.series, total: sum(row.series) });
  }
  for (const group of days.flatMap((d) => teams(starts({ ...d, members: day.members })))) {
    if (group.length !== 3 || !group.every(({ series }) => series?.length)) continue;
    const totals = group.map(({ series }) => sum(series));
    add(group[0], 'Mannschaft', { name: group[0].team, series: totals, total: sum(totals),
      spread: Math.round((Math.max(...totals) - Math.min(...totals)) * 10) / 10 });
  }
  for (const { scores } of groups.values()) {
    // Different block lengths are not comparable for tied totals.
    const sizes = new Map();
    for (const score of scores) {
      if (!sizes.has(score.total)) sizes.set(score.total, new Set());
      sizes.get(score.total).add(score.series.length);
    }
    const order = (a, b) => a.total === b.total && sizes.get(a.total).size > 1 ? 0 : compare(a, b);
    scores.sort(order);
    for (const [i, score] of scores.entries()) {
      const previous = scores[i - 1];
      const equal = previous && !order(previous, score);
      score.rank = equal ? previous.rank : i + 1;
      if (equal) previous.review = score.review = true;
    }
  }
  return [...groups.values()];
}
