// Backup Audits: the filter panel's model (0.16.0).
// Run from the backups folder:  node test/filters.test.mjs
// It evaluates the test-extract block (lists, FIELDS) and the facet-extract
// block (cell rules, FACET_GROUPS, applyFacets) from index.html on their
// own, so it tests the code that ships, not a copy.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
const cut = (start, end) => html.split(start)[1].split(end)[0].replace(/^[^\n]*\n/, "");
const labels = cut("/* test-extract:start", "/* test-extract:end */");
const facets = cut("/* facet-extract:start", "/* facet-extract:end */");
const api = new Function(labels + "\n" + facets + "\nreturn { FACET_GROUPS, applyFacets, facetValues, lookKeys, latestPerServer, daysSince, withDerived, cellState, FIELD_BY_KEY };")();
const { FACET_GROUPS, applyFacets, facetValues, lookKeys } = api;
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); n++; };

const daysAgo = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
const rows = [
  { id: "a1", client: "Acme", server: "A-1", priority: "High", auditor: "Avery", auditDate: daysAgo(2), backupSolutions: ["Veeam (Cloud)"], lastBackup: daysAgo(1), errors: "" },
  { id: "a2", client: "Acme", server: "A-1", priority: "High", auditor: "Blake", auditDate: daysAgo(40), backupSolutions: ["Veeam (Cloud)", "Carbonite"], lastBackup: daysAgo(45), errors: "job failed" },
  { id: "a3", client: "Acme", server: "A-2", priority: "Low", auditor: "Avery", auditDate: daysAgo(5), backupSolutions: ["Carbonite"], driveState: "Predicted failure", focus: true },
  { id: "b1", client: "Bluebird", server: "B-1", priority: "Medium", auditor: "Casey", auditDate: daysAgo(3), backupSolutions: ["Windows Server Backup"], daysSinceLocal: 41 },
  { id: "b2", client: "Bluebird", server: "B-2", auditor: "Casey", auditDate: daysAgo(9), backupSolutions: ["None"] },
  { id: "c1", client: "Cedar", server: "C-1", priority: "High", auditor: "Drew", auditDate: daysAgo(1), backupSolutions: ["Veeam (Cloud)", "Windows Server Backup"], driveState: "Online, healthy" },
  { id: "c9", client: "Cedar", server: "C-OLD", priority: "Low", auditor: "Drew", auditDate: daysAgo(400), backupSolutions: ["Windows Server Backup"], retired: true },
];
const sel = (o = {}) => Object.fromEntries(FACET_GROUPS.map(g => [g.key, new Set(o[g.key] || [])]));
const ids = r => r.rows.map(x => x.id).sort();
const cnt = (r, g, v) => r.counts[g].get(v) || 0;

// 1. No filters: every active audit, retired left out; total matches.
let r = applyFacets(rows, sel());
eq(ids(r), ["a1", "a2", "a3", "b1", "b2", "c1"], "no filters: all active audits");
ok(r.total === 6, "total counts active audits only");

// 2. OR within a group: two clients show the union.
r = applyFacets(rows, sel({ client: ["Acme", "Cedar"] }));
eq(ids(r), ["a1", "a2", "a3", "c1"], "two clients: union");

// 3. AND across groups: adding a priority narrows it.
r = applyFacets(rows, sel({ client: ["Acme", "Cedar"], priority: ["High"] }));
eq(ids(r), ["a1", "a2", "c1"], "clients AND priority");

// 4. Faceted counts leave out their own group, keep the others.
r = applyFacets(rows, sel({ client: ["Acme"], priority: ["High"] }));
ok(cnt(r, "client", "Acme") === 2, "Acme count: Acme rows that are High");
ok(cnt(r, "client", "Cedar") === 1, "Cedar count ignores the client ticks (Cedar High = 1)");
ok(cnt(r, "client", "Bluebird") === 0, "Bluebird has no High audit: 0");
ok(cnt(r, "priority", "High") === 2 && cnt(r, "priority", "Low") === 1, "priority counts use the client ticks, not their own");
ok(cnt(r, "priority", "") === 0, "no Acme audit lacks a priority");
ok(cnt(r, "sol", "Carbonite") === 1 && cnt(r, "sol", "Veeam (Cloud)") === 2, "solution counts follow both groups");
// a count equals the rows that would show if only that value were ticked in its group
for (const g of FACET_GROUPS) for (const [v] of r.values[g.key]) {
  const alone = applyFacets(rows, sel({ client: ["Acme"], priority: ["High"], [g.key]: [v] }));
  ok(cnt(r, g.key, v) === alone.rows.length, `count of ${g.key}=${JSON.stringify(v)} matches ticking it alone`);
}

// 5. Backup solution: a row matches when it has ANY ticked solution.
r = applyFacets(rows, sel({ sol: ["Carbonite", "None"] }));
eq(ids(r), ["a2", "a3", "b2"], "any ticked solution");

// 6. The search ANDs with everything, and the counts follow it.
r = applyFacets(rows, sel({ client: ["Acme", "Bluebird"] }), "carbonite");
eq(ids(r), ["a2", "a3"], "search ANDs with the client ticks");
ok(cnt(r, "client", "Bluebird") === 0 && cnt(r, "client", "Cedar") === 0, "counts respect the search");
r = applyFacets(rows, sel(), "  FAILED ");
eq(ids(r), ["a2"], "search is trimmed and case-blind (errors field)");

