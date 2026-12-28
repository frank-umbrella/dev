// LinkLock staff page code. Kept out of index.html so the Content-Security-Policy can refuse inline scripts.
import { encryptWithOptions, cleanPassphrase, PASS_MIN, PASS_MAX } from "../crypto.js?v=0.6.1";
import { labelLeaksSecret } from "./label-check.js?v=0.6.1";
import { createStats } from "./stats.js?v=0.6.1";
import { statsFromRows } from "./stats-util.js?v=0.6.1";
import { createTemplates } from "./templates.js?v=0.6.1";
import { createAudit } from "./audit.js?v=0.6.1";

const VERSION = "0.6.1";
const SDK = "https://www.gstatic.com/firebasejs/12.13.0/";
/* The apiKey is public by design; access is enforced by linklock-worker. Same project as Loadout, the CRM and the Access Portal. */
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
/* linklock-worker 0.6.0 on the umbrella account (linklock/worker). It is allowed in the page's security header. */
const WORKER_URL = "https://linklock-worker.umbrelladev.workers.dev";
const MAX_SECRET = 4000;      // same as the public page
const MAX_CIPHERTEXT = 9999;  // the worker refuses anything longer
const MAX_LABEL = 80;         // the worker refuses anything longer
const MAX_NOTE = 300;         // the worker's note limit is sized for this many characters
const MAX_VIEWS = 10;         // the worker refuses more
const SESSION_KEY = "linklock.session";
const COLS_KEY = "linklock.dash.cols.v1";
const REFOCUS_MS = 15000;     // a tab regaining focus refreshes what it shows if it is older than this

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function showOnly(id) { if (window.Switcher) Switcher.close(); ["#signin", "#refused", "#app"].forEach(s => { $(s).hidden = s !== id; }); }
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); }

/* Who may open LinkLock's staff page (Access Portal key "linklock", def: false). Admins always. Otherwise the
   person's own switch if they have one, else Onboarding Default Access (loadout_settings/gate key linklock),
   where a missing key means OFF. Paused accounts are refused. linklock-worker repeats this test on every call. */
const roleOf = d => !d ? "tech" : d.active === false ? "none" : (d.role || "tech");
function linklockOpen(role, d, gate) {
  if (role === "none") return false;
  if (role === "admin") return true;
  if (d && d.apps && typeof d.apps === "object" && "linklock" in d.apps) return d.apps.linklock === true;
  return !!(gate && gate.linklock === true);
}

/* ---------------- state ---------------- */
/* 0.3.2: a link that can be opened more than once and has been opened at least once, but not used up, is still
   "active" to the worker. The page shows it as "partial" ("Opened 2 of 5"): it counts and filters with Viewed
   (someone has seen the password) and can still be deleted. "locked" is five wrong passphrases. */
const STATUS = {
  active: { label: "Unopened", order: 1 },
  partial: { label: "Opened", order: 2 },
  viewed: { label: "Viewed", order: 3 },
  expired: { label: "Expired", order: 4 },
  deleted: { label: "Deleted", order: 5 },
  locked: { label: "Locked", order: 6 }
};
const shownStatus = r => r.status === "active" && r.views > 0 ? "partial" : r.status;
/* which filter chip a row falls under */
const filterKey = r => { const s = shownStatus(r); return s === "partial" ? "viewed" : s; };
const FILTERS = [["all", "All"], ["active", "Unopened"], ["viewed", "Viewed"], ["expired", "Expired"], ["deleted", "Deleted"], ["locked", "Locked"]];
/* Locked shows in the counts and the chips only once there is a locked link (or its chip is the one picked). */
const showLocked = () => st.filter === "locked" || st.rows.some(r => r.status === "locked");
/* k: column key; hide: may be hidden in the Columns panel */
const COLUMNS = [
  { k: "label", label: "Label", sort: r => (r.label || "").toLowerCase(), blankLast: r => !r.label },
  { k: "status", label: "Status", sort: r => STATUS[shownStatus(r)] ? STATUS[shownStatus(r)].order : 9 },
  { k: "created", label: "Created", hide: true, sort: r => r.createdAt },
  { k: "expires", label: "Expires", hide: true, sort: r => r.expiresAt },
  { k: "viewed", label: "Viewed", hide: true, sort: r => r.viewedAt || 0, blankLast: r => !r.viewedAt },
  { k: "id", label: "Link ID", hide: true, sort: r => r.id }
];
const DEF_COLS = { created: true, expires: true, viewed: true, id: false };
let cols = Object.assign({}, DEF_COLS);
try { const c = JSON.parse(localStorage.getItem(COLS_KEY) || "null"); if (c && typeof c === "object") cols = Object.assign({}, DEF_COLS, c); } catch (e) {}
const saveCols = () => { try { localStorage.setItem(COLS_KEY, JSON.stringify(cols)); } catch (e) {} };

const st = {
  me: null, role: "tech", meDoc: null, gate: null, getToken: null,
  rows: [], loaded: false, loading: false, err: null, loadedAt: 0,
  filter: "all", q: "", sort: null,  /* sort: null = newest first, else { k, dir } */
  creating: false, delId: null, deleting: false, tab: "links"
};
const isAdmin = () => st.role === "admin";
let signOutFn = null;

/* ---------------- dates ---------------- */
/* Full local date and time. The only break allowed is between the date and the time. */
function when(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return '<span class="nw">' + esc(d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })) + '</span> <span class="nw">' +
    esc(d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })) + "</span>";
}
const whenText = ms => { const d = new Date(ms); return d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };

