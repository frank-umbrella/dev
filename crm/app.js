// CRM page code. Kept out of index.html so the Content-Security-Policy can refuse inline scripts.
import { readXlsx, cellRef, LIMITS } from "./xlsx.js?v=0.10.0";
import { matchWorkbook } from "./import.js?v=0.10.0";
import { createImporter } from "./import-ui.js?v=0.10.0";
const VERSION = "0.10.0";
const SDK = "https://www.gstatic.com/firebasejs/12.13.0/";
/* The apiKey is public by design; access is enforced by the rules. Same project as Loadout and Maps. */
const firebaseConfig = {
  apiKey:            "AIzaSyDKWHa-nmIzFvnLqF92rmzIXiSKe2HywQw",
  authDomain:        "watchtower-6fbe1.firebaseapp.com",
  projectId:         "watchtower-6fbe1",
  storageBucket:     "watchtower-6fbe1.firebasestorage.app",
  messagingSenderId: "637038228926",
  appId:             "1:637038228926:web:e8a793889c70162f0935ef"
};
const ALLOWED_DOMAIN = "umbrellaautomation.com";
const QUERY = new URLSearchParams(location.search);
const DEMO = QUERY.get("demo") === "1";
/* crm-worker on the umbrella account (crm/worker). It is already allowed in the page's security header. */
const WORKER_URL = "https://crm-worker.umbrelladev.workers.dev";

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function showOnly(id) { if (window.Switcher) Switcher.close(); ["#signin", "#refused", "#app"].forEach(s => { $(s).hidden = s !== id; }); }
function toast(m, stay) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), stay || 2400); }
const refusedMsg = e => e && e.code === "permission-denied" ? "The rules refused it." : ((e && e.message) || "Try again.");

/* Who may open the CRM at all (Access Portal 0.4.0, def: false). Admins always. Otherwise the
   person's own CRM switch if they have one, else Onboarding Default Access (loadout_settings/gate
   key crm), where a missing key means OFF, unlike Loadout and Maps. Paused accounts are refused.
   Read only (0.8.0): ro_crm beside the crm key that decides. A person's own ro_crm counts only
   with their own true/false crm. The rules and crm-worker repeat this test. */
const roleOf = d => !d ? "tech" : d.active === false ? "none" : (d.role || "tech");
function crmLevel(role, d, gate) {
  if (role === "none") return "off";
  if (role === "admin") return "full";
  const own = d && d.apps && typeof d.apps === "object" ? d.apps : {};
  const src = typeof own.crm === "boolean" ? own : gate || {};
  return src.crm !== true ? "off" : src.ro_crm === true ? "read" : "full";
}
const crmOpen = (role, d, gate) => crmLevel(role, d, gate) !== "off";

/* Access groups (PLAN section 4). The six starting groups; admins can add more.
   Colours are always shown with the group's name, never alone. */
const START_GROUPS = [
  { key: "basic", name: "Basic", color: "#64748b", order: 1 },
  { key: "general", name: "General", color: "#2e9e5b", order: 2 },
  { key: "network", name: "Network", color: "#2f7fd6", order: 3 },
  { key: "server", name: "Server admin", color: "#e08a1e", order: 4 },
  { key: "cloud", name: "Cloud admin", color: "#d64545", order: 5 },
  { key: "billing", name: "Domains and billing", color: "#8b5fd6", order: 6 }
];
const PALETTE = [["#64748b", "Slate"], ["#2e9e5b", "Green"], ["#2f7fd6", "Blue"], ["#e08a1e", "Orange"], ["#d64545", "Red"], ["#8b5fd6", "Purple"], ["#0f9aa8", "Teal"], ["#c2417f", "Pink"]];

/* ---------------- sections (stage 4a) ----------------
   Each section of a client page is a list of saved rows (crm_rows). A column marked pw is a
   password: its value never goes into Firestore, only through crm-worker. The keys and the
   section names must match crmCols() in crm.rules. Every section's first column is "name":
   that is what crm_names shows for a row the viewer cannot open.
   A fourth entry holds options: options (fixed choices), date (stored YYYY-MM-DD), more (shown on
   a second line under the row, so the table stays narrow enough to read), link (a web address gets an
   Open link beside it), tip (tooltip in Edit). */
const TWOFA = ["On", "On with SMS or voice", "Off", "Unknown"];
const accountCols = first => [["name", first], ["type", "Type"], ["user", "Username"], ["pw", "Password", 1],
  ["twofa", "2FA", 0, { options: TWOFA, tip: "Whether two-step sign-in is on for this account. Codes sent by text or phone call are easier to steal, so they have their own choice." }],
  ["method", "Method and app", 0, { more: 1, tip: "How the second step works and which app, for example Microsoft Authenticator." }],
  ["device", "Device", 0, { more: 1, tip: "The phone, tablet or security key that holds the second step, and whose it is." }],
  ["checked", "Last checked", 0, { more: 1, date: 1, tip: "The day someone last confirmed these 2FA details." }],
  ["codes", "Backup codes", 1, { more: 1 }]];
const SECTIONS = {
  profile: { tab: "overview", title: "Client profile", group: "basic", cols: [["address", "Address"], ["phone", "Phone"], ["contract", "Contract type"], ["isp", "Internet provider"], ["emailhost", "Email provider"], ["server", "Server name"], ["workgroup", "Workgroup or domain"], ["backup", "Server backup"]] },
  computers: { tab: "computers", title: "Computers", group: "general", cols: [["name", "Computer name"], ["lmi", "LogMeIn name"], ["location", "Location"], ["user", "Local user"], ["pw", "Local password", 1], ["ip", "IP address"]] },
  "admin-accounts": { tab: "accounts", title: "Administrator accounts", group: "server", cols: accountCols("Description") },
  "staff-accounts": { tab: "accounts", title: "Staff accounts", group: "general", cols: accountCols("Person") },
  network: { tab: "network", title: "Network and ISP", group: "network", cols: [["name", "Item"], ["ip", "IP address"], ["user", "Username"], ["pw", "Password", 1], ["notes", "Notes"]] },
  devices: { tab: "devices", title: "Devices", group: "general", cols: [["name", "Make and model"], ["conn", "Connection"], ["ip", "Static IP"], ["location", "Location"], ["func", "Function"], ["pw", "Password", 1]] },
  contacts: { tab: "contacts", title: "Client staff contacts", group: "basic", cols: [["name", "First name"], ["last", "Last name"], ["mobile", "Mobile"], ["office", "Office"], ["email", "Email"], ["title", "Title"]] },
  domains: { tab: "domains", title: "Domain and hosting", group: "billing", cols: [["name", "Domain"], ["registrar", "Registrar"], ["user", "Username"], ["pw", "Password", 1], ["expires", "Expires"]] },
  drives: { tab: "network", title: "Mapped drives", group: "server", cols: [["name", "Drive"], ["path", "Path"], ["user", "Username"], ["pw", "Password", 1], ["notes", "Notes"]] },
  /* the licence key uses the column key pw: a new secret key would run over the lookup limit in crm.rules */
  apps: { tab: "applications", title: "Applications and licences", group: "server", cols: [["name", "Application"], ["version", "Version"], ["vendor", "Vendor"],
    ["seats", "Seats", 0, { tip: "How many people or computers the licence covers." }], ["user", "Assigned to", 0, { tip: "The person, account or computer the licence is registered to." }], ["pw", "Licence key", 1], ["notes", "Notes", 0, { more: 1 }]] },
  support: { tab: "contacts", title: "Support numbers", group: "basic", cols: [["name", "Company"], ["phone", "Phone"], ["account", "Account number", 0, { tip: "The number the company asks for when you call about this client." }], ["website", "Website", 0, { link: 1 }], ["notes", "Notes"]] }
};
const TABS = [["overview", "Overview"], ["computers", "Computers"], ["accounts", "Accounts"], ["network", "Network"], ["applications", "Applications"], ["devices", "Devices"], ["contacts", "Contacts"], ["domains", "Domains"], ["loadout", "Loadout"], ["projects", "Projects"]];
const LATER = { loadout: "Product for this client, read live from Loadout. Comes in stage 6.", projects: "Per-project task grids. Come in stage 6." };
const tabSections = tab => Object.keys(SECTIONS).filter(k => SECTIONS[k].tab === tab);
const plainCols = sec => SECTIONS[sec].cols.filter(c => !c[2]);
const colLabel = (sec, k) => (SECTIONS[sec].cols.find(c => c[0] === k) || [k, k])[1];
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "");
/* a saved value as the page shows it: dates in words, built from their parts so no time zone can move the day */
const shown = (c, v) => c[3] && c[3].date && isDay(v) ? day(new Date(+v.slice(0, 4), v.slice(5, 7) - 1, +v.slice(8))) : v || "";
const profileId = cid => "profile-" + cid;
const ID_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), x => ID_CHARS[x % 62]).join("");
const ms = t => !t ? 0 : typeof t === "number" ? t : t.toMillis ? t.toMillis() : t instanceof Date ? t.getTime() : 0;
const day = t => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
const when = t => new Date(t).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
/* a row's values with empty cells left out, so "unchanged" compares cleanly and history stays short */
function cleanV(sec, v) { const o = {}; plainCols(sec).forEach(([k]) => { const x = String((v || {})[k] || "").trim(); if (x) o[k] = x.slice(0, 500); }); return o; }
const sameV = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b || {}).sort());

const st = { secrets: { client: null, map: {}, err: null, loading: false, missed: new Set() }, log: { rows: [], loaded: false, err: null, who: "", dir: "desc" }, getToken: null, gate: null,
  clients: [], clientsLoaded: false, clientsErr: null, showArchived: false, clientId: null, data: null, edit: null, hist: null,
  req: null, grants: [], clock: 0, sort: {},
  tab: "overview", view: "client", q: "", me: null, role: "tech", groups: [], members: new Map(), people: [], newColor: PALETTE[6][0], loaded: false };
const noHealth = () => ({ fields: [], total: 0, truncated: false, loaded: false, loading: false, err: null, flag: "" });
st.health = noHealth();
const noReqs = () => ({ list: [], loaded: false, err: null, truncated: false, notes: {}, fail: {}, busy: "" });
st.req = noReqs();
let store = null;   /* demoStore() or cloudStore(): the only code that reads or writes the database */

const isAdmin = () => st.role === "admin";
const grp = k => st.groups.find(g => g.key === k) || { key: k, name: k, color: "#888" };
/* View as (admins only): st.viewAs holds a person's uid, and every read check below answers for
   that person instead of the admin. Only the page's display changes; the admin's real access,
   the rules and the saved data are untouched, and nothing can be saved while previewing. */
const viewed = () => st.viewAs ? st.people.find(p => p.id === st.viewAs) || null : null;
const effAdmin = () => { const v = viewed(); return v ? roleOf(v) === "admin" : isAdmin(); };
const myGroups = () => effAdmin() ? st.groups.map(g => g.key) : ((st.members.get(st.viewAs || st.me.uid) || {}).groups || []);
/* the signed-in person's own groups, never the previewed person's: what the database lets them read and write */
const realGroups = () => isAdmin() ? st.groups.map(g => g.key) : ((st.members.get(st.me.uid) || {}).groups || []);
const can = k => effAdmin() || myGroups().includes(k);
const tag = k => { const g = grp(k); return '<span class="tag" style="--g:' + esc(g.color) + '"><i></i>' + esc(g.name) + "</span>"; };
const sorted = () => st.groups.slice().sort((a, b) => (a.order || 99) - (b.order || 99) || a.name.localeCompare(b.name));
const cur = () => st.clients.find(c => c.id === st.clientId) || null;
const preview = () => !!st.viewAs;
/* read only: the signed-in person's own level, and the level of whoever the page is drawn for */
const selfReadOnly = () => crmLevel(st.role, st.meDoc, st.gate) === "read";
const readOnly = () => { const v = viewed(); return v ? crmLevel(roleOf(v), v, st.gate) === "read" : selfReadOnly(); };

function copyable(v) { return v === "" || v == null ? '<span class="muted">-</span>' : '<span class="cp" tabindex="0" role="button" data-cp="' + esc(v) + '" title="Click to copy">' + esc(v) + "</span>"; }
/* a saved web address: plain text to copy, plus a link only when it really is http or https */
function webAddress(v) { try { const u = new URL(v); return /^https?:$/.test(u.protocol) && u.hostname ? u.href : ""; } catch (e) { return ""; } }
function plainCell(c, v) {
  const url = c[3] && c[3].link && v ? webAddress(v) : "";
  return copyable(shown(c, v)) + (url ? ' <a class="open" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="Opens ' + esc(url) + ' in a new tab">Open</a>' : "");
}
function lockedText(g) { return "Locked. Needs the " + esc(grp(g).name) + " group."; }

/* ---------------- passwords (stage 3, saved rows since 4b) ----------------
   A password is filed under its saved row: <client>__<rowId>__<column key>. crm-worker reads
   the row itself and decides from it: the client, which columns are passwords (its PW_SECTIONS,
   mirrored by the columns marked as passwords in SECTIONS above) and the access group. The page
   sends only the id (and the new value on Set); nothing it says about group or label is used.
   Anyone holding the row's group may add, change, reveal and copy; every action is logged. */
/* what a secret column is called in buttons and messages */
const pwWord = (sec, col) => col === "codes" ? "backup codes" : sec === "apps" ? "licence key" : "password";
const secretId = (cid, rowId, col) => cid + "__" + rowId + "__" + col;
const MASK = "&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;";
const muted = (t, tip) => '<span class="muted"' + (tip ? ' title="' + esc(tip) + '"' : "") + ">" + esc(t) + "</span>";
let secretsT = null;
/* row: { id }, readable by the viewer (locked rows never reach here). label is only shown in the Set dialog. */
function pwCell(row, col, label) {
  const id = secretId(st.clientId, row.id, col), S = st.secrets;
  if (S.client !== st.clientId) return muted(S.err ? "Unavailable" : "Loading...", S.err ? "The password service did not answer: " + S.err : "");
  const meta = S.map[id];
  if (!meta) {
    /* a row added, restored or opened to you since the list was read: ask the worker once more */
    if (!S.missed.has(id)) { S.missed.add(id); clearTimeout(secretsT); secretsT = setTimeout(loadSecrets, 50); return muted("Loading..."); }
    return muted(S.loading ? "Loading..." : "Unavailable", "The password service did not list this field. Reload the page to try again.");
  }
  const btn = (attr, text, tip) => '<button class="btn sm" ' + attr + '="' + esc(id) + '" data-label="' + esc(label) + '"' + (preview() ? " disabled" : "") + ' title="' + esc(preview() ? "Off while previewing." : tip) + '">' + text + "</button>";
  const what = pwWord(row.section, col);
  const noSet = readOnly() || row.viaGrant;   /* timed access never sets */
  if (!meta.set) return muted("Not set") + (noSet ? "" : " " + btn("data-setpw", "Set", "Stores the " + what + " encrypted. Logged with your name."));
  if (meta.needsAdmin) return muted("Needs an admin", "This row was deleted and added again after its " + what + (col === "codes" ? " were" : " was") + " saved. An admin must set the " + what + " again before anyone else can use it.");
  const by = meta.updatedBy ? "Set by " + meta.updatedBy + (meta.updatedAt ? ", " + day(meta.updatedAt) : "") + ". " : "";
  return '<span class="secret" id="sv_' + esc(id) + '" title="' + esc(by + "Hidden until you press Reveal.") + '">' + MASK + "</span> " + btn("data-reveal", "Reveal", "Shows the " + what + " for 10 seconds. Logged with your name.") + " " +
    btn("data-copypw", "Copy", "Copies the " + what + " without showing it. Cleared from the clipboard after 30 seconds. Logged with your name.") + (noSet ? "" : " " + btn("data-setpw", "Change", "Replaces the stored " + what + ". Logged with your name."));
}

