// Backup Audits: a server's history, the import's duplicate check, and finding
// a machine in Watchtower (0.22.0).
// Run from the backups folder:  node test/history.test.mjs
// It evaluates the marked blocks from index.html on their own, so it tests the
// code that ships.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
const cut = name => html.split(`/* ${name}-extract:start`)[1].split(`/* ${name}-extract:end */`)[0].replace(/^[^\n]*\n/, "");
const names = "splitImport, whatChanged, buildTimeline, hostNames, clientMatch, matchMachine, updatesFrom, guessMachineType, machineContext, fieldApplies";
const api = new Function(["test", "form", "history"].map(cut).join("\n") + `\nreturn { ${names} };`)();
const { splitImport, whatChanged, buildTimeline, hostNames, clientMatch, matchMachine, updatesFrom, guessMachineType, machineContext, fieldApplies } = api;
let n = 0;
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); n++; };

// 1. Import leaves out rows that are already in the app.
const row = (client, server, auditDate) => ({ doc: { client, server, auditDate }, pw: "" });
const have = [{ client: "Hale", server: "SRV1", auditDate: "2026-12-22" }, { client: "Hale", server: "OLD" }];
const split = splitImport([row(" hale ", "srv1", "2026-12-22"), row("Hale", "SRV1", "2026-12-30"), row("Hale", "SRV2", "2026-12-22"), row("Hale", "OLD", "")], have);
eq(split.fresh.map(r => r.doc.server + r.doc.auditDate), ["SRV12026-12-30", "SRV22026-12-22"], "a newer date and another server are new");
eq(split.dup.length, 2, "same client, server and date is skipped, spacing and case aside, dated or not");
eq(splitImport([row("A", "S", "2026-12-01"), row("A", "S", "2026-12-01")], []).fresh.length, 2, "two setups on one server in one file both stay");

// 2. What changed between two audits.
eq(whatChanged({ driveState: "--", errors: "" }, { errors: "Disk full" }).map(c => c.field), ["Errors"], "a filler and a blank are the same");
eq(whatChanged({ auditor: "A", auditDate: "2026-11-01", password: "x" }, { auditor: "B", auditDate: "2026-12-01", password: "y" }), [], "who, when and passwords are never listed");
eq(whatChanged({ lastBackup: "2026-11-01" }, { lastBackup: "2026-12-01" })[0].date, true, "a date is marked as one");
eq(whatChanged({ backupSolutions: ["Carbonite"] }, { backupSolutions: ["Carbonite", "Veeam (Cloud)"] })[0].to, "Carbonite, Veeam (Cloud)", "ticks read as a list");

// 3. The timeline: newest first, each audit against the one before it.
const audits = [{ id: "b", auditDate: "2026-12-22", errors: "" }, { id: "a", auditDate: "2026-11-24", errors: "Old" }];
const tl = buildTimeline(audits, [
  { action: "create", auditId: "b", at: "2026-12-22T15:00:00" },
  { action: "create", auditId: "gone", at: "2026-10-01T15:00:00" },
  { action: "update", auditId: "a", at: "2026-12-01T15:00:00" }]);
eq(tl.map(x => x.kind === "audit" ? x.audit.id : x.ev.action + x.ev.auditId), ["b", "updatea", "a", "creategone"], "order, and no second line for an audit still here");
eq([tl[0].changes.length, tl[2].first], [1, true], "changes sit on the later audit; the earliest is the first");

// 4. Machine names and clients.
eq(hostNames('inland-dc "Inland_DC"'), ["inland-dc", "Inland_DC"], "both names");
eq(hostNames('server2 "WAD Dentrix Server"'), ["server2"], "a quoted description is not a name");
eq(hostNames("TMJs-iMac.local"), ["TMJs-iMac"], ".local is dropped");
eq(hostNames(undefined), [], "no name");
eq([clientMatch("Hale DDS", "Hale"), clientMatch("Hale DDS", "Tentler"), clientMatch("Glenbrook Dental Associates", "Glenbrook Dental Assosciates"), clientMatch("", "Hale")], ["sure", "", "maybe", ""], "client names");
const agents = [{ hostname: "SERVER2", client: "Hale DDS", lastCheckin: "2026-12-30" }, { hostname: "SERVER2", client: "Celtic CP", lastCheckin: "2026-12-31" }];
eq(matchMachine(agents, "Hale", "server2").agent.client, "Hale DDS", "the same name at another client is never used");
eq(matchMachine(agents, "Tentler", "SERVER2"), null, "no client match, no machine");
eq(matchMachine([{ hostname: "S-1", client: "Orland A" }, { hostname: "S-1", client: "Orland B" }], "Orland C", "S-1"), null, "two maybes are no match");

// 5. Update details.
const now = +new Date("2026-12-31T12:00:00");
const u = updatesFrom({ lastCheckin: "2026-12-30T12:00:00", report: { windowsUpdates: { pendingCount: 3, rebootRequired: true }, hotfixes: { recent: [{ installedOn: "2026-12-15" }] } } }, now);
eq([u.updatesPending, u.lastWindowsUpdate, u.old], ["3, restart needed", "2026-12-15", false], "a recent report");
eq(updatesFrom({ lastCheckin: "2026-12-30T12:00:00", report: { windowsUpdates: { pendingCount: 0 } } }, now).updatesPending, "0", "none pending is an answer");
eq(updatesFrom({ lastCheckin: "2026-12-01T12:00:00", report: { windowsUpdates: { _error: "x", pendingCount: 0 } } }, now), { updatesPending: "", lastWindowsUpdate: "", ms: +new Date("2026-12-01T12:00:00"), old: true }, "a failed check is no answer, and the report is old");

// 6. Hyper-V host.
eq(guessMachineType({ server: "HALE-HYPERV", openManage: "Installed" }), "Hyper-V host", "from the name");
eq(guessMachineType({ server: "X-HYPERV", openManage: "VM - N/A" }), "Virtual machine", "what the record says wins over the name");
eq(guessMachineType({ server: "SRV1", openManage: "Installed" }), "Physical server", "other hardware stays physical");
const host = machineContext({ machineType: "Hyper-V host", backupSolutions: [] });
eq(["openManage", "driveState", "vmGen"].map(k => fieldApplies(k, host)), [true, true, false], "a host is asked about its hardware");

console.log(`history.test: ${n} checks passed`);