/* ---------------- worker calls ---------------- */
class ApiError extends Error { constructor(status, code, msg) { super(msg); this.status = status; this.code = code; } }
const messageFor = (status, code) =>
  status === 0 ? "Could not reach LinkLock. Check your connection and try again." :
  status === 429 ? "Too many requests from your network. Wait a minute and try again." :
  status === 502 || status === 503 ? "LinkLock could not check your access just now. Try again in a minute." :
  code === "bad_label" ? "The label could not be saved. Keep it to 80 characters." :
  code === "bad_note" ? "The message could not be saved. Keep it to 300 characters." :
  code === "bad_max_views" ? "Pick between 1 and 10 views." :
  code === "bad_title" ? "The title could not be saved. Keep it to 80 characters." :
  code === "bad_text" ? "The text could not be saved. Keep it to 600 characters." :
  code === "bad_passphrase_fields" ? "The passphrase could not be set up. Try again." :
  "LinkLock's server had a problem. Try again in a minute.";

async function api(method, path, body) {
  if (DEMO) return demoApi(method, path, body);
  const headers = { Authorization: "Bearer " + await st.getToken() };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let r;
  try { r = await fetch(WORKER_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" }); }
  catch (e) { throw new ApiError(0, "network", messageFor(0)); }
  let out = {}; try { out = await r.json(); } catch (e) {}
  /* the team stats are for admins; stats.js falls back to the person's own, and only a 403 there ends the session */
  if (r.status === 403 && path.startsWith("/stats") && path.includes("scope=team")) throw new ApiError(403, out.error, "");
  /* an admin-only view, opened by someone who is no longer an admin: the view closes, the session goes on */
  if (r.status === 403 && out.error === "admin_only") throw new ApiError(403, "admin_only", "");
  if (r.status === 401 || r.status === 403) { authFailed(r.status, out.error); throw new ApiError(r.status, out.error, ""); }
  if (!r.ok) throw Object.assign(new ApiError(r.status, out.error, messageFor(r.status, out.error)), { body: out });
  return out;
}

/* The worker said no: a 401 means the sign-in is over (expired, or an admin signed everyone out), a 403 that
   LinkLock is not on for this account even though the page thought it was. */
function authFailed(status, code) {
  if (status === 403) { refuse(st.me, st.role === "none" ? "none" : "off"); return; }
  const msg = code === "stale" ? "An admin signed this account out everywhere. Sign in again." : "Your sign-in has ended. Sign in again.";
  if (signOutFn) signOutFn();
  showOnly("#signin");
  $("#signinErr").textContent = msg; $("#signinErr").hidden = false;
}

/* ---------------- list ---------------- */
async function load() {
  if (st.loading) return;
  st.loading = true; renderMsg();
  $("#refreshBtn").disabled = true;
  try {
    const out = await api("GET", "/my/links");
    st.rows = Array.isArray(out.links) ? out.links : [];
    st.loaded = true; st.err = null; st.loadedAt = Date.now();
  } catch (e) {
    if (e.status === 401 || e.status === 403) return;
    st.err = e.message || messageFor(500);
  } finally {
    st.loading = false;
    $("#refreshBtn").disabled = false;
  }
  render();
}

function visibleRows() {
  const q = st.q;
  let rows = st.rows.filter(r => (st.filter === "all" || filterKey(r) === st.filter) &&
    (!q || (r.label || "").toLowerCase().includes(q) || r.id.toLowerCase().includes(q)));
  const s = st.sort;
  if (s) {
    const c = COLUMNS.find(x => x.k === s.k);
    const m = s.dir === "asc" ? 1 : -1;
    rows = rows.slice().sort((a, b) => {
      if (c.blankLast) { const ba = c.blankLast(a), bb = c.blankLast(b); if (ba !== bb) return ba ? 1 : -1; }
      const va = c.sort(a), vb = c.sort(b);
      const d = typeof va === "string" ? va.localeCompare(vb) : va - vb;
      return d * m || b.createdAt - a.createdAt;
    });
  } else rows = rows.slice().sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  return rows;
}
const shownCols = () => COLUMNS.filter(c => !c.hide || cols[c.k] !== false);
/* the sort in force: the default (newest first) is Created, descending */
const curSort = () => st.sort || { k: "created", dir: "desc" };

function renderMsg() {
  const m = $("#listMsg");
  m.classList.toggle("bad", !!st.err && !st.loading);
  if (st.loading) m.textContent = st.loaded ? "Checking for changes..." : "Loading your links...";
  else if (st.err) { m.innerHTML = "<span>" + esc(st.err) + (st.loaded ? " The list below is from " + esc(whenText(st.loadedAt)) + "." : "") + '</span><button type="button" class="btn sm" data-retry="1">Try again</button>'; }
  else m.textContent = "";
}

function renderCounts() {
  const dl = $("#counts");
  if (!st.loaded) { dl.hidden = true; return; }
  const n = s => st.rows.filter(r => filterKey(r) === s).length;
  const items = [["Total", st.rows.length], ["Unopened", n("active")], ["Viewed", n("viewed")], ["Expired", n("expired")], ["Deleted", n("deleted")]];
  if (showLocked()) items.push(["Locked", n("locked")]);
  dl.innerHTML = items.map(([t, v]) => "<div><dt>" + t + "</dt><dd>" + v + "</dd></div>").join("");
  dl.hidden = false;
}

function renderChips() {
  $("#chips").innerHTML = FILTERS.filter(([k]) => k !== "locked" || showLocked()).map(([k, l]) => '<button type="button" class="chip" data-filter="' + k + '" aria-pressed="' + (st.filter === k) + '">' + l + "</button>").join("");
}

function renderSortSel() {
  const opts = [["", "Newest first (default)"]];
  shownCols().forEach(c => {
    const words = c.k === "status" ? ["Unopened first", "Unopened last"] : c.k === "label" || c.k === "id" ? ["A to Z", "Z to A"] : ["oldest first", "newest first"];
    opts.push([c.k + "|asc", c.label + ", " + words[0]]); opts.push([c.k + "|desc", c.label + ", " + words[1]]);
  });
  const cur = st.sort ? st.sort.k + "|" + st.sort.dir : "";
  $("#sortSel").innerHTML = opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === cur ? " selected" : "") + ">" + esc(l) + "</option>").join("");
}