/* The worker, or a stand-in in demo mode. Never caches a value: a reveal is fetched each time. */
async function api(path, body) {
  if (DEMO) return demoApi(path, body);
  if (!WORKER_URL) throw new Error("The password service is not connected yet.");
  const token = await st.getToken();
  const r = await fetch(WORKER_URL + path, { method: "POST", headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  let out = {}; try { out = await r.json(); } catch (e) {}
  if (!r.ok) { const e = new Error(out.detail || ("The password service answered " + r.status)); e.status = r.status; throw e; }
  return out;
}
const noSecrets = () => ({ client: null, map: {}, err: null, loading: false, missed: new Set() });
/* Which password fields of this client's rows you hold are set (never a value). Rows of groups you
   do not hold are not listed; the page shows those rows as locked anyway. */
async function loadSecrets() {
  const cid = st.clientId; if (!cid) return;
  const keep = st.secrets.client === cid || st.secrets.client === null ? st.secrets.missed : new Set();
  st.secrets.loading = true;
  try {
    const out = await api("/secrets/list", { clientId: cid });
    if (st.clientId !== cid) return;
    st.secrets = { client: cid, map: Object.fromEntries((out.secrets || []).map(s => [s.id, s])), err: null, loading: false, missed: keep }; if (out.truncated) toast("This client has more passwords than one check can read. Some may show as Not set.");
  } catch (e) { if (st.clientId === cid) st.secrets = Object.assign(noSecrets(), { err: e.message, missed: keep }); }
  renderMain();
}
async function revealPw(id, copy) {
  try {
    const out = await api("/secrets/reveal", { id, action: copy ? "copy" : "reveal" });
    if (copy) {
      try { await navigator.clipboard.writeText(out.value); toast("Copied, and logged. Cleared from the clipboard in 30 seconds."); }
      catch (e) { toast("The browser refused the clipboard. Use Reveal instead."); return; }
      /* clear it after 30 s, but only if it still holds this value (never wipe something copied since) */
      const v = out.value;
      setTimeout(async () => { try { if ((await navigator.clipboard.readText()) === v) await navigator.clipboard.writeText(""); } catch (e) {} }, 30000);
      return;
    }
    const el = document.getElementById("sv_" + id); if (!el) return;
    el.textContent = out.value; toast("Shown for 10 seconds, and logged");
    setTimeout(() => { if (el.isConnected) el.innerHTML = MASK; }, 10000);
  } catch (e) { toast(e.message); }
}
/* backup codes are usually several lines, so they get a text box instead of the password field */
const pwField = () => $("#pwDialog").dataset.kind === "codes" ? $("#pwLines") : $("#pwValue");
function maskField() {
  const on = $("#pwShow").checked;
  $("#pwValue").type = on ? "text" : "password"; $("#pwLines").classList.toggle("masked", !on);
}
function openSetDialog(id, label) {
  if (readOnly()) return;
  const d = $("#pwDialog"), codes = id.endsWith("__codes"), row = st.data && st.data.rows.get(id.split("__")[1]), what = pwWord(row && row.section, codes ? "codes" : "pw");
  d.dataset.id = id; d.dataset.kind = codes ? "codes" : "pw";
  $("#pwTitle").textContent = "Set " + what; d.dataset.what = what;
  $("#pwFieldLabel").textContent = "New " + what + (codes ? ", one per line" : ""); $("#pwFieldLabel").htmlFor = pwField().id;
  $("#pwValue").hidden = codes; $("#pwLines").hidden = !codes; $("#pwLines").value = "";
  $("#pwLabel").textContent = label;
  $("#pwValue").value = ""; $("#pwShow").checked = false; maskField(); $("#pwErr").hidden = true; $("#pwSave").disabled = false;
  d.showModal(); pwField().focus();
}
/* access turned read only (or back) while the dialog is open: say so, and keep what was typed */
function syncSetDialog() {
  if (!$("#pwDialog").open) return;
  const ro = selfReadOnly();
  $("#pwSave").disabled = ro;
  $("#pwErr").textContent = ro ? "Your access changed to read only, so this was not saved." : ""; $("#pwErr").hidden = !ro;
}
async function savePw() {
  const d = $("#pwDialog"), v = pwField().value;
  if (selfReadOnly()) { syncSetDialog(); return; }
  if (!v.trim()) { $("#pwErr").textContent = "Type the " + d.dataset.what + " first."; $("#pwErr").hidden = false; return; }
  $("#pwSave").disabled = true;
  try {
    await api("/secrets/set", { id: d.dataset.id, value: v });
    d.close(); toast("Saved, and logged"); loadSecrets();
  } catch (e) { $("#pwErr").textContent = e.message; $("#pwErr").hidden = false; }
  finally { $("#pwSave").disabled = selfReadOnly(); }
}

/* Reveal log (admins). Filter by one person to get the offboarding list: everything they revealed or copied. */
const ACT = { reveal: "Revealed", copy: "Copied", add: "Added", change: "Changed", refused: "Refused", limit: "Hit the reveal limit", health: "Viewed password health" };
function logView() {
  if (!isAdmin()) return "<h1>Reveal log</h1><p class=\"sub\">Only admins can read the log.</p>";
  const rows = st.log.rows || [], who = st.log.who || "";
  st.log.people = [...new Set((st.log.people || []).concat(rows.map(r => r.email)))].sort();
  const people = st.log.people;
  const list = who ? rows.filter(r => r.email === who) : rows;
  const dir = st.log.dir || "desc";
  const shown = list.slice().sort((a, b) => (dir === "asc" ? 1 : -1) * ((a.at || 0) - (b.at || 0)));
  let h = '<h1>Reveal log</h1><p class="sub">Every reveal, copy and change of a password, backup codes or licence key, newest first. Pick a person to see what they have seen: when someone leaves, those are the ones to change.</p>';
  h += '<div class="card"><div class="form"><label>Person<select id="logWho" class="sel"><option value="">Everyone</option>' + people.map(p => '<option' + (p === who ? " selected" : "") + ">" + esc(p) + "</option>").join("") + "</select></label></div>";
  /* the reveal cap: anyone who hit it in what is shown gets a warning at the top */
  const hit = [...new Set(rows.filter(r => r.action === "limit").map(r => r.email))];
  if (hit.length) h += '<div class="later warnline"><b>Reveal limit reached by ' + esc(hit.join(", ")) + '.</b> More than the allowed reveals in a short time were refused. Check what they opened below.</div>';
  if (st.log.truncated) h += '<div class="later"><b>Only the ' + (who ? "first 5,000 entries for this person" : "newest 500 entries") + ' are shown.</b> ' + (who ? "There are more: ask for a full export before relying on this list." : "Pick a person to see all of theirs.") + "</div>";
  if (st.log.err) h += '<div class="later">Could not load the log: ' + esc(st.log.err) + "</div>";
  else if (!st.log.loaded) h += '<div class="later">Loading...</div>';
  else if (!shown.length) h += '<div class="later">Nothing logged yet.</div>';
  else {
    if (who) {
      const seen = [...new Map(list.filter(r => r.action === "reveal" || r.action === "copy").map(r => [r.secretId, r])).values()];
      h += '<div class="later"><b>' + seen.length + "</b> password field" + (seen.length === 1 ? "" : "s") + " revealed or copied by " + esc(who) + ", backup codes and licence keys included. Change these if they leave.</div>";
    }
    h += '<table><tr class="hd"><th><button class="sortbtn" data-logsort="1" title="Sort by time">When ' + (dir === "asc" ? "&uarr;" : "&darr;") + "</button></th><th>Who</th><th>What</th><th>Client</th><th>Field</th><th>Group</th></tr>" +
      shown.map(r => '<tr><td data-l="When">' + esc(r.at ? when(r.at) : "") + '</td><td data-l="Who">' + esc(r.email) + '</td><td data-l="What">' + esc(ACT[r.action] || r.action) + (r.via === "grant" ? '<div class="muted" title="Opened through an approved request, not through a group">Timed access</div>' : "") +
        '</td><td data-l="Client">' + esc((st.clients.find(c => c.id === r.clientId) || {}).name || r.clientId) + '</td><td data-l="Field">' + esc(r.label) + '</td><td data-l="Group">' + (r.group ? tag(r.group) : "") + "</td></tr>").join("") + "</table>";
  }
  return h + "</div>";
}
async function loadLog() {
  st.log = Object.assign({}, st.log, { loaded: false, err: null });
  /* one person picked: read THAT person's entries from the server, not a slice of the newest (security review) */
  try { const res = await store.readLog(st.log.who || ""); st.log.rows = res.rows; st.log.truncated = res.truncated; st.log.loaded = true; } catch (e) { st.log.err = e && e.code === "permission-denied" ? "the rules refused it" : (e.message || String(e)); }
  if (st.view === "log") renderMain();
}

/* ---------------- timed access (0.10.0) ----------------
   Someone without a row's group can ask to open that one row. An admin approves it for 1 or 4 hours
   or denies it. Approval writes a grant, which opens the row for reading and for Reveal and Copy
   until its time. The rules and crm-worker check the grant by the server's clock on every read;
   what is here only draws it, and locks the row again when the time is up.
   st.req.list: every request (admins) or your own. st.grants: the same for grants. */
const nowMs = () => Date.now() + st.clock;   /* st.clock: how far this computer's clock is from the server's */
const clockTime = t => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const atTime = t => new Date(t).toDateString() === new Date(nowMs()).toDateString() ? clockTime(t) : when(t);
const seenUid = () => st.viewAs || (st.me && st.me.uid);
const liveGrants = uid => st.grants.filter(g => ms(g.until) > nowMs() && (!uid || g.uid === uid));
const grantFor = (rowId, group) => effAdmin() ? null : liveGrants(seenUid()).find(g => g.row === rowId && g.client === st.clientId && g.group === group) || null;
const lastReq = (uid, rowId) => st.req.list.filter(r => r.uid === uid && r.row === rowId).sort((a, b) => b.n - a.n)[0] || null;
const waiting = () => st.req.list.filter(r => r.status === "waiting").sort((a, b) => ms(a.at) - ms(b.at));
const personName = r => { const p = st.people.find(x => x.id === r.uid); return (p && p.name) || r.email; };
/* new requests from the database or the demo; tells the person when theirs was decided */
function takeRequests(list, more) {
  const before = new Map(st.req.list.map(r => [r.id, r.status])), mine = st.req.loaded && st.me && !isAdmin();
  st.req = Object.assign({}, st.req, { list, loaded: true, err: null }, more);
  if (mine) list.filter(r => r.uid === st.me.uid && before.get(r.id) === "waiting" && r.status !== "waiting").forEach(r =>
    toast(r.status === "approved" ? "Access to " + r.name + " approved until " + atTime(ms(r.until)) + "." : "Your request for " + r.name + " was denied.", 6000));
}
/* when the next grant runs out: drop its row and draw the lock again, without a reload */
let grantT = null;
function armGrants() {
  clearTimeout(grantT);
  const next = Math.min(...liveGrants().map(g => ms(g.until)));
  if (isFinite(next)) grantT = setTimeout(grantsDue, Math.min(next - nowMs() + 250, 2e9));
}
function grantsDue() { if (store && store.tick) store.tick(); render(); armGrants(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && st.grants.length) grantsDue(); });   /* a sleeping computer's timers run late */
/* what a locked row says, with the state of the person's own request */
function lockedCell(it) {
  const base = lockedText(it.group), Q = st.req;
  if (effAdmin()) return base;
  if (Q.err) return base + " " + muted("Requests cannot be loaded right now.", Q.err);
  if (!Q.loaded) return base;
  const r = lastReq(seenUid(), it.id), live = grantFor(it.id, it.group);
  const btn = text => ' <button class="btn sm" data-askrow="' + esc(it.id) + '"' + (preview() ? ' disabled title="Off while previewing."' : ' title="Asks an admin to open this one record for a few hours. Reading only."') + ">" + text + "</button>";
  const note = r && r.note ? ' Note: "' + esc(r.note) + '"' : "";
  if (live) return base + ' <span class="reqstate">Approved until ' + esc(atTime(ms(live.until))) + ". Opening...</span>";
  if (!r) return base + btn("Request access");
  if (r.status === "waiting") return base + ' <span class="reqstate">Waiting for an admin. You asked ' + esc(when(ms(r.at))) + ".</span>";
  if (r.status === "denied") return base + ' <span class="reqstate">Request denied by ' + esc(r.decidedBy) + ", " + esc(when(ms(r.decidedAt))) + "." + note + "</span>" + btn("Ask again");
  if (r.endedAt) return base + ' <span class="reqstate">Your access was ended by ' + esc(r.endedBy) + ", " + esc(when(ms(r.endedAt))) + ".</span>" + btn("Ask again");
  if (ms(r.until) > nowMs()) return base + ' <span class="reqstate">The record changed after your access was approved, so it closed.</span>' + btn("Ask again");
  return base + ' <span class="reqstate">Your access ran out, ' + esc(when(ms(r.until))) + ".</span>" + btn("Ask again");
}
const openUntil = g => '<div class="until" title="' + esc("Timed access approved by " + g.by + ". Reading, Reveal and Copy only.") + '">Open until ' + esc(atTime(ms(g.until))) + "</div>";

function openAsk(rowId) {
  const it = Object.keys(SECTIONS).flatMap(sectionItems).find(x => x.id === rowId), d = $("#reqDialog");
  if (!it || preview() || isAdmin()) return;
  d.dataset.row = rowId;
  $("#reqWhat").textContent = (it.name || SECTIONS[sectionOf(rowId)].title) + ", " + cur().name + ". Needs the " + grp(it.group).name + " group.";
  $("#reqReason").value = ""; $("#reqReason").classList.add("unset"); $("#reqErr").hidden = true; $("#reqSend").disabled = false;
  d.showModal(); $("#reqReason").focus();
}
const sectionOf = rowId => { const d = st.data, x = d && (d.names.get(rowId) || d.rows.get(rowId)); return x ? x.section : ""; };
async function sendAsk() {
  const rowId = $("#reqDialog").dataset.row, reason = $("#reqReason").value.trim();
  const err = m => { $("#reqErr").textContent = m; $("#reqErr").hidden = false; };
  if (reason.length < 3) { err("Say in a few words why you need it."); $("#reqReason").focus(); return; }
  const name = st.data && st.data.names.get(rowId);
  if (!name) return err("This record was deleted.");
  const last = lastReq(st.me.uid, rowId);
  $("#reqSend").disabled = true;
  try {
    await store.askAccess({ uid: st.me.uid, email: st.me.email, row: rowId, client: name.client, section: name.section, group: name.group, name: name.name || "", reason, n: last ? last.n + 1 : 1 });
    $("#reqDialog").close(); toast("Request sent. You will see the answer on the record.", 4000);
  } catch (e) { console.warn("CRM: request failed", e); err("Could not send it. " + refusedMsg(e)); }
  finally { $("#reqSend").disabled = false; }
}
/* what: 1 or 4 (hours), "deny" or "end" */
async function decide(id, what) {
  const r = st.req.list.find(x => x.id === id); if (!r || st.req.busy || !isAdmin()) return;
  st.req.busy = id; delete st.req.fail[id]; renderMain();
  try {
    if (what === "end") { await store.endGrant(r); toast("Ended. " + r.name + " is locked again for " + personName(r) + "."); }
    else {
      await store.decide(r, what === "deny" ? 0 : what, (st.req.notes[id] || "").trim());
      delete st.req.notes[id];
      toast(what === "deny" ? "Denied" : "Approved for " + (what === 1 ? "1 hour" : what + " hours"));
    }
  } catch (e) { console.warn("CRM: decision failed", e); st.req.fail[id] = "Not saved. " + refusedMsg(e); }
  st.req.busy = ""; render();
}
/* sortable headings: a press goes ascending, descending, then back to the usual order */
function sortTh(table, key, label) {
  const s = st.sort[table], on = s && s.key === key;
  return '<th aria-sort="' + (on ? (s.dir > 0 ? "ascending" : "descending") : "none") + '"><button class="sortbtn" data-sort="' + table + "|" + key + '" title="Sorts by this column. Press again to reverse, and once more for the usual order.">' + esc(label) + (on ? (s.dir > 0 ? " &uarr;" : " &darr;") : ' <span aria-hidden="true">&varr;</span>') + "</button></th>";
}
function pressSort(table, key) {
  const s = st.sort[table];
  st.sort[table] = !s || s.key !== key ? { key, dir: 1 } : s.dir > 0 ? { key, dir: -1 } : null;
}
/* the headings are gone when a table folds into cards on a narrow screen, so the same choice is offered as a list */
const sortPick = (table, cols) => { const s = st.sort[table], v = s ? s.key + "|" + s.dir : ""; return '<label class="sortpick">Sort by<select class="sel" data-sortpick="' + table + '"><option value="">Usual order</option>' +
  cols.flatMap(([k, l]) => [[k + "|1", l + ", ascending"], [k + "|-1", l + ", descending"]]).map(([x, l]) => '<option value="' + x + '"' + (x === v ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select></label>"; };
function sortList(table, list, val) {
  const s = st.sort[table]; if (!s) return list;
  return list.slice().sort((a, b) => { const x = val(a, s.key), y = val(b, s.key); return s.dir * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" })); });
}
const clientName = id => (st.clients.find(c => c.id === id) || {}).name || id;
const recordName = r => r.name || (SECTIONS[r.section] || { title: r.section }).title;
function resultOf(r) {
  if (r.status === "waiting") return "Waiting";
  if (r.status === "denied") return "Denied";
  const h = "Approved for " + (r.hours === 1 ? "1 hour" : r.hours + " hours");
  return h + (r.endedAt ? ", ended early by " + r.endedBy + ", " + when(ms(r.endedAt)) : ms(r.until) > nowMs() ? ", until " + when(ms(r.until)) : ", ran out " + when(ms(r.until)));
}
const REQ_COLS = [["at", "Asked"], ["who", "Who"], ["client", "Client"], ["record", "Record"], ["reason", "Reason"], ["result", "Result"], ["by", "Decided by"]];
function requestsView() {
  if (!isAdmin()) return "<h1>Access requests</h1><p class=\"sub\">Only admins decide requests.</p>";
  const Q = st.req, W = waiting();
  let h = '<h1>Access requests</h1><p class="sub">Someone without a record\'s group can ask to open it for a while. Approving opens that one record for reading, and for revealing and copying its passwords. They cannot change it. It closes by itself.</p>';
  if (Q.err) return h + '<div class="card"><div class="later">Could not load the requests. ' + esc(Q.err) + "</div></div>";
  if (!Q.loaded) return h + '<div class="card"><div class="later">Loading requests...</div></div>';
  const about = r => '<div class="rhead"><b>' + esc(personName(r)) + "</b> " + (personName(r) !== r.email ? '<span class="muted">' + esc(r.email) + "</span>" : "") + '</div><div class="rwhat">' + esc(recordName(r)) + ", " + esc(clientName(r.client)) + " " + tag(r.group) + "</div>";
  h += '<div class="card"><h2>Waiting for a decision</h2>';
  if (!W.length) h += '<div class="later">Nobody is waiting. New requests show up here by themselves.</div>';
  W.forEach(r => {
    const off = Q.busy ? " disabled" : "", id = esc(r.id);
    h += '<div class="rrow">' + about(r) + '<p class="rreason">' + esc(r.reason) + '</p><p class="stamp">Asked ' + esc(when(ms(r.at) || nowMs())) + "</p>" +
      '<label class="efield"><span class="flabel">Note to them (optional)</span><input type="text" maxlength="300" data-rnote="' + id + '" value="' + esc(Q.notes[r.id] || "") + '" title="They see this note beside the record. Never put a password here."></label>' +
      (Q.fail[r.id] ? '<p class="err" role="alert">' + esc(Q.fail[r.id]) + "</p>" : "") +
      '<div class="rbtns"><button class="btn on" data-approve="1" data-req="' + id + '"' + off + '>Approve for 1 hour</button><button class="btn on" data-approve="4" data-req="' + id + '"' + off + '>Approve for 4 hours</button><button class="btn" data-deny="1" data-req="' + id + '"' + off + ">Deny</button></div></div>";
  });
  h += '</div><div class="card"><h2>Open now</h2>';
  const open = liveGrants().sort((a, b) => ms(a.until) - ms(b.until)).map(g => ({ g, r: Q.list.find(r => r.id === g.request) })).filter(x => x.r);
  if (!open.length) h += '<div class="later">No timed access is open.</div>';
  open.forEach(({ g, r }) => { h += '<div class="rrow">' + about(r) + '<p class="stamp">Until ' + esc(when(ms(g.until))) + ". Approved by " + esc(g.by) + "</p>" + (Q.fail[r.id] ? '<p class="err" role="alert">' + esc(Q.fail[r.id]) + "</p>" : "") +
    '<div class="rbtns"><button class="btn" data-endgrant="1" data-req="' + esc(r.id) + '"' + (Q.busy ? " disabled" : "") + ' title="Locks the record again for this person at once">End now</button></div></div>'; });
  h += '</div><div class="card"><h2>Record of decisions</h2>';
  const val = (r, k) => k === "at" ? ms(r.at) : k === "who" ? personName(r) : k === "client" ? clientName(r.client) : k === "record" ? recordName(r) : k === "reason" ? r.reason : k === "result" ? resultOf(r) : r.decidedBy || "";
  const past = sortList("req", Q.list.filter(r => r.status !== "waiting").sort((a, b) => ms(b.at) - ms(a.at)), val);
  if (Q.truncated) h += '<div class="later"><b>Only the newest 500 requests are listed.</b> Older ones are kept in the database.</div>';
  if (!past.length) return h + '<div class="later">No request has been decided yet.</div></div>';
  h += '<div class="form narrowonly">' + sortPick("req", REQ_COLS) + "</div>";
  h += '<table><tr class="hd">' + REQ_COLS.map(c => sortTh("req", c[0], c[1])).join("") + "</tr>" + past.map(r => '<tr><td data-l="Asked">' + esc(when(ms(r.at))) + '</td><td data-l="Who">' + esc(personName(r)) + '</td><td data-l="Client">' + esc(clientName(r.client)) +
    '</td><td data-l="Record">' + esc(recordName(r)) + " " + tag(r.group) + '</td><td data-l="Reason">' + esc(r.reason) + '</td><td data-l="Result">' + esc(resultOf(r)) + (r.note ? '<div class="muted">Note: ' + esc(r.note) + "</div>" : "") + '</td><td data-l="Decided by">' + esc(r.decidedBy) + "<div class=\"muted\">" + esc(when(ms(r.decidedAt))) + "</div></td></tr>").join("") + "</table>";
  return h + "</div>";
}

/* ---------------- password health (0.10.0), admins ----------------
   crm-worker answers from marks it stored when each value was set: no password is decrypted or sent.
   Every viewing is logged. */
const FLAGS = [["old", "Old", "Set more than 12 months ago"], ["short", "Short", "Under 12 characters"], ["reused", "Reused", "The same value is stored in another field"], ["unchecked", "Not checked", "Not checked until it is next changed"]];
async function loadHealth() {
  const flag = st.health.flag, mine = st.health = Object.assign(noHealth(), { loading: true, flag });
  render();
  try { const r = await api("/secrets/health", {}); if (st.health !== mine) return; Object.assign(mine, { fields: r.fields, total: r.total, truncated: r.truncated, loaded: true }); }
  catch (e) { if (st.health !== mine) return; console.warn("CRM: password health failed", e); mine.err = e.message || String(e); }
  mine.loading = false;
  if (st.view === "health") renderMain();
}
const HEALTH_COLS = [["label", "Record and field"], ["flags", "What to look at"], ["set", "Last set"]];
function healthView() {
  if (!isAdmin()) return "<h1>Password health</h1><p class=\"sub\">Only admins see password health.</p>";
  const H = st.health;
  let h = '<h1>Password health</h1><p class="sub">Passwords that are over 12 months old, under 12 characters, or used in more than one place. No password is opened or shown here. Each viewing is written to the Reveal log.</p>';
  h += '<div class="card"><div class="form"><label>Show<select id="healthFlag" class="sel"><option value="">Everything listed</option>' + FLAGS.map(f => { const n = H.fields.filter(x => x.flags.includes(f[0])).length; return '<option value="' + f[0] + '"' + (H.flag === f[0] ? " selected" : "") + ">" + f[1] + (H.loaded ? " (" + n + ")" : "") + "</option>"; }).join("") + '</select></label><span class="narrowonly">' + sortPick("health", HEALTH_COLS) + "</span>" +
    '<button class="btn" data-healthagain="1"' + (H.loading ? " disabled" : "") + ' title="Reads the list again. This is logged as another viewing.">Check again</button></div>' +
    '<div class="later"><b>What is not checked.</b> Backup codes and licence keys are checked for age only. A password saved before this version shows as Not checked until it is next changed, because its length and reuse were not recorded.</div>';
  if (H.err) return h + '<div class="later"><span class="err" role="alert">Could not load it. ' + esc(H.err) + "</span></div></div>";
  if (!H.loaded) return h + '<div class="later">Checking passwords...</div></div>';
  if (H.truncated) h += '<div class="later warnline"><b>This list is not complete.</b> There are more stored passwords than one check can read, so some are missing here and some reuse may not be found.</div>';
  const list = H.flag ? H.fields.filter(f => f.flags.includes(H.flag)) : H.fields;
  if (!list.length) return h + '<div class="later">' + (!H.total ? "No passwords are stored yet." : H.flag ? "Nothing is listed under this filter." : "All " + H.total + " stored passwords passed.") + "</div></div>";
  h += '<div class="later">' + list.length + " of " + H.total + " stored passwords listed.</div></div>";
  const sizes = new Map(); H.fields.forEach(f => { if (f.reuse) sizes.set(f.reuse, (sizes.get(f.reuse) || 0) + 1); });
  const rank = f => FLAGS.reduce((n, x, i) => n + (f.flags.includes(x[0]) && x[0] !== "unchecked" ? 8 >> i : 0), 0);
  const val = (f, k) => k === "set" ? ms(Date.parse(f.setAt || 0)) : k === "flags" ? rank(f) * 1000 + (f.reuse || 0) : f.label;
  const text = (f, x) => x[0] !== "reused" ? x[2] : "Same value in " + (sizes.get(f.reuse) - 1) + " other field" + (sizes.get(f.reuse) > 2 ? "s" : "") + " (match " + f.reuse + ")";
  const clients = [...new Set(list.map(f => f.clientId))].sort((a, b) => clientName(a).localeCompare(clientName(b)));
  clients.forEach(cid => {
    const rows = sortList("health", list.filter(f => f.clientId === cid).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })), val);
    h += '<div class="card"><h2>' + esc(clientName(cid)) + ' <span class="muted">' + rows.length + '</span></h2><table class="health"><tr class="hd">' + HEALTH_COLS.map(c => sortTh("health", c[0], c[1])).join("") + "</tr>" +
      rows.map(f => '<tr><td data-l="Record and field"><button class="linkbtn" data-goto="' + esc(f.clientId + "|" + f.rowId + "|" + f.section) + '" title="Opens this record">' + esc(f.label) + '</button></td><td data-l="What to look at">' +
        FLAGS.filter(x => f.flags.includes(x[0])).map(x => '<div class="hflag"><b>' + (x[0] === "unchecked" ? x[2] + "</b>" : x[1] + "</b> " + esc(text(f, x))) + "</div>").join("") + '</td><td data-l="Last set">' + (f.setAt ? esc(day(f.setAt)) : "Not recorded") + "</td></tr>").join("") + "</table></div>";
  });
  return h + '<p class="muted">Fields with the same match number hold the same value. The numbers are made up each time you check.</p>';
}
/* open a client at one row: the row is scrolled to and marked once it has loaded */
function goTo(cid, rowId, section) {
  leave(() => { openClient(cid); st.tab = (SECTIONS[section] || { tab: "overview" }).tab; st.goto = rowId; render(); });
}
function showGoto() {
  if (!st.goto || st.view !== "client") return;
  const el = document.getElementById("row_" + st.goto); if (!el) return;
  if (!showGoto.t) showGoto.t = setTimeout(() => { st.goto = null; showGoto.t = 0; }, 1500);   /* the rest of the client is still loading and redraws the page */
  el.classList.add("found"); el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true });
}

/* ---------------- a client's saved rows ---------------- */
/* Every row of one section, in order: readable ones with their values, the rest by name only. */
function sectionItems(sec) {
  const d = st.data; if (!d || d.client !== st.clientId) return [];
  const ids = new Set();
  d.names.forEach((n, id) => { if (n.section === sec) ids.add(id); });
  d.rows.forEach((r, id) => { if (r.section === sec) ids.add(id); });
  return [...ids].map(id => {
    const row = d.rows.get(id), name = d.names.get(id) || {};
    const group = row ? row.group : name.group;
    const mine = can(group), grant = mine || (name.group && name.group !== group) ? null : grantFor(id, group);
    return { id, row: row ? Object.assign({ id, viaGrant: !mine && !!grant }, row) : null, name: row ? (row.v || {}).name || "" : name.name || "", group, order: (row || name).order || 0, grant, open: !!row && (mine || !!grant) };
  }).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
const canEditAny = () => !readOnly() && (isAdmin() || realGroups().length > 0);
/* the newest edit among the rows the viewer can read */
function stampOf(items) {
  let best = null;
  items.forEach(it => { if (it.open && it.row.updatedAt !== undefined && (!best || ms(it.row.updatedAt) > ms(best.updatedAt))) best = it.row; });
  return best ? '<span class="stamp">Edited by ' + esc(best.updatedBy || "unknown") + ", " + esc(day(ms(best.updatedAt) || Date.now())) + "</span>" : "";
}
function cardHead(sec, items, extra) {
  const S = SECTIONS[sec], ed = editing(sec);
  let btns = "";
  if (ed && readOnly()) btns = '<button class="btn sm" data-ecancel="1" title="Closes the fields. Asks first, because what you typed is not saved.">Close</button>';
  else if (ed) btns = '<button class="btn sm" data-ecancel="1">Cancel</button><button class="btn sm on" data-esave="1"' + (ed.saving ? " disabled" : "") + ">" + (ed.saving ? "Saving..." : "Save") + "</button>";
  else if (canEditAny() && st.data && st.data.loaded && !(extra && extra.noEdit)) btns = '<button class="btn sm" data-edit="' + esc(sec) + '"' + (preview() ? ' disabled title="Off while previewing. Nothing can be saved."' : ' title="Turns this section into fields you can change"') + ">Edit</button>";
  return '<div class="cardhead"><h2>' + esc(S.title) + (extra && extra.tag ? " " + extra.tag : "") + '</h2><div class="headr">' + stampOf(items) + btns + "</div></div>";
}
function editing(sec) { return st.edit && st.edit.sec === sec && st.edit.cid === st.clientId ? st.edit : null; }
function dataState() {
  const d = st.data;
  if (!d || d.client !== st.clientId || !d.loaded) return '<div class="later">' + (d && d.err ? "Could not load this client's records. " + esc(d.err) : "Loading...") + "</div>";
  return "";
}
const histBtn = id => isAdmin() && !preview() ? '<button class="btn sm" data-hist="' + esc(id) + '" title="Every saved version of this row, with Restore">History</button>' : "";

function tableCard(sec) {
  const S = SECTIONS[sec], items = sectionItems(sec), ed = editing(sec), wait = dataState();
  let h = '<div class="card">' + cardHead(sec, items);
  if (wait) return h + wait + "</div>";
  if (ed) return h + editBody(sec, items, ed) + "</div>";
  if (!items.length) return h + '<div class="later">Nothing saved here yet.' + (canEditAny() && !preview() ? " Use Edit to add a row." : "") + "</div></div>";
  const hist = isAdmin() && !preview(), more = S.cols.filter(c => c[3] && c[3].more), cols = S.cols.filter(c => !more.includes(c));
  h += '<table><tr class="hd"><th>Group</th>' + cols.map(c => "<th>" + esc(c[1]) + "</th>").join("") + "</tr>";
  items.forEach(it => {
    if (!it.open) { h += '<tr class="locked" tabindex="-1" id="row_' + esc(it.id) + '"><td data-l="Group">' + tag(it.group) + '</td><td data-l="' + esc(S.cols[0][1]) + '">' + esc(it.name) + '</td><td colspan="' + (cols.length - 1) + '" data-l="Details">' + lockedCell(it) + "</td></tr>"; return; }
    const v = it.row.v || {}, cell = c => c[2] ? pwCell(it.row, c[0], (v.name || S.title) + ": " + c[1]) : plainCell(c, v[c[0]]);
    /* History sits under the group tag, not in a column of its own, to keep the table narrow */
    h += '<tr tabindex="-1" id="row_' + esc(it.id) + '"' + (more.length ? ' class="hasmore"' : "") + '><td data-l="Group">' + tag(it.group) + (it.grant ? openUntil(it.grant) : "") + (hist ? '<div class="hbtn">' + histBtn(it.id) + "</div>" : "") + "</td>" + cols.map(c => '<td data-l="' + esc(c[1]) + '">' + cell(c) + "</td>").join("") + "</tr>";
    if (more.length) h += '<tr class="more"><td class="moretd" colspan="' + (cols.length + 1) + '"><div class="morel">' + more.map(c => "<div" + (c[2] ? ' class="wide"' : "") + "><b>" + esc(c[1]) + "</b>" + cell(c) + "</div>").join("") + "</div></td></tr>";
  });
  h += "</table>";
  if (hist) h += '<div class="cardfoot"><button class="btn sm" data-deleted="' + esc(sec) + '" title="Rows deleted from this section, with Restore">Deleted rows</button></div>';
  return h + "</div>";
}
function overviewCard() {
  const c = cur(), items = sectionItems("profile"), it = items[0], ed = editing("profile"), wait = dataState();
  const lockedProfile = it && !it.open;
  let h = '<div class="card">' + cardHead("profile", items, { tag: it ? tag(it.group) + (it.open && it.grant ? openUntil(it.grant) : "") : "", noEdit: lockedProfile || (it && it.grant) });
  if (wait) return h + wait + "</div>";
  if (ed) return h + editBody("profile", items, ed) + "</div>";
  if (lockedProfile) return h + '<div class="later">' + lockedCell(it) + "</div></div>";
  const v = it ? it.row.v || {} : {};
  const fixed = [["Internal client ID", c.id], ["Loadout client", c.loadoutClientId || "Not linked"]];
  const kv = SECTIONS.profile.cols.slice(0, 2).map(x => [x[1], v[x[0]] || ""]).concat(fixed, SECTIONS.profile.cols.slice(2).map(x => [x[1], v[x[0]] || ""]));
  h += '<div class="kv">' + kv.map(x => "<div><b>" + esc(x[0]) + "</b>" + copyable(x[1]) + "</div>").join("") + "</div>";
  if (!it) h += '<div class="later">No profile saved yet.' + (canEditAny() && !preview() ? " Use Edit to fill it in." : "") + "</div>";
  else if (isAdmin() && !preview()) h += '<div class="cardfoot">' + histBtn(it.id) + "</div>";
  return h + "</div>";
}

/* ---------------- Edit ----------------
   st.edit holds one section's rows as fields. Only rows the person can read are in it; locked rows
   are shown by name and never touched. Saving writes each changed row as one batch (row, name and
   history together, as crm.rules requires). */
function groupForNew(sec) {
  if (isAdmin()) return SECTIONS[sec].group;
  const mine = realGroups();
  return mine.includes(SECTIONS[sec].group) ? SECTIONS[sec].group : (sorted().map(g => g.key).find(k => mine.includes(k)) || "");
}
function startEdit(sec) {
  if (readOnly()) return;
  const items = sectionItems(sec).filter(it => it.open && !it.grant);
  const rows = items.map(it => ({ id: it.id, isNew: false, baseRev: it.row.rev, baseV: cleanV(sec, it.row.v), baseGroup: it.row.group, v: Object.assign({}, it.row.v), group: it.row.group, order: it.order, del: false }));
  /* the profile is one row with a fixed id, so two people can never start two profiles */
  if (sec === "profile" && !rows.length && !sectionItems(sec).length) rows.push(blankRow(sec, profileId(st.clientId)));
  st.edit = { sec, cid: st.clientId, rows, saving: false, err: null };
  if (sec !== "profile" && !rows.length) addEditRow();
  renderMain();
  const first = document.querySelector("[data-ek]"); if (first) first.focus();
}
function blankRow(sec, id) {
  const all = sectionItems(sec).map(it => it.order).concat(st.edit ? st.edit.rows.map(r => r.order) : []);
  return { id: id || newId(), isNew: true, baseRev: null, baseV: {}, baseGroup: null, v: {}, group: groupForNew(sec), order: Math.max(0, ...all) + 1, del: false };
}
function addEditRow() { st.edit.rows.push(blankRow(st.edit.sec)); }
function rowChanged(r) {
  if (r.isNew) return !r.del && Object.keys(cleanV(st.edit.sec, r.v)).length > 0;
  return r.del || r.group !== r.baseGroup || !sameV(cleanV(st.edit.sec, r.v), r.baseV);
}
const dirty = () => !!st.edit && st.edit.rows.some(rowChanged);
/* Import from an Excel file (import-ui.js). It gets what it needs handed over, and saves only
   through the same store and worker calls as the rest of this page. */
const importer = createImporter({ $, esc, st, SECTIONS, plainCols, cleanV, isDay, readXlsx, matchWorkbook, cellRef, LIMITS, DEMO, isAdmin, preview, readOnly: selfReadOnly,
  sorted, tag, newId, profileId, secretId, api, ask: (...a) => ask(...a), refusedMsg, nextClientId: n => nextClientId(n), store: () => store,
  render: () => render(), openClient: id => openClient(id), sample: () => import("./sample-xlsx.js?v=0.10.0"),
  follow: id => { st.clientId = id; clearTimeout(secretsT); st.secrets = noSecrets(); store.openClient(id); } });
function fieldSize(v) { return Math.min(40, Math.max(12, String(v || "").length + 2)); }
function editBody(sec, items, ed) {
  /* ro here means access turned read only mid-edit: the fields stay, locked, so typed text is never dropped silently */
  const S = SECTIONS[sec], ro = readOnly();
  let h = "";
  if (ro) h += '<div class="later warnline" role="alert"><b>Your access changed to read only while you were editing.</b> What you typed is still in the fields below, but it is not saved. Copy anything you need, then press Close.</div>';
  if (ed.err) h += '<div class="later errline" role="alert">' + esc(ed.err) + "</div>";
  const byId = new Map(ed.rows.map(r => [r.id, r]));
  const locked = items.filter(it => !it.open || it.grant);
  const order = ed.rows.slice().sort((a, b) => a.order - b.order);
  order.forEach(r => {
    const title = sec === "profile" ? "Profile" : (r.v.name || (r.isNew ? "New row" : "Row"));
    h += '<div class="erow' + (r.del ? " del" : "") + '"><div class="ehead"><b>' + esc(title) + "</b>";
    if (isAdmin()) h += '<label class="gsel" title="Who can read this row. Only admins move a row to another group.">Group <select class="sel sm" data-eg="' + esc(r.id) + '"' + (r.del ? " disabled" : "") + ">" +
      sorted().map(g => '<option value="' + esc(g.key) + '"' + (g.key === r.group ? " selected" : "") + ">" + esc(g.name) + "</option>").join("") + "</select></label>";
    else h += tag(r.group);
    if (isAdmin() && sec !== "profile") h += r.del ? '<span class="delnote">Deleted when you save.</span><button class="btn sm" data-eundel="' + esc(r.id) + '">Keep row</button>'
      : '<button class="btn sm" data-edel="' + esc(r.id) + '" title="' + (r.isNew ? "Removes this new row" : "Deletes the row when you save. An admin can restore it from Deleted rows, with its passwords.") + '">Delete row</button>';
    h += '</div><div class="efields">';
    S.cols.forEach(([k, label, pw, opt]) => {
      if (pw) {
        h += '<div class="efield"><span class="flabel">' + esc(label) + '</span><div class="pwline">' + (r.isNew ? '<span class="muted">Save the row first, then set it.</span>' : pwCell({ id: r.id, section: sec, group: r.baseGroup }, k, (r.v.name || S.title) + ": " + label)) + "</div></div>";
        return;
      }
      const val = r.v[k] || "", tip = opt && opt.tip ? ' title="' + esc(opt.tip) + '"' : "", key = ' data-ek="' + esc(r.id + "|" + k) + '"';
      if (opt && opt.options) {
        /* wording saved before the choices were fixed stays pickable, so opening Edit never changes it */
        const old = [...new Set([r.baseV[k], val])].filter(x => x && !opt.options.includes(x));
        const o = (x, text) => '<option value="' + esc(x) + '"' + (x === val ? " selected" : "") + ">" + esc(text) + "</option>";
        h += '<label class="efield"' + tip + '><span class="flabel">' + esc(label) + '</span><select class="sel' + (val ? "" : " unset") + '"' + key + (r.del || ro ? " disabled" : "") + ">" +
          o("", "Choose one") + old.map(x => o(x, x + " (older wording)")).join("") + opt.options.map(x => o(x, x)).join("") + "</select></label>";
        return;
      }
      if (opt && opt.date) {
        h += '<label class="efield"' + tip + '><span class="flabel">' + esc(label) + '</span><input type="date" max="9999-12-31"' + key + ' value="' + esc(val) + '"' + (r.del ? " disabled" : ro ? " readonly" : "") + "></label>";
        return;
      }
      /* a long value gets two columns where the card is wide enough, so it is not cut off */
      h += '<label class="efield' + (val.length > 22 ? " wide" : "") + '"' + tip + '><span class="flabel">' + esc(label) + '</span><input type="text" maxlength="500" size="' + fieldSize(val) + '"' + key + ' value="' + esc(val) + '"' + (r.del ? " disabled" : ro ? " readonly" : "") + "></label>";
    });
    h += "</div></div>";
  });
  locked.forEach(it => { if (!byId.has(it.id)) h += '<div class="erow lockedrow"><div class="ehead">' + tag(it.group) + " <span>" + esc(it.name || "Profile") + '</span><span class="muted">' + (it.open ? "Open to you for reading only." : lockedText(it.group)) + " Not changed by Edit.</span></div></div>"; });
  if (ro) return h;
  const pwCount = S.cols.filter(c => c[2]).length;
  const foot = sec === "profile" ? "" : '<button class="btn sm" data-eadd="1"' + (groupForNew(sec) ? "" : ' disabled title="You hold no group to add a row in."') + ">Add row</button>";
  return h + '<div class="cardfoot">' + foot + '<span class="muted">' + (pwCount ? (sec === "apps" ? "Licence keys" : "Passwords" + (pwCount > 1 ? " and backup codes" : "")) + " are not part of Save: use Set or Change on the row." : "") + '</span></div>';
}
async function saveEdit() {
  const ed = st.edit; if (!ed || ed.saving) return;
  if (preview()) { toast("Nothing can be saved while previewing."); return; }
  if (readOnly()) { renderMain(); return; }
  const changed = ed.rows.filter(rowChanged);
  if (!changed.length) { st.edit = null; renderMain(); toast("No changes to save"); return; }
  const live = id => st.data && st.data.rows.get(id);
  /* someone else saved one of these rows since Edit was opened: say so before replacing it */
  const clash = changed.filter(r => !r.isNew && (!live(r.id) || live(r.id).rev !== r.baseRev));
  if (clash.length && !(await ask("Changed since you opened Edit", (clash.length === 1 ? "One row was" : clash.length + " rows were") + " saved or deleted by someone else while you were editing. Saving replaces their version (theirs stays in History).", "Save mine"))) return;
  const dels = changed.filter(r => r.del && !r.isNew).length;
  if (dels && !(await ask(dels === 1 ? "Delete 1 row?" : "Delete " + dels + " rows?", (dels === 1 ? "The row disappears for everyone. Its saved passwords are kept but cannot be used. An admin can bring the row back from Deleted rows, and its passwords come back with it."
    : "The rows disappear for everyone. Their saved passwords are kept but cannot be used. An admin can bring a row back from Deleted rows, and its passwords come back with it."), dels === 1 ? "Delete row and save" : "Delete rows and save"))) return;
  if (readOnly()) { renderMain(); return; }   /* it can change while a question is open */
  ed.saving = true; ed.err = null; renderMain();
  let done = 0;
  try {
    for (const r of changed) {
      const now = live(r.id);
      if (r.del) { if (now) await store.deleteRow(r.id, Object.assign({ id: r.id }, now)); }
      else {
        const v = cleanV(ed.sec, r.v);
        await store.writeRow({ id: r.id, client: ed.cid, section: ed.sec, group: r.group, order: r.order, v,
          action: now ? "change" : "add", before: now ? { v: now.v || {}, group: now.group } : null });
      }
      r.isNew = false; r.baseV = cleanV(ed.sec, r.v); r.baseGroup = r.group; r.del = r.del ? "done" : false; done++;
    }
    st.edit = null; toast("Saved " + SECTIONS[ed.sec].title.toLowerCase());
  } catch (e) {
    console.warn("CRM: save failed", e);
    ed.rows = ed.rows.filter(r => r.del !== "done");
    ed.err = "Could not save. " + refusedMsg(e) + (done ? " " + done + " of " + changed.length + " rows were saved; the rest are still here." : " Nothing was saved.");
  }
  if (st.edit) st.edit.saving = false;
  renderMain();
}
/* leaving a section or client with unsaved edits asks first */
async function leave(fn) {
  const wait = () => { if (importer.busy()) toast("The import is still saving. Wait for it, or stop it first.", 4000); return importer.busy(); };
  if (wait()) return;
  if (importer.dirty() && !(await ask("Leave the import?", "Whatever is not saved yet is dropped, passwords included. Rows already saved stay saved.", "Leave the import"))) return;
  if (dirty() && !(await ask("Discard your changes?", "You have unsaved edits in " + SECTIONS[st.edit.sec].title + ". Leaving now drops them.", "Discard changes"))) return;
  if (wait()) return;
  importer.drop(); if (st.view === "import") st.view = "client";
  st.edit = null; fn();
}
window.addEventListener("beforeunload", e => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });

/* ---------------- History (admins) ---------------- */
const ACTION = { add: "Added", change: "Changed", delete: "Deleted", restore: "Restored" };
function diffText(sec, h) {
  const b = h.before, a = h.after;
  if (!b && a) return Object.entries(a.v || {}).map(([k, x]) => colLabel(sec, k) + ": " + x).join(", ") || "No values";
  if (b && !a) return (b.v && b.v.name) ? "Was " + b.v.name : "Row removed";
  const out = [];
  const keys = [...new Set(Object.keys(b.v || {}).concat(Object.keys(a.v || {})))];
  keys.forEach(k => { const x = (b.v || {})[k] || "", y = (a.v || {})[k] || ""; if (x !== y) out.push(colLabel(sec, k) + ": " + (x || "(empty)") + " to " + (y || "(empty)")); });
  if (b.group !== a.group) out.push("Group: " + grp(b.group).name + " to " + grp(a.group).name);
  return out.join("; ") || "No change in values";
}
async function openHistory(mode, key) {
  st.hist = { mode, key, loading: true, entries: [], err: null };
  drawHistory(); $("#histDialog").showModal();
  try {
    const list = mode === "row" ? await store.readHistory({ row: key }) : await store.readHistory({ client: st.clientId, deleted: true });
    st.hist.entries = list.sort((a, b) => ms(b.at) - ms(a.at));
  } catch (e) { st.hist.err = refusedMsg(e); }
  st.hist.loading = false; drawHistory();
}
function drawHistory() {
  const H = st.hist; if (!H) return;
  const rows = st.data ? st.data.rows : new Map();
  let title = "History", h = "";
  if (H.mode === "row") {
    const r = rows.get(H.key), sec = r ? r.section : (H.entries[0] || {}).section;
    title = "History of " + ((r && r.v && r.v.name) || (sec ? SECTIONS[sec].title : "this row"));
  } else title = "Deleted rows in " + SECTIONS[H.key].title;
  $("#histTitle").textContent = title;
  if (H.loading) h = '<p class="muted">Loading...</p>';
  else if (H.err) h = '<p class="err">Could not load the history. ' + esc(H.err) + "</p>";
  else {
    let list = H.entries;
    if (H.mode === "deleted") list = list.filter(e => e.section === H.key && !rows.has(e.row));
    if (!list.length) h = '<p class="muted">' + (H.mode === "row" ? "No versions saved yet." : "No deleted rows in this section.") + "</p>";
    else h = '<ol class="hlist">' + list.map(e => {
      const curRow = rows.get(e.row), isCurrent = curRow && curRow.rev === e.id;
      const snap = e.action === "delete" ? e.before : e.after;
      const canRestore = snap && !isCurrent && !preview();
      return '<li><div class="hmeta"><b>' + esc(ACTION[e.action] || e.action) + "</b> " + esc(e.by) + ", " + esc(e.at ? when(ms(e.at)) : "just now") + (isCurrent ? ' <span class="muted">(current)</span>' : "") + "</div>" +
        '<div class="hdiff">' + esc(diffText(e.section, e)) + "</div>" +
        (canRestore ? '<button class="btn sm" data-restore="' + esc(e.id) + '" title="Saves this version as the newest one. Nothing is lost: the current version stays in History.">' + (e.action === "delete" ? "Restore row" : "Restore this version") + "</button>" : "") + "</li>";
    }).join("") + "</ol>";
  }
  $("#histBody").innerHTML = h;
}
async function restore(hid) {
  const e = st.hist && st.hist.entries.find(x => x.id === hid); if (!e || preview()) return;
  const snap = e.action === "delete" ? e.before : e.after;
  const now = st.data && st.data.rows.get(e.row);
  const order = now ? now.order : Math.max(0, ...sectionItems(e.section).map(it => it.order)) + 1;
  try {
    await store.writeRow({ id: e.row, client: e.client, section: e.section, group: snap.group, order, v: snap.v || {}, action: "restore", before: now ? { v: now.v || {}, group: now.group } : null });
    toast("Restored. Saved as the newest version.");
    if (st.hist.mode === "row") openHistory("row", e.row); else drawHistory();
  } catch (err) { console.warn("CRM: restore failed", err); toast("Could not restore. " + refusedMsg(err)); }
}

/* ---------------- clients (admins add, rename, archive) ---------------- */
function nextClientId(name) {
  const pre = (String(name).toUpperCase().match(/[A-Z0-9]+/g) || ["C"]).map(w => w[0]).join("").slice(0, 3).padEnd(3, "X");
  const nums = st.clients.map(c => parseInt(String(c.id).slice(-5), 10)).filter(n => !isNaN(n));
  let n = Math.max(0, ...nums) + 1, id;
  do { id = pre + String(n).padStart(5, "0"); n++; } while (st.clients.some(c => c.id === id));
  return id;
}
function openClientDialog(c) {
  const d = $("#clientDialog");
  d.dataset.id = c ? c.id : "";
  $("#clientTitle").textContent = c ? "Rename client" : "Add client";
  $("#clientName").value = c ? c.name : ""; $("#clientLoadout").value = c ? c.loadoutClientId || "" : "";
  $("#clientErr").hidden = true; $("#clientSave").textContent = c ? "Save" : "Add client";
  d.showModal(); $("#clientName").focus();
}
async function saveClient() {
  const d = $("#clientDialog"), name = $("#clientName").value.trim(), lo = $("#clientLoadout").value.trim().toLowerCase();
  const err = m => { $("#clientErr").textContent = m; $("#clientErr").hidden = false; };
  if (!name) return err("Type the client's name.");
  if (!/^[a-z0-9-]{0,60}$/.test(lo)) return err("The Loadout client ID uses lowercase letters, digits and hyphens only, for example maple-grove-dental.");
  if (preview()) return err("Nothing can be saved while previewing.");
  const old = d.dataset.id ? st.clients.find(c => c.id === d.dataset.id) : null;
  if (!old && st.clients.some(c => c.name.toLowerCase() === name.toLowerCase())) return err("A client with that name already exists.");
  const id = old ? old.id : nextClientId(name);
  $("#clientSave").disabled = true;
  try {
    await store.saveClient(id, { name, archived: old ? !!old.archived : false, loadoutClientId: lo });
    d.close(); toast(old ? "Saved " + name : "Added " + name + " as " + id);
    if (!old) leave(() => openClient(id));
  } catch (e) { console.warn("CRM: client save failed", e); err("Could not save. " + refusedMsg(e)); }
  finally { $("#clientSave").disabled = false; }
}
async function setArchived(on) {
  const c = cur(); if (!c || preview()) return;
  try { await store.saveClient(c.id, { name: c.name, archived: on, loadoutClientId: c.loadoutClientId || "" }); toast(on ? "Archived " + c.name + ". It is hidden from the list unless Show archived is ticked." : "Unarchived " + c.name); }
  catch (e) { console.warn("CRM: archive failed", e); toast("Could not save. " + refusedMsg(e)); }
}
function openClient(id) {
  st.clientId = id; st.view = "client"; st.tab = "overview"; st.edit = null;
  clearTimeout(secretsT); st.secrets = noSecrets();
  store.openClient(id);
  render(); loadSecrets();
}

function groupsView() {
  if (!isAdmin()) return "<h1>Access groups</h1><p class=\"sub\">Only admins can change access groups.</p>";
  const gs = sorted();
  let h = '<h1>Access groups</h1><p class="sub">Each record carries one group. Tick a box to give that person the group; it takes effect at once. New people start with none. Admins always hold every group.</p>';
  if (!st.people.length) h += '<div class="card"><div class="later">Nobody has the CRM switched on yet. Turn it on for someone on the Access page, then give them groups here.</div></div>';
  else {
    /* one row per person, groups as wrapping tick boxes: no sideways scrolling however many groups there are */
    h += '<div class="card">';
    st.people.forEach(p => {
      const admin = roleOf(p) === "admin", have = (st.members.get(p.id) || {}).groups || [], who = p.name || p.email;
      h += '<div class="prow"><div class="pname">' + esc(who) + (admin ? ' <span class="muted">(admin)</span>' : crmLevel(roleOf(p), p, st.gate) === "read" ? ' <span class="muted" title="Set on the Access page. They can look, reveal and copy, but not change anything.">(read only)</span>' : "") + '<small>' + esc(p.email || "") + '</small>' +
        (admin ? "" : '<button class="btn sm" data-viewas="' + esc(p.id) + '" title="' + esc("Shows the CRM the way " + who + " sees it. Changes nothing.") + '">View as</button>') + '</div><div class="gchips">' +
        gs.map(g => '<label class="gchip" title="' + esc(admin ? "Admins always hold every group." : g.name + " for " + who) + '"><input type="checkbox" data-member="' + esc(p.id) + '" data-g="' + esc(g.key) + '"' + (admin || have.includes(g.key) ? " checked" : "") + (admin ? " disabled" : "") + ' aria-label="' + esc(who + " holds " + g.name) + '">' + tag(g.key) + "</label>").join("") + "</div></div>";
    });
    h += "</div>";
  }
  h += '<div class="card"><h2>Add a group</h2><div class="form"><label>Name<input type="text" id="newGroupName" maxlength="40" placeholder="For example, Printers"></label><div><span class="muted" style="font-size:13px">Colour</span><div class="sw8" role="radiogroup" aria-label="Colour">' +
    PALETTE.map(c => '<button type="button" role="radio" aria-checked="' + (st.newColor === c[0]) + '" aria-label="' + c[1] + '" title="' + c[1] + '" class="' + (st.newColor === c[0] ? "on" : "") + '" style="--g:' + c[0] + '" data-color="' + c[0] + '"></button>').join("") +
    '</div></div><button class="btn on" data-addgroup="1">Add group</button></div></div>';
  return h;
}
const visibleClients = () => st.clients.filter(c => !c.archived || (isAdmin() && st.showArchived)).sort((a, b) => a.name.localeCompare(b.name));
function renderList() {
  const admin = isAdmin(), archived = st.clients.filter(c => c.archived).length;
  $("#clientTools").innerHTML = admin ? '<button class="btn sm" data-addclient="1"' + (preview() ? ' disabled title="Off while previewing."' : ' title="Adds a client. You can fill in its details after."') + ">Add client</button>" +
    (preview() ? "" : '<button class="btn sm" data-import="new" title="Reads one client\'s sheet, saved as .xlsx, and shows it to you before anything is saved.">Import from Excel</button>') +
    (archived ? '<label class="chk sm" title="Archived clients are hidden from everyone else"><input type="checkbox" id="showArchived"' + (st.showArchived ? " checked" : "") + "> Show archived (" + archived + ")</label>" : "") : "";
  let h;
  if (!st.clientsLoaded) h = '<p class="muted">Loading clients...</p>';
  else if (st.clientsErr) h = '<p class="err">Could not load the client list. ' + esc(st.clientsErr) + "</p>";
  else if (!st.clients.length) h = '<p class="muted">No clients yet.' + (admin ? " Use Add client to start." : " An admin adds them.") + "</p>";
  else {
    const list = visibleClients().filter(c => (c.name + " " + c.id).toLowerCase().includes(st.q));
    h = list.map(c => '<button class="item' + (st.view === "client" && st.clientId === c.id ? " on" : "") + '" data-client="' + esc(c.id) + '">' + esc(c.name) + "<small>" + esc(c.id) + (c.archived ? " &middot; archived" : "") + "</small></button>").join("") || '<p class="muted">No clients match.</p>';
  }
  $("#clients").innerHTML = h;
  $("#adminNav").hidden = !admin;
  const n = admin ? waiting().length : 0;
  $("#reqCount").hidden = !n; $("#reqCount").textContent = n + " waiting";
  document.querySelectorAll("#adminNav [data-view]").forEach(b => b.classList.toggle("on", st.view === b.dataset.view));
}
function drawMain() {
  if (!st.loaded) { $("#main").innerHTML = '<p class="sub">Loading your access...</p>'; return; }
  if (st.view === "groups") { $("#main").innerHTML = groupsView(); return; }
  if (st.view === "requests") { $("#main").innerHTML = requestsView(); return; }
  if (st.view === "health") { $("#main").innerHTML = healthView(); return; }
  if (st.view === "log") { $("#main").innerHTML = logView(); return; }
  if (st.view === "import" && importer.draw()) return;
  const c = cur(), mine = myGroups(), v = viewed();
  const who = v ? (v.name || v.email) + " holds " : "You hold ";
  const held = effAdmin() ? "every group (admin)" : mine.length ? sorted().filter(g => mine.includes(g.key)).map(g => g.name).join(", ") : "no groups yet";
  const banner = v ? '<div class="preview" role="status"><span>Previewing as <b>' + esc(v.name || v.email) + "</b>. This is what they see. Nothing can be saved.</span>" +
    '<button class="btn sm" data-stopview="1">Stop preview</button></div>' : "";
  if (!c) {
    const n = visibleClients().length;
    $("#main").innerHTML = banner + '<h1>Clients</h1><p class="sub">' + (!st.clientsLoaded ? "Loading clients..." : n ? n + " client" + (n === 1 ? "" : "s") + ". Pick one on the left, or search by name or client ID." : "No clients yet." + (isAdmin() ? " Use Add client on the left." : "")) + "</p><p class=\"sub\">" + esc(who + held) + "." + (mine.length || effAdmin() ? "" : " Client names, and which records exist, show until an admin gives groups.") + "</p>";
    return;
  }
  let body;
  if (st.tab === "overview") body = overviewCard();
  else if (LATER[st.tab]) body = '<div class="card"><div class="later">' + esc(LATER[st.tab]) + "</div></div>";
  else body = tabSections(st.tab).map(tableCard).join("");
  const tools = isAdmin() && !preview() ? '<div class="ctools"><button class="btn sm" data-import="client" title="Adds rows from an Excel file to this client. Saved rows are not changed.">Import from Excel</button><button class="btn sm" data-renameclient="1" title="Change the name or the Loadout link">Rename</button><button class="btn sm" data-archive="' + (c.archived ? "0" : "1") + '" title="' + (c.archived ? "Shows the client in everyone's list again" : "Hides the client from the list. Nothing is deleted.") + '">' + (c.archived ? "Unarchive" : "Archive") + "</button></div>" : "";
  $("#main").innerHTML = banner + '<div class="chead"><div><h1>' + esc(c.name) + '</h1><p class="sub">' + esc(c.id) + (c.archived ? " &middot; archived" : "") + " &middot; " + esc(v ? who : "you hold ") + esc(held) + "</p></div>" + tools + '</div><div class="tabs" role="tablist">' +
    TABS.map(t => '<button class="btn' + (t[0] === st.tab ? " on" : "") + '" role="tab" aria-selected="' + (t[0] === st.tab) + '" data-tab="' + t[0] + '">' + t[1] + "</button>").join("") + "</div>" + body;
}
/* a database update re-renders while someone types in Edit: keep their focus and cursor */
function renderMain() {
  const a = document.activeElement, key = a && a.dataset ? (a.dataset.ek ? ["ek", a.dataset.ek] : a.dataset.eg ? ["eg", a.dataset.eg] : a.dataset.rnote ? ["rnote", a.dataset.rnote] : a.dataset.sort ? ["sort", a.dataset.sort] : a.dataset.sortpick ? ["sortpick", a.dataset.sortpick] : null) : null;
  const sel = key && "[data-" + key[0] + '="' + CSS.escape(key[1]) + '"]', nth = key ? [...document.querySelectorAll(sel)].indexOf(a) : 0;   /* the same heading can be in several tables */
  let pos = null; try { pos = key && (key[0] === "ek" || key[0] === "rnote") ? a.selectionStart : null; } catch (e) {}
  drawMain();
  if (key) { const all = document.querySelectorAll(sel), el = all[nth] || all[0]; if (el) { el.focus(); if (pos != null) try { el.setSelectionRange(pos, pos); } catch (e) {} } }
  if (st.hist && $("#histDialog").open) drawHistory();
  showGoto();
}
function render() { $("#roBanner").hidden = !readOnly(); renderList(); renderMain(); }

/* a small confirm dialog. Closes only through its buttons (or Escape, which counts as no). */
function ask(title, msg, ok) {
  const d = $("#askDialog");
  $("#askTitle").textContent = title; $("#askMsg").textContent = msg; $("#askOk").textContent = ok;
  d.returnValue = ""; d.showModal(); $("#askCancel").focus();
  return new Promise(res => { ask.res = res; });
}
$("#askDialog").addEventListener("close", () => { const r = ask.res; ask.res = null; if (r) r($("#askDialog").returnValue === "ok"); });

function slugKey(s) { return String(s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30); }
async function addGroup() {
  const name = ($("#newGroupName").value || "").trim();
  if (!name) { toast("Type a name for the group first"); return; }
  const key = slugKey(name);
  if (!key || st.groups.some(g => g.key === key || g.name.toLowerCase() === name.toLowerCase())) { toast("A group with that name already exists"); return; }
  const g = { key, name, color: st.newColor, order: Math.max(0, ...st.groups.map(x => x.order || 0)) + 1 };
  try { await store.saveGroup(g); toast("Added " + name); } catch (e) { console.warn("CRM: add group failed", e); toast("Could not add the group. " + (e && e.code === "permission-denied" ? "The rules refused it." : "Try again.")); }
}
async function flipMember(uid, key, on) {
  const cur = ((st.members.get(uid) || {}).groups || []).filter(k => k !== key);
  if (on) cur.push(key);
  const p = st.people.find(x => x.id === uid) || {};
  try { await store.saveMember(uid, cur, p); toast((on ? "Gave " : "Took ") + grp(key).name + (on ? " to " : " from ") + (p.name || p.email)); }
  catch (e) { console.warn("CRM: member save failed", e); toast("Could not save. " + (e && e.code === "permission-denied" ? "The rules refused it." : "Try again.")); render(); }
}

document.addEventListener("click", e => {
  const cp = e.target.closest(".cp");
  if (cp) { if (navigator.clipboard) navigator.clipboard.writeText(cp.dataset.cp).catch(() => {}); toast("Copied: " + cp.dataset.cp); return; }
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  if (b.dataset.client) { if (b.dataset.client !== st.clientId || st.view !== "client") leave(() => openClient(b.dataset.client)); return; }
  if (b.dataset.reveal) { revealPw(b.dataset.reveal, false); return; }
  if (b.dataset.copypw) { revealPw(b.dataset.copypw, true); return; }
  if (b.dataset.setpw) { openSetDialog(b.dataset.setpw, b.dataset.label); return; }
  if (b.id === "pwSave") { savePw(); return; }
  if (b.id === "pwCancel" || b.id === "pwX") { $("#pwDialog").close(); return; }
  if (b.id === "askOk") { $("#askDialog").close("ok"); return; }
  if (b.id === "askCancel" || b.id === "askX") { $("#askDialog").close(""); return; }
  if (b.dataset.askrow) { openAsk(b.dataset.askrow); return; }
  if (b.id === "reqSend") { sendAsk(); return; }
  if (b.id === "reqX" || b.id === "reqCancel") { $("#reqDialog").close(); return; }
  if (b.dataset.approve) { decide(b.dataset.req, +b.dataset.approve); return; }
  if (b.dataset.deny) { decide(b.dataset.req, "deny"); return; }
  if (b.dataset.endgrant) { decide(b.dataset.req, "end"); return; }
  if (b.dataset.sort) { pressSort(...b.dataset.sort.split("|")); renderMain(); return; }
  if (b.dataset.playas) { playAs(b.dataset.playas); return; }
  if (b.id === "histX" || b.id === "histClose") { $("#histDialog").close(); st.hist = null; return; }
  if (b.id === "clientSave") { saveClient(); return; }
  if (b.id === "clientCancel" || b.id === "clientX") { $("#clientDialog").close(); return; }
  if (b.dataset.logsort) { st.log.dir = st.log.dir === "desc" ? "asc" : "desc"; renderMain(); return; }
  if (b.dataset.viewas) { leave(() => { st.viewAs = b.dataset.viewas; st.view = "client"; st.tab = "overview"; if (!st.clientId && visibleClients()[0]) openClient(visibleClients()[0].id); render(); window.scrollTo(0, 0); }); return; }
  if (b.dataset.stopview) { st.viewAs = null; render(); return; }
  if (b.dataset.view) { leave(() => { if (b.dataset.view !== "client") st.viewAs = null; st.view = b.dataset.view; render(); if (st.view === "log") loadLog(); if (st.view === "health") loadHealth(); }); return; }
  if (b.dataset.healthagain) { loadHealth(); return; }
  if (b.dataset.goto) { goTo(...b.dataset.goto.split("|")); return; }
  if (b.dataset.tab) { if (b.dataset.tab !== st.tab) leave(() => { st.tab = b.dataset.tab; renderMain(); }); return; }
  if (b.dataset.edit) { leave(() => startEdit(b.dataset.edit)); return; }
  if (b.dataset.ecancel) { leave(() => renderMain()); return; }
  if (b.dataset.esave) { saveEdit(); return; }
  if (b.dataset.eadd) { addEditRow(); renderMain(); const ins = document.querySelectorAll("[data-ek]"); const last = st.edit.rows[st.edit.rows.length - 1]; const el = document.querySelector('[data-ek="' + CSS.escape(last.id + "|name") + '"]') || ins[ins.length - 1]; if (el) el.focus(); return; }
  if (b.dataset.edel) { const r = st.edit.rows.find(x => x.id === b.dataset.edel); if (r && r.isNew) st.edit.rows = st.edit.rows.filter(x => x !== r); else if (r) r.del = true; renderMain(); return; }
  if (b.dataset.eundel) { const r = st.edit.rows.find(x => x.id === b.dataset.eundel); if (r) r.del = false; renderMain(); return; }
  if (b.dataset.hist) { openHistory("row", b.dataset.hist); return; }
  if (b.dataset.deleted) { openHistory("deleted", b.dataset.deleted); return; }
  if (b.dataset.restore) { restore(b.dataset.restore); return; }
  if (b.dataset.addclient) { openClientDialog(null); return; }
  if (b.dataset.import) { const to = b.dataset.import === "client" ? st.clientId : ""; leave(() => importer.start(to)); return; }
  if (b.dataset.renameclient) { openClientDialog(cur()); return; }
  if (b.dataset.archive) { setArchived(b.dataset.archive === "1"); return; }
  if (b.dataset.color) { st.newColor = b.dataset.color; const n = $("#newGroupName").value; renderMain(); $("#newGroupName").value = n; return; }
  if (b.dataset.addgroup) { addGroup(); return; }
  if (b.dataset.signout && signOutFn) leave(() => signOutFn());
});
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset && t.dataset.ek && t.tagName === "SELECT") t.classList.toggle("unset", !t.value);
  if (t.id === "reqReason") t.classList.toggle("unset", !t.value.trim());
  if (t.dataset && t.dataset.rnote) st.req.notes[t.dataset.rnote] = t.value;
  if (t.dataset && t.dataset.ek && st.edit) { const [id, k] = t.dataset.ek.split("|"); const r = st.edit.rows.find(x => x.id === id); if (r) r.v[k] = t.value; }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset && t.dataset.member) flipMember(t.dataset.member, t.dataset.g, t.checked);
  if (t.dataset && t.dataset.eg && st.edit) { const r = st.edit.rows.find(x => x.id === t.dataset.eg); if (r) r.group = t.value; }
  if (t.id === "showArchived") { st.showArchived = t.checked; renderList(); }
  if (t.dataset && t.dataset.sortpick) { const [key, dir] = t.value.split("|"); st.sort[t.dataset.sortpick] = key ? { key, dir: +dir } : null; renderMain(); }
  if (t.id === "healthFlag") { st.health.flag = t.value; renderMain(); }
  if (t.id === "logWho") { st.log.who = t.value; loadLog(); }
  if (t.id === "pwShow") maskField();
});
document.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.classList && e.target.classList.contains("cp")) e.target.click();
  /* Enter in the client dialog saves it. Enter in an Edit field does nothing: Save is a deliberate click. */
  if (e.key === "Enter" && e.target.dataset && e.target.dataset.ek) e.preventDefault();
  if (e.key === "Enter" && (e.target.id === "clientName" || e.target.id === "clientLoadout")) { e.preventDefault(); saveClient(); }
});
/* however it closes, Escape included, nothing typed stays behind in the page */
$("#pwDialog").addEventListener("close", () => { $("#pwValue").value = ""; $("#pwLines").value = ""; });
$("#reqDialog").addEventListener("close", () => { $("#reqReason").value = ""; });
$("#histDialog").addEventListener("close", () => { st.hist = null; });
$("#search").addEventListener("input", e => { st.q = e.target.value.trim().toLowerCase(); renderList(); });

