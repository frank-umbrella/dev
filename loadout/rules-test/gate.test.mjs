// Loadout 0.20.0 (PLAN 36): who can open Loadout and Maps. The rules test.
//
// WHAT IT PROVES
// The Firestore rules in T:/ClaudeCodeRepo/work/watchtower/firestore.rules,
// loaded into the Firestore emulator, allow and refuse exactly what PLAN 36
// says, for every person in every switch state:
//   persona: admin, owner (the admin the rules call backupsOwner), manager,
//            warehouse, tech, accounting, board, paused, a brand-new account
//            with no roster entry, and an account outside the company domain
//   state:   own switch on (default off), own switch off (default on), no
//            switch + default on (no gate doc at all: the "all on" state),
//            no switch + default off, and the rollout state (default Loadout
//            off, Maps on)
//   operation: about 75 reads, list queries and writes, including the
//            batched writes that already use get() / getAfter() (an order line
//            with its order, a tech's return from a client: ticket line and
//            shelf stock in one batch), the roster and gate rules, and the
//            owner-only changes to admins (PLAN 36.10).
// Every expected result comes from a small model of PLAN 36 (expected()
// below). On top of that, the "all on" state is compared with BASELINE: what
// the rules of Loadout 0.19.1 (before the gate) allowed for the same table.
// The only differences allowed are the ones PLAN 36 makes on purpose, listed
// in documentedChange(): a paused account no longer reads, a self-created
// entry may not carry `apps`, only an admin writes the gate doc and its shape
// is checked, and only the owner changes an admin.
//
// After the table, Access Portal 0.3.0 (PLAN 36.16), Sign out everywhere: a
// stamped person's stale sign-in (token auth_time not after signOutAt) is
// refused what it had, the same person signed in again is allowed, the own
// entry stays readable, only an admin (the owner, for an admin) writes the
// stamp, and a self-created entry cannot carry it. token() takes auth_time.
//
// Then Backup Audits 0.9.0 (Access Portal 0.4.2, PLAN 36.19), key "backups":
// the audits, the Activity log and the viewer list open for the owner (even
// with no roster entry), an admin, or a person who is not paused or stale
// and whose own switch is on, or who has none while gate.backups is on. A
// missing gate.backups, or no gate doc, means off. Also the Activity
// allowlist, the owner-only writes, the ungated preferences doc, the roster
// entry the app writes, and that the backups key moves nothing in Loadout
// or Maps. The matrix above runs unchanged, so Loadout and Maps are checked
// against the same expectations as before.
//
// Before the table it checks that the emulator really applies the rules and
// the test tokens: no token is refused, a token from outside the domain is
// refused, a company token is allowed, and an accounting account creating a
// product is refused (that one passes only when the rules file is loaded; an
// emulator without rules lets every write through).
//
// HOW TO RUN (Node 18 or later, no npm packages)
//   cd T:\ClaudeCodeRepo\work\watchtower
//   firebase emulators:exec --only firestore --project demo-loadout "node T:/ClaudeCodeRepo/devriz/loadout/rules-test/gate.test.mjs"
// emulators:exec sets FIRESTORE_EMULATOR_HOST; without it the test uses
// 127.0.0.1:8281. To use another emulator config (other ports), add
// --config <path to its firebase.json>; its "firestore.rules" must point at
// the rules file above, or no rules load and the sanity checks fail.
// Without the firebase CLI (nothing downloaded), start the cached emulator jar
// yourself, then run node as above:
//   java -jar %USERPROFILE%/.cache/firebase/emulators/cloud-firestore-emulator-v1.21.0.jar
//        --host 127.0.0.1 --port 8281 --rules T:/ClaudeCodeRepo/work/watchtower/firestore.rules
// RULES_FILE=<path> points the owner lookup at another rules file (for a
// control run against older rules loaded into the emulator).
// It only ever talks to an emulator on this computer (it stops if the host is
// not 127.0.0.1 or localhost) and a demo-* project, and it wipes that
// emulator's data at the start.
// Options: --quiet (no matrix), --record (print the "all on" results in the
// BASELINE format; used once against the 0.19.1 rules to make BASELINE).
// Exit code 0 when everything passes, 1 otherwise.
//
// The owner's address is read from the rules file (backupsOwnerEmail(), or
// the literal in backupsOwner() in older files), so it is not written here.
// Every other person is made up.

import { readFileSync } from "node:fs";

const ARGS = new Set(process.argv.slice(2));
const QUIET = ARGS.has("--quiet"), RECORD = ARGS.has("--record");
const PROJECT = (process.env.GCLOUD_PROJECT || "").startsWith("demo-") ? process.env.GCLOUD_PROJECT : "demo-loadout";
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8281";
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) { console.error("Refusing to run: " + HOST + " is not an emulator on this computer."); process.exit(2); }
const DB = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `http://${HOST}/v1/${DB}`;
const RULES_FILE = process.env.RULES_FILE || "T:/ClaudeCodeRepo/work/watchtower/firestore.rules";

function ownerEmail() {
  const src = readFileSync(RULES_FILE, "utf8");
  const m = src.match(/function backupsOwnerEmail\(\)\s*\{\s*return '([^']+)'/) || src.match(/function backupsOwner\(\)[\s\S]*?email\.lower\(\) == '([^']+)'/);
  if (!m) throw new Error("Could not find the owner's address in " + RULES_FILE);
  return m[1];
}
const OWNER_EMAIL = ownerEmail();
const DOMAIN = "@umbrellaautomation.com";

// ---------- Firestore REST ----------
const enc = v => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : { mapValue: { fields: fieldsOf(v) } };
const fieldsOf = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
// an unsigned ID token: the Firestore emulator accepts alg "none".
// authTime (seconds) is when the person signed in; Sign out everywhere (36.16) compares it with signOutAt.
function token(uid, email, authTime) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: "none", typ: "JWT" }) + "." + b64({
    iss: "https://securetoken.google.com/" + PROJECT, aud: PROJECT, auth_time: authTime || now, iat: now, exp: now + 3600,
    sub: uid, user_id: uid, email, email_verified: true,
    firebase: { identities: { email: [email] }, sign_in_provider: "google.com" }
  }) + ".";
}
async function call(method, url, tok, body) {
  const headers = { "Content-Type": "application/json" };
  if (tok) headers.Authorization = "Bearer " + tok;
  const r = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
}
const ADMIN_TOKEN = "owner"; // the emulator's rules bypass, for seeding only
const seed = async (p, obj) => { const r = await call("PATCH", BASE + "/" + p, ADMIN_TOKEN, { fields: fieldsOf(obj) }); if (r.status !== 200) throw new Error("seed " + p + " " + r.status + " " + r.text); };
const wipe = async p => { const r = await call("DELETE", BASE + "/" + p, ADMIN_TOKEN); if (r.status !== 200) throw new Error("delete " + p + " " + r.status); };
const mask = keys => keys.map(k => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");

// what a person can do through the REST API
function client(tok) {
  return {
    get: p => call("GET", BASE + "/" + p, tok),
    list: p => call("GET", BASE + "/" + p + "?pageSize=300", tok),
    query: (coll, field, value) => call("POST", BASE + ":runQuery", tok, { structuredQuery: {
      from: [{ collectionId: coll }], where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: enc(value) } } } }),
    create: (p, obj) => call("PATCH", BASE + "/" + p + "?currentDocument.exists=false", tok, { fields: fieldsOf(obj) }),
    update: (p, obj) => call("PATCH", BASE + "/" + p + "?" + mask(Object.keys(obj)) + "&currentDocument.exists=true", tok, { fields: fieldsOf(obj) }),
    set: (p, obj) => call("PATCH", BASE + "/" + p, tok, { fields: fieldsOf(obj) }),
    remove: p => call("DELETE", BASE + "/" + p + "?currentDocument.exists=true", tok),
    // batched updates in one commit: [[path, fields], ...]
    commit: writes => call("POST", BASE + ":commit", tok, { writes: writes.map(([p, obj]) => ({
      update: { name: DB + "/" + p, fields: fieldsOf(obj) }, updateMask: { fieldPaths: Object.keys(obj) }, currentDocument: { exists: true } })) }),
    // one update with server timestamps, as the Access Portal writes it: fields, plus the keys in stampKeys set to the request time
    stamp: (p, obj, stampKeys) => call("POST", BASE + ":commit", tok, { writes: [{
      update: { name: DB + "/" + p, fields: fieldsOf(obj) }, updateMask: { fieldPaths: Object.keys(obj) }, currentDocument: { exists: true },
      updateTransforms: stampKeys.map(k => ({ fieldPath: k, setToServerValue: "REQUEST_TIME" })) }] }),
    // removes the listed fields (an update mask naming them with no value)
    clear: (p, keys) => call("PATCH", BASE + "/" + p + "?" + mask(keys) + "&currentDocument.exists=true", tok, { fields: {} })
  };
}
// allowed: the rules let the request through (a GET of a missing doc is 404, still allowed)
function verdict(r, isGet) {
  if (r.status === 403 || /PERMISSION_DENIED/.test(r.text)) return "deny";
  if (r.status === 200 || (isGet && r.status === 404)) return "allow";
  return "error " + r.status + " " + r.text.slice(0, 160);
}