function renderCols() {
  $("#colPanel").innerHTML = COLUMNS.filter(c => c.hide).map(c => '<label class="chk"><input type="checkbox" data-col="' + c.k + '"' + (cols[c.k] !== false ? " checked" : "") + "> " + esc(c.label) + "</label>").join("") +
    '<button type="button" class="btn sm" id="colReset" title="Shows the default columns again">Reset columns</button>';
}

/* Lucide lock and message-square, beside the label. hasNote is true while the link still holds its message. */
const ICON_PASS = '<svg viewBox="0 0 24 24" role="img" aria-label="Passphrase"><title>Passphrase</title><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
const ICON_NOTE = '<svg viewBox="0 0 24 24" role="img" aria-label="Has a message"><title>Has a message</title><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
const marks = r => (r.hasPass || r.hasNote) ? '<span class="marks">' + (r.hasPass ? ICON_PASS : "") + (r.hasNote ? ICON_NOTE : "") + "</span>" : "";

function cell(c, r) {
  const L = ' data-l="' + esc(c.label) + '"';
  if (c.k === "label") return '<td class="lb">' + (r.label ? esc(r.label) : '<span class="muted">No label</span>') + marks(r) + "</td>";
  if (c.k === "status") {
    const k = shownStatus(r), max = r.maxViews || 1;
    const text = k === "partial" ? "Opened " + r.views + " of " + max : (STATUS[k] || { label: r.status }).label;
    const prog = k === "active" && max > 1 ? '<span class="prog">Up to ' + max + " views</span>" : "";
    return '<td class="st"><span class="pill ' + esc(k) + '">' + esc(text) + "</span>" + prog + "</td>";
  }
  if (c.k === "created") return '<td class="dt"' + L + ">" + when(r.createdAt) + "</td>";
  if (c.k === "expires") return '<td class="dt"' + L + ">" + when(r.expiresAt) + "</td>";
  if (c.k === "viewed") return '<td class="dt"' + L + ">" + (r.viewedAt ? when(r.viewedAt) : '<span class="muted">Not opened</span>') + "</td>";
  return '<td class="id"' + L + ">" + esc(r.id) + "</td>";
}

function renderList() {
  const box = $("#links");
  if (!st.loaded) { box.innerHTML = ""; return; }
  if (!st.rows.length) {
    box.innerHTML = '<div class="empty"><p>No links yet. Make one above and it shows up here, with whether it was opened.</p></div>';
    return;
  }
  const rows = visibleRows();
  if (!rows.length) {
    box.innerHTML = '<div class="empty"><p>No links match. Clear the search or pick All.</p><button type="button" class="btn sm" data-clear="1">Show all links</button></div>';
    return;
  }
  const cs = shownCols(), s = curSort();
  const head = cs.map(c => {
    const on = s.k === c.k;
    const next = !on || !st.sort ? (on ? "oldest first" : "ascending") : st.sort.dir === "asc" ? "descending" : "back to newest first";
    return '<th scope="col"' + (on ? ' aria-sort="' + (s.dir === "asc" ? "ascending" : "descending") + '"' : "") + '><button type="button" class="sb" data-sort="' + c.k + '" title="Sort by ' + esc(c.label) + ", " + next + '">' +
      esc(c.label) + '<span class="arr" aria-hidden="true">' + (on ? (s.dir === "asc" ? "&#9650;" : "&#9660;") : "") + "</span></button></th>";
  }).join("") + '<th scope="col"><span class="sr">Actions</span></th>';
  const body = rows.map(r => "<tr>" + cs.map(c => cell(c, r)).join("") + '<td class="act">' +
    (r.status === "active" ? '<button type="button" class="btn sm" data-del="' + esc(r.id) + '" aria-label="Delete link ' + esc(r.label || r.id) + '" title="Erases the password now, so the link can no longer be opened">Delete</button>' : "") +
    "</td></tr>").join("");
  box.innerHTML = '<table class="tbl"><caption class="sr">Your links, ' + rows.length + " shown</caption><thead><tr>" + head + "</tr></thead><tbody>" + body + "</tbody></table>";
}

function render() { renderMsg(); renderCounts(); renderChips(); renderSortSel(); renderList(); }

/* ---------------- create ---------------- */
/* 0.3.1: the label is stored unencrypted, so it must not repeat the secret.
   0.3.2: the message is encrypted but anyone holding the link reads it before the reveal, so it must not repeat the
   secret either; the passphrase must not be the secret, and neither the label nor the message may contain the
   passphrase. The checks run while typing and again on Create. */
