// CRM rules test (CRM 0.4.0, stage 3). Same approach as
// loadout/rules-test/gate.test.mjs: no npm packages, unsigned test tokens,
// the real rules file loaded into the Firestore emulator.
//
// WHAT IT PROVES, for made-up people (admin, tech switched on, tech switched
// off, tech with no switch under default off and default on, paused, signed
// out everywhere, no roster entry, outside the domain):
//   - crm_secrets: nobody, not even an admin, can read, list or write it
//   - crm_reveal_log: only an admin reads it; nobody writes or deletes
//   - crm_groups: read by anyone the CRM is open to; written only by an admin
//   - crm_members: a person reads only their own; an admin reads and writes all
// Stage 4a (CRM 0.6.0), same people:
//   - crm_clients: read when open; admins add and rename; nobody deletes
//   - crm_names: read when open, locked rows included
//   - crm_rows: admin reads all; a holder reads (and queries with group ==)
//     only their groups; a query without the group filter is refused to a
//     non-admin; holders add and change rows in their group; moving a row to
//     another group and deleting are admin only
//   - crm_history: admin reads; created only with its row; never edited
//   - batch consistency: row, name and history must arrive together and agree
// Read only (CRM 0.8.0): own setting and default, the keys that are ignored, every
//   write refused to a read-only person while every read they had stays allowed
// Timed access (CRM 0.10.0): asking only as yourself, once at a time, for a row you
//   cannot read; only another admin decides; the grant must match the decision and
//   last 4 hours at most; it opens one row to read by id and nothing else; it stops at
//   its time, when ended, when the row moves, and when the person loses the CRM
//
// HOW TO RUN (Node 18 or later)
//   cd T:\ClaudeCodeRepo\work\watchtower
//   firebase emulators:exec --only firestore --project demo-crm "node <path>/crm/rules-test/crm.test.mjs"
// or hidden: tools\emu-hidden.ps1 -Project demo-crm -WorkDir <dir> -Command "node ..."
// If port 8080 is taken (it was on 2026-12-11), run from a scratch folder
// holding a copy of firestore.rules and a firebase.json with
//   { "firestore": { "rules": "firestore.rules" }, "emulators": { "firestore": { "port": 8381 }, "ui": { "enabled": false } } }
// First run, 2026-12-11: 288 passed, 0 failed.
// With CRM 0.8.0 (read only, 2FA columns), 2026-12-27: 1231 passed, 0 failed.
// With stage 4a (CRM 0.6.0), 2026-12-16: 893 passed, 0 failed. Set CRM_TEST_VERBOSE=1 to
// print the emulator's reason under each failure.
// The scratch firestore.rules is work/watchtower/firestore.rules with its CRM block replaced
// by crm/crm.rules (stage 4a is not in the work repo yet).

const PROJECT = (process.env.GCLOUD_PROJECT || "").startsWith("demo-") ? process.env.GCLOUD_PROJECT : "demo-crm";
const HOST = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) { console.error("Refusing to run: " + HOST + " is not an emulator on this computer."); process.exit(2); }
const DB = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `http://${HOST}/v1/${DB}`;
const D = "@umbrellaautomation.com";

const enc = v => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : { mapValue: { fields: fieldsOf(v) } };
const fieldsOf = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(uid, email, authTime) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: "none", typ: "JWT" }) + "." + b64({ iss: "https://securetoken.google.com/" + PROJECT, aud: PROJECT, auth_time: authTime || now, iat: now, exp: now + 3600,
    sub: uid, user_id: uid, email, email_verified: true, firebase: { identities: { email: [email] }, sign_in_provider: "google.com" } }) + ".";
}
let lastText = "";
async function call(method, url, tok, body) {
  const headers = { "Content-Type": "application/json" };
  if (tok) headers.Authorization = "Bearer " + tok;
  const r = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const out = { status: r.status, text: await r.text() };
  lastText = out.text;
  return out;
}
const seed = async (p, o) => { const r = await call("PATCH", BASE + "/" + p, "owner", { fields: fieldsOf(o) }); if (r.status !== 200) throw new Error("seed " + p + " " + r.status + " " + r.text); };
const wipe = p => call("DELETE", BASE + "/" + p, "owner");
const verdict = (r, isGet) => r.status === 403 || /PERMISSION_DENIED/.test(r.text) ? "deny" : (r.status === 200 || (isGet && r.status === 404)) ? "allow" : "error " + r.status + " " + r.text.slice(0, 160);

// commit with server timestamp for updatedAt, as the page writes it
const stamped = (p, obj, tok) => call("POST", BASE + ":commit", tok, { writes: [{ update: { name: DB + "/" + p, fields: fieldsOf(obj) }, updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }] }] });

const PEOPLE = {
  admin: { uid: "u-admin", email: "admin.one" + D, roster: { role: "admin", email: "admin.one" + D } },
  on: { uid: "u-on", email: "tech.on" + D, roster: { role: "tech", apps: { crm: true } } },
  off: { uid: "u-off", email: "tech.off" + D, roster: { role: "tech", apps: { crm: false } } },
  nosw: { uid: "u-nosw", email: "tech.nosw" + D, roster: { role: "tech" } },
  paused: { uid: "u-paused", email: "paused" + D, roster: { role: "tech", active: false, apps: { crm: true } } },
  kicked: { uid: "u-kicked", email: "kicked" + D, roster: { role: "tech", apps: { crm: true }, signOutAt: new Date(Date.now() - 60_000) }, authTime: Math.floor(Date.now() / 1000) - 3600 },
  new: { uid: "u-new", email: "new.one" + D, roster: null },
  out: { uid: "u-out", email: "someone@example.com", roster: null },
};
const tok = k => token(PEOPLE[k].uid, PEOPLE[k].email, PEOPLE[k].authTime);

let fails = 0, passes = 0;
function expect(label, got, want) {
  if (got === want) { passes++; return; }
  fails++; console.log("FAIL " + label + ": expected " + want + ", got " + got);
  if (process.env.CRM_TEST_VERBOSE) console.log("  " + lastText.slice(0, 600));
}

async function reset(gateCrm) {
  for (const [, p] of Object.entries(PEOPLE)) { await wipe("loadout_users/" + p.uid); if (p.roster) await seed("loadout_users/" + p.uid, p.roster); }
  await wipe("loadout_settings/gate");
  if (gateCrm !== undefined) await seed("loadout_settings/gate", { crm: gateCrm });
  await seed("crm_groups/basic", { name: "Basic", color: "#64748b", order: 1 });
  await seed("crm_members/u-on", { groups: ["basic"], email: "tech.on" + D, name: "On" });
  await seed("crm_members/u-nosw", { groups: ["basic"], email: "tech.nosw" + D, name: "No switch" });
  await seed("crm_secrets/MGD00001__accounts0__0__3", { clientId: "MGD00001", group: "basic", ct: "x", iv: "y", keyVersion: 1 });
  await seed("crm_reveal_log/l1", { action: "reveal", email: "admin.one" + D, at: new Date() });
}

