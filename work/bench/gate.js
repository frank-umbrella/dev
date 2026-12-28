// Staff sign-in gate for the bench tools whose text lives in the database: Canned Replies, SOPs and Local Users.
// The pages in this repo are empty shells. After an allowed sign-in this file reads the page's text
// from Firestore (bench_docs/<docId>), puts it into #g-content and calls the page's own init(root).
// Who may read it is set on the Access Portal (keys "canned", "sop" and "localusers", off until
// an admin turns them on). The Firestore rules run the same test (benchAppOpen in watchtower/firestore.rules in the work
// repo), so this file only decides what to show; the rules decide what is sent.
//
// A page uses it like this (the page's own script, a module):
//   import { start } from "../gate.js";
//   start({ app: "canned", docId: "canned-index", init: root => { ...; return cleanup; } });
// init runs after the text is in the page and may return a function that undoes what it set up;
// it runs when the text is taken away again (switch turned off, sign-out).
// A fragment may carry <div data-slot="NAME" hidden>...</div> blocks: their contents move into the
// shell's [data-slot-target="NAME"] element (the page heading and the lede above the content).
const SDK = "https://www.gstatic.com/firebasejs/12.13.0/";
/* The apiKey is public by design; access is enforced by the rules. Same project as Loadout, Maps and CRM. */
const firebaseConfig = {
  apiKey:            "AIzaSyDKWHa-nmIzFvnLqF92rmzIXiSKe2HywQw",
  authDomain:        "watchtower-6fbe1.firebaseapp.com",
  projectId:         "watchtower-6fbe1",
  storageBucket:     "watchtower-6fbe1.firebasestorage.app",
  messagingSenderId: "637038228926",
  appId:             "1:637038228926:web:e8a793889c70162f0935ef"
};
const ALLOWED_DOMAIN = "umbrellaautomation.com";
const NAMES = { canned: "Canned Replies", sop: "SOPs", localusers: "Local Users" };
const ABOUT = {
  canned: "Ready-to-send replies for the questions that come up on nearly every ticket.",
  sop: "The written procedures for recurring work, each one numbered and versioned.",
  localusers: "Makes a PowerShell script that adds local accounts to a Windows PC."
};

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* no entry counts as tech, active false as paused ('none'), as in the rules (loadoutRole) */
const roleOf = d => !d ? "tech" : d.active === false ? "none" : (d.role || "tech");