const LEAKS = {
  label: "The label contains the password, or part of it. Labels are not encrypted, so say what the link is for instead, like \"Front desk Wi-Fi\".",
  note: "The message contains the password, or part of it. The message shows before the password is revealed, so say what the password is for instead.",
  passIsSecret: "The passphrase is the password itself. Pick a different passphrase.",
  labelPass: "The label contains the passphrase. Labels are not encrypted, so keep the passphrase out of it.",
  notePass: "The message contains the passphrase. Anyone with the link can read the message, so tell the recipient the passphrase another way."
};
const LEAK_TEXTS = Object.values(LEAKS);
/* { field, msg } for the first problem found, or null */
function leakProblem() {
  const secret = $("#secret").value, label = $("#label").value, note = $("#note").value, pass = cleanPassphrase($("#pass").value);
  if (labelLeaksSecret(label, secret)) return { field: "label", msg: LEAKS.label };
  if (labelLeaksSecret(note, secret)) return { field: "note", msg: LEAKS.note };
  if (pass && secret.trim() && pass.toLowerCase() === secret.trim().toLowerCase()) return { field: "pass", msg: LEAKS.passIsSecret };
  if (pass && labelLeaksSecret(label, pass)) return { field: "label", msg: LEAKS.labelPass };
  if (pass && labelLeaksSecret(note, pass)) return { field: "note", msg: LEAKS.notePass };
  return null;
}
function checkLeaksLive() {
  const p = leakProblem();
  ["label", "note", "pass"].forEach(f => $("#" + f).setAttribute("aria-invalid", p && p.field === f ? "true" : "false"));
  if (p) createError(p.msg);
  else if (LEAK_TEXTS.includes($("#createErr").textContent)) createError("");
}
const createLabel = () => (parseInt($("#maxViews") ? $("#maxViews").value : "1", 10) > 1 ? "Create link" : "Create one-time link");
function createError(msg) { const e = $("#createErr"); e.textContent = msg; e.hidden = !msg; }
/* fields under More options are opened before they are focused */
function focusField(id) { if ($("#more").contains($("#" + id))) $("#more").open = true; $("#" + id).focus(); }
/* the summary line says what is set, so a closed More options is never a surprise */
function renderMoreSet() {
  const parts = [];
  if ($("#note").value.trim()) parts.push("message");
  const v = parseInt($("#maxViews").value, 10);
  if (v > 1) parts.push(v + " views");
  if (cleanPassphrase($("#pass").value)) parts.push("passphrase");
  $("#moreSet").textContent = parts.length ? "(" + parts.join(", ") + ")" : "";
  $("#noteCount").textContent = $("#note").value.length + " / " + MAX_NOTE;
}
function setPassShown(show) {
  $("#pass").type = show ? "text" : "password";
  $("#passShow").setAttribute("aria-pressed", String(show));
  $("#passShow").textContent = show ? "Hide" : "Show";
}
function resultLines(maxViews, hasNote, hasPass) {
  const lines = [maxViews > 1 ? "Can be opened " + maxViews + " times, then the password is erased." : "Opens once, then the password is erased."];
  if (hasNote) lines.push("Your message shows to the recipient before they reveal the password.");
  if (hasPass) lines.push("Passphrase set. Send it separately, not with the link.");
  $("#resultOpts").innerHTML = lines.map(l => "<li>" + esc(l) + "</li>").join("");
}
async function create() {
  if (st.creating) return;
  createError("");
  const secret = $("#secret").value;
  if (!secret) { createError("Enter a password or secret first."); $("#secret").focus(); return; }
  if (secret.length > MAX_SECRET) { createError("The secret is too long (4000 characters at most)."); $("#secret").focus(); return; }
  const label = $("#label").value.trim();
  if (label.length > MAX_LABEL) { createError("The label is too long (80 characters at most)."); $("#label").focus(); return; }
  const note = $("#note").value.trim();
  if (note.length > MAX_NOTE) { createError("The message is too long (300 characters at most)."); focusField("note"); return; }
  const maxViews = parseInt($("#maxViews").value, 10);
  if (!(maxViews >= 1 && maxViews <= MAX_VIEWS)) { createError("Pick between 1 and 10 views."); focusField("maxViews"); return; }
  const pass = cleanPassphrase($("#pass").value);
  if (pass && (pass.length < PASS_MIN || pass.length > PASS_MAX)) { createError("The passphrase needs 4 to 100 characters."); focusField("pass"); return; }
  const leak = leakProblem();
  if (leak) { createError(leak.msg); focusField(leak.field); return; }
  const ttl = parseInt($("#ttl").value, 10);
  const btn = $("#createBtn");
  st.creating = true; btn.disabled = true; btn.textContent = pass ? "Encrypting, a few seconds..." : "Encrypting...";
  try {
    const enc = await encryptWithOptions(secret, { note, passphrase: pass });
    if (enc.ciphertext.length > MAX_CIPHERTEXT) { createError("The secret is too long. Accented letters and symbols take more room than plain letters, so shorten it and try again."); return; }
    const body = { ciphertext: enc.ciphertext, iv: enc.iv, ttl };
    if (label) body.label = label;
    if (enc.note) body.note = enc.note;
    if (maxViews > 1) body.maxViews = maxViews;
    if (enc.passSalt) { body.passSalt = enc.passSalt; body.passAuth = enc.passAuth; }
    const out = await api("POST", "/links", body);
    if (!out || typeof out.id !== "string") { createError(messageFor(500)); return; }
    /* the public page opens the link: /linklock/#w.<id>.<key> */
    const base = new URL("../", location.href);
    base.search = ""; base.hash = "";
    $("#resultUrl").textContent = base.href + "#w." + out.id + "." + enc.keyB64;
    resultLines(maxViews, !!enc.note, !!enc.passSalt);
    $("#copyBtn span").textContent = "Copy link";
    $("#result").hidden = false;
    /* the number of views stays as set, like Expires after; everything secret or link-specific is cleared */
    $("#secret").value = ""; $("#label").value = ""; $("#note").value = ""; $("#pass").value = "";
    setPassShown(false); renderMoreSet(); checkLeaksLive();
    $("#resultH").focus();
    stats.markDirty(); load();
  } catch (e) {
    if (e.status === 401 || e.status === 403) return;
    createError(e.message || messageFor(500));
  } finally {
    st.creating = false; btn.disabled = false; btn.textContent = createLabel();
  }
}

async function copyLink() {
  const text = $("#resultUrl").textContent, label = $("#copyBtn span");
  try { await navigator.clipboard.writeText(text); label.textContent = "Copied"; toast("Link copied"); }
  catch (e) {
    const r = document.createRange(); r.selectNodeContents($("#resultUrl"));
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    label.textContent = "Press Ctrl+C";
  }
  clearTimeout(copyLink.t); copyLink.t = setTimeout(() => { label.textContent = "Copy link"; }, 2000);
}

