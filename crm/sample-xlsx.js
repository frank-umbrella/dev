// Writes small .xlsx files with made-up data (CRM 0.9.0). Used by the demo's "Try a made-up sheet"
// button and by the tests in crm/import-test. The live page never loads it.
//
// A cell is a string, a number, true/false, null, or an object:
//   { n: 45000, f: "yyyy-mm-dd" }  number with a format     { rich: ["Exam", "ple"] }  rich text
//   { inline: "text" }  text kept in the cell               { err: "#REF!" }  { formula: "A1", v: "x" }
//   { iso: "2026-01-02" }  date cell                        { s: "text", f: "@" }
import { crc32, cellRef } from "./xlsx.js?v=0.10.0";

const x = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const enc = new TextEncoder();
async function deflate(bytes) {
  const cs = new CompressionStream("deflate-raw"), w = cs.writable.getWriter();
  w.write(bytes); w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}
/* parts: [[path, text or bytes]] */
export async function zip(parts, opts = {}) {
  const out = [], dir = []; let at = 0;
  for (const [name, body] of parts) {
    const raw = typeof body === "string" ? enc.encode(body) : body, data = opts.store ? raw : await deflate(raw), n = enc.encode(name);
    const h = new DataView(new ArrayBuffer(30)), d = new DataView(new ArrayBuffer(46)), size = opts.lieAboutSize ? 10 : raw.length;
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, opts.flags || 0, true); v.setUint16(o + 4, opts.store ? 0 : 8, true); v.setUint32(o + 10, crc32(raw), true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, n.length, true); };
    h.setUint32(0, 0x04034b50, true); common(h, 4);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); common(d, 6); d.setUint32(42, at, true);
    out.push(new Uint8Array(h.buffer), n, data); dir.push(new Uint8Array(d.buffer), n);
    at += 30 + n.length + data.length;
  }
  const e = new DataView(new ArrayBuffer(22)), size = dir.reduce((a, b) => a + b.length, 0);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, parts.length, true); e.setUint16(10, parts.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  const all = [...out, ...dir, new Uint8Array(e.buffer)], buf = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const b of all) { buf.set(b, p); p += b.length; }
  return buf;
}
/* sheets: [{ name, rows: [[cell]], merges: ["A1:B1"], hidden, hiddenRows: [2], hiddenCols: [3] }] */
export async function makeXlsx(sheets, opts = {}) {
  const strings = [], index = new Map(), formats = [];
  const shared = (key, xml) => { if (!index.has(key)) { index.set(key, strings.length); strings.push(xml); } return index.get(key); };
  const style = f => { if (!f) return 0; let i = formats.indexOf(f); if (i < 0) i = formats.push(f) - 1; return i + 1; };
  const cell = (v, r, c) => {
    const ref = ' r="' + cellRef(r, c) + '"';
    if (v === null || v === undefined || v === "") return "";
    if (typeof v === "string") return "<c" + ref + ' t="s"><v>' + shared("s" + v, '<si><t xml:space="preserve">' + x(v) + "</t></si>") + "</v></c>";
    if (typeof v === "number") return "<c" + ref + "><v>" + v + "</v></c>";
    if (typeof v === "boolean") return "<c" + ref + ' t="b"><v>' + (v ? 1 : 0) + "</v></c>";
    const s = v.f ? ' s="' + style(v.f) + '"' : "";
    if (v.rich) return "<c" + ref + ' t="s"><v>' + shared("r" + JSON.stringify(v.rich), "<si>" + v.rich.map((t, i) => "<r>" + (i ? "<rPr><b/></rPr>" : "") + '<t xml:space="preserve">' + x(t) + "</t></r>").join("") + "<rPh sb=\"0\" eb=\"1\"><t>phonetic</t></rPh></si>") + "</v></c>";
    if (v.inline !== undefined) return "<c" + ref + ' t="inlineStr"><is><t>' + x(v.inline) + "</t></is></c>";
    if (v.err) return "<c" + ref + ' t="e"><v>' + x(v.err) + "</v></c>";
    if (v.iso) return "<c" + ref + ' t="d"><v>' + x(v.iso) + "</v></c>";
    if (v.formula) return "<c" + ref + (typeof v.v === "string" ? ' t="str"' : "") + s + "><f>" + x(v.formula) + "</f>" + (v.v === undefined ? "" : "<v>" + x(v.v) + "</v>") + "</c>";
    if (v.s !== undefined) return "<c" + ref + s + ' t="s"><v>' + shared("s" + v.s, "<si><t>" + x(v.s) + "</t></si>") + "</v></c>";
    return "<c" + ref + s + "><v>" + v.n + "</v></c>";
  };
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
  const pages = sheets.map(S => HEAD + "<worksheet " + NS + ">" + (S.hiddenCols ? "<cols>" + S.hiddenCols.map(c => '<col min="' + c + '" max="' + c + '" hidden="1"/>').join("") + "</cols>" : "") + "<sheetData>" +
    S.rows.map((row, r) => row && row.length ? '<row r="' + (r + 1) + '"' + ((S.hiddenRows || []).includes(r + 1) ? ' hidden="1"' : "") + ">" + row.map((v, c) => cell(v, r, c)).join("") + "</row>" : "").join("") + "</sheetData>" +
    (S.merges ? "<mergeCells>" + S.merges.map(m => '<mergeCell ref="' + m + '"/>').join("") + "</mergeCells>" : "") + "</worksheet>");
  const parts = [
    ["[Content_Types].xml", HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + pages.map((p, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("") + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>'],
    ["_rels/.rels", HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + REL + 'officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml", HEAD + "<workbook " + NS + ">" + (opts.date1904 ? '<workbookPr date1904="1"/>' : "") + "<sheets>" + sheets.map((S, i) => '<sheet name="' + x(S.name) + '" sheetId="' + (i + 1) + '"' + (S.hidden ? ' state="hidden"' : "") + ' r:id="rId' + (i + 1) + '"/>').join("") + "</sheets></workbook>"],
    ["xl/_rels/workbook.xml.rels", HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((S, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + 'worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") + '<Relationship Id="rIdS" Type="' + REL + 'styles" Target="styles.xml"/><Relationship Id="rIdT" Type="' + REL + 'sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
    ["xl/styles.xml", HEAD + "<styleSheet " + NS + '><numFmts count="' + formats.length + '">' + formats.map((f, i) => '<numFmt numFmtId="' + (164 + i) + '" formatCode="' + x(f) + '"/>').join("") + '</numFmts><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/>' + formats.map((f, i) => '<xf numFmtId="' + (164 + i) + '" applyNumberFormat="1"/>').join("") + "</cellXfs></styleSheet>"],
    ["xl/sharedStrings.xml", HEAD + "<sst " + NS + ">" + strings.join("") + "</sst>"],
    ...pages.map((p, i) => ["xl/worksheets/sheet" + (i + 1) + ".xml", p]),
    ...(opts.extra || [])
  ];
  return zip(parts, opts);
}

/* A made-up client in the shape PLAN section 2 describes. Not the real template: nobody has seen
   its exact headings here yet. Every name, number and password is invented. */
export function sampleSheets(over = {}) {
  const name = over.name || "Cedar Hollow Clinic", dom = over.dom || "cedarhollow.example.com", blank = [];
  return [
    { name: "Office Network Info", merges: ["A1:H1"], hiddenRows: [17], rows: [
      ["Client Information (2026 Template)"],
      ["Client Name", name, null, "Phone", "(555) 010-0140"],
      ["Internal Client ID", "CHC00031", null, "Contract Type", "Monthly"],
      ["Address", "200 Sample Ave", null, "Internet Provider", "Example Fiber"],
      ["City", "Example City", null, "State", "IL"],
      ["Zip", { n: 1234, f: "00000" }, null, "Email Provider", "Microsoft 365"],
      ["Server Name", "CHC-SRV01", null, "Domain / Workgroup", "CHC.local"],
      ["Server Backup", "Carbonite", null, "SentinelOne Site Token", "s1-made-up-token-000"],
      blank,
      ["Computers"],
      ["Computer Name", "LogMeIn Name", "Location", "Local User", "Local Password", "IP Address", "Access Code"],
      ["CHC-FRONT01", "Cedar Front 1", "Front desk", "frontdesk", "Example-Pc-01", "192.168.20.21", 4417],
      ["CHC-FRONT02", "Cedar Front 2", "Front desk", "frontdesk", "Example-Pc-02", "192.168.20.22"],
      ["CHC-EXAM01", "Cedar Exam 1", "Exam room 1", "exam", { n: 7, f: "0000" }, "DHCP"],
      ["CHC-SRV01", "Cedar Server", "Closet", "administrator", "Example-Srv-09", "192.168.20.5"],
      [null, "Cedar Laptop", "Manager", "manager", "N/A", "DHCP"],
      ["CHC-OLD01", "Cedar Old", "Storage", "staff", "Example-Old-01", "192.168.20.40"],
      blank,
      ["Administrator Accounts", null, null, null, null, null, null],
      ["Description", "Account Type", "Username", "Password", "2FA", "Method", "Last Checked", "Backup Codes"],
      ["Domain administrator", "Active Directory", "administrator", "Example-Admin-77", "No"],
      ["365 Global Admin", "365 Account", "admin@" + dom, "Example-Cloud-42", "Yes", "Microsoft Authenticator", { n: 46344, f: "m/d/yyyy" }, "1111-2222\n3333-4444"],
      ["Backup portal", "Web", "backup@" + dom, { n: 45413, f: "m/d/yyyy" }, "Yes, SMS"],
      blank,
      ["Employee Accounts"],
      ["Employee", "Account Type", "Username", "Password", "2FA"],
      ["Robin Ellis", "Active Directory", "rellis", "Example-Staff-21", "Off"],
      ["Casey Lane", "Active Directory", "clane", "Example-Staff-22", "ask office"],
      blank,
      ["Wireless"],
      ["SSID", "Password", "Security"],
      ["CHC-Staff", "Example-Wifi-55", "WPA2"],
      ["CHC-Guest", "Example-Guest-56", "WPA2"],
      blank,
      ["Network and ISP"],
      ["ISP", "Example Fiber, account 000123"],
      ["Router IP", "192.168.20.1"],
      ["Router Username", "admin"],
      ["Router Password", "Example-Router-08"],
      ["VPN IP", "203.0.113.20"],
      ["VPN Username", "vpnadmin"],
      ["VPN Password", "Example-Vpn-31"],
      blank,
      ["Mapped Drives"],
      ["Drive Letter", "Path", "Username", "Password", "Notes"],
      ["S:", "\\\\CHC-SRV01\\Shared", "frontdesk", "Example-Drive-61", "Front desk only"],
      blank,
      ["Applications and Licence Keys"],
      ["Application", "Version", "Licence Key", "Vendor", "Seats"],
      ["Example Charting", "12", "AAAA-BBBB-CCCC-0000", "Example Software Co", 5],
      blank,
      ["Support Numbers"],
      ["Company", "Phone Number", "Account Number", "Website"],
      ["Example Charting", "(555) 010-0177", { n: 98, f: "000000" }, "https://support.example.com"]
    ] },
    { name: "Office Devices", rows: [
      ["Make and Model", "Connection Type", "Static IP", "Location", "Function", "Password", "Serial Number"],
      ["Brother HL-L5200", "Ethernet", "192.168.20.41", "Front desk", "Printer", "Example-Print-12", "SN-000123"],
      ["Fujitsu fi-7160", "USB", null, "Back office", "Scanner", "none"]
    ] },
    { name: "Employee Contacts", rows: [
      ["First Name", "Last Name", "Mobile", "Office Phone", "Email", "Title"],
      ["Robin", "Ellis", { n: 5550100141, f: "(000) 000-0000" }, "(555) 010-0140", "rellis@" + dom, "Office manager"],
      ["Casey", "Lane", "(555) 010-0142", "(555) 010-0140", "clane@" + dom, "Front desk"],
      ["Quinn", "Marsh", "(555) 010-0143", "(555) 010-0140", "qmarsh@" + dom, "Nurse"]
    ] },
    { name: "Domain & Hosting", rows: [
      ["Domain", "Registrar", "Username", "Password", "Expiration Date"],
      [dom, "Example Registrar", "umbrella-chc", "Example-Reg-90", { n: 46460, f: "mmm d, yyyy" }]
    ] },
    { name: "Accounts", rows: [
      ["Name", "Email", "Password", "MFA", "MFA Device", "Backup Codes"],
      ["Robin Ellis", "rellis@" + dom, "Example-Mail-33", "Yes", "Own phone"],
      ["Casey Lane", "clane@" + dom, "Example-Mail-34", "SMS", "Own phone", "5555-6666"]
    ] },
    { name: "Project Progress", rows: [["Email migration"], ["Person", "Mailbox moved", "Phone set up"], ["Robin Ellis", true, false]] },
    { name: "SheetData", rows: [["Connection Type", "Account Type", "Backup", "Contract Type"], ["Ethernet", "365 Account", "Carbonite", "Monthly"], ["USB", "Active Directory", "None", "Hourly"]] }
  ];
}