function startApp(me, role) {
  /* app switcher on the CRM mark (/switcher.js, added by another thread as CRM 0.4.0). A plain click on the mark still does nothing. */
  if (window.Switcher) Switcher.init({ current: "crm", mark: "#app .brand", demo: DEMO,
    isAdmin: () => st.role === "admin", canOpen: k => Switcher.canOpenFrom(st.role, st.meDoc, st.gate)(k) });
  st.me = me; st.role = role;
  $("#who").textContent = me.email + (role === "admin" ? " (admin)" : "");
  if (DEMO) $("#modeBanner").innerHTML = '<span>Demo: made-up clients in this browser only. Nothing you change here is saved.</span> <span class="playas">Play as ' + DEMO_ROLES.map(([k, name]) =>
    '<button class="btn sm' + (me.uid === "demo-" + k ? " on" : "") + '" data-playas="' + k + '" aria-pressed="' + (me.uid === "demo-" + k) + '" title="Switches who you are in the demo. What you did as someone else stays, so you can ask as one person and approve as another.">' + name + "</button>").join(" ") + "</span>";
  else $("#modeBanner").textContent = "Clients and their records are saved. Passwords are stored encrypted, and every reveal, copy and change is logged.";
  /* read only switched on or off on the Access page since the last look */
  const ro = selfReadOnly(), was = st.wasReadOnly;
  st.wasReadOnly = ro;
  if (was !== undefined && was !== ro) {
    if (ro && st.edit && !dirty()) st.edit = null;
    syncSetDialog();
    toast(ro ? "Your access is now read only." : "You can change things again.", 5000);
  }
  showOnly("#app");
  render();
}
const DEMO_ROLES = [["admin", "Admin"], ["tech", "Tech"], ["reader", "Read only"], ["new", "New hire"]];
/* demo only: the same made-up database, seen by someone else */
function playAs(role) {
  leave(() => {
    st.meDoc = { role: role === "admin" ? "admin" : "tech", apps: { crm: true, ro_crm: role === "reader" } };
    st.viewAs = null; st.view = "client"; st.wasReadOnly = undefined; st.role = roleOf(st.meDoc); st.me = { uid: "demo-" + role, email: role + "@example.com" };
    st.req = noReqs(); st.health = noHealth(); st.goto = null; st.secrets = noSecrets(); st.log = { rows: [], loaded: false, err: null, who: "", dir: "desc" };
    store.tick(); startApp(st.me, st.role); armGrants(); loadSecrets();
  });
}
const LOST = "What you were typing was not saved.";
function refuse(me, role, lost) {
  $("#refusedMsg").textContent = role === "none" ? "This account is paused. Ask an admin." : "The CRM is not switched on for your account. Ask an admin to turn it on in the Access page.";
  if (lost) $("#refusedMsg").textContent += " " + LOST;
  $("#refusedEmail").textContent = me.email;
  showOnly("#refused");
}