// ---------- people ----------
// key, uid, email, role on the roster (null: no entry), paused
const PERSONAS = [
  { key: "admin", uid: "u-admin", email: "admin.one" + DOMAIN, role: "admin" },
  { key: "owner", uid: "u-owner", email: OWNER_EMAIL, role: "admin" },
  { key: "manager", uid: "u-manager", email: "manager.one" + DOMAIN, role: "manager" },
  { key: "warehouse", uid: "u-warehouse", email: "warehouse.one" + DOMAIN, role: "warehouse" },
  { key: "tech", uid: "u-tech", email: "tech.one" + DOMAIN, role: "tech" },
  { key: "acct", uid: "u-acct", email: "accounting.one" + DOMAIN, role: "accounting" },
  { key: "board", uid: "u-board", email: "board.one" + DOMAIN, role: "board" },
  { key: "paused", uid: "u-paused", email: "paused.one" + DOMAIN, role: "tech", paused: true },
  { key: "new", uid: "u-new", email: "new.one" + DOMAIN, role: null },
  { key: "out", uid: "u-out", email: "someone@example.com", role: null, outside: true }
];
const P = Object.fromEntries(PERSONAS.map(p => [p.key, p]));
// the role the rules see: no entry = tech, paused = none
const ruleRole = p => p.outside ? null : p.paused ? "none" : (p.role || "tech");

// ---------- switch states ----------
const STATES = [
  { key: "own_on", label: "own switch on, default off", apps: { inventory: true, maps: true }, gate: { inventory: false, maps: false } },
  { key: "own_off", label: "own switch off, default on (no gate doc)", apps: { inventory: false, maps: false }, gate: null },
  { key: "all_on", label: "no switch, default on (no gate doc): the 0.19.1 baseline", apps: null, gate: null },
  { key: "def_off", label: "no switch, default off", apps: null, gate: { inventory: false, maps: false } },
  { key: "rollout", label: "no switch, default Loadout off and Maps on", apps: null, gate: { inventory: false, maps: true } }
];
async function seedState(st) {
  for (const p of PERSONAS) {
    if (!p.role) { await wipe("loadout_users/" + p.uid); continue; }
    const d = { email: p.email.toLowerCase(), name: p.key + " test", role: p.role, active: !p.paused, confirmed: true };
    if (st.apps) d.apps = Object.assign({}, st.apps);
    await seed("loadout_users/" + p.uid, d);
  }
  if (st.gate) await seed("loadout_settings/gate", Object.assign({}, st.gate)); else await wipe("loadout_settings/gate");
}

// ---------- the model of PLAN 36 ----------
function switchOn(p, st, app) {
  if (p.role && st.apps && app in st.apps) return st.apps[app];
  return st.gate && app in st.gate ? st.gate[app] : true;
}
function gateOk(p, st, app) {
  const r = ruleRole(p);
  if (r === null) return false;
  if (r === "admin") return true;
  if (r === "none") return false;
  return switchOn(p, st, app);
}
const invRead = (p, st) => !p.outside && (gateOk(p, st, "inventory") || ruleRole(p) === "board");
const mapsRead = (p, st) => ["admin", "manager", "warehouse", "tech", "accounting"].includes(ruleRole(p)) && gateOk(p, st, "maps");
const TECHW = ["admin", "manager", "warehouse", "tech"], WRITER = ["admin", "manager", "warehouse"], BOSS = ["admin", "manager"], ADMIN = ["admin"];
function expected(op, p, st) {
  if (p.outside) return false;
  const r = ruleRole(p);
  const base = typeof op.base === "function" ? op.base(p) : op.base === "all" ? true : op.base.includes(r);
  if (!base) return false;
  switch (op.gate) {
    case "invRead": return invRead(p, st);
    case "inv": return gateOk(p, st, "inventory");
    case "maps": return gateOk(p, st, "maps");
    case "mapsRead": return mapsRead(p, st);
    case "either": return invRead(p, st) || mapsRead(p, st);
    case "none": return true;
  }
  throw new Error("op " + op.name + ": unknown gate " + op.gate);
}
// where PLAN 36 changes 0.19.1 on purpose, in the "all on" state
function documentedChange(op, p) {
  if (p.key === "paused" && ["invRead", "either"].includes(op.gate)) return "a paused account no longer reads (36.1)";
  if (op.changed && op.changed.who.includes(p.key)) return op.changed.why;
  return null;
}

// ---------- world data ----------
const T0 = new Date("2026-11-01T12:00:00Z");
const WORLD = {
  "loadout_products/p1": { name: "Cable", sku: "C1", onHand: 10, updatedAt: T0 },
  "loadout_items/i1": { productId: "p1", status: "in", updatedAt: T0 },
  "loadout_containers/c1": { productId: "p1", ftLeft: 900, status: "open", createdAt: T0 },
  "loadout_movements/m1": { by: "x" + DOMAIN, kind: "cut", at: T0 },
  "loadout_locations/bay1": { name: "Bay 1", kind: "bay" },
  "loadout_locations/shelf1": { name: "Shelf 1", kind: "shelf" },
  "loadout_stock/p1__bay1": { productId: "p1", locationId: "bay1", qty: 50, updatedAt: T0 },
  "loadout_proposals/pr1": { name: "Proposal" },
  "loadout_tickets/t1": { status: "open", summary: "" },
  "loadout_tickets/t1/lines/l1": { productId: "p1", qtyStaged: 0, qtyDelivered: 0, qtyReturned: 0 },
  "loadout_orders/o1": { status: "ordered", vendor: "V" },
  "loadout_orders/o1/lines/ol1": { productId: "p1", qty: 1 },
  "loadout_shipments/sh1": { orderId: "o1" },
  "loadout_clients/cl1": { name: "Test client", archived: false },
  "loadout_jobs/j1": { name: "Job", clientId: "cl1" },
  "loadout_settings/general": { vendors: ["V"], currency: "USD", access: {} },
  "loadout_settings/board": { ticketIds: [] },
  "loadout_maps/mp1": { name: "Map", clientId: "cl1", createdBy: "x" },
  "loadout_map_items/mi1": { mapId: "mp1", sheetId: "s1", type: "ap", x: 0.5, y: 0.5, size: 1, createdBy: "x" },
  "loadout_users/u-t-tech": { email: "target.tech" + DOMAIN, name: "Target tech", role: "tech", active: true, confirmed: true }
};
async function seedWorld() { for (const [p, d] of Object.entries(WORLD)) await seed(p, d); }
// an update must change something: a write of the value already there changes
// no keys, and loadoutOnly() passes on an empty change. So each update to a
// shared doc starts from the seeded version.
const fresh = path => () => seed(path, WORLD[path]);
// targets of the people operations, reset before each of those cases
async function seedTargets() {
  await seed("loadout_users/u-t-tech", { email: "target.tech" + DOMAIN, name: "Target tech", role: "tech", active: true, confirmed: false });
  await seed("loadout_users/u-t-mgr", { email: "target.manager" + DOMAIN, name: "Target manager", role: "manager", active: true, confirmed: true });
  await seed("loadout_users/u-t-admin", { email: "target.admin" + DOMAIN, name: "Target admin", role: "admin", active: true, confirmed: true });
}

