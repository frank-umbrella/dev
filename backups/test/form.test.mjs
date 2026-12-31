// Backup Audits: which checks the audit form asks for (0.21.0).
// Run from the backups folder:  node test/form.test.mjs
// It evaluates the test-extract block (lists, FIELDS) and the form-extract
// block from index.html on their own, so it tests the code that ships.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
const cut = (start, end) => html.split(start)[1].split(end)[0].replace(/^[^\n]*\n/, "");
const names = "FIELDS, FORM_SECTIONS, MACHINE_KEYS, SETUP_KEYS, CHECK_KEYS, APPLY_RULE, isFiller, guessMachineType, machineContext, fieldApplies, carryOver, fitToMachine, knownDrives";
const api = new Function(cut("/* test-extract:start", "/* test-extract:end */") + "\n" + cut("/* form-extract:start", "/* form-extract:end */") + `\nreturn { ${names} };`)();
const { FIELDS, FORM_SECTIONS, MACHINE_KEYS, SETUP_KEYS, CHECK_KEYS, APPLY_RULE, isFiller, guessMachineType, machineContext, fieldApplies, carryOver, fitToMachine, knownDrives } = api;
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); n++; };

// 1. Every field that is typed in has exactly one place in the form. A field
// left out would be saved as blank over what is stored.
const placed = [...MACHINE_KEYS, "backupSolutions", ...FORM_SECTIONS.flatMap(s => [...s.keys, ...(s.more || [])]), ...SETUP_KEYS];
eq([...placed].sort(), FIELDS.filter(f => !f.derived).map(f => f.k).sort(), "every field is placed once");
for (const k of [...CHECK_KEYS, ...Object.keys(APPLY_RULE)]) ok(FIELDS.some(f => f.k === k), `${k} is a real field`);

// 2. The ticks and the machine type decide what is asked.
const ctx = (machineType, ...backupSolutions) => machineContext({ machineType, backupSolutions });
const wsbVm = ctx("Virtual machine", "Windows Server Backup");
for (const k of ["recoveryMediaTested", "recoveryMediaCreated", "lastBackup", "agentInstalled", "veeamUsername", "filesProtected", "driveState", "openManage", "idracIp"])
  ok(!fieldApplies(k, wsbVm), `${k} is not asked on a virtual machine with only Windows Server Backup`);
for (const k of ["disk1Dest", "totalBackups", "backupsAvailable", "disk1Latest", "vmGen", "errors", "notes", "username"]) ok(fieldApplies(k, wsbVm), `${k} is asked there`);
const veeam = ctx("Physical server", "Veeam (Cloud)");
ok(fieldApplies("recoveryMediaTested", veeam) && fieldApplies("openManage", veeam), "Veeam on a physical server asks for recovery media and OpenManage");
ok(!fieldApplies("disk1Dest", veeam) && !fieldApplies("veeamLocalUsbJob", veeam), "cloud only: no local disk, no USB job");
const usb = ctx("Workstation", "Veeam (Local USB)");
ok(fieldApplies("disk1Dest", usb) && fieldApplies("veeamLocalUsbJob", usb) && !fieldApplies("vssSettings", usb), "Veeam USB asks for the disk, not the VSS setting");
ok(fieldApplies("driveState", usb) && !fieldApplies("idracIp", usb), "a workstation has drives but no iDRAC");
ok(!fieldApplies("driveState", machineContext({})) && fieldApplies("driveState", machineContext({}, true)), "unknown type: hidden on a new audit, shown on an old record");

// 3. The spreadsheet's fillers and the machine type they imply.
for (const v of ["", null, "--", "No", "VM - N/A", "Workstation - N/A", [], ["VM - N/A"]]) ok(isFiller(v), `${JSON.stringify(v)} is filler`);
for (const v of [0, "Yes", "Online", "None found", ["OpenManage"]]) ok(!isFiller(v), `${JSON.stringify(v)} is a value`);
eq(guessMachineType({ openManage: "VM - N/A" }), "Virtual machine", "VM from OpenManage");
eq(guessMachineType({ hwMonitoring: ["Workstation - N/A"], vmGen: "--" }), "Workstation", "workstation from monitoring");
eq(guessMachineType({ openManage: "Installed", localType: "VM - N/A" }), "Physical server", "OpenManage installed wins over a local filler");
eq(guessMachineType({ vmGen: "2" }), "Virtual machine", "a VM generation");
eq(guessMachineType({ client: "x" }), "", "no guess without a hint");
eq(guessMachineType({ machineType: "Workstation", openManage: "Installed" }), "Workstation", "a saved type wins");

// 4. A re-audit keeps the setup and drops the old results.
const last = { client: "A", server: "S", username: "admin", disk1Dest: "D1", disk1Latest: "2026-12-01", totalBackups: 4, errors: "old", notes: "n", lastBackup: "2026-12-02", agentInstalled: "\u2714" };
eq(carryOver(last), { client: "A", server: "S", username: "admin", disk1Dest: "D1", agentInstalled: "\u2714" }, "checks start blank, setup carries over");

// 5. What is saved.
const saved = fitToMachine({ ...last, recoveryMediaTested: "\u2714", carbonite: "Yes", filesProtected: 9, hwMonitoring: ["OpenManage"], localType: "" }, wsbVm, true);
eq([saved.recoveryMediaTested, saved.lastBackup, saved.filesProtected, saved.hwMonitoring, saved.carbonite, saved.localType], ["--", "", null, [], "No", "Windows Server Backup"], "new audit: nothing left over from backups it does not have");
eq([saved.disk1Dest, saved.totalBackups, saved.username], ["D1", 4, "admin"], "new audit: what applies is kept");
const edited = fitToMachine({ lastBackup: "2026-12-02", carbonite: "", localType: "VM - N/A" }, machineContext({ machineType: "Virtual machine", backupSolutions: ["Veeam (Cloud)"] }, true), false);
eq(edited, { lastBackup: "2026-12-02", carbonite: "", localType: "VM - N/A" }, "an edit changes nothing it was not asked to");
eq(fitToMachine({ driveState: "Failed" }, ctx("Virtual machine"), false).driveState, "Failed", "an edit never blanks a stored value");

// 6. The drive list: this machine only, newest first, no repeats or fillers.
const audits = [
  { client: "A", server: "S", auditDate: "2026-11-01", disk1Dest: "OLD", pastDisks: "OLDER\n" },
  { client: "A", server: "S", auditDate: "2026-12-01", disk1Dest: "NEW\nSECOND", pastDisks: "OLD" },
  { client: "A", server: "T", auditDate: "2026-12-05", disk1Dest: "OTHER" },
  { client: "A", server: "S", auditDate: "", disk1Dest: "VM - N/A" },
];
eq(knownDrives(audits, "A", "S"), ["NEW", "SECOND", "OLD", "OLDER"], "drives of this machine");

console.log(`form.test: ${n} checks passed`);