/* ---------------- demo data ---------------- */
/* Made-up clients for ?demo=1 only. The live CRM never writes these: it starts empty. */
const CLIENTS = [
  { id: "MGD00001", name: "Maple Grove Dental", pre: "MGD", city: "Example City, IL", dom: "maplegrovedental.example", loadout: "maple-grove-dental" },
  { id: "HLG00002", name: "Harbor Legal Group", pre: "HLG", city: "Sampleton, IL", dom: "harborlegal.example", loadout: "harbor-legal-group" },
  { id: "NSV00003", name: "Northside Veterinary", pre: "NSV", city: "Testville, IL", dom: "northsidevet.example", loadout: "" }
];
const PW = Object.freeze({ pw: true });
function sections(c) {
  const p = c.pre, d = c.dom;
  return {
    profileGroup: "basic",
    profile: [["Address", "100 Example St, " + c.city], ["Phone", "(555) 010-0100"], ["Contract type", "Monthly"], ["Internet provider", "Example Fiber"], ["Email provider", "Microsoft 365"], ["Server name", p + "-SRV01"], ["Workgroup or domain", p + ".local"], ["Server backup", "Carbonite"]],
    computers: [{ group: "general", rowGroups: { 2: "server" }, rows: [
      [p + "-FRONT01", c.name + " Front 1", "Front desk", "frontdesk", PW, "192.168.10.21"],
      [p + "-OP02", c.name + " Operatory 2", "Room 2", "staff", PW, "DHCP"],
      [p + "-SRV01", c.name + " Server", "Server closet", "administrator", PW, "192.168.10.5"]] }],
    "admin-accounts": [{ group: "server", rowGroups: { 1: "cloud" }, rows: [
      ["Domain administrator", "Active Directory", "administrator", PW, "Off", ""],
      ["365 Global Admin", "365 Account", "admin@" + d, PW, "On", "Microsoft Authenticator", "Shop phone", "2026-11-18", PW]] }],
    "staff-accounts": [{ group: "general", rows: [
      ["Jordan Avery", "365 Account", "javery@" + d, PW, "On", "Microsoft Authenticator", "Own phone", "2026-12-02", PW],
      ["Taylor Brooks", "365 Account", "tbrooks@" + d, PW, "On, SMS", "SMS to mobile"],   /* wording from before the fixed choices, and none of the newer columns */
      ["Morgan Diaz", "365 Account", "mdiaz@" + d, PW, "Unknown"]] }],
    network: [{ group: "network", rowGroups: { 2: "server", 3: "general" }, rows: [
      ["Router", "192.168.10.1", "admin", PW, "ISP: Example Fiber"],
      ["Wireless access point", "192.168.10.2", "admin", PW, "Ceiling, hallway"],
      ["VPN", "203.0.113.14", "vpnadmin", PW, "Static external IP"],
      ["Wi-Fi: " + p + "-Staff", "", "", PW, "WPA2"]] }],
    devices: [{ group: "general", rows: [
      ["Brother HL-L5200", "Ethernet", "192.168.10.40", "Front desk", "Printer", PW],
      ["Fujitsu fi-7160", "USB", "", "Back office", "Scanner", PW]] }],
    contacts: [{ group: "basic", rows: [
      ["Jordan", "Avery", "(555) 010-0101", "(555) 010-0100", "javery@" + d, "Office manager"],
      ["Taylor", "Brooks", "(555) 010-0102", "(555) 010-0100", "tbrooks@" + d, "Front desk"]] }],
    domains: [{ group: "billing", rows: [
      [d, "Example Registrar", "umbrella-" + p.toLowerCase(), PW, "2027-03-14"]] }],
    drives: [{ group: "server", rows: [
      ["S: Shared", "\\\\" + p + "-SRV01\\Shared", "frontdesk", PW, "Mapped on every front desk computer"],
      ["X: Scans", "\\\\" + p + "-SRV01\\Scans", "scanner", PW]] }],
    apps: [{ group: "server", rows: [
      ["Example Charting", "12.4", "Example Software Co", "5", "", PW, "Renews every January"],
      ["Example Office Suite", "2024", "Example Vendor", "12", "admin@" + d, PW]] }],
    support: [{ group: "basic", rows: [
      ["Example Fiber", "(555) 010-0150", "EF-000123", "https://support.example.com/business", "Internet. Open day and night."],
      ["Example Software Co", "(555) 010-0151", "44-120", "ask for the portal link", "Weekdays, 8 to 5"]] }]
  };
}
/* Converts the made-up clients above into saved-row form (the same shape cloudStore reads), for
   the in-memory demo database. Row ids are client-section-index. */
