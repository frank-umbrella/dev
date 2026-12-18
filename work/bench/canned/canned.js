// Canned Replies page code (0.3.0), for index.html and the guide page beside it. Kept out of the
// HTML so the Content-Security-Policy can refuse inline scripts. The replies themselves arrive from
// the database after sign-in (../gate.js); init() wires whatever was put in: a Copy button on every
// reply, and the "On this page" highlight. It returns a function that undoes both.
import { start } from "../gate.js?v=0.3.0";

function init(root) {
  const undo = [];

  // a Copy button on every reply block; it copies the exact visible text
  root.querySelectorAll(".replyblock").forEach(block => {
    const pre = block.querySelector("pre.reply");
    if (!pre) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = "Copy";
    btn.setAttribute("aria-label", "Copy this reply to the clipboard");
    block.appendChild(btn);
    btn.addEventListener("click", async () => {
      const text = pre.innerText.replace(/\s+$/, "");
      try {
        await navigator.clipboard.writeText(text);
      } catch (e) {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); } catch (e2) {}
        ta.remove();
      }
      btn.textContent = "Copied";
      btn.classList.add("copied");
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.textContent = "Copy"; btn.classList.remove("copied"); }, 1600);
    });
  });

  // "On this page": highlight the section in view
  const links = [...root.querySelectorAll("nav.toc a")];
  if (links.length && "IntersectionObserver" in window) {
    const byId = new Map(links.map(a => [a.getAttribute("href").slice(1), a]));
    const targets = [...byId.keys()].map(id => document.getElementById(id)).filter(Boolean);
    const setActive = id => { links.forEach(a => a.classList.remove("active")); const a = byId.get(id); if (a) a.classList.add("active"); };
    const obs = new IntersectionObserver(entries => {
      const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActive(visible[0].target.id);
    }, { rootMargin: "0px 0px -70% 0px", threshold: 0 });
    targets.forEach(t => obs.observe(t));
    undo.push(() => obs.disconnect());
  }

  return () => undo.forEach(f => f());
}

start({ app: "canned", docId: document.body.getAttribute("data-doc"), init });
