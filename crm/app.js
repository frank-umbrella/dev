// CRM page code. Kept out of index.html so the Content-Security-Policy can refuse inline scripts.
const VERSION = "0.5.0";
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
/* crm-worker (crm/worker). Empty until it is deployed: the page then says passwords are not connected. */
/* crm-worker on the umbrella account: https://crm-worker.umbrelladev.workers.dev once deployed.
   It is already allowed in the page's security header. */
const WORKER_URL = "https://crm-worker.umbrelladev.workers.dev";

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function showOnly(id) { if (window.Switcher) Switcher.close(); ["#signin", "#refused", "#app"].forEach(s => { $(s).hidden = s !== id; }); }
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2400); }

/* Who may open the CRM at all (Access Portal 0.4.0, def: false). Admins always. Otherwise the
   person's own CRM switch if they have one, else Onboarding Default Access (loadout_settings/gate
   key crm), where a missing key means OFF, unlike Loadout and Maps. Paused accounts are refused.
   The rules repeat this test. */
const roleOf = d => !d ? "tech" : d.active === false ? "none" : (d.role || "tech");
function crmOpen(role, d, gate) {
  if (role === "none") return false;
  if (role === "admin") return true;
  if (d && d.apps && typeof d.apps === "object" && "crm" in d.apps) return d.apps.crm === true;
  return !!(gate && gate.crm === true);
}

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

/* Made-up data. Each section carries its starting group; a row can carry its own (rowGroups). */
const CLIENTS = [
  { id: "MGD00001", name: "Maple Grove Dental", pre: "MGD", city: "Example City, IL", dom: "maplegrovedental.example", loadout: "maple-grove-dental" },
  { id: "HLG00002", name: "Harbor Legal Group", pre: "HLG", city: "Sampleton, IL", dom: "harborlegal.example", loadout: "harbor-legal-group" },
  { id: "NSV00003", name: "Northside Veterinary", pre: "NSV", city: "Testville, IL", dom: "northsidevet.example", loadout: "" }
];
/* PW marks a password cell. Its value is never in the page: it lives encrypted behind crm-worker. */
const PW = Object.freeze({ pw: true });
function sections(c) {
  const p = c.pre, d = c.dom;
  return {
    profileGroup: "basic",
    profile: [["Address", "100 Example St, " + c.city], ["Phone", "(555) 010-0100"], ["Internal client ID", c.id], ["Loadout client", c.loadout || "Not linked"], ["Contract type", "Monthly"], ["Internet provider", "Example Fiber"], ["Email provider", "Microsoft 365"], ["Server name", p + "-SRV01"], ["Workgroup or domain", p + ".local"], ["Server backup", "Carbonite"]],
    computers: [{ title: "Computers", group: "general", rowGroups: { 2: "server" }, cols: ["Computer name", "LogMeIn name", "Location", "Local user", "Local password", "IP address"], rows: [
      [p + "-FRONT01", c.name + " Front 1", "Front desk", "frontdesk", PW, "192.168.10.21"],
      [p + "-OP02", c.name + " Operatory 2", "Room 2", "staff", PW, "DHCP"],
      [p + "-SRV01", c.name + " Server", "Server closet", "administrator", PW, "192.168.10.5"]] }],
    accounts: [
      { title: "Administrator accounts", group: "server", rowGroups: { 1: "cloud" }, cols: ["Description", "Type", "Username", "Password", "2FA", "Method and app"], rows: [
        ["Domain administrator", "Active Directory", "administrator", PW, "Off", "None"],
        ["365 Global Admin", "365 Account", "admin@" + d, PW, "On", "App: Microsoft Authenticator, shop phone"]] },
      { title: "Staff accounts", group: "general", cols: ["Person", "Type", "Username", "Password", "2FA", "Method and app"], rows: [
        ["Jordan Avery", "365 Account", "javery@" + d, PW, "On", "App: Microsoft Authenticator, own phone"],
        ["Taylor Brooks", "365 Account", "tbrooks@" + d, PW, "On, SMS", "SMS to mobile"],
        ["Morgan Diaz", "365 Account", "mdiaz@" + d, PW, "Unknown", "Not recorded yet"]] }],
    network: [{ title: "Network and ISP", group: "network", rowGroups: { 2: "server", 3: "general" }, cols: ["Item", "IP address", "Username", "Password", "Notes"], rows: [
      ["Router", "192.168.10.1", "admin", PW, "ISP: Example Fiber"],
      ["Wireless access point", "192.168.10.2", "admin", PW, "Ceiling, hallway"],
      ["VPN", "203.0.113.14", "vpnadmin", PW, "Static external IP"],
      ["Wi-Fi: " + p + "-Staff", "", "", PW, "WPA2"]] }],
    devices: [{ title: "Devices", group: "general", cols: ["Make and model", "Connection", "Static IP", "Location", "Function", "Password"], rows: [
      ["Brother HL-L5200", "Ethernet", "192.168.10.40", "Front desk", "Printer", PW],
      ["Fujitsu fi-7160", "USB", "", "Back office", "Scanner", PW]] }],
    contacts: [{ title: "Client staff contacts", group: "basic", cols: ["First name", "Last name", "Mobile", "Office", "Email", "Title"], rows: [
      ["Jordan", "Avery", "(555) 010-0101", "(555) 010-0100", "javery@" + d, "Office manager"],
      ["Taylor", "Brooks", "(555) 010-0102", "(555) 010-0100", "tbrooks@" + d, "Front desk"]] }],
    domains: [{ title: "Domain and hosting", group: "billing", cols: ["Domain", "Registrar", "Username", "Password", "Expires"], rows: [
      [d, "Example Registrar", "umbrella-" + p.toLowerCase(), PW, "2027-03-14"]] }]
  };
}
const TABS = [["overview", "Overview"], ["computers", "Computers"], ["accounts", "Accounts"], ["network", "Network"], ["devices", "Devices"], ["contacts", "Contacts"], ["domains", "Domains"], ["loadout", "Loadout"], ["projects", "Projects"]];
const LATER = { loadout: "Product for this client, read live from Loadout. Comes in stage 6.", projects: "Per-project task grids. Come in stage 6." };