// 7. Retired: hidden unless shown, in rows, counts and total.
r = applyFacets(rows, sel({ client: ["Cedar"] }));
eq(ids(r), ["c1"], "retired hidden by default");
ok(cnt(r, "client", "Cedar") === 1, "retired not counted by default");
r = applyFacets(rows, sel({ client: ["Cedar"] }), "", { retired: true });
eq(ids(r), ["c1", "c9"], "Show retired brings it back");
ok(r.total === 7, "total includes retired when shown");

// 8. Highlighted only.
r = applyFacets(rows, sel(), "", { focus: true });
eq(ids(r), ["a3"], "highlighted only");

// 9. Latest per server: the newest audit of each client + server, picked before the filters (0.18.0).
r = applyFacets(rows, sel(), "", { latest: true });
eq(ids(r), ["a1", "a3", "b1", "b2", "c1"], "latest per server");
ok(r.total === 5, "total counts client + server pairs");
ok(cnt(r, "client", "Acme") === 2, "Acme: two servers, one row each");
ok(cnt(r, "auditor", "Blake") === 0, "Blake's only audit is an older one, so he counts none");
r = applyFacets(rows, sel({ auditor: ["Blake"] }), "", { latest: true });
eq(ids(r), [], "an older audit never comes back through a filter");
r = applyFacets(rows, sel({ look: ["errors"] }), "", { latest: true });
ok(!ids(r).includes("a2"), "errors the newest audit no longer has do not list the server");
r = applyFacets(rows, sel({ look: ["errors"] }), "", {});
ok(ids(r).includes("a2"), "with it off, the older audit's errors are found");
r = applyFacets(rows, sel({ client: ["Acme"] }), "", { latest: true });
ok(r.rows.length === cnt(r, "client", "Acme"), "with latest on, the count matches the rows shown");

// 10. Needs a look uses the table's cell rules.
eq(lookKeys(rows[0]), [], "fresh audit needs nothing");
eq(lookKeys(rows[1]), ["stale", "errors"], "old Veeam backup + errors");
eq(lookKeys(rows[2]), ["bad"], "predicted failure is a problem");
eq(lookKeys(rows[3]), ["stale"], "41 days since local backup is stale");
eq(lookKeys(rows[5]), [], "healthy drive state is not a problem");
r = applyFacets(rows, sel({ look: ["stale", "bad"] }));
eq(ids(r), ["a2", "a3", "b1"], "look values OR together");

// 11. The values each group lists.
const g = k => FACET_GROUPS.find(x => x.key === k);
eq(facetValues(g("client"), rows, sel()).map(x => x[0]), ["Acme", "Bluebird", "Cedar"], "clients A to Z");
eq(facetValues(g("priority"), rows, sel()).map(x => x[1]), ["High", "Medium", "Low", "Not set"], "priorities, then Not set");
eq(facetValues(g("priority"), rows.filter(x => x.priority), sel()).map(x => x[1]), ["High", "Medium", "Low"], "no Not set when every audit has one");
ok(facetValues(g("sol"), [], sel()).length === 5, "the five solutions are always listed");
ok(facetValues(g("client"), rows, sel({ client: ["Gone Ltd"] })).some(x => x[0] === "Gone Ltd"), "a ticked value no audit has still lists");
r = applyFacets(rows, sel({ client: ["Gone Ltd"] }));
ok(r.rows.length === 0 && cnt(r, "client", "Acme") === 3, "a ticked missing value shows nothing; others keep their counts");

const twin = [{ id: "t1", client: "T", server: "S", auditDate: "2026-01-02" }, { id: "t2", client: "T", server: "S", auditDate: "2026-01-02" }, { id: "t3", client: "T", server: "S", auditDate: "2026-01-01" }];
eq(ids(applyFacets(twin, sel(), "", { latest: true })), ["t1", "t2"], "audits sharing the newest date all stay");

// 12. Days since local backup is counted from the Disk 1 date (0.18.0).
const { daysSince, withDerived, cellState, FIELD_BY_KEY } = api;
const localDay = n => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
ok(daysSince(localDay(0)) === 0, "today is 0 days");
ok(daysSince(localDay(31)) === 31, "31 days ago is 31");
ok(daysSince(localDay(200)) === 200, "a clock change in between does not shift the count");
ok(daysSince(localDay(-2)) === null, "a future date gives no count");
for (const v of ["", null, undefined, "VM - N/A", "--"]) ok(daysSince(v) === null, `no count for ${JSON.stringify(v)}`);
ok(withDerived({ disk1Latest: localDay(40), daysSinceLocal: 3 }).daysSinceLocal === 40, "the stored number is ignored");
ok(withDerived({ daysSinceLocal: 3 }).daysSinceLocal === null, "no date, no count");
const dsl = n => cellState(FIELD_BY_KEY.daysSinceLocal, withDerived({ disk1Latest: localDay(n) }).daysSinceLocal).cls;
ok(dsl(30) === "" && dsl(31) === "cell-stale", "amber starts after 30 days");
const hw = v => cellState(FIELD_BY_KEY.hwMonitoring, v).cls;
ok(hw(["OpenManage", "Issue"]) === "cell-bad" && hw(["OpenManage"]) === "" && hw(["VM - N/A"]) === "", "only Issue marks hardware monitoring");

console.log(`filters.test: ${n} checks passed`);
