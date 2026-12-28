// Turns a workbook read by xlsx.js into rows for the CRM (CRM 0.9.0, plan step 4c).
// Pure logic: no page, no network, no logging. Tested in crm/import-test with plain node.
//
// matchWorkbook(book) returns
//   { clientName, clientId, profile, rows, notes, left, secrets }
//   rows / profile: { key, sec, v: { column: text }, pw: { column: { flag, off, info } }, warn: [text], sheet, row }
//   secrets: Map "key|column" -> the password itself. This is the ONLY place a password value goes.
//     Everything else in the result may be drawn on the page.
//   left: every filled cell that was not placed: { sheet, r, c, text, masked, under, why, bucket }.
//     A cell that may hold a password has masked: true and text: "".
//
// The first real sheet has not been seen yet (2026-12-27). When one arrives, the headings to add
// go in the table below and nowhere else.

/* ==================================================================================
   THE HEADING TABLE. Extend this when a real sheet uses words that are not here.
   Write everything the way norm() leaves it: lower case, no punctuation, "and" for "&",
   "wifi" for "Wi-Fi", "365" for "Office 365", "license" for "licence", "email" for "e-mail".
     to        the CRM section the rows go to (null: the CRM has no place for it; none at present)
     sheets    tab names that mean this section even without a heading
     headings  the title above the table
     cols      CRM column -> column headings. Names starting with _ are parts put together below.
     form      the section may also be written as "label, value" pairs instead of a table
     loose     in a form of items, the column for a value whose label is only the item's name
     secret    words that mean a secret in this section only
   ================================================================================== */