const st = { secrets: { client: null, map: {}, err: null }, log: { rows: [], loaded: false, err: null, who: "", dir: "desc" }, getToken: null, gate: null, client: null, tab: "overview", view: "client", q: "", me: null, role: "tech", groups: [], members: new Map(), people: [], newColor: PALETTE[6][0], loaded: false };
let store = null;   /* demoStore() or cloudStore(): the only code that reads or writes groups and members */

const isAdmin = () => st.role === "admin";
const grp = k => st.groups.find(g => g.key === k) || { key: k, name: k, color: "#888" };
/* View as (admins only): st.viewAs holds a person's uid, and every read check below answers for
   that person instead of the admin. Only the page's display changes; the admin's real access,
   the rules and the saved data are untouched, and nothing can be saved while previewing. */
const viewed = () => st.viewAs ? st.people.find(p => p.id === st.viewAs) || null : null;
const effAdmin = () => { const v = viewed(); return v ? roleOf(v) === "admin" : isAdmin(); };
const myGroups = () => effAdmin() ? st.groups.map(g => g.key) : ((st.members.get(st.viewAs || st.me.uid) || {}).groups || []);
const can = k => effAdmin() || myGroups().includes(k);
const tag = k => { const g = grp(k); return '<span class="tag" style="--g:' + esc(g.color) + '"><i></i>' + esc(g.name) + "</span>"; };
const sorted = () => st.groups.slice().sort((a, b) => (a.order || 99) - (b.order || 99) || a.name.localeCompare(b.name));