// ---------- the operations ----------
const now = () => new Date();
const R = (name, path, gate = "invRead", base = "all") => ({ name, base, gate, group: "read", run: c => c.get(path), isGet: true });
const L = (name, path, gate = "invRead", base = "all") => ({ name, base, gate, group: "list", run: c => c.list(path) });
const OWNER_ONLY = p => p.key === "owner";
const HAS_ENTRY = PERSONAS.filter(p => p.role).map(p => p.key); // own-entry updates need an entry
const ADMIN_ANY = p => ruleRole(p) === "admin";
const OPS = [
  // reads and list queries of inventory data
  R("get product", "loadout_products/p1"), L("list products", "loadout_products"),
  R("get item", "loadout_items/i1"), R("get box", "loadout_containers/c1"),
  R("get movement", "loadout_movements/m1"), L("list movements", "loadout_movements"),
  R("get stock", "loadout_stock/p1__bay1"), L("list stock", "loadout_stock"),
  R("get location", "loadout_locations/bay1"), R("get proposal", "loadout_proposals/pr1"),
  R("get job ticket", "loadout_tickets/t1"), L("list job tickets", "loadout_tickets"),
  L("list ticket lines", "loadout_tickets/t1/lines"),
  R("get order", "loadout_orders/o1"), L("list orders", "loadout_orders"), L("list order lines", "loadout_orders/o1/lines"),
  R("get shipment", "loadout_shipments/sh1"),
  R("get settings/general", "loadout_settings/general"), L("list settings", "loadout_settings"),
  // roster
  R("get own entry", "{me}", "none"),
  R("get another entry", "loadout_users/u-t-tech"), L("list people", "loadout_users"),
  // gate doc
  R("get settings/gate", "loadout_settings/gate", "none"),
  // clients and jobs: inventory gate OR Maps gate
  R("get client", "loadout_clients/cl1", "either"), L("list clients", "loadout_clients", "either"),
  { name: "query jobs by client", base: "all", gate: "either", group: "list", run: c => c.query("loadout_jobs", "clientId", "cl1") },
  // Maps reads
  R("get map", "loadout_maps/mp1", "mapsRead", ["admin", "manager", "warehouse", "tech", "accounting"]),
  L("list maps", "loadout_maps", "mapsRead", ["admin", "manager", "warehouse", "tech", "accounting"]),
  { name: "query map items", base: ["admin", "manager", "warehouse", "tech", "accounting"], gate: "mapsRead", group: "list", run: c => c.query("loadout_map_items", "mapId", "mp1") },

  // inventory writes
  { name: "create movement (own name)", base: TECHW, gate: "inv", group: "write", run: c => c.create("loadout_movements/mv-" + c.n, { by: c.email.toLowerCase(), kind: "cut", at: now() }) },
  { name: "create product", base: WRITER, gate: "inv", group: "write", run: c => c.create("loadout_products/np-" + c.n, { name: "New", onHand: 0 }) },
  { name: "tech fields on an item", base: TECHW, gate: "inv", group: "write", prep: fresh("loadout_items/i1"), run: c => c.update("loadout_items/i1", { status: "out", updatedAt: now() }) },
  { name: "tech fields on a box", base: TECHW, gate: "inv", group: "write", prep: fresh("loadout_containers/c1"), run: c => c.update("loadout_containers/c1", { ftLeft: 850 }) },
  { name: "onHand on a product", base: TECHW, gate: "inv", group: "write", prep: fresh("loadout_products/p1"), run: c => c.update("loadout_products/p1", { onHand: 9, updatedAt: now() }) },
  { name: "label stamp on a location", base: TECHW, gate: "inv", group: "write", prep: fresh("loadout_locations/bay1"), run: c => c.update("loadout_locations/bay1", { labelPrintedAt: now(), labelPrintedBy: c.uid, labelPrintedByName: "x" }) },
  { name: "tech fields on a job ticket", base: TECHW, gate: "inv", group: "write", prep: fresh("loadout_tickets/t1"), run: c => c.update("loadout_tickets/t1", { status: "staged", updatedAt: now() }) },
  { name: "stage a ticket line", base: TECHW, gate: "inv", group: "write", prep: fresh("loadout_tickets/t1/lines/l1"), run: c => c.update("loadout_tickets/t1/lines/l1", { qtyStaged: 1, updatedAt: now() }) },
  // PLAN 38.9: a tech changes counts in a staging area only (pick up, deliver, bring back)
  { name: "lower a stock count", base: WRITER, gate: "inv", group: "write",
    changed: { who: ["tech", "new"], why: "a tech may not lower a shelf count (38.9)" },
    prep: n => seed("loadout_stock/p1__s" + n, { productId: "p1", locationId: "shelf1", qty: 5, updatedAt: T0 }),
    run: c => c.update("loadout_stock/p1__s" + c.n, { qty: 4, updatedAt: now() }) },
  { name: "lower a stock count in a staging area", base: TECHW, gate: "inv", group: "write",
    prep: n => seed("loadout_stock/p1__b" + n, { productId: "p1", locationId: "bay1", qty: 5, updatedAt: T0 }),
    run: c => c.update("loadout_stock/p1__b" + c.n, { qty: 4, updatedAt: now() }) },
  { name: "raise a stock count in a staging area", base: TECHW, gate: "inv", group: "write",
    prep: n => seed("loadout_stock/p1__b" + n, { productId: "p1", locationId: "bay1", qty: 5, updatedAt: T0 }),
    run: c => c.update("loadout_stock/p1__b" + c.n, { qty: 6, updatedAt: now() }) },
  { name: "raise a shelf count with no return", base: WRITER, gate: "inv", group: "write",
    prep: n => seed("loadout_stock/p1__s" + n, { productId: "p1", locationId: "shelf1", qty: 5, updatedAt: T0 }),
    run: c => c.update("loadout_stock/p1__s" + c.n, { qty: 6, updatedAt: now() }) },
  // the whole pick-up as the app writes it: line, unit, staging count, on hand, movement
  { name: "BATCH pick up from staging", base: TECHW, gate: "inv", group: "batch",
    prep: async n => {
      await seed("loadout_tickets/pk" + n, { status: "staged" });
      await seed("loadout_tickets/pk" + n + "/lines/pl", { productId: "p1", qtyStaged: 3, qtyPickedUp: 0 });
      await seed("loadout_items/pi" + n, { productId: "p1", status: "staged", locationId: "bay1", updatedAt: T0 });
      await seed("loadout_stock/p1__b" + n, { productId: "p1", locationId: "bay1", qty: 5, updatedAt: T0 });
      await fresh("loadout_products/p1")();
    },
    run: c => c.commit([
      ["loadout_tickets/pk" + c.n + "/lines/pl", { qtyPickedUp: 3, pickedUpAt: now(), pickedUpBy: c.uid, pickedUpByName: "x" }],
      ["loadout_items/pi" + c.n, { status: "checked_out", holderUid: c.uid, holderName: "x", locationId: null, locationName: null, checkedOutAt: now(), updatedAt: now() }],
      ["loadout_stock/p1__b" + c.n, { qty: 3, updatedAt: now() }],
      ["loadout_products/p1", { onHand: 7, updatedAt: now() }]
    ]) },
  { name: "start a stock count in a bay", base: TECHW, gate: "inv", group: "write",
    prep: n => seed("loadout_locations/bayn" + n, { name: "Bay", kind: "bay" }),
    run: c => c.create("loadout_stock/p1__bayn" + c.n, { productId: "p1", productName: "Cable", locationId: "bayn" + c.n, locationName: "Bay", qty: 2, updatedAt: now() }) },
  { name: "BATCH return from a client (line + shelf stock)", base: TECHW, gate: "inv", group: "batch",
    prep: async n => {
      await seed("loadout_tickets/rt" + n, { status: "delivered" });
      await seed("loadout_tickets/rt" + n + "/lines/rl", { productId: "p1", qtyDelivered: 5, qtyReturned: 0 });
      await seed("loadout_stock/p1__shelf1r" + n, { productId: "p1", locationId: "shelf1", qty: 3, updatedAt: T0 });
    },
    run: c => c.commit([
      ["loadout_tickets/rt" + c.n + "/lines/rl", { qtyReturned: 2, returnedAt: now(), returnedBy: c.uid, returnedByName: "x" }],
      ["loadout_stock/p1__shelf1r" + c.n, { qty: 5, updatedAt: now(), returnTicketId: "rt" + c.n, returnLineId: "rl" }]
    ]) },
  { name: "create a draft order", base: WRITER, gate: "inv", group: "write", run: c => c.create("loadout_orders/no-" + c.n, { status: "draft", vendor: "V" }) },
  { name: "approve an order", base: BOSS, gate: "inv", group: "write",
    prep: n => seed("loadout_orders/ap" + n, { status: "draft", vendor: "V" }),
    run: c => c.update("loadout_orders/ap" + c.n, { approvedAt: now(), approvedBy: c.uid, approvedByName: "x" }) },
  { name: "BATCH order line + clear approval (getAfter)", base: WRITER, gate: "inv", group: "batch",
    prep: async n => {
      await seed("loadout_orders/ob" + n, { status: "draft", vendor: "V", approvedAt: T0, approvedBy: "x", approvedByName: "x" });
      await seed("loadout_orders/ob" + n + "/lines/l", { productId: "p1", qty: 1 });
    },
    run: c => c.commit([
      ["loadout_orders/ob" + c.n, { approvedAt: null, approvedBy: null, approvedByName: null }],
      ["loadout_orders/ob" + c.n + "/lines/l", { qty: 2 }]
    ]) },
  { name: "create a client (wildcard)", base: WRITER, gate: "inv", group: "write", run: c => c.create("loadout_clients/nc-" + c.n, { name: "New client" }) },
  { name: "add a ticket line (wildcard sub)", base: WRITER, gate: "inv", group: "write", run: c => c.create("loadout_tickets/t1/lines/nl-" + c.n, { productId: "p1", qtyStaged: 0 }) },
  { name: "settings/board pin tickets", base: WRITER, gate: "inv", group: "write", prep: fresh("loadout_settings/board"), run: c => c.update("loadout_settings/board", { ticketIds: ["t1"], updatedAt: now() }) },
  { name: "settings/general vendors", base: WRITER, gate: "inv", group: "write", prep: fresh("loadout_settings/general"), run: c => c.update("loadout_settings/general", { vendors: ["V", "W"], updatedAt: now() }) },
  { name: "settings/general other field", base: BOSS, gate: "inv", group: "write", prep: fresh("loadout_settings/general"), run: c => c.update("loadout_settings/general", { currency: "CAD" }) },
  { name: "settings/general access map", base: ADMIN, gate: "inv", group: "write", prep: fresh("loadout_settings/general"), run: c => c.update("loadout_settings/general", { access: { tech: ["home"] } }) },
  { name: "settings/labels (other doc)", base: BOSS, gate: "inv", group: "write", run: c => c.set("loadout_settings/labels", { size: "small" }) },
  { name: "settings/importMap", base: WRITER, gate: "inv", group: "write", run: c => c.set("loadout_settings/importMap", { cols: ["a"] }) },
  { name: "settings/counters next PO", base: WRITER, gate: "inv", group: "write",
    prep: () => seed("loadout_settings/counters", { po: 1 }),
    run: c => c.update("loadout_settings/counters", { po: 2, updatedAt: now() }) },

  // Maps writes
  { name: "create a map item (own name)", base: TECHW, gate: "maps", group: "write",
    run: c => c.create("loadout_map_items/ni-" + c.n, { mapId: "mp1", sheetId: "s1", type: "ap", x: 0.2, y: 0.2, size: 1, createdBy: c.uid }) },
  { name: "move a map item", base: TECHW, gate: "maps", group: "write", prep: fresh("loadout_map_items/mi1"),
    run: c => c.update("loadout_map_items/mi1", { mapId: "mp1", sheetId: "s1", type: "ap", x: 0.3, y: 0.3, size: 1 }) },
  { name: "delete a map", base: TECHW, gate: "maps", group: "write",
    prep: n => seed("loadout_maps/dm" + n, { name: "Gone", createdBy: "x" }),
    run: c => c.remove("loadout_maps/dm" + c.n) },

  // roster: the person's own entry
  { name: "self update lastSeen + name", base: p => !!p.role, only: HAS_ENTRY, gate: "none", group: "people", state: true,
    run: c => c.update("{me}", { lastSeen: now(), name: "Renamed" }) },
  { name: "self create (role tech)", base: p => p.key === "new", only: ["new", "out"], gate: "none", group: "people", state: true,
    run: c => c.create("{me}", { email: c.email.toLowerCase(), name: "New", role: "tech", active: true, confirmed: false, addedBy: "self-sign-in" }) },
  { name: "self create carrying apps", base: () => false, only: ["new", "out"], gate: "none", group: "people", state: true,
    changed: { who: ["new"], why: "a self-created entry may not carry apps (36.3)" },
    run: c => c.create("{me}", { email: c.email.toLowerCase(), name: "New", role: "tech", active: true, apps: { inventory: true } }) },
  { name: "own switches (apps) on own entry", base: OWNER_ONLY, only: HAS_ENTRY, gate: "none", group: "people", state: true,
    changed: { who: ["admin"], why: "an admin's entry changes only by the owner (36.10)" },
    run: c => c.update("{me}", { apps: { inventory: true, maps: true, reports: true } }) },
  { name: "own role changed (to manager, or warehouse for a manager)", base: OWNER_ONLY, only: HAS_ENTRY, gate: "none", group: "people", state: true,
    changed: { who: ["admin"], why: "an admin's entry changes only by the owner (36.10)" },
    run: c => c.update("{me}", { role: c.persona.role === "manager" ? "warehouse" : "manager" }) },
  { name: "pause own entry (un-pause for paused)", base: OWNER_ONLY, only: HAS_ENTRY, gate: "none", group: "people", state: true,
    changed: { who: ["admin"], why: "an admin's entry changes only by the owner (36.10)" },
    run: c => c.update("{me}", { active: !!c.persona.paused }) },
  // roster: other people
  { name: "switches (apps) on a tech", base: ADMIN_ANY, gate: "none", group: "people", prep: seedTargets,
    run: c => c.update("loadout_users/u-t-tech", { apps: { inventory: false, maps: true } }) },
  { name: "change a tech's role to warehouse", base: ADMIN_ANY, gate: "none", group: "people", prep: seedTargets,
    run: c => c.update("loadout_users/u-t-tech", { role: "warehouse" }) },
  { name: "change a manager's role to accounting", base: ADMIN_ANY, gate: "none", group: "people", prep: seedTargets,
    run: c => c.update("loadout_users/u-t-mgr", { role: "accounting" }) },
  { name: "confirm a tech", base: ADMIN_ANY, gate: "none", group: "people", prep: seedTargets,
    run: c => c.update("loadout_users/u-t-tech", { confirmed: true }) },
  { name: "pause a tech", base: ADMIN_ANY, gate: "none", group: "people", prep: seedTargets,
    run: c => c.update("loadout_users/u-t-tech", { active: false }) },
  { name: "delete a tech's entry", base: ADMIN_ANY, gate: "none", group: "people", prep: seedTargets,
    run: c => c.remove("loadout_users/u-t-tech") },
  { name: "add a person as tech", base: ADMIN_ANY, gate: "none", group: "people",
    run: c => c.create("loadout_users/added-" + c.n, { email: "added" + c.n + DOMAIN, name: "Added", role: "tech", active: true }) },
  { name: "promote a tech to admin", base: OWNER_ONLY, gate: "none", group: "people", prep: seedTargets,
    changed: { who: ["admin"], why: "making an admin needs the owner (36.10)" },
    run: c => c.update("loadout_users/u-t-tech", { role: "admin" }) },
  { name: "add a person as admin", base: OWNER_ONLY, gate: "none", group: "people",
    changed: { who: ["admin"], why: "making an admin needs the owner (36.10)" },
    run: c => c.create("loadout_users/addedadm-" + c.n, { email: "addedadm" + c.n + DOMAIN, name: "Added", role: "admin", active: true }) },
  { name: "demote another admin", base: OWNER_ONLY, gate: "none", group: "people", prep: seedTargets,
    changed: { who: ["admin"], why: "an admin's entry changes only by the owner (36.10)" },
    run: c => c.update("loadout_users/u-t-admin", { role: "tech" }) },
  { name: "pause another admin", base: OWNER_ONLY, gate: "none", group: "people", prep: seedTargets,
    changed: { who: ["admin"], why: "an admin's entry changes only by the owner (36.10)" },
    run: c => c.update("loadout_users/u-t-admin", { active: false }) },
  { name: "switches (apps) on another admin", base: OWNER_ONLY, gate: "none", group: "people", prep: seedTargets,
    changed: { who: ["admin"], why: "an admin's entry changes only by the owner (36.10)" },
    run: c => c.update("loadout_users/u-t-admin", { apps: { inventory: false } }) },
  { name: "delete another admin's entry", base: OWNER_ONLY, gate: "none", group: "people", prep: seedTargets,
    changed: { who: ["admin"], why: "an admin's entry changes only by the owner (36.10)" },
    run: c => c.remove("loadout_users/u-t-admin") },
  { name: "change the owner's entry", base: OWNER_ONLY, gate: "none", group: "people", state: true,
    changed: { who: ["admin"], why: "the owner's entry changes only by the owner (36.10)" },
    run: c => c.update("loadout_users/u-owner", { confirmed: false }) },
  // Maps creates a missing entry as tech, so the owner's entry can end up tech: only the owner can set it back
  { name: "owner's entry is tech: set it back to admin", base: OWNER_ONLY, gate: "none", group: "people", state: true,
    prep: () => seed("loadout_users/u-owner", { email: OWNER_EMAIL.toLowerCase(), name: "owner test", role: "tech", active: true, confirmed: true }),
    changed: { who: ["admin", "owner"], why: "the owner's entry changes only by the owner, who can always repair it (36.10)" },
    run: c => c.update("loadout_users/u-owner", { role: "admin" }) },

  // the gate doc
  { name: "write gate (two booleans + stamps)", base: ADMIN, gate: "none", group: "gate", state: true,
    changed: { who: ["manager"], why: "only an admin writes the gate doc (36.3)" },
    run: c => c.set("loadout_settings/gate", { inventory: true, maps: true, updatedAt: now(), updatedBy: c.uid, updatedByName: "x" }) },
  { name: "write gate with a third app (boolean)", base: ADMIN, gate: "none", group: "gate", state: true,
    changed: { who: ["manager"], why: "only an admin writes the gate doc (36.3)" },
    run: c => c.set("loadout_settings/gate", { inventory: true, maps: true, reports: false }) },
  { name: "write gate with a non-boolean switch", base: () => false, gate: "none", group: "gate", state: true,
    changed: { who: ["admin", "owner", "manager"], why: "the gate doc's shape is checked (36.3)" },
    run: c => c.set("loadout_settings/gate", { inventory: "yes", maps: true }) },
  { name: "write gate with a text field", base: () => false, gate: "none", group: "gate", state: true,
    changed: { who: ["admin", "owner", "manager"], why: "the gate doc's shape is checked (36.3)" },
    run: c => c.set("loadout_settings/gate", { inventory: true, note: "hello" }) },
  { name: "delete the gate doc", base: ADMIN, gate: "none", group: "gate", state: true,
    changed: { who: ["manager"], why: "only an admin writes the gate doc (36.3)" },
    prep: () => seed("loadout_settings/gate", { inventory: true }),
    run: c => c.remove("loadout_settings/gate") }
];
for (const op of OPS) if (typeof op.base === "function" || op.base === "all" || Array.isArray(op.base)) { /* ok */ } else throw new Error("bad base " + op.name);