// sanity: the emulator applies the rules
{
  await reset();
  const r = await call("GET", BASE + "/crm_groups/basic", null);
  if (verdict(r, true) !== "deny") { console.error("The emulator is not applying the rules (an anonymous read was allowed). Is firestore.rules loaded?"); process.exit(1); }
}

for (const gate of [undefined, false, true]) {
  await reset(gate);
  const g = gate === undefined ? "no gate" : "gate.crm=" + gate;
  // who the CRM opens for, in this state
  const open = { admin: true, on: true, off: false, nosw: gate === true, paused: false, kicked: false, new: false, out: false };
  for (const k of Object.keys(PEOPLE)) {
    const c = tok(k), L = s => g + " / " + k + " / " + s;
    // stored passwords: always refused, to everyone
    expect(L("read secret"), verdict(await call("GET", BASE + "/crm_secrets/MGD00001__accounts0__0__3", c), true), "deny");
    expect(L("list secrets"), verdict(await call("GET", BASE + "/crm_secrets?pageSize=10", c)), "deny");
    expect(L("write secret"), verdict(await call("PATCH", BASE + "/crm_secrets/MGD00001__x__0__0", c, { fields: fieldsOf({ clientId: "MGD00001", group: "basic", ct: "a", iv: "b" }) })), "deny");
    // reveal-cap counters: nobody
    expect(L("read rate"), verdict(await call("GET", BASE + "/crm_rate/" + PEOPLE[k].uid, c), true), "deny");
    expect(L("reset own rate"), verdict(await call("PATCH", BASE + "/crm_rate/" + PEOPLE[k].uid, c, { fields: fieldsOf({ count: 0 }) })), "deny");
    // reveal log: admin reads; nobody writes or deletes
    expect(L("read log"), verdict(await call("GET", BASE + "/crm_reveal_log/l1", c), true), k === "admin" ? "allow" : "deny");
    expect(L("list log"), verdict(await call("GET", BASE + "/crm_reveal_log?pageSize=10", c)), k === "admin" ? "allow" : "deny");
    expect(L("write log"), verdict(await call("PATCH", BASE + "/crm_reveal_log/fake-" + k, c, { fields: fieldsOf({ action: "reveal", email: PEOPLE[k].email }) })), "deny");
    expect(L("delete log"), verdict(await call("DELETE", BASE + "/crm_reveal_log/l1", c)), "deny");
    // groups: read when open; write only admin
    expect(L("read groups"), verdict(await call("GET", BASE + "/crm_groups/basic", c), true), open[k] ? "allow" : "deny");
    expect(L("add group"), verdict(await call("PATCH", BASE + "/crm_groups/printers-" + k, c, { fields: fieldsOf({ name: "Printers", color: "#0f9aa8", order: 7 }) })), k === "admin" ? "allow" : "deny");
    // members: own entry when open; others only admin
    expect(L("read own member"), verdict(await call("GET", BASE + "/crm_members/" + PEOPLE[k].uid, c), true), (k === "admin" || open[k]) ? "allow" : "deny");
    expect(L("read other member"), verdict(await call("GET", BASE + "/crm_members/u-on", c), true), (k === "admin" || k === "on" && open.on) ? "allow" : "deny");
    expect(L("give self a group"), verdict(await stamped("crm_members/" + PEOPLE[k].uid, { groups: ["basic", "server"], email: PEOPLE[k].email, name: "x", updatedBy: PEOPLE[k].email.toLowerCase() }, c)), k === "admin" ? "allow" : "deny");
  }
}

// ---------------- Stage 4a (CRM 0.6.0): clients, rows, names, history ----------------
const RUN_QUERY = `http://${HOST}/v1/${DB}:runQuery`;
const ts = fieldPath => ({ fieldPath, setToServerValue: "REQUEST_TIME" });
const commit = (tok, writes) => call("POST", BASE + ":commit", tok, { writes });
const upd = (p, obj, stampField) => Object.assign({ update: { name: DB + "/" + p, fields: fieldsOf(obj) } }, stampField ? { updateTransforms: [ts(stampField)] } : {});
const del = p => ({ delete: DB + "/" + p });
function query(tok, coll, eqs) {
  const f = ([field, value]) => ({ fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: enc(value) } });
  const where = eqs.length === 1 ? f(eqs[0]) : { compositeFilter: { op: "AND", filters: eqs.map(f) } };
  return call("POST", RUN_QUERY, tok, { structuredQuery: { from: [{ collectionId: coll }], where } });
}
let hseq = 0;
const newRev = () => "h" + Date.now().toString(36) + (hseq++);
// The three documents of one row write, as the page sends them. o: { id, client, section, group, order, v, rev,
// by, action, before }, plus switches to break one part on purpose.
function rowWrites(o) {
  const row = { client: o.client, section: o.section, group: o.group, order: o.order, v: o.v, rev: o.rev, updatedBy: o.by };
  const name = Object.assign({ client: o.client, section: o.section, group: o.group, name: o.v.name || "", order: o.order }, o.nameOver || {});
  const hist = Object.assign({ row: o.id, client: o.client, section: o.section, group: o.group, action: o.action, before: o.before, after: { v: o.v, group: o.group }, by: o.by }, o.histOver || {});
  const w = [upd("crm_rows/" + o.id, Object.assign(row, o.rowOver || {}), o.noStamp ? null : "updatedAt")];
  if (!o.noName) w.push(upd("crm_names/" + o.id, name));
  if (!o.noHist) w.push(upd("crm_history/" + (o.histId || o.rev), hist, "at"));
  return w;
}
function deleteWrites(id, cur, by, opt = {}) {
  const w = [del("crm_rows/" + id)];
  if (!opt.keepName) w.push(del("crm_names/" + id));
  if (!opt.noHist) w.push(upd("crm_history/" + cur.rev + "-del", { row: id, client: cur.client, section: cur.section, group: cur.group, action: "delete", before: { v: cur.v, group: cur.group }, after: null, by }, "at"));
  return w;
}
// seed a row as the owner (bypasses the rules), with its name and first history entry
async function seedRow(id, group, section = "contacts", v = { name: "Example " + id, email: "x@example.com" }) {
  const cur = { client: "C1", section, group, order: 1, v, rev: "seed-" + id };
  await seed("crm_rows/" + id, Object.assign({ updatedAt: new Date(), updatedBy: "owner@example.com" }, cur));
  await seed("crm_names/" + id, { client: "C1", section, group, name: v.name || "", order: 1 });
  await seed("crm_history/" + cur.rev, { row: id, client: "C1", section, group, action: "add", before: null, after: { v, group }, at: new Date(), by: "owner@example.com" });
  return cur;
}
const cl = { name: "Example Client", archived: false, loadoutClientId: "" };