export const TABLE = {
  computers: { to: "computers", title: "Computers",
    sheets: ["computers", "workstations"],
    headings: ["computers", "computer", "workstations", "office computers", "computer list", "servers and workstations", "computers and servers", "pcs", "desktops and laptops"],
    cols: {
      name: ["computer name", "computer", "pc name", "pc", "workstation", "workstation name", "machine name", "machine", "hostname", "host name", "device name", "name"],
      lmi: ["logmein name", "logmein", "lmi name", "lmi", "logmein computer name", "logmein description", "remote access name"],
      location: ["location", "room", "office", "desk", "area", "where"],
      user: ["local user", "local username", "local account", "local login", "username", "user name", "user", "login", "login name", "windows user"],
      pw: ["local password", "password", "local pw", "pw", "windows password", "pc password", "computer password"],
      ip: ["ip address", "ip", "static ip", "local ip", "internal ip"]
    } },
  admin: { to: "admin-accounts", title: "Administrator accounts",
    sheets: ["administrator accounts", "admin accounts"],
    headings: ["administrator accounts", "administrator account", "admin accounts", "administrator logins", "admin logins", "administrators", "administrator", "admin account", "server administrator accounts", "domain administrator accounts"],
    cols: {
      name: ["description", "account description", "account name", "account", "purpose", "used for", "system", "service", "name"],
      type: ["account type", "type"],
      user: ["username", "user name", "user", "login", "login name", "user id", "email address", "email"],
      pw: ["password", "pw", "admin password"],
      twofa: ["2fa", "mfa", "two factor", "two factor authentication", "two step verification", "2 step verification", "multi factor authentication", "2fa status", "mfa status", "2fa enabled", "mfa enabled"],
      method: ["method and app", "2fa method", "mfa method", "method", "authenticator", "authenticator app", "2fa app", "mfa app", "2fa type", "mfa type"],
      device: ["2fa device", "mfa device", "device", "2fa phone", "mfa phone", "authenticator device"],
      checked: ["last checked", "2fa last checked", "checked", "date checked", "verified", "last verified"],
      codes: ["backup codes", "backup code", "recovery codes", "recovery code", "2fa backup codes", "mfa backup codes"]
    } },
  staff: { to: "staff-accounts", title: "Employee accounts",
    sheets: ["employee accounts", "staff accounts", "user accounts"],
    headings: ["employee accounts", "employee account", "staff accounts", "user accounts", "employee logins", "staff logins", "user logins", "employees", "users"],
    cols: {
      name: ["person", "employee name", "employee", "staff name", "staff member", "staff", "full name", "display name", "user full name", "name", "description"],
      _first: ["first name", "first", "given name"], _last: ["last name", "last", "surname"],
      type: ["account type", "type"],
      user: ["username", "user name", "user", "login", "login name", "user id", "email address", "email", "365 email", "365 username", "upn"],
      pw: ["password", "pw", "365 password", "email password", "domain password"],
      twofa: "admin", method: "admin", device: "admin", checked: "admin", codes: "admin"
    } },
  accounts365: { to: "staff-accounts", title: "365 accounts", type: "365 Account",
    sheets: ["accounts", "365 accounts", "365", "email accounts", "account list"],
    headings: ["accounts", "365 accounts", "365 account", "email accounts", "365 users"],
    cols: { name: "staff", _first: "staff", _last: "staff", type: "staff", user: "staff", pw: "staff", twofa: "admin", method: "admin", device: "admin", checked: "admin", codes: "admin" } },
  wifi: { to: "network", title: "Wireless", form: "record", prefix: "Wi-Fi: ",
    sheets: ["wireless", "wifi"],
    headings: ["wireless", "wifi", "wireless network", "wireless networks", "wifi network", "wifi networks", "wireless information", "wireless access"],
    cols: {
      name: ["ssid", "network name", "wireless name", "wifi name", "ssid name", "wireless network name", "wifi network name", "network", "name"],
      ip: ["ip address", "ip"],
      user: ["username", "user name", "user", "login"],
      pw: ["password", "key", "pw", "passphrase", "passcode", "wireless password", "wifi password", "wireless key", "wifi key", "network key", "security key", "wpa key", "wpa2 key", "psk"],
      notes: ["security", "security type", "encryption", "encryption type", "type", "notes", "note", "band", "location"]
    } },
  network: { to: "network", title: "Network and ISP", form: "items",
    sheets: ["network", "network and isp"],
    headings: ["network and isp", "network isp", "network and internet", "network information", "isp and network", "network", "networking", "internet and network", "network equipment", "isp information", "network devices"],
    cols: {
      name: ["item", "equipment", "network device", "device", "hardware", "component", "description", "name"],
      ip: ["ip address", "ip", "static ip", "lan ip", "internal ip", "management ip", "external ip", "wan ip", "public ip", "address"],
      user: ["username", "user name", "user", "login", "login name", "admin user"],
      pw: ["password", "pw", "admin password", "login password"],
      notes: ["notes", "note", "comments", "comment", "details", "make and model", "model", "provider"]
    } },
  devices: { to: "devices", title: "Office devices",
    sheets: ["office devices", "devices", "printers", "printers and scanners"],
    headings: ["office devices", "devices", "printers", "printers and scanners", "printers scanners and similar", "other devices", "printer", "peripherals"],
    cols: {
      name: ["make and model", "make model", "device", "device name", "printer", "printer name", "name", "description"],
      _make: ["make", "manufacturer", "brand"], _model: ["model", "model number", "model no"],
      conn: ["connection type", "connection", "connected by", "interface", "usb or network"],
      ip: ["static ip", "ip address", "ip", "static ip address"],
      location: ["location", "room", "office", "area", "where"],
      func: ["function", "device type", "type", "purpose", "use"],
      pw: ["password", "pw", "admin password", "device password", "login password"]
    } },
  contacts: { to: "contacts", title: "Employee contacts",
    sheets: ["employee contacts", "contacts", "staff contacts", "staff directory", "directory", "employee directory"],
    headings: ["employee contacts", "contacts", "staff contacts", "staff directory", "client contacts", "employee directory", "contact list", "office contacts"],
    cols: {
      name: ["first name", "first", "given name"], last: ["last name", "last", "surname", "family name"],
      _full: ["name", "full name", "employee name", "employee", "contact", "contact name", "staff name", "person"],
      mobile: ["mobile", "cell", "cell phone", "mobile phone", "mobile number", "cell number", "cellphone"],
      office: ["office", "office phone", "work phone", "phone", "phone number", "telephone", "direct", "direct line", "office number", "extension", "ext"],
      email: ["email", "email address", "work email"],
      title: ["title", "job title", "position", "role"]
    } },
  domains: { to: "domains", title: "Domain and hosting", form: "record",
    sheets: ["domain and hosting", "domains and hosting", "domain hosting", "domains", "domain", "hosting"],
    headings: ["domain and hosting", "domains and hosting", "domain hosting", "domains", "domain", "hosting", "domain registrar", "web hosting", "website hosting", "domain information", "hosting information"],
    cols: {
      name: ["domain", "domain name", "website", "site", "url", "web address", "service", "name"],
      registrar: ["registrar", "domain registrar", "registered with", "registrar name", "hosting provider", "hosting company", "host", "provider", "company"],
      user: ["username", "user name", "user", "login", "login name", "account", "email", "user id"],
      pw: ["password", "pw", "registrar password", "hosting password", "login password"],
      expires: ["expires", "expiration", "expiration date", "expiry", "expiry date", "renewal", "renewal date", "renews", "expires on"]
    } },

  drives: { to: "drives", title: "Mapped drives", form: "items", loose: "path",
    sheets: ["mapped drives"],
    headings: ["mapped drives", "mapped drive", "network drives", "shared drives", "drive mappings", "drive mapping", "shared folders"],
    cols: {
      name: ["drive letter", "drive", "letter", "mapped drive", "drive name", "label", "share name", "description", "name"],
      path: ["path", "unc path", "share", "folder", "network path", "drive path", "location", "share path", "unc"],
      user: ["username", "user name", "user", "login", "login name", "connect as"],
      pw: ["password", "pw", "credentials", "drive password", "share password", "login password"],
      notes: ["notes", "note", "comments", "comment", "details", "who has access", "used by"]
    } },
  apps: { to: "apps", title: "Applications and licence keys", secret: ["license", "serial", "serial number", "activation"],
    sheets: ["applications", "software"],
    headings: ["applications and license keys", "applications", "application", "software", "license keys", "applications and licenses", "software licenses", "software and licenses", "programs", "licenses", "applications license keys"],
    cols: {
      name: ["application", "application name", "software", "program", "software name", "product", "product name", "name", "description"],
      version: ["version", "edition", "release"],
      vendor: ["vendor", "publisher", "manufacturer", "company", "developer"],
      seats: ["seats", "quantity", "qty", "license count", "license quantity", "number of licenses", "number of seats", "users", "licenses"],
      user: ["user", "username", "user name", "assigned to", "licensed to", "registered to", "installed on", "account", "login"],
      pw: ["license key", "license", "product key", "key", "serial", "serial number", "license number", "activation key", "activation code"],
      notes: ["notes", "note", "comments", "comment", "details", "license type", "type"]
    } },
  support: { to: "support", title: "Support numbers", form: "items", loose: "phone",
    sheets: ["support numbers"],
    headings: ["support numbers", "support number", "support phone numbers", "support contacts", "vendor support", "tech support numbers", "vendor contacts", "support", "vendors", "technical support"],
    cols: {
      name: ["company", "vendor", "support for", "company name", "vendor name", "service", "product", "name"],
      phone: ["support number", "support phone", "phone number", "phone", "number", "telephone", "support line", "toll free"],
      account: ["account number", "customer number", "customer id", "account", "account id", "contract number", "client number"],
      website: ["website", "web site", "url", "web address", "support website", "portal", "support portal", "site"],
      notes: ["notes", "note", "comments", "comment", "details", "support email", "email", "hours"]
    } }
};
/* whole tabs that are listed as not imported without looking for sections in them */
export const WHOLE_SHEETS = [
  { bucket: "projects", title: "Project Progress", sheets: ["project progress", "projects", "project tracker", "project"] },
  { bucket: "lists", title: "Drop-down lists (SheetData)", sheets: ["sheetdata", "sheet data", "lists", "dropdowns", "drop downs", "data validation"] }
];
/* labels of the client profile, which is written as "label, value" */
export const PROFILE = {
  headings: ["client information", "client profile", "client info", "client", "office information", "general information", "office information", "company information", "profile", "client details", "office network information", "office network info"],
  labels: {
    _client: ["client name", "client", "company", "company name", "office name", "practice name", "business name", "customer", "customer name"],
    _id: ["internal client id", "client id", "client code", "internal id", "client number"],
    address: ["address", "street address", "office address", "location", "street"], _address2: ["address 2", "address line 2", "suite"],
    _city: ["city", "city state zip", "city state", "city and state"], _state: ["state"], _zip: ["zip", "zip code", "postal code"],
    phone: ["phone", "phone number", "main phone", "office phone", "telephone", "main number", "office number"],
    contract: ["contract type", "contract", "agreement", "agreement type", "service plan"],
    isp: ["internet provider", "isp", "internet service provider", "internet", "isp name"],
    emailhost: ["email provider", "email host", "email hosting", "email platform", "email", "email service", "mail provider"],
    server: ["server name", "server", "main server", "file server"],
    workgroup: ["workgroup or domain", "workgroup domain", "domain workgroup", "domain or workgroup", "workgroup", "domain name", "domain", "workgroup name", "local domain", "active directory domain", "ad domain"],
    backup: ["server backup", "backup", "backups", "backup type", "backup provider", "backup solution", "backup software"]
  }
};
/* A heading with one of these words is treated as holding secrets: its cells are never shown. */
export const SECRET_WORDS = /\b(passwords?|passwd|pass|passcodes?|passphrases?|passkeys?|pwds?|pws?|pins?|psk|secrets?|tokens?|credentials?|keys?|combination|combo|logins? (info|information|details)|serial key|activation|codes?)\b/;
const NOT_SECRET = /^(zip|postal|area|country|error|zip or postal|city state zip) codes?$/;
/* headings about a password that are not the password */
const ABOUT_PASSWORD = /\b(hint|expires?|expiry|expiration|changed|change|date|policy|reset|manager|last|length|rotation|age)\b/;
/* what people type when there is no password */
const PLACEHOLDER = /^(n\/?a|n\.a\.?|none|no|nil|null|tbd|tba|unknown|blank|empty|not set|not needed|not applicable|no password|no pw|same|same as (above|below|before)|as above|ditto|see .{1,60}|ask .{1,60}|x{1,4}|\?+|[-–—_.\s"']+|[*•●]+|#+|pending|removed|disabled|redacted|hidden|password|pw)$/i;
export const MAX_PASSWORD = 2000;   /* crm-worker refuses more (MAX_VALUE in worker/src/index.js) */
export const MAX_TEXT = 500;        /* the database rules refuse more */

/* a column given as a string borrows the list of that section */
Object.values(TABLE).forEach(d => Object.keys(d.cols).forEach(k => { if (typeof d.cols[k] === "string") d.cols[k] = TABLE[d.cols[k]].cols[k]; }));

/* ---------------- words ---------------- */
/* remembers what it worked out, only while one workbook is being matched: cells may hold passwords */
let memo = null;
export function norm(t) {
  if (!memo) return norm0(t);
  let n = memo.get(t); if (n === undefined) memo.set(t, n = norm0(t));
  return n;
}
function norm0(t) {
  return String(t).slice(0, 300).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&|\+/g, " and ").replace(/wi[\s-]?fi/g, "wifi").replace(/e-mail/g, "email").replace(/log\s?me\s?in/g, "logmein")
    .replace(/licence/g, "license").replace(/\b(microsoft|office|ms)\s?365\b|\b[om]365\b/g, "365").replace(/2-(fa|step)/g, "2$1").replace(/2step/g, "2 step")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
const outOfParens = t => String(t).slice(0, 300).replace(/\([^)]*\)/g, " ");
const forms = t => { const a = norm(t), b = norm(outOfParens(t)); return a === b || !b ? [a] : [a, b]; };
const words = s => s ? s.split(" ").length : 0;
const holds = (text, phrase) => (" " + text + " ").includes(" " + phrase + " ");
export function secretLabel(t, extra) {
  if (String(t).length > 80) return false;
  const n = norm(t);
  return (SECRET_WORDS.test(n) && !NOT_SECRET.test(n)) || !!(extra && extra.some(x => holds(n, x)));
}
/* "Username / Password": two things in one column, so neither can be taken safely */
const combined = t => /[\/&,+|\n]|\band\b/i.test(t) && /\b(user|username|login|email|id)\b/.test(norm(t)) && /\b(pass|password|pw|pwd|pin)\b/.test(norm(t));
/* Text that spells out a password inside a sentence: "pw: abc", "password is abc1", "pin 1234" */
export function mayHoldSecret(t) {
  const s = String(t);
  return /\b(pass\s?words?|passwd|passcodes?|passphrases?|pass|pwd?s?|pins?|psk|keys?|tokens?|secrets?|credentials?|codes?)\b\s*(is|was|for\s+\S+)?\s*[:=>\-\u2013\u2014]+\s*\S/i.test(s)
    || /\b(pass\s?word|passwd|passcode|passphrase|pass|pwd?|pin|psk)\b\s*(is|was)?\s+\S*\d/i.test(s);
}
const LABEL_WORD = /\b(pass ?words?|passwd|passcodes?|passphrases?|pwds?|pws?|local|admin|administrator|user|username|name|login|and|or|for|the|of|email|wifi|wireless|network|router|device|domain|registrar|hosting|server|vpn|computer|pc|windows|hint|expires?|expiration|expiry|date|changed|last|policy|reset|365|account|new|old|current|info|information|details|access|code|type)\b/g;
/* wider net, for text that is only going to be listed: any words beside "password" that are not label words */
function saysPassword(t) {
  const n = norm(t);
  return /\b(password|passwd|passcode|passphrase|pwd|pw)\b/.test(n) && !!n.replace(LABEL_WORD, " ").trim();
}

const leaky = t => mayHoldSecret(t) || (saysPassword(t) && /\d/.test(t)) || /pass\w*\d|p[a@]ssw(?!ord)/i.test(t);
/* nothing but heading words, so it can be shown even next to a password */
const labelOnly = t => { const n = norm(t); return t.length <= 60 && secretLabel(t) && !n.replace(new RegExp(SECRET_WORDS.source, "g"), " ").replace(LABEL_WORD, " ").trim(); };

/* ---------------- values ---------------- */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/* Any usual way of writing a day, as YYYY-MM-DD, or "" when it is not clear. 3/4/2026 is read the American way. */
export function parseDay(t) {
  const s = String(t).trim(); if (s.length > 40) return "";
  let y, m, d, k;
  if ((k = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T\s].*)?$/.exec(s))) [y, m, d] = [+k[1], +k[2], +k[3]];
  else if ((k = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?:\s.*)?$/.exec(s))) { [m, d, y] = [+k[1], +k[2], +k[3]]; if (m > 12 && d <= 12) [m, d] = [d, m]; }
  else if ((k = /^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(s))) [m, d, y] = [MONTHS.indexOf(k[1].slice(0, 3).toLowerCase()) + 1, +k[2], +k[3]];
  else if ((k = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4}|\d{2})$/i.exec(s))) [d, m, y] = [+k[1], MONTHS.indexOf(k[2].slice(0, 3).toLowerCase()) + 1, +k[3]];
  else return "";
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (m < 1 || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 1900) return "";
  return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}