// 0.19.1 rules, "all on" state: one character per persona in PERSONAS order
// (+ allowed, . refused, - not run). Recorded with --record against the rules
// file as it was before this release (Loadout 0.19.1).
const BASELINE = {
  "get product": "+++++++++.",
  "list products": "+++++++++.",
  "get item": "+++++++++.",
  "get box": "+++++++++.",
  "get movement": "+++++++++.",
  "list movements": "+++++++++.",
  "get stock": "+++++++++.",
  "list stock": "+++++++++.",
  "get location": "+++++++++.",
  "get proposal": "+++++++++.",
  "get job ticket": "+++++++++.",
  "list job tickets": "+++++++++.",
  "list ticket lines": "+++++++++.",
  "get order": "+++++++++.",
  "list orders": "+++++++++.",
  "list order lines": "+++++++++.",
  "get shipment": "+++++++++.",
  "get settings/general": "+++++++++.",
  "list settings": "+++++++++.",
  "get own entry": "+++++++++.",
  "get another entry": "+++++++++.",
  "list people": "+++++++++.",
  "get settings/gate": "+++++++++.",
  "get client": "+++++++++.",
  "list clients": "+++++++++.",
  "query jobs by client": "+++++++++.",
  "get map": "++++++..+.",
  "list maps": "++++++..+.",
  "query map items": "++++++..+.",
  "create movement (own name)": "+++++...+.",
  "create product": "++++......",
  "tech fields on an item": "+++++...+.",
  "tech fields on a box": "+++++...+.",
  "onHand on a product": "+++++...+.",
  "label stamp on a location": "+++++...+.",
  "tech fields on a job ticket": "+++++...+.",
  "stage a ticket line": "+++++...+.",
  "lower a stock count": "+++++...+.",
  // added with PLAN 38.9; the 0.19.1 rules gave the same for these four
  "lower a stock count in a staging area": "+++++...+.",
  "raise a stock count in a staging area": "+++++...+.",
  "raise a shelf count with no return": "++++......",
  "BATCH pick up from staging": "+++++...+.",
  "start a stock count in a bay": "+++++...+.",
  "BATCH return from a client (line + shelf stock)": "+++++...+.",
  "create a draft order": "++++......",
  "approve an order": "+++.......",
  "BATCH order line + clear approval (getAfter)": "++++......",
  "create a client (wildcard)": "++++......",
  "add a ticket line (wildcard sub)": "++++......",
  "settings/board pin tickets": "++++......",
  "settings/general vendors": "++++......",
  "settings/general other field": "+++.......",
  "settings/general access map": "++........",
  "settings/labels (other doc)": "+++.......",
  "settings/importMap": "++++......",
  "settings/counters next PO": "++++......",
  "create a map item (own name)": "+++++...+.",
  "move a map item": "+++++...+.",
  "delete a map": "+++++...+.",
  "self update lastSeen + name": "++++++++--",
  "self create (role tech)": "--------+.",
  "self create carrying apps": "--------+.",
  "own switches (apps) on own entry": "++......--",
  "own role changed (to manager, or warehouse for a manager)": "++......--",
  "pause own entry (un-pause for paused)": "++......--",
  "switches (apps) on a tech": "++........",
  "change a tech's role to warehouse": "++........",
  "change a manager's role to accounting": "++........",
  "confirm a tech": "++........",
  "pause a tech": "++........",
  "delete a tech's entry": "++........",
  "add a person as tech": "++........",
  "promote a tech to admin": "++........",
  "add a person as admin": "++........",
  "demote another admin": "++........",
  "pause another admin": "++........",
  "switches (apps) on another admin": "++........",
  "delete another admin's entry": "++........",
  "change the owner's entry": "++........",
  "owner's entry is tech: set it back to admin": "+.........",
  "write gate (two booleans + stamps)": "+++.......",
  "write gate with a third app (boolean)": "+++.......",
  "write gate with a non-boolean switch": "+++.......",
  "write gate with a text field": "+++.......",
  "delete the gate doc": "+++.......",
};