/* ---------------- delete ---------------- */
function openDelete(id) {
  const r = st.rows.find(x => x.id === id); if (!r) return;
  st.delId = id;
  $("#delWhat").textContent = (r.label || "No label") + " (" + r.id + ")";
  $("#delErr").hidden = true;
  $("#delOk").disabled = false; $("#delCancel").disabled = false;
  $("#delDialog").showModal();
  $("#delCancel").focus();
}
async function confirmDelete() {
  if (st.deleting || !st.delId) return;
  const id = st.delId, d = $("#delDialog");
  st.deleting = true; $("#delOk").disabled = true; $("#delCancel").disabled = true; $("#delOk").textContent = "Deleting...";
  try {
    await api("DELETE", "/links/" + encodeURIComponent(id));
    d.close(); toast("Link deleted. It can no longer be opened.");
    $("#linksH").focus();
    stats.markDirty(); load();
  } catch (e) {
    if (e.status === 401 || e.status === 403) { d.close(); return; }
    if (e.status === 409) {
      const now = e.body && STATUS[e.body.status] ? STATUS[e.body.status].label.toLowerCase() : "no longer unopened";
      d.close(); toast("Not deleted: the link is already " + now + ".");
      load();
      return;
    }
    if (e.status === 404) { d.close(); toast("That link was not found. The list has been refreshed."); load(); return; }
    $("#delErr").textContent = e.message || messageFor(500); $("#delErr").hidden = false;
  } finally {
    st.deleting = false; $("#delOk").disabled = false; $("#delCancel").disabled = false; $("#delOk").textContent = "Delete link";
  }
}

/* ---------------- tabs ---------------- */
/* The open tab lives in the address (#stats), so a reload stays put. `admin` tabs show for admins only. */
const viewTools = { api, isAdmin, esc, when, toast, fallbackError: messageFor(500), notAdmin: () => { toast("Only admins can open that."); pickTab("links"); } };
const stats = createStats(viewTools);
const TABS = {
  links: { tab: "#tabLinks", view: "#viewLinks" },
  stats: { tab: "#tabStats", view: "#viewStats", ctl: stats },
  templates: { tab: "#tabTemplates", view: "#viewTemplates", ctl: createTemplates(viewTools), admin: true },
  audit: { tab: "#tabAudit", view: "#viewAudit", ctl: createAudit(viewTools), admin: true }
};
const mayOpen = k => !TABS[k].admin || isAdmin();
const openTabs = () => Object.keys(TABS).filter(mayOpen);
const tabFromHash = () => { const k = location.hash.slice(1); return Object.hasOwn(TABS, k) && mayOpen(k) ? k : "links"; };
function showTab(k) {
  const was = TABS[st.tab];
  st.tab = k;
  Object.keys(TABS).forEach(x => {
    const t = TABS[x], on = x === k;
    $(t.tab).hidden = !mayOpen(x);
    $(t.tab).setAttribute("aria-selected", String(on)); $(t.tab).tabIndex = on ? 0 : -1;
    $(t.view).hidden = !on;
  });
  if (was.ctl && was !== TABS[k]) was.ctl.hide();
  if (TABS[k].ctl) TABS[k].ctl.show(REFOCUS_MS); else refreshIfStale();
}
function pickTab(k) {
  if (k === st.tab) return;
  history.replaceState(null, "", k === "links" ? location.pathname + location.search : "#" + k);
  showTab(k);
}
Object.keys(TABS).forEach(k => $(TABS[k].tab).addEventListener("click", () => pickTab(k)));
$(".tabs").addEventListener("keydown", e => {
  const all = openTabs(), i = all.indexOf(st.tab), n = all.length;
  const k = { ArrowRight: all[(i + 1) % n], ArrowLeft: all[(i + n - 1) % n], Home: all[0], End: all[n - 1] }[e.key];
  if (!k) return;
  e.preventDefault(); pickTab(k); $(TABS[k].tab).focus();
});
window.addEventListener("hashchange", () => { if (!$("#app").hidden && tabFromHash() !== st.tab) showTab(tabFromHash()); });