for (const gate of [undefined, false, true]) {
  await reset(gate);
  await seed("crm_clients/C1", Object.assign({ updatedAt: new Date(), updatedBy: "owner@example.com" }, cl));
  const g = (gate === undefined ? "no gate" : "gate.crm=" + gate) + " / 4a";
  const open = { admin: true, on: true, off: false, nosw: gate === true, paused: false, kicked: false, new: false, out: false };
  // holders of "basic" (seeded in reset): on and nosw. Admins hold every group.
  const holdsBasic = k => k === "admin" || ((k === "on" || k === "nosw") && open[k]);
  for (const k of Object.keys(PEOPLE)) {
    const c = tok(k), by = PEOPLE[k].email.toLowerCase(), L = s => g + " / " + k + " / " + s;
    for (const p of ["crm_rows/nb-", "crm_names/nb-", "crm_rows/ns-", "crm_names/ns-"]) await wipe(p + k);
    const rb = await seedRow("rb-" + k, "basic"), rs = await seedRow("rs-" + k, "server");
    const adm = k === "admin" ? "allow" : "deny";
    // clients
    expect(L("read client"), verdict(await call("GET", BASE + "/crm_clients/C1", c), true), open[k] ? "allow" : "deny");
    expect(L("list clients"), verdict(await call("GET", BASE + "/crm_clients?pageSize=50", c)), open[k] ? "allow" : "deny");
    expect(L("add client"), verdict(await commit(c, [upd("crm_clients/N-" + k, Object.assign({}, cl, { updatedBy: by }), "updatedAt")])), adm);
    expect(L("rename client"), verdict(await commit(c, [upd("crm_clients/C1", Object.assign({}, cl, { name: "Renamed by " + k, updatedBy: by }), "updatedAt")])), adm);
    expect(L("delete client"), verdict(await call("DELETE", BASE + "/crm_clients/C1", c)), "deny");
    // names: everyone with the CRM, including names of rows they cannot open
    expect(L("read name of locked row"), verdict(await call("GET", BASE + "/crm_names/rs-" + k, c), true), open[k] ? "allow" : "deny");
    expect(L("query names by client"), verdict(await query(c, "crm_names", [["client", "C1"]])), open[k] ? "allow" : "deny");
    // rows
    expect(L("read basic row"), verdict(await call("GET", BASE + "/crm_rows/rb-" + k, c), true), holdsBasic(k) ? "allow" : "deny");
    expect(L("read server row"), verdict(await call("GET", BASE + "/crm_rows/rs-" + k, c), true), adm);
    expect(L("query rows by client only"), verdict(await query(c, "crm_rows", [["client", "C1"]])), adm);
    expect(L("query rows client + basic"), verdict(await query(c, "crm_rows", [["client", "C1"], ["group", "basic"]])), holdsBasic(k) ? "allow" : "deny");
    expect(L("query rows client + server"), verdict(await query(c, "crm_rows", [["client", "C1"], ["group", "server"]])), adm);
    // history: admin only
    expect(L("read history"), verdict(await call("GET", BASE + "/crm_history/" + rb.rev, c), true), adm);
    expect(L("query history by row"), verdict(await query(c, "crm_history", [["row", "rb-" + k]])), adm);
    // add a row
    const addB = { id: "nb-" + k, client: "C1", section: "contacts", group: "basic", order: 5, v: { name: "Added " + k, mobile: "(555) 010-0199" }, rev: newRev(), by, action: "add", before: null };
    expect(L("add basic row"), verdict(await commit(c, rowWrites(addB))), holdsBasic(k) ? "allow" : "deny");
    const addS = Object.assign({}, addB, { id: "ns-" + k, group: "server", rev: newRev() });
    expect(L("add server row"), verdict(await commit(c, rowWrites(addS))), adm);
    // change values
    const chB = Object.assign({}, rb, { id: "rb-" + k, v: { name: rb.v.name, email: "changed@example.com" }, rev: newRev(), by, action: "change", before: { v: rb.v, group: rb.group } });
    const chBres = verdict(await commit(c, rowWrites(chB)));
    expect(L("change basic row"), chBres, holdsBasic(k) ? "allow" : "deny");
    const curB = chBres === "allow" ? Object.assign({}, rb, { v: chB.v, rev: chB.rev }) : rb;
    expect(L("change server row"), verdict(await commit(c, rowWrites(Object.assign({}, rs, { id: "rs-" + k, v: { name: "x" }, rev: newRev(), by, action: "change", before: { v: rs.v, group: rs.group } })))), adm);
    // move the basic row to the server group: admin only
    const mv = Object.assign({}, curB, { id: "rb-" + k, group: "server", rev: newRev(), by, action: "change", before: { v: curB.v, group: curB.group } });
    const mvRes = verdict(await commit(c, rowWrites(mv)));
    expect(L("move row to another group"), mvRes, adm);
    const curB2 = mvRes === "allow" ? Object.assign({}, curB, { group: "server", rev: mv.rev }) : curB;
    // delete: admin only
    expect(L("delete row"), verdict(await commit(c, deleteWrites("rb-" + k, curB2, by))), adm);
  }
}