function demoRows() {
  const rows = new Map(), clients = new Map(), history = [], at = Date.now() - 86400000, by = "admin@example.com";
  const put = (id, r) => { rows.set(id, Object.assign({ rev: "seed-" + id, updatedAt: at, updatedBy: by }, r)); history.push({ id: "seed-" + id, row: id, client: r.client, section: r.section, group: r.group, action: "add", before: null, after: { v: r.v, group: r.group }, at, by }); };
  CLIENTS.forEach(c => {
    clients.set(c.id, { name: c.name, archived: false, loadoutClientId: c.loadout, updatedAt: at, updatedBy: by });
    const s = sections(c);
    const pv = {}; s.profile.forEach(([label, val]) => { const col = SECTIONS.profile.cols.find(x => x[1] === label); if (col) pv[col[0]] = val; });
    put(profileId(c.id), { client: c.id, section: "profile", group: s.profileGroup, order: 1, v: pv });
    Object.keys(SECTIONS).filter(k => k !== "profile").forEach(sec => {
      const t = s[sec][0];
      t.rows.forEach((r, i) => {
        const v = {}; SECTIONS[sec].cols.forEach(([k, , pw], ci) => { if (!pw && r[ci]) v[k] = r[ci]; });
        put(c.id + "-" + sec + "-" + i, { client: c.id, section: sec, group: (t.rowGroups && t.rowGroups[i]) || t.group, order: i + 1, v });
      });
    });
  });
  return { rows, clients, history };
}

