// The staff page's Audit log view (0.6.0), admins only: who signed in, and what was made, opened, deleted or changed.
// app.js owns sign-in, the worker calls and the tabs; this draws GET /audit, one page of entries at a time.

/* what: the text in the list; who: shown when nobody was signed in */
const EVENTS = {
  login: { what: "Signed in" },
  link_created: { what: "Created a link" },
  link_viewed: { what: "Link opened", who: "Recipient" },
  link_locked: { what: "Link locked", who: "Recipient", tip: "Five wrong passphrases. The password was erased." },
  link_deleted: { what: "Deleted a link" },
  link_expired: { what: "Link expired", who: "Automatic" },
  template_saved: { what: "Changed a template" },
  template_reset: { what: "Put a template back to built-in" }
};
const TEMPLATE_NAMES = { reveal: "Before the reveal", viewed: "Already opened", expired: "Expired" };
const COLS_KEY = "linklock.audit.cols.v1";
const DEF_COLS = { who: true, about: true, id: false, ip: true };

const $ = s => document.querySelector(s);
const what = e => (EVENTS[e.event] || { what: e.event }).what;
const who = e => e.user || (EVENTS[e.event] || {}).who || "";
const about = e => e.linkId ? e.label || "No label" : e.detail ? TEMPLATE_NAMES[e.detail] || e.detail : "";
/* k: column key; hide: may be hidden in the Columns panel; val: what it sorts by */
const COLUMNS = [
  { k: "when", label: "When", val: e => e.ts, words: ["oldest first", "newest first"] },
  { k: "what", label: "What happened", val: what },
  { k: "who", label: "Who", hide: true, val: who },
  { k: "about", label: "Link or page", hide: true, val: about },
  { k: "id", label: "Link ID", hide: true, val: e => e.linkId || "" },
  { k: "ip", label: "IP address", hide: true, val: e => e.ip || "" }
];
const wordsOf = c => c.words || ["A to Z", "Z to A"];

