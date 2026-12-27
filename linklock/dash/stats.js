// The staff page's Stats view (0.4.0). app.js owns sign-in, the worker calls and the tabs; this draws GET /stats.
import { openTime, pct, axisTicks, labelIndexes, toWeeks } from "./stats-util.js?v=0.6.0";

const RANGE_TEXT = { 30: "30 days", 90: "90 days", 365: "year" };
/* k: key in totals; name: legend text; the colors are the status pills' own inks */
const ENDINGS = [["opened", "Opened"], ["unopened", "Unopened"], ["expired", "Expired"], ["deleted", "Deleted"], ["locked", "Locked"]];
const PEOPLE_COLS = [
  { k: "email", label: "Person", text: true }, { k: "created", label: "Created" }, { k: "opened", label: "Opened" },
  { k: "unopened", label: "Unopened" }, { k: "expired", label: "Expired" }, { k: "locked", label: "Locked" }, { k: "lastCreated", label: "Last link", date: true }
];
const CHART_H = 230, PAD_TOP = 10, PAD_BOTTOM = 28;
const MIN_SLOT = 5; /* px per day below which 90 daily pairs are drawn as weeks instead */

const $ = s => document.querySelector(s);
const num = n => Number(n).toLocaleString();
const links = n => num(n) + (n === 1 ? " link" : " links");
const dateOf = key => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
const fullDay = key => dateOf(key).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