/* Demo stand-in for crm-worker 0.5.0: the same checks, in memory, made-up values. The row decides
   the client, the password columns and the group; the request's group and label are ignored. */
const demoSecrets = new Map(), demoLog = [], demoCount = { row: 0, pw: 0 };
const pwKeys = sec => SECTIONS[sec] ? SECTIONS[sec].cols.filter(c => c[2]).map(c => c[0]) : [];
function demoParse(id) {
  const p = typeof id === "string" && !id.includes("___") ? id.split("__") : [];
  if (p.length !== 3 || !/^[A-Za-z0-9_-]{1,40}$/.test(p[0]) || !/^[A-Za-z0-9_-]{1,40}$/.test(p[1]) || !/^[a-z0-9]{1,20}$/.test(p[2])) return null;
  return { id, clientId: p[0], rowId: p[1], col: p[2] };
}
function demoSeed() {
  [["MGD00001-admin-accounts-1", "1111-2222\n3333-4444\n5555-6666", "codes"], ["MGD00001-computers-0", "Example-Front-01"], ["MGD00001-admin-accounts-0", "Example-Domain-77"],
   ["MGD00001-staff-accounts-0", "Example-Staff-11"], ["MGD00001-network-0", "Example-Router-08"], ["MGD00001-apps-0", "AAAA-BBBB-CCCC-0000"],
   /* for password health: days since it was set, and "before" for one saved before marks were kept */
   ["MGD00001-drives-0", "Example-Shared-Drive-9", "", 500], ["MGD00001-devices-0", "Ex-Door-1", "", 20],
   ["HLG00002-network-0", "Example-Router-08", "", 90], ["HLG00002-computers-0", "Example-Front-55", "", 40, "before"], ["HLG00002-admin-accounts-0", "Example-Legal-77", "", 800, "before"]]
    .forEach(([row, v, col, days, before]) => { const cid = row.slice(0, 8); demoSecrets.set(secretId(cid, row, col || "pw"), { clientId: cid, group: store.peekRow(row).group, value: v, before: !!before, updatedAt: new Date(Date.now() - (days ? days * 86400000 : 3600000)).toISOString(), updatedBy: "Demo Admin" }); });
}
async function demoApi(path, body) {
  await new Promise(r => setTimeout(r, 120));
  const realAdmin = st.role === "admin", mine = realAdmin ? null : ((st.members.get(st.me.uid) || {}).groups || []);
  const holds = g => realAdmin || mine.includes(g);
  const granted = (rowId, row) => st.grants.find(g => g.uid === st.me.uid && g.row === rowId && g.client === row.client && g.group === row.group && ms(g.until) > Date.now()) || null;
  const fail = (m, status) => { const e = new Error(m); e.status = status; throw e; };
  const labelOf = (row, col) => ((row.v || {}).name || SECTIONS[row.section].title) + ": " + colLabel(row.section, col);
  /* the row was added again (not restored) after the password was saved, into another group */
  const trusted = (rowId, row, s) => realAdmin || !s || s.group === row.group || !store.peekHistory(rowId).some(h => h.action === "add" && h.at >= Date.parse(s.updatedAt));
  if (path === "/secrets/list") {
    const out = [];
    store.peekRows(body.clientId).forEach(([rowId, row]) => {
      if (!holds(row.group) && !granted(rowId, row)) return;
      pwKeys(row.section).forEach(col => {
        const id = secretId(body.clientId, rowId, col), s = demoSecrets.get(id);
        out.push(!s ? { id, set: false } : !trusted(rowId, row, s) ? { id, set: true, needsAdmin: true } : { id, set: true, updatedAt: s.updatedAt, updatedBy: s.updatedBy });
      });
    });
    return { secrets: out };
  }
  if (path === "/secrets/health") {
    if (!realAdmin) fail("Only admins see password health", 403);
    demoLog.unshift({ action: "health", at: Date.now(), email: st.me.email, clientId: "", label: "", group: "" });
    const all = [...demoSecrets].map(([id, s]) => { const p = demoParse(id); return { id, s, p, row: store.peekRow(p.rowId) }; }).filter(x => x.row);
    const checked = x => x.p.col !== "codes" && x.row.section !== "apps" && !x.s.before, count = v => all.filter(x => checked(x) && x.s.value === v).length, nums = new Map();
    const fields = all.map(x => {
      const flags = [], same = checked(x) && count(x.s.value) > 1;
      if (Date.parse(x.s.updatedAt) < Date.now() - 365 * 86400000) flags.push("old");
      if (checked(x) && x.s.value.length < 12) flags.push("short");
      if (same) { flags.push("reused"); if (!nums.has(x.s.value)) nums.set(x.s.value, nums.size + 1); }
      if (x.s.before) flags.push("unchecked");
      return Object.assign({ id: x.id, clientId: x.p.clientId, rowId: x.p.rowId, col: x.p.col, section: x.row.section, label: labelOf(x.row, x.p.col), flags, setAt: x.s.updatedAt }, same ? { reuse: nums.get(x.s.value) } : {});
    }).filter(f => f.flags.length);
    return { fields, total: all.length, truncated: false };
  }
  const p = demoParse(body.id); if (!p) fail("id is missing or malformed", 400);
  const row = store.peekRow(p.rowId), s = demoSecrets.get(p.id);
  const f = { secretId: p.id, clientId: p.clientId, rowId: p.rowId, col: p.col, label: row ? labelOf(row, p.col) : "", group: row ? row.group : "" };
  const log = (action, extra) => demoLog.unshift(Object.assign({ action, at: Date.now(), email: st.me.email }, f, extra));
  const tried = path === "/secrets/set" ? "set" : body.action;
  const refuse = (m, status) => { log("refused", { tried }); fail(m, status); };
  if (tried === "set" && selfReadOnly()) refuse("Your CRM access is read only. Ask an admin for full access.", 403);
  if (!row) refuse("This row was deleted or does not exist", 404);
  if (row.client !== p.clientId) refuse("This row belongs to another client", 403);
  if (!pwKeys(row.section).includes(p.col)) refuse("That column is not a password column of this row", 403);
  const through = holds(row.group) || tried === "set" ? null : granted(p.rowId, row);
  if (!holds(row.group) && !through) refuse("Needs the " + grp(row.group).name + " group", 403);
  if (path === "/secrets/reveal") {
    if (body.action !== "reveal" && body.action !== "copy") fail("action must be reveal or copy", 400);
    if (!s) fail("No value is stored for this field", 404);
    if (!trusted(p.rowId, row, s)) refuse("This row was re-created after its password was saved. An admin must set the password again.", 403);
    log(body.action, through ? { via: "grant", request: through.request } : {}); return { value: s.value };
  }
  if (path === "/secrets/set") {
    demoCount.pw++;
    if (demoCount.pw === +QUERY.get("failpw") || (QUERY.get("failpw") === "all" && demoCount.pw <= 6)) fail("Made-up failure for testing.", 500);
    if (typeof body.value !== "string" || !body.value || body.value.length > 2000) fail("value must be 1 to 2000 characters", 400);
    if (!trusted(p.rowId, row, s)) refuse("This row was re-created after its password was saved. An admin must set the password again.", 403);
    demoSecrets.set(p.id, { clientId: p.clientId, group: row.group, value: body.value, updatedAt: new Date().toISOString(), updatedBy: st.me.email });
    log(s ? "change" : "add"); return { ok: true };
  }
  fail("No such route", 404);
}

