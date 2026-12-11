// Backup Audits: import header aliases and status glyph mapping.
// Run from the backups folder:  node test/labels.test.mjs
// It evaluates the block between the test-extract markers in index.html on
// its own (lists, FIELDS, LABEL_TO_KEY, STATUS_META), so it tests the code
// that ships, not a copy.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
const block = html.split("/* test-extract:start")[1].split("/* test-extract:end */")[0].replace(/^[^\n]*\n/, "");
const api = new Function(block + "\nreturn { FIELDS, FIELD_BY_KEY, LABEL_TO_KEY, STATUS_OPTS, STATUS_META, statusMeta };")();
const { FIELDS, LABEL_TO_KEY, STATUS_OPTS, STATUS_META, statusMeta } = api;
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

// 1. Every label shipped by 0.14.1 and earlier with an em dash still maps to the same field.
const OLD = {
  "Disk 1 — storage type / destination": "disk1Dest",
  "Rotation Disk 2 — destination": "disk2Dest",
  "Rotation Disk 2 — latest copy": "disk2Latest",
  "Rotation Disk 3 — destination": "disk3Dest",
  "Rotation Disk 3 — latest copy": "disk3Latest",
  "Path 1 — program name": "path1Name",
  "Path 2 — program name": "path2Name",
  "Path 3 — program name": "path3Name",
  "Path 4 — program name": "path4Name",
  "Path 5 — program name": "path5Name",
  "Path 6 — program name": "path6Name",
};
for (const [label, key] of Object.entries(OLD)) ok(LABEL_TO_KEY[label.toLowerCase()] === key, `old header "${label}" should import as ${key}`);

// 2. The new label of each of those fields maps to the same key as its old one.
for (const f of FIELDS.filter(f => f.old)) {
  ok(LABEL_TO_KEY[f.label.toLowerCase()] === f.k, `new label "${f.label}" should map to ${f.k}`);
  ok(LABEL_TO_KEY[f.old.toLowerCase()] === f.k, `old label "${f.old}" should map to ${f.k}`);
}

// 3. Every field's current label resolves, and no label or hint has an em dash.
for (const f of FIELDS) {
  ok(LABEL_TO_KEY[f.label.toLowerCase()] === f.k, `label "${f.label}" should map to ${f.k}`);
  ok(!/—/.test(f.label) && !/—/.test(f.hint || ""), `no em dash in ${f.k}`);
}
// two labels never collide on one header
ok(new Set(FIELDS.map(f => f.label.toLowerCase())).size === FIELDS.length, "labels are unique");

// 4. Status glyphs: every stored value has an icon, a word and a class.
const iconNames = new Set([...html.matchAll(/^\s+"([a-z0-9-]+)": "</gm)].map(m => m[1]));
ok(STATUS_OPTS.length === 4, "four stored status values");
for (const v of STATUS_OPTS) {
  const m = statusMeta(v);
  ok(m && m.icon && m.word && m.cls, `status ${JSON.stringify(v)} has icon, word and class`);
  ok(iconNames.has(m.icon), `icon ${m.icon} is in the ICON map`);
}
ok(Object.keys(STATUS_META).length === STATUS_OPTS.length, "STATUS_META covers exactly the stored values");
ok(statusMeta("✔").word === "Done" && statusMeta("❌").word === "Failed"
  && statusMeta("❗").word === "Needs attention" && statusMeta("--").word === "Not applicable", "status words");
ok(statusMeta("something else") === null, "unknown values are not mapped");

console.log(`labels.test: ${n} checks passed`);