/* d: { api, isAdmin, esc, when, fallbackError } from app.js */
export function createStats(d) {
  const { esc } = d;
  const s = { days: 30, scope: "me", data: null, at: 0, loading: false, err: null, seq: 0, dirty: false, sort: null, shown: false, table: false };
  const scopeNow = () => d.isAdmin() ? s.scope : "me";
  /* is what we hold the answer to what the controls ask for? */
  const matches = () => !!s.data && s.data.days === s.days && s.data.scope === scopeNow();

  async function load() {
    const seq = ++s.seq, scope = scopeNow();
    s.loading = true; s.err = null; render();
    try {
      const out = await d.api("GET", "/stats?days=" + s.days + "&scope=" + scope + "&tz=" + -new Date().getTimezoneOffset());
      if (seq !== s.seq) return;
      if (!out || !out.totals || !Array.isArray(out.series)) throw new Error(d.fallbackError);
      s.data = out; s.at = Date.now(); s.dirty = false;
    } catch (e) {
      if (seq !== s.seq) return;
      if (e.status === 403 && scope === "team") { s.scope = "me"; load(); return; } /* no longer an admin */
      if (e.status === 401 || e.status === 403) { s.loading = false; return; }
      s.err = e.message || d.fallbackError;
    }
    s.loading = false;
    render();
  }

  /* ---------------- drawing ---------------- */
  function render() {
    const fresh = matches(), show = fresh || (s.loading && !!s.data), t = s.data && s.data.totals;
    document.querySelectorAll("#viewStats [data-days]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.days) === s.days)));
    document.querySelectorAll("#viewStats [data-scope]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.scope === scopeNow())));
    $("#stScope").hidden = !d.isAdmin();
    $("#stAsOf").textContent = show ? "As of " + new Date(s.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";

    const m = $("#stMsg");
    m.classList.toggle("bad", !!s.err);
    if (s.loading) m.textContent = fresh ? "Checking for changes..." : "Loading stats for the last " + RANGE_TEXT[s.days] + "...";
    else if (s.err) m.innerHTML = "<span>" + esc(s.err) + (fresh ? " The numbers below are from the last time it worked." : "") + '</span><button type="button" class="btn sm" data-stretry="1">Try again</button>';
    else m.textContent = "";

    $("#stEmpty").hidden = !(show && t.created === 0);
    const full = show && t.created > 0;
    $("#stKpis").hidden = !full; $("#stBody").hidden = !full;
    [$("#stKpis"), $("#stBody")].forEach(x => { x.classList.toggle("dim", s.loading && !fresh); x.setAttribute("aria-busy", String(s.loading && !fresh)); });
    if (!show) return;
    $("#stEmptyMsg").textContent = "No links in this range yet. " + (s.data.scope === "team" ? "Links anyone creates while signed in show up here." : "Links you create while signed in show up here.");
    if (!full) return;
    renderKpis(); renderChartFrame(); drawChart(); renderEndings(); renderOptions(); renderPeople();
  }

  function renderKpis() {
    const { totals: t, openRate, medianMinutesToOpen, expiringSoon, days } = s.data;
    const range = "in the last " + RANGE_TEXT[days];
    const tiles = [
      ["Links created", num(t.created), range, "Links created while signed in, " + range + ". Links made on the public page are not counted."],
      ["Opened", num(t.opened), num(t.viewsTotal) + (t.viewsTotal === 1 ? " view in total" : " views in total"), "Links created " + range + " that were opened at least once. A link opened several times counts once here."],
      ["Open rate", openRate == null ? null : pct(t.opened, t.created - t.unopened), "of links that were opened, expired" + (t.locked ? ", deleted or locked" : " or deleted"), "Opened links, out of the links created " + range + " that are no longer waiting: opened, or expired, deleted or locked before anyone opened them."],
      ["Typical time to open", openTime(medianMinutesToOpen), "half were opened sooner", "The median time from creating a link to its first view, for links created " + range + "."],
      ["Still unopened", num(t.unopened), "can still be opened", "Links created " + range + " that nobody has opened and that have not expired."],
      ["Expiring in 24 h", num(expiringSoon), "unopened, whenever created", "Links that nobody has opened and that expire within the next 24 hours, whatever range is picked.", expiringSoon > 0]
    ];
    $("#stKpis").innerHTML = tiles.map(([label, value, note, tip, warn]) => '<div class="kpi' + (warn ? " warn" : "") + '" title="' + esc(tip) + '"><dt>' + esc(label) + "</dt><dd class=\"val" + (value == null ? " none" : "") + '">' +
      esc(value == null ? "None opened yet" : value) + '</dd><dd class="cap">' + esc(note) + "</dd></div>").join("");
  }

  const weekly = () => s.data.bucket === "week";
  function renderChartFrame() {
    const unit = weekly() ? "Week of" : "Day";
    $("#stTable").innerHTML = '<table class="series"><caption class="sr">Links created and views, by ' + (weekly() ? "week" : "day") + '</caption><thead><tr><th scope="col">' + unit + '</th><th scope="col" class="num">Created</th><th scope="col" class="num">Opened</th></tr></thead><tbody>' +
      s.data.series.slice().reverse().map(p => '<tr><th scope="row">' + esc(fullDay(p.day)) + '</th><td class="num">' + num(p.created) + '</td><td class="num">' + num(p.opened) + "</td></tr>").join("") + "</tbody></table>";
    renderTableToggle();
  }
  function renderTableToggle() {
    const box = $("#stTable"), b = $("#stTableBtn");
    box.classList.toggle("sr", !s.table);
    /* a keyboard can scroll the open table; the hidden one is not a stop */
    if (s.table) box.tabIndex = 0; else box.removeAttribute("tabindex");
    b.textContent = s.table ? "Hide table" : "Show as table"; b.setAttribute("aria-expanded", String(s.table));
  }

  /* The chart is drawn at the box's real width, one unit per pixel, so its text is never scaled down. */
  const chart = { width: 0, points: [], on: -1, slot: 0, left: 0, tops: [] };
  const textWidth = (() => { let ctx; return t => { if (!ctx) { ctx = document.createElement("canvas").getContext("2d"); ctx.font = "12px " + getComputedStyle(document.body).fontFamily; } return Math.ceil(ctx.measureText(t).width) + 2; }; })();
  const pointName = p => (chart.weeks ? "Week of " : "") + fullDay(p.day);

  function drawChart() {
    const box = $("#stPlot"), w = Math.floor(box.clientWidth);
    chart.width = w;
    if (!w || !s.data) return;
    const hadFocus = box.contains(document.activeElement), wasOn = chart.on;
    hideTip();
    const ticks = axisTicks(s.data.series.reduce((m, p) => Math.max(m, p.created, p.opened), 0));
    const roomFor = ts => textWidth(num(ts[ts.length - 1])) + 8;
    let points = s.data.series, t = ticks, left = roomFor(ticks);
    chart.weeks = weekly();
    if (!chart.weeks && (w - left) / points.length < MIN_SLOT) {
      points = toWeeks(points); chart.weeks = true;
      t = axisTicks(points.reduce((m, p) => Math.max(m, p.created, p.opened), 0)); left = roomFor(t);
    }
    $("#stUnit").textContent = chart.weeks ? (weekly() ? "By week, starting Monday." : "Shown by week to fit this screen. The table has every day.") : "By day.";
    const n = points.length, slot = (w - left) / n, base = CHART_H - PAD_BOTTOM, top = t[t.length - 1];
    const y = v => base - v / top * (base - PAD_TOP);
    const gap = slot >= 12 ? 2 : slot >= 8 ? 1 : 0.5, bar = Math.min(24, (slot * 0.72 - gap) / 2);
    const column = (x, v, cls) => {
      if (!v) return "";
      const h = Math.max(2, base - y(v)), r = Math.min(4, bar / 2, h), f = q => q.toFixed(2);
      return '<path class="' + cls + '" d="M' + f(x) + " " + base + "v" + f(-(h - r)) + "q0 " + f(-r) + " " + f(r) + " " + f(-r) + "h" + f(bar - 2 * r) + "q" + f(r) + " 0 " + f(r) + " " + f(r) + "v" + f(h - r) + 'z"/>';
    };
    const name = p => dateOf(p.day).toLocaleDateString(undefined, weekly() ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" });
    const names = points.map(name);
    const labels = labelIndexes(n, slot, names.reduce((m, x) => Math.max(m, textWidth(x)), 0));
    Object.assign(chart, { points, slot, left, tops: points.map(p => y(Math.max(p.created, p.opened))) });
    const on = wasOn >= 0 && wasOn < n ? wasOn : n - 1;
    box.innerHTML = '<svg width="' + w + '" height="' + CHART_H + '" viewBox="0 0 ' + w + " " + CHART_H + '" role="group" aria-label="Links created and views, by ' + (chart.weeks ? "week" : "day") + '. Use the left and right arrow keys to read each bar.">' +
      '<g aria-hidden="true">' + t.map(v => '<line class="' + (v ? "grid" : "axis") + '" x1="' + left + '" x2="' + w + '" y1="' + (Math.round(y(v)) + 0.5) + '" y2="' + (Math.round(y(v)) + 0.5) + '"/><text x="' + (left - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v) + "</text>").join("") +
      labels.map(i => '<text x="' + (left + (i + 0.5) * slot).toFixed(1) + '" y="' + (CHART_H - 8) + '" text-anchor="middle">' + esc(names[i]) + "</text>").join("") + "</g>" +
      points.map((p, i) => {
        const x = left + i * slot, x0 = x + (slot - 2 * bar - gap) / 2;
        return '<g><rect class="hit" data-i="' + i + '" x="' + x.toFixed(2) + '" y="' + PAD_TOP + '" width="' + slot.toFixed(2) + '" height="' + (base - PAD_TOP) + '" role="img" tabindex="' + (i === on ? 0 : -1) + '" aria-label="' +
          esc(pointName(p) + ": " + num(p.created) + " created, " + num(p.opened) + " opened") + '"/>' + column(x0, p.created, "b-created") + column(x0 + bar + gap, p.opened, "b-opened") + "</g>";
      }).join("") + '</svg><div class="tip" id="stTip" aria-hidden="true" hidden></div>';
    chart.on = -1;
    if (hadFocus) focusBar(on);
  }
  function showTip(i) {
    const p = chart.points[i], tip = $("#stTip"); if (!p || !tip) return;
    if (chart.on === i && !tip.hidden) return;
    markBar(i);
    tip.innerHTML = "<b>" + esc(pointName(p)) + '</b><span><i class="k-created"></i><strong>' + num(p.created) + '</strong> created</span><span><i class="k-opened"></i><strong>' + num(p.opened) + "</strong> opened</span>";
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight, mid = chart.left + (i + 0.5) * chart.slot, half = chart.slot / 2 + 6;
    let x = mid - tw / 2, y = chart.tops[i] - th - 8;
    /* no room above a tall bar: sit beside it */
    if (y < 0) { y = 0; x = mid + half + tw <= chart.width ? mid + half : mid - half - tw; }
    tip.style.left = Math.max(0, Math.min(chart.width - tw, x)) + "px"; tip.style.top = y + "px";
  }
  function markBar(i) {
    const old = $("#stPlot .hit.on"); if (old) old.classList.remove("on");
    chart.on = i;
    const el = $('#stPlot .hit[data-i="' + i + '"]'); if (el) el.classList.add("on");
  }
  function hideTip() { const tip = $("#stTip"); if (tip) tip.hidden = true; markBar(-1); }
  function focusBar(i) {
    const el = $('#stPlot .hit[data-i="' + i + '"]'); if (!el) return;
    const old = $('#stPlot .hit[tabindex="0"]'); if (old) old.setAttribute("tabindex", "-1");
    el.setAttribute("tabindex", "0"); el.focus();
  }

  function renderEndings() {
    const t = s.data.totals;
    const text = ([k, name]) => name + " " + num(t[k]) + ", " + pct(t[k], t.created);
    $("#stEndBar").innerHTML = ENDINGS.filter(([k]) => t[k]).map(e => '<span class="seg-' + e[0] + '" style="flex-grow:' + t[e[0]] + '" title="' + esc(text(e)) + '"></span>').join("");
    $("#stEndBar").setAttribute("aria-label", "Of " + links(t.created) + ": " + ENDINGS.map(text).join("; "));
    $("#stEndKey").innerHTML = ENDINGS.map(([k, name]) => '<li><i class="seg-' + k + '"></i>' + name + " <b>" + num(t[k]) + '</b> <span class="muted">' + pct(t[k], t.created) + "</span></li>").join("");
  }

  function renderOptions() {
    const { totals: t, options: o } = s.data;
    const rows = [
      /* the worker erases a message when its link ends, so only links still open can be counted */
      ["Message", o.withNote, o.live, o.live === 1 ? "link that can still be opened" : "links that can still be opened", "No links can be opened right now"],
      ["Passphrase", o.withPass, t.created, t.created === 1 ? "link" : "links", ""],
      ["More than one view", o.multiView, t.created, t.created === 1 ? "link" : "links", ""]
    ];
    $("#stOpts").innerHTML = rows.map(([name, n, whole, noun, none]) => "<li><b>" + name + "</b><span>" + (whole ? num(n) + " of " + num(whole) + " " + noun + ", " + pct(n, whole) : none) +
      '</span><div class="meter" aria-hidden="true"><div style="width:' + (whole ? n / whole * 100 : 0) + '%"></div></div></li>').join("");
  }

  function renderPeople() {
    const people = s.data.people;
    $("#peopleCard").hidden = !people;
    if (!people) { $("#stPeople").innerHTML = ""; return; }
    const cur = s.sort || { k: "created", dir: "desc" }, m = cur.dir === "asc" ? 1 : -1;
    const rows = !s.sort ? people : people.slice().sort((a, b) => (cur.k === "email" ? String(a.email).localeCompare(String(b.email)) : a[cur.k] - b[cur.k]) * m || b.created - a.created);
    const words = c => c.text ? ["A to Z", "Z to A"] : c.date ? ["oldest first", "newest first"] : ["fewest first", "most first"];
    const head = PEOPLE_COLS.map(c => {
      const on = cur.k === c.k, next = !s.sort || !on ? words(c)[0] : s.sort.dir === "asc" ? words(c)[1] : "back to most created first";
      return '<th scope="col"' + (c.text || c.date ? "" : ' class="num"') + (on ? ' aria-sort="' + (cur.dir === "asc" ? "ascending" : "descending") + '"' : "") + '><button type="button" class="sb" data-psort="' + c.k + '" title="Sort by ' + c.label + ", " + next + '">' + c.label +
        '<span class="arr" aria-hidden="true">' + (on ? (cur.dir === "asc" ? "&#9650;" : "&#9660;") : "") + "</span></button></th>";
    }).join("");
    const cell = (c, p) => c.text ? '<td class="lb">' + esc(p.email || "Unknown") + "</td>" : '<td class="' + (c.date ? "dt" : "num") + '" data-l="' + c.label + '">' + (c.date ? d.when(p.lastCreated) : num(p[c.k])) + "</td>";
    $("#stPeople").innerHTML = '<table class="tbl"><caption class="sr">Links by person, ' + rows.length + " shown</caption><thead><tr>" + head + "</tr></thead><tbody>" + rows.map(p => "<tr>" + PEOPLE_COLS.map(c => cell(c, p)).join("") + "</tr>").join("") + "</tbody></table>";
    const now = s.sort ? s.sort.k + "|" + s.sort.dir : "";
    $("#stPeopleSort").innerHTML = [["", "Most created first (default)"]].concat(...PEOPLE_COLS.map(c => ["asc", "desc"].map((dir, i) => [c.k + "|" + dir, c.label + ", " + words(c)[i]])))
      .map(([v, l]) => '<option value="' + v + '"' + (v === now ? " selected" : "") + ">" + l + "</option>").join("");
  }

  /* ---------------- events ---------------- */
  const view = $("#viewStats"), plot = $("#stPlot");
  view.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.days) { const n = Number(b.dataset.days); if (n !== s.days) { s.days = n; load(); } return; }
    if (b.dataset.scope) { if (b.dataset.scope !== scopeNow()) { s.scope = b.dataset.scope; load(); } return; }
    if (b.id === "stRefresh") { load(); return; }
    if (b.dataset.stretry) { $("#stRefresh").focus(); load(); return; }
    if (b.id === "stTableBtn") { s.table = !s.table; renderTableToggle(); return; }
    if (b.dataset.psort) {
      const k = b.dataset.psort, c = s.sort;
      s.sort = !c || c.k !== k ? { k, dir: "asc" } : c.dir === "asc" ? { k, dir: "desc" } : null;
      renderPeople();
      const again = $('[data-psort="' + k + '"]'); if (again) again.focus();
    }
  });
  $("#stPeopleSort").addEventListener("change", e => { const [k, dir] = e.target.value.split("|"); s.sort = k ? { k, dir } : null; renderPeople(); });
  const barAt = e => { const el = e.target.closest && e.target.closest(".hit"); return el ? Number(el.dataset.i) : -1; };
  plot.addEventListener("pointermove", e => { const i = barAt(e); if (i >= 0) showTip(i); });
  plot.addEventListener("pointerdown", e => { const i = barAt(e); if (i >= 0) showTip(i); });
  plot.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hideTip(); });
  plot.addEventListener("focusin", e => { const i = barAt(e); if (i >= 0) showTip(i); });
  plot.addEventListener("focusout", hideTip);
  plot.addEventListener("keydown", e => {
    const i = barAt(e), n = chart.points.length; if (i < 0) return;
    if (e.key === "Escape") { hideTip(); return; }
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    focusBar(Math.max(0, Math.min(n - 1, to)));
  });
  new ResizeObserver(() => { const w = Math.floor(plot.clientWidth); if (w && w !== chart.width && s.data) drawChart(); }).observe(plot);

  /* ---------------- for app.js ---------------- */
  const stale = ms => !matches() || s.dirty || Date.now() - s.at > ms;
  return {
    show(ms) { s.shown = true; if (!s.loading && stale(ms)) load(); else render(); },
    hide() { s.shown = false; },
    refreshIfStale(ms) { if (s.shown && !s.loading && !s.err && stale(ms)) load(); },
    markDirty() { s.dirty = true; },
    /* the role can change while the page is open; a demoted admin drops back to their own numbers */
    roleChanged() {
      const was = s.scope;
      if (!d.isAdmin()) s.scope = "me";
      if (s.shown) { if (was !== s.scope) load(); else render(); }
    },
    reset() {
      s.seq++; Object.assign(s, { days: 30, scope: "me", data: null, at: 0, loading: false, err: null, dirty: false, sort: null, shown: false, table: false });
      ["#stKpis", "#stPlot", "#stTable", "#stEndBar", "#stEndKey", "#stOpts", "#stPeople"].forEach(x => { $(x).innerHTML = ""; });
      $("#stEndBar").removeAttribute("aria-label"); chart.on = -1; chart.width = 0; chart.points = [];
      render();
    }
  };
}