export async function start(cfg) {
  const app = cfg.app, docId = cfg.docId, init = cfg.init;
  const name = NAMES[app] || app;
  const root = $("#g-content"), box = $("#g-panel");
  const shellTitle = document.title;
  const S = { user: null, me: null, gate: null, role: null, authSec: 0, run: 0, unsubs: [],
              loadRun: 0, loading: false, loaded: false, cleanup: null, signinMsg: "", retry: null };
  let auth = null, authMod = null, fs = null, db = null, swOn = false;

  /* ---------- panels: one at a time, in #g-panel; body[data-gate] says which ---------- */
  function panel(state, html) {
    document.body.dataset.gate = state;
    box.innerHTML = '<div class="g-card">' + html + "</div>";
  }
  const signoutBtn = '<button type="button" class="g-btn" data-act="signout">Sign out</button>';
  function showSignin(msg) {
    panel("signin", "<h2>" + esc(name) + "</h2><p>" + esc(ABOUT[app] || "") + "</p>" +
      '<button type="button" class="g-btn on" data-act="signin">Sign in with Google</button>' +
      '<p class="g-small">Umbrella Automation staff only. Use your @' + ALLOWED_DOMAIN + " Google account.</p>" +
      (msg ? '<p class="g-err" role="alert">' + esc(msg) + "</p>" : ""));
  }
  function showChecking(msg) {
    panel("checking", "<h2>Checking your access</h2><p>" + esc(msg || "One moment while your account is checked.") + "</p>");
  }
  function showRefused(why) {
    const msg = why === "paused" ? "This account is paused. Ask an admin to turn it back on."
      : why === "board" ? "The wall board account cannot open " + name + "."
      : "Your account does not have access to " + name + " yet. Ask an admin to turn it on for you in Access.";
    panel("refused", "<h2>Not open to you yet</h2><p>" + esc(msg) + "</p>" +
      '<p class="g-small">Signed in as ' + esc(S.user ? S.user.email : "") + "</p>" + signoutBtn);
  }
  function showLoading() {
    panel("loading", "<h2>Loading " + esc(name) + "</h2><p>Fetching this page from the database.</p>");
  }
  function showError(msg, retry) {
    S.retry = retry || (() => location.reload());
    panel("error", "<h2>Could not load this page</h2><p>" + esc(msg) + "</p>" +
      '<div class="g-row"><button type="button" class="g-btn on" data-act="retry">Retry</button>' + (S.user ? signoutBtn : "") + "</div>");
  }
  function showMissing() {
    panel("missing", "<h2>Nothing here yet</h2><p>This page has not been published yet.</p>" +
      '<p class="g-small">If you followed a link, check it with whoever sent it.</p>' + signoutBtn);
  }
  function setAcct(email) {
    const a = $("#g-acct");
    if (!a) return;
    a.hidden = !email;
    $("#g-who").textContent = email || "";
  }

  /* ---------- the text: put in after a yes, taken out again on a no ---------- */
  function unload() {
    S.loadRun++;
    S.loading = false;
    if (S.cleanup) { try { S.cleanup(); } catch (e) { console.warn(name + ": cleanup failed.", e); } }
    S.cleanup = null;
    S.loaded = false;
    root.replaceChildren();
    document.querySelectorAll("[data-slot-target]").forEach(t => t.replaceChildren());
    document.title = shellTitle;
  }
  function insert(d) {
    document.body.dataset.gate = "open";
    box.replaceChildren();
    /* bench_docs is written only by the publish script (the rules refuse every browser write), so the markup is trusted */
    root.innerHTML = d.html;
    root.querySelectorAll("[data-slot]").forEach(s => {
      const t = document.querySelector('[data-slot-target="' + s.getAttribute("data-slot") + '"]');
      if (t) t.replaceChildren(...s.childNodes);
      s.remove();
    });
    if (d.title && shellTitle.indexOf(d.title) !== 0) document.title = d.title + " | " + shellTitle;
    S.loaded = true;
    if (typeof init === "function") {
      try { const c = init(root, d); S.cleanup = typeof c === "function" ? c : null; }
      catch (e) { console.error(name + ": the page script failed.", e); }
    }
    goHash();
  }
  function goHash() {
    let id = "";
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { id = location.hash.slice(1); }
    if (!id) return;
    const el = document.getElementById(id);
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
  }
  async function loadContent() {
    const my = ++S.loadRun;
    S.loading = true;
    showLoading();
    let snap;
    try { snap = await fs.getDoc(fs.doc(db, "bench_docs", docId)); }
    catch (e) {
      if (my !== S.loadRun) return;
      S.loading = false;
      console.warn(name + ": could not read the page.", e);
      showError(e && e.code === "permission-denied"
        ? "The database refused to send this page, although your access looks open. Its rules may not be updated yet. Ask an admin."
        : "The page could not be fetched from the database. Check the connection, then try again.", loadContent);
      return;
    }
    if (my !== S.loadRun) return;
    S.loading = false;
    const d = snap.exists() ? snap.data() : null;
    if (!d || typeof d.html !== "string") { showMissing(); return; }
    insert(d);
  }

  /* ---------- access: the same test as the Access Portal and the app switcher ---------- */
  function canOpen(k) {
    if (!S.user) return false;
    if (window.Switcher) return Switcher.canOpenFrom(S.role, S.me, S.gate)(k);
    /* switcher.js failed to load: the same test for this app alone */
    if (k !== app) return false;
    const me = S.me;
    if (S.role === "admin") return true;
    if (S.role === "none" || S.role === "board") return false;
    if (me && me.apps && typeof me.apps === "object" && k in me.apps) return me.apps[k] === true;
    return !!(S.gate && S.gate[k] === true);
  }
  function initSwitcher() {
    if (swOn || !window.Switcher) return;
    swOn = true;
    Switcher.init({ current: app, mark: ".brand", isAdmin: () => !!S.user && S.role === "admin", canOpen });
  }
  function decide() {
    S.role = roleOf(S.me);
    initSwitcher();
    const why = S.role === "none" ? "paused" : S.role === "board" ? "board" : "";
    if (!why && canOpen(app)) {
      if (!S.loaded && !S.loading) loadContent();
      return;
    }
    unload();
    showRefused(why);
  }
  /* Sign out everywhere (Access Portal 0.3.0): a sign-in whose auth_time is not after signOutAt is stale */
  function isStale(me) {
    const at = me && me.signOutAt, ms = at && typeof at.toMillis === "function" ? at.toMillis() : 0;
    return !!ms && S.authSec > 0 && S.authSec * 1000 <= ms;
  }
  function stop() {
    S.run++;
    S.unsubs.forEach(u => { try { u(); } catch (e) {} });
    S.unsubs = [];
    S.me = null; S.gate = null; S.authSec = 0;
    unload();
  }
  async function signOutNow(msg) {
    if (window.Switcher) Switcher.close();
    S.signinMsg = msg || "";
    stop();
    try { await authMod.signOut(auth); } catch (e) { showSignin(S.signinMsg); }
  }

  async function signIn(btn) {
    S.signinMsg = "";
    if (btn) { btn.disabled = true; btn.textContent = "Waiting for the Google window..."; }
    try {
      const provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ hd: ALLOWED_DOMAIN, prompt: "select_account" });
      await authMod.signInWithPopup(auth, provider);
    } catch (e) {
      const c = e && e.code;
      showSignin(c === "auth/popup-blocked" ? "The browser blocked the Google sign-in window. Allow pop-ups for this site, then press Sign in with Google again."
        : c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request" ? "The Google sign-in window was closed before sign-in finished. Press Sign in with Google to try again."
        : c === "auth/network-request-failed" ? "Sign-in could not reach Google. Check the connection, then try again."
        : "Sign-in did not work: " + ((e && e.message) || e));
    }
  }

  box.addEventListener("click", e => {
    const b = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!b) return;
    const act = b.getAttribute("data-act");
    if (act === "signin") signIn(b);
    else if (act === "signout") signOutNow();
    else if (act === "retry" && S.retry) S.retry();
  });
  const outBtn = $("#g-signout");
  if (outBtn) outBtn.addEventListener("click", () => signOutNow());

  /* ---------- start ---------- */
  showChecking("Loading the sign-in.");
  let appMod;
  try {
    [appMod, authMod, fs] = await Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js"), import(SDK + "firebase-firestore.js")]);
  } catch (e) {
    console.warn(name + ": could not load the sign-in code.", e);
    showError("The sign-in code could not be loaded from Google. Check the connection, then try again.");
    return;
  }
  const fbApp = appMod.initializeApp(firebaseConfig);
  auth = authMod.getAuth(fbApp);
  db = fs.getFirestore(fbApp);

  authMod.onAuthStateChanged(auth, async user => {
    stop();
    if (!user) {
      S.user = null; S.role = null;
      setAcct(null);
      showSignin(S.signinMsg);
      S.signinMsg = "";
      return;
    }
    const email = (user.email || "").toLowerCase();
    if (!email.endsWith("@" + ALLOWED_DOMAIN) || !user.emailVerified) {
      await signOutNow("Sign-in must be a verified @" + ALLOWED_DOMAIN + " account. That account was signed out.");
      return;
    }
    S.user = { uid: user.uid, email };
    setAcct(email);
    showChecking();
    const run = S.run;
    const live = () => run === S.run && auth.currentUser === user;
    try { S.authSec = Number((await user.getIdTokenResult()).claims.auth_time) || 0; } catch (e) { S.authSec = 0; }
    if (!live()) return;
    const meRef = fs.doc(db, "loadout_users", user.uid), gateRef = fs.doc(db, "loadout_settings", "gate");
    let meSnap, gateSnap;
    try {
      [meSnap, gateSnap] = await Promise.all([fs.getDocFromServer(meRef), fs.getDocFromServer(gateRef)]);
    } catch (e) {
      if (!live()) return;
      console.warn(name + ": could not check access.", e);
      showError("Your access could not be checked. Check the connection, then try again.");
      return;
    }
    if (!live()) return;
    S.me = meSnap.exists() ? meSnap.data() : null;
    S.gate = gateSnap.exists() ? gateSnap.data() : null;
    if (isStale(S.me)) { await signOutNow("An admin signed you out. Sign in again."); return; }
    // As Backup Audits does it: a missing entry is written as tech, not confirmed, no apps, so the
    // person shows up on the Access Portal and an admin can turn this app on for them. A present
    // one only gets lastSeen and name refreshed. Failures are quiet.
    const nm = user.displayName || email.split("@")[0];
    if (meSnap.exists()) fs.updateDoc(meRef, { lastSeen: fs.serverTimestamp(), name: nm }).catch(e => console.warn(name + ": could not update lastSeen.", e));
    else fs.setDoc(meRef, { email, name: nm, role: "tech", active: true, confirmed: false, addedBy: "self-sign-in", addedAt: fs.serverTimestamp(), lastSeen: fs.serverTimestamp() })
      .catch(e => console.warn(name + ": could not add you to the roster.", e));
    // both docs watched while the page is open, so a switch an admin flips applies at once.
    // A "missing" answer from the local cache only says nothing is cached, so it is skipped.
    const watch = (ref, set, what) => S.unsubs.push(fs.onSnapshot(ref, s => {
      if (!live() || (!s.exists() && s.metadata.fromCache)) return;
      set(s.exists() ? s.data() : null);
      if (isStale(S.me)) { signOutNow("An admin signed you out. Sign in again."); return; }
      decide();
    }, e => console.warn(name + ": could not watch " + what + ".", e)));
    watch(meRef, d => { S.me = d; }, "your access");
    watch(gateRef, d => { S.gate = d; }, "the access default");
    decide();
  });
}
