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
//
// HOW TO RUN (Node 18 or later)
//   cd T:\ClaudeCodeRepo\work\watchtower
//   firebase emulators:exec --only firestore --project demo-crm "node <path>/crm/rules-test/crm.test.mjs"
// or hidden: tools\emu-hidden.ps1 -Project demo-crm -WorkDir <dir> -Command "node ..."
// If port 8080 is taken (it was on 2026-12-11), run from a scratch folder
// holding a copy of firestore.rules and a firebase.json with
//   { "firestore": { "rules": "firestore.rules" }, "emulators": { "firestore": { "port": 8381 }, "ui": { "enabled": false } } }
// First run, 2026-12-11: 288 passed, 0 failed.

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
async function call(method, url, tok, body) {
  const headers = { "Content-Type": "application/json" };
  if (tok) headers.Authorization = "Bearer " + tok;
  const r = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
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

console.log(passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
