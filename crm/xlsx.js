// Reads an .xlsx file in the browser (CRM 0.9.0, plan step 4c). No library, no network.
//
// The file is treated as hostile: every limit below is enforced while unpacking, not taken from
// what the file says about itself. Formulas are never run (only the result Excel saved is read),
// links to other files are never followed, and no error message ever repeats what is in a cell.
// The XML is read by the small scanner below and not by DOMParser, so that plain node tests run
// exactly the code the page runs, and so that a document type (entity tricks) is simply refused.
//
// readXlsx(ArrayBuffer) returns
//   { date1904, notes: [text], sheets: [{ name, hidden, maxR, maxC, hiddenRows: Set, hiddenCols: Set,
//     merges: [{ r1, c1, r2, c2 }], cells: [{ r, c, t, kind, iso }] }] }
// Rows and columns count from 0. t is always text. kind: text, number, date, bool, error,
// formula (a formula with no saved result; t is empty). iso is YYYY-MM-DD on dates.

export const LIMITS = {
  fileBytes: 10 * 1024 * 1024,
  inflatedBytes: 60 * 1024 * 1024,
  entries: 2000,
  sheets: 40,
  rows: 20000,        // the last row that may hold something
  cols: 500,          // the last column that may hold something
  cells: 50000,       // cells with something in them, whole file
  cellChars: 32767,   // Excel's own limit
  textChars: 20 * 1000 * 1000,
  strings: 1000000,
  merges: 5000,
  mergeCells: 200000
};

export class XlsxError extends Error {
  constructor(code, message) { super(message); this.name = "XlsxError"; this.code = code; }
}
const broken = () => new XlsxError("broken", "This file is damaged or incomplete. Download it again and retry.");
const tooBig = what => new XlsxError("too-big", "This file is too large to import: " + what + ".");
const HOWTO = " In Google Sheets use File, Download, Microsoft Excel (.xlsx).";

/* ---------------- what kind of file is it ---------------- */
function hasWide(bytes, text) {
  const pat = [...text].flatMap(ch => [ch.charCodeAt(0), 0]);
  outer: for (let i = bytes.indexOf(pat[0]); i >= 0 && i + pat.length <= bytes.length; i = bytes.indexOf(pat[0], i + 1)) {
    for (let j = 1; j < pat.length; j++) if (bytes[i + j] !== pat[j]) continue outer;
    return true;
  }
  return false;
}
function sniff(b) {
  if (!b.length) throw new XlsxError("empty", "This file is empty.");
  if (b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0) {
    if (hasWide(b, "EncryptedPackage")) throw new XlsxError("password", "This file is protected with a password. Open it in Excel, remove the password, save it and try again.");
    throw new XlsxError("xls", "This is an older Excel file (.xls). Open it, save it as .xlsx and try again.");
  }
  if (b[0] === 0x50 && b[1] === 0x4B) return;
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) throw new XlsxError("type", "This is a PDF, not an Excel file." + HOWTO);
  if (!b.subarray(0, 4096).includes(0)) throw new XlsxError("csv", "This is a text file, such as a .csv, not an Excel file." + HOWTO);
  throw new XlsxError("type", "This is not an Excel file." + HOWTO);
}