/* ---------------- data stores ---------------- */
/* Both stores have the same interface:
   saveGroup, saveMember, readLog                      access groups and the reveal log (stage 2-3)
   openClient(id)                                      follow one client's names and rows into st.data
   saveClient(id, { name, archived, loadoutClientId }) admins
   writeRow({ id, client, section, group, order, v, action, before })   row + name + history, one batch
   deleteRow(id, current)                              admins; row + name gone, history kept
   readHistory({ row } | { client, deleted: true })    admins
   askAccess(request)                                  anyone but an admin, as themselves
   decide(request, hours, note), endGrant(request)     admins; hours 0 denies
   tick()                                              look again at which grants are still live */
const CHANGED = "The record was moved, renamed or deleted since they asked. Deny this one, and they can ask again.";
const denied = m => { const e = new Error(m); e.code = "permission-denied"; return e; };

/* Demo: everything in memory, made-up people. ?role=admin to manage groups, &off=1 for the refused card,
   &ro=1 for a read-only tech. &failrow=5 refuses the fifth row saved, once; &failpw=2 refuses the second
   password set, once, and &failpw=all refuses the first six (to try the import). &grantsecs=20 makes
   every approval last 20 seconds, to see a record lock itself again.
   It applies the same checks as crm.rules, so a tech sees and saves what they would for real. */
function demoStore(onChange) {
  st.groups = START_GROUPS.map(g => Object.assign({}, g));
  st.people = [
    { id: "demo-admin", name: "Demo Admin", email: "admin@example.com", role: "admin" },
    { id: "demo-tech", name: "Demo Tech", email: "tech@example.com", role: "tech", apps: { crm: true } },
    { id: "demo-reader", name: "Demo Reader", email: "reader@example.com", role: "tech", apps: { crm: true, ro_crm: true } },
    { id: "demo-new", name: "New Hire", email: "new@example.com", role: "tech", apps: { crm: true } }
  ];
  st.members = new Map([["demo-tech", { groups: ["basic", "general"] }], ["demo-reader", { groups: ["basic", "general"] }]]);
  const db = demoRows(), HOUR = 3600000;
  const ask1 = (who, row, name, reason, ago, more) => Object.assign({ id: "demo-" + who + "__" + row + "__1", uid: "demo-" + who, email: who + "@example.com", row, client: "MGD00001", section: db.rows.get(row).section, group: db.rows.get(row).group, name, reason, n: 1, status: "waiting", at: Date.now() - ago }, more);
  const reqs = [
    ask1("tech", "MGD00001-admin-accounts-0", "Domain administrator", "New front desk computer needs joining to the domain", 12 * 60000),
    ask1("reader", "MGD00001-network-0", "Router", "Checking the firmware version for the yearly review", 26 * HOUR, { status: "approved", hours: 1, until: Date.now() - 25 * HOUR, note: "", decidedAt: Date.now() - 26 * HOUR + 300000, decidedBy: "admin@example.com" }),
    ask1("reader", "MGD00001-domains-0", "maplegrovedental.example", "Client asked when the domain renews", 50 * HOUR, { status: "denied", note: "It renews in March. I told them.", decidedAt: Date.now() - 49 * HOUR, decidedBy: "admin@example.com" })
  ];
  let grants = [], open = null;
  const holds = g => st.role === "admin" || realGroups().includes(g);
  const pull = () => {
    const all = st.role === "admin", mine = x => all || x.uid === st.me.uid;
    grants = grants.filter(g => g.until > Date.now());
    st.grants = grants.filter(mine).map(g => Object.assign({}, g));
    takeRequests(reqs.filter(mine).map(r => Object.assign({}, r)));
    st.clients = [...db.clients].map(([id, c]) => Object.assign({ id }, c)); st.clientsLoaded = true;
    if (!open) { st.data = null; return; }
    const rows = new Map(), names = new Map();
    db.rows.forEach((r, id) => {
      if (r.client !== open) return;
      names.set(id, { client: r.client, section: r.section, group: r.group, name: (r.v || {}).name || "", order: r.order });
      if (holds(r.group) || st.grants.some(g => g.uid === st.me.uid && g.row === id && g.client === r.client && g.group === r.group)) rows.set(id, r);
    });
    st.data = { client: open, rows, names, loaded: true, err: null };
  };
  const changed = () => { pull(); onChange(); };
  st.loaded = true; pull();
  const me = () => st.me.email;
  return {
    async saveGroup(g) { st.groups.push(g); onChange(); },
    async saveMember(uid, groups) { st.members.set(uid, { groups }); changed(); },
    async readLog(who) { return { rows: demoLog.filter(r => !who || r.email === who), truncated: false }; },
    openClient(id) { open = id; pull(); },
    async saveClient(id, c) { if (st.role !== "admin") throw denied("admins only"); db.clients.set(id, Object.assign({}, c, { updatedAt: Date.now(), updatedBy: me() })); changed(); },
    async writeRow(w) {
      await new Promise(r => setTimeout(r, 80));
      const now = db.rows.get(w.id);
      if (++demoCount.row === +QUERY.get("failrow")) throw new Error("Made-up failure for testing.");
      if (selfReadOnly()) throw denied("read only");
      if (!holds(w.group) || (now && (!holds(now.group) || (now.group !== w.group && st.role !== "admin")))) throw denied("group");
      if (w.action === "restore" && st.role !== "admin") throw denied("restore");
      const rev = newId();
      db.rows.set(w.id, { client: w.client, section: w.section, group: w.group, order: w.order, v: w.v, rev, updatedAt: Date.now(), updatedBy: me() });
      db.history.push({ id: rev, row: w.id, client: w.client, section: w.section, group: w.group, action: w.action, before: w.before, after: { v: w.v, group: w.group }, at: Date.now(), by: me() });
      changed();
    },
    async deleteRow(id, now) {
      await new Promise(r => setTimeout(r, 80));
      if (st.role !== "admin") throw denied("admins only");
      db.rows.delete(id);
      db.history.push({ id: now.rev + "-del", row: id, client: now.client, section: now.section, group: now.group, action: "delete", before: { v: now.v, group: now.group }, after: null, at: Date.now(), by: me() });
      changed();
    },
    tick: pull,
    async askAccess(r) {
      await new Promise(x => setTimeout(x, 80));
      const row = db.rows.get(r.row), last = reqs.filter(x => x.uid === r.uid && x.row === r.row).sort((a, b) => b.n - a.n)[0];
      if (st.role === "admin" || r.uid !== st.me.uid || !row || holds(row.group) || row.group !== r.group || (last && last.status === "waiting") || r.n !== (last ? last.n + 1 : 1)) throw denied("request");
      reqs.push(Object.assign({ id: r.uid + "__" + r.row + "__" + r.n, status: "waiting", at: Date.now() }, r)); changed();
    },
    async decide(r, hours, note) {
      await new Promise(x => setTimeout(x, 80));
      const q = reqs.find(x => x.id === r.id), row = db.rows.get(r.row);
      if (st.role !== "admin" || !q || q.status !== "waiting") throw denied("decide");
      if (hours && (!row || row.group !== q.group || ((row.v || {}).name || "") !== q.name)) throw new Error(CHANGED);
      Object.assign(q, { status: hours ? "approved" : "denied", note, decidedAt: Date.now(), decidedBy: me() });
      if (hours) {
        Object.assign(q, { hours, until: Date.now() + (+QUERY.get("grantsecs") * 1000 || hours * HOUR) });
        grants = grants.filter(g => g.uid !== q.uid || g.row !== q.row).concat({ uid: q.uid, row: q.row, client: q.client, group: q.group, until: q.until, at: Date.now(), by: me(), request: q.id });
      }
      changed(); armGrants();
    },
    async endGrant(r) {
      const q = reqs.find(x => x.id === r.id);
      if (st.role !== "admin" || !q || !grants.some(g => g.request === r.id)) throw denied("end");
      Object.assign(q, { endedAt: Date.now(), endedBy: me() }); grants = grants.filter(g => g.request !== r.id); changed(); armGrants();
    },
    async readHistory(q) {
      if (st.role !== "admin") throw denied("admins only");
      return db.history.filter(h => q.row ? h.row === q.row : h.client === q.client && h.action === "delete").map(h => Object.assign({}, h));
    },
    /* for the demo stand-in of crm-worker only, which reads the database the way the worker does */
    peekRow: id => db.rows.get(id) || null,
    peekRows: cid => [...db.rows].filter(([, r]) => r.client === cid),
    peekHistory: id => db.history.filter(h => h.row === id)
  };
}
/* Cloud: Firestore. A non-admin listens only to their own member entry; an admin listens to all
   of them plus the roster, to list who has the CRM switched on. One client is followed at a time:
   its names (everyone), and its rows: all of them for an admin, otherwise one query per group the
   person holds (the rules refuse a row query without that group filter). */
