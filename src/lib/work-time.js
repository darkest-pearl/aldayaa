import { instant } from './wall-time.js';
export function ensure(ok, message = 'Conflict') {
  if (!ok) throw Object.assign(new Error(message), { status: 409 });
}
export const recentFactor = (at, now) => Number.isSafeInteger(at) && at > 0 && +now >= at && +now - at <= 600000;
export const nextDay = (day, n = 1) =>
  new Date(Date.parse(day + 'T00:00:00Z') + 86400000 * n).toISOString().slice(0, 10);
export const localDay = (date, timeZone) => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(date);
export function period(month) {
  const first = month + '-01',
    last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10);
  return { first, last, days: Number(last.slice(-2)), filter: { gte: first, lte: last } };
}
export const elapsed = (a, b) => Math.floor(+b / 1000) - Math.floor(+a / 1000);
export function windowAt(day, start, end, zone, minutes = 0, rest = false) {
  ensure(rest || start !== end);
  const startAt = instant(day, rest ? '00:00' : start, zone);
  const endAt = instant(rest || end <= start ? nextDay(day) : day, rest ? '00:00' : end, zone);
  ensure(elapsed(startAt, endAt) > minutes * 60, 'Break too long');
  return { startAt, endAt };
}
export function summarize(shifts, records, requests, templates, now) {
  const totals = {
    scheduled: 0,
    recorded: 0,
    breaks: 0,
    late: 0,
    early: 0,
    missing: 0,
    absence: 0,
    paid: 0,
    unpaid: 0,
    regular: 0,
    potential: 0,
  };
  const taken = new Set();
  for (const row of records) {
    if (!row.endAt) {
      totals.missing++;
      continue;
    }
    totals.breaks += row.seconds;
    totals.recorded += elapsed(row.startAt, row.endAt) - row.seconds;
  }
  for (const r of requests) {
    if (r.kind === 'ABSENCE') totals.absence += r.payload.minutes * 60;
    if (r.kind === 'LEAVE') totals[r.payload.paid ? 'paid' : 'unpaid'] += r.payload.minutes * 60;
  }
  const planned = [];
  for (const s of shifts) {
    const t = templates.find((t) => t.id === s.templateId);
    if (t.rest) continue;
    const seconds = elapsed(s.startAt, s.endAt) - t.minutes * 60;
    totals.scheduled += seconds;
    planned.push({ id: s.id, seconds, day: s.day });
    const actual = records.filter((r) => r.endAt && r.startAt < s.endAt && r.endAt > s.startAt);
    const leave = requests.filter((r) => ['ABSENCE', 'LEAVE'].includes(r.kind) && r.day === s.day);
    if (!actual.length) {
      if (s.endAt <= now && !leave.length) totals.missing++;
      continue;
    }
    const first = actual[0],
      last = actual.at(-1);
    totals.late += Math.max(0, elapsed(s.startAt, first.startAt));
    totals.early += Math.max(0, elapsed(last.endAt, s.endAt));
    for (const r of actual) taken.add(r.id);
  }
  totals.regular = Math.min(totals.recorded, totals.scheduled);
  totals.potential = totals.recorded - totals.regular;
  return {
    totals,
    planned,
    records: records.map(({ id, version, seconds, startAt, endAt }) => ({
      id,
      version,
      seconds,
      startAt,
      endAt,
      unscheduled: !taken.has(id),
    })),
    requests: requests.map((r) => r.id),
  };
}