// batch consistency: a name, a row and a history entry cannot disagree or go alone
{
  await reset(true);
  await seed("crm_clients/C1", Object.assign({ updatedAt: new Date(), updatedBy: "owner@example.com" }, cl));
  for (const k of ["admin", "on"]) {
    const c = tok(k), by = PEOPLE[k].email.toLowerCase(), L = s => "batch / " + k + " / " + s;
    const base = () => ({ id: "bx-" + k + "-" + (hseq++), client: "C1", section: "contacts", group: "basic", order: 1, v: { name: "Example Person", email: "p@example.com" }, rev: newRev(), by, action: "add", before: null });
    expect(L("control: a good add"), verdict(await commit(c, rowWrites(base()))), "allow");
    expect(L("row without its name"), verdict(await commit(c, rowWrites(Object.assign(base(), { noName: true })))), "deny");
    expect(L("row without history"), verdict(await commit(c, rowWrites(Object.assign(base(), { noHist: true })))), "deny");
    expect(L("name differs from the row's first column"), verdict(await commit(c, rowWrites(Object.assign(base(), { nameOver: { name: "Someone else" } })))), "deny");
    expect(L("name in another group"), verdict(await commit(c, rowWrites(Object.assign(base(), { nameOver: { group: "general" } })))), "deny");
    expect(L("name for another client"), verdict(await commit(c, rowWrites(Object.assign(base(), { nameOver: { client: "C2" } })))), "deny");
    expect(L("history after differs"), verdict(await commit(c, rowWrites(Object.assign(base(), { histOver: { after: { v: { name: "Other" }, group: "basic" } } })))), "deny");
    expect(L("history for another row"), verdict(await commit(c, rowWrites(Object.assign(base(), { histOver: { row: "someone-else" } })))), "deny");
    expect(L("history not named by the row's rev"), verdict(await commit(c, rowWrites(Object.assign(base(), { histId: newRev() })))), "deny");
    expect(L("history by someone else"), verdict(await commit(c, rowWrites(Object.assign(base(), { histOver: { by: "someone@example.com" } })))), "deny");
    expect(L("row not stamped"), verdict(await commit(c, rowWrites(Object.assign(base(), { noStamp: true })))), "deny");
    expect(L("row stamped as someone else"), verdict(await commit(c, rowWrites(Object.assign(base(), { by: "someone" + D })))), "deny");
    expect(L("password column in v"), verdict(await commit(c, rowWrites(Object.assign(base(), { v: { name: "x", pw: "secret" } })))), "deny");
    expect(L("column from another section"), verdict(await commit(c, rowWrites(Object.assign(base(), { v: { name: "x", registrar: "y" } })))), "deny");
    expect(L("unknown section"), verdict(await commit(c, rowWrites(Object.assign(base(), { section: "secrets" })))), "deny");
    expect(L("another section under a profile- id"), verdict(await commit(c, rowWrites(Object.assign(base(), { id: "profile-C1" })))), "deny");
    expect(L("profile under an id that is not profile-<client>"), verdict(await commit(c, rowWrites(Object.assign(base(), { section: "profile", v: { address: "100 Example St" }, nameOver: { name: "" } })))), "deny");
    if (k === "admin") expect(L("control: the profile under profile-<client>"), verdict(await commit(c, rowWrites(Object.assign(base(), { id: "profile-C1", section: "profile", v: { address: "100 Example St" }, nameOver: { name: "" } })))), "allow");
    await seed("crm_secrets/C1__held-" + k + "__pw", { clientId: "C1" });
    expect(L("row id that still has a stored password"), verdict(await commit(c, rowWrites(Object.assign(base(), { id: "held-" + k })))), k === "admin" ? "allow" : "deny");
    await seed("crm_secrets/C1__heldc-" + k + "__codes", { clientId: "C1" });
    expect(L("row id that still has stored backup codes"), verdict(await commit(c, rowWrites(Object.assign(base(), { id: "heldc-" + k })))), k === "admin" ? "allow" : "deny");
    // 2FA details on both account sections (CRM 0.8.0)
    for (const section of ["admin-accounts", "staff-accounts"]) {
      const v = { name: "Example Person", type: "365 Account", user: "p@example.com", twofa: "On", method: "Example Authenticator", device: "Shop phone", checked: "2026-12-01" };
      const acc = over => rowWrites(Object.assign(base(), { section, v: Object.assign({}, v, over) }));
      const S = s => L(section + " / " + s);
      expect(S("all seven columns"), verdict(await commit(c, acc())), "allow");
      expect(S("older row without the new columns"), verdict(await commit(c, rowWrites(Object.assign(base(), { section, v: { name: "Example", twofa: "On, SMS" } })))), "allow");
      expect(S("checked is not a date"), verdict(await commit(c, acc({ checked: "last week" }))), "deny");
      expect(S("checked is not a string"), verdict(await commit(c, acc({ checked: 20261201 }))), "deny");
      expect(S("device over 500 characters"), verdict(await commit(c, acc({ device: "a".repeat(501) }))), "deny");
      expect(S("backup codes in v"), verdict(await commit(c, acc({ codes: "1111-2222" }))), "deny");
      expect(S("password in v"), verdict(await commit(c, acc({ pw: "x" }))), "deny");
    }
    expect(L("a 2FA column on another section"), verdict(await commit(c, rowWrites(Object.assign(base(), { v: { name: "x", checked: "2026-12-01" } })))), "deny");
    expect(L("value over 500 characters"), verdict(await commit(c, rowWrites(Object.assign(base(), { v: { name: "x", email: "a".repeat(501) } })))), "deny");
    expect(L("value not a string"), verdict(await commit(c, rowWrites(Object.assign(base(), { v: { name: "x", email: 5 } })))), "deny");
    expect(L("extra field on row"), verdict(await commit(c, rowWrites(Object.assign(base(), { rowOver: { extra: "x" } })))), "deny");
    expect(L("row for a client that does not exist"), verdict(await commit(c, rowWrites(Object.assign(base(), { client: "NOPE1" })))), "deny");
    expect(L("history marked change on a new row"), verdict(await commit(c, rowWrites(Object.assign(base(), { action: "change" })))), "deny");
    expect(L("restore action"), verdict(await commit(c, rowWrites(Object.assign(base(), { action: "restore" })))), k === "admin" ? "allow" : "deny");
    // on an existing row
    const cur = await seedRow("ex-" + k, "basic");
    const ch = () => Object.assign({}, cur, { id: "ex-" + k, v: { name: cur.v.name, email: "new@example.com" }, rev: newRev(), by, action: "change", before: { v: cur.v, group: cur.group } });
    expect(L("name-only change"), verdict(await commit(c, [upd("crm_names/ex-" + k, { client: "C1", section: "contacts", group: "basic", name: "Renamed", order: 1 })])), "deny");
    expect(L("history-only create"), verdict(await commit(c, [upd("crm_history/" + newRev(), { row: "ex-" + k, client: "C1", section: "contacts", group: "basic", action: "change", before: { v: cur.v, group: "basic" }, after: { v: cur.v, group: "basic" }, by }, "at")])), "deny");
    expect(L("history with a wrong before"), verdict(await commit(c, rowWrites(Object.assign(ch(), { before: { v: { name: "made up" }, group: "basic" } })))), "deny");
    expect(L("history marked add on an existing row"), verdict(await commit(c, rowWrites(Object.assign(ch(), { action: "add", before: null })))), "deny");
    expect(L("reuse the old rev"), verdict(await commit(c, rowWrites(Object.assign(ch(), { rev: cur.rev, histId: newRev() })))), "deny");
    expect(L("change the row's section"), verdict(await commit(c, rowWrites(Object.assign(ch(), { section: "network", v: { name: cur.v.name } })))), "deny");
    expect(L("change the row's client"), verdict(await commit(c, rowWrites(Object.assign(ch(), { client: "C2" })))), "deny");
    expect(L("history entry edited"), verdict(await call("PATCH", BASE + "/crm_history/" + cur.rev, c, { fields: fieldsOf({ row: "ex-" + k, action: "add", by }) })), "deny");
    expect(L("history entry deleted"), verdict(await call("DELETE", BASE + "/crm_history/" + cur.rev, c)), "deny");
    expect(L("name deleted while the row stays"), verdict(await call("DELETE", BASE + "/crm_names/ex-" + k, c)), "deny");
    const good = ch();
    expect(L("control: a good change"), verdict(await commit(c, rowWrites(good))), "allow");
    const now = Object.assign({}, cur, { v: good.v, rev: good.rev });
    if (k === "admin") {
      expect(L("delete keeping the name"), verdict(await commit(c, deleteWrites("ex-admin", now, by, { keepName: true }))), "deny");
      expect(L("delete without history"), verdict(await commit(c, deleteWrites("ex-admin", now, by, { noHist: true }))), "deny");
      expect(L("delete with history"), verdict(await commit(c, deleteWrites("ex-admin", now, by))), "allow");
      // restore the deleted row: a new row with action restore, before null
      expect(L("restore a deleted row"), verdict(await commit(c, rowWrites(Object.assign({}, now, { id: "ex-admin", rev: newRev(), by, action: "restore", before: null })))), "allow");
    } else {
      expect(L("tech deletes a row"), verdict(await commit(c, deleteWrites("ex-on", now, by))), "deny");
      expect(L("tech deletes just the row"), verdict(await call("DELETE", BASE + "/crm_rows/ex-on", c)), "deny");
    }
  }
}

