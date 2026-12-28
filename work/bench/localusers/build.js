// Local Users: the checks and the text handling, with no page code, so Node can test them
// (localusers.test.mjs). The PowerShell itself is not here: it arrives from the database after
// sign-in, as a template with {{NAMES}} that fillTemplate() replaces.

export const MAX_NAME = 20;          // Windows' limit for a local account name
export const MAX_PASSWORD = 127;
export const SHORT_PASSWORD = 12;

const BUILT_IN = ["administrator", "guest", "defaultaccount", "wdagutilityaccount", "system", "none"];
const KINDS = ["Users", "Administrators", "None"];

/* A single-quoted PowerShell string: nothing inside it is expanded, so $ and ` stay as typed.
   PowerShell also ends such a string at a curly single quote, so all of them are doubled. */
export function psQuote(s) {
  return "'" + String(s).replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&") + "'";
}
const psBool = b => b ? "$true" : "$false";

export function nameProblem(name) {
  if (!name) return "Enter a username.";
  if (name.length > MAX_NAME) return "Windows allows 20 characters at most. This has " + name.length + ".";
  const bad = name.match(/["/\\[\]:;|=,+*?<>@\u0000-\u001f]/);
  if (bad) return "Windows does not allow " + (bad[0] < " " ? "a tab or line break" : bad[0]) + " in a username.";
  if (name.endsWith(".")) return "A username cannot end with a period.";
  if (BUILT_IN.includes(name.toLowerCase())) return "Windows already uses this name. Choose another.";
  return "";
}
export function passwordProblem(pw) {
  if (!pw) return "Enter a password, or press Generate.";
  if (pw.length > MAX_PASSWORD) return "Windows allows 127 characters at most.";
  return "";
}
/* not a mistake, but worth knowing before the script reaches the PC */
export function passwordWarning(pw, name) {
  if (!pw) return "";
  if (pw !== pw.trim()) return "Starts or ends with a space.";
  if (name && name.length > 2 && pw.toLowerCase().includes(name.toLowerCase())) return "Contains the username, which many PCs refuse.";
  if (pw.length < SHORT_PASSWORD) return "Shorter than " + SHORT_PASSWORD + " characters.";
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length;
  if (kinds < 3) return "Some PCs want three of: lowercase, uppercase, number, symbol.";
  return "";
}

/* rows: [{ name, password, kind, neverExpires, cannotChange }]. A row with no name and no password is
   ignored. Returns one entry per row, in order: { blank, name, password, warning }, each a message or "". */
export function checkRows(rows) {
  const seen = new Map();
  rows.forEach(r => { const k = r.name.trim().toLowerCase(); if (k) seen.set(k, (seen.get(k) || 0) + 1); });
  return rows.map(r => {
    const name = r.name.trim();
    if (!name && !r.password) return { blank: true, name: "", password: "", warning: "" };
    return {
      blank: false,
      name: nameProblem(name) || (seen.get(name.toLowerCase()) > 1 ? "This username is in the list more than once." : ""),
      password: passwordProblem(r.password),
      warning: passwordWarning(r.password, name)
    };
  });
}

/* One pass with a function, so a password holding $& or {{USERS}} is never read as an instruction. */
export function fillTemplate(template, values) {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (all, k) => Object.prototype.hasOwnProperty.call(values, k) ? values[k] : all);
}

/* mask: hide the password of every row that is not shown on the page. For the preview only. */
export const STARS = "********";
export function usersBlock(rows, mask) {
  return rows.map(r => "        @{ Name = " + psQuote(r.name.trim()) +
    "; Password = " + (mask && !r.shown ? psQuote(STARS) : psQuote(r.password)) +
    "; Group = " + psQuote(KINDS.includes(r.kind) ? r.kind : "Users") +
    "; NeverExpires = " + psBool(r.neverExpires) +
    "; CannotChange = " + psBool(r.cannotChange) + " }").join("\n");
}

/* opts: { description, update, deleteFile, made, version, mask } */
export function buildScript(template, rows, opts) {
  return fillTemplate(template, {
    MADE: opts.made, VERSION: opts.version,
    DESCRIPTION: psQuote(opts.description),
    UPDATE: psBool(opts.update), DELETE_FILE: psBool(opts.deleteFile),
    USERS: usersBlock(rows, opts.mask)
  });
}

/* The file Windows PowerShell 5.1 reads correctly: a byte order mark, or it takes accented letters in a
   password for something else, and Windows line endings. */
export function fileText(script) {
  return "\ufeff" + script.replace(/\r?\n/g, "\r\n");
}

/* No 0 O 1 l I, so it can be read over the phone. One of each kind, then shuffled.
   By chance it can hold a short username, which many PCs refuse; then another is made. */
const SETS = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!#%+-=?@"];
function pick(n) {   // 0..n-1 without the lean toward low numbers a plain remainder has
  const b = new Uint32Array(1), top = Math.floor(0x100000000 / n) * n;
  do crypto.getRandomValues(b); while (b[0] >= top);
  return b[0] % n;
}
export function makePassword(name = "", length = 16) {
  const all = SETS.join(""), out = SETS.map(s => s[pick(s.length)]);
  while (out.length < length) out.push(all[pick(all.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = pick(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  const pw = out.join("");
  return passwordWarning(pw, name.trim()) ? makePassword(name, length) : pw;
}

/* A pasted column of names, or two columns (name, password) copied from a spreadsheet. */
export function parsePaste(text) {
  return text.split(/\r?\n/).map(l => l.split("\t")).filter(c => c[0].trim())
    .map(c => ({ name: c[0].trim(), password: c[1] || "" }));
}