/* ---------------- zip ---------------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(bytes) { let c = -1; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }

function zipEntries(b, limits) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let end = -1;
  for (let i = b.length - 22; i >= 0 && i >= b.length - 65557; i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw broken();
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  if (count > limits.entries) throw tooBig("it holds too many parts");
  const out = new Map(), names = new TextDecoder("utf-8");
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || dv.getUint32(p, true) !== 0x02014b50) throw broken();
    const nameLen = dv.getUint16(p + 28, true), next = p + 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    if (next > b.length) throw broken();
    const name = names.decode(b.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();
    if (!out.has(name)) out.set(name, { flags: dv.getUint16(p + 8, true), method: dv.getUint16(p + 10, true), crc: dv.getUint32(p + 16, true), packed: dv.getUint32(p + 20, true), at: dv.getUint32(p + 42, true) });
    p = next;
  }
  return out;
}
/* budget.left goes down with every byte that really comes out, so a file that lies about its size gets nowhere */
async function unpack(b, e, budget) {
  if (e.flags & 1) throw new XlsxError("password", "This file is protected with a password. Remove the password and try again.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (e.at + 30 > b.length || dv.getUint32(e.at, true) !== 0x04034b50) throw broken();
  const from = e.at + 30 + dv.getUint16(e.at + 26, true) + dv.getUint16(e.at + 28, true);
  if (from + e.packed > b.length) throw broken();
  const packed = b.subarray(from, from + e.packed);
  const spend = n => { budget.left -= n; if (budget.left < 0) throw tooBig("it unpacks to more than " + Math.round(budget.total / 1048576) + " MB"); };
  let out;
  if (e.method === 0) { spend(packed.length); out = packed; }
  else if (e.method === 8) {
    const ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter(), rd = ds.readable.getReader(), parts = [];
    let stopped = false;
    /* small slices: one slice can only grow so far before the count above is checked */
    const feed = (async () => { for (let i = 0; i < packed.length && !stopped; i += 8192) await w.write(packed.slice(i, i + 8192)); if (!stopped) await w.close(); })().catch(() => {});
    try {
      for (;;) { const { value, done } = await rd.read(); if (done) break; spend(value.length); parts.push(value); }
    } catch (err) {
      stopped = true; rd.cancel().catch(() => {}); w.abort().catch(() => {});
      throw err instanceof XlsxError ? err : broken();
    }
    await feed;
    out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
    let at = 0; for (const x of parts) { out.set(x, at); at += x.length; }
  } else throw broken();
  if (crc32(out) !== e.crc) throw broken();
  return out;
}

/* ---------------- xml ---------------- */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unent = s => s.indexOf("&") < 0 ? s : s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/g, (m, k) => {
  if (k[0] !== "#") return ENT[k];
  const n = k[1] === "x" ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
  return n > 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : "";
});
const local = s => { const i = s.indexOf(":"); return i < 0 ? s : s.slice(i + 1); };
const WS = c => c === 32 || c === 9 || c === 10 || c === 13;
function attrs(raw) {
  const o = Object.create(null); let i = 0;
  while (i < raw.length) {
    while (i < raw.length && WS(raw.charCodeAt(i))) i++;
    const eq = raw.indexOf("=", i); if (eq < 0) break;
    const name = raw.slice(i, eq).trim(); let q = eq + 1;
    while (q < raw.length && WS(raw.charCodeAt(q))) q++;
    const ch = raw[q]; if (ch !== '"' && ch !== "'") throw broken();
    const end = raw.indexOf(ch, q + 1); if (end < 0) throw broken();
    o[name] = o[local(name)] = unent(raw.slice(q + 1, end)); i = end + 1;
  }
  return o;
}
/* open(name, rawAttributes), close(name), text(string). Names come without their prefix. */
function scan(xml, on) {
  let i = 0, depth = 0, seen = false;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i && depth && on.text) on.text(unent(xml.slice(i, lt)));
    const c = xml[lt + 1];
    if (c === "?") { const e = xml.indexOf("?>", lt); if (e < 0) throw broken(); i = e + 2; continue; }
    if (c === "!") {
      if (xml.startsWith("<!--", lt)) { const e = xml.indexOf("-->", lt + 4); if (e < 0) throw broken(); i = e + 3; continue; }
      if (xml.startsWith("<![CDATA[", lt)) { const e = xml.indexOf("]]>", lt + 9); if (e < 0) throw broken(); if (depth && on.text) on.text(xml.slice(lt + 9, e)); i = e + 3; continue; }
      throw broken();   /* a document type has no business in a workbook */
    }
    /* the end of the tag, stepping over quoted values */
    let j = lt + 1, q = "";
    for (; j < xml.length; j++) { const ch = xml[j]; if (q) { if (ch === q) q = ""; } else if (ch === '"' || ch === "'") q = ch; else if (ch === ">") break; }
    if (j >= xml.length) throw broken();
    if (c === "/") { if (--depth < 0) throw broken(); on.close(local(xml.slice(lt + 2, j).trim())); }
    else {
      const self = xml[j - 1] === "/", body = xml.slice(lt + 1, self ? j - 1 : j);
      let k = 0; while (k < body.length && !WS(body.charCodeAt(k))) k++;
      const name = local(body.slice(0, k)); seen = true; depth++;
      on.open(name, body.slice(k));
      if (self) { depth--; on.close(name); }
    }
    i = j + 1;
  }
  if (depth || !seen) throw broken();
}
function decode(bytes) {
  const enc = bytes[0] === 0xFF && bytes[1] === 0xFE ? "utf-16le" : bytes[0] === 0xFE && bytes[1] === 0xFF ? "utf-16be" : "utf-8";
  return new TextDecoder(enc).decode(bytes);
}
/* Excel writes control characters as _x000D_ */
const clean = s => (s.indexOf("_x") < 0 ? s : s.replace(/_x([0-9a-fA-F]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)))).replace(/\r\n?/g, "\n");

