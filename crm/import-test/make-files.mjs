// Writes made-up test workbooks for trying the import by hand:
//   node crm/import-test/make-files.mjs <folder>
// Keep the folder outside the repo. Everything in the files is invented.
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { makeXlsx, sampleSheets } from "../sample-xlsx.js";

const dir = process.argv[2];
if (!dir) { console.error("Say which folder to write to."); process.exit(1); }
await mkdir(dir, { recursive: true });
const whole = await makeXlsx(sampleSheets());
const files = {
  "made-up-client.xlsx": whole,
  "made-up-existing.xlsx": await makeXlsx(sampleSheets({ name: "Maple Grove Dental", dom: "maplegrovedental.example" })),
  "cut-off.xlsx": whole.slice(0, Math.floor(whole.length / 2)),
  "empty.xlsx": await makeXlsx([{ name: "Sheet1", rows: [] }]),
  "really-a-csv.xlsx": new TextEncoder().encode("Name,Phone\nRobin,555-0100\n")
};
for (const [name, bytes] of Object.entries(files)) { await writeFile(join(dir, name), bytes); console.log(join(dir, name)); }
