// Run: node linklock/dash/stats-util.test.mjs
import { openTime, pct, axisTicks, labelIndexes, toWeeks, statsFromRows, DAY, HOUR, MIN } from "./stats-util.js";
let bad = 0, n = 0;
const is = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log("FAIL", name, "got", JSON.stringify(got), "want", JSON.stringify(want)); } };

[[null, null], [0, "under 1 min"], [0.9, "under 1 min"], [1, "1 min"], [12.4, "12 min"], [59.4, "59 min"], [59.6, "1 h"], [90, "1.5 h"],
  [180, "3 h"], [23.4 * 60, "23 h"], [23.6 * 60, "1 day"], [1440, "1 day"], [2880, "2 days"], [3600, "2.5 days"], [14400, "10 days"]]
  .forEach(([m, want]) => is("openTime " + m, openTime(m), want));

[[0, 0, null], [0, 5, "0%"], [5, 5, "100%"], [1, 3, "33%"], [1, 500, "under 1%"], [499, 500, "99%"]]
  .forEach(([a, b, want]) => is("pct " + a + "/" + b, pct(a, b), want));

[[0, [0, 1, 2]], [1, [0, 1, 2]], [3, [0, 1, 2, 3]], [4, [0, 2, 4]], [5, [0, 2, 4, 6]], [7, [0, 5, 10]], [16, [0, 10, 20]], [31, [0, 20, 40]], [130, [0, 50, 100, 150]]]
  .forEach(([m, want]) => is("axisTicks " + m, axisTicks(m), want));
let ticksOk = true;
for (let m = 0; m <= 5000; m++) { const t = axisTicks(m); if (t.length < 3 || t.length > 4 || t[t.length - 1] < m || !t.every(Number.isInteger)) ticksOk = false; }
is("axisTicks 0 to 5000: 3 or 4 whole gridlines that cover the data", ticksOk, true);

let labelsOk = true;
for (const count of [13, 30, 53, 90]) for (const width of [200, 230, 330, 700, 1030]) for (const w of [38, 44, 80]) {
  const slot = width / count, ix = labelIndexes(count, slot, w);
  if (!ix.length) labelsOk = false;
  ix.forEach((i, k) => {
    const mid = (i + 0.5) * slot;
    if (mid - w / 2 < -1e-9 || mid + w / 2 > width + 1e-9) labelsOk = false;
    if (k && (i - ix[k - 1]) * slot < w + 16 - 1e-9) labelsOk = false;
  });
}
is("labels never overlap or leave the plot", labelsOk, true);

/* 2026-12-20 is a Sunday, 2026-12-21 a Monday */
is("toWeeks splits on Monday", toWeeks([{ day: "2026-12-19", created: 1, opened: 0 }, { day: "2026-12-20", created: 2, opened: 1 }, { day: "2026-12-21", created: 4, opened: 3 }]),
  [{ day: "2026-12-14", created: 3, opened: 1 }, { day: "2026-12-21", created: 4, opened: 3 }]);

const now = Date.UTC(2026, 11, 22, 15);
const empty = statsFromRows([], { days: 30, now });
is("empty series", [empty.series.length, empty.series[0].day, empty.series[29].day, empty.openRate, empty.medianMinutesToOpen], [30, "2026-11-23", "2026-12-22", null, null]);
is("no people for scope me", "people" in empty, false);

const row = (o) => Object.assign({ owner: "a@example.com", status: "active", createdAt: now - HOUR, expiresAt: now + HOUR, viewedAt: null, viewTimes: [], maxViews: 1, views: 0, hasNote: false, hasPass: false }, o);
const s = statsFromRows([
  row({}), row({ expiresAt: now - MIN }), row({ status: "deleted" }), row({ status: "locked", hasPass: true }),
  row({ status: "locked", hasPass: true, maxViews: 3, views: 1, viewTimes: [now - 30 * MIN], owner: "b@example.com" }),
  row({ status: "viewed", views: 1, viewTimes: [now - 40 * MIN] }), row({ createdAt: now - 40 * DAY }),
], { days: 30, now, scope: "team" });
is("the five endings add up", s.totals, { created: 6, opened: 2, unopened: 1, expired: 1, deleted: 1, locked: 1, viewsTotal: 2 });
is("open rate leaves out unopened", s.openRate, 0.4);
is("median of an even count", s.medianMinutesToOpen, 25);
is("people, busiest first", s.people.map(p => [p.email, p.created]), [["a@example.com", 5], ["b@example.com", 1]]);
is("series adds up to created", s.series.reduce((t, p) => t + p.created, 0), 6);

console.log(n - bad, "of", n, "pass"); if (bad) process.exit(1);
