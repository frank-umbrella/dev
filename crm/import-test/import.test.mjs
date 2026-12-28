// Tests for the .xlsx reader and the heading matcher (CRM 0.9.0). Run: node crm/import-test/import.test.mjs
// All data is made up. No packages needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readXlsx, serialToDate, LIMITS } from "../xlsx.js";
import { TABLE, matchWorkbook, startGroup, parseDay, twofa, passwordFlag, mayHoldSecret, secretLabel } from "../import.js";
import { makeXlsx, zip, sampleSheets } from "../sample-xlsx.js";

const read = async (sheets, opts) => readXlsx((await makeXlsx(sheets, opts)).buffer);
const match = async (sheets, opts) => matchWorkbook(await read(sheets, opts));
const one = (rows, name = "Sheet1", more = {}) => [{ name, rows, ...more }];
const cellsOf = b => b.sheets[0].cells.map(c => c.t);
const of = (m, sec) => m.rows.filter(r => r.sec === sec);
const secret = (m, row, col = "pw") => m.secrets.get(row.key + "|" + col);
/* xlsx.js is loaded twice here (sample-xlsx.js asks for it with a version), so errors are told apart by name */
const fails = (p, code) => assert.rejects(p, e => { assert.equal(e.name, "XlsxError"); assert.equal(e.code, code, e.message); return true; });
/* no password anywhere in what the page may show */
const noLeak = (m, ...values) => { const seen = JSON.stringify({ ...m, secrets: null }); for (const v of values.concat([...m.secrets.values()].filter(v => v.length > 6))) assert.ok(!seen.includes(JSON.stringify(v).slice(1, -1)), "a password shows outside the secrets map"); };
const refs = m => new Set(m.left.map(l => l.sheet + "!" + l.r + "," + l.c));
/* a workbook whose one sheet is exactly this XML */
const raw = xml => zip([["xl/workbook.xml", '<workbook xmlns:r="r"><sheets><sheet name="A" r:id="r1"/></sheets></workbook>'], ["xl/_rels/workbook.xml.rels", '<R><Relationship Id="r1" Type="x/worksheet" Target="s.xml"/></R>'], ["xl/s.xml", xml]]);

