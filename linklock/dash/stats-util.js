// Pure helpers for the staff page's Stats view: no DOM, no network.
// Tests: node linklock/dash/stats-util.test.mjs

export const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/* 7 -> "7", 1.46 -> "1.5", 12.6 -> "13": one decimal under ten, none above, never ".0" */
const short = n => String(n < 9.95 ? Math.round(n * 10) / 10 : Math.round(n));

/* Minutes as something a person would say: "under 1 min", "12 min", "3 h", "2 days". null when there is nothing to say. */
export function openTime(minutes) {
  if (minutes == null || !Number.isFinite(minutes)) return null;
  if (minutes < 1) return "under 1 min";
  if (Math.round(minutes) < 60) return Math.round(minutes) + " min";
  const h = minutes / 60;
  if (Math.round(h) < 24) return short(h) + " h";
  const d = short(h / 24);
  return d + (d === "1" ? " day" : " days");
}

/* A share as text. Rounding never turns "some" into 0% nor "not all" into 100%. null when the whole is 0. */
export function pct(n, whole) {
  if (!whole) return null;
  const p = n / whole * 100;
  if (n > 0 && p < 1) return "under 1%";
  if (n < whole && p > 99) return "99%";
  return Math.round(p) + "%";
}

/* Whole-number y axis from 0 with 3 or 4 gridlines, the top one at or above max. */
export function axisTicks(max) {
  const top = Math.max(0, Math.ceil(max || 0));
  let step = 1;
  for (let mag = 1; ; mag *= 10) {
    const fit = [1, 2, 5].map(m => m * mag).find(s => top <= 3 * s);
    if (fit) { step = fit; break; }
  }
  const n = Math.max(2, Math.ceil(top / step));
  return Array.from({ length: n + 1 }, (_, i) => i * step);
}

/* Which of n bar groups get an x label: evenly spaced, ending as near the newest as fits,
   every label whole inside the plot and at least `gap` apart. */
export function labelIndexes(n, slot, labelWidth, gap = 16) {
  const fits = i => (i + 0.5) * slot - labelWidth / 2 >= 0 && (i + 0.5) * slot + labelWidth / 2 <= n * slot;
  const step = Math.max(1, Math.ceil((labelWidth + gap) / slot));
  let last = n - 1;
  while (last >= 0 && !fits(last)) last--;
  const out = [];
  for (let i = last; i >= 0 && fits(i); i -= step) out.unshift(i);
  return out;
}

/* Day numbers count days since 1970-01-01, which was a Thursday; weeks start on Monday. */
const dayKey = i => new Date(i * DAY).toISOString().slice(0, 10);
const mondayOf = i => i - (i + 3) % 7;
const dayNumber = key => Math.round(Date.parse(key + "T00:00:00Z") / DAY);

/* Daily series -> weekly, for screens too narrow to draw one pair of bars per day. */
export function toWeeks(series) {
  const out = [];
  series.forEach(p => {
    const day = dayKey(mondayOf(dayNumber(p.day))), prev = out[out.length - 1];
    if (prev && prev.day === day) { prev.created += p.created; prev.opened += p.opened; }
    else out.push({ day, created: p.created, opened: p.opened });
  });
  return out;
}

/* The answer GET /stats would give for these rows, computed here for ?demo=1. The worker's tests check that both
   agree. A row is a /my/links row plus viewTimes (ms of each view, oldest first) and owner (an email). */
export function statsFromRows(rows, { days, tz = 0, scope = "me", now }) {
  const off = tz * MIN, dayOf = ms => Math.floor((ms + off) / DAY);
  const today = dayOf(now), first = today - days + 1, from = first * DAY - off;
  const ending = r => r.views > 0 || r.status === "viewed" ? "opened" :
    r.status === "active" ? (r.expiresAt > now ? "unopened" : "expired") : r.status;
  const inRange = rows.filter(r => r.createdAt >= from && r.createdAt <= now);
  const zero = () => ({ created: 0, opened: 0, unopened: 0, expired: 0, deleted: 0, locked: 0 });
  const totals = Object.assign(zero(), { viewsTotal: 0 });
  const options = { withNote: 0, withPass: 0, multiView: 0, live: 0 };
  const waits = [], people = new Map();
  inRange.forEach(r => {
    const e = ending(r);
    totals.created++; totals[e]++; totals.viewsTotal += r.views;
    if (r.hasNote) options.withNote++;
    if (r.hasPass) options.withPass++;
    if (r.maxViews > 1) options.multiView++;
    if (r.status === "active" && r.expiresAt > now) options.live++;
    if (e === "opened") {
      const at = r.viewTimes && r.viewTimes.length ? r.viewTimes[0] : r.viewedAt;
      if (at != null) waits.push(at - r.createdAt);
    }
    const p = people.get(r.owner) || Object.assign({ email: r.owner }, zero(), { lastCreated: 0 });
    p.created++; p[e]++; p.lastCreated = Math.max(p.lastCreated, r.createdAt);
    people.set(r.owner, p);
  });
  waits.sort((a, b) => a - b);
  const mid = waits.length ? (waits[(waits.length - 1) >> 1] + waits[waits.length >> 1]) / 2 : null;
  const series = Array.from({ length: days }, (_, i) => ({ day: dayKey(first + i), created: 0, opened: 0 }));
  inRange.forEach(r => { series[dayOf(r.createdAt) - first].created++; });
  rows.forEach(r => (r.viewTimes || []).forEach(t => { if (t >= from && t <= now) series[dayOf(t) - first].opened++; }));
  const known = totals.created - totals.unopened;
  const out = {
    scope, days, from, to: now, bucket: days === 365 ? "week" : "day", totals,
    openRate: known ? totals.opened / known : null,
    medianMinutesToOpen: mid == null ? null : Math.round(mid / MIN * 100) / 100,
    options,
    expiringSoon: rows.filter(r => r.status === "active" && r.views === 0 && r.expiresAt > now && r.expiresAt <= now + DAY).length,
    series: days === 365 ? toWeeks(series) : series,
  };
  if (scope === "team") {
    out.people = [...people.values()].map(({ email, created, opened, unopened, expired, locked, lastCreated }) => ({ email, created, opened, unopened, expired, locked, lastCreated }))
      .sort((a, b) => b.created - a.created || b.lastCreated - a.lastCreated);
  }
  return out;
}