/* ---------------- numbers and dates ---------------- */
const dateId = id => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);
const timeId = id => (id >= 18 && id <= 21) || (id >= 45 && id <= 47);
const bare = f => f.replace(/"[^"]*"/g, "").replace(/[\\_*]./g, "").replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, "");
function dateKind(id, fmt) {
  if (!fmt) return dateId(id) ? (timeId(id) ? "time" : id === 22 ? "both" : "date") : null;
  const f = bare(fmt).split(";")[0].replace(/general/gi, "").toLowerCase();
  if (/[0#?@]/.test(f.replace(/s\.0+/g, "s"))) return null;
  const d = /[dy]/.test(f) || /m{3,}/.test(f) || (/m/.test(f) && !/[hs]/.test(f)), t = /[hs]/.test(f);
  return d && t ? "both" : d ? "date" : t ? "time" : null;
}
const two = n => String(n).padStart(2, "0");
export function serialToDate(n, date1904, kind) {
  if (!(n >= 0) || n > 2958465.99999) return null;
  let days = Math.floor(n), secs = Math.round((n - days) * 86400);
  if (secs === 86400) { days++; secs = 0; }
  const clock = two(Math.floor(secs / 3600)) + ":" + two(Math.floor(secs / 60) % 60);
  if (kind === "time" && days === 0) return { t: clock, iso: null };
  let iso;
  if (!date1904 && days === 60) iso = "1900-02-29";   /* the day only Excel believes in */
  else {
    /* before that day the 1900 count is one short */
    const d = new Date(Date.UTC(1899, 11, 30) + (days + (date1904 ? 1462 : days < 60 ? 1 : 0)) * 86400000);
    iso = String(d.getUTCFullYear()).padStart(4, "0") + "-" + two(d.getUTCMonth() + 1) + "-" + two(d.getUTCDate());
  }
  return { t: iso + (secs && kind !== "date" ? " " + clock : ""), iso };
}
function plain(raw, n) {
  if (/^-?\d+$/.test(raw)) return raw;
  if (Number.isInteger(n) && Math.abs(n) < 1e21) return BigInt(n).toString();
  return String(+n.toPrecision(15));
}
/* Formats that only place digits, such as 00000 or (000) 000-0000, are what keeps a leading zero or
   a phone number readable, so those are applied. Money and decimals stay plain numbers. */
function shaped(n, fmt) {
  let pick = null;
  for (const p of fmt.split(";")) {
    const m = /\[(<=|>=|<>|<|>|=)(-?\d+(?:\.\d+)?)\]/.exec(p);
    if (!m) { pick = p; break; }
    const x = +m[2];
    if ({ "<=": n <= x, ">=": n >= x, "<": n < x, ">": n > x, "=": n === x, "<>": n !== x }[m[1]]) { pick = p; break; }
  }
  if (pick === null || !Number.isInteger(n) || n < 0) return null;
  pick = pick.replace(/\[[^\]]*\]/g, "");
  const toks = []; let slots = 0, zeros = 0, lits = 0;
  for (let i = 0; i < pick.length; i++) {
    const ch = pick[i];
    if (ch === "0" || ch === "#") { toks.push({ d: ch }); slots++; if (ch === "0") zeros++; }
    else if (ch === "\\") { toks.push({ l: pick[++i] || "" }); lits++; }
    else if (ch === '"') { const e = pick.indexOf('"', i + 1); if (e < 0) return null; toks.push({ l: pick.slice(i + 1, e) }); lits++; i = e; }
    else if ("()- /+:".includes(ch)) { toks.push({ l: ch }); lits++; }
    else if (ch === "_" || ch === "*") i++;
    else return null;
  }
  if (!slots || (zeros < 2 && !lits)) return null;
  let digits = plain(String(n), n), out = "", left = slots;
  for (let i = toks.length - 1; i >= 0; i--) {
    const k = toks[i];
    if (k.l !== undefined) { out = k.l + out; continue; }
    left--;
    const ch = left === 0 ? digits : digits.slice(-1);
    out = (ch || (k.d === "0" ? "0" : "")) + out;
    digits = left === 0 ? "" : digits.slice(0, -1);
  }
  return out;
}
function numberCell(raw, style, date1904) {
  const n = Number(raw);
  if (raw === "" || !Number.isFinite(n)) return { t: raw, kind: "text", iso: null };
  const code = style && style.code, kind = style && dateKind(style.id, code);
  if (kind) { const d = serialToDate(n, date1904, kind); if (d) return { t: d.t, kind: "date", iso: d.iso }; }
  if (code ? /%/.test(bare(code)) : style && (style.id === 9 || style.id === 10)) return { t: String(+(n * 100).toPrecision(12)) + "%", kind: "number", iso: null };
  return { t: (code && shaped(n, code)) || plain(raw, n), kind: "number", iso: null };
}

/* ---------------- the workbook ---------------- */
function resolve(base, target) {
  const parts = target.startsWith("/") ? [] : base.split("/").slice(0, -1);
  target.replace(/\\/g, "/").split("/").forEach(p => { if (p === "..") parts.pop(); else if (p && p !== ".") parts.push(p); });
  return parts.join("/").toLowerCase();
}
export function cellRef(r, c) { let s = ""; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s + (r + 1); }
function parseRef(ref) {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(ref || ""); if (!m) return null;
  let c = 0; for (const ch of m[1].toUpperCase()) c = c * 26 + ch.charCodeAt(0) - 64;
  return { r: +m[2] - 1, c: c - 1 };
}
const on = v => v === "1" || v === "true";

function readSheet(xml, info, ctx) {
  const { limits, strings, styles, date1904 } = ctx, title = "\"" + info.name.slice(0, 60) + "\"";
  const S = { name: info.name, hidden: info.hidden, maxR: -1, maxC: -1, hiddenRows: new Set(), hiddenCols: new Set(), merges: [], cells: [] };
  let row = -1, col = -1, cell = null, grab = null, buf = "", phon = 0;
  const finish = () => {
    let t = "", kind = "text", iso = null;
    const raw = cell.v;
    if (cell.type === "s") { const n = Number(raw); if (raw !== null && raw !== "") { if (!Number.isInteger(n) || n < 0 || n >= strings.length) throw broken(); t = strings[n]; } }
    else if (cell.type === "inlineStr") t = clean(cell.is);
    else if (raw === null) { if (cell.f) kind = "formula"; }
    else if (cell.type === "str") t = clean(raw);
    else if (cell.type === "b") { t = on(raw.trim()) ? "TRUE" : "FALSE"; kind = "bool"; }
    else if (cell.type === "e") { t = raw; kind = "error"; }
    else if (cell.type === "d") { t = raw.slice(0, 10); iso = /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null; kind = "date"; }
    else { const x = numberCell(raw.trim(), styles[cell.s], date1904); t = x.t; kind = x.kind; iso = x.iso; }
    if (kind !== "formula" && !t.trim()) return;
    if (t.length > limits.cellChars) throw tooBig("one cell holds more text than Excel allows");
    if (cell.r >= limits.rows) throw tooBig("the sheet " + title + " goes past row " + limits.rows.toLocaleString("en-US"));
    if (cell.c >= limits.cols) throw tooBig("the sheet " + title + " is wider than " + limits.cols + " columns");
    if (++ctx.cells > limits.cells) throw tooBig("it has more than " + limits.cells.toLocaleString("en-US") + " filled cells");
    ctx.chars += t.length; if (ctx.chars > limits.textChars) throw tooBig("it holds too much text");
    S.cells.push({ r: cell.r, c: cell.c, t, kind, iso });
    S.maxR = Math.max(S.maxR, cell.r); S.maxC = Math.max(S.maxC, cell.c);
  };
  scan(xml, {
    open(name, raw) {
      if (name === "row") { const a = attrs(raw); row = a.r ? parseInt(a.r, 10) - 1 : row + 1; if (!(row >= 0)) throw broken(); col = -1; if (on(a.hidden) && row < limits.rows) S.hiddenRows.add(row); }
      else if (name === "c") {
        const a = attrs(raw), at = a.r ? parseRef(a.r) : { r: row, c: col + 1 };
        if (!at || at.r < 0) throw broken();
        col = at.c; cell = { r: at.r, c: at.c, type: a.t || "n", s: parseInt(a.s || "0", 10), v: null, is: "", f: false };
      }
      else if (cell && name === "v") { grab = "v"; buf = ""; }
      else if (cell && name === "f") cell.f = true;
      else if (cell && name === "rPh") phon++;
      else if (cell && name === "t" && !phon) { grab = "t"; buf = ""; }
      else if (name === "col") { const a = attrs(raw); if (on(a.hidden)) for (let c = Math.max(0, +a.min - 1); c < Math.min(+a.max, limits.cols); c++) S.hiddenCols.add(c); }
      else if (name === "mergeCell") {
        const p = String(attrs(raw).ref || "").split(":"), a = parseRef(p[0]), b = parseRef(p[1]);
        if (a && b) { if (S.merges.length >= limits.merges) throw tooBig("it has too many merged cells"); S.merges.push({ r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) }); }
      }
    },
    text(s) { if (grab) buf += s; },
    close(name) {
      if (!cell) return;
      if (name === "v" && grab === "v") { cell.v = buf; grab = null; }
      else if (name === "t" && grab === "t") { cell.is += buf; grab = null; }
      else if (name === "rPh") phon--;
      else if (name === "c") { finish(); cell = null; }
    }
  });
  /* only what a merge covers inside the used part of the sheet matters */
  let area = 0;
  S.merges = S.merges.filter(m => m.r1 <= S.maxR && m.c1 <= S.maxC).map(m => ({ r1: m.r1, c1: m.c1, r2: Math.min(m.r2, S.maxR), c2: Math.min(m.c2, S.maxC) }));
  S.merges.forEach(m => { area += (m.r2 - m.r1 + 1) * (m.c2 - m.c1 + 1); });
  if (area > limits.mergeCells) throw tooBig("its merged cells cover too much");
  return S;
}

