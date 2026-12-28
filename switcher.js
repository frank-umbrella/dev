/* App switcher for the internal apps on devriz.umbrellaautomation.com.
   One file, loaded by every app that hosts it (<script src="/switcher.js" defer>),
   so adding an app later is one entry in APPS below plus one init call in that app.

   Open it from the app's own mark at the top left: right-click with a mouse,
   press and hold (500 ms) on a touch screen, or ArrowDown / ContextMenu /
   Shift+F10 while the mark has focus. A plain click or tap on the mark does
   what it always did. Esc, a click or tap outside, or choosing a row closes it.
   A row opens its app in a new tab, so work in progress in this one is kept.
   Apps marked small: true share one row of icons at the very bottom; pointing at
   an icon, or reaching it with the keyboard, slides its name out beside it. A
   touch screen has no pointing, so there the name sits under the icon.

   The host app hands over what it already knows after sign-in; this file reads
   nothing from Firestore itself:
     Switcher.init({
       current: "maps",                     // key of the app this page is
       mark: document.querySelector(".brand"),
       isAdmin: () => S.role === "admin",   // value or function, asked on every open
       canOpen: key => ...,                 // function, asked on every open
       demo: true                           // optional: links to the other apps keep ?demo=1
     });
   Switcher.canOpenFrom(role, rosterEntry, gate) gives the usual canOpen: the same
   test as the Access Portal (an admin opens everything, a paused account nothing,
   the wall board account Loadout only, Maps only for the Maps roles; else the
   person's own switch, apps[key], if set; else loadout_settings/gate[key]; a
   missing gate key is OFF for CRM, Backup Audits, Canned Replies, SOPs, Local Users
   and LinkLock, and ON for the rest).
   Switcher.close() closes the panel (call it on sign-out).
   2026-12-28: Watchtower is on its own site and loads this file from here, so on
   another site than this file's own the rows get this file's site in front, and
   the panel follows that page's dark theme (html[data-theme="dark"]).

   A row the person cannot open is greyed and has no address anywhere in the page.
   The Access row is not drawn at all for anyone but an admin. */