function copyable(v) { return v === "" ? '<span class="muted">-</span>' : '<span class="cp" tabindex="0" role="button" data-cp="' + esc(v) + '" title="Click to copy">' + esc(v) + "</span>"; }
function lockedText(g) { return "Locked. Needs the " + esc(grp(g).name) + " group."; }
/* ---------------- passwords (stage 3) ---------------- */
/* A password cell's id: client, tab and section, row, column. The worker binds the encryption to it. */
const secretId = (cid, tab, si, ri, ci) => cid + "__" + tab + si + "__" + ri + "__" + ci;
const MASK = "&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;";
function secretCell(id, label, g) {   /* g may be replaced by the stored record's group below */
  const meta = st.secrets.client === st.client.id ? st.secrets.map[id] : undefined;
  const preview = !!st.viewAs;
  if (st.secrets.client !== st.client.id) return '<span class="muted">' + (st.secrets.err ? "Unavailable" : "Loading...") + "</span>";
  const btn = (attr, text, tip) => '<button class="btn sm" ' + attr + '="' + esc(id) + '" data-label="' + esc(label) + '" data-g="' + esc(g) + '"' + (preview ? " disabled" : "") + ' title="' + esc(preview ? "Off while previewing." : tip) + '">' + text + "</button>";
  /* security review: only an admin adds a password to an empty field (the worker enforces it), and a stored
     record's own group decides, not the column's usual group */
  if (!meta) return '<span class="muted">Not set</span>' + (isAdmin() ? " " + btn("data-setpw", "Set", "Stores a password for this field. Logged.") : ' <span class="muted" title="Ask an admin to add it.">(an admin adds it)</span>');
  if (meta.group && !can(meta.group)) return '<span class="muted">Locked. Needs the ' + esc(grp(meta.group).name) + " group.</span>";
  g = meta.group || g;
  return '<span class="secret" id="sv_' + esc(id) + '">' + MASK + "</span> " + btn("data-reveal", "Reveal", "Shows it for 10 seconds. Logged with your name.") + " " +
    btn("data-copypw", "Copy", "Copies it without showing it. Logged with your name.") + " " + btn("data-setpw", "Change", "Replaces the stored password. Logged.");
}
function table(sec, si) {
  let h = '<div class="card"><h2>' + esc(sec.title) + '</h2><table><tr class="hd"><th>Group</th>' + sec.cols.map(c => "<th>" + esc(c) + "</th>").join("") + "</tr>";
  sec.rows.forEach((r, ri) => {
    const g = (sec.rowGroups && sec.rowGroups[ri]) || sec.group;
    if (!can(g)) { h += '<tr class="locked"><td data-l="Group">' + tag(g) + '</td><td data-l="' + esc(sec.cols[0]) + '">' + esc(r[0]) + '</td><td colspan="' + (sec.cols.length - 1) + '" data-l="Details">' + lockedText(g) + "</td></tr>"; return; }
    h += '<tr><td data-l="Group">' + tag(g) + "</td>" + r.map((v, i) => '<td data-l="' + esc(sec.cols[i]) + '">' +
      (v === PW ? secretCell(secretId(st.client.id, st.tab, si, ri, i), r[0] + ": " + sec.cols[i], g) : copyable(v)) + "</td>").join("") + "</tr>";
  });
  return h + "</table></div>";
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
async function loadSecrets() {
  const c = st.client; if (!c) return;
  st.secrets = { client: null, map: {}, err: null };
  try {
    const out = await api("/secrets/list", { clientId: c.id });
    if (st.client !== c) return;
    st.secrets = { client: c.id, map: Object.fromEntries((out.secrets || []).map(s => [s.id, s])), err: null };
  } catch (e) { if (st.client === c) st.secrets = { client: null, map: {}, err: e.message }; }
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
function openSetDialog(id, label, g) {
  const d = $("#pwDialog");
  d.dataset.id = id; d.dataset.g = g; d.dataset.label = label;
  $("#pwLabel").textContent = label;
  $("#pwValue").value = ""; $("#pwValue").type = "password"; $("#pwShow").checked = false; $("#pwErr").hidden = true;
  d.showModal(); $("#pwValue").focus();
}
async function savePw() {
  const d = $("#pwDialog"), v = $("#pwValue").value;
  if (!v) { $("#pwErr").textContent = "Type the password first."; $("#pwErr").hidden = false; return; }
  $("#pwSave").disabled = true;
  try {
    await api("/secrets/set", { id: d.dataset.id, clientId: st.client.id, group: d.dataset.g, label: d.dataset.label, value: v });
    $("#pwValue").value = ""; d.close(); toast("Saved, and logged"); loadSecrets();
  } catch (e) { $("#pwErr").textContent = e.message; $("#pwErr").hidden = false; }
  finally { $("#pwSave").disabled = false; }
}

/* Reveal log (admins). Filter by one person to get the offboarding list: everything they revealed or copied. */
const ACT = { reveal: "Revealed", copy: "Copied", add: "Added", change: "Changed", refused: "Refused", limit: "Hit the reveal limit" };
function logView() {
  if (!isAdmin()) return "<h1>Reveal log</h1><p class=\"sub\">Only admins can read the log.</p>";
  const rows = st.log.rows || [], who = st.log.who || "";
  st.log.people = [...new Set((st.log.people || []).concat(rows.map(r => r.email)))].sort();
  const people = st.log.people;
  const list = who ? rows.filter(r => r.email === who) : rows;
  const dir = st.log.dir || "desc";
  const shown = list.slice().sort((a, b) => (dir === "asc" ? 1 : -1) * ((a.at || 0) - (b.at || 0)));
  let h = '<h1>Reveal log</h1><p class="sub">Every reveal, copy and change of a password, newest first. Pick a person to see what they have seen: when someone leaves, those are the passwords to change.</p>';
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
      h += '<div class="later"><b>' + seen.length + "</b> password" + (seen.length === 1 ? "" : "s") + " revealed or copied by " + esc(who) + ". Change these if they leave.</div>";
    }
    h += '<table><tr class="hd"><th><button class="sortbtn" data-logsort="1" title="Sort by time">When ' + (dir === "asc" ? "&uarr;" : "&darr;") + "</button></th><th>Who</th><th>What</th><th>Client</th><th>Field</th><th>Group</th></tr>" +
      shown.map(r => '<tr><td data-l="When">' + esc(r.at ? new Date(r.at).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "") + '</td><td data-l="Who">' + esc(r.email) + '</td><td data-l="What">' + esc(ACT[r.action] || r.action) +
        '</td><td data-l="Client">' + esc((CLIENTS.find(c => c.id === r.clientId) || {}).name || r.clientId) + '</td><td data-l="Field">' + esc(r.label) + '</td><td data-l="Group">' + (r.group ? tag(r.group) : "") + "</td></tr>").join("") + "</table>";
  }
  return h + "</div>";
}
async function loadLog() {
  st.log = Object.assign({}, st.log, { loaded: false, err: null });
  /* one person picked: read THAT person's entries from the server, not a slice of the newest (security review) */
  try { const res = await store.readLog(st.log.who || ""); st.log.rows = res.rows; st.log.truncated = res.truncated; st.log.loaded = true; } catch (e) { st.log.err = e && e.code === "permission-denied" ? "the rules refused it" : (e.message || String(e)); }
  if (st.view === "log") renderMain();
}
function overview(s) {
  const g = s.profileGroup;
  if (!can(g)) return '<div class="card"><h2>Client profile ' + tag(g) + '</h2><div class="later">' + lockedText(g) + "</div></div>";
  return '<div class="card"><h2>Client profile ' + tag(g) + '</h2><div class="kv">' + s.profile.map(x => "<div><b>" + esc(x[0]) + "</b>" + copyable(x[1]) + "</div>").join("") + "</div></div>";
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
      h += '<div class="prow"><div class="pname">' + esc(who) + (admin ? ' <span class="muted">(admin)</span>' : "") + '<small>' + esc(p.email || "") + '</small>' +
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
function renderList() {
  const list = CLIENTS.filter(c => (c.name + " " + c.id).toLowerCase().includes(st.q));
  $("#clients").innerHTML = list.map(c => '<button class="item' + (st.view === "client" && st.client === c ? " on" : "") + '" data-client="' + c.id + '">' + esc(c.name) + "<small>" + c.id + " &middot; " + esc(c.city) + "</small></button>").join("") || '<p class="muted">No clients match.</p>';
  $("#adminNav").hidden = !isAdmin();
  document.querySelectorAll("#adminNav [data-view]").forEach(b => b.classList.toggle("on", st.view === b.dataset.view));
}
function renderMain() {
  if (!st.loaded) { $("#main").innerHTML = '<p class="sub">Loading your access...</p>'; return; }
  if (st.view === "groups") { $("#main").innerHTML = groupsView(); return; }
  if (st.view === "log") { $("#main").innerHTML = logView(); return; }
  const c = st.client, mine = myGroups(), v = viewed();
  const who = v ? (v.name || v.email) + " holds " : "You hold ";
  const held = effAdmin() ? "every group (admin)" : mine.length ? sorted().filter(g => mine.includes(g.key)).map(g => g.name).join(", ") : "no groups yet";
  const banner = v ? '<div class="preview" role="status"><span>Previewing as <b>' + esc(v.name || v.email) + "</b>. This is what they see. Nothing is changed.</span>" +
    '<button class="btn sm" data-stopview="1">Stop preview</button></div>' : "";
  if (!c) { $("#main").innerHTML = banner + '<h1>Clients</h1><p class="sub">' + CLIENTS.length + " clients. Pick one on the left, or search by name or client ID.</p><p class=\"sub\">" + esc(who + held) + "." + (mine.length || effAdmin() ? "" : " Client names, and which records exist, show until an admin gives groups.") + "</p>"; return; }
  const s = sections(c);
  let body;
  if (st.tab === "overview") body = overview(s);
  else if (LATER[st.tab]) body = '<div class="card"><div class="later">' + esc(LATER[st.tab]) + "</div></div>";
  else body = s[st.tab].map(table).join("");
  $("#main").innerHTML = banner + "<h1>" + esc(c.name) + '</h1><p class="sub">' + c.id + " &middot; " + esc(c.city) + " &middot; " + esc(v ? who : "you hold ") + esc(held) + '</p><div class="tabs" role="tablist">' +
    TABS.map(t => '<button class="btn' + (t[0] === st.tab ? " on" : "") + '" role="tab" aria-selected="' + (t[0] === st.tab) + '" data-tab="' + t[0] + '">' + t[1] + "</button>").join("") + "</div>" + body;
}
function render() { renderList(); renderMain(); }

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
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.client) { st.client = CLIENTS.find(c => c.id === b.dataset.client); st.view = "client"; st.tab = "overview"; render(); loadSecrets(); return; }
  if (b.dataset.reveal) { revealPw(b.dataset.reveal, false); return; }
  if (b.dataset.copypw) { revealPw(b.dataset.copypw, true); return; }
  if (b.dataset.setpw) { openSetDialog(b.dataset.setpw, b.dataset.label, b.dataset.g); return; }
  if (b.id === "pwSave") { savePw(); return; }
  if (b.id === "pwCancel" || b.id === "pwX") { $("#pwValue").value = ""; $("#pwDialog").close(); return; }
  if (b.dataset.logsort) { st.log.dir = st.log.dir === "desc" ? "asc" : "desc"; renderMain(); return; }
  if (b.dataset.viewas) { st.viewAs = b.dataset.viewas; st.view = "client"; st.tab = "overview"; if (!st.client) { st.client = CLIENTS[0]; loadSecrets(); } render(); window.scrollTo(0, 0); return; }
  if (b.dataset.stopview) { st.viewAs = null; render(); return; }
  if (b.dataset.view) { if (b.dataset.view !== "client") st.viewAs = null; st.view = b.dataset.view; render(); if (st.view === "log") loadLog(); return; }
  if (b.dataset.tab) { st.tab = b.dataset.tab; renderMain(); return; }
  if (b.dataset.color) { st.newColor = b.dataset.color; const n = $("#newGroupName").value; renderMain(); $("#newGroupName").value = n; return; }
  if (b.dataset.addgroup) { addGroup(); return; }
  if (b.dataset.signout && signOutFn) signOutFn();
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset && t.dataset.member) flipMember(t.dataset.member, t.dataset.g, t.checked);
  if (t.id === "logWho") { st.log.who = t.value; loadLog(); }
  if (t.id === "pwShow") $("#pwValue").type = t.checked ? "text" : "password";
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.classList && e.target.classList.contains("cp")) e.target.click(); });
$("#search").addEventListener("input", e => { st.q = e.target.value.trim().toLowerCase(); renderList(); });