/* d: { api, esc, when, fallbackError, notAdmin } from app.js */
export function createAudit(d) {
  const { esc } = d;
  const START = () => ({ days: 30, event: "", person: "", q: "", rows: null, next: null, people: [], pages: 0, loading: false, more: false, err: null, seq: 0, at: 0, sort: null, shown: false });
  const s = START();
  let cols = Object.assign({}, DEF_COLS);
  try { const c = JSON.parse(localStorage.getItem(COLS_KEY) || "null"); if (c && typeof c === "object") cols = Object.assign({}, DEF_COLS, c); } catch (e) {}
  const saveCols = () => { try { localStorage.setItem(COLS_KEY, JSON.stringify(cols)); } catch (e) {} };
  const shownCols = () => COLUMNS.filter(c => !c.hide || cols[c.k] !== false);

  /* more: add the next page under what is there; otherwise start again from the newest */
  async function load(more) {
    const seq = ++s.seq;
    s.loading = true; s.more = !!more; s.err = null; render();
    const q = new URLSearchParams({ days: s.days });
    if (s.event) q.set("event", s.event);
    if (s.person) q.set("person", s.person);
    if (s.q) q.set("q", s.q);
    if (more && s.next) q.set("before", s.next);
    try {
      const out = await d.api("GET", "/audit?" + q);
      if (seq !== s.seq) return;
      if (!out || !Array.isArray(out.entries)) throw new Error(d.fallbackError);
      s.rows = more ? s.rows.concat(out.entries) : out.entries;
      s.pages = more ? s.pages + 1 : 1;
      s.next = out.next; s.people = out.people || []; s.at = Date.now();
    } catch (e) {
      if (seq !== s.seq) return;
      if (e.code === "admin_only") { s.loading = false; d.notAdmin(); return; }
      if (e.status === 401 || e.status === 403) { s.loading = false; return; }
      s.err = e.message || d.fallbackError;
    }
    s.loading = false; render();
  }

  /* ---------------- drawing ---------------- */
  const none = '<span class="muted">None</span>';
  function cell(c, e) {
    const L = ' data-l="' + esc(c.label) + '"';
    if (c.k === "when") return '<td class="dt"' + L + ">" + d.when(e.ts) + "</td>";
    if (c.k === "what") { const tip = (EVENTS[e.event] || {}).tip; return '<td class="ev"' + (tip ? ' title="' + esc(tip) + '"' : "") + ">" + esc(what(e)) + "</td>"; }
    if (c.k === "who") return '<td class="kv"' + L + ">" + (e.user ? esc(e.user) : who(e) ? '<span class="muted">' + esc(who(e)) + "</span>" : none) + "</td>";
    if (c.k === "about") {
      const mine = !e.owner || e.owner === e.user;
      return '<td class="kv"' + L + ">" + (!about(e) ? none : e.linkId && !e.label ? '<span class="muted">No label</span>' : esc(about(e))) + (mine ? "" : '<span class="by">Link by ' + esc(e.owner) + "</span>") + "</td>";
    }
    const v = c.k === "id" ? e.linkId : e.ip;
    return '<td class="' + (c.k === "id" ? "id" : "kv ip") + '"' + L + ">" + (v ? esc(v) : none) + "</td>";
  }
  function render() {
    document.querySelectorAll("#viewAudit [data-adays]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.adays) === s.days)));
    const m = $("#auMsg"), filtered = !!(s.event || s.person || s.q);
    m.classList.toggle("bad", !!s.err && !s.loading);
    if (s.loading) m.textContent = s.more ? "Loading older entries..." : s.rows ? "Checking for changes..." : "Loading the log...";
    else if (s.err) m.innerHTML = "<span>" + esc(s.err) + (s.rows ? " The entries below are from the last time it worked." : "") + '</span><button type="button" class="btn sm" data-auretry="1">Try again</button>';
    else if (s.rows && s.rows.length) m.textContent = (s.next ? "The latest " : "") + s.rows.length.toLocaleString() + (s.rows.length === 1 ? " entry" : " entries") + (s.next ? ". There are older ones." : ".") + (s.sort && s.next ? " Sorted among the ones shown." : "");
    else m.textContent = "";

    const opt = (v, l, on) => '<option value="' + esc(v) + '"' + (on ? " selected" : "") + ">" + esc(l) + "</option>";
    $("#auEvent").innerHTML = opt("", "Everything", !s.event) + Object.keys(EVENTS).map(k => opt(k, EVENTS[k].what, s.event === k)).join("");
    const people = s.person && !s.people.includes(s.person) ? s.people.concat(s.person) : s.people;
    $("#auPerson").innerHTML = opt("", "Everyone", !s.person) + people.map(p => opt(p, p, s.person === p)).join("");
    $("#auSort").innerHTML = opt("", "Newest first (default)", !s.sort) + shownCols().map(c => ["asc", "desc"].map((dir, i) => opt(c.k + "|" + dir, c.label + ", " + wordsOf(c)[i], !!s.sort && s.sort.k === c.k && s.sort.dir === dir)).join("")).join("");
    $("#auOlder").hidden = !s.next; $("#auOlder").disabled = s.loading;

    const box = $("#auList");
    box.classList.toggle("dim", s.loading && !s.more && !!s.rows);
    if (!s.rows) { box.innerHTML = ""; return; }
    if (!s.rows.length) {
      box.innerHTML = '<div class="empty"><p>' + (filtered ? "Nothing in this range matches." : "Nothing was logged in this range.") + "</p>" + (filtered ? '<button type="button" class="btn sm" data-auclear="1">Clear the filters</button>' : "") + "</div>";
      return;
    }
    const cs = shownCols(), cur = s.sort || { k: "when", dir: "desc" }, by = COLUMNS.find(c => c.k === cur.k), f = cur.dir === "asc" ? 1 : -1;
    /* a stable sort over newest-first rows; blanks last either way */
    const rows = !s.sort ? s.rows : s.rows.slice().sort((a, b) => {
      const x = by.val(a), y = by.val(b);
      if (x === "" || y === "") return x === y ? 0 : x === "" ? 1 : -1;
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * f;
    });
    const head = cs.map(c => {
      const on = cur.k === c.k, next = !s.sort || !on ? wordsOf(c)[0] : cur.dir === "asc" ? wordsOf(c)[1] : "back to newest first";
      return '<th scope="col"' + (on ? ' aria-sort="' + (cur.dir === "asc" ? "ascending" : "descending") + '"' : "") + '><button type="button" class="sb" data-asort="' + c.k + '" title="Sort by ' + esc(c.label) + ", " + next + '">' + esc(c.label) +
        '<span class="arr" aria-hidden="true">' + (on ? (cur.dir === "asc" ? "&#9650;" : "&#9660;") : "") + "</span></button></th>";
    }).join("");
    box.innerHTML = '<table class="tbl"><caption class="sr">Audit log, ' + rows.length + " shown</caption><thead><tr>" + head + "</tr></thead><tbody>" + rows.map(e => "<tr>" + cs.map(c => cell(c, e)).join("") + "</tr>").join("") + "</tbody></table>";
  }
  function renderCols() {
    $("#auCols").innerHTML = COLUMNS.filter(c => c.hide).map(c => '<label class="chk"><input type="checkbox" data-acol="' + c.k + '"' + (cols[c.k] !== false ? " checked" : "") + "> " + esc(c.label) + "</label>").join("") +
      '<button type="button" class="btn sm" data-acolreset="1" title="Shows the default columns again">Reset columns</button>';
  }
  function colsChanged() { saveCols(); if (s.sort && !shownCols().some(c => c.k === s.sort.k)) s.sort = null; render(); }

  /* ---------------- events ---------------- */
  const view = $("#viewAudit");
  let typing = 0;
  view.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.adays) { const n = Number(b.dataset.adays); if (n !== s.days) { s.days = n; load(); } return; }
    if (b.dataset.auretry) { $("#auRefresh").focus(); load(); return; }
    if (b.id === "auRefresh") { load(); return; }
    if (b.id === "auOlder") { load(true); return; }
    if (b.dataset.auclear) { s.event = ""; s.person = ""; s.q = ""; $("#auQ").value = ""; $("#auQ").focus(); load(); return; }
    if (b.id === "auColBtn") { const p = $("#auCols"), open = p.hidden; renderCols(); p.hidden = !open; b.setAttribute("aria-expanded", String(open)); if (open) p.querySelector("input").focus(); return; }
    if (b.dataset.acolreset) { cols = Object.assign({}, DEF_COLS); renderCols(); colsChanged(); return; }
    if (b.dataset.asort) {
      const k = b.dataset.asort, c = s.sort;
      s.sort = !c || c.k !== k ? { k, dir: "asc" } : c.dir === "asc" ? { k, dir: "desc" } : null;
      render();
      const again = $('[data-asort="' + k + '"]'); if (again) again.focus();
    }
  });
  view.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset.acol) { cols[t.dataset.acol] = t.checked; colsChanged(); return; }
    if (t.id === "auEvent") { s.event = t.value; load(); }
    if (t.id === "auPerson") { s.person = t.value; load(); }
    if (t.id === "auSort") { const [k, dir] = t.value.split("|"); s.sort = k ? { k, dir } : null; render(); }
  });
  $("#auQ").addEventListener("input", e => {
    clearTimeout(typing);
    typing = setTimeout(() => { const q = e.target.value.trim(); if (q !== s.q) { s.q = q; load(); } }, 350);
  });
  view.addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("#auCols").hidden) { $("#auCols").hidden = true; $("#auColBtn").setAttribute("aria-expanded", "false"); $("#auColBtn").focus(); }
  });

  /* ---------------- for app.js ---------------- */
  /* older pages someone has loaded are left alone; only a first page refreshes by itself */
  const stale = ms => !s.rows || (s.pages === 1 && Date.now() - s.at > ms);
  return {
    show(ms) { s.shown = true; if (!s.loading && stale(ms)) load(); else render(); },
    hide() { s.shown = false; },
    refreshIfStale(ms) { if (s.shown && !s.loading && !s.err && stale(ms)) load(); },
    roleChanged() {},
    reset() {
      clearTimeout(typing);
      Object.assign(s, START(), { seq: s.seq + 1 });
      $("#auQ").value = ""; $("#auCols").hidden = true; $("#auColBtn").setAttribute("aria-expanded", "false"); render();
    }
  };
}
