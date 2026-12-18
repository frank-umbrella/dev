// Run: node linklock/dash/label-check.test.mjs
import { labelLeaksSecret as L } from "./label-check.js";
const cases = [
  ["test123", "test123", true], ["My test123 link", "test123", true], ["TEST123", "test123", true],
  ["Acme admin Hunter2!", "user: bob\npass: Hunter2!", true], ["bob login", "bob\nHunter2!", false],
  ["Hunter2", "Hunter2!", true], ["user: bob", "user: bob\npass: x9", true],
  ["Front desk Wi-Fi", "Wi-Fi guest: 4821-ABXQ-77", false], ["Acme admin login", "admin / Tr0ub4dor&3", false],
  ["Printer admin page", "correcthorsebattery", false], ["note correcthorsebattery", "correcthorsebattery staple", true],
  ["", "abc", false], ["My test", "test123", false], ["Room 12", "12", false], ["pin 4821", "4821", true],
  ["Shared mailbox password", "password: Xy7!kd", false],
];
let bad = 0;
for (const [label, secret, want] of cases) { const got = L(label, secret); if (got !== want) { bad++; console.log("FAIL", JSON.stringify(label), JSON.stringify(secret), "got", got); } }
console.log(cases.length - bad, "of", cases.length, "pass"); if (bad) process.exit(1);
