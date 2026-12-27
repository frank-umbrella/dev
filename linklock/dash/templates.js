// The staff page's Templates view (0.5.0), admins only: the title and text of the three pages a recipient can land on.
// app.js owns sign-in, the worker calls and the tabs. A box left empty, or holding the built-in wording, is sent as
// empty, so that part keeps following the built-in wording in ../wording.js.
import { TEMPLATE_PAGES, MAX_TITLE, MAX_TEXT } from "../wording.js?v=0.5.0";

const PAGES = {
  reveal: { tab: "Before the reveal", hint: "The first thing a recipient sees. It is also used for links that open more than once, so avoid calling the password one-time here." },
  viewed: { tab: "Already opened", hint: "Shown when the link was used up. The warning under your text always stays, because it is how a stolen link gets noticed." },
  expired: { tab: "Expired", hint: "Shown when nobody opened the link in time. Tell people how to ask for a new one." }
};
const NAMES = Object.keys(PAGES);
const $ = s => document.querySelector(s);
const tidy = s => s.replace(/\r\n?/g, "\n").trim();

/* d: { api, esc, when, toast, fallbackError, notAdmin } from app.js */
export function createTemplates(d) {
  const { esc } = d;
  const s = { name: "reveal", saved: null, drafts: {}, loading: false, saving: false, err: null, at: 0 };
  const builtIn = n => TEMPLATE_PAGES[n];
  /* what the boxes hold when nothing is being edited */
  const stored = n => { const t = s.saved && s.saved[n]; return { title: (t && t.title) || builtIn(n).title, text: (t && t.text) || builtIn(n).text }; };
  /* what gets sent: "" for a part that is empty or just the built-in wording */
  const custom = (n, f) => { const v = tidy(s.drafts[n][f]); return v === builtIn(n)[f] ? "" : v; };
  const dirty = n => { const t = (s.saved && s.saved[n]) || {}; return !!s.drafts[n] && (custom(n, "title") !== (t.title || "") || custom(n, "text") !== (t.text || "")); };
  const anyDirty = () => !!s.saved && NAMES.some(dirty);

  async function load() {
    if (s.loading) return;
    s.loading = true; s.err = null; render();
    try {
      const out = await d.api("GET", "/templates");
      if (!out || !out.templates) throw new Error(d.fallbackError);
      const keep = s.saved ? NAMES.filter(dirty) : [];
      s.saved = out.templates; s.at = Date.now();
      NAMES.forEach(n => { if (!keep.includes(n)) s.drafts[n] = stored(n); });
      fill();
    } catch (e) {
      if (e.code === "admin_only") { s.loading = false; d.notAdmin(); return; }
      if (e.status === 401 || e.status === 403) { s.loading = false; return; }
      s.err = e.message || d.fallbackError;
    }
    s.loading = false; render();
  }

  async function save() {
    const n = s.name;
    if (s.saving || !dirty(n)) return;
    const title = custom(n, "title"), text = custom(n, "text");
    if (title.length > MAX_TITLE) { saveError("The title is too long (" + MAX_TITLE + " characters at most)."); $("#tpTitle").focus(); return; }
    if (text.length > MAX_TEXT) { saveError("The text is too long (" + MAX_TEXT + " characters at most)."); $("#tpText").focus(); return; }
    s.saving = true; saveError(""); render();
    try {
      const out = await d.api("PUT", "/templates/" + n, { title, text });
      s.saved[n] = out.template; s.drafts[n] = stored(n);
      if (s.name === n) fill();
      d.toast(out.template ? "Saved. Recipients see it from now on." : "Saved. Recipients see the built-in wording again.");
    } catch (e) {
      if (e.code === "admin_only") { s.saving = false; d.notAdmin(); return; }
      if (e.status !== 401 && e.status !== 403) saveError(e.message || d.fallbackError);
    }
    s.saving = false; render();
  }

  /* ---------------- drawing ---------------- */
  function saveError(m) { const e = $("#tpErr"); e.textContent = m; e.hidden = !m; }
  /* puts the draft in the boxes; render() never touches them, so typing is not disturbed */
  function fill() { const v = s.drafts[s.name]; $("#tpTitle").value = v.title; $("#tpText").value = v.text; }
  function render() {
    const m = $("#tpMsg"), n = s.name;
    m.classList.toggle("bad", !!s.err);
    if (s.loading && !s.saved) m.textContent = "Loading the templates...";
    else if (s.err) m.innerHTML = "<span>" + esc(s.err) + '</span><button type="button" class="btn sm" data-tpretry="1">Try again</button>';
    else m.textContent = "";
    $("#tpBody").hidden = !s.saved;
    $("#tpPages").innerHTML = NAMES.map(k => '<button type="button" data-tp="' + k + '" aria-pressed="' + (k === n) + '">' + esc(PAGES[k].tab) + (s.saved && dirty(k) ? '<span class="sr"> (not saved)</span><span aria-hidden="true"> *</span>' : "") + "</button>").join("");
    if (!s.saved) return;
    const t = s.saved[n], changed = dirty(n), v = s.drafts[n];
    $("#tpHint").textContent = PAGES[n].hint;
    $("#tpTitleL").textContent = builtIn(n).title ? "Title" : "Title (optional)";
    $("#tpCount").textContent = v.text.length + " / " + MAX_TEXT;
    $("#tpState").innerHTML = changed ? "Not saved yet." : t ? "Changed " + d.when(t.updatedAt) + " by " + esc(t.updatedBy) + "." : "This is the built-in wording.";
    $("#tpSave").disabled = s.saving || !changed;
    $("#tpSave").textContent = s.saving ? "Saving..." : "Save";
    $("#tpReset").disabled = s.saving || (!custom(n, "title") && !custom(n, "text"));
    preview(n, custom(n, "title") || builtIn(n).title, custom(n, "text"));
  }
  /* the same parts, in the same order, as the recipient page draws */
  function preview(n, title, text) {
    const b = builtIn(n), h = title ? "<h4>" + esc(title) + "</h4>" : "";
    $("#tpPreview").innerHTML = n === "reveal"
      ? h + '<p class="pv-text soft">' + esc(text || b.text) + "</p>" + (text ? '<p class="pv-text soft">' + esc(b.always) + "</p>" : "") + '<span class="pv-btn">Reveal one-time password</span>'
      : h + '<p class="pv-text bad">' + esc(text ? text + (b.always ? "\n\n" + b.always : "") : b.text + (b.always ? " " + b.always : "")) + "</p>";
  }

  /* ---------------- events ---------------- */
  const view = $("#viewTemplates");
  view.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.tp) { s.name = b.dataset.tp; saveError(""); if (s.saved) fill(); render(); view.querySelector('[data-tp="' + s.name + '"]').focus(); return; }
    if (b.dataset.tpretry) { load(); return; }
    if (b.id === "tpSave") { save(); return; }
    if (b.id === "tpReset") { s.drafts[s.name] = { title: builtIn(s.name).title, text: builtIn(s.name).text }; saveError(""); fill(); render(); $("#tpText").focus(); }
  });
  [["#tpTitle", "title"], ["#tpText", "text"]].forEach(([sel, f]) => $(sel).addEventListener("input", e => { s.drafts[s.name][f] = e.target.value; saveError(""); render(); }));
  $("#tpText").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } });
  $("#tpTitle").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); save(); } });
  window.addEventListener("beforeunload", e => { if (anyDirty()) e.preventDefault(); });

  /* ---------------- for app.js ---------------- */
  return {
    show(ms) { if (!s.loading && (!s.saved || Date.now() - s.at > ms)) load(); else render(); },
    hide() {},
    refreshIfStale() {},
    roleChanged() {},
    reset() {
      Object.assign(s, { name: "reveal", saved: null, drafts: {}, loading: false, saving: false, err: null, at: 0 });
      $("#tpTitle").value = ""; $("#tpText").value = ""; $("#tpPreview").innerHTML = ""; $("#tpState").textContent = ""; saveError(""); render();
    }
  };
}