// ---------------- Read only (CRM 0.8.0) ----------------
{
  const uid = "u-level", mail = "level.test" + D, c = token(uid, mail);
  // [what, role, apps on the person (undefined = none), gate (undefined = no gate doc), level]
  const cases = [
    ["own read only, no gate", "tech", { crm: true, ro_crm: true }, undefined, "read"],
    ["own read only, default full", "tech", { crm: true, ro_crm: true }, { crm: true, ro_crm: false }, "read"],
    ["own full, default read only", "tech", { crm: true, ro_crm: false }, { crm: true, ro_crm: true }, "full"],
    ["own on without ro_crm, default read only", "tech", { crm: true }, { crm: true, ro_crm: true }, "full"],
    ["own off with ro_crm left over", "tech", { crm: false, ro_crm: true }, { crm: true }, "off"],
    ["default read only, no apps", "tech", undefined, { crm: true, ro_crm: true }, "read"],
    ["default read only, manager", "manager", {}, { crm: true, ro_crm: true }, "read"],
    ["default full", "tech", {}, { crm: true, ro_crm: false }, "full"],
    ["default off with ro_crm", "tech", {}, { crm: false, ro_crm: true }, "off"],
    ["gate has only ro_crm", "tech", {}, { ro_crm: true }, "off"],
    ["stray own ro_crm, default full", "tech", { ro_crm: true }, { crm: true }, "full"],
    ["stray own ro_crm false, default read only", "tech", { ro_crm: false }, { crm: true, ro_crm: true }, "read"],
    ["own crm not a bool, default read only", "tech", { crm: "yes", ro_crm: false }, { crm: true, ro_crm: true }, "read"],
    ["admin with ro_crm everywhere", "admin", { crm: true, ro_crm: true }, { crm: true, ro_crm: true }, "admin"],
    ["admin switched off by key", "admin", { crm: false }, undefined, "admin"],
  ];
  await reset();
  await seed("crm_clients/C1", Object.assign({ updatedAt: new Date(), updatedBy: "owner@example.com" }, cl));
  await seed("crm_members/" + uid, { groups: ["basic"], email: mail, name: "Level" });
  let i = 0;
  for (const [what, role, apps, gate, level] of cases) {
    i++;
    await wipe("loadout_settings/gate"); if (gate) await seed("loadout_settings/gate", gate);
    await seed("loadout_users/" + uid, Object.assign({ role }, apps ? { apps } : {}));
    const L = s => "level / " + what + " / " + s, reads = level === "off" ? "deny" : "allow";
    const writes = level === "full" || level === "admin" ? "allow" : "deny", adm = level === "admin" ? "allow" : "deny";
    const id = "lv" + i, cur = await seedRow(id, "basic");
    await wipe("crm_rows/lvn" + i); await wipe("crm_names/lvn" + i);
    // reads
    expect(L("read groups"), verdict(await call("GET", BASE + "/crm_groups/basic", c), true), reads);
    expect(L("read own member entry"), verdict(await call("GET", BASE + "/crm_members/" + uid, c), true), reads);
    expect(L("list clients"), verdict(await call("GET", BASE + "/crm_clients?pageSize=50", c)), reads);
    expect(L("query names"), verdict(await query(c, "crm_names", [["client", "C1"]])), reads);
    expect(L("query rows of their group"), verdict(await query(c, "crm_rows", [["client", "C1"], ["group", "basic"]])), reads);
    expect(L("query rows of another group"), verdict(await query(c, "crm_rows", [["client", "C1"], ["group", "server"]])), adm);
    // writes, each one the page can make
    const add = { id: "lvn" + i, client: "C1", section: "contacts", group: "basic", order: 5, v: { name: "Added" }, rev: newRev(), by: mail, action: "add", before: null };
    expect(L("add row"), verdict(await commit(c, rowWrites(add))), writes);
    const ch = Object.assign({}, cur, { id, v: { name: "Changed" }, rev: newRev(), by: mail, action: "change", before: { v: cur.v, group: cur.group } });
    expect(L("change row"), verdict(await commit(c, rowWrites(ch))), writes);
    // the dearest write there is: an account row with every column, by someone let in by the default (lookup and expression limits)
    const acct = Object.assign({}, add, { id: "lva" + i, section: "admin-accounts", rev: newRev(), v: { name: "Example", type: "365 Account", user: "x@example.com", twofa: "On", method: "Example app", device: "Shop phone", checked: "2026-12-01" } });
    await wipe("crm_rows/lva" + i); await wipe("crm_names/lva" + i);
    expect(L("add a full account row"), verdict(await commit(c, rowWrites(acct))), writes);
    const now = writes === "allow" ? Object.assign({}, cur, { v: ch.v, rev: ch.rev }) : cur;
    // parts of a write on their own: refused to everyone, and never a way round read only
    expect(L("name alone"), verdict(await commit(c, [upd("crm_names/" + id, { client: "C1", section: "contacts", group: "basic", name: "Renamed", order: 1 })])), "deny");
    expect(L("name deleted alone"), verdict(await call("DELETE", BASE + "/crm_names/" + id, c)), "deny");
    expect(L("history alone"), verdict(await commit(c, [upd("crm_history/" + newRev(), { row: id, client: "C1", section: "contacts", group: "basic", action: "change", before: { v: now.v, group: "basic" }, after: { v: now.v, group: "basic" }, by: mail }, "at")])), "deny");
    // admin-only writes
    expect(L("add client"), verdict(await commit(c, [upd("crm_clients/L" + i, Object.assign({}, cl, { updatedBy: mail }), "updatedAt")])), adm);
    expect(L("rename client"), verdict(await commit(c, [upd("crm_clients/C1", Object.assign({}, cl, { name: "Renamed", updatedBy: mail }), "updatedAt")])), adm);
    const other = await seedRow("lvo" + i, "basic");
    expect(L("move row to another group"), verdict(await commit(c, rowWrites(Object.assign({}, other, { id: "lvo" + i, group: "general", rev: newRev(), by: mail, action: "change", before: { v: other.v, group: "basic" } })))), adm);
    const back = await seedRow("lvr" + i, "basic");
    expect(L("restore an older version"), verdict(await commit(c, rowWrites(Object.assign({}, back, { id: "lvr" + i, v: { name: "Older" }, rev: newRev(), by: mail, action: "restore", before: { v: back.v, group: "basic" } })))), adm);
    expect(L("add group"), verdict(await call("PATCH", BASE + "/crm_groups/level-" + i, c, { fields: fieldsOf({ name: "Level", color: "#0f9aa8", order: 9 }) })), adm);
    expect(L("give self a group"), verdict(await stamped("crm_members/" + uid, { groups: ["basic"], email: mail, name: "Level", updatedBy: mail }, c)), adm);
    expect(L("delete row"), verdict(await commit(c, deleteWrites(id, now, mail))), adm);
    // the roster belongs to the Access Portal's rules; checked here because read only would be worth nothing otherwise
    if (level === "read") expect(L("lift own read only"), verdict(await call("PATCH", BASE + "/loadout_users/" + uid + "?updateMask.fieldPaths=apps", c, { fields: fieldsOf({ apps: { crm: true, ro_crm: false } }) })), "deny");
    expect(L("read a stored password"), verdict(await call("GET", BASE + "/crm_secrets/MGD00001__accounts0__0__3", c), true), "deny");
  }
}

