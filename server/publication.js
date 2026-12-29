import { createHash } from 'node:crypto';
import { complete, finished, sameProgram } from '../src/scoring.js';
import { board, starts, teams } from './results.js';
import { today } from './season.js';

export function resultDays(day, root) {
  return root.events.filter((d) => !d.unpublished && !d.cancelled && d.series === day.series &&
    Object.values(d.registrations).some((reg) => reg.status === 'released' && reg.entries.length))
    .sort((a, b) => a.config.event.date.localeCompare(b.config.event.date));
}

export function isFederal(day, root) {
  return root.championships.find((c) => c.id === day.series)?.kind === 'Bundesmeisterschaft';
}

export function plusFortnight(date) {
  const start = new Date(`${date}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 14);
  return start.toISOString().slice(0, 10);
}

export function closingReview(day, root, days, overall, teamIssue) {
  const period = root.resultPeriods?.[day.series] ?? {};
  const federal = isFederal(day, root);
  const rows = days.flatMap((d) => starts({ ...d, members: root.members }));
  const pending = root.events.filter((d) => d.series === day.series && !d.unpublished && !d.cancelled &&
    (d.waitlist?.length || Object.values(d.registrations).some((r) => ['submitted', 'confirmed'].includes(r.status))));
  const groups = teams(rows);
  const invalid = groups.filter((g) => g.length !== 3 || new Set(g.map((r) => r.member.number)).size !== 3 ||
    g.some((r) => !sameProgram(r.program, g[0].program) || r.program.version !== g[0].program.version) ||
    teamIssue(g, root));
  const ties = overall.groups.flatMap((g) => g.scores.filter((s) => s.review).map((s) =>
    `${g.name} · ${g.category} · ${g.kind} · Platz ${s.rank}: ${s.name} (${s.club})`));
  const current = today();
  const waiting = [period.correction, period.objection].some((date) => date && date >= current);
  const missingDate = federal && (!period.official || period.official < days.at(-1).config.event.date);
  const invalidDate = [period.objection, period.correction].some((date) => date && date < days.at(-1).config.event.date);
  const open = rows.filter((r) => !finished(r)).length;
  const active = rows.filter((r) => r.lease?.until > Date.now()).length;
  const hidden = days.filter((d) => !d.publication);
  const qualificationPending = rows.filter((r) => r.qualificationPending).length;
  const archived = days.some((d) => d.archived);
  // Bind the confirmation to exactly the starts and deadlines displayed for review.
  const version = createHash('sha256').update(JSON.stringify([
    days.map((d) => [d.id, d.publication, d.publicationRevision, d.archived]), period.revision, pending.map((d) => d.id),
    invalid.map((group) => group.map((r) => r.startNumber)),
    rows.map((r) => [r.startNumber, r.revision, r.team, r.teamClass, r.district, r.member.name, r.member.club, r.qualificationPending]),
  ])).digest('hex');
  return {
    version, current, federal, missingDate, invalidDate, waiting, archived, ties, active, open, qualificationPending,
    total: rows.length, scored: rows.filter(complete).length, absent: rows.filter((r) => r.absent).length,
    questions: rows.filter((r) => r.decision === 'review').length,
    teams: groups.length, invalid: invalid.length, unranked: groups.filter((g) => !g.every(complete)).length,
    pending: pending.map((d) => d.config.event.title), hidden: hidden.map((d) => d.config.event.title),
    ready: !!rows.length && !pending.length && !hidden.length && !archived && !open && !active && !invalid.length && !waiting &&
      !missingDate && !invalidDate && !qualificationPending,
  };
}

export function resultView(day, user, root, internal, teamIssue) {
  if (!user || (!internal && !day.publication)) return { standings: [], progress: null, combined: null };
  const days = resultDays(day, root).filter((d) => internal || d.publication);
  const daily = board(day, [day], user.number);
  const overall = days.length > 1 || (days.length && days[0].id !== day.id) ? board(day, days, user.number) : daily;
  if (overall !== daily) {
    for (const group of daily.groups) {
      for (const entry of group.pending) {
        if (entry.roster?.length < 3) entry.status = 'Tageübergreifende Mannschaft · siehe Gesamtwertung';
      }
    }
  }
  const ranked = (view) => view.groups.filter((g) => g.scores.length);
  const waiting = (view) => view.groups.filter((g) => !g.scores.length);
  return {
    standings: ranked(daily), waiting: waiting(daily), progress: days.some((d) => d.id === day.id) ? daily.progress : null,
    combined: overall !== daily ? ranked(overall) : null,
    overall: overall !== daily ? { days: overall.days, stage: overall.stage, progress: overall.progress, waiting: waiting(overall) } : null,
    closing: user.role === 'state' && days.length ? closingReview(day, root, days, overall, teamIssue) : undefined,
    resultPeriod: root.resultPeriods?.[day.series] ?? {}, refreshedAt: new Date().toISOString(),
  };
}