// ---------- run ----------
let seq = 0;
async function runCase(op, p, st) {
  seq += 1;
  if (op.prep) await op.prep(seq);
  const tok = token(p.uid, p.email);
  const c = Object.assign(client(tok), { uid: p.uid, email: p.email, n: seq, persona: p });
  const me = "loadout_users/" + p.uid;
  const wrap = f => (path, ...rest) => f(path === "{me}" ? me : path, ...rest);
  for (const k of ["get", "list", "create", "update", "set", "remove"]) c[k] = wrap(c[k]);
  const r = await op.run(c);
  if (op.state) await seedState(st); // put the people and the gate back
  return verdict(r, !!op.isGet);
}

async function sanity() {
  const out = [];
  const ok = (name, cond, info) => { out.push({ name, ok: !!cond, info }); };
  const tech = P.tech, acct = P.acct, outside = P.out;
  await seedState(STATES[2]);
  const anon = await call("GET", BASE + "/loadout_settings/gate", null);
  ok("no token: refused", verdict(anon, true) === "deny", anon.status);
  const o = await client(token(outside.uid, outside.email)).get("loadout_settings/gate");
  ok("outside-domain token: refused", verdict(o, true) === "deny", o.status);
  const t = await client(token(tech.uid, tech.email)).get("loadout_products/p1");
  ok("company token (tech): allowed to read a product", verdict(t, true) === "allow", t.status);
  const a = await client(token(acct.uid, acct.email)).create("loadout_products/sanity-" + Date.now(), { name: "x" });
  ok("accounting creating a product: refused (passes only with the rules loaded)", verdict(a) === "deny", a.status);
  const unverified = b64({ alg: "none", typ: "JWT" }) + "." + b64({ iss: "https://securetoken.google.com/" + PROJECT, aud: PROJECT, sub: tech.uid, user_id: tech.uid, email: tech.email, email_verified: false, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_provider: "google.com", identities: {} } }) + ".";
  const u = await client(unverified).get("loadout_products/p1");
  ok("company address with an unverified email: refused", verdict(u, true) === "deny", u.status);
  return out;
}