/* ---------------- events ---------------- */
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.signout) { if (signOutFn) signOutFn(); return; }
  if (b.id === "signinBtn") return;
  if (b.id === "createBtn") { create(); return; }
  if (b.id === "copyBtn") { copyLink(); return; }
  if (b.id === "anotherBtn") { $("#result").hidden = true; $("#resultUrl").textContent = ""; $("#resultOpts").innerHTML = ""; $("#secret").focus(); return; }
  if (b.id === "passShow") { setPassShown($("#pass").type === "password"); return; }
  if (b.id === "refreshBtn" || b.dataset.retry) { load(); return; }
  if (b.dataset.filter) { st.filter = b.dataset.filter; renderChips(); renderList(); return; }
  if (b.dataset.clear) { st.filter = "all"; st.q = ""; $("#q").value = ""; renderChips(); renderList(); return; }
  if (b.dataset.sort) {
    const k = b.dataset.sort, s = st.sort;
    st.sort = !s || s.k !== k ? { k, dir: "asc" } : s.dir === "asc" ? { k, dir: "desc" } : null;
    renderSortSel(); renderList();
    const again = document.querySelector('[data-sort="' + k + '"]'); if (again) again.focus();
    return;
  }
  if (b.dataset.del) { openDelete(b.dataset.del); return; }
  if (b.id === "delCancel") { $("#delDialog").close(); return; }
  if (b.id === "delOk") { confirmDelete(); return; }
  if (b.id === "colBtn") { const p = $("#colPanel"), open = p.hidden; renderCols(); p.hidden = !open; b.setAttribute("aria-expanded", String(open)); if (open) p.querySelector("input").focus(); return; }
  if (b.id === "colReset") { cols = Object.assign({}, DEF_COLS); saveCols(); if (st.sort && !shownCols().some(c => c.k === st.sort.k)) st.sort = null; renderCols(); renderSortSel(); renderList(); return; }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.matches("input[data-col]")) {
    cols[t.dataset.col] = t.checked; saveCols();
    if (st.sort && st.sort.k === t.dataset.col && !t.checked) st.sort = null;
    renderSortSel(); renderList(); return;
  }
  if (t.id === "sortSel") { const [k, dir] = t.value.split("|"); st.sort = k ? { k, dir } : null; renderList(); }
});
["#label", "#secret", "#note", "#pass"].forEach(s => $(s).addEventListener("input", checkLeaksLive));
["#note", "#pass"].forEach(s => $(s).addEventListener("input", renderMoreSet));
$("#maxViews").addEventListener("change", renderMoreSet); $("#maxViews").addEventListener("change", () => { if (!st.creating) $("#createBtn").textContent = createLabel(); });
renderMoreSet();
$("#q").addEventListener("input", e => { st.q = e.target.value.trim().toLowerCase(); renderList(); });
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("#colPanel").hidden && !$("#delDialog").open) { $("#colPanel").hidden = true; $("#colBtn").setAttribute("aria-expanded", "false"); $("#colBtn").focus(); }
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.id === "secret") { e.preventDefault(); create(); }
  if (e.key === "Enter" && (e.target.id === "label" || e.target.id === "pass")) { e.preventDefault(); create(); }
});
/* Escape is Cancel, except while the delete is on its way. A click on the backdrop does nothing (a native modal dialog never closes on it). */
$("#delDialog").addEventListener("cancel", e => { if (st.deleting) e.preventDefault(); });
$("#delDialog").addEventListener("close", () => { st.delId = null; });
function refreshIfStale() {
  if ($("#app").hidden || document.visibilityState !== "visible") return;
  if (TABS[st.tab].ctl) TABS[st.tab].ctl.refreshIfStale(REFOCUS_MS);
  else if (st.loaded && Date.now() - st.loadedAt > REFOCUS_MS) load();
}
window.addEventListener("focus", refreshIfStale);
document.addEventListener("visibilitychange", refreshIfStale);

/* ---------------- screens ---------------- */
function startApp(me, role) {
  /* app switcher on the LinkLock mark (/switcher.js). A plain click on the mark does nothing. */
  if (window.Switcher) Switcher.init({ current: "linklock", mark: "#app .brand", demo: DEMO,
    isAdmin: () => st.role === "admin", canOpen: k => Switcher.canOpenFrom(st.role, st.meDoc, st.gate)(k) });
  const first = $("#app").hidden;
  st.me = me; st.role = role;
  $("#who").textContent = me.email + (role === "admin" ? " (admin)" : "");
  $("#demoBar").hidden = !DEMO;
  showOnly("#app");
  if (first) { render(); load(); logSession(); showTab(tabFromHash()); }
  else {
    if (!mayOpen(st.tab)) pickTab("links");
    Object.values(TABS).forEach(t => { $(t.tab).hidden = !!t.admin && !isAdmin(); if (t.ctl) t.ctl.roleChanged(); });
  }
}
function refuse(me, role) {
  $("#refusedMsg").textContent = role === "none" ? "This account is paused. Ask an admin." : "LinkLock is not switched on for your account. Ask an admin to turn it on in the Access page.";
  $("#refusedEmail").textContent = me ? me.email : "";
  showOnly("#refused");
}
/* Once per browser session: tells the worker this person signed in (it keeps a sign-in log). */
async function logSession() {
  try { if (sessionStorage.getItem(SESSION_KEY) === st.me.uid) return; } catch (e) {}
  try { await api("POST", "/me/session"); try { sessionStorage.setItem(SESSION_KEY, st.me.uid); } catch (e) {} } catch (e) {}
}
function resetData() {
  st.rows = []; st.loaded = false; st.err = null; st.loadedAt = 0; st.filter = "all"; st.q = ""; $("#q").value = "";
  $("#result").hidden = true; $("#resultUrl").textContent = ""; $("#resultOpts").innerHTML = "";
  Object.values(TABS).forEach(t => { if (t.ctl) t.ctl.reset(); });
  /* a sign-out leaves nothing typed behind for the next person at this screen */
  $("#secret").value = ""; $("#label").value = ""; $("#note").value = ""; $("#pass").value = ""; setPassShown(false); renderMoreSet();
}