/* the CRM's four 2FA choices. exact: the words say nothing more than the choice does. */
export function twofa(t) {
  const n = norm(t);
  if (!n && /^[\s\-–—?]*$/.test(t)) return { choice: "Unknown", exact: true };
  if (/^(on|yes|y|enabled|enforced|active|true|done|1|x)$/.test(n)) return { choice: "On", exact: true };
  if (/^(off|no|n|disabled|none|false|0|not set up|not enabled|not setup)$/.test(n)) return { choice: "Off", exact: true };
  if (/^(unknown|n a|na|not sure|unsure|tbd)$/.test(n)) return { choice: "Unknown", exact: true };
  if (/\b(no|not|off|disabled|never|without)\b/.test(n)) return { choice: "", exact: false };
  if (/\b(sms|text|texts|text message|voice|phone call|call)\b/.test(n)) return { choice: "On with SMS or voice", exact: /^(on |yes |enabled )?(with )?(sms|text|text message|voice|phone call|sms or voice)$/.test(n) };
  if (/\b(on|yes|enabled|enforced|active|authenticator|authy|duo|yubikey|app|security key|okta)\b/.test(n)) return { choice: "On", exact: false };
  return { choice: "", exact: false };
}
export function passwordFlag(value, cell) {
  if (value.length > MAX_PASSWORD) return { flag: "long", off: true, info: "Longer than " + MAX_PASSWORD + " characters, which is the most the CRM keeps. It will not be sent." };
  if (PLACEHOLDER.test(value.trim())) return { flag: "placeholder", off: true, info: "Looks like a stand-in such as N/A, not a password. It will not be sent." };
  if (cell.kind === "date") return { flag: "date", off: true, info: "Excel turned this into a date, so it may not be what was typed. Left out unless you tick it." };
  if (value !== value.trim()) return { flag: "space", off: false, info: "Starts or ends with a space. It is sent exactly as it is in the sheet." };
  if (cell.kind === "number" && /^\d{16,}$/.test(value)) return { flag: "digits", off: false, info: "A very long number. Excel only keeps the first 15 digits, so check it." };
  return { flag: null, off: false, info: "" };
}