// ---------- Sign out everywhere (Access Portal 0.3.0, PLAN 36.16) ----------
// An admin stamps signOutAt on a person's entry. A sign-in whose auth_time (seconds) * 1000 is not after the
// stamp is stale: loadoutRole() calls it 'none', so it loses every read and write it had, except its own entry
// (and the gate doc, which every company account reads). A fresh sign-in (newer auth_time) has them back.
// Only an admin (the owner, for an admin's entry) writes the three fields. Run in the "all on" state.
async function signOutCases() {
  const out = [];
  const check = async (name, want, run, isGet) => {
    const got = verdict(await run(), !!isGet);
    out.push({ name, ok: got === want, info: got === want ? got : got + ", expected " + want });
  };
  const ALL_ON = STATES.find(s => s.key === "all_on");
  await seedState(ALL_ON);
  const nowS = Math.floor(Date.now() / 1000), stampS = nowS - 600, staleS = nowS - 3600, freshS = nowS - 60;
  const STAMP = new Date(stampS * 1000);
  const entry = p => "loadout_users/" + p.uid;
  const withStamp = p => seed(entry(p), { email: p.email.toLowerCase(), name: p.key + " test", role: p.role, active: true, confirmed: true,
    signOutAt: STAMP, signOutBy: P.admin.email, signOutByName: "admin test" });
  const as = (p, t) => client(token(p.uid, p.email, t));
  const reset = path => () => seed(path, WORLD[path]);   // "fresh" below is the fresh sign-in
  let n = 0;

  // a stamped tech: stale sign-in against fresh sign-in
  const tech = P.tech;
  await withStamp(tech);
  const stale = as(tech, staleS), fresh = as(tech, freshS), edge = as(tech, stampS);
  const READS = [["get product", "get", "loadout_products/p1"], ["list products", "list", "loadout_products"], ["get movement", "get", "loadout_movements/m1"],
    ["list job tickets", "list", "loadout_tickets"], ["get settings/general", "get", "loadout_settings/general"], ["get another entry", "get", "loadout_users/u-t-tech"],
    ["list people", "list", "loadout_users"], ["get client", "get", "loadout_clients/cl1"], ["get map", "get", "loadout_maps/mp1"], ["list maps", "list", "loadout_maps"]];
  for (const [name, k, path] of READS) {
    await check("stale tech: " + name + " refused", "deny", () => stale[k](path), k === "get");
    await check("fresh tech: " + name + " allowed", "allow", () => fresh[k](path), k === "get");
  }
  await check("stale tech: query map items refused", "deny", () => stale.query("loadout_map_items", "mapId", "mp1"));
  await check("fresh tech: query map items allowed", "allow", () => fresh.query("loadout_map_items", "mapId", "mp1"));
  await check("sign-in in the same second as the stamp is stale: get product refused", "deny", () => edge.get("loadout_products/p1"), true);
  const WRITES = [
    ["create movement (own name)", null, c => c.create("loadout_movements/so-mv-" + (++n), { by: tech.email.toLowerCase(), kind: "cut", at: new Date() })],
    ["tech fields on an item", reset("loadout_items/i1"), c => c.update("loadout_items/i1", { status: "out", updatedAt: new Date() })],
    ["stage a ticket line", reset("loadout_tickets/t1/lines/l1"), c => c.update("loadout_tickets/t1/lines/l1", { qtyStaged: 1, updatedAt: new Date() })],
    ["create a map item (own name)", null, c => c.create("loadout_map_items/so-ni-" + (++n), { mapId: "mp1", sheetId: "s1", type: "ap", x: 0.2, y: 0.2, size: 1, createdBy: tech.uid })],
    ["move a map item", reset("loadout_map_items/mi1"), c => c.update("loadout_map_items/mi1", { mapId: "mp1", sheetId: "s1", type: "ap", x: 0.3, y: 0.3, size: 1 })]
  ];
  for (const [name, prep, run] of WRITES) {
    if (prep) await prep();
    await check("stale tech: " + name + " refused", "deny", () => run(stale));
    if (prep) await prep();
    await check("fresh tech: " + name + " allowed", "allow", () => run(fresh));
  }
  // the stale person still reads their own entry (that is how the apps find the stamp) and the gate doc
  await check("stale tech: get own entry allowed", "allow", () => stale.get(entry(tech)), true);
  await check("stale tech: get settings/gate allowed", "allow", () => stale.get("loadout_settings/gate"), true);
  await check("stale tech: self update lastSeen + name refused", "deny", () => stale.update(entry(tech), { lastSeen: new Date(), name: "Renamed" }));
  await check("fresh tech: self update lastSeen + name allowed", "allow", () => fresh.update(entry(tech), { lastSeen: new Date(), name: "Renamed" }));

  // nobody but an admin sets, changes or clears the stamp on their own entry
  await withStamp(tech);
  await check("fresh tech: change own signOutAt refused", "deny", () => fresh.update(entry(tech), { signOutAt: new Date() }));
  await check("fresh tech: set own signOutAt to null refused", "deny", () => fresh.update(entry(tech), { signOutAt: null }));
  await check("fresh tech: remove own signOutAt refused", "deny", () => fresh.clear(entry(tech), ["signOutAt", "signOutBy", "signOutByName"]));
  await check("fresh tech: change own signOutByName refused", "deny", () => fresh.update(entry(tech), { signOutByName: "Someone" }));
  await check("fresh tech: lastSeen with signOutAt removed refused", "deny", () => fresh.update(entry(tech), { lastSeen: new Date(), signOutAt: null }));
  await check("stale tech: remove own signOutAt refused", "deny", () => stale.clear(entry(tech), ["signOutAt"]));
  await seedState(ALL_ON);
  await check("tech with no stamp: set own signOutAt refused", "deny", () => as(tech, freshS).update(entry(tech), { signOutAt: new Date() }));
  await check("manager: stamp a tech refused", "deny", () => as(P.manager, freshS).stamp("loadout_users/u-t-tech", { signOutBy: "x", signOutByName: "x" }, ["signOutAt"]));

  // a self-created entry may not carry the stamp
  const nw = as(P.new, freshS), mine = { email: P.new.email.toLowerCase(), name: "New", role: "tech", active: true, confirmed: false, addedBy: "self-sign-in" };
  for (const k of ["signOutAt", "signOutBy", "signOutByName"]) {
    await wipe(entry(P.new));
    await check("self create carrying " + k + " refused", "deny", () => nw.create(entry(P.new), Object.assign({}, mine, { [k]: k === "signOutAt" ? new Date() : "x" })));
  }
  await wipe(entry(P.new));
  await check("self create without it allowed (control)", "allow", () => nw.create(entry(P.new), mine));
  await wipe(entry(P.new));

  // an admin sets it, as the Access Portal writes it (server time), and may clear it
  const STAMP_WRITE = { signOutBy: P.admin.email, signOutByName: "admin test", updatedBy: P.admin.email, updatedByName: "admin test" };
  await seedTargets();
  await check("admin: stamp a tech (server time) allowed", "allow", () => as(P.admin, freshS).stamp("loadout_users/u-t-tech", STAMP_WRITE, ["signOutAt", "updatedAt"]));
  await check("admin: clear a tech's stamp allowed", "allow", () => as(P.admin, freshS).clear("loadout_users/u-t-tech", ["signOutAt", "signOutBy", "signOutByName"]));
  await check("admin: stamp a paused person allowed", "allow", () => as(P.admin, freshS).stamp(entry(P.paused), STAMP_WRITE, ["signOutAt", "updatedAt"]));
  await check("admin: stamp another admin refused (owner only, 36.10)", "deny", () => as(P.admin, freshS).stamp("loadout_users/u-t-admin", STAMP_WRITE, ["signOutAt", "updatedAt"]));
  await check("owner: stamp another admin allowed", "allow", () => as(P.owner, freshS).stamp("loadout_users/u-t-admin", STAMP_WRITE, ["signOutAt", "updatedAt"]));
  await seedState(ALL_ON);

  // a stale admin and a stale owner lose the people writes until they sign in again
  await withStamp(P.admin);
  await seedTargets();
  await check("stale admin: list people refused", "deny", () => as(P.admin, staleS).list("loadout_users"));
  await check("stale admin: stamp a tech refused", "deny", () => as(P.admin, staleS).stamp("loadout_users/u-t-tech", STAMP_WRITE, ["signOutAt", "updatedAt"]));
  await check("stale admin: get own entry allowed", "allow", () => as(P.admin, staleS).get(entry(P.admin)), true);
  await check("fresh admin: list people allowed", "allow", () => as(P.admin, freshS).list("loadout_users"));
  await check("fresh admin: stamp a tech allowed", "allow", () => as(P.admin, freshS).stamp("loadout_users/u-t-tech", STAMP_WRITE, ["signOutAt", "updatedAt"]));
  await withStamp(P.owner);
  await seedTargets();
  await check("stale owner: confirm a tech refused (backupsOwner path)", "deny", () => as(P.owner, staleS).update("loadout_users/u-t-tech", { confirmed: true }));
  await check("stale owner: clear own stamp refused", "deny", () => as(P.owner, staleS).clear(entry(P.owner), ["signOutAt"]));
  await check("fresh owner: confirm a tech allowed", "allow", () => as(P.owner, freshS).update("loadout_users/u-t-tech", { confirmed: true }));
  await seedState(ALL_ON);
  await seedTargets();
  return out;
}