// ---------------- Sections added in CRM 0.10.0 ----------------
{
  await reset(true);
  await seed("crm_clients/C1", Object.assign({ updatedAt: new Date(), updatedBy: "owner@example.com" }, cl));
  const full = {
    drives: { name: "S:", path: "\\\\srv\\shared", user: "x", notes: "n" },
    apps: { name: "Example Charting", version: "12", vendor: "Example Co", seats: "5", user: "x", notes: "n" },
    support: { name: "Example Fiber", phone: "(555) 010-0150", account: "1", website: "https://support.example.com", notes: "n" },
  };
  // nosw comes in through the default, which costs the most lookups
  for (const k of ["admin", "on", "nosw"]) for (const [section, v] of Object.entries(full)) {
    const c = tok(k), by = PEOPLE[k].email.toLowerCase(), L = s => "sections / " + k + " / " + section + " / " + s;
    const add = over => rowWrites({ id: "sx" + (hseq++), client: "C1", section, group: "basic", order: 1, v: Object.assign({}, v, over), rev: newRev(), by, action: "add", before: null });
    expect(L("every column"), verdict(await commit(c, add())), "allow");
    expect(L("password or licence key in v"), verdict(await commit(c, add({ pw: "AAAA-BBBB" }))), "deny");
    expect(L("a column of another section"), verdict(await commit(c, add({ registrar: "x" }))), "deny");
    expect(L("a value over 500 characters"), verdict(await commit(c, add({ notes: "a".repeat(501) }))), "deny");
    const cur = await seedRow("sc-" + k + "-" + section, "basic", section, v);
    expect(L("change"), verdict(await commit(c, rowWrites(Object.assign({}, cur, { id: "sc-" + k + "-" + section, v: { name: "New" }, rev: newRev(), by, action: "change", before: { v, group: "basic" } })))), "allow");
  }
}