function startApp(me, role) {
  /* app switcher on the CRM mark (/switcher.js, added by another thread as CRM 0.4.0). A plain click on the mark still does nothing. */
  if (window.Switcher) Switcher.init({ current: "crm", mark: "#app .brand", demo: DEMO,
    isAdmin: () => st.role === "admin", canOpen: k => Switcher.canOpenFrom(st.role, st.meDoc, st.gate)(k) });
  st.me = me; st.role = role;
  $("#who").textContent = me.email + (role === "admin" ? " (admin)" : "");
  showOnly("#app");
  render();
}
function refuse(me, role) {
  $("#refusedMsg").textContent = role === "none" ? "This account is paused. Ask an admin." : "The CRM is not switched on for your account. Ask an admin to turn it on in the Access page.";
  $("#refusedEmail").textContent = me.email;
  showOnly("#refused");
}

/* Demo stand-in for crm-worker: same checks, in memory, made-up values. */
const demoSecrets = new Map(), demoLog = [];
function demoSeed() {
  [["MGD00001", "computers0__0__4", "general", "MGD-FRONT01: Local password", "Example-Front-01"],
   ["MGD00001", "accounts0__0__3", "server", "Domain administrator: Password", "Example-Domain-77"],
   ["MGD00001", "accounts1__0__3", "general", "Jordan Avery: Password", "Example-Staff-11"],
   ["MGD00001", "network0__0__3", "network", "Router: Password", "Example-Router-08"]]
    .forEach(([c, k, g, l, v]) => demoSecrets.set(c + "__" + k, { clientId: c, group: g, label: l, value: v, updatedAt: new Date().toISOString(), updatedBy: "Demo Admin" }));
}
async function demoApi(path, body) {
  await new Promise(r => setTimeout(r, 120));
  const realAdmin = st.role === "admin", mine = realAdmin ? null : ((st.members.get(st.me.uid) || {}).groups || []);
  const holds = g => realAdmin || mine.includes(g);
  const log = (action, id, s) => demoLog.unshift({ action, at: Date.now(), email: st.me.email, secretId: id, clientId: s.clientId, label: s.label, group: s.group });
  const fail = (m, status) => { const e = new Error(m); e.status = status; throw e; };
  if (path === "/secrets/list") return { secrets: [...demoSecrets].filter(([, s]) => s.clientId === body.clientId).map(([id, s]) => ({ id, group: s.group, label: s.label, updatedAt: s.updatedAt, updatedBy: s.updatedBy })) };
  if (path === "/secrets/reveal") {
    const s = demoSecrets.get(body.id); if (!s) fail("No value is stored for this field", 404);
    if (!holds(s.group)) { log("refused", body.id, s); fail("Needs the " + grp(s.group).name + " group", 403); }
    log(body.action, body.id, s); return { value: s.value };
  }
  if (path === "/secrets/set") {
    const s = demoSecrets.get(body.id);
    if (!s && !realAdmin) fail("Only an admin can add a password to an empty field", 403);
    if (s && !holds(s.group)) fail("Needs the " + grp(s.group).name + " group", 403);
    const n = { clientId: body.clientId, group: s && !realAdmin ? s.group : body.group, label: s && !realAdmin ? s.label : body.label, value: body.value, updatedAt: new Date().toISOString(), updatedBy: st.me.email };
    demoSecrets.set(body.id, n); log(s ? "change" : "add", body.id, n); return { ok: true };
  }
  fail("No such route", 404);
}