// ---------- Backup Audits (Backup Audits 0.9.0, Access Portal 0.4.2, PLAN 36.19) ----------
// Backup Audits (work/backups, key "backups") opens for the owner (always, even with no roster entry), an
// admin, or anyone whose loadoutRole() is not 'none' (not paused, not stale) and whose own switch
// apps.backups is on, or who has no switch of their own while gate.backups is on. A missing gate.backups,
// or no gate doc, means OFF (Loadout and Maps read a missing key as on). Each scenario runs the app's
// ordinary use (get and list audits, create, edit and delete one, log to Activity, read the viewer list)
// and expects all of it allowed or all of it refused. Then the Activity read (allowlist AND switch), the
// owner-only writes, the person's own preferences doc, the roster entry the app writes, and that the
// backups key moves nothing in Loadout or Maps.
async function backupsCases() {
  const out = [];
  const check = async (name, want, run, isGet) => {
    const got = verdict(await run(), !!isGet);
    out.push({ name, ok: got === want, info: got === want ? got : got + ", expected " + want });
  };
  const nowS = Math.floor(Date.now() / 1000), freshS = nowS - 60, staleS = nowS - 3600;
  const entry = p => "loadout_users/" + p.uid;
  const person = (p, extra) => seed(entry(p), Object.assign({ email: p.email.toLowerCase(), name: p.key + " test", role: p.role || "tech", active: !p.paused, confirmed: true }, extra || {}));
  const gate = g => g ? seed("loadout_settings/gate", g) : wipe("loadout_settings/gate");
  const as = (p, t) => client(token(p.uid, p.email, t || freshS));
  const VIEWERS = "backup_settings/activity_viewers";
  await seed("backup_audits/a1", { client: "Test client", server: "SRV1", auditDate: "2026-12-01", notes: "" });
  await seed(VIEWERS, { emails: [P.tech.email.toLowerCase(), OWNER_EMAIL.toLowerCase()] });
  await seed("backup_activity/e1", { action: "create", at: T0, by: "x" + DOMAIN });
  let n = 0;
  const USE = [
    { name: "get an audit", isGet: true, run: c => c.get("backup_audits/a1") },
    { name: "list audits", run: c => c.list("backup_audits") },
    { name: "create an audit", run: c => c.create("backup_audits/ba-" + (++n), { client: "Test client", server: "NEW" + n, auditDate: "2026-12-09", createdBy: c.email }) },
    { name: "edit an audit", run: c => c.update("backup_audits/a1", { notes: "edit " + (++n), updatedBy: c.email }) },
    { name: "delete an audit", prep: () => seed("backup_audits/del-" + (n + 1), { client: "Gone", server: "OLD" }), run: c => c.remove("backup_audits/del-" + (++n)) },
    { name: "log to Activity", run: c => c.create("backup_activity/ev-" + (++n), { action: "edit", at: new Date(), by: c.email }) },
    { name: "read the Activity viewer list", isGet: true, run: c => c.get(VIEWERS) }
  ];
  const scenario = async (label, want, p, setup, authTime) => {
    await setup();
    const c = Object.assign(as(p, authTime), { email: p.email.toLowerCase() });
    for (const u of USE) {
      if (u.prep) await u.prep();
      await check(label + ": " + u.name + (want === "allow" ? " allowed" : " refused"), want, () => u.run(c), u.isGet);
    }
  };
  const OFF = { inventory: true, maps: true, backups: false }, ON = { inventory: true, maps: true, backups: true };
  const tech = P.tech;
  await scenario("tech, no gate doc, no own switch", "deny", tech, async () => { await person(tech); await gate(null); });
  /* 0.9.1 / Access Portal 0.4.3: the wall board account never opens Backup Audits, whatever the switches say */
  await scenario("wall board, gate on", "deny", P.board, async () => { await person(P.board); await gate(ON); });
  await scenario("wall board, own switch on", "deny", P.board, async () => { await person(P.board, { apps: { backups: true } }); await gate(ON); });
  await scenario("tech, gate doc without a backups key", "deny", tech, async () => { await person(tech); await gate({ inventory: true, maps: true }); });
  await scenario("tech, gate.backups false", "deny", tech, async () => { await person(tech); await gate(OFF); });
  await scenario("tech, gate.backups true", "allow", tech, async () => { await person(tech); await gate(ON); });
  await scenario("tech, own switch on, gate.backups false", "allow", tech, async () => { await person(tech, { apps: { backups: true } }); await gate(OFF); });
  await scenario("tech, own switch on, no gate doc", "allow", tech, async () => { await person(tech, { apps: { backups: true } }); await gate(null); });
  await scenario("tech, own switch off, gate.backups true", "deny", tech, async () => { await person(tech, { apps: { backups: false } }); await gate(ON); });
  await scenario("tech, own switches for other apps only, gate.backups true", "allow", tech, async () => { await person(tech, { apps: { inventory: false, maps: false } }); await gate(ON); });
  await scenario("manager, gate.backups true", "allow", P.manager, async () => { await person(P.manager); await gate(ON); });
  await scenario("admin, no gate doc, own switch off", "allow", P.admin, async () => { await person(P.admin, { apps: { backups: false } }); await gate(null); });
  await scenario("owner with no roster entry, no gate doc", "allow", P.owner, async () => { await wipe(entry(P.owner)); await gate(null); });
  await scenario("owner whose entry is a paused tech with the switch off", "allow", P.owner, async () => { await person(P.owner, { role: "tech", active: false, apps: { backups: false } }); await gate(OFF); });
  await scenario("no roster entry, no gate doc", "deny", P.new, async () => { await wipe(entry(P.new)); await gate(null); });
  await scenario("no roster entry, gate.backups false", "deny", P.new, async () => { await wipe(entry(P.new)); await gate(OFF); });
  await scenario("no roster entry, gate.backups true", "allow", P.new, async () => { await wipe(entry(P.new)); await gate(ON); });
  await scenario("paused, own switch on, gate.backups true", "deny", P.paused, async () => { await person(P.paused, { apps: { backups: true } }); await gate(ON); });
  const stamp = { signOutAt: new Date((nowS - 600) * 1000), signOutBy: P.admin.email, signOutByName: "admin test" };
  await scenario("stale sign-in (Sign out everywhere), own switch on", "deny", tech, async () => { await person(tech, Object.assign({ apps: { backups: true } }, stamp)); await gate(ON); }, staleS);
  await scenario("same person signed in again, own switch on", "allow", tech, async () => { await person(tech, Object.assign({ apps: { backups: true } }, stamp)); await gate(ON); }, freshS);
  await scenario("stale admin", "deny", P.admin, async () => { await person(P.admin, stamp); await gate(ON); }, staleS);
  await scenario("outside-domain account, gate.backups true", "deny", P.out, async () => { await wipe(entry(P.out)); await gate(ON); });

  // the Activity log: its own allowlist AND the switch (the owner passes both)
  await person(tech, { apps: { backups: true } }); await person(P.warehouse, { apps: { backups: true } }); await gate(OFF);
  await check("viewer on the allowlist, switch on: list Activity allowed", "allow", () => as(tech).list("backup_activity"));
  await check("viewer on the allowlist, switch on: get an Activity entry allowed", "allow", () => as(tech).get("backup_activity/e1"), true);
  await check("not on the allowlist, switch on: list Activity refused", "deny", () => as(P.warehouse).list("backup_activity"));
  await person(tech, { apps: { backups: false } });
  await check("viewer on the allowlist, switch off: list Activity refused", "deny", () => as(tech).list("backup_activity"));
  await wipe(entry(P.owner)); await gate(null);
  await check("owner with no roster entry: list Activity allowed", "allow", () => as(P.owner).list("backup_activity"));
  // owner-only writes stay owner-only
  await person(tech, { apps: { backups: true } });
  await check("tech, switch on: change the viewer list refused (owner only)", "deny", () => as(tech).set(VIEWERS, { emails: [] }));
  await check("tech, switch on: edit an Activity entry refused (owner only)", "deny", () => as(tech).update("backup_activity/e1", { action: "x" }));
  await check("owner: change the viewer list allowed", "allow", () => as(P.owner).set(VIEWERS, { emails: [P.tech.email.toLowerCase()] }));
  // the person's own preferences doc is not gated
  await person(tech); await gate(null);
  await check("tech, switch off: write own backup_users prefs allowed (unchanged)", "allow", () => as(tech).set("backup_users/" + tech.uid, { theme: "dark" }));
  await check("tech, switch off: read own backup_users prefs allowed (unchanged)", "allow", () => as(tech).get("backup_users/" + tech.uid), true);
  await check("tech, switch off: read another person's prefs refused (unchanged)", "deny", () => as(tech).get("backup_users/" + P.manager.uid), true);
  // what the app does at sign-in: read the own entry and the gate doc (switch off or not), then write
  // the entry the way Maps does when it is missing, or lastSeen and name when it is there
  await wipe(entry(P.new)); await gate(null);
  const nw = as(P.new);
  await check("no roster entry: read own (missing) entry allowed", "allow", () => nw.get(entry(P.new)), true);
  await check("no roster entry: read the gate doc (missing) allowed", "allow", () => nw.get("loadout_settings/gate"), true);
  await check("no roster entry: create own entry as Backup Audits writes it allowed", "allow", () => nw.create(entry(P.new),
    { email: P.new.email.toLowerCase(), name: "new.one", role: "tech", active: true, confirmed: false, addedBy: "self-sign-in", addedAt: new Date(), lastSeen: new Date() }));
  await check("then: update own lastSeen and name allowed", "allow", () => nw.update(entry(P.new), { lastSeen: new Date(), name: "New One" }));
  await check("then: the audits are still refused (gate missing)", "deny", () => nw.list("backup_audits"));
  await person(tech, Object.assign({ apps: { backups: false } }, stamp));
  await check("stale sign-in: read own entry allowed (the app finds the stamp)", "allow", () => as(tech, staleS).get(entry(tech)), true);
  await check("stale sign-in: update own lastSeen refused", "deny", () => as(tech, staleS).update(entry(tech), { lastSeen: new Date(), name: "x" }));
  // the backups key moves nothing in Loadout or Maps
  await person(tech); await gate({ inventory: false, maps: false, backups: true });
  await check("gate Loadout and Maps off, backups on: tech get product refused", "deny", () => as(tech).get("loadout_products/p1"), true);
  await check("gate Loadout and Maps off, backups on: tech get map refused", "deny", () => as(tech).get("loadout_maps/mp1"), true);
  await check("gate Loadout and Maps off, backups on: tech get an audit allowed", "allow", () => as(tech).get("backup_audits/a1"), true);
  await gate(null);
  await check("no gate doc: tech get product allowed (Loadout on)", "allow", () => as(tech).get("loadout_products/p1"), true);
  await check("no gate doc: tech get map allowed (Maps on)", "allow", () => as(tech).get("loadout_maps/mp1"), true);
  await check("no gate doc: tech get an audit refused (Backup Audits off)", "deny", () => as(tech).get("backup_audits/a1"), true);
  await seedState(STATES.find(s => s.key === "all_on"));
  return out;
}