// ---------------- Timed access requests (CRM 0.10.0) ----------------
{
  await reset(true);
  await seed("crm_clients/C1", Object.assign({ updatedAt: new Date(), updatedBy: "owner@example.com" }, cl));
  await wipe("crm_members/u-new2");
  // two more people: read only with no groups entry at all, and a second admin
  const extra = { ro: { uid: "u-ro", email: "ro.one" + D, roster: { role: "tech", apps: { crm: true, ro_crm: true } } }, admin2: { uid: "u-admin2", email: "admin.two" + D, roster: { role: "admin" } } };
  for (const [k, p] of Object.entries(extra)) { PEOPLE[k] = p; await seed("loadout_users/" + p.uid, p.roster); }
  const H = 3600_000, uidOf = k => PEOPLE[k].uid, mailOf = k => PEOPLE[k].email.toLowerCase();
  const rid = (k, row, n = 1) => uidOf(k) + "__" + row + "__" + n, gid = (k, row) => uidOf(k) + "__" + row;
  const reqDoc = (k, row, n = 1, over = {}) => Object.assign({ uid: uidOf(k), email: mailOf(k), row, client: "C1", section: "contacts", group: "server", name: "Example " + row, reason: "Printer is down", n, status: "waiting" }, over);
  const ask = (k, row, n = 1, over = {}, id = null, as = k) => commit(tok(as), [upd("crm_requests/" + (id || rid(k, row, n)), reqDoc(k, row, n, over), "at")]);
  const patch = (p, obj, stampField) => ({ update: { name: DB + "/" + p, fields: fieldsOf(obj) }, updateMask: { fieldPaths: Object.keys(obj) }, updateTransforms: stampField ? [ts(stampField)] : [] });
  // an approval as the page writes it: the decision and the grant in one batch. o breaks one part on purpose.
  function approve(k, row, by, o = {}) {
    const n = o.n || 1, hours = o.hours === undefined ? 1 : o.hours, until = o.until || new Date(Date.now() + (hours === 4 ? 4 : 1) * H - 5000), id = rid(k, row, n);
    const w = [];
    if (!o.noDecision) w.push(patch("crm_requests/" + id, Object.assign({ status: "approved", hours, until, note: "", decidedBy: mailOf(by) }, o.req || {}), o.noStamp ? null : "decidedAt"));
    if (!o.noGrant) w.push(upd("crm_grants/" + (o.gid || gid(k, row)), Object.assign({ uid: uidOf(k), row, client: "C1", group: "server", until, by: mailOf(by), request: id }, o.grant || {}), o.grantNoStamp ? null : "at"));
    return commit(tok(by), w);
  }
  const deny = (k, row, by, n = 1, over = {}) => commit(tok(by), [patch("crm_requests/" + rid(k, row, n), Object.assign({ status: "denied", note: "Ask me on the phone", decidedBy: mailOf(by) }, over), "decidedAt")]);
  const end = (k, row, by, n = 1, o = {}) => commit(tok(by), [].concat(o.noRequest ? [] : patch("crm_requests/" + rid(k, row, n), Object.assign({ endedBy: mailOf(by) }, o.req || {}), "endedAt"), o.noGrant ? [] : del("crm_grants/" + gid(k, row))));
  const getRow = (k, row) => call("GET", BASE + "/crm_rows/" + row, tok(k));
  const E = (label, r, want, isGet) => expect("timed / " + label, verdict(r, isGet), want);
  // fresh row in the server group, with no request or grant about it
  let rseq = 0;
  async function fresh(group = "server") { const id = "tr" + (++rseq); await seedRow(id, group); return id; }

  // -- asking
  let r = await fresh();
  for (const k of ["off", "paused", "kicked", "new", "out"]) E("ask, " + k, await ask(k, r), "deny");
  E("ask, an admin", await ask("admin", r), "deny");
  E("ask, no sign-in", await commit(null, [upd("crm_requests/" + rid("on", r), reqDoc("on", r), "at")]), "deny");
  E("ask as someone else", await ask("on", r, 1, {}, null, "nosw"), "deny");
  E("an admin asks as someone else (View as)", await ask("on", r, 1, {}, null, "admin"), "deny");
  E("own id, someone else inside", await ask("nosw", r, 1, {}, rid("on", r), "on"), "deny");
  for (const [what, over] of Object.entries({
    "another email": { email: mailOf("admin") }, "status approved at once": { status: "approved" }, "with hours and until": { hours: 4, until: new Date(Date.now() + H) },
    "no reason": { reason: "" }, "only spaces": { reason: "     " }, "reason too long": { reason: "a".repeat(301) }, "reason not text": { reason: 5 }, "extra field": { extra: "x" },
    "another client": { client: "C2" }, "another group": { group: "network" }, "another section": { section: "network" }, "another name": { name: "Harmless" }, "number 0": { n: 0 }, "number as text": { n: "1" },
  })) E("ask with " + what, await ask("on", r, 1, over), "deny");
  E("ask, not stamped by the server", await commit(tok("on"), [upd("crm_requests/" + rid("on", r), reqDoc("on", r, 1, { at: new Date(Date.now() - H) }))]), "deny");
  E("ask under another id", await ask("on", r, 1, {}, "anything"), "deny");
  E("ask for number 2 with no number 1", await ask("on", r, 2), "deny");
  E("ask for a row that does not exist", await ask("on", "nothing-here"), "deny");
  E("ask for a row already readable", await ask("on", await fresh("basic"), 1, { group: "basic" }), "deny");
  E("control: ask", await ask("on", r), "allow");
  E("ask again while waiting, same number", await ask("on", r), "deny");
  E("ask again while waiting, next number", await ask("on", r, 2), "deny");
  E("control: another person asks for the same row", await ask("nosw", r), "allow");
  E("control: a read only person with no groups entry asks", await ask("ro", r), "allow");
  E("change own request", await commit(tok("on"), [patch("crm_requests/" + rid("on", r), { reason: "Something else" })]), "deny");
  E("delete own request", await commit(tok("on"), [del("crm_requests/" + rid("on", r))]), "deny");
  E("an admin deletes a request", await commit(tok("admin"), [del("crm_requests/" + rid("on", r))]), "deny");

  // -- who sees requests
  const reqs = (k, eqs) => query(tok(k), "crm_requests", eqs);
  E("read own request", await call("GET", BASE + "/crm_requests/" + rid("on", r), tok("on")), "allow", true);
  E("list own requests", await reqs("on", [["uid", uidOf("on")]]), "allow");
  E("read someone else's request", await call("GET", BASE + "/crm_requests/" + rid("on", r), tok("nosw")), "deny", true);
  E("list someone else's requests", await reqs("on", [["uid", uidOf("nosw")]]), "deny");
  E("list waiting requests as a tech", await reqs("on", [["status", "waiting"]]), "deny");
  E("list all as a tech", await call("GET", BASE + "/crm_requests?pageSize=10", tok("on")), "deny");
  E("admin lists waiting", await reqs("admin", [["status", "waiting"]]), "allow");
  E("admin lists all", await call("GET", BASE + "/crm_requests?pageSize=10", tok("admin")), "allow");
  for (const k of ["off", "paused", "kicked"]) E("list own, " + k, await reqs(k, [["uid", uidOf(k)]]), "deny");

  // -- approving: only an admin, only as asked, never longer than allowed
  E("approve own request", await approve("on", r, "on"), "deny");
  E("approve someone else's as a tech", await approve("on", r, "nosw"), "deny");
  E("deny as a tech", await deny("on", r, "nosw"), "deny");
  E("a grant out of thin air, tech", await commit(tok("on"), [upd("crm_grants/" + gid("on", r), { uid: uidOf("on"), row: r, client: "C1", group: "server", until: new Date(Date.now() + H), by: mailOf("on"), request: rid("on", r) }, "at")]), "deny");
  const bad = {
    "without the grant": { noGrant: true }, "grant without the decision": { noDecision: true }, "2 hours": { hours: 2 }, "0 hours": { hours: 0 }, "hours as text": { hours: "4" },
    "until past 4 hours": { hours: 4, until: new Date(Date.now() + 4 * H + 60_000) }, "until past 1 hour on a 1 hour approval": { until: new Date(Date.now() + 2 * H) }, "until already past": { until: new Date(Date.now() - 1000) }, "until as text": { until: "2099-01-01" },
    "grant longer than the decision": { grant: { until: new Date(Date.now() + 3 * H) } }, "grant for another person": { grant: { uid: uidOf("nosw") } }, "grant filed under another person": { gid: gid("nosw", r) },
    "grant for another person, filed there": { gid: gid("nosw", r), grant: { uid: uidOf("nosw") } }, "grant for another row": { grant: { row: "tr-other" } }, "grant for another row, filed there": { gid: uidOf("on") + "__tr-other", grant: { row: "tr-other" } },
    "grant for another group": { grant: { group: "network" } }, "grant for another client": { grant: { client: "C2" } }, "grant naming another request": { grant: { request: rid("nosw", r) } }, "grant with an extra field": { grant: { extra: "x" } },
    "decided by another name": { req: { decidedBy: "someone" + D } }, "grant by another name": { grant: { by: "someone" + D } }, "decision not stamped": { noStamp: true, req: { decidedAt: new Date(Date.now() - H) } }, "grant not stamped": { grantNoStamp: true, grant: { at: new Date(Date.now() - H) } },
    "the reason rewritten": { req: { reason: "Something nicer" } }, "the row rewritten": { req: { row: "tr-other" } }, "note too long": { req: { note: "a".repeat(301) } }, "ended in the same go": { req: { endedBy: mailOf("admin") } },
  };
  for (const [what, o] of Object.entries(bad)) E("approve, " + what, await approve("on", r, "admin", o), "deny");
  E("row still locked", await getRow("on", r), "deny", true);
  E("control: approve for 1 hour", await approve("on", r, "admin"), "allow");
  E("the row opens", await getRow("on", r), "allow", true);
  E("control: approve for 4 hours, someone let in by the default", await approve("nosw", r, "admin2", { hours: 4 }), "allow");
  E("the row opens, by the default", await getRow("nosw", r), "allow", true);
  E("control: approve a read only person", await approve("ro", r, "admin"), "allow");
  E("the row opens, read only and no groups entry", await getRow("ro", r), "allow", true);

  // -- what a grant does not do
  const other = await fresh();
  E("another row stays locked", await getRow("on", other), "deny", true);
  E("list rows of the group", await query(tok("on"), "crm_rows", [["client", "C1"], ["group", "server"]]), "deny");
  E("list rows by client", await query(tok("on"), "crm_rows", [["client", "C1"]]), "deny");
  E("list all rows", await call("GET", BASE + "/crm_rows?pageSize=5", tok("on")), "deny");
  E("control: list rows of a held group", await query(tok("on"), "crm_rows", [["client", "C1"], ["group", "basic"]]), "allow");
  E("read its history", await call("GET", BASE + "/crm_history/seed-" + r, tok("on")), "deny", true);
  E("read its stored password", await call("GET", BASE + "/crm_secrets/C1__" + r + "__pw", tok("on")), "deny", true);
  const cur = { client: "C1", section: "contacts", group: "server", order: 1, v: { name: "Example " + r, email: "x@example.com" }, rev: "seed-" + r };
  const write = (k, over) => commit(tok(k), rowWrites(Object.assign({}, cur, { id: r, v: { name: "Changed" }, rev: newRev(), by: mailOf(k), action: "change", before: { v: cur.v, group: "server" } }, over)));
  for (const k of ["on", "nosw", "ro"]) {
    E("change the row through a grant, " + k, await write(k, {}), "deny");
    E("move the row to a held group through a grant, " + k, await write(k, { group: "basic" }), "deny");
    E("delete the row through a grant, " + k, await commit(tok(k), deleteWrites(r, cur, mailOf(k))), "deny");
  }
  E("add a row to the group through a grant", await commit(tok("on"), rowWrites(Object.assign({}, cur, { id: "tr-new", rev: newRev(), by: mailOf("on"), action: "add", before: null }))), "deny");
  E("ask again while it is open", await ask("on", r, 2), "deny");
  E("read own grant", await call("GET", BASE + "/crm_grants/" + gid("on", r), tok("on")), "allow", true);
  E("read someone else's grant", await call("GET", BASE + "/crm_grants/" + gid("nosw", r), tok("on")), "deny", true);
  E("list own grants", await query(tok("on"), "crm_grants", [["uid", uidOf("on")]]), "allow");
  E("list all grants as a tech", await call("GET", BASE + "/crm_grants?pageSize=5", tok("on")), "deny");
  E("admin lists grants", await call("GET", BASE + "/crm_grants?pageSize=5", tok("admin")), "allow");

  // -- nobody stretches a grant or rewrites a decision
  const later = new Date(Date.now() + 3 * H);
  for (const k of ["on", "admin"]) {
    E("extend the grant, " + k, await commit(tok(k), [patch("crm_grants/" + gid("on", r), { until: later })]), "deny");
    E("extend grant and request together, " + k, await commit(tok(k), [patch("crm_grants/" + gid("on", r), { until: later }, "at"), patch("crm_requests/" + rid("on", r), { until: later, hours: 4 }, "decidedAt")]), "deny");
    E("change the note afterwards, " + k, await commit(tok(k), [patch("crm_requests/" + rid("on", r), { note: "Never mind" })]), "deny");
    E("turn approved into denied, " + k, await deny("on", r, k), "deny");
  }
  E("approve twice", await approve("on", r, "admin", { hours: 4 }), "deny");
  E("point the grant at someone else's older request", await commit(tok("admin"), [patch("crm_grants/" + gid("on", r), { request: rid("nosw", r) })]), "deny");
  E("delete the grant without the record", await end("on", r, "admin", 1, { noRequest: true }), "deny");
  E("record an end that did not happen", await end("on", r, "admin", 1, { noGrant: true }), "deny");
  E("end own grant as a tech", await end("on", r, "on"), "deny");
  E("end with another name", await end("on", r, "admin", 1, { req: { endedBy: "someone" + D } }), "deny");
  E("end and change the note", await end("on", r, "admin", 1, { req: { note: "x" } }), "deny");
  E("control: end early", await end("on", r, "admin2"), "allow");
  E("locked again", await getRow("on", r), "deny", true);
  E("end twice", await end("on", r, "admin"), "deny");
  E("change the end afterwards", await commit(tok("admin"), [patch("crm_requests/" + rid("on", r), { endedBy: mailOf("admin") }, "endedAt")]), "deny");
  E("others keep theirs", await getRow("nosw", r), "allow", true);

  // -- the next request, and a denial
  E("overwrite number 1", await ask("on", r, 1), "deny");
  E("skip a number", await ask("on", r, 3), "deny");
  E("control: ask again", await ask("on", r, 2), "allow");
  E("reuse the old approval for a new grant", await approve("on", r, "admin", { n: 1 }), "deny");
  E("deny with a grant beside it", await commit(tok("admin"), [patch("crm_requests/" + rid("on", r, 2), { status: "denied", note: "", decidedBy: mailOf("admin") }, "decidedAt"), upd("crm_grants/" + gid("on", r), { uid: uidOf("on"), row: r, client: "C1", group: "server", until: new Date(Date.now() + H), by: mailOf("admin"), request: rid("on", r, 2) }, "at")]), "deny");
  E("deny with an until", await deny("on", r, "admin", 2, { until: new Date(Date.now() + H) }), "deny");
  E("control: deny", await deny("on", r, "admin", 2), "allow");
  E("still locked after a denial", await getRow("on", r), "deny", true);
  E("approve after a denial", await approve("on", r, "admin", { n: 2 }), "deny");
  E("control: ask a third time", await ask("on", r, 3), "allow");
  E("control: approve the third", await approve("on", r, "admin", { n: 3 }), "allow");
  E("open once more", await getRow("on", r), "allow", true);

  // -- time runs out, by the server's clock
  const seedGrant = (k, row, over = {}) => seed("crm_grants/" + gid(k, row), Object.assign({ uid: uidOf(k), row, client: "C1", group: "server", until: new Date(Date.now() + H), at: new Date(), by: mailOf("admin"), request: rid(k, row) }, over));
  r = await fresh();
  await seedGrant("on", r, { until: new Date(Date.now() - 1000) });
  E("a grant past its time", await getRow("on", r), "deny", true);
  await seed("crm_requests/" + rid("on", r), Object.assign(reqDoc("on", r), { status: "approved", hours: 1, until: new Date(Date.now() - 1000), at: new Date(), decidedAt: new Date(), decidedBy: mailOf("admin"), note: "" }));
  E("end one that already ran out", await end("on", r, "admin"), "deny");
  E("control: ask again after it ran out", await ask("on", r, 2), "allow");
  E("control: approve over the old grant", await approve("on", r, "admin", { n: 2 }), "allow");
  E("open again", await getRow("on", r), "allow", true);
  await seedGrant("on", r, { until: new Date(Date.now() + 1500) });
  E("open just before the time", await getRow("on", r), "allow", true);
  await new Promise(x => setTimeout(x, 1800));
  E("closed just after the time", await getRow("on", r), "deny", true);

  // -- a grant whose inside does not fit
  for (const [what, over] of Object.entries({ "another person inside": { uid: uidOf("nosw") }, "another row inside": { row: "tr-other" }, "another client inside": { client: "C2" }, "another group inside": { group: "network" }, "no until": { until: null } })) {
    await seedGrant("on", r, over); E("grant with " + what, await getRow("on", r), "deny", true);
  }
  // -- the row moves while it is open or waiting
  await seedGrant("on", r); E("control: open", await getRow("on", r), "allow", true);
  await seedRow(r, "network");
  E("the row moved to another group", await getRow("on", r), "deny", true);
  r = await fresh(); await ask("on", r); await seedRow(r, "network");
  E("approve after the row moved, old group", await approve("on", r, "admin"), "deny");
  E("approve after the row moved, new group", await approve("on", r, "admin", { grant: { group: "network" } }), "deny");
  E("control: deny after the row moved", await deny("on", r, "admin"), "allow");
  r = await fresh(); await ask("on", r); await wipe("crm_rows/" + r); await wipe("crm_names/" + r);
  E("approve after the row was deleted", await approve("on", r, "admin"), "deny");
  await seedGrant("on", r); E("read a deleted row through a grant", await getRow("on", r), "deny", true);

  // -- access lost beats a grant
  r = await fresh();
  for (const k of ["off", "paused", "kicked", "new", "out"]) { await seedGrant(k, r); E("a live grant, " + k, await getRow(k, r), "deny", true); }
  await seedGrant("nosw", r); E("control: default on", await getRow("nosw", r), "allow", true);
  await seed("loadout_settings/gate", { crm: false }); E("default switched off", await getRow("nosw", r), "deny", true);
  await seed("loadout_settings/gate", { crm: true });
  // -- a tech who asked and then became an admin cannot approve their own request
  r = await fresh(); await ask("on", r);
  await seed("loadout_users/u-on", { role: "admin" });
  E("approve own request after becoming an admin", await approve("on", r, "on"), "deny");
  E("deny own request after becoming an admin", await deny("on", r, "on"), "deny");
  await seed("loadout_users/u-on", PEOPLE.on.roster);
  E("control: another admin decides it", await approve("on", r, "admin2", { hours: 4, req: { note: "a".repeat(300) } }), "allow");
}

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