/* ---------------- data stores ---------------- */
/* Demo: everything in memory, made-up people. ?role=admin to manage groups, &off=1 for the refused card. */
function demoStore(onChange) {
  st.groups = START_GROUPS.map(g => Object.assign({}, g));
  st.people = [
    { id: "demo-admin", name: "Demo Admin", email: "admin@example.com", role: "admin" },
    { id: "demo-tech", name: "Demo Tech", email: "tech@example.com", role: "tech", apps: { crm: true } },
    { id: "demo-new", name: "New Hire", email: "new@example.com", role: "tech", apps: { crm: true } }
  ];
  st.members = new Map([["demo-tech", { groups: ["basic", "general"] }]]);
  st.loaded = true;
  return {
    async saveGroup(g) { st.groups.push(g); onChange(); },
    async saveMember(uid, groups) { st.members.set(uid, { groups }); onChange(); },
    async readLog(who) { return { rows: demoLog.filter(r => !who || r.email === who), truncated: false }; }
  };
}
/* Cloud: crm_groups and crm_members in Firestore. A non-admin listens only to their own member
   entry; an admin listens to all of them plus the roster, to list who has the CRM switched on. */
function cloudStore(fs, db, me, admin, onChange) {
  const unsubs = [], seen = { groups: false, members: false };
  const ready = () => { if (seen.groups && seen.members && !st.loaded) { st.loaded = true; } onChange(); };
  const fail = what => e => { console.warn("CRM: could not read " + what, e); st.loaded = true; onChange(); toast("Could not load " + what + ". The CRM's rules may not be live yet."); };
  unsubs.push(fs.onSnapshot(fs.collection(db, "crm_groups"), snap => {
    st.groups = snap.empty ? START_GROUPS.map(g => Object.assign({}, g)) : snap.docs.map(d => Object.assign({ key: d.id }, d.data()));
    seen.groups = true; ready();
    /* first admin to open the CRM writes the starting groups once */
    if (snap.empty && admin && !snap.metadata.fromCache) START_GROUPS.forEach(g => fs.setDoc(fs.doc(db, "crm_groups", g.key), { name: g.name, color: g.color, order: g.order }).catch(() => {}));
  }, fail("access groups")));
  if (admin) {
    unsubs.push(fs.onSnapshot(fs.collection(db, "crm_members"), snap => { st.members = new Map(snap.docs.map(d => [d.id, d.data()])); seen.members = true; ready(); }, fail("group holders")));
    unsubs.push(fs.onSnapshot(fs.collection(db, "loadout_users"), snap => {
      st.people = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(p => crmOpen(roleOf(p), p, st.gate))
        .sort((a, b) => (a.name || a.email || "").localeCompare(b.name || b.email || ""));
      onChange();
    }, e => console.warn("CRM: could not read the roster", e)));
  } else {
    unsubs.push(fs.onSnapshot(fs.doc(db, "crm_members", me.uid), snap => { st.members = new Map(snap.exists() ? [[me.uid, snap.data()]] : []); seen.members = true; ready(); }, fail("your groups")));
  }
  const stamp = () => ({ updatedAt: fs.serverTimestamp(), updatedBy: me.email });
  return {
    stop() { unsubs.forEach(u => { try { u(); } catch (e) {} }); },
    /* newest 500; the rules let only admins read it, and nobody but crm-worker writes it */
    /* everyone: the newest 500. One person: up to 5,000 of their own entries (equality only, so no index is needed), sorted here. */
    readLog: async who => {
      const max = who ? 5000 : 500;
      const q = who ? fs.query(fs.collection(db, "crm_reveal_log"), fs.where("email", "==", who), fs.limit(max))
                    : fs.query(fs.collection(db, "crm_reveal_log"), fs.orderBy("at", "desc"), fs.limit(max));
      const docs = (await fs.getDocs(q)).docs;
      return { rows: docs.map(d => { const x = d.data(); return Object.assign({}, x, { at: x.at && x.at.toMillis ? x.at.toMillis() : 0 }); }), truncated: docs.length >= max };
    },
    saveGroup: g => fs.setDoc(fs.doc(db, "crm_groups", g.key), Object.assign({ name: g.name, color: g.color, order: g.order }, stamp())),
    saveMember: (uid, groups, p) => fs.setDoc(fs.doc(db, "crm_members", uid), Object.assign({ groups, email: p.email || "", name: p.name || "" }, stamp()))
  };
}

