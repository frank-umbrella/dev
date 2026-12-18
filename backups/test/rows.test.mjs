// Backup Audits: the pure parts of Compact rows and the expanded row (0.17.0).
// Run from the backups folder:  node test/rows.test.mjs
// It evaluates the test-extract block (lists, FIELDS) and the rows-extract
// block (short solution names, long fields, chip fitting, earlier audits)
// from index.html on their own, so it tests the code that ships.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
const cut = (start, end) => html.split(start)[1].split(end)[0].replace(/^[^\n]*\n/, "");
const labels = cut("/* test-extract:start", "/* test-extract:end */");
const rows = cut("/* rows-extract:start", "/* rows-extract:end */");
const api = new Function(labels + "\n" + rows + "\nreturn { BACKUP_SOLUTIONS, FIELDS, SOL_SHORT, solShort, LONG_KEYS, longFields, cutPairs, fitChips, earlierCount };")();
const { BACKUP_SOLUTIONS, FIELDS, solShort, LONG_KEYS, longFields, cutPairs, fitChips, earlierCount } = api;
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); n++; };

// 1. Short names: every solution has one, they are short, and unknown values pass through.
eq(BACKUP_SOLUTIONS.map(solShort), ["Carbonite", "Veeam Cloud", "Veeam USB", "WSB", "None"], "short chip labels");
ok(BACKUP_SOLUTIONS.every(s => solShort(s).length <= 11), "every short label is at most 11 characters");
eq(solShort("Something else"), "Something else", "an unknown solution keeps its own name");
ok(!/[\u2014\u2013]/.test(BACKUP_SOLUTIONS.map(solShort).join(" ")), "no dashes in the short labels");

// 2. Long fields: Errors, drive state, Notes first, then any other long-text field; empty ones left out.
eq(LONG_KEYS.slice(0, 3), ["errors", "driveState", "notes"], "long fields lead with errors, drive state, notes");
ok(FIELDS.filter(f => f.t === "textarea").every(f => LONG_KEYS.includes(f.k)), "every long-text field is listed");
eq(longFields({ errors: "", driveState: "Online", notes: "  " }), [["driveState", "Online"]], "empty and blank values are left out");
eq(longFields({ errors: "Job failed", notes: "Swapped disks" }).map(x => x[0]), ["errors", "notes"], "order kept");
eq(longFields(null), [], "no record, no fields");

// 3. The expanded row repeats only the cut cells, in column order, and not the long ones it already shows.
const cols = ["client", "server", "backupSolutions", "driveState", "errors"];
eq(cutPairs(cols, new Set(["errors", "server", "backupSolutions"]), { errors: "x" }), ["server", "backupSolutions"], "errors shown in the long block, not twice");
eq(cutPairs(cols, new Set(["driveState"]), { driveState: "" }), ["driveState"], "an empty long field does not hide its cut cell");
eq(cutPairs(cols, new Set(), {}), [], "nothing cut, nothing repeated");

// 4. Chip fitting: all when they fit, otherwise as many as fit beside "+N".
const plus = () => 30;
eq(fitChips([80, 70], 160, 4, plus), 2, "two chips that fit exactly with the gap");
eq(fitChips([80, 70, 60], 160, 4, plus), 1, "three do not fit: one chip and +2");
eq(fitChips([80, 70, 60], 200, 4, plus), 2, "room for two and +1");
eq(fitChips([80, 70, 60], 218, 4, plus), 3, "all three fit exactly");
eq(fitChips([200, 70], 150, 4, plus), 0, "a first chip wider than the room: only +2");
eq(fitChips([], 100, 4, plus), 0, "no chips");
eq(fitChips([50], 10, 4, plus), 0, "a lone chip wider than the room is hidden behind +1");

// 5. Earlier audits: same client and server, strictly older date.
const a = [
  { id: "1", client: "Acme", server: "S1", auditDate: "2026-12-01" },
  { id: "2", client: "Acme", server: "S1", auditDate: "2026-11-01" },
  { id: "3", client: "Acme", server: "S1", auditDate: "2026-10-01" },
  { id: "4", client: "Acme", server: "S2", auditDate: "2026-09-01" },
  { id: "5", client: "Other", server: "S1", auditDate: "2026-09-01" },
];
eq(earlierCount(a, a[0]), 2, "two earlier audits of Acme S1");
eq(earlierCount(a, a[2]), 0, "the oldest has none");
eq(earlierCount(a, { id: "9", client: "Acme", server: "S1" }), 0, "no audit date, no count");

console.log(`rows.test.mjs: ${n} checks passed`);