export async function readXlsx(buffer, custom) {
  const limits = Object.assign({}, LIMITS, custom);
  if (buffer.byteLength > limits.fileBytes) throw tooBig("the limit is " + Math.round(limits.fileBytes / 1048576) + " MB");
  const b = new Uint8Array(buffer);
  sniff(b);
  const zip = zipEntries(b, limits), budget = { left: limits.inflatedBytes, total: limits.inflatedBytes };
  const part = async name => { const e = zip.get(name); return e ? decode(await unpack(b, e, budget)) : null; };
  const rels = async name => {
    const at = name.lastIndexOf("/"), xml = await part(name.slice(0, at + 1) + "_rels/" + name.slice(at + 1) + ".rels"), out = new Map();
    if (xml) scan(xml, { open(n, raw) { if (n === "Relationship") { const a = attrs(raw); if (String(a.TargetMode || "").toLowerCase() !== "external" && a.Id && a.Target) out.set(a.Id, { type: String(a.Type || "").split("/").pop(), path: resolve(name, a.Target) }); } }, close() {} });
    return out;
  };
  if (zip.has("encryptedpackage")) throw new XlsxError("password", "This file is protected with a password. Remove the password and try again.");
  if (zip.has("xl/workbook.bin")) throw new XlsxError("type", "This is a binary Excel file (.xlsb). Open it, save it as .xlsx and try again.");
  const notBook = () => new XlsxError("type", "This is not an Excel workbook." + HOWTO);
  const main = [...(await rels("")).values()].find(r => r.type === "officeDocument");
  const bookPath = main && zip.has(main.path) ? main.path : "xl/workbook.xml";
  const book = await part(bookPath);
  if (!book) throw notBook();
  const list = []; let date1904 = false, isBook = false;
  scan(book, { open(n, raw) {
    if (n === "workbook") isBook = true;
    if (n === "workbookPr") date1904 = on(attrs(raw).date1904);
    if (n === "sheet") { const a = attrs(raw); list.push({ name: String(a.name || "Sheet " + (list.length + 1)), hidden: a.state === "hidden" || a.state === "veryHidden", rid: a["r:id"] || a.id }); }
  }, close() {} });
  if (!isBook) throw notBook();
  if (list.length > limits.sheets) throw tooBig("it has more than " + limits.sheets + " sheets");
  const links = await rels(bookPath), byType = t => [...links.values()].find(r => r.type === t);

  const strings = [];
  const sst = byType("sharedStrings"), sstXml = sst && await part(sst.path);
  if (sstXml) {
    let cur = null, take = false, phon = 0;
    scan(sstXml, {
      open(n) { if (n === "si") cur = ""; else if (n === "rPh") phon++; else if (n === "t") take = cur !== null && !phon; },
      text(s) { if (take) cur += s; },
      close(n) { if (n === "t") take = false; else if (n === "rPh") phon--; else if (n === "si") { if (strings.length >= limits.strings) throw tooBig("it holds too much text"); strings.push(clean(cur || "")); cur = null; } }
    });
  }
  const styles = [], codes = new Map();
  const sty = byType("styles"), styXml = sty && await part(sty.path);
  if (styXml) {
    let inXfs = false;
    scan(styXml, {
      open(n, raw) {
        if (n === "numFmt") { const a = attrs(raw); codes.set(+a.numFmtId, String(a.formatCode || "").slice(0, 300)); }
        else if (n === "cellXfs") inXfs = true;
        else if (n === "xf" && inXfs && styles.length < 100000) styles.push({ id: +(attrs(raw).numFmtId || 0) });
      },
      close(n) { if (n === "cellXfs") inXfs = false; }
    });
    styles.forEach(s => { s.code = codes.get(s.id) || null; });
  }

  const ctx = { limits, strings, styles, date1904, cells: 0, chars: 0 }, sheets = [], notes = [];
  for (const info of list) {
    const l = links.get(info.rid);
    if (!l || l.type !== "worksheet") { notes.push("The sheet \"" + info.name.slice(0, 60) + "\" is a chart or another kind of page. It was not read."); continue; }
    const xml = await part(l.path);
    if (xml === null) throw broken();
    sheets.push(readSheet(xml, info, ctx));
  }
  const parts = [...zip.keys()];
  if (parts.some(n => /^xl\/(comments|threadedcomments)/.test(n))) notes.push("This file has notes or comments attached to cells. The import does not read them, so check them yourself.");
  if (parts.some(n => /^xl\/media\//.test(n))) notes.push("This file has pictures in it. The import does not read them.");
  return { date1904, notes, sheets };
}
