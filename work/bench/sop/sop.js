// SOP page code, for the library (index.html, 0.4.0) and each SOP page (0.2.0). Kept out of the
// HTML so the Content-Security-Policy can refuse inline scripts. The text arrives from the database
// after sign-in (../gate.js); init() wires what was put in: the contents highlight, and on an SOP
// page opened with ?print=1 (the library's Download PDF links) the print dialog. It returns a
// function that undoes the highlight.
import { start } from "../gate.js?v=0.4.0";

let printed = false;

function init(root) {
  const undo = [];

  // highlight the contents entry for the section in view
  const links = Array.from(root.querySelectorAll("nav.toc a"));
  if (links.length) {
    const byId = new Map(links.map(a => [a.getAttribute("href").slice(1), a]));
    const targets = Array.from(byId.keys()).map(id => document.getElementById(id)).filter(Boolean);
    let active = null;
    const setActive = a => {
      if (a === active) return;
      if (active) active.classList.remove("active");
      active = a;
      if (active) active.classList.add("active");
    };
    const onScroll = () => {
      let current = targets[0];
      for (const t of targets) {
        if (t.getBoundingClientRect().top <= 90) current = t; else break;
      }
      if (current) setActive(byId.get(current.id));
    };
    document.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    undo.push(() => document.removeEventListener("scroll", onScroll));
  }

  // ?print=1 opens the print dialog once, after the text is in and the fonts have loaded
  if (!printed && root.querySelector(".doc") && new URLSearchParams(location.search).has("print")) {
    printed = true;
    const go = () => setTimeout(() => window.print(), 250);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go();
  }

  return () => undo.forEach(f => f());
}

// the Download PDF button in the header (shown only while the text is in)
document.querySelectorAll("[data-print]").forEach(b => b.addEventListener("click", () => window.print()));

start({ app: "sop", docId: document.body.getAttribute("data-doc"), init });