/* ---------------- reader ---------------- */
test("text, rich text, inline text, numbers, true/false, errors and formulas", async () => {
  const c = cellsOf(await read(one([["plain", { rich: ["Exam", "ple"] }, { inline: " <b>x</b> & y" }, 5550100, true, { err: "#REF!" }, { formula: "A1", v: "saved" }, { formula: "SUM(A1)" }]])));
  assert.deepEqual(c, ["plain", "Example", " <b>x</b> & y", "5550100", "TRUE", "#REF!", "saved", ""]);
});
test("leading zeros, phone numbers and long codes stay readable", async () => {
  const c = cellsOf(await read(one([[{ n: 1234, f: "00000" }, { n: 5550100141, f: "(000) 000-0000" }, { n: 5550100, f: "[<=9999999]###\\-####;\\(###\\)\\ ###\\-####" }, { n: 5550100141, f: "[<=9999999]###\\-####;\\(###\\)\\ ###\\-####" }, "00123", { s: "007", f: "@" }, 12345678901, { n: 1234.5, f: "#,##0.00" }, { n: 0.25, f: "0%" }]])));
  assert.deepEqual(c, ["01234", "(555) 010-0141", "555-0100", "(555) 010-0141", "00123", "007", "12345678901", "1234.5", "25%"]);
});
test("dates in both date systems", async () => {
  const rows = [[{ n: 45000, f: "yyyy-mm-dd" }, { n: 45000.5, f: "m/d/yy h:mm" }, { n: 0.75, f: "h:mm AM/PM" }, { n: 45000, f: "[$-409]d\\-mmm\\-yy;@" }, { iso: "2026-01-02" }]];
  const a = (await read(one(rows))).sheets[0].cells, b = (await read(one(rows), { date1904: true })).sheets[0].cells;
  assert.deepEqual(a.map(c => c.t), ["2023-03-15", "2023-03-15 12:00", "18:00", "2023-03-15", "2026-01-02"]);
  assert.equal(b[0].iso, "2027-03-16"); assert.equal(a[0].kind, "date");
  assert.deepEqual([1, 59, 60, 61].map(n => serialToDate(n, false).iso), ["1900-01-01", "1900-02-28", "1900-02-29", "1900-03-01"]);
  assert.equal(serialToDate(0, true).iso, "1904-01-01");
});
test("merged cells, hidden rows, hidden columns and hidden sheets are reported", async () => {
  const b = await read([{ name: "A", rows: [["t"], ["x", "y"], ["z"]], merges: ["A1:C1"], hiddenRows: [2], hiddenCols: [2] }, { name: "B", hidden: true, rows: [["q"]] }]);
  assert.deepEqual(b.sheets[0].merges, [{ r1: 0, c1: 0, r2: 0, c2: 1 }]);
  assert.ok(b.sheets[0].hiddenRows.has(1)); assert.ok(b.sheets[0].hiddenCols.has(1)); assert.equal(b.sheets[1].hidden, true);
});
test("wrong kinds of file get a clear answer", async () => {
  const t = s => new TextEncoder().encode(s).buffer;
  const ole = extra => { const b = new Uint8Array(4096); b.set([0xD0, 0xCF, 0x11, 0xE0]); [...extra].forEach((ch, i) => { b[1000 + i * 2] = ch.charCodeAt(0); }); return b.buffer; };
  await fails(readXlsx(new ArrayBuffer(0)), "empty");
  await fails(readXlsx(t("a,b\n1,2")), "csv");
  await fails(readXlsx(t("%PDF-1.7")), "type");
  await fails(readXlsx(ole("")), "xls");
  await fails(readXlsx(ole("EncryptedPackage")), "password");
  await fails(readXlsx(new Uint8Array([1, 0, 2, 0]).buffer), "type");
  await fails(readXlsx((await zip([["word/document.xml", "<a/>"]])).buffer), "type");
  await fails(readXlsx((await zip([["xl/workbook.bin", "x"]])).buffer), "type");
  await fails(readXlsx((await makeXlsx(one([["a"]]), { flags: 1 })).buffer), "password");
});
test("cut off and damaged files", async () => {
  const b = await makeXlsx(sampleSheets());
  for (const part of [0.1, 0.5, 0.9, 0.999]) await fails(readXlsx(b.slice(0, Math.floor(b.length * part)).buffer), "broken");
  const bad = await makeXlsx(sampleSheets(), { store: true });
  const at = Buffer.from(bad).indexOf("Example-Pc-01"); bad[at] ^= 1;
  await fails(readXlsx(bad.buffer), "broken");
  for (const xml of ["<worksheet><sheetData>", '<worksheet><row r="1"><c', "</worksheet>", "", '<!DOCTYPE x [<!ENTITY a "b">]><worksheet/>'])
    await fails(readXlsx((await raw(xml)).buffer), "broken");
});
test("a zip bomb is stopped while unpacking, whatever size it claims", async () => {
  const small = await zip([["xl/workbook.xml", new Uint8Array(80 * 1024 * 1024).fill(32)]], { lieAboutSize: true });
  assert.ok(small.length < 200000);
  await fails(readXlsx(small.buffer), "too-big");
});
test("limits: file size, sheets, rows, columns, cells, merges", async () => {
  await fails(readXlsx(new ArrayBuffer(LIMITS.fileBytes + 1)), "too-big");
  await fails(read(Array.from({ length: 41 }, (_, i) => ({ name: "S" + i, rows: [["a"]] }))), "too-big");
  const far = ref => raw('<worksheet><sheetData><row r="1"><c r="' + ref + '"><v>1</v></c></row></sheetData><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells></worksheet>');
  await fails(readXlsx((await far("A30000")).buffer), "too-big");
  await fails(readXlsx((await far("ZZ1")).buffer), "too-big");
  assert.equal((await readXlsx((await far("B2")).buffer)).sheets[0].cells.length, 1);
  await fails(readXlsx((await makeXlsx(one([["a", "b", "c"]]))).buffer, { cells: 2 }), "too-big");
});
test("links to other files are not followed", async () => {
  const b = await zip([["xl/workbook.xml", '<workbook><sheets><sheet name="A" r:id="r1"/></sheets></workbook>'], ["xl/_rels/workbook.xml.rels", '<R><Relationship Id="r1" Type="x/worksheet" TargetMode="External" Target="https://example.com/s.xml"/></R>']]);
  const got = await readXlsx(b.buffer); assert.equal(got.sheets.length, 0); assert.equal(got.notes.length, 1);
});