function cloudStore(fs, db, me, admin, onChange) {
  const unsubs = [], seen = { groups: false, members: false };
  const ready = () => { if (seen.groups && seen.members && !st.loaded) { st.loaded = true; } onChange(); };
  const fail = what => e => { console.warn("CRM: could not read " + what, e); st.loaded = true; onChange(); toast("Could not load " + what + ". The CRM's rules may not be live yet."); };
  let clientSubs = [], openId = null, openKey = "";
  /* rows open through a grant: one listener per row, by its id (the rules refuse a query), dropped when the grant ends */
  let mergeRows = () => {}; const granted = new Map();
  function syncGrants() {
    const want = new Map(admin || !openId ? [] : liveGrants(me.uid).filter(g => g.client === openId && !realGroups().includes(g.group)).map(g => [g.request, g]));
    let gone = false;
    granted.forEach((x, k) => { if (!want.has(k)) { x.stop(); granted.delete(k); gone = true; } });
    if (gone) mergeRows();
    want.forEach((g, k) => {
      if (granted.has(k)) return;
      const x = { row: null, id: g.row, stop() {} }; granted.set(k, x);
      x.stop = fs.onSnapshot(fs.doc(db, "crm_rows", g.row), snap => { x.row = snap.exists() ? snap.data({ serverTimestamps: "estimate" }) : null; mergeRows(); onChange(); },
        e => { console.warn("CRM: could not read a row through its grant", e); x.row = null; mergeRows(); onChange(); });
    });
  }
  const closeClient = () => { clientSubs.forEach(u => { try { u(); } catch (e) {} }); clientSubs = []; granted.forEach(x => x.stop()); granted.clear(); };
  function follow(cid) {
    closeClient(); openId = cid; st.data = null;
    if (!cid) return;
    const groups = admin ? null : realGroups().slice().sort();
    openKey = groups ? groups.join(",") : "*";
    const d = st.data = { client: cid, rows: new Map(), names: new Map(), loaded: false, err: null };
    const parts = new Map(), need = new Set(["names"]);
    const merge = mergeRows = () => { d.rows = new Map(); granted.forEach(x => { if (x.row) d.rows.set(x.id, x.row); }); parts.forEach(m => m.forEach((v, k) => d.rows.set(k, v))); };
    const done = key => { need.delete(key); if (!need.size) d.loaded = true; onChange(); };
    const err = what => e => { console.warn("CRM: could not read " + what, e); d.err = refusedMsg(e); d.loaded = true; onChange(); };
    const rowQueries = admin ? [["*", fs.query(fs.collection(db, "crm_rows"), fs.where("client", "==", cid))]]
      : groups.map(g => [g, fs.query(fs.collection(db, "crm_rows"), fs.where("client", "==", cid), fs.where("group", "==", g))]);
    rowQueries.forEach(([k]) => need.add("rows:" + k));
    clientSubs.push(fs.onSnapshot(fs.query(fs.collection(db, "crm_names"), fs.where("client", "==", cid)), snap => {
      d.names = new Map(snap.docs.map(x => [x.id, x.data()])); done("names");
    }, err("the row names")));
    rowQueries.forEach(([k, q]) => clientSubs.push(fs.onSnapshot(q, snap => {
      parts.set(k, new Map(snap.docs.map(x => [x.id, x.data({ serverTimestamps: "estimate" })]))); merge(); done("rows:" + k);
    }, err("the rows"))));
    syncGrants();
  }
  /* requests and grants: all of them for an admin (every waiting one, and the newest 500), otherwise your own */
  const reqErr = e => { console.warn("CRM: could not read access requests", e); st.req = Object.assign({}, st.req, { err: refusedMsg(e), loaded: true }); onChange(); };
  const reqCol = fs.collection(db, "crm_requests"), reqParts = new Map(), NEWEST = 500;
  const reqQueries = admin ? [["waiting", fs.query(reqCol, fs.where("status", "==", "waiting"))], ["newest", fs.query(reqCol, fs.orderBy("at", "desc"), fs.limit(NEWEST))]] : [["own", fs.query(reqCol, fs.where("uid", "==", me.uid))]];
  reqQueries.forEach(([k, q]) => unsubs.push(fs.onSnapshot(q, snap => {
    reqParts.set(k, snap.docs.map(x => Object.assign({ id: x.id }, x.data({ serverTimestamps: "estimate" }))));
    if (reqParts.size < reqQueries.length) return;
    const all = new Map(); reqQueries.forEach(([p]) => reqParts.get(p).forEach(r => { const o = all.get(r.id); if (!o || o.status === "waiting") all.set(r.id, r); }));
    takeRequests([...all.values()], { truncated: admin && reqParts.get("newest").length >= NEWEST }); onChange();
  }, reqErr)));
  const grantCol = fs.collection(db, "crm_grants");
  unsubs.push(fs.onSnapshot(admin ? fs.query(grantCol, fs.where("until", ">", new Date())) : fs.query(grantCol, fs.where("uid", "==", me.uid)), snap => {
    st.grants = snap.docs.map(x => x.data({ serverTimestamps: "estimate" })); syncGrants(); armGrants(); onChange();
  }, reqErr));
  unsubs.push(fs.onSnapshot(fs.collection(db, "crm_groups"), snap => {
    st.groups = snap.empty ? START_GROUPS.map(g => Object.assign({}, g)) : snap.docs.map(d => Object.assign({ key: d.id }, d.data()));
    seen.groups = true; ready();
    /* first admin to open the CRM writes the starting groups once */
    if (snap.empty && admin && !snap.metadata.fromCache) START_GROUPS.forEach(g => fs.setDoc(fs.doc(db, "crm_groups", g.key), { name: g.name, color: g.color, order: g.order }).catch(() => {}));
  }, fail("access groups")));
  /* the client list. Never seeded: with no clients the page shows an empty list. */
  unsubs.push(fs.onSnapshot(fs.collection(db, "crm_clients"), snap => {
    st.clients = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); st.clientsLoaded = true; st.clientsErr = null; onChange();
  }, e => { console.warn("CRM: could not read the clients", e); st.clientsLoaded = true; st.clientsErr = refusedMsg(e); onChange(); }));
  if (admin) {
    unsubs.push(fs.onSnapshot(fs.collection(db, "crm_members"), snap => { st.members = new Map(snap.docs.map(d => [d.id, d.data()])); seen.members = true; ready(); }, fail("group holders")));
    unsubs.push(fs.onSnapshot(fs.collection(db, "loadout_users"), snap => {
      st.people = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(p => crmOpen(roleOf(p), p, st.gate))
        .sort((a, b) => (a.name || a.email || "").localeCompare(b.name || b.email || ""));
      onChange();
    }, e => console.warn("CRM: could not read the roster", e)));
  } else {
    unsubs.push(fs.onSnapshot(fs.doc(db, "crm_members", me.uid), snap => {
      st.members = new Map(snap.exists() ? [[me.uid, snap.data()]] : []); seen.members = true;
      /* groups given or taken while a client is open: follow the new set */
      if (openId && realGroups().slice().sort().join(",") !== openKey) follow(openId);
      ready();
    }, fail("your groups")));
  }
  const stamp = () => ({ updatedAt: fs.serverTimestamp(), updatedBy: me.email });
  return {
    tick: syncGrants,
    stop() { clearTimeout(grantT); closeClient(); unsubs.forEach(u => { try { u(); } catch (e) {} }); },
    /* everyone: the newest 500. One person: up to 5,000 of their own entries (equality only, so no index is needed), sorted here. */
    readLog: async who => {
      const max = who ? 5000 : 500;
      const q = who ? fs.query(fs.collection(db, "crm_reveal_log"), fs.where("email", "==", who), fs.limit(max))
                    : fs.query(fs.collection(db, "crm_reveal_log"), fs.orderBy("at", "desc"), fs.limit(max));
      const docs = (await fs.getDocs(q)).docs;
      return { rows: docs.map(d => { const x = d.data(); return Object.assign({}, x, { at: x.at && x.at.toMillis ? x.at.toMillis() : 0 }); }), truncated: docs.length >= max };
    },
    saveGroup: g => fs.setDoc(fs.doc(db, "crm_groups", g.key), Object.assign({ name: g.name, color: g.color, order: g.order }, stamp())),
    saveMember: (uid, groups, p) => fs.setDoc(fs.doc(db, "crm_members", uid), Object.assign({ groups, email: p.email || "", name: p.name || "" }, stamp())),
    openClient: follow,
    saveClient: (id, c) => fs.setDoc(fs.doc(db, "crm_clients", id), Object.assign({ name: c.name, archived: !!c.archived, loadoutClientId: c.loadoutClientId || "" }, stamp())),
    /* one row = one batch: the row, its name and a new history entry, as crm.rules requires.
       Rows are saved one batch each to stay inside Firestore's limit on rule lookups per batch. */
    async writeRow(w) {
      const rev = newId(), b = fs.writeBatch(db);
      b.set(fs.doc(db, "crm_rows", w.id), Object.assign({ client: w.client, section: w.section, group: w.group, order: w.order, v: w.v, rev }, stamp()));
      b.set(fs.doc(db, "crm_names", w.id), { client: w.client, section: w.section, group: w.group, name: w.v.name || "", order: w.order });
      b.set(fs.doc(db, "crm_history", rev), { row: w.id, client: w.client, section: w.section, group: w.group, action: w.action, before: w.before, after: { v: w.v, group: w.group }, at: fs.serverTimestamp(), by: me.email });
      await b.commit();
    },
    async deleteRow(id, now) {
      const b = fs.writeBatch(db);
      b.delete(fs.doc(db, "crm_rows", id));
      b.delete(fs.doc(db, "crm_names", id));
      b.set(fs.doc(db, "crm_history", now.rev + "-del"), { row: id, client: now.client, section: now.section, group: now.group, action: "delete", before: { v: now.v || {}, group: now.group }, after: null, at: fs.serverTimestamp(), by: me.email });
      await b.commit();
    },
    askAccess: r => fs.setDoc(fs.doc(db, "crm_requests", r.uid + "__" + r.row + "__" + r.n), Object.assign({ status: "waiting", at: fs.serverTimestamp() }, r)),
    /* the decision and the grant go in one batch, and the rules check each against the other */
    async decide(r, hours, note) {
      const b = fs.writeBatch(db), decision = { status: hours ? "approved" : "denied", note, decidedAt: fs.serverTimestamp(), decidedBy: me.email };
      if (hours) {
        const n = await fs.getDocFromServer(fs.doc(db, "crm_names", r.row)), x = n.exists() ? n.data() : {};
        if (x.client !== r.client || x.section !== r.section || x.group !== r.group || x.name !== r.name) throw new Error(CHANGED);
        /* the rules allow no more than the full hours after the write arrives, so ask for 5 seconds less */
        const until = fs.Timestamp.fromMillis(Math.floor(nowMs() + hours * 3600000 - 5000));
        Object.assign(decision, { hours, until });
        b.set(fs.doc(db, "crm_grants", r.uid + "__" + r.row), { uid: r.uid, row: r.row, client: r.client, group: r.group, until, at: fs.serverTimestamp(), by: me.email, request: r.id });
      }
      b.update(fs.doc(db, "crm_requests", r.id), decision);
      await b.commit();
    },
    async endGrant(r) {
      const b = fs.writeBatch(db);
      b.update(fs.doc(db, "crm_requests", r.id), { endedAt: fs.serverTimestamp(), endedBy: me.email });
      b.delete(fs.doc(db, "crm_grants", r.uid + "__" + r.row));
      await b.commit();
    },
    async readHistory(q) {
      const col = fs.collection(db, "crm_history");
      const qq = q.row ? fs.query(col, fs.where("row", "==", q.row)) : fs.query(col, fs.where("client", "==", q.client), fs.where("action", "==", "delete"));
      return (await fs.getDocs(qq)).docs.map(d => Object.assign({ id: d.id }, d.data()));
    }
  };
}

let signOutFn = null;
if (DEMO) {
  const role = QUERY.get("role") === "admin" ? "admin" : QUERY.get("role") === "new" ? "new" : "tech";
  const meDoc = QUERY.get("off") === "1" ? { role: "tech", apps: {} } : { role: role === "admin" ? "admin" : "tech", apps: { crm: true, ro_crm: QUERY.get("ro") === "1" } };
  st.meDoc = meDoc;   /* the app switcher reads it */
  const me = { uid: "demo-" + role, email: role + "@example.com" };
  signOutFn = () => { showOnly("#signin"); };
  st.role = roleOf(meDoc); st.me = me;
  store = demoStore(render); demoSeed();
  const go = () => crmOpen(roleOf(meDoc), meDoc) ? startApp(me, roleOf(meDoc)) : refuse(me, roleOf(meDoc));
  $("#signinBtn").addEventListener("click", go);
  go();
} else {
  showOnly("#signin");
  const [appMod, authMod, fs] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js"), import(SDK + "firebase-firestore.js")]);
  const fbApp = appMod.initializeApp(firebaseConfig);
  const auth = authMod.getAuth(fbApp);
  const db = fs.getFirestore(fbApp);
  signOutFn = () => authMod.signOut(auth);
  $("#signinBtn").addEventListener("click", async () => {
    $("#signinErr").hidden = true;
    try {
      const provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ hd: ALLOWED_DOMAIN, prompt: "select_account" });
      await authMod.signInWithPopup(auth, provider);
    } catch (e) { $("#signinErr").textContent = "Sign-in failed: " + (e.message || e); $("#signinErr").hidden = false; }
  });
  /* timed access ends by the server's clock; crm-worker says what time that is */
  const t0 = Date.now();
  fetch(WORKER_URL + "/", { cache: "no-store" }).then(r => r.json()).then(x => { const t1 = Date.now(); if (typeof x.now === "number") { st.clock = Math.round(x.now - (t0 + t1) / 2); armGrants(); } }).catch(() => {});
  let unsub = null;
  const resetData = () => { importer.drop(); if (st.view === "import") st.view = "client"; st.clients = []; st.clientsLoaded = false; st.clientsErr = null; st.clientId = null; st.data = null; st.edit = null; st.req = noReqs(); st.grants = []; st.health = noHealth(); st.goto = null; };
  const stopAll = () => { if (unsub) { unsub(); unsub = null; } if (store && store.stop) store.stop(); store = null; st.loaded = false; st.wasReadOnly = undefined; resetData(); };
  authMod.onAuthStateChanged(auth, async user => {
    stopAll();
    if (!user) { st.me = null; showOnly("#signin"); return; }
    const email = (user.email || "").toLowerCase();
    if (!email.endsWith("@" + ALLOWED_DOMAIN) || !user.emailVerified) {
      await authMod.signOut(auth);
      $("#signinErr").textContent = "Sign-in must be a verified @" + ALLOWED_DOMAIN + " account.";
      $("#signinErr").hidden = false;
      return;
    }
    const me = { uid: user.uid, email };
    st.me = me;
    st.getToken = () => user.getIdToken();
    /* The roster is read, never written: someone missing from it is refused until an admin adds them. */
    /* the person's roster entry and the Onboarding default, both live, so a switch flipped on the Access page applies at once */
    let meDoc, gotMe = false, gotGate = false;
    const decide = () => {
      if (!gotMe || !gotGate) return;
      const d = meDoc, role = d ? roleOf(d) : "none", lost = dirty() || importer.dirty() || importer.busy();
      if (!d || !crmOpen(role, d, st.gate)) { if (store && store.stop) store.stop(); store = null; st.loaded = false; resetData(); refuse(me, d ? role : "none-yet", lost); return; }
      const wasAdmin = st.role === "admin";
      if (!store || wasAdmin !== (role === "admin")) {
        if (store && store.stop) store.stop();
        st.role = role; resetData();
        store = cloudStore(fs, db, me, role === "admin", render);
      }
      startApp(me, role);
      if (lost && !st.edit && !importer.active()) toast("Your access changed. " + LOST, 8000);
    };
    const u1 = fs.onSnapshot(fs.doc(db, "loadout_users", user.uid), snap => { meDoc = snap.exists() ? snap.data() : null; st.meDoc = meDoc; gotMe = true; decide(); },
      err => { console.warn("CRM: could not read your access.", err); refuse(me, "none-yet"); });
    const u2 = fs.onSnapshot(fs.doc(db, "loadout_settings", "gate"), snap => { st.gate = snap.exists() ? snap.data() : null; gotGate = true; decide(); },
      err => { console.warn("CRM: could not read the access default; treating it as off.", err); st.gate = null; gotGate = true; decide(); });
    unsub = () => { u1(); u2(); };
  });
}
console.info("CRM " + VERSION);
