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
  // 0.3.2: the message to the recipient is checked against the secret the same way
  ["Wi-Fi for the Acme front desk. Call me if it fails.", "Guest: 4821-ABXQ-77", false],
  ["Here it is: 4821-ABXQ-77, call me", "4821-ABXQ-77", true],
  ["The new one is Hunter2! like before", "user: bob\npass: Hunter2!", true],
  // ...and the label and the message against the passphrase (the passphrase plays the secret's part)
  ["Passphrase is blue river lamp", "blue river lamp", true], ["Front desk Wi-Fi", "blue river lamp", false],
  ["Use otter-77! to open it", "otter-77!", true], ["Router login", "otter-77!", false],
  ["Call me for the passphrase", "lamp", false], ["the word is lamp", "lamp", true],
];
let bad = 0;
for (const [label, secret, want] of cases) { const got = L(label, secret); if (got !== want) { bad++; console.log("FAIL", JSON.stringify(label), JSON.stringify(secret), "got", got); } }
console.log(cases.length - bad, "of", cases.length, "pass"); if (bad) process.exit(1);