/* ---------------- one sheet ---------------- */
const K = (r, c) => r + "," + c;
class Sheet {
  constructor(S) {
    this.S = S; this.cells = new Map(); this.byRow = new Map(); this.cover = new Map(); this.used = new Map(); this.info = new Map();
    S.cells.forEach(x => { this.cells.set(K(x.r, x.c), x); if (!this.byRow.has(x.r)) this.byRow.set(x.r, []); this.byRow.get(x.r).push(x); });
    this.byRow.forEach(list => list.sort((a, b) => a.c - b.c));
    this.rows = [...this.byRow.keys()].sort((a, b) => a - b);
    S.merges.forEach(m => { for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) this.cover.set(K(r, c), m); });
    this.mergeAt = new Map(S.merges.map(m => [K(m.r1, m.c1), m]));
  }
  row(r) { return this.byRow.get(r) || []; }
  free(r, lo, hi) { return this.row(r).filter(x => x.c >= lo && x.c <= hi && !this.used.has(K(x.r, x.c))); }
  take(x, role) { this.used.set(K(x.r, x.c), role); }
  /* the cell itself, or the one a vertical merge spreads down over it */
  down(r, c, top) {
    const own = this.cells.get(K(r, c)); if (own) return { cell: own, spread: false };
    const m = this.cover.get(K(r, c)); if (!m || m.c1 !== c || m.r1 < top) return null;
    const a = this.cells.get(K(m.r1, m.c1)); return a ? { cell: a, spread: true } : null;
  }
  right(x) { const m = this.mergeAt.get(K(x.r, x.c)); return m ? m.c2 : x.c; }
}

/* Which CRM column each heading cell names. Exact wording first, then the longest known phrase inside it. */
function readHeader(cells, def) {
  const map = new Map(), taken = new Set(), fuzzy = [];
  const okFor = (key, t) => {
    const secretKey = key === "pw" || key === "codes";
    if (def.to === null) return true;
    if (combined(t)) return false;
    return secretKey ? !ABOUT_PASSWORD.test(norm(t)) : !secretLabel(t);
  };
  for (const x of cells) for (const n of forms(x.t)) {
    const key = !map.has(x.c) && Object.keys(def.cols).find(k => !taken.has(k) && def.cols[k].includes(n) && okFor(k, x.t));
    if (key) { map.set(x.c, key); taken.add(key); }
  }
  const more = [];
  for (const x of cells) {
    if (map.has(x.c) || x.t.length > 60) continue;
    const fs = forms(x.t);
    for (const key of Object.keys(def.cols)) if (!taken.has(key)) for (const a of def.cols[key]) if (a.length > 1 && fs.some(n => holds(n, a) && words(n) - words(a) <= 3) && okFor(key, x.t)) more.push({ x, key, len: a.length });
  }
  more.sort((a, b) => b.len - a.len).forEach(({ x, key }) => { if (map.has(x.c) || taken.has(key)) return; map.set(x.c, key); taken.add(key); fuzzy.push({ x, key }); });
  return { map, fuzzy, exact: map.size - fuzzy.length, total: cells.length };
}
function headingOf(t) {
  if (t.length > 80) return null;
  for (const n0 of forms(t)) {
    const n = n0.replace(/ (information|info|list|details|section|table)$/, "").replace(/^(client|the|office) /, "");
    if (PROFILE.headings.includes(n0)) return { id: "profile", exact: true };
    for (const [id, d] of Object.entries(TABLE)) if (d.headings.includes(n0) || d.headings.includes(n)) return { id, exact: true };
  }
  let best = null;
  for (const n of forms(t)) for (const [id, d] of Object.entries(TABLE)) for (const a of d.headings)
    if (a.length > 4 && words(n) - words(a) <= 4 && holds(n, a) && (!best || a.length > best.len)) best = { id, exact: false, len: a.length };
  return best;
}
/* the best heading row within a few rows of `from`, for one section */
function findHeader(sh, def, from, lo, hi, stopRow, reach) {
  let best = null;
  for (let r = from; r <= from + reach && r < stopRow; r++) {
    const own = sh.free(r, lo, hi); if (!own.length) continue;
    const cells = [];
    for (let c = lo; c <= Math.min(hi, sh.S.maxC); c++) { const d = sh.down(r, c, from); if (d && !sh.used.has(K(d.cell.r, d.cell.c))) cells.push(Object.assign({}, d.cell, { src: d.cell })); }
    /* one table only: stop at a gap of two empty columns */
    const run = []; let last = null;
    for (const x of cells) { if (last !== null && x.c - last > 2) { if (readHeader(run, def).map.size >= 2) break; run.length = 0; } run.push(x); last = Math.max(x.c, sh.right(x.src)); }
    const h = readHeader(run, def);
    if (h.map.size < 2 || h.map.size / h.total < (def.form ? 0.6 : h.map.size >= 3 ? 0.3 : 0.4)) continue;
    if (!best || h.map.size > best.h.map.size) best = { r, run, h };
  }
  return best;
}

/* For a table without a title: administrator accounts first, because fewer people can open those.
   EVERYDAY words fit almost any table, so they say little about which one this is. */
const ORDER = ["admin", "staff", "computers", "devices", "contacts", "domains", "wifi", "network", "drives", "apps", "support", "accounts365"];
const EVERYDAY = ["name", "description", "username", "user name", "user", "login", "password", "type", "location", "ip address", "ip", "notes", "device", "email", "email address", "phone", "phone number"];

/* ---------------- the whole workbook ---------------- */
/* The access group a row starts in when it is not its section's usual one (PLAN section 4). Without
   this a VPN or global admin password would open to everyone holding the section's group. "" = usual.
   Wi-Fi is the only one that widens access, so it needs the sheet's Wireless section, not just a name. */
export function startGroup(sec, v, wifi) {
  const t = [v.name, v.lmi, v.type, v.func].filter(Boolean).join(" ").toLowerCase();
  if (sec === "network") return /\bvpn/.test(t) ? "server" : wifi ? "general" : "";
  if (sec === "computers") return /server|srv|\bdc\d*\b|domain controller/.test(t) ? "server" : "";
  if (sec === "admin-accounts" || sec === "staff-accounts") {
    if (/global admin|sentinel ?one|backup|carbonite/.test(t)) return "cloud";
    if (sec === "staff-accounts" && /domain admin|server admin/.test(t)) return "server";
  }
  return "";
}