(function () {
  "use strict";
  if (window.Switcher) return;

  var HOLD_MS = 500, MOVE_PX = 10;
  /* set only when the page is on another site than this file (Watchtower); currentScript is only known while this file first runs */
  var BASE = "";
  try {
    var from = new URL(document.currentScript.src).origin;
    if (from !== location.origin) BASE = from;
  } catch (e) {}

  function line(vb, body) { return '<svg viewBox="' + vb + '" aria-hidden="true" focusable="false">' + body + "</svg>"; }
  /* Each app's own mark, copied from its own page (Watchtower's is the line version of its tower). */
  var APPS = [
    { key: "inventory", name: "Loadout", href: "/loadout/", demo: true, color: "#1e6fd9",
      icon: line("0 0 64 64", '<rect x="8" y="20" width="48" height="34" rx="6" fill="none" stroke="currentColor" stroke-width="5"/><path d="M24 20v-6a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v6" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M8 35h48" stroke="currentColor" stroke-width="4"/><rect x="27" y="31" width="10" height="8" rx="2" fill="currentColor"/>') },
    { key: "maps", name: "Maps", href: "/loadout/maps/", demo: true, color: "#1e6fd9",
      icon: line("0 0 48 48", '<path fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round" d="M6 12l12-5 12 5 12-5v29l-12 5-12-5-12 5z M18 7v29 M30 12v29"/>') },
    { key: "crm", name: "CRM", href: "/crm/", demo: true, color: "#1e6fd9", defOff: true,
      icon: line("0 0 48 48", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="42" height="30" rx="5" stroke-width="3.5"/><circle cx="16" cy="21" r="4.5" stroke-width="3.2"/><path d="M8.5 33c1.4-3.6 4.2-5.4 7.5-5.4s6.1 1.8 7.5 5.4" stroke-width="3.2"/><path d="M28 19h10M28 25h10M28 31h6" stroke-width="3.2"/></g>') },
    { key: "backups", name: "Backup Audits", href: "/backups/", color: "#1f9d8f", defOff: true,
      icon: line("4 4 24 24", '<path d="M16 6l8 3v6c0 5-3.4 8.6-8 11-4.6-2.4-8-6-8-11V9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 16l3 3 5-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>') },
    /* 2026-12-18: the bench tools whose text lives in the database (work/bench/gate.js), off until an admin turns them on */
    { key: "canned", name: "Canned Replies", href: "/work/bench/canned/", color: "#1e6fd9", defOff: true, small: true,
      icon: line("4 3 76 76", '<g fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="14" width="64" height="42" rx="11"/><path d="M26 56 L26 68 L38 56"/><path d="M38 28 L28 36 L38 44"/><path d="M28 36 H52 C58 36 58 42 58 48"/></g>') },
    { key: "sop", name: "SOPs", href: "/work/bench/sop/", color: "#1e6fd9", defOff: true, small: true,
      icon: line("5 4 76 76", '<g fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10 H52 L64 22 V74 H22 Z"/><path d="M52 10 V22 H64"/><path d="M30 32 H54"/><path d="M30 44 H54"/><path d="M30 56 H46"/></g>') },
    { key: "localusers", name: "Local Users", href: "/work/bench/localusers/", color: "#1e6fd9", defOff: true, small: true,
      icon: line("0 0 24 24", '<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></g>') },
    /* LinkLock 0.3.0: the staff page (the public page at /linklock/ needs no sign-in and has no switcher). The lock from its 0.6.1 mark, with the link in its body. */
    { key: "linklock", name: "LinkLock", href: "/linklock/dash/", demo: true, color: "#1e6fd9", defOff: true, small: true,
      icon: line("3.5 2.25 25 25", '<path d="M11 14V9a5 5 0 0 1 10 0v5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><rect x="7" y="14" width="18" height="13" rx="2.5" fill="currentColor"/><g transform="translate(9.4 13.9) scale(0.55)" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></g>') },
    /* separate site with no switch on the Access Portal yet: open to every signed-in staff member */
    { key: "watchtower", name: "Watchtower", href: "https://watchtower.umbrellaautomation.com/", color: "#0a6b6b", always: true,
      icon: line("0 0 48 48", '<g fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 18V8h6v5h5V8h6v5h5V8h6v10z"/><path d="M14 18v24h20V18"/><path d="M20 42v-7a4 4 0 0 1 8 0v7"/></g>') },
    { key: "access", name: "Access", href: "/access/", demo: true, color: "#1e6fd9", adminOnly: true,
      icon: line("0 0 24 24", '<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="16.5" r="4.5"/><path d="M10.7 13.3 20 4M16.5 7.5l3 3M13.5 10.5l2 2"/></g>') }
  ];
  var MAPS_ROLES = ["admin", "manager", "warehouse", "tech", "accounting"];

  var CSS =
    ".sw-mark{position:relative;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;-webkit-user-drag:none;touch-action:manipulation}" +
    ".sw-mark::after{content:'';position:absolute;left:0;right:0;bottom:3px;height:3px;border-radius:2px;background:var(--sw-c,#1e6fd9);transform:scaleX(0);transform-origin:left;transition:transform 0s;pointer-events:none}" +
    ".sw-mark svg{transition:opacity " + HOLD_MS + "ms linear}" +
    ".sw-mark.sw-holding svg{opacity:.4}" +
    ".sw-mark.sw-holding::after{transform:scaleX(1);transition:transform " + HOLD_MS + "ms linear}" +
    ".sw-mark:focus-visible{outline:2px solid var(--sw-c,#1e6fd9);outline-offset:2px}" +
    "@media (pointer:coarse){.sw-mark{min-height:44px}}" +
    ".sw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" +
    ".sw-panel{position:fixed;z-index:2147483000;top:0;left:8px;width:min(340px,calc(100vw - 16px));box-sizing:border-box;margin:0;padding:6px;" +
      "background:#fff;color:#1a2233;border:1px solid #dde3ea;border-radius:8px;box-shadow:0 10px 28px rgba(26,34,51,.18);" +
      "font-family:'Segoe UI',system-ui,-apple-system,Helvetica,Arial,sans-serif;line-height:1.2;text-align:left;" +
      "visibility:hidden;opacity:0;transform:translateY(-14px);transition:opacity .18s ease,transform .18s ease,visibility 0s linear .18s}" +
    "@supports ((backdrop-filter:blur(12px)) or (-webkit-backdrop-filter:blur(12px))){.sw-panel{background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}}" +
    ".sw-panel.sw-open{visibility:visible;opacity:1;transform:none;transition-delay:0s}" +
    ".sw-panel:focus{outline:none}" +
    ".sw-panel ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}" +
    ".sw-panel li{margin:0;padding:0}" +
    ".sw-row{display:flex;align-items:center;gap:8px;box-sizing:border-box;width:100%;min-height:52px;padding:6px 10px;border-radius:6px;background:transparent;" +
      "color:#1a2233;font:inherit;font-weight:700;font-size:19px;letter-spacing:.01em;text-decoration:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}" +
    ".sw-row svg{flex:none;display:block;width:26px;height:26px;color:var(--sw-c)}" +
    ".sw-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    "a.sw-row{cursor:pointer}" +
    "a.sw-row:hover{background:#e8f0fc}" +
    "a.sw-row:focus-visible{outline:2px solid #1e6fd9;outline-offset:-2px;background:#e8f0fc}" +
    ".sw-row.sw-here{background:#f1f4f8;box-shadow:inset 3px 0 0 var(--sw-c)}" +
    ".sw-row.sw-off{background:#eef1f5;color:#5f6875;cursor:not-allowed}" +
    ".sw-row.sw-off svg{color:#5f6875}" +
    /* Each icon has a slot as wide as its own icon and name (li::after holds that width open), so only
       the icon pointed at moves: it slides left inside its slot and the others stay where they are. */
    ".sw-panel ul.sw-minis{flex-flow:row wrap;gap:2px;margin-top:6px;padding-top:6px;border-top:1px solid #dde3ea}" +
    ".sw-minis li{flex:1 1 auto;min-width:0;display:grid}" +
    ".sw-minis li::after{content:attr(data-name);height:0;overflow:hidden;visibility:hidden;white-space:nowrap;padding:0 4px 0 35px;font-weight:700;font-size:14px}" +
    ".sw-minis .sw-row{justify-content:center;gap:0;min-height:44px;padding:6px 4px;font-size:14px;letter-spacing:0}" +
    ".sw-minis .sw-row svg{width:24px;height:24px}" +
    ".sw-minis .sw-row.sw-here{box-shadow:inset 0 -3px 0 var(--sw-c)}" +
    /* kept with reduced motion on: a short reveal in place, asked for by the owner */
    ".sw-name{display:grid;grid-template-columns:0fr;opacity:0;transition:grid-template-columns .2s ease,opacity .2s ease}" +
    ".sw-name>span{transition:padding-left .2s ease}" +
    ".sw-minis .sw-row:hover .sw-name,.sw-minis .sw-row:focus-visible .sw-name{grid-template-columns:1fr;opacity:1}" +
    ".sw-minis .sw-row:hover .sw-name>span,.sw-minis .sw-row:focus-visible .sw-name>span{padding-left:7px}" +
    "@media (hover:none){.sw-minis li{flex-basis:0}.sw-minis li::after{display:none}.sw-minis .sw-row{flex-direction:column;gap:4px;min-height:56px;padding:6px 2px;font-size:12px}" +
      ".sw-minis .sw-row .sw-name{grid-template-columns:1fr;opacity:1;max-width:100%}.sw-minis .sw-row .sw-name>span{padding-left:0}}" +
    "@media (prefers-reduced-motion:reduce){.sw-panel,.sw-panel.sw-open{transition:none;transform:none}.sw-mark svg,.sw-mark::after,.sw-mark.sw-holding::after{transition:none}}";

  /* Added only on another site (BASE): nothing here reaches the apps on this file's own site. */
  var DARK = 'html[data-theme="dark"] ', LIT = "color-mix(in srgb,var(--sw-c,#1e6fd9) 50%,#fff)";
  var AWAY_CSS =
    "#swHelp{top:0;left:0}" +
    "a.sw-row:hover{text-decoration:none}" +
    DARK + ".sw-panel{background:#161c28;color:#f1f5f9;border-color:#334155;box-shadow:0 10px 28px rgba(0,0,0,.5)}" +
    DARK + ".sw-row{color:#f1f5f9}" +
    DARK + ".sw-row svg{color:#93c5fd;color:" + LIT + "}" +
    DARK + '.sw-row svg g[stroke="#fff"]{stroke:#161c28}' +
    DARK + "a.sw-row:hover," + DARK + "a.sw-row:focus-visible{background:#24344f;outline-color:#93c5fd}" +
    DARK + ".sw-row.sw-here{background:#1f2738;box-shadow:inset 3px 0 0 #93c5fd;box-shadow:inset 3px 0 0 " + LIT + "}" +
    DARK + ".sw-row.sw-off{background:#1b2230;color:#94a3b8}" +
    DARK + ".sw-row.sw-off svg{color:#94a3b8}" +
    DARK + ".sw-panel ul.sw-minis{border-top-color:#334155}" +
    DARK + ".sw-mark::after{background:#93c5fd;background:" + LIT + "}" +
    DARK + ".sw-mark:focus-visible{outline-color:#93c5fd;outline-color:" + LIT + "}";

  var opt = null, mark = null, panel = null, list = null, minis = null, isOpen = false, styled = false;
  var holdT = null, sx = 0, sy = 0, suppress = false;

  function val(v) { return typeof v === "function" ? v() : v; }
  function appOf(key) { for (var i = 0; i < APPS.length; i++) if (APPS[i].key === key) return APPS[i]; return null; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function canOpenFrom(role, me, gate) {
    return function (key) {
      var a = appOf(key);
      if (role === "admin") return true;
      if (!role || role === "none") return false;
      if (a && a.always) return true;
      if (key === "access") return false;
      if (role === "board") return key === "inventory";
      if (key === "maps" && MAPS_ROLES.indexOf(role) === -1) return false;
      if (me && me.apps && typeof me.apps === "object" && key in me.apps) return me.apps[key] === true;
      if (gate && key in gate) return gate[key] === true;
      return !(a && a.defOff);
    };
  }

  function addStyle() {
    if (styled) return;
    styled = true;
    var s = document.createElement("style");
    s.id = "sw-style";
    s.textContent = BASE ? CSS + AWAY_CSS : CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  function build() {
    panel = document.createElement("nav");
    panel.className = "sw-panel";
    panel.id = "swPanel";
    panel.setAttribute("aria-label", "Switch apps");
    panel.tabIndex = -1;
    list = document.createElement("ul");
    panel.appendChild(list);
    minis = document.createElement("ul");
    minis.className = "sw-minis";
    panel.appendChild(minis);
    document.body.appendChild(panel);
    panel.addEventListener("click", function (e) {
      var a = e.target.closest ? e.target.closest("a.sw-row") : null;
      if (a) { close(false); return; }
      if (e.target.closest && e.target.closest(".sw-off")) e.preventDefault();
    });
    panel.addEventListener("contextmenu", function (e) { if (e.target.closest && e.target.closest(".sw-off")) e.preventDefault(); });
    panel.addEventListener("focusout", function (e) {
      var n = e.relatedTarget;
      if (isOpen && n && !panel.contains(n) && n !== mark) close(false);
    });
  }

  /* Rows are drawn fresh on every open, so a switch flipped on the Access page shows the next time. */
  function render() {
    var admin = !!val(opt.isAdmin), html = "", small = "";
    function add(a, s) { if (a.small) small += '<li data-name="' + esc(a.name) + '">' + s + "</li>"; else html += "<li>" + s + "</li>"; }
    APPS.forEach(function (a) {
      if (a.adminOnly && !admin) return;
      var st = ' style="--sw-c:' + a.color + '"', name = "<span>" + esc(a.name) + "</span>", inner = a.icon + (a.small ? '<span class="sw-name">' + name + "</span>" : name);
      if (a.key === opt.current) {
        add(a, '<div class="sw-row sw-here" aria-current="page"' + st + ">" + inner + "</div>");
        return;
      }
      var ok = admin || a.always || (!a.adminOnly && !!opt.canOpen(a.key));
      if (ok) {
        var href = (a.href.charAt(0) === "/" ? BASE : "") + a.href + (opt.demo && a.demo ? "?demo=1" : "");
        add(a, '<a class="sw-row" target="_blank" rel="noopener" href="' + esc(href) + '"' + st + ">" + inner + "</a>");
      } else {
        add(a, '<div class="sw-row sw-off" role="link" aria-disabled="true"' + st + ">" + inner + '<span class="sw-sr">, not open to you</span></div>');
      }
    });
    list.innerHTML = html;
    minis.innerHTML = small;
  }

  function place() {
    if (!mark) return;
    var r = mark.getBoundingClientRect();
    /* from the mark itself: a page's <header> can hold much more than the bar (SOPs, Canned Replies) */
    var top = r.bottom + 4;
    /* Watchtower's text size setting is a CSS zoom on body, which scales the panel too (1 everywhere else) */
    var z = parseFloat(getComputedStyle(document.body).zoom) || 1;
    panel.style.maxWidth = z === 1 ? "" : (window.innerWidth - 16) / z + "px";
    var w = Math.min(340 * z, window.innerWidth - 16);
    var left = Math.max(8, Math.min(r.left - 8, window.innerWidth - w - 8));
    panel.style.top = Math.round(Math.max(0, top) / z) + "px";
    panel.style.left = Math.round(left / z) + "px";
  }

  function rows() { return Array.prototype.slice.call(panel.querySelectorAll("a.sw-row")); }
  function focusRow(i) {
    var r = rows();
    if (r.length) r[(i + r.length) % r.length].focus(); else panel.focus();
  }
  function visible() { return !!(mark && mark.isConnected && mark.getClientRects().length); }

  function open(byKey) {
    if (!opt || !visible()) return;
    clearHold();
    if (!isOpen) {
      render();
      place();
      isOpen = true;
      panel.classList.add("sw-open");
      mark.setAttribute("aria-expanded", "true");
    }
    if (byKey) focusRow(0); else panel.focus({ preventScroll: true });
  }
  function close(returnFocus) {
    if (!isOpen) return;
    isOpen = false;
    panel.classList.remove("sw-open");
    if (mark) mark.setAttribute("aria-expanded", "false");
    if (returnFocus && mark) mark.focus();
  }
  function clearHold() {
    if (holdT) { clearTimeout(holdT); holdT = null; }
    if (mark) mark.classList.remove("sw-holding");
  }

  function wire(m) {
    var a = appOf(opt.current);
    m.classList.add("sw-mark");
    m.style.setProperty("--sw-c", a ? a.color : "#1e6fd9");
    m.setAttribute("aria-haspopup", "true");
    m.setAttribute("aria-expanded", "false");
    m.setAttribute("aria-controls", "swPanel");
    m.setAttribute("draggable", "false");
    var isLink = m.tagName === "A" && m.hasAttribute("href");
    if (!isLink && !m.hasAttribute("tabindex")) { m.tabIndex = 0; m.setAttribute("role", "button"); }
    if (!document.getElementById("swHelp")) {
      var h = document.createElement("span");
      h.id = "swHelp"; h.className = "sw-sr";
      h.textContent = "Right-click, press and hold, or press the down arrow to switch apps.";
      document.body.appendChild(h);
    }
    var d = m.getAttribute("aria-describedby");
    if (!d || d.split(" ").indexOf("swHelp") === -1) m.setAttribute("aria-describedby", (d ? d + " " : "") + "swHelp");

    m.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      suppress = false;
      if (e.pointerType === "mouse") { if (isOpen) { suppress = true; close(false); } return; }
      if (isOpen) { suppress = true; close(false); return; }
      sx = e.clientX; sy = e.clientY;
      m.classList.add("sw-holding");
      holdT = setTimeout(function () { holdT = null; suppress = true; open(false); }, HOLD_MS);
    });
    m.addEventListener("pointermove", function (e) {
      if (holdT && Math.hypot(e.clientX - sx, e.clientY - sy) > MOVE_PX) clearHold();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { m.addEventListener(t, clearHold); });
    /* capture: a hold or a close-by-click must not also follow the link or run the host's own click */
    m.addEventListener("click", function (e) {
      if (!suppress) return;
      suppress = false;
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    m.addEventListener("contextmenu", function (e) { e.preventDefault(); clearHold(); suppress = false; open(false); });
    m.addEventListener("selectstart", function (e) { e.preventDefault(); });
    m.addEventListener("dragstart", function (e) { e.preventDefault(); });
    m.addEventListener("keydown", function (e) {
      if (isOpen) return;
      var k = e.key;
      if (k === "ArrowDown" || k === "ContextMenu" || (e.shiftKey && k === "F10") || (!isLink && (k === "Enter" || k === " "))) {
        e.preventDefault(); e.stopPropagation(); open(true);
      }
    });
  }

  /* window, capture: runs before the host's own Escape and arrow-key handling */
  window.addEventListener("keydown", function (e) {
    if (!isOpen) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (!panel.contains(document.activeElement)) return;
    var r = rows(), i = r.indexOf(document.activeElement);
    if (minis.contains(document.activeElement) && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault(); e.stopPropagation(); focusRow(e.key === "ArrowRight" ? i + 1 : i - 1); return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); focusRow(i + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); focusRow(i < 0 ? -1 : i - 1); }
    else if (e.key === "Home") { e.preventDefault(); e.stopPropagation(); focusRow(0); }
    else if (e.key === "End") { e.preventDefault(); e.stopPropagation(); focusRow(-1); }
  }, true);
  document.addEventListener("pointerdown", function (e) {
    if (isOpen && !panel.contains(e.target) && !(mark && mark.contains(e.target))) close(false);
  }, true);
  window.addEventListener("resize", function () { if (isOpen) place(); });
  window.addEventListener("scroll", function () { if (isOpen) { if (visible()) place(); else close(false); } }, true);

  function init(o) {
    if (!o || !o.current || typeof o.canOpen !== "function") return;
    var m = typeof o.mark === "string" ? document.querySelector(o.mark) : o.mark;
    if (!m) return;
    addStyle();
    if (!panel) build();
    close(false);
    opt = { current: o.current, isAdmin: o.isAdmin, canOpen: o.canOpen, demo: !!o.demo };
    if (m !== mark) { mark = m; wire(m); }
  }

  window.Switcher = { init: init, close: function () { close(false); }, canOpenFrom: canOpenFrom, apps: function () { return APPS.map(function (a) { return a.key; }); } };
})();
