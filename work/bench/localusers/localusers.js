// Local Users page code (0.1.0). The form and the PowerShell template arrive from the database after
// sign-in (../gate.js); init() wires them up and returns a function that undoes it. What is typed here
// is never stored or sent: the script is put together in this tab and saved from it.
import { start } from "../gate.js?v=0.4.0";
import { buildScript, checkRows, fileText, makePassword, parsePaste } from "./build.js?v=0.1.0";

const VERSION = "0.1.0", FILE = "Create-LocalUsers.ps1";

function init(root) {
  const $ = s => root.querySelector(s);
  const body = $("#lu-rows"), rowTpl = $("#lu-row"), template = $("#lu-script").content.textContent.trim() + "\n";
  const out = $("#lu-out"), status = $("#lu-status"), desc = $("#lu-desc"), show = $("#lu-show");
  const timers = new Set();
  let n = 0, strict = false;

  const trs = () => [...body.children];
  const f = (tr, k) => tr.querySelector('[data-f="' + k + '"]');
  const read = tr => ({ name: f(tr, "name").value, password: f(tr, "password").value, kind: f(tr, "kind").value,
                        neverExpires: f(tr, "neverExpires").checked, cannotChange: f(tr, "cannotChange").checked });
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  function addRow(v, after) {
    const tr = rowTpl.content.firstElementChild.cloneNode(true);
    n++;
    tr.querySelectorAll("[data-note]").forEach(p => {
      p.id = "lu-" + p.dataset.note + "-note-" + n;
      f(tr, p.dataset.note).setAttribute("aria-describedby", p.id);
    });
    if (v) { f(tr, "name").value = v.name; f(tr, "password").value = v.password; }
    f(tr, "password").type = show.checked ? "text" : "password";
    if (after) after.after(tr); else body.append(tr);
    return tr;
  }

  /* A row is marked wrong only once it has been left, or once someone tried to use the script. */
  function note(tr, k, problem, warning) {
    const p = tr.querySelector('[data-note="' + k + '"]'), shown = !!problem && (strict || tr.dataset.left === "1");
    p.textContent = shown ? problem : warning;
    p.classList.toggle("bad", shown);
    f(tr, k).setAttribute("aria-invalid", String(shown));
  }
  function state() {
    const list = trs(), rows = list.map(read), checks = checkRows(rows);
    const isBad = c => !!(c.name || c.password);
    return {
      list, checks,
      used: rows.filter((r, i) => !checks[i].blank),
      good: rows.filter((r, i) => !checks[i].blank && !isBad(checks[i])),
      firstBad: checks.findIndex(isBad),
      wrong: checks.filter(isBad).length
    };
  }
  function script(rows, mask) {
    return buildScript(template, rows, {
      description: desc.value.trim(), update: $("#lu-existing").value === "update", deleteFile: $("#lu-delete").checked,
      made: new Date().toLocaleDateString("en-CA"), version: VERSION, mask
    });
  }
  function render() {
    const s = state();
    s.list.forEach((tr, i) => {
      const c = s.checks[i];
      note(tr, "name", c.name, "");
      note(tr, "password", c.password, c.warning);
      tr.querySelector('[data-act="remove"]').disabled = s.list.length === 1 && c.blank;
    });
    const count = s.good.length, admins = s.good.filter(r => r.kind === "Administrators").length;
    out.textContent = count ? script(s.good, !show.checked) : "The script appears here once a username and a password are filled in.";
    out.classList.toggle("empty", !count);
    const text = !s.used.length ? "No accounts yet."
      : count + (count === 1 ? " account" : " accounts") + " ready" +
        (admins ? ", " + admins + (admins === 1 ? " is an administrator" : " are administrators") : "") + "." +
        (s.wrong ? " " + s.wrong + (s.wrong === 1 ? " still needs" : " still need") + " attention." : "");
    if (status.textContent !== text) status.textContent = text;
  }

  function say(text, bad) {
    const m = $("#lu-msg");
    m.textContent = text;
    m.classList.toggle("bad", !!bad);
  }
  /* the rows to use, or null after pointing at the first thing to fix */
  function ready() {
    strict = true;
    render();
    const s = state();
    if (s.used.length && !s.wrong) return s.used;
    const i = Math.max(s.firstBad, 0), c = s.checks[i];
    f(s.list[i], c.name || c.blank ? "name" : "password").focus();
    say(!s.used.length ? "Add at least one account first."
      : s.wrong === 1 ? "Fix the marked account first." : "Fix the marked accounts first.", true);
    return null;
  }
  async function copy(btn, text, done) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { say("The browser blocked copying. Click the page once, then try again.", true); return; }
    const was = btn.dataset.label || (btn.dataset.label = btn.textContent);
    btn.textContent = "Copied";
    btn.classList.add("copied");
    later(() => { btn.textContent = was; btn.classList.remove("copied"); }, 1600);
    say(done || "");
  }
  function reveal() {
    trs().forEach(tr => { f(tr, "password").type = show.checked ? "text" : "password"; });
  }

  const acts = {
    add() { f(addRow(), "name").focus(); render(); },
    remove(btn) {
      const tr = btn.closest("tr"), next = tr.nextElementSibling || tr.previousElementSibling;
      tr.remove();
      f(next || addRow(), "name").focus();
      render();
    },
    generate(btn) {
      const tr = btn.closest("tr");
      f(tr, "password").value = makePassword(f(tr, "name").value);
      show.checked = true;
      reveal();
      render();
    },
    fill() {
      const blank = trs().filter(tr => f(tr, "name").value.trim() && !f(tr, "password").value);
      blank.forEach(tr => { f(tr, "password").value = makePassword(f(tr, "name").value); });
      render();
      say(blank.length ? "Made " + blank.length + (blank.length === 1 ? " password." : " passwords.") : "No named account is missing a password.");
    },
    download() {
      const rows = ready();
      if (!rows) return;
      const url = URL.createObjectURL(new Blob([fileText(script(rows))], { type: "text/plain;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say("Saved " + FILE + ". It holds the passwords in plain text, so delete it when you are done.");
    },
    copyScript(btn) {
      const rows = ready();
      if (rows) copy(btn, script(rows).replace(/\n/g, "\r\n"), "Copied, passwords included. Paste it into PowerShell opened as administrator.");
    },
    copyList(btn) {
      const rows = ready();
      if (rows) copy(btn, rows.map(r => r.name.trim() + "\t" + r.password).join("\r\n"), "Copied usernames and passwords. Save them in the password manager.");
    },
    copyCommand(btn) { copy(btn, $("#lu-command").textContent); }
  };

  const onClick = e => {
    const b = e.target.closest("[data-act]");
    if (!b || !acts[b.dataset.act]) return;
    say("");
    acts[b.dataset.act](b);
  };
  const onInput = e => { if (e.target === show) reveal(); render(); };
  const onOut = e => {
    const tr = e.target.closest("#lu-rows tr");
    if (!tr || !tr.isConnected || tr.contains(e.relatedTarget)) return;
    tr.dataset.left = "1";
    render();
  };
  /* several lines pasted into a username box become several accounts */
  const onPaste = e => {
    if (!e.target.matches('[data-f="name"]')) return;
    const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
    if (!/[\n\t]/.test(text.trim())) return;
    const got = parsePaste(text);
    if (!got.length) return;
    e.preventDefault();
    let tr = e.target.closest("tr");
    f(tr, "name").value = got[0].name;
    if (got[0].password) f(tr, "password").value = got[0].password;
    got.slice(1).forEach(v => { tr = addRow(v, tr); });
    render();
    say("Filled in " + got.length + (got.length === 1 ? " account." : " accounts.") +
      (got.some(v => !v.password) ? " Fill blank passwords makes one for each account without." : ""));
  };
  const on = [["click", onClick], ["input", onInput], ["focusout", onOut], ["paste", onPaste]];
  on.forEach(([t, h]) => root.addEventListener(t, h));

  desc.value = "Created " + new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  addRow();
  render();

  return () => {
    on.forEach(([t, h]) => root.removeEventListener(t, h));
    timers.forEach(clearTimeout);
  };
}

start({ app: "localusers", docId: document.body.getAttribute("data-doc"), init });