/* ---------------- demo ---------------- */
/* Made-up links for ?demo=1 only, kept in this tab. Nothing is sent anywhere. */
const ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const demoId = () => Array.from(crypto.getRandomValues(new Uint8Array(22)), x => ID_CHARS[x % 64]).join("");
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
let demoRows = []; /* the demo admin's own links; My links and Stats both read these */
let demoTeam = []; /* the rest of the made-up team, for Stats > Team */
const demoTemplates = { reveal: null, viewed: null, expired: null };
const demoLog = []; /* what this demo visit did that is not a link: template changes */
/* The made-up links as a made-up log, newest first. The addresses are ones set aside for documentation. */
function demoAudit(q, now) {
  const all = demoLog.slice(), end = { deleted: "link_deleted", locked: "link_locked", expired: "link_expired" };
  const day = {};
  demoRows.concat(demoTeam).forEach((r, i) => {
    const link = { linkId: r.id, label: r.label, owner: r.owner, status: r.status === "active" && r.expiresAt <= now ? "expired" : r.status };
    const office = "203.0.113." + (10 + r.owner.length), outside = "198.51.100." + (1 + i % 250);
    const put = (ts, event, user, ip) => all.push(Object.assign({ ts, event, user, ip, detail: null }, link));
    put(r.createdAt, "link_created", r.owner, office);
    r.viewTimes.forEach(t => put(t, "link_viewed", null, outside));
    if (end[link.status]) put(link.status === "expired" ? r.expiresAt : Math.min(now, r.createdAt + 20 * MIN), end[link.status], link.status === "deleted" ? r.owner : null, link.status === "expired" ? null : link.status === "deleted" ? office : outside);
    const k = r.owner + Math.floor(r.createdAt / DAY);
    if (!day[k]) day[k] = all.push({ ts: r.createdAt - 2 * MIN, event: "login", user: r.owner, ip: office, linkId: null, detail: null, label: null, owner: null, status: null });
  });
  const people = [...new Set(all.map(e => e.user).filter(Boolean))].sort(), find = (q.get("q") || "").toLowerCase(), [bt, bi] = (q.get("before") || ".").split(".").map(Number);
  const hit = all.sort((a, b) => a.ts - b.ts).map((e, i) => Object.assign({ id: i + 1 }, e)).reverse().filter(e => e.ts <= now && e.ts >= now - Number(q.get("days")) * DAY &&
    (!q.get("event") || e.event === q.get("event")) && (!q.get("person") || e.user === q.get("person") || e.owner === q.get("person")) &&
    (!find || [e.label, e.linkId, e.ip, e.user, e.owner].some(v => (v || "").toLowerCase().includes(find))) && (!bi || e.ts < bt || (e.ts === bt && e.id < bi)));
  const entries = hit.slice(0, 200).map(e => Object.assign(e, { ts: Math.round(e.ts) })), last = entries[199];
  return { entries, next: hit.length > 200 ? last.ts + "." + last.id : null, people };
}
const DEMO_ME = "demo.admin@example.com";
/* n made-up links over the past year, more of them recent. The seed is fixed, so the demo looks the same each time. */
function demoHistory(owner, n, seed) {
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const now = Date.now();
  return Array.from({ length: n }, () => {
    const ago = DAY + Math.pow(rnd(), 2.2) * 360 * DAY, ttl = pick([HOUR, DAY, DAY, 7 * DAY]), roll = rnd();
    let status = roll < 0.66 ? "viewed" : roll < 0.86 ? "expired" : roll < 0.95 ? "deleted" : "locked";
    if (status === "expired" && ago < ttl) status = "active";
    const maxViews = rnd() < 0.15 ? 2 + Math.floor(rnd() * 4) : 1, views = status === "viewed" ? maxViews : 0;
    const wait = views ? Math.min(ago * 0.9, 2 * MIN + Math.pow(rnd(), 3) * ttl * 0.9) : null;
    return demoLink(owner, pick([null, "Printer admin page", "Guest Wi-Fi", "New hire laptop login", "Shared mailbox password", "Router login, sample client", "Scanner account"]),
      status, now - ago, ttl, wait, { maxViews, views, hasPass: status === "locked" || rnd() < 0.12 });
  });
}
function demoLink(owner, label, status, createdAt, ttl, viewedAfter, o) {
  const viewTimes = Array.from({ length: o.views }, (_, i) => createdAt + viewedAfter * (i + 1) / o.views);
  return { owner, id: demoId(), label, status, createdAt, expiresAt: createdAt + ttl, viewedAt: o.views ? createdAt + viewedAfter : null, viewTimes,
    maxViews: o.maxViews, views: o.views, hasNote: !!o.hasNote, hasPass: !!o.hasPass };
}
function demoSeed() {
  const now = Date.now();
  /* o: { maxViews, views, hasNote, hasPass }; a viewed link has used all its views */
  const mk = (label, status, ago, ttl, viewedAfter, o = {}) => {
    const maxViews = o.maxViews || 1;
    return demoLink(DEMO_ME, label, status, now - ago, ttl, viewedAfter, Object.assign({}, o, { maxViews, views: o.views != null ? o.views : status === "viewed" ? maxViews : 0 }));
  };
  demoRows = [
    mk("Front desk Wi-Fi for the new hire", "active", 20 * MIN, DAY, null, { hasNote: true }),
    mk(null, "active", 2 * HOUR, 7 * DAY),
    mk("Laptop login, sample client", "active", 5 * MIN, HOUR, null, { hasPass: true }),
    mk("Team shared drive, sample client", "active", 6 * HOUR, 7 * DAY, 4 * HOUR, { maxViews: 5, views: 2, hasNote: true }),
    mk("Conference room display", "active", 30 * MIN, DAY, null, { maxViews: 3 }),
    mk("Printer admin page", "viewed", DAY + 2 * HOUR, DAY, 3 * HOUR),
    mk("Shared mailbox password", "viewed", 3 * DAY, 7 * DAY, DAY, { maxViews: 2, hasPass: true }),
    mk("Payroll portal, sample client", "locked", 2 * DAY, 7 * DAY, null, { hasPass: true }),
    mk("Router login for the back office", "expired", 9 * DAY, 7 * DAY),
    mk(null, "expired", 2 * DAY, 15 * MIN),
    mk("Old VPN account", "deleted", 4 * DAY, 7 * DAY)
  ].concat(demoHistory(DEMO_ME, 45, 7));
  demoTeam = [].concat(demoHistory("demo.alex@example.com", 80, 11), demoHistory("demo.sam@example.com", 34, 23), demoHistory("demo.robin@example.com", 9, 42));
}
async function demoApi(method, path, body) {
  await new Promise(r => setTimeout(r, 350));
  const now = Date.now();
  if (method === "GET" && path === "/my/links") {
    if (QUERY.get("fail") === "1") throw new ApiError(500, "internal", messageFor(500));
    return { links: demoRows.map(r => Object.assign({}, r, { status: r.status === "active" && r.expiresAt <= now ? "expired" : r.status })).sort((a, b) => b.createdAt - a.createdAt) };
  }
  if (method === "GET" && path.startsWith("/stats?")) {
    if (QUERY.get("fail") === "1") throw new ApiError(500, "internal", messageFor(500));
    const q = new URLSearchParams(path.slice(7)), scope = q.get("scope");
    return statsFromRows(scope === "team" ? demoRows.concat(demoTeam) : demoRows, { days: Number(q.get("days")), tz: Number(q.get("tz")), scope, now });
  }
  if (method === "GET" && path.startsWith("/audit?")) {
    if (QUERY.get("fail") === "1") throw new ApiError(500, "internal", messageFor(500));
    return demoAudit(new URLSearchParams(path.slice(7)), now);
  }
  if (path.startsWith("/templates") && QUERY.get("fail") === "1") throw new ApiError(500, "internal", messageFor(500));
  if (method === "GET" && path === "/templates") return { templates: structuredClone(demoTemplates) };
  if (method === "PUT" && path.startsWith("/templates/")) {
    const name = path.split("/").pop();
    demoTemplates[name] = body.title || body.text ? { title: body.title || null, text: body.text || null, updatedAt: now, updatedBy: DEMO_ME } : null;
    demoLog.push({ ts: now, event: demoTemplates[name] ? "template_saved" : "template_reset", user: DEMO_ME, ip: "203.0.113.32", linkId: null, detail: name, label: null, owner: null, status: null });
    return { name, template: structuredClone(demoTemplates[name]) };
  }
  if (method === "POST" && path === "/links") {
    const row = { owner: DEMO_ME, viewTimes: [], id: demoId(), label: body.label ? body.label.replace(/\s+/g, " ").trim().slice(0, MAX_LABEL) || null : null, status: "active", createdAt: now, expiresAt: now + body.ttl * 1000, viewedAt: null,
      maxViews: body.maxViews || 1, views: 0, hasNote: !!body.note, hasPass: !!body.passSalt };
    demoRows.push(row);
    return { id: row.id, expiresAt: row.expiresAt };
  }
  if (method === "DELETE") {
    const r = demoRows.find(x => x.id === decodeURIComponent(path.split("/").pop()));
    if (!r) throw new ApiError(404, "not_found", "");
    const cur = r.status === "active" && r.expiresAt <= now ? "expired" : r.status;
    if (cur !== "active") throw Object.assign(new ApiError(409, "conflict", ""), { body: { error: "conflict", status: cur } });
    r.status = "deleted"; r.hasNote = false; /* the worker drops the message when a link ends */
    return { ok: true, id: r.id, status: "deleted" };
  }
  if (method === "POST" && path === "/me/session") return { email: st.me.email, role: st.role, isAdmin: isAdmin() };
  throw new ApiError(404, "not_found", messageFor(404));
}