let signOutFn = null;
if (DEMO) {
  const role = QUERY.get("role") === "admin" ? "admin" : QUERY.get("role") === "new" ? "new" : "tech";
  const meDoc = QUERY.get("off") === "1" ? { role: "tech", apps: {} } : { role: role === "admin" ? "admin" : "tech", apps: { crm: true } };
  st.meDoc = meDoc;   /* the app switcher reads it */
  const me = { uid: "demo-" + role, email: role + "@example.com" };
  signOutFn = () => { showOnly("#signin"); };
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
  let unsub = null;
  const stopAll = () => { if (unsub) { unsub(); unsub = null; } if (store && store.stop) store.stop(); store = null; st.loaded = false; };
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
    st.getToken = () => user.getIdToken();
    /* The roster is read, never written: someone missing from it is refused until an admin adds them. */
    /* the person's roster entry and the Onboarding default, both live, so a switch flipped on the Access page applies at once */
    let meDoc, gotMe = false, gotGate = false;
    const decide = () => {
      if (!gotMe || !gotGate) return;
      const d = meDoc, role = d ? roleOf(d) : "none";
      if (!d || !crmOpen(role, d, st.gate)) { if (store && store.stop) store.stop(); store = null; st.loaded = false; refuse(me, d ? role : "none-yet"); return; }
      const wasAdmin = st.role === "admin";
      if (!store || wasAdmin !== (role === "admin")) { if (store && store.stop) store.stop(); st.role = role; store = cloudStore(fs, db, me, role === "admin", render); }
      startApp(me, role);
    };
    const u1 = fs.onSnapshot(fs.doc(db, "loadout_users", user.uid), snap => { meDoc = snap.exists() ? snap.data() : null; st.meDoc = meDoc; gotMe = true; decide(); },
      err => { console.warn("CRM: could not read your access.", err); refuse(me, "none-yet"); });
    const u2 = fs.onSnapshot(fs.doc(db, "loadout_settings", "gate"), snap => { st.gate = snap.exists() ? snap.data() : null; gotGate = true; decide(); },
      err => { console.warn("CRM: could not read the access default; treating it as off.", err); st.gate = null; gotGate = true; decide(); });
    unsub = () => { u1(); u2(); };
  });
}
console.info("CRM " + VERSION);