export function matchWorkbook(book) {
  memo = new Map();
  try { return matchAll(book); } finally { memo = null; }
}
function matchAll(book) {
  const out = { clientName: "", clientId: "", profile: null, rows: [], notes: book.notes.map(text => ({ sec: null, text })), left: [], secrets: new Map() };
  let nextKey = 1;
  const note = (sec, text) => { if (!out.notes.some(n => n.sec === sec && n.text === text)) out.notes.push({ sec, text }); };
  const newRow = (sec, sh, r) => ({ key: "r" + nextKey++, sec, v: {}, pw: {}, warn: [], sheet: sh.S.name, row: r + 1 });
  const warn = (row, t) => { if (!row.warn.includes(t)) row.warn.push(t); };
  const leave = (sh, x, why, under, masked, bucket, safeHead) => sh.info.set(K(x.r, x.c), { why, under: under || "", masked: !!masked, bucket: bucket || "other", safeHead: !!safeHead });

  /* puts one cell into a row; a cell that cannot go in stays unused, so it is listed at the end */
  function place(sh, row, key, x, under, spread) {
    const t = x.t;
    if (key === "pw" || key === "codes") {
      if (row.pw[key]) { leave(sh, x, "This row already has a password for this column.", under, true); return false; }
      if (x.kind === "error" || x.kind === "formula") { leave(sh, x, "A formula that shows an error or no result.", under, true); return false; }
      const f = passwordFlag(t, x);
      row.pw[key] = f; out.secrets.set(row.key + "|" + key, t); sh.take(x, "pw");
      if (spread) warn(row, "The password comes from a merged cell that covers several rows.");
      return true;
    }
    if (x.kind === "error" || x.kind === "formula") { leave(sh, x, x.kind === "error" ? "The formula in this cell shows an error." : "A formula with no saved result.", under, false); warn(row, "A formula in this row has no usable result."); return false; }
    if (mayHoldSecret(t) || besideLabel(sh, x) || (key === "user" && /[\/|\n]|,\s/.test(t.trim()))) {
      leave(sh, x, "This text may contain a password, so it was held back. Type the safe part in yourself.", under, true);
      warn(row, "Some text was held back because it may contain a password. See Not imported.");
      return false;
    }
    if (labelOnly(t)) { leave(sh, x, "This looks like a heading, not a value.", under, false); return false; }
    let v = t.trim();
    if (key === "checked") { v = x.iso || parseDay(t); if (!v) { leave(sh, x, "This is not a date the CRM can read.", under, false); warn(row, "The last checked date could not be read."); return false; } }
    if (key === "expires") v = x.iso || parseDay(t) || v;
    if (key === "twofa") {
      const k = twofa(t);
      if (!k.choice) { leave(sh, x, "The 2FA wording does not match one of the CRM's choices.", under, false); warn(row, "Pick the 2FA status. The sheet's wording was not clear."); return false; }
      v = k.choice;
      if (!k.exact) {
        if (row.v.method) { leave(sh, x, "2FA was read as \"" + v + "\". The rest of the wording was not kept.", under, false); row.v.twofa = v; return true; }
        row.v.method = t.trim().slice(0, MAX_TEXT); warn(row, "2FA was read as \"" + v + "\". The sheet's own words are in Method and app.");
      }
    }
    if (row.v[key]) { if (key !== "notes") { leave(sh, x, "This row already has something in this column.", under, false); return false; } v = row.v[key] + "; " + v; }
    if (v.length > MAX_TEXT) {
      row.v[key] = v.slice(0, MAX_TEXT); warn(row, "One value is longer than " + MAX_TEXT + " characters and was cut.");
      leave(sh, x, "Only the first " + MAX_TEXT + " characters fit. This is the full text.", under, false); return true;
    }
    row.v[key] = v; if (!sh.info.has(K(x.r, x.c))) sh.take(x, "val");
    if (spread) warn(row, "Some values come from a merged cell that covers several rows.");
    return true;
  }

  function finishRow(sh, row, def, r, parts) {
    const v = row.v, join = (...a) => a.filter(Boolean).join(" ").slice(0, MAX_TEXT);
    if (parts._full) { if (v.name || v.last) v.name = v.name || parts._full; else {
      const m = /^([^,]+),\s*(.+)$/.exec(parts._full), w = parts._full.split(/\s+/);
      if (m) { v.name = m[2]; v.last = m[1]; } else { v.name = w.length > 1 ? w.slice(0, -1).join(" ") : parts._full; if (w.length > 1) v.last = w[w.length - 1]; }
      note(def.to, "Full names were split into first and last name. Check the ones with more than two words.");
    } }
    if (!v.name && (parts._first || parts._last)) v.name = join(parts._first, parts._last);
    if (!v.name && (parts._make || parts._model)) v.name = join(parts._make, parts._model);
    else if (parts._make || parts._model) { const extra = join(parts._make, parts._model); if (norm(v.name) !== norm(extra)) { if (!v.func) v.func = extra; else v.name = join(v.name, "(" + extra + ")"); } }
    const has = Object.keys(v).length + Object.keys(row.pw).length;
    if (!has) return null;
    if (def.prefix && v.name && !v.name.toLowerCase().startsWith("wi-fi")) v.name = def.prefix + v.name;
    if (!v.name) {
      const [from, what] = def.to === "computers" ? [v.lmi || v.user, v.lmi ? "LogMeIn name" : "local user"] : /accounts$/.test(def.to) ? [v.user, "username"] : def.to === "domains" ? [v.registrar || row.item, v.registrar ? "registrar" : "label"] : def.to === "contacts" ? [v.last || v.email, v.last ? "last name" : "email"] : def.to === "devices" ? [v.func, "function"] : def.to === "drives" ? [row.item || v.path, row.item ? "label" : "path"] : def.to === "apps" ? [v.vendor, "vendor"] : def.to === "support" ? [row.item || v.website || v.phone, row.item ? "label" : v.website ? "website" : "phone number"] : [row.item, "label"];
      if (from) { v.name = def.prefix ? def.prefix + from : from; warn(row, "No name in the sheet. The " + what + " was used."); }
    }
    if (def.type && !v.type) v.type = def.type;
    if (sh.S.hidden) warn(row, "From a hidden sheet.");
    if (sh.S.hiddenRows.has(r)) warn(row, "This row is hidden in the sheet.");
    row.group = startGroup(def.to, v, def === TABLE.wifi);
    out.rows.push(row); return row;
  }

  /* reads the rows under a heading row */
  function readTable(sh, id, head, stops) {
    const def = TABLE[id], under = new Map(), map = new Map();
    let lo = Infinity, hi = -1;
    const useHeader = run => {
      const h = readHeader(run, def); map.clear(); under.clear();
      run.forEach(x => {
        const src = x.src || x, end = sh.right(src), key = h.map.get(x.c);
        /* a "heading" that sits right under the word Password may be a password itself: never repeat it */
        const odd = labelOnly((sh.cells.get(K(src.r - 1, src.c)) || { t: "" }).t);
        if (odd) h.fuzzy = h.fuzzy.filter(f => f.x !== x);
        lo = Math.min(lo, x.c); hi = Math.max(hi, end);
        for (let c = x.c; c <= end; c++) { under.set(c, odd ? "" : x.t.trim()); if (key) map.set(c, key); }
        if (key && def.to) sh.take(src, "head" + (key === "pw" || key === "codes" ? "-secret" : ""));
        else leave(sh, src, def.to ? "A column the CRM does not have." : "The CRM has no place for this yet.", "", false, def.to ? "other" : id, !secretLabel(x.t, def.secret) && !odd);
      });
      h.fuzzy.forEach(f => { if (def.to && !f.key.startsWith("_") && !leaky(f.x.t)) note(def.to, "The column \"" + f.x.t.trim().slice(0, 60) + "\" was read as " + (id === "apps" && f.key === "pw" ? "Licence key" : LABELS[f.key] || f.key) + "."); });
      if (def.to) for (let c = lo; c <= hi; c++) if (map.has(c) && sh.S.hiddenCols.has(c) && !leaky(under.get(c))) note(def.to, "The column \"" + under.get(c).slice(0, 60) + "\" is hidden in the sheet.");
    };
    useHeader(head.run);
    let blank = 0, r = head.r + 1, made = 0;
    for (; r <= sh.S.maxR; r++) {
      const own = sh.free(r, lo, hi);
      if (stops.some(s => s.r === r && s.c >= lo && s.c <= hi)) break;
      if (!own.length) { if (sh.row(r).some(x => x.c >= lo && x.c <= hi && /^head/.test(sh.used.get(K(x.r, x.c)) || ""))) break; if (++blank >= 2) break; continue; }
      const wide = own.length === 1 && sh.right(own[0]) - own[0].c >= 2;
      if (wide || (blank && own.length === 1 && hi > lo)) break;   /* a title the table above does not know */
      if (own.length >= 2) {
        const again = readHeader(own, def);
        if (again.exact >= 2 && again.exact / own.length >= 0.6) { useHeader(own); blank = 0; continue; }
        if (bestSection(own, id)) break;   /* another table starts right here */
      }
      blank = 0;
      if (!def.to) { own.forEach(x => leave(sh, x, "The CRM has no place for this yet.", under.get(x.c), secretLabel(under.get(x.c) || "", def.secret), id)); continue; }
      const row = newRow(def.to, sh, r), parts = {};
      /* a blank line of the template often still has its drop-downs filled in */
      const real = own.filter(x => map.has(x.c) && !["type", "twofa", "conn", "func"].includes(map.get(x.c)) && !(x.kind === "bool" && x.t === "FALSE"));
      if (!real.length) { own.forEach(x => leave(sh, x, "The rest of this row is empty.", under.get(x.c), secretLabel(under.get(x.c) || "", def.secret))); continue; }
      const cols = [...map.keys()].sort((a, b) => (map.get(a) === "method" ? -1 : 0) - (map.get(b) === "method" ? -1 : 0));   /* before 2FA, which may add to it */
      for (const c of cols) {
        const d = sh.down(r, c, head.r + 1); if (!d) continue;
        const key = map.get(c);
        if (key[0] === "_") {
          if (!mayHoldSecret(d.cell.t) && !besideLabel(sh, d.cell)) { parts[key] = d.cell.t.trim().slice(0, MAX_TEXT); if (d.cell.t.length <= MAX_TEXT) sh.take(d.cell, "val"); }
          else leave(sh, d.cell, "This text may contain a password, so it was held back.", under.get(c), true);
        }
        else place(sh, row, key, d.cell, under.get(c), d.spread);
      }
      own.forEach(x => { if (!map.has(x.c)) leave(sh, x, under.has(x.c) ? "A column the CRM does not have." : "Not under a heading.", under.get(x.c), secretLabel(under.get(x.c) || "", def.secret)); });
      if (finishRow(sh, row, def, r, parts)) made++;
    }
    return made;
  }

  /* "Router IP | 192.168.1.1" pairs. record: labels are the columns, a repeated label starts a new row.
     items: the words before the column name are the item, and an unknown label is an item with a note. */
  function readForm(sh, id, from, lo, hi, stops) {
    const def = TABLE[id], open = new Map(); let blank = 0, lastItem = "", made = 0;
    const rowsHere = [];
    const label = t => {
      for (const n of forms(String(t).replace(/:\s*$/, ""))) {
        let best = null;
        for (const [key, list] of Object.entries(def.cols)) for (const a of list) if ((n === a || n.endsWith(" " + a)) && (!best || a.length > best.a.length)) best = { key, a };
        if (!best) continue;
        const secretKey = best.key === "pw";
        if (secretKey ? ABOUT_PASSWORD.test(n) || combined(t) : secretLabel(t)) return null;
        const raw = String(t).replace(/:\s*$/, "").trim().split(/\s+/), keep = words(n) - words(best.a);
        return { key: best.key, item: keep > 0 ? raw.slice(0, keep).join(" ") : "" };
      }
      return null;
    };
    const rowFor = (item, key, r) => {
      const k = norm(item); let e = open.get(k);
      const full = e && (key === "pw" ? e.row.pw.pw : key !== "notes" && e.row.v[key]);
      if (!e || full) { e = { row: newRow(def.to, sh, r), r }; e.row.item = item; if (def.form === "items" && item) e.row.v.name = item; open.set(k, e); rowsHere.push(e); }
      return e.row;
    };
    for (let r = from; r <= sh.S.maxR; r++) {
      if (stops.some(s => s.r === r && s.c >= lo && s.c <= hi)) break;
      const own = sh.free(r, lo, hi);
      if (!own.length) { if (++blank >= 2) break; continue; }
      if (own.length === 1 && (blank || sh.right(own[0]) - own[0].c >= 2) && !/:/.test(own[0].t)) break;
      blank = 0;
      for (let i = 0; i < own.length; i++) {
        const x = own[i], next = own[i + 1]; let l = label(x.t);
        /* with more than one pair on the row, a cell that is exactly a label is not a value */
        const nextLabel = next && own.length > 2 && (label(next.t) || { item: "-" }).item === "";
        const one = !l && /^([^:\n]{2,40}):\s*(\S[\s\S]*)$/.exec(x.t);   /* "SSID: Office" in one cell */
        if (one && !next && label(one[1])) {
          l = label(one[1]);
          if (l.key !== "pw") { place(sh, rowFor(l.item || (def.form === "items" ? lastItem || def.title : ""), l.key, r), l.key, Object.assign({}, x, { t: one[2] }), one[1]); if (def.form === "items" && l.item) lastItem = l.item; }
          else { const row = rowFor(l.item || (def.form === "items" ? lastItem || def.title : ""), "pw", r); place(sh, row, "pw", Object.assign({}, x, { t: one[2] }), one[1]); }
          continue;
        }
        if (l && next && !nextLabel) {
          const item = l.item || (def.form === "items" ? lastItem || def.title : "");
          if (l.key === "name" && def.form === "items" && !mayHoldSecret(next.t) && !besideLabel(sh, next)) { lastItem = next.t.trim().slice(0, 100); const row = rowFor(lastItem, "name", r); row.v.name = lastItem; sh.take(x, "head"); sh.take(next, "val"); i++; continue; }
          if (l.item) lastItem = l.item;
          sh.take(x, l.key === "pw" ? "head-secret" : "head");
          place(sh, rowFor(item, l.key, r), l.key, next, x.t); i++; continue;
        }
        if (l) { leave(sh, x, "A label with nothing beside it.", ""); continue; }
        if (def.form === "items" && i === 0 && next && !secretLabel(x.t) && !leaky(x.t) && !saysPassword(x.t) && !besideLabel(sh, x, true)) {
          /* "S:" is the name of a drive, colon and all */
          lastItem = (/^[a-z]:$/i.test(x.t.trim()) ? x.t : x.t.replace(/:\s*$/, "")).trim().slice(0, 100);
          const key = def.loose ? (def.loose !== "phone" || /\d{3}/.test(next.t) ? def.loose : "notes") : /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/.test(next.t.trim()) ? "ip" : "notes";
          const row = rowFor(lastItem, key, r); sh.take(x, "head");
          place(sh, row, key, next, x.t); i++; continue;
        }
        leave(sh, x, "Not recognised.", "");
      }
    }
    rowsHere.forEach(e => { if (finishRow(sh, e.row, def, e.r, {})) made++; delete e.row.item; });
    return made;
  }
  function leaveBlock(sh, id, from, lo, hi, stops) {
    let blank = 0;
    for (let r = from; r <= sh.S.maxR; r++) {
      if (stops.some(s => s.r === r && s.c >= lo && s.c <= hi)) break;
      const own = sh.free(r, lo, hi); if (!own.length) { if (++blank >= 2) break; continue; }
      if (blank && own.length === 1 && headingOf(own[0].t)) break;
      blank = 0; own.forEach(x => { if (!sh.info.has(K(x.r, x.c))) leave(sh, x, "The CRM has no place for this yet.", "", false, id); });
    }
  }
  /* a heading row with no title above it: which section fits it best, if any is clear enough */
  function bestSection(cells, except, prefer) {
    let best = null;
    for (const id of ORDER) {
      if (id === except) continue;
      const def = TABLE[id], h = readHeader(cells, def), keys = [...h.map.values()];
      const special = cells.filter(x => h.map.has(x.c) && !forms(x.t).some(n => EVERYDAY.includes(n))).length;
      const score = h.map.size + special + (id === prefer ? 3 : 0) + (["name", "_full", "_first", "_make"].some(k => keys.includes(k)) ? 0.5 : 0);
      if (h.exact < (id === prefer ? 2 : 3) || h.map.size / h.total < (id === prefer ? 0.3 : 0.6)) continue;
      /* a tie goes to the section that comes first in ORDER */
      if (!best || score > best.score + 0.01) best = { id, score };
    }
    return best;
  }

  function readProfile(sh, heads) {
    const labelKey = t => { for (const n of forms(String(t).replace(/:\s*$/, ""))) for (const [k, l] of Object.entries(PROFILE.labels)) if (l.includes(n)) return k; return null; };
    const mine = heads.find(h => h.id === "profile");
    const found = [];
    for (const r of sh.rows) {
      const own = sh.free(r, 0, sh.S.maxC).filter(x => !sh.info.has(K(x.r, x.c)));
      const labels = own.map(x => labelKey(x.t));
      if (labels.filter(Boolean).length >= 2 && labels.every(Boolean)) {   /* labels side by side, values below */
        own.forEach((x, i) => { const y = sh.cells.get(K(r + 1, x.c)); if (y && !sh.used.has(K(y.r, y.c)) && !labelKey(y.t) && !labelOnly(y.t)) found.push({ key: labels[i], x, y }); });
        continue;
      }
      own.forEach((x, i) => {
        if (labels[i]) {
          const y = own[i + 1]; if (!y || labels[i + 1] || /:\s*$/.test(y.t) || labelOnly(y.t)) return;
          if (y.c - sh.right(x) > 1 && own.length !== 2) return;
          found.push({ key: labels[i], x, y }); labels[i + 1] = null; return;
        }
        const one = /^([^:\n]{2,40}):\s*(\S[\s\S]*)$/.exec(x.t), k = one && labelKey(one[1]);
        if (k) found.push({ key: k, x: null, y: x, t: one[2] });
      });
    }
    if (found.length < (mine ? 1 : 2)) return;
    const row = out.profile || newRow("profile", sh, (found[0].x || found[0].y).r), parts = {};
    const taken = new Set();
    found.forEach(({ key, x, y, t }) => {
      if (taken.has(y) || besideLabel(sh, y)) return;
      const cell = t === undefined ? y : Object.assign({}, y, { t }), label = x ? x.t : "";
      if (key === "_client") { if (out.clientName || mayHoldSecret(cell.t)) return; out.clientName = cell.t.trim().replace(/\s+/g, " ").slice(0, 80); }
      else if (key === "_id") { if (out.clientId || mayHoldSecret(cell.t)) return; out.clientId = cell.t.trim().slice(0, 60); out.clientIdCell = { sheet: sh.S.name, r: y.r, c: y.c }; }
      else if (key[0] === "_") { if (parts[key] || mayHoldSecret(cell.t)) return; parts[key] = cell.t.trim().slice(0, 200); }
      else { place(sh, row, key, cell, label); if (x) sh.take(x, "head"); taken.add(y); return; }
      sh.take(y, "val"); if (x) sh.take(x, "head"); taken.add(y);
    });
    /* a second address line sits under the first, with no label of its own */
    const a = found.find(f => f.key === "address" && f.x && row.v.address);
    if (a) for (let r = a.y.r + 1; r <= a.y.r + 2; r++) {
      const y = sh.cells.get(K(r, a.y.c)); if (!y || sh.used.has(K(r, y.c)) || sh.info.has(K(r, y.c)) || sh.row(r).some(x => x.c < y.c) || labelKey(y.t) || mayHoldSecret(y.t) || besideLabel(sh, y) || y.t.length > 100) break;
      row.v.address = (row.v.address + ", " + y.t.trim()).slice(0, MAX_TEXT); sh.take(y, "val");
    }
    const tail = [parts._address2, parts._city, [parts._state, parts._zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    if (tail) row.v.address = [row.v.address, tail].filter(Boolean).join(", ").slice(0, MAX_TEXT);
    if (Object.keys(row.v).length) out.profile = row;
  }

  const sheets = book.sheets.map(S => new Sheet(S));
  const first = sheets.find(sh => sh.rows.length && !WHOLE_SHEETS.some(w => w.sheets.includes(norm(sh.S.name))));
  for (const sh of sheets) {
    if (sh.S.hidden && sh.S.cells.length) note(null, "The sheet \"" + sh.S.name.slice(0, 60) + "\" is hidden in the file. It was read anyway.");
    const name = norm(sh.S.name), whole = WHOLE_SHEETS.find(w => w.sheets.includes(name));
    if (whole) { sh.S.cells.forEach(x => leave(sh, x, whole.bucket === "lists" ? "A drop-down list of the template. The CRM has its own." : "The CRM has no place for this yet.", "", false, whole.bucket)); continue; }
    const prefer = (Object.entries(TABLE).find(([, d]) => d.sheets.includes(name)) || [])[0];

    /* 1. titles: a cell with a known title and nothing but other titles to its right */
    let heads = [];
    for (const r of sh.rows) {
      const list = sh.row(r).map(x => ({ x, h: headingOf(x.t) }));
      list.forEach((e, i) => {
        if (!e.h) return;
        const next = list[i + 1];
        if (next && !next.h) return;   /* something beside it: a label or a heading row, not a title */
        heads.push({ r, c: e.x.c, x: e.x, id: e.h.id, exact: e.h.exact, limit: next ? next.x.c - 1 : Infinity });
      });
    }
    /* a row where every cell is a title is far more likely a heading row, unless tables follow under each */
    heads = heads.filter(h => {
      const def = TABLE[h.id]; if (!def) return true;
      const header = findHeader(sh, def, h.r + 1, Math.max(0, h.c - 1), h.limit === Infinity ? sh.S.maxC : h.limit, sh.S.maxR + 1, 4);
      const alone = sh.row(h.r).length === 1;
      h.header = !!header;
      if (header) return true;
      if (!alone || !h.exact) return false;
      const n = sh.rows.find(r => r > h.r);
      return n !== undefined && n - h.r <= 3 && (def.form || !def.to) && (!sh.row(h.r - 1).length || sh.right(h.x) - h.c >= 2);
    });
    heads.sort((a, b) => a.r - b.r || a.c - b.c);
    heads.forEach(h => { if (h.id === "profile" || TABLE[h.id].to) sh.take(h.x, "title"); else leave(sh, h.x, "The CRM has no place for this yet.", "", false, h.id, true); });

    /* 2. the table or the label pairs under each title */
    for (const h of heads) {
      if (h.id === "profile") continue;
      const def = TABLE[h.id], lo = Math.max(0, sh.row(h.r).some(x => x.c < h.c) ? h.c : h.c - 1);
      const stops = heads.filter(o => o !== h && o.r > h.r), hi = h.limit === Infinity ? sh.S.maxC : h.limit;
      const stopRow = Math.min(...stops.filter(o => o.c >= lo && o.c <= hi).map(o => o.r), sh.S.maxR + 1);
      const head = findHeader(sh, def, h.r + 1, lo, hi, stopRow, 4);
      if (head) readTable(sh, h.id, head, stops);
      else if (def.form) readForm(sh, h.id, h.r + 1, lo, Math.min(hi, ...stops.filter(o => o.c > h.c).map(o => o.c - 1)), stops);
      else if (!def.to) leaveBlock(sh, h.id, h.r + 1, lo, hi, stops);
    }
    /* 3. heading rows with no title, such as a tab that is one table */
    for (const r of sh.rows) {
      const own = sh.free(r, 0, sh.S.maxC).filter(x => !sh.info.has(K(x.r, x.c)));
      const runs = []; own.forEach(x => { const last = runs[runs.length - 1]; if (last && x.c - last[last.length - 1].c <= 2) last.push(x); else runs.push([x]); });
      for (const run of runs) {
        if (run.length < 2 || run.some(x => sh.used.has(K(x.r, x.c)))) continue;
        const b = bestSection(run, null, prefer); if (!b) continue;
        const def = TABLE[b.id];
        if (b.id !== prefer && def.to) note(def.to, "A table in \"" + sh.S.name.slice(0, 60) + "\", row " + (r + 1) + ", has no title the CRM knows. It was read as " + def.title + " from its columns. Check that this is right.");
        readTable(sh, b.id, { r, run }, heads.filter(o => o.r > r));
      }
    }
    /* 4. a tab named after a section that is written as label pairs */
    if (prefer && TABLE[prefer].form && !out.rows.some(x => x.sheet === sh.S.name) && sh.rows.length) readForm(sh, prefer, sh.rows[0], 0, sh.S.maxC, []);
    /* 5. the client profile, from whatever labels are left on the first tab or one named for it */
    if (heads.some(h => h.id === "profile") || (!prefer && (sh === first || PROFILE.headings.includes(name)))) readProfile(sh, heads);
  }

  /* everything that was not placed. Decided here, in one spot, whether its text may be shown. */
  const real = [...out.secrets].filter(([k, v]) => { const [key, col] = k.split("|"), row = out.rows.find(r => r.key === key); return v.trim().length >= 4 && row && row.pw[col].flag !== "placeholder"; }).map(([, v]) => v.trim());
  const exactSecrets = new Set(real), few = real.length <= 1000 ? real : [];
  for (const sh of sheets) for (const x of sh.S.cells) {
    const k = K(x.r, x.c); if (sh.used.has(k)) continue;
    const i = sh.info.get(k) || { why: "Not recognised.", under: "", masked: false, bucket: "other" }, extra = TABLE[i.bucket] && TABLE[i.bucket].secret;
    const isLabel = i.safeHead || labelOnly(x.t);
    const masked = i.masked || leaky(x.t) || saysPassword(x.t) || (!isLabel && (i.under ? besideLabel(sh, x) : nearSecret(sh, x, extra))) || (!isLabel && (exactSecrets.has(x.t.trim()) || few.some(v => x.t.length < 5000 && x.t.includes(v))));
    const underMasked = leaky(i.under);
    out.left.push({ sheet: sh.S.name, r: x.r, c: x.c, text: masked ? "" : x.kind === "formula" ? "(formula)" : x.t, masked, under: underMasked ? "" : i.under.slice(0, 80), why: i.why, bucket: i.bucket });
  }
  /* the same person or machine twice in the file */
  const seen = new Map();
  out.rows.forEach(r => { const k = [r.sec, r.v.name, r.v.last, r.v.user, r.v.type].map(x => norm(x || "")).join("|"); if (seen.has(k)) { warn(r, "Appears twice in the file."); warn(seen.get(k), "Appears twice in the file."); } else seen.set(k, r); });
  if (!out.profile || !out.profile.v.isp) {
    const isp = out.rows.find(r => r.sec === "network" && /^(isp|internet provider|internet service provider)$/.test(norm(r.v.name || "")) && r.v.notes);
    if (isp) { if (!out.profile) out.profile = { key: "r" + nextKey++, sec: "profile", v: {}, pw: {}, warn: [], sheet: isp.sheet, row: isp.row }; out.profile.v.isp = isp.v.notes; }
  }
  return out;
}
/* A stray "Password" right above or to the left of a value, inside a table that says otherwise */
/* unread: only a label that was not already matched with its own value */
function besideLabel(sh, x, unread) { return [K(x.r - 1, x.c), K(x.r, x.c - 1)].some(k => { const y = sh.cells.get(k), role = sh.used.get(k); return !!y && role !== "head" && !(unread && role === "head-secret") && labelOnly(y.t); }); }
/* Is this loose cell beside or below something that names a password? Looks up its column to the first
   heading that is known to be harmless, and left along its row to the first ordinary label. */
function nearSecret(sh, x, extra) {
  for (let r = x.r - 1; r >= 0; r--) {
    const m = sh.cover.get(K(r, x.c)), y = sh.cells.get(K(r, x.c)) || (m && sh.cells.get(K(m.r1, m.c1)));
    if (!y) continue;
    const role = sh.used.get(K(y.r, y.c));
    if (role === "head" || role === "title" || (sh.info.get(K(y.r, y.c)) || {}).safeHead) break;
    if (role === "head-secret" || role === "pw" || (role !== "val" && secretLabel(y.t, extra))) return true;
  }
  const row = sh.row(x.r);
  for (let i = row.indexOf(x) - 1; i >= 0; i--) {
    const y = row[i], role = sh.used.get(K(y.r, y.c));
    if (role === "head-secret" || (role !== "val" && role !== "pw" && secretLabel(y.t, extra))) return true;
    if (role === "head" || /:\s*$/.test(y.t)) break;
  }
  return false;
}
/* names used in notes; the page's own labels are in app.js SECTIONS */
const LABELS = { name: "the name", lmi: "LogMeIn name", location: "Location", user: "Username", pw: "Password", ip: "IP address", type: "Type", twofa: "2FA", method: "Method and app", device: "Device", checked: "Last checked", codes: "Backup codes", notes: "Notes", conn: "Connection", func: "Function", last: "Last name", mobile: "Mobile", office: "Office", email: "Email", title: "Title", registrar: "Registrar", expires: "Expires", path: "Path", version: "Version", vendor: "Vendor", seats: "Seats", phone: "Phone", account: "Account number", website: "Website" };