/* ---------------- sign-in ---------------- */
if (DEMO) {
  const meDoc = QUERY.get("off") === "1" ? { role: "tech", apps: {} } : { role: "admin" };
  const me = { uid: "demo-admin", email: QUERY.get("off") === "1" ? "demo.tech@example.com" : DEMO_ME };
  st.meDoc = meDoc; st.gate = null;
  demoSeed();
  const go = () => { $("#signinErr").hidden = true; const role = roleOf(meDoc); if (linklockOpen(role, meDoc, null)) startApp(me, role); else { st.role = role; st.me = me; refuse(me, role); } };
  signOutFn = () => { resetData(); showOnly("#signin"); };
  $("#signinBtn").addEventListener("click", go);
  go();
} else {
  showOnly("#signin");
  const [appMod, authMod, fs] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js"), import(SDK + "firebase-firestore.js")]);
  const fbApp = appMod.initializeApp(firebaseConfig);
  const auth = authMod.getAuth(fbApp);
  const db = fs.getFirestore(fbApp);
  signOutFn = () => { try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {} authMod.signOut(auth); };
  $("#signinBtn").addEventListener("click", async () => {
    $("#signinErr").hidden = true;
    try {
      const provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ hd: ALLOWED_DOMAIN, prompt: "select_account" });
      await authMod.signInWithPopup(auth, provider);
    } catch (e) { $("#signinErr").textContent = "Sign-in failed: " + (e.message || e); $("#signinErr").hidden = false; }
  });
  let unsub = null;
  authMod.onAuthStateChanged(auth, async user => {
    if (unsub) { unsub(); unsub = null; }
    resetData();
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
    /* The roster is read, never written: someone missing from it is refused until an admin adds them.
       Both docs are live, so a switch flipped on the Access page applies at once. */
    let gotMe = false, gotGate = false;
    const decide = () => {
      if (!gotMe || !gotGate) return;
      const d = st.meDoc, role = d ? roleOf(d) : "none-yet";
      st.role = role;
      if (!d || !linklockOpen(role, d, st.gate)) { resetData(); refuse(me, role); return; }
      startApp(me, role);
    };
    const u1 = fs.onSnapshot(fs.doc(db, "loadout_users", user.uid), snap => { st.meDoc = snap.exists() ? snap.data() : null; gotMe = true; decide(); },
      err => { console.warn("LinkLock: could not read your access.", err && err.code); refuse(me, "none-yet"); });
    const u2 = fs.onSnapshot(fs.doc(db, "loadout_settings", "gate"), snap => { st.gate = snap.exists() ? snap.data() : null; gotGate = true; decide(); },
      err => { console.warn("LinkLock: could not read the access default; treating it as off.", err && err.code); st.gate = null; gotGate = true; decide(); });
    unsub = () => { u1(); u2(); };
  });
}
console.info("LinkLock staff page " + VERSION);
