// Does a label give away the secret it describes?
//
// The label is stored as plain text on the server so the list can show it,
// while the secret is encrypted and the server never sees it. This check can
// therefore only run here, in the browser, before anything is sent.
//
// It flags a label that contains the whole secret, a whole line of it, or a
// password-looking piece of it, and a label whose own password-looking word
// appears inside the secret (a label of "Hunter2" for a secret of "Hunter2!").
// Ordinary words are left alone, so "Front desk Wi-Fi" is fine for a secret
// of "Wi-Fi guest: 4821-ABXQ-77".
//
// 0.3.2: the staff page runs the same check on the message to the recipient
// (it shows before the reveal), and on the label and the message against the
// passphrase, which plays the secret's part there.

const norm = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
const pieces = s => norm(s).split(/[\s:=,;|/\\]+/).filter(Boolean);
// Six or more characters with a digit or a symbol in it, or ten or more of anything.
const looksSecret = t => (t.length >= 6 && /[^a-z]/.test(t)) || t.length >= 10;

export function labelLeaksSecret(label, secret) {
  const l = norm(label);
  const s = norm(secret);
  if (!l || !s) return false;
  if (s.length >= 3 && l.includes(s)) return true;
  for (const line of String(secret).split(/\r?\n/)) {
    const n = norm(line);
    if (n.length >= 4 && l.includes(n)) return true;
  }
  for (const t of pieces(secret)) if (looksSecret(t) && l.includes(t)) return true;
  for (const t of pieces(label)) if (looksSecret(t) && /[^a-z]/.test(t) && s.includes(t)) return true;
  return false;
}