(async () => {
  const t0 = Date.now();
  const reset = await call("DELETE", `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`);
  if (reset.status !== 200) throw new Error("Could not reach the Firestore emulator at " + HOST + " (" + reset.status + ")");
  await seedWorld();
  let pass = 0, fail = 0;
  const failures = [];
  console.log(`Rules test: ${RULES_FILE}\nEmulator ${HOST}, project ${PROJECT}\n`);
  console.log("Sanity (are the rules and tokens applied?)");
  for (const s of await sanity()) { console.log((s.ok ? "  PASS " : "  FAIL ") + s.name + "  [" + s.info + "]"); if (s.ok) pass++; else { fail++; failures.push("sanity: " + s.name); } }
  if (fail) { console.log("\nThe emulator is not applying the rules or the tokens; stopping."); process.exit(1); }

  const statesToRun = RECORD ? STATES.filter(s => s.key === "all_on") : STATES;
  const record = {};
  const baselineDiffs = [];
  for (const st of statesToRun) {
    await seedState(st);
    if (!QUIET && !RECORD) {
      console.log(`\nState: ${st.label}`);
      console.log("  " + "operation".padEnd(48) + PERSONAS.map(p => p.key.slice(0, 5).padStart(6)).join(""));
    }
    for (const op of OPS) {
      const cells = [];
      for (const p of PERSONAS) {
        if (op.only && !op.only.includes(p.key)) { cells.push("-"); continue; }
        const got = await runCase(op, p, st);
        if (RECORD) { cells.push(got === "allow" ? "+" : got === "deny" ? "." : "?"); continue; }
        const want = expected(op, p, st) ? "allow" : "deny";
        const good = got === want;
        if (good) pass++; else { fail++; failures.push(`[${st.key}] ${op.name} / ${p.key}: expected ${want}, got ${got}`); }
        // the baseline: the "all on" state against the 0.19.1 rules
        if (st.key === "all_on" && BASELINE[op.name]) {
          const old = BASELINE[op.name][PERSONAS.indexOf(p)];
          const now_ = got === "allow" ? "+" : got === "deny" ? "." : "?";
          if (old !== "-" && old !== now_) {
            const why = documentedChange(op, p);
            baselineDiffs.push({ op: op.name, who: p.key, was: old, now: now_, why });
            if (!why) { fail++; failures.push(`[baseline] ${op.name} / ${p.key}: 0.19.1 gave ${old}, now ${now_}, and PLAN 36 does not change it`); }
            else pass++;
          }
        }
        cells.push(good ? (got === "allow" ? "+" : ".") : "X");
      }
      if (RECORD) record[op.name] = cells.join("");
      else if (!QUIET) console.log("  " + op.name.slice(0, 47).padEnd(48) + cells.map(x => x.padStart(6)).join(""));
    }
  }
  if (RECORD) {
    console.log("\nconst BASELINE = {");
    for (const [k, v] of Object.entries(record)) console.log(`  ${JSON.stringify(k)}: "${v}",`);
    console.log("};");
    process.exit(0);
  }
  console.log("\nSign out everywhere (Access Portal 0.3.0, PLAN 36.16)");
  for (const s of await signOutCases()) {
    if (!QUIET || !s.ok) console.log((s.ok ? "  PASS " : "  FAIL ") + s.name + "  [" + s.info + "]");
    if (s.ok) pass++; else { fail++; failures.push("sign out: " + s.name + " (" + s.info + ")"); }
  }
  console.log("\nBackup Audits (Backup Audits 0.9.0, Access Portal 0.4.2, PLAN 36.19)");
  let bPass = 0, bFail = 0;
  for (const s of await backupsCases()) {
    if (!QUIET || !s.ok) console.log((s.ok ? "  PASS " : "  FAIL ") + s.name + "  [" + s.info + "]");
    if (s.ok) { pass++; bPass++; } else { fail++; bFail++; failures.push("backups: " + s.name + " (" + s.info + ")"); }
  }
  console.log(`  Backup Audits: ${bPass} PASS, ${bFail} FAIL`);
  // every op must have a baseline row, so a new op cannot slip past the comparison
  const missing = OPS.filter(o => !BASELINE[o.name]).map(o => o.name);
  if (missing.length) { fail++; failures.push("[baseline] no 0.19.1 row for: " + missing.join("; ")); }

  console.log("\nLegend: + allowed as expected, . refused as expected, - not run for that person, X wrong");
  console.log(`\nBaseline (0.19.1 rules, all on): ${baselineDiffs.length} cases differ, all of them PLAN 36 changes:`);
  const byWhy = {};
  for (const d of baselineDiffs) (byWhy[d.why || "NOT DOCUMENTED"] = byWhy[d.why || "NOT DOCUMENTED"] || []).push(`${d.op} / ${d.who} (${d.was} -> ${d.now})`);
  for (const [why, list] of Object.entries(byWhy)) console.log(`  ${why}: ${list.length}\n    ` + list.join("\n    "));
  console.log(`\n${pass} PASS, ${fail} FAIL  (${OPS.length} operations x ${PERSONAS.length} people x ${STATES.length} states, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  if (fail) console.log("\nFailures:\n  " + failures.join("\n  "));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("CRASH", e); process.exit(1); });
