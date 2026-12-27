// Import a client from an Excel file: the page part (CRM 0.9.0, plan step 4c). Admins only.
// xlsx.js reads the file, import.js works out what is what, this file shows the review and saves.
//
// Passwords: the only copy is `vault` below, a Map in memory. A value leaves it in exactly one way,
// send(), to crm-worker /secrets/set after its row is saved. It is never drawn, logged, put in an
// error or kept on `st`. drop() empties it on cancel, on leaving, on losing access and at the end.

export function createImporter(app) {
  const { $, esc, st, SECTIONS, plainCols, cleanV, isDay, readXlsx, matchWorkbook, cellRef, LIMITS } = app;
  let I = null;                 /* the import on screen, or null */
  const vault = new Map();      /* "<row id>|<column>" -> password */
  let drawn = "";

  const SECS = Object.keys(SECTIONS).filter(k => k !== "profile");
  const PAGE_ROWS = 60, PAGE_CELLS = 300;
  const key = t => String(t || "").trim().replace(/\s+/g, " ").toLowerCase();
  const plural = (n, one, many) => n.toLocaleString("en-US") + " " + (n === 1 ? one : many || one + "s");
  const colName = (sec, k) => (SECTIONS[sec].cols.find(c => c[0] === k) || [k, k])[1];
  const fullName = it => it.sec === "profile" ? "Client profile" : [it.v.name, it.sec === "contacts" ? it.v.last : ""].filter(Boolean).join(" ").trim() || "No name";
  const allowed = () => app.isAdmin() && !app.preview() && !app.readOnly();

  /* ---------------- what is there, what will be saved ---------------- */
  const data = () => st.data && st.data.client === I.target ? st.data : null;
  const ready = () => I.mode === "new" || (data() && data().loaded && !data().err);
  const liveProfile = () => I.mode === "old" && data() ? data().rows.get(app.profileId(I.target)) || null : null;
  /* names already saved for this client, without the rows this import saved itself */
  function savedNames() {
    const out = new Set(), d = I.mode === "old" && data(); if (!d) return out;
    const mine = new Set(I.items.map(it => it.id));
    d.names.forEach((n, id) => {
      if (mine.has(id) || n.section === "profile") return;
      const row = d.rows.get(id), v = row ? row.v || {} : { name: n.name };
      out.add(n.section + "|" + key(n.section === "contacts" ? (v.name || "") + " " + (v.last || "") : v.name));
    });
    return out;
  }
  const isThere = (it, names) => names.has(it.sec + "|" + key(it.sec === "contacts" ? (it.v.name || "") + " " + (it.v.last || "") : it.v.name));
  const included = (it, names) => it.saved || (it.inc === null ? !isThere(it, names) : it.inc);
  const never = p => p.flag === "long" || p.flag === "placeholder";
  const pwOn = p => I.pwAll && !p.done && !never(p) && (p.on === null ? !p.off : p.on);
  const pwCols = it => Object.keys(it.pw);
  /* the profile fields that would be written: all of them for a new profile, only the empty ones otherwise */
  function profileFill() {
    const it = I.profile; if (!it || it.saved || it.inc === false) return [];
    const live = liveProfile(), v = cleanV("profile", it.v);
    return Object.keys(v).filter(k => !live || !String((live.v || {})[k] || "").trim());
  }
  function plan() {
    const names = savedNames(), rows = I.items.filter(it => !it.saved && included(it, names)), fill = profileFill();
    let pws = 0; I.items.forEach(it => { if (included(it, names)) pwCols(it).forEach(c => { if (pwOn(it.pw[c])) pws++; }); });
    return { names, rows, fill, pws, n: rows.length + (fill.length ? 1 : 0) };
  }
  function problems(p) {
    const out = [], name = I.name.trim();
    if (I.mode === "new" && !I.clientSaved) {
      if (!name) out.push({ text: "Type the client's name.", at: "impName" });
      else if (sameName(name)) out.push({ text: "A client named " + sameName(name).name + " already exists. Pick it under Existing client, or change the name.", at: "impName" });
    }
    if (I.mode === "old" && !I.target) out.push({ text: "Pick the client to import into.", at: "impTarget" });
    const bare = p.rows.filter(it => !String(it.v.name || "").trim());
    if (bare.length) out.push({ text: plural(bare.length, "row has", "rows have") + " no name. Type one, or leave the row out.", at: "f_" + bare[0].id + "_name", row: bare[0] });
    const day = p.rows.find(it => it.v.checked && !isDay(it.v.checked));
    if (day) out.push({ text: "One date is not complete.", at: "f_" + day.id + "_checked", row: day });
    return out;
  }
  const sameName = name => st.clients.find(c => key(c.name) === key(name) && c.id !== (I.clientTried ? I.id : null));

  /* ---------------- starting, reading, leaving ---------------- */
  function start(cid) {
    if (!allowed()) return;
    drop();
    I = { phase: "pick", err: "", mode: cid ? "old" : "new", target: cid || "", from: cid || st.clientId || "", name: "", id: "", sheetName: "", sheetId: "", items: [], profile: null, notes: [], left: [], leftShown: PAGE_CELLS, more: {},
      pwAll: true, touched: false, file: "", runErr: "", clientSaved: false, clientTried: false, stop: false, done: null, skipped: [] };
    st.view = "import"; if (cid) app.follow(cid);
    app.render(); toTop(); const b = $("#impPick"); if (b) b.focus({ preventScroll: true });
  }
  /* on a phone the client list sits above the page, so go to the title rather than the very top */
  function toTop() {
    window.scrollTo(0, 0); const h = $("#impTitle"); if (!h) return;
    h.focus({ preventScroll: true }); if (h.getBoundingClientRect().top > window.innerHeight / 3) h.scrollIntoView();
  }
  function drop() { vault.clear(); I = null; drawn = ""; }
  async function open(getBytes, name) {
    const run = I; run.phase = "reading"; run.err = ""; draw(true);
    let m = null, err = "";
    try {
      await new Promise(r => setTimeout(r, 30));   /* let "Reading" show before the work starts */
      const book = await readXlsx(await getBytes()); if (I !== run) return;
      m = matchWorkbook(book);
    } catch (e) { err = e && e.name === "XlsxError" ? e.message : "This file could not be read. Download it again and retry."; }
    if (I !== run) { if (m) m.secrets.clear(); return; }
    if (err) { run.phase = "pick"; run.err = err; draw(true); const b = $("#impPick"); if (b) b.focus(); return; }
    take(m, name);
    draw(true); toTop();
  }
  function take(m, file) {
    vault.clear();
    const item = r => {
      const id = app.newId(), pw = {};   /* made once here, so trying again never makes a second copy */
      Object.keys(r.pw).forEach(c => {
        const p = r.pw[c]; pw[c] = { flag: p.flag, off: p.off, info: p.info, on: null, done: false, err: "" };
        if (!never(p)) vault.set(id + "|" + c, m.secrets.get(r.key + "|" + c));
      });
      return { id, sec: r.sec, v: Object.assign({}, r.v), pw, group: r.group && st.groups.some(g => g.key === r.group) ? r.group : SECTIONS[r.sec].group, inc: null, saved: false, order: 0, warn: r.warn.slice(), sheet: r.sheet, row: r.row };
    };
    I.items = m.rows.map(item); I.profile = m.profile ? item(m.profile) : null;
    m.secrets.clear();
    I.notes = m.notes; I.left = m.left; I.leftShown = PAGE_CELLS; I.more = {};
    I.file = file; I.sheetName = m.clientName; I.name = m.clientName; I.touched = false; I.runErr = "";
    /* the template's own client ID stays the key when it is usable and free (PLAN section 7) */
    const sid = m.clientId.toUpperCase(), good = /^[A-Z0-9]([A-Z0-9-]{0,38}[A-Z0-9])$/.test(sid);
    I.sheetId = good ? sid : "";
    if (m.clientId && !good) I.left.unshift({ sheet: m.clientIdCell.sheet, r: m.clientIdCell.r, c: m.clientIdCell.c, text: m.clientId, masked: false, under: "Client ID", why: "This client ID cannot be used in the CRM. It makes its own.", bucket: "other" });
    I.phase = "review";
  }
  const idFor = () => I.id || (I.sheetId && !st.clients.some(c => c.id === I.sheetId) ? I.sheetId : app.nextClientId(I.name.trim() || "Client"));
  const pending = () => I.items.reduce((n, it) => n + (it.saved ? pwCols(it).filter(c => pwOn(it.pw[c])).length : 0), 0);

  const active = () => !!I;
  const busy = () => !!I && I.phase === "saving";
  const dirty = () => !!I && ((I.phase === "review" && I.touched) || (I.phase === "done" && pending() > 0));
  async function cancel() {
    if (busy()) return;
    const started = I.clientSaved || I.items.some(it => it.saved);
    if (dirty() && !(await app.ask("Leave the import?", started ? "Rows already saved stay saved. The rest of the file, and any password not sent yet, is dropped." : "Nothing has been saved yet. Your changes on this page are dropped.", "Leave the import"))) return;
    if (!I || busy()) return;
    const to = (started && I.target) || I.from; drop();
    st.view = "client"; if (to && st.clients.some(c => c.id === to)) app.openClient(to); else { st.clientId = null; app.follow(null); app.render(); }
  }

  /* ---------------- saving ---------------- */
  async function save() {
    if (busy() || !allowed() || !ready()) return;
    const p = plan(), bad = I.clientSaved && I.mode === "new" ? problems(p).filter(x => x.row) : problems(p);
    if (bad.length) {
      I.runErr = bad.map(b => b.text).join(" ");
      if (bad[0].row) I.more[bad[0].row.sec] = Infinity;
      draw(true); const el = document.getElementById(bad[0].at); if (el) { el.focus(); el.scrollIntoView({ block: "center" }); } return;
    }
    if (!p.n && !p.pws) return;
    const run = I; run.phase = "saving"; run.runErr = ""; run.stop = false; run.touched = true;
    const total = p.n + p.pws, prog = { n: 0, total, text: "Starting", since: Date.now() };
    run.prog = prog; draw(true); toTop();
    const tick = setInterval(() => { if (I !== run || run.phase !== "saving") clearInterval(tick); else progress(); }, 1000);
    const step = text => {
      if (I !== run) throw STOPPED;
      if (!allowed()) throw new Error("Your access changed.");
      if (run.stop) throw STOPPED;
      prog.text = text; prog.since = Date.now(); progress();
    };
    const pws = { fails: 0, off: false };
    /* a row's passwords go right after the row, one at a time */
    const send = async it => {
      for (const c of pwCols(it)) {
        const pw = it.pw[c]; if (!pwOn(pw)) continue;
        const at = it.id + "|" + c;
        if (pws.off) { pw.err = "Not tried, because the password service kept refusing."; continue; }
        step("Password for " + fullName(it));
        try { await app.api("/secrets/set", { id: app.secretId(run.target, it.id, c), value: vault.get(at) }); pw.done = true; pw.err = ""; vault.delete(at); pws.fails = 0; }
        catch (e) { pw.err = (e && e.message) || "The password service did not answer."; if (++pws.fails >= 3) pws.off = true; }
        if (I !== run) throw STOPPED;
        prog.n++; progress();
      }
    };
    let stopped = false;
    try {
      if (run.mode === "new" && !run.clientSaved) {
        const name = run.name.trim().replace(/\s+/g, " ").slice(0, 80);
        step("Adding " + name);
        if (!run.id) run.id = idFor();
        const now = st.clients.find(c => c.id === run.id), ours = now && run.clientTried && now.name === name;
        if (now && !ours) run.id = app.nextClientId(name);   /* someone took it in the meantime */
        if (!ours) { run.clientTried = true; await app.store().saveClient(run.id, { name, archived: false, loadoutClientId: "" }); }
        if (I !== run) throw STOPPED;
        run.clientSaved = true; run.target = run.id; app.follow(run.id);
      }
      const cid = run.target;
      /* know what the client already holds before writing, so a second try sees what the first one saved */
      for (let i = 0; i < 40 && !(st.data && st.data.client === cid && st.data.loaded); i++) { await new Promise(r => setTimeout(r, 200)); if (I !== run) throw STOPPED; }
      const live = id => st.data && st.data.client === cid ? st.data.rows.get(id) : undefined;
      const fill = profileFill();
      if (fill.length) {
        step("Client profile");
        const id = app.profileId(cid), now = live(id), v = Object.assign({}, now ? now.v : {});
        fill.forEach(k => { if (!String(v[k] || "").trim()) v[k] = run.profile.v[k]; });
        await app.store().writeRow({ id, client: cid, section: "profile", group: now ? now.group : run.profile.group, order: now ? now.order || 1 : 1, v: cleanV("profile", v), action: now ? "change" : "add", before: now ? { v: now.v || {}, group: now.group } : null });
        if (I !== run) throw STOPPED;
        run.profile.saved = true; run.profile.filled = fill.length; prog.n++;
      }
      /* new rows go after the ones already there */
      SECS.forEach(sec => {
        let top = 0; if (st.data && st.data.client === cid) st.data.names.forEach(n => { if (n.section === sec) top = Math.max(top, n.order || 0); });
        run.items.forEach(it => { if (it.sec === sec) top = Math.max(top, it.order); });
        p.rows.forEach(it => { if (it.sec === sec && !it.order) it.order = ++top; });
      });
      /* rows saved on an earlier try that still wait for a password */
      for (const it of run.items) if (it.saved) await send(it);
      for (const it of p.rows) {
        step(fullName(it));
        /* already there under this row's own id: an earlier try did land, so do not write it again */
        if (!live(it.id)) await app.store().writeRow({ id: it.id, client: cid, section: it.sec, group: it.group, order: it.order, v: cleanV(it.sec, it.v), action: "add", before: null });
        if (I !== run) throw STOPPED;
        it.saved = true; prog.n++; progress();
        await send(it);
      }
    } catch (e) {
      if (I !== run) return;
      stopped = true;
      run.runErr = e === STOPPED ? "You stopped the import." : "Saving stopped. " + app.refusedMsg(e);
    } finally { clearInterval(tick); }
    if (I !== run) return;
    if (stopped) { run.phase = "review"; draw(true); toTop(); return; }
    finish();
  }
  const STOPPED = { stopped: true };
  function finish() {
    /* passwords that will not be sent are let go now; only failed ones stay, for Try again */
    I.items.forEach(it => pwCols(it).forEach(c => { if (!it.saved || !pwOn(it.pw[c])) vault.delete(it.id + "|" + c); }));
    I.phase = "done"; draw(true); toTop();
  }
  function progress() {
    const p = I && I.prog, bar = $("#impBar"); if (!p || !bar) return;
    bar.max = Math.max(1, p.total); bar.value = p.n;
    $("#impNow").textContent = p.text;
    $("#impCount").textContent = Math.min(p.n, p.total) + " of " + p.total;
    $("#impSlow").hidden = Date.now() - p.since < 15000;
  }

  /* ---------------- drawing ---------------- */
  /* Called on every page update. The database answers after each saved row, so the page is only
     drawn again when something shown here really changed; typed text is never lost to an update. */
  function draw(force) {
    if (!I) { st.view = "client"; return false; }
    if (!allowed()) { drop(); st.view = "client"; return false; }
    const d = data(), sig = [I.phase, I.mode, I.target, d ? d.loaded + "|" + d.err + "|" + [...d.names].map(([id, n]) => id + n.name).join() + "|" + ((d.rows.get(app.profileId(I.target)) || {}).rev || "") : "", st.groups.map(g => g.key + g.name + g.color).join(), st.clients.map(c => c.id + c.name).join()].join("~");
    if (!force && $("#impRoot") && (I.phase === "saving" || sig === drawn)) return true;
    drawn = sig;
    const a = document.activeElement, id = a && a.id && $("#main").contains(a) ? a.id : ""; let pos = null; try { pos = a.selectionStart; } catch (e) {}
    $("#main").innerHTML = '<div id="impRoot">' + ({ pick: pickView, reading: readingView, review: reviewView, saving: savingView, done: doneView })[I.phase]() + "</div>";
    if (id) { const el = document.getElementById(id); if (el) { el.focus({ preventScroll: true }); if (pos !== null) try { el.setSelectionRange(pos, pos); } catch (e) {} } }
    if (I.phase === "saving") progress();
    return true;
  }
  const btn = (act, text, more, cls) => '<button class="btn' + (cls || "") + '" data-im="' + esc(act) + '"' + (more || "") + ">" + text + "</button>";
  const title = (t, sub) => '<h1 id="impTitle" tabindex="-1">' + esc(t) + '</h1><p class="sub">' + esc(sub) + "</p>";
  const targetName = () => (st.clients.find(c => c.id === I.target) || {}).name || I.name.trim();

  function pickView() {
    return title("Import from Excel", I.mode === "old" ? "Adds rows from an Excel file to " + targetName() + "." : "Turns one client's sheet into a client in the CRM.") +
      '<div class="card"><div class="imppick"><p>In Google Sheets, open the client\'s sheet and use File, Download, Microsoft Excel (.xlsx). Then choose that file here.</p>' +
      '<p class="muted">The file is read on this computer. You review everything before it is saved.</p>' +
      (I.err ? '<p class="err" role="alert">' + esc(I.err) + "</p>" : "") +
      '<div class="ctools">' + btn("pick", "Choose file", ' id="impPick"', " on") + (app.DEMO ? btn("sample", "Try a made-up sheet", ' title="Demo only. Builds a small made-up workbook and opens it."') : "") + btn("cancel", "Cancel") + "</div>" +
      '<input type="file" id="impFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></div></div>';
  }
  const readingView = () => title("Import from Excel", "Reading the file...") + '<div class="card"><div class="later" role="status">Reading the file. Large files take a few seconds.</div></div>';

  function targetCard() {
    const locked = I.clientSaved || I.items.some(it => it.saved) || (I.profile && I.profile.saved);
    const list = st.clients.slice().sort((a, b) => a.name.localeCompare(b.name));
    const dis = locked ? " disabled" : "";
    let h = '<div class="card"><h2>Import into</h2><div class="imptarget"><div class="impways" role="radiogroup" aria-label="Import into">' +
      '<label class="chk"><input type="radio" name="impMode" id="impNew" value="new"' + (I.mode === "new" ? " checked" : "") + dis + "> New client</label>" +
      '<label class="chk"><input type="radio" name="impMode" id="impOld" value="old"' + (I.mode === "old" ? " checked" : "") + (locked || !list.length ? " disabled" : "") + "> Existing client</label></div>";
    if (I.mode === "new") {
      const same = !I.clientSaved && I.name.trim() && sameName(I.name), byId = !I.clientSaved && I.sheetId && st.clients.find(c => c.id === I.sheetId);
      h += '<div class="efields"><label class="efield wide"><span class="flabel">Client name</span><input type="text" id="impName" maxlength="80" autocomplete="off" class="' + (I.name.trim() ? "" : "unset") + '" value="' + esc(I.name) + '"' + dis + "></label>" +
        '<div class="efield"><span class="flabel">Internal client ID</span><div class="pwline"><span id="impId" title="' + (I.sheetId && idFor() === I.sheetId ? "Taken from the sheet." : "Made from the name.") + ' It cannot be changed later.">' + esc(idFor()) + "</span></div></div></div>";
      const hit = byId || same;
      if (hit) h += '<p class="impnote warnbox">' + (byId ? "The client ID in this sheet belongs to " : "There is already a client named ") + "<b>" + esc(hit.name) + "</b>. " + btn("into|" + hit.id, "Import into it instead", "", " sm") + "</p>";
    } else {
      h += '<label class="efield impsel"><span class="flabel">Client</span><select class="sel' + (I.target ? "" : " unset") + '" id="impTarget"' + dis + '><option value="">Choose one</option>' +
        list.map(c => '<option value="' + esc(c.id) + '"' + (c.id === I.target ? " selected" : "") + ">" + esc(c.name + " (" + c.id + ")" + (c.archived ? ", archived" : "")) + "</option>").join("") + "</select></label>";
      if (I.target && I.sheetName && key(I.sheetName) !== key(targetName())) h += '<p class="impnote warnbox"><b>Check the client.</b> The sheet says ' + esc(I.sheetName) + ", and this goes into " + esc(targetName()) + ".</p>";
      if (I.target && data() && data().err) h += '<p class="err" role="alert">Could not read what this client already has. ' + esc(data().err) + "</p>";
      else if (I.target && !ready()) h += '<p class="impnote muted" role="status">Checking what this client already has...</p>';
      else if (I.target) h += '<p class="impnote muted">Rows are only added. Saved rows are never changed or deleted. The profile is filled in only where it is empty.</p>';
    }
    const any = I.items.some(it => pwCols(it).some(c => !never(it.pw[c])));
    if (any) h += '<label class="chk" title="Each password is stored encrypted and logged with your name. Without this tick, the rows are saved and their passwords stay Not set."><input type="checkbox" id="impPwAll"' + (I.pwAll ? " checked" : "") + "> Import passwords too</label>";
    return h + "</div></div>";
  }
  function summaryCard(p) {
    let h = '<div class="card"><h2>What was found</h2><table class="fit"><tr class="hd"><th>Section</th><th>Rows found</th><th>To save</th><th>Passwords to save</th><th>To check</th></tr>';
    const line = (name, found, n, pw, check, link) => '<tr><td data-l="Section">' + (link ? '<button class="linkbtn" data-im="go|' + link + '" title="Goes to this section below">' + esc(name) + "</button>" : esc(name)) + '</td><td data-l="Rows found">' + (found || "None") + '</td><td data-l="To save">' + n + '</td><td data-l="Passwords to save">' + pw + '</td><td data-l="To check">' + check + "</td></tr>";
    const pr = I.profile; h += line("Client profile", pr ? Object.keys(cleanV("profile", pr.v)).length + " fields" : 0, p.fill.length ? p.fill.length + " fields" : 0, 0, pr ? pr.warn.length : 0, pr ? "profile" : "");
    SECS.forEach(sec => {
      const list = I.items.filter(it => it.sec === sec), on = list.filter(it => included(it, p.names));
      const pw = on.reduce((n, it) => n + pwCols(it).filter(c => pwOn(it.pw[c])).length, 0);
      const check = list.filter(it => it.warn.length || pwCols(it).some(c => it.pw[c].flag)).length + I.notes.filter(n => n.sec === sec).length;
      h += line(SECTIONS[sec].title, list.length, on.filter(it => !it.saved).length, pw, check, list.length ? sec : "");
    });
    h += "</table>";
    const notes = I.notes.filter(n => !n.sec);
    if (notes.length) h += '<ul class="impnotes">' + notes.map(n => "<li>" + esc(n.text) + "</li>").join("") + "</ul>";
    const total = p.rows.length + (I.mode === "old" && data() ? data().names.size : 0);
    if (total > 1000 || p.pws > 500) h += '<p class="impnote warnbox">This is a very large client. The password service lists at most 1,000 rows and 500 passwords per client. Passwords past that are stored, but the page shows them as Not set.</p>';
    return h + "</div>";
  }
  const groupSel = it => '<label class="gsel" title="Who can read this row and its passwords.">Group <select class="sel sm" id="g_' + it.id + '" data-ig="' + it.id + '">' + app.sorted().map(g => '<option value="' + esc(g.key) + '"' + (g.key === it.group ? " selected" : "") + ">" + esc(g.name) + "</option>").join("") + "</select></label>";
  function field(it, c) {
    const [k, label, , opt] = c, val = it.v[k] || "", id = "f_" + it.id + "_" + k, tip = opt && opt.tip ? ' title="' + esc(opt.tip) + '"' : "", at = ' id="' + id + '" data-if="' + it.id + "|" + k + '"';
    const need = k === "name" && it.sec !== "profile" && !val.trim();
    if (opt && opt.options) return '<label class="efield"' + tip + '><span class="flabel">' + esc(label) + '</span><select class="sel' + (val ? "" : " unset") + '"' + at + '><option value="">Choose one</option>' + opt.options.map(x => "<option" + (x === val ? " selected" : "") + ">" + esc(x) + "</option>").join("") + "</select></label>";
    if (opt && opt.date) return '<label class="efield"' + tip + '><span class="flabel">' + esc(label) + '</span><input type="date" max="9999-12-31"' + at + ' value="' + esc(val) + '"></label>';
    return '<label class="efield' + (val.length > 22 ? " wide" : "") + '"' + tip + '><span class="flabel">' + esc(label) + (need ? " (needed)" : "") + '</span><input type="text" maxlength="500"' + at + (need ? ' class="unset"' : "") + ' value="' + esc(val) + '"></label>';
  }
  function pwField(it, c) {
    const p = it.pw[c[0]], what = c[0] === "codes" ? "Backup codes" : "Password", id = "p_" + it.id + "_" + c[0]; let h;
    if (!p) h = '<span class="muted">None in the sheet</span>';
    else if (p.done) h = "<span>Saved</span>";
    else if (never(p)) h = '<span class="muted">' + esc(p.info) + "</span>";
    else h = '<label class="chk"><input type="checkbox" id="' + id + '" data-ip="' + it.id + "|" + c[0] + '"' + (pwOn(p) ? " checked" : "") + (I.pwAll ? "" : " disabled") + "> " + what + " found</label>" +
      (p.info ? '<span class="impwarn">' + esc(p.info) + "</span>" : "") + (p.err ? '<span class="impwarn">Not saved. ' + esc(p.err) + "</span>" : "");
    return '<div class="efield"><span class="flabel">' + esc(c[1]) + '</span><div class="pwline">' + h + "</div></div>";
  }
  function rowHtml(it, names) {
    const on = included(it, names), there = !it.saved && isThere(it, names), S = SECTIONS[it.sec];
    let h = '<div class="erow irow' + (on ? "" : " off") + '" role="group" aria-label="' + esc(fullName(it)) + '"><div class="ehead">';
    if (it.saved) h += '<b>' + esc(fullName(it)) + '</b><span class="impbadge ok">Saved</span>' + app.tag(it.group);
    else h += '<label class="chk"><input type="checkbox" id="i_' + it.id + '" data-ii="' + it.id + '"' + (on ? " checked" : "") + '><b data-ttl="' + it.id + '">' + esc(fullName(it)) + "</b></label>" + (there ? '<span class="impbadge" title="A saved row in this section has the same name. Tick the row to add this one as well. The saved row is not changed.">Already there</span>' : "") + (on ? groupSel(it) : '<span class="muted">Left out</span>');
    h += '<span class="stamp">' + esc(it.sheet + ", row " + it.row) + "</span></div>";
    if (it.saved) { const bad = pwCols(it).filter(c => it.pw[c].err && !it.pw[c].done); return h + (bad.length ? '<div class="efields">' + bad.map(c => pwField(it, S.cols.find(x => x[0] === c))).join("") + "</div>" : "") + "</div>"; }
    if (!on) return h + "</div>";
    if (it.warn.length) h += '<ul class="impwarns">' + it.warn.map(w => "<li>" + esc(w) + "</li>").join("") + "</ul>";
    return h + '<div class="efields">' + S.cols.map(c => c[2] ? pwField(it, c) : field(it, c)).join("") + "</div></div>";
  }
  function sectionCard(sec, p) {
    const list = I.items.filter(it => it.sec === sec); if (!list.length) return "";
    const open = list.filter(it => !it.saved), on = open.filter(it => included(it, p.names)).length, show = I.more[sec] || PAGE_ROWS;
    let h = '<div class="card" id="impsec_' + sec + '"><div class="cardhead"><h2 tabindex="-1">' + esc(SECTIONS[sec].title) + '</h2><div class="headr"><span class="stamp">' + on + " of " + plural(open.length, "row") + " will be saved</span>" +
      (on < open.length ? btn("all|" + sec, "Include all", ' id="all_' + sec + '"', " sm") : "") + (on ? btn("none|" + sec, "Leave out all", ' id="none_' + sec + '"', " sm") : "") + "</div></div>";
    const notes = I.notes.filter(n => n.sec === sec);
    if (notes.length) h += '<ul class="impnotes">' + notes.map(n => "<li>" + esc(n.text) + "</li>").join("") + "</ul>";
    h += list.slice(0, show).map(it => rowHtml(it, p.names)).join("");
    if (list.length > show) h += '<div class="cardfoot">' + btn("more|" + sec, "Show all " + list.length + " rows", "", " sm") + '<span class="muted">The rows not shown are saved too unless you leave them out.</span></div>';
    return h + "</div>";
  }
  function profileCard() {
    const it = I.profile; if (!it) return "";
    const live = liveProfile(), on = it.inc !== false, cols = SECTIONS.profile.cols;
    let h = '<div class="card" id="impsec_profile"><div class="cardhead"><h2 tabindex="-1">Client profile</h2><div class="headr">' + (it.saved ? '<span class="impbadge ok">Saved</span>' : live ? app.tag(live.group) : groupSel(it)) + "</div></div>";
    if (it.saved) return h + "</div>";
    h += '<div class="erow irow' + (on ? "" : " off") + '"><div class="ehead"><label class="chk"><input type="checkbox" id="i_' + it.id + '" data-ii="' + it.id + '"' + (on ? " checked" : "") + "><b>" + (live ? "Fill in what is empty" : "Save the profile") + "</b></label></div>";
    if (!on) return h + "</div></div>";
    if (it.warn.length) h += '<ul class="impwarns">' + it.warn.map(w => "<li>" + esc(w) + "</li>").join("") + "</ul>";
    if (!live) return h + '<div class="efields">' + cols.map(c => field(it, c)).join("") + "</div></div></div>";
    const has = k => String((live.v || {})[k] || "").trim();
    const empty = cols.filter(c => !has(c[0])), kept = cols.filter(c => has(c[0]) && String(it.v[c[0]] || "").trim());
    h += empty.length ? '<div class="efields">' + empty.map(c => field(it, c)).join("") + "</div>" : '<p class="muted">Every field of the saved profile is already filled in, so nothing changes.</p>';
    h += "</div>";
    if (kept.length) h += '<table class="fit"><tr class="hd"><th>Field</th><th>Saved, stays as it is</th><th>In the sheet</th></tr>' + kept.map(c => {
      const same = key(has(c[0])) === key(it.v[c[0]]);
      return '<tr><td data-l="Field">' + esc(c[1]) + '</td><td data-l="Saved, stays as it is">' + esc(has(c[0])) + '</td><td data-l="In the sheet">' + (same ? '<span class="muted">The same</span>' : "<b>" + esc(it.v[c[0]]) + "</b>") + "</td></tr>";
    }).join("") + "</table>";
    return h + "</div>";
  }
  const BUCKETS = [["other", "Not placed"], ["drives", "Mapped drives"], ["apps", "Applications and licence keys"], ["support", "Support numbers"], ["projects", "Project Progress"], ["lists", "Drop-down lists"]];
  function leftCard() {
    if (!I.left.length) return '<div class="card"><h2>Not imported</h2><div class="later">Everything in the file was placed.</div></div>';
    const noHome = I.left.some(l => !["other", "lists"].includes(l.bucket));
    let left = I.leftShown, h = '<div class="card" id="impsec_left"><h2>Not imported</h2><div class="later">' + plural(I.left.length, "filled cell") + " will not be saved. Check them before you put the sheet away." +
      (noHome ? " The CRM has no place yet for mapped drives, applications and licence keys, support numbers and Project Progress." : "") + " A cell that may hold a password shows as hidden.</div>";
    BUCKETS.forEach(([b, name]) => {
      const list = I.left.filter(l => l.bucket === b); if (!list.length) return;
      const show = list.slice(0, Math.max(0, left)); left -= show.length;
      h += '<details class="impleft"' + (b === "other" ? " open" : "") + "><summary>" + esc(name) + ' <span class="muted">' + (b === "other" ? "" : b === "lists" ? "the CRM has its own, " : "not imported yet, the CRM has no place for these, ") + plural(list.length, "cell") + "</span></summary>";
      if (show.length) h += '<table class="fit"><tr class="hd"><th>Where</th><th>Text</th><th>Under</th><th>Why</th></tr>' + show.map(l => '<tr><td data-l="Where">' + esc(l.sheet + ", " + cellRef(l.r, l.c)) + '</td><td data-l="Text" class="impcell">' + (l.masked ? '<span class="muted">Hidden, may be a password</span>' : esc(l.text)) + '</td><td data-l="Under">' + (esc(l.under) || '<span class="muted">-</span>') + '</td><td data-l="Why">' + esc(l.why) + "</td></tr>").join("") + "</table>";
      if (show.length < list.length) h += '<div class="later">' + (list.length - show.length) + " more not shown yet.</div>";
      h += "</details>";
    });
    if (I.leftShown < I.left.length) h += '<div class="cardfoot">' + btn("cells", "Show " + PAGE_CELLS + " more cells", "", " sm") + "</div>";
    return h + "</div>";
  }
  function saveText(p) {
    const started = I.clientSaved || I.items.some(it => it.saved) || (I.profile && I.profile.saved);
    if (!p.n && !p.pws) return I.mode === "new" && !I.clientSaved ? "Nothing to save" : "Nothing new to save";
    return "Save " + (started ? "the other " : "") + [p.n ? plural(p.n, "row") : "", p.pws ? plural(p.pws, "password") : ""].filter(Boolean).join(" and ");
  }
  function savebar(p) {
    const off = (!p.n && !p.pws) || !(I.mode === "new" || !I.target || ready());
    return '<div class="savebar"><span class="muted" id="impWhere">' + (I.mode === "new" ? "New client: " + esc(I.name.trim() || "no name yet") : I.target ? "Into " + esc(targetName()) : "No client picked yet") + "</span>" + btn("cancel", I.items.some(it => it.saved) ? "Stop here" : "Cancel") + btn("save", esc(saveText(p)), ' id="impSave"' + (off ? " disabled" : ""), " on") + "</div>";
  }
  function reviewView() {
    const p = plan(), saved = I.items.filter(it => it.saved).length + (I.profile && I.profile.saved ? 1 : 0), waiting = I.items.filter(it => it.saved && pwCols(it).some(c => pwOn(it.pw[c])));
    let h = title("Review the import", I.file + (saved || I.clientSaved ? ". Some of it is saved already." : ". Nothing is saved until you press Save at the bottom."));
    if (I.runErr) h += '<div class="impalert" role="alert"><b>' + esc(I.runErr) + "</b>" + (saved || I.clientSaved ? "<br>" + (I.clientSaved ? "The client " + esc(targetName()) + " was added. " : "") + plural(saved, "row was", "rows were") + " saved. " + plural(p.n, "row is", "rows are") + " not saved yet." +
      (waiting.length ? " These saved rows still need their passwords: " + esc(waiting.map(fullName).join(", ")) + "." : "") + " Save again to finish. Rows already saved are not added twice." : "") + "</div>";
    if (!I.items.length && !I.profile) h += '<div class="impalert"><b>No client information was recognised in this file.</b> Check that it is the right one. What it holds is listed below.</div>';
    h += '<div class="ctools impfile">' + (saved || I.clientSaved ? "" : btn("again", "Choose another file", "", " sm")) + "</div>";
    return h + targetCard() + summaryCard(p) + profileCard() + SECS.map(s => sectionCard(s, p)).join("") + leftCard() + savebar(p);
  }
  function savingView() {
    return title("Saving " + (I.name.trim() && I.mode === "new" ? I.name.trim() : targetName()), "Keep this page open until it finishes.") +
      '<div class="card"><div class="imppick"><progress id="impBar" aria-label="Saving"></progress><p><span id="impCount"></span> <span class="muted" id="impNow"></span></p>' +
      '<p class="impwarn" id="impSlow" role="status" hidden>No answer for 15 seconds. It keeps trying. Check the internet connection and leave this page open.</p>' + btn("stop", "Stop after this one", ' id="impStop"') + "</div></div>";
  }
  function doneView() {
    const rows = I.items.filter(it => it.saved), pw = rows.reduce((n, it) => n + pwCols(it).filter(c => it.pw[c].done).length, 0);
    const failed = [], skipped = [];
    rows.forEach(it => pwCols(it).forEach(c => { const x = it.pw[c]; if (x.done) return; (pwOn(x) ? failed : skipped).push([it, c, x]); }));
    const total = rows.length + (I.profile && I.profile.saved ? 1 : 0);
    let h = title(failed.length ? "Rows saved, some passwords were not" : "Import finished", plural(total, "row") + " and " + plural(pw, "password") + " saved for " + targetName() + ".");
    h += '<div class="ctools impfile">' + (failed.length ? btn("retry", "Try " + plural(failed.length, "password") + " again", ' id="impRetry"', " on") : "") + btn("finish", "Open " + esc(targetName()), ' id="impOpen"', failed.length ? "" : " on") + "</div>";
    const list = (head, items) => '<div class="card"><h2>' + head + '</h2><table class="fit"><tr class="hd"><th>Row</th><th>Section</th><th>Field</th><th>Why</th></tr>' + items.map(([it, c, x]) => '<tr><td data-l="Row">' + esc(fullName(it)) + '</td><td data-l="Section">' + esc(SECTIONS[it.sec].title) + '</td><td data-l="Field">' + esc(colName(it.sec, c)) + '</td><td data-l="Why">' + esc(x.err || (never(x) || (x.off && x.on === null) ? x.info : "You left it out.")) + "</td></tr>").join("") + "</table></div>";
    if (failed.length) h += list("These rows still need their password set", failed);
    h += '<div class="card"><h2>Saved</h2><table class="fit"><tr class="hd"><th>Section</th><th>Rows</th><th>Passwords</th></tr>' + (I.profile && I.profile.saved ? '<tr><td data-l="Section">Client profile</td><td data-l="Rows">' + plural(I.profile.filled, "field") + '</td><td data-l="Passwords">0</td></tr>' : "") +
      SECS.map(s => { const r = rows.filter(it => it.sec === s); return r.length ? '<tr><td data-l="Section">' + esc(SECTIONS[s].title) + '</td><td data-l="Rows">' + r.length + '</td><td data-l="Passwords">' + r.reduce((n, it) => n + pwCols(it).filter(c => it.pw[c].done).length, 0) + "</td></tr>" : ""; }).join("") + "</table></div>";
    if (skipped.length) h += list("Passwords not imported", skipped);
    return h + leftCard();
  }

  /* ---------------- clicks and typing ---------------- */
  const find = id => I.profile && I.profile.id === id ? I.profile : I.items.find(it => it.id === id);
  function bar() {
    const p = plan(), b = $("#impSave"); if (!b) return;
    b.textContent = saveText(p); b.disabled = !p.n && !p.pws;
    if (I.mode === "new") $("#impWhere").textContent = "New client: " + (I.name.trim() || "no name yet");
  }
  function setTarget(mode, cid) {
    I.mode = mode; I.target = mode === "old" ? cid : ""; I.touched = true; I.runErr = "";
    if (I.target) app.follow(I.target);
    draw(true);
  }
  async function pickAgain() {
    if (I.touched && !(await app.ask("Choose another file?", "Your changes on this page are dropped.", "Drop changes"))) return;
    if (!I || busy()) return;
    vault.clear(); Object.assign(I, { phase: "pick", items: [], profile: null, left: [], notes: [], touched: false, runErr: "", err: "", name: "", sheetName: "", sheetId: "" });
    draw(true); const b = $("#impPick"); if (b) b.focus();
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("button[data-im]"); if (!b || b.disabled || !I) return;
    const [act, arg] = b.dataset.im.split("|");
    if (busy() && act !== "stop") return;
    if (act === "pick") $("#impFile").click();
    else if (act === "sample") open(async () => { const m = await app.sample(); return (await m.makeXlsx(m.sampleSheets(I.mode === "old" ? { name: targetName(), dom: "maplegrovedental.example" } : {}))).buffer; }, "made-up-client.xlsx");
    else if (act === "cancel") cancel();
    else if (act === "again") pickAgain();
    else if (act === "save" || act === "retry") save();
    else if (act === "stop") { I.stop = true; b.disabled = true; b.textContent = "Stopping..."; }
    else if (act === "finish") cancel();
    else if (act === "into") setTarget("old", arg);
    else if (act === "none" || act === "all") { I.items.forEach(it => { if (it.sec === arg && !it.saved) it.inc = act === "all"; }); I.touched = true; draw(true); const o = document.getElementById((act === "all" ? "none_" : "all_") + arg); if (o) o.focus({ preventScroll: true }); }
    else if (act === "more") { I.more[arg] = Infinity; draw(true); headOf("impsec_" + arg); }
    else if (act === "cells") { I.leftShown += PAGE_CELLS; draw(true); headOf("impsec_left"); }
    else if (act === "go") { const c = document.getElementById("impsec_" + arg); if (c) c.scrollIntoView({ block: "start" }); headOf("impsec_" + arg); }
  });
  /* a button that is gone after the redraw hands the keyboard to its section's title */
  function headOf(id) { const t = document.querySelector("#" + id + " h2"); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
  document.addEventListener("input", e => {
    const t = e.target; if (!I || I.phase !== "review") return;
    if (t.id === "impName") { I.name = t.value; I.touched = true; t.classList.toggle("unset", !t.value.trim()); $("#impId").textContent = idFor(); bar(); return; }
    if (t.dataset && t.dataset.if) {
      const [id, k] = t.dataset.if.split("|"), it = find(id); if (!it) return;
      it.v[k] = t.value; I.touched = true;
      if (t.tagName === "SELECT" || (k === "name" && it.sec !== "profile")) t.classList.toggle("unset", !t.value.trim());
      const ttl = document.querySelector('[data-ttl="' + id + '"]'); if (ttl) ttl.textContent = fullName(it);
      bar();
    }
  });
  document.addEventListener("change", e => {
    const t = e.target; if (!I) return;
    if (t.id === "impFile") {
      const f = t.files && t.files[0]; t.value = ""; if (!f) return;
      if (f.size > LIMITS.fileBytes) { I.err = "This file is too large to import: the limit is " + Math.round(LIMITS.fileBytes / 1048576) + " MB."; draw(true); return; }
      open(() => f.arrayBuffer(), f.name); return;
    }
    if (I.phase !== "review") return;
    if (t.name === "impMode") { const same = I.name.trim() && sameName(I.name); setTarget(t.value, I.target || (same ? same.id : I.from) || ""); }
    else if (t.id === "impTarget") setTarget("old", t.value);
    else if (t.id === "impName") draw(true);   /* once typing is done: show or clear the "already exists" note */
    else if (t.id === "impPwAll") { I.pwAll = t.checked; I.touched = true; draw(true); }
    else if (t.dataset.ii) { find(t.dataset.ii).inc = t.checked; I.touched = true; draw(true); }
    else if (t.dataset.ig) { find(t.dataset.ig).group = t.value; I.touched = true; }
    else if (t.dataset.ip) { const [id, c] = t.dataset.ip.split("|"); find(id).pw[c].on = t.checked; I.touched = true; draw(true); }
  });
  window.addEventListener("beforeunload", e => { if (busy() || dirty()) { e.preventDefault(); e.returnValue = ""; } });

  return { start, draw, drop, active, busy, dirty };
}