/* ---------------- matcher ---------------- */
test("a workbook in the shape of the template", async () => {
  const m = await match(sampleSheets());
  assert.equal(m.clientName, "Cedar Hollow Clinic"); assert.equal(m.clientId, "CHC00031");
  assert.deepEqual(m.profile.v, { phone: "(555) 010-0140", contract: "Monthly", address: "200 Sample Ave, Example City, IL 01234", isp: "Example Fiber", emailhost: "Microsoft 365", server: "CHC-SRV01", workgroup: "CHC.local", backup: "Carbonite" });
  assert.deepEqual(["computers", "admin-accounts", "staff-accounts", "network", "devices", "contacts", "domains", "drives", "apps", "support"].map(s => of(m, s).length), [6, 3, 4, 5, 2, 3, 1, 1, 1, 1]);
  const pcs = of(m, "computers"), adm = of(m, "admin-accounts"), router = of(m, "network").find(r => r.v.name === "Router");
  assert.equal(secret(m, pcs[2]), "0007"); assert.equal(pcs[4].pw.pw.flag, "placeholder"); assert.match(pcs[5].warn.join(), /hidden/);
  assert.deepEqual(adm.map(r => r.v.twofa), ["Off", "On", "On with SMS or voice"]);
  assert.equal(adm[1].v.checked, "2026-11-18"); assert.equal(secret(m, adm[1], "codes"), "1111-2222\n3333-4444");
  assert.equal(adm[2].pw.pw.flag, "date"); assert.equal(adm[2].pw.pw.off, true);
  assert.deepEqual(router.v, { name: "Router", ip: "192.168.20.1", user: "admin" }); assert.equal(secret(m, router), "Example-Router-08");
  assert.deepEqual([...new Set(m.left.map(l => l.bucket))].sort(), ["lists", "other", "projects"]);
  noLeak(m, "s1-made-up-token-000", "4417", "Example-Drive-61", "AAAA-BBBB-CCCC-0000");
});
test("mapped drives, applications and support numbers as tables", async () => {
  const m = await match(sampleSheets()), [d] = of(m, "drives"), [a] = of(m, "apps"), [s] = of(m, "support");
  assert.deepEqual(d.v, { name: "S:", path: "\\\\CHC-SRV01\\Shared", user: "frontdesk", notes: "Front desk only" }); assert.equal(secret(m, d), "Example-Drive-61");
  assert.deepEqual(a.v, { name: "Example Charting", version: "12", vendor: "Example Software Co", seats: "5" }); assert.equal(secret(m, a), "AAAA-BBBB-CCCC-0000");
  assert.deepEqual(s.v, { name: "Example Charting", phone: "(555) 010-0177", account: "000098", website: "https://support.example.com" }); assert.deepEqual(s.pw, {});
});
test("mapped drives and support numbers as pairs, and a second key column is held back", async () => {
  const m = await match([
    { name: "Main", rows: [["Mapped Drives"], ["S:", "\\\\srv\\shared"], ["T:", "\\\\srv\\scans"], [], [], ["Support Numbers"], ["Example Dental Software", "(555) 010-0188"], ["Account Number", "44-120"], ["Example Phones", "ask the front desk"]] },
    { name: "Software", rows: [["Application", "Vendor", "License Key", "Serial Number"], ["Example Charting", "Example Co", "Slip-Key-1", "Slip-Serial-2"], ["Example Office", null, "N/A"]] }]);
  assert.deepEqual(of(m, "drives").map(r => [r.v.name, r.v.path]), [["S:", "\\\\srv\\shared"], ["T:", "\\\\srv\\scans"]]);
  assert.deepEqual(of(m, "support").map(r => r.v), [{ name: "Example Dental Software", phone: "(555) 010-0188", account: "44-120" }, { name: "Example Phones", notes: "ask the front desk" }]);
  assert.equal(secret(m, of(m, "apps")[0]), "Slip-Key-1"); assert.equal(of(m, "apps")[1].pw.pw.flag, "placeholder");
  noLeak(m, "Slip-Key-1", "Slip-Serial-2");
});
test("the sections and columns of the page, the worker, the rules and the importer agree", async () => {
  const page = await readFile(new URL("../app.js", import.meta.url), "utf8"), rules = await readFile(new URL("../crm.rules", import.meta.url), "utf8"), worker = await readFile(new URL("../worker/src/index.js", import.meta.url), "utf8");
  const cut = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b));
  const SECTIONS = new Function(cut(page, "const TWOFA = ", "const TABS = ") + "; return SECTIONS;")();
  const PW = new Function(cut(worker, "export const PW_SECTIONS", "const own = ").replace("export ", "") + "; return PW_SECTIONS;")();
  const cols = Object.fromEntries([...cut(rules, "function crmCols()", "function crmStr(").matchAll(/'([a-z-]+)': \[([^\]]+)\]/g)].map(x => [x[1], x[2].split(",").map(s => s.trim().slice(1, -1))]));
  assert.deepEqual(Object.keys(cols).sort(), Object.keys(SECTIONS).sort());
  for (const [sec, S] of Object.entries(SECTIONS)) {
    assert.equal(cols[sec].length, 8, sec);
    assert.deepEqual([...new Set(cols[sec])].sort(), S.cols.filter(c => !c[2]).map(c => c[0]).sort(), sec);
    assert.deepEqual(Object.fromEntries(S.cols.filter(c => c[2]).map(c => [c[0], c[1]])), (PW[sec] || { cols: {} }).cols, sec);
  }
  for (const d of Object.values(TABLE)) for (const k of Object.keys(d.cols)) if (k[0] !== "_") assert.ok(SECTIONS[d.to].cols.some(c => c[0] === k), d.to + "." + k);
});
test("nothing is dropped: every filled cell is placed or listed once", async () => {
  const book = await read(sampleSheets()), m = matchWorkbook(book), listed = refs(m);
  assert.equal(listed.size, m.left.length);
  /* a cell that is not listed must be a value that was placed, or a title, heading or label */
  const placed = new Set([m.clientName, m.clientId, "200 Sample Ave", "Example City", "IL", "01234", "Yes", "No", "SMS", "Yes, SMS", "CHC-Staff", "CHC-Guest", ...m.secrets.values(), ...[m.profile, ...m.rows].flatMap(r => Object.values(r.v))]);
  const label = /^(client|internal|internet provider|phone|contract|address|city|state|zip|server|email|computers?|logmein|location|local|ip|admin|description|account type|username|password|2fa|method|last|backup|employee|wireless|ssid|security|network|isp|router|vpn|domain|make|connection|static|function|first|mobile|office|title|registrar|expiration|name|mfa|mapped|drive|path|applications?|version|licence|vendor|seats|support|company|account|website|notes)/i;
  const lost = book.sheets.flatMap(S => S.cells.filter(c => !listed.has(S.name + "!" + c.r + "," + c.c) && !placed.has(c.t.trim()) && !placed.has(c.t) && !label.test(c.t)).map(c => c.t));
  assert.deepEqual(lost, []);
});
test("reordered and renamed columns, with a column the CRM lacks", async () => {
  const m = await match(one([["Workstations"], ["IP", "PC password", "Host Name", "Purchase date", "User name", "Room"], ["10.0.0.5", "Example-Pw-1", "PC-1", { n: 45000, f: "yyyy-mm-dd" }, "sam", "Lab"]]));
  const r = of(m, "computers")[0];
  assert.deepEqual(r.v, { ip: "10.0.0.5", name: "PC-1", user: "sam", location: "Lab" }); assert.equal(secret(m, r), "Example-Pw-1");
  assert.ok(m.left.some(l => l.under === "Purchase date" && l.text === "2023-03-15"));
});
test("missing sections and an empty workbook", async () => {
  const m = await match(one([["First Name", "Last Name", "Email"], ["Robin", "Ellis", "r@example.com"]], "Employee Contacts"));
  assert.equal(m.rows.length, 1); assert.equal(m.profile, null);
  const e = await match(one([])); assert.deepEqual([e.rows.length, e.left.length, e.secrets.size, e.profile], [0, 0, 0, null]);
});
test("two tables on one sheet, one under the other and side by side", async () => {
  const m = await match(one([["Computers", null, null, null, "Employee Contacts"], ["Computer Name", "Location", null, null, "First Name", "Last Name", "Email"], ["PC-1", "Lab", null, null, "Robin", "Ellis", "r@example.com"], ["PC-2", "Hall", null, null, "Casey", "Lane"], [], [], ["Office Devices"], ["Make and Model", "Static IP"], ["Printer X", "10.0.0.9"]]));
  assert.deepEqual([of(m, "computers").length, of(m, "contacts").length, of(m, "devices").length, m.left.length], [2, 2, 1, 0]);
});
test("merged titles, merged headings and merged values", async () => {
  const m = await match(one([["Computers"], ["Computer Name", "Location", "Login"], [null, null, "Local User", "Local Password"], ["PC-1", "Lab", "sam", "Example-A1"], ["PC-2", null, "kim", "Example-A2"]], "Sheet1", { merges: ["A1:D1", "A2:A3", "B2:B3", "C2:D2", "B4:B5"] }));
  const r = of(m, "computers");
  assert.deepEqual(r.map(x => [x.v.name, x.v.location, x.v.user]), [["PC-1", "Lab", "sam"], ["PC-2", "Lab", "kim"]]);
  assert.match(r[1].warn.join(), /merged/); assert.equal(secret(m, r[1]), "Example-A2");
});
test("HTML in cells stays plain text", async () => {
  const bad = '<img src=x onerror="alert(1)">', m = await match(one([["Computer Name", "Location", "Local User"], [bad, "<b>Lab</b>", "sam"]]));
  assert.equal(of(m, "computers")[0].v.name, bad);
});
test("Username / Password in one column is held back, not saved as a username", async () => {
  const m = await match(one([["Computers"], ["Computer Name", "Location", "Username / Password"], ["PC-1", "Lab", "sam / Hush-Hush-9"]]));
  assert.deepEqual(of(m, "computers")[0].v, { name: "PC-1", location: "Lab" });
  assert.ok(m.left.some(l => l.masked && l.c === 2)); noLeak(m, "Hush-Hush-9");
});
test("passwords inside notes, titles and loose cells never show", async () => {
  const m = await match([
    { name: "Network", rows: [["Network and ISP"], ["Item", "IP", "Username", "Password", "Notes"], ["Router", "10.0.0.1", "admin / Slip-One-1", "Example-R1", "wifi pw: Slip-Two-2"], [], [], [null, null, null, "Slip-Three-3"], ["Password", "Slip-Four-4"], ["Alarm PIN", null, 9911], ["The password is Slip-Five-5"], ["see Example-R1"]] },
    { name: "Notes", rows: [["Safe key"], ["Slip-Six-6"], ["Blue Key 7"]] }]);
  noLeak(m, "Slip-One-1", "Slip-Two-2", "Slip-Three-3", "Slip-Four-4", "9911", "Slip-Five-5", "Slip-Six-6", "Blue Key 7", "Example-R1");
  assert.equal(secret(m, of(m, "network")[0]), "Example-R1");
});
test("a heading about passwords is not a password column", async () => {
  const m = await match(one([["Employee Accounts"], ["Employee", "Username", "Password last changed"], ["Robin", "rellis", { n: 45000, f: "yyyy-mm-dd" }]]));
  assert.equal(m.secrets.size, 0); assert.equal(m.left.filter(l => l.masked).length, 1);
});
test("label and value pairs for wireless and hosting", async () => {
  const m = await match([
    { name: "Main", rows: [["Wireless"], ["SSID", "Office Network"], ["Password", "Example-W1"], ["Guest SSID", "Visitors"], ["Guest Password", "Example-W2"], ["Encryption: WPA2"]] },
    { name: "Domain & Hosting", rows: [["Domain Name:", "example.com"], ["Registrar:", "Example Registrar"], ["Login:", "acct"], ["Password:", "Example-D1"], ["Renewal Date:", "3/14/2027"]] }]);
  const w = of(m, "network"), d = of(m, "domains");
  assert.deepEqual(w.map(r => r.v.name), ["Wi-Fi: Office Network", "Wi-Fi: Visitors"]); assert.deepEqual(w.map(r => secret(m, r)), ["Example-W1", "Example-W2"]);
  assert.equal(w[0].v.notes, "WPA2"); assert.equal(d.length, 1);
  assert.deepEqual(d[0].v, { name: "example.com", registrar: "Example Registrar", user: "acct", expires: "2027-03-14" }); assert.equal(secret(m, d[0]), "Example-D1");
});
test("a table with no title goes to the section its columns fit, administrators when unsure", async () => {
  const m = await match([{ name: "Main", rows: [["x"]] }, { name: "Misc", rows: [["Name", "Username", "Password"], ["Server", "root", "Example-S1"]] }, { name: "Misc 2", rows: [["Computer Name", "LogMeIn Name", "Location"], ["PC-1", "One", "Lab"]] }]);
  assert.equal(of(m, "admin-accounts").length, 1); assert.equal(of(m, "computers").length, 1); assert.ok(m.notes.some(n => n.sec === "admin-accounts"));
});
test("blank template lines with only a drop-down filled in are not rows", async () => {
  const m = await match(one([["Employee Accounts"], ["Employee", "Account Type", "Username", "Password", "2FA"], ["Robin", "365 Account", "r", "Example-1", "Yes"], [null, "365 Account", null, null, "No"], [null, "365 Account", null, null, false]]));
  assert.equal(of(m, "staff-accounts").length, 1); assert.equal(m.left.length, 4);
});
test("long text is cut at 500 characters and the whole of it is listed", async () => {
  const long = "word ".repeat(150).trim(), m = await match(one([["Network and ISP"], ["Item", "IP", "Notes"], ["Switch", "10.0.0.2", long]]));
  assert.equal(of(m, "network")[0].v.notes.length, 500); assert.ok(m.left.some(l => l.text === long));
});
test("dates, 2FA wording, password flags", () => {
  assert.deepEqual(["2026-1-5", "12/2/2026", "2/12/26", "25/12/2026", "Dec 2, 2026", "2-Dec-26", "13/13/2026", "2/30/2026", "soon"].map(parseDay), ["2026-01-05", "2026-12-02", "2026-02-12", "2026-12-25", "2026-12-02", "2026-12-02", "", "", ""]);
  assert.deepEqual(["Yes", "enabled", "Text message", "On, SMS", "No", "Not enabled", "?", "n/a", "Yes - Authy", "Yes, no SMS", "purple"].map(t => twofa(t).choice), ["On", "On", "On with SMS or voice", "On with SMS or voice", "Off", "Off", "Unknown", "Unknown", "On", "", ""]);
  const f = (v, kind = "text") => passwordFlag(v, { kind }).flag;
  assert.deepEqual([f("N/A"), f("none"), f("-"), f("same as above"), f("********"), f("x".repeat(2001)), f("Example-1 "), f("2024-05-01", "date"), f("Example-1")], ["placeholder", "placeholder", "placeholder", "placeholder", "placeholder", "long", "space", "date", null]);
  assert.ok(mayHoldSecret("pw: abc") && mayHoldSecret("password is abc1") && !mayHoldSecret("Ceiling, hallway"));
  assert.ok(secretLabel("Access Code") && !secretLabel("Zip Code"));
});
test("no error message repeats what is in the file", async () => {
  for (const cut of [300, 900, 2000, 5000]) {
    const b = await makeXlsx(sampleSheets(), { store: true }); b.fill(60, cut, cut + 400);
    try { matchWorkbook(await readXlsx(b.buffer)); } catch (e) { assert.equal(e.name, "XlsxError"); assert.ok(!/Example-/.test(e.message + e.stack)); }
  }
});
test("a big sheet is matched in reasonable time", async () => {
  const rows = [["Computers"], ["Computer Name", "LogMeIn Name", "Location", "Local User", "Local Password", "IP Address", "Model"]];
  for (let i = 0; i < 5000; i++) rows.push(["PC-" + i, "Name " + i, "Room " + i, "user" + i, "Example-Big-" + i, "10.0." + (i >> 8) + "." + (i & 255), "Model " + i]);
  const book = await read(one(rows)), t = Date.now(), m = matchWorkbook(book);
  assert.equal(m.rows.length, 5000); assert.ok(Date.now() - t < 5000, "took " + (Date.now() - t) + " ms");
});
test("odd layouts never crash the matcher or leak a password it recognised", async () => {
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const bits = ["Computers", "Password", "Username", "Name", "Wireless", "SSID", "Domain", "Phone", null, null, "ISP", "Support Numbers", "Client Name", "Yes", 5, { n: 45000, f: "m/d/yy" }, "Mapped Drives", "Notes", "Lab"];
  for (let i = 0; i < 300; i++) {
    const top = 1 + rnd(10), grid = Array.from({ length: 12 }, () => Array.from({ length: 6 }, () => bits[rnd(bits.length)]));
    const r = rnd(11), c = rnd(6); grid[r][c] = "Password"; grid[r + 1][c] = "Slip-Rnd-1";
    const book = await read(one(grid, "S", { merges: ["A" + top + ":C" + (top + 1)] })), m = matchWorkbook(book);
    assert.equal(refs(m).size, m.left.length);
    try { assert.ok(!JSON.stringify({ ...m, secrets: null }).includes("Slip-Rnd-1")); } catch (e) { console.error(JSON.stringify({ i, grid, r, c, top, rows: m.rows, left: m.left.filter(l => l.text.includes("Slip")) })); throw e; }
  }
});

test("rows start in the plan's access group, not just their section's", async () => {
  const m = matchWorkbook(await readXlsx(await makeXlsx(sampleSheets())));
  const vpn = m.rows.filter(r => r.sec === "network" && /vpn/i.test(r.v.name)), wifi = m.rows.filter(r => /^Wi-Fi: /.test(r.v.name || ""));
  assert.ok(vpn.length && vpn.every(r => r.group === "server"));
  assert.ok(wifi.length && wifi.every(r => r.group === "general"));
  assert.ok(m.rows.filter(r => /global admin/i.test(r.v.name)).every(r => r.group === "cloud"));
  assert.equal(startGroup("network", { name: "Router" }, false), "");
  assert.equal(startGroup("network", { name: "Office VPN" }, true), "server");
  assert.equal(startGroup("computers", { name: "ABC-SRV01" }, false), "server");
  assert.equal(startGroup("computers", { name: "ABC-FRONT01" }, false), "");
  assert.equal(startGroup("staff-accounts", { name: "Jordan Avery", type: "365 Global Admin" }, false), "cloud");
});
