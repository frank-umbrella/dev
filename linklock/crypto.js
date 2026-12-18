// LinkLock's browser encryption, shared by the public page (linklock/index.html)
// and the staff page (linklock/dash/). AES-GCM with a fresh 256-bit key and a
// 12-byte IV per secret. The key is exported into the link after the #, so it
// never reaches any server; only ciphertext and iv are sent.

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64url(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64url(str) {
  let s = str.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function generateKey() {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function exportKey(k) {
  const raw = await crypto.subtle.exportKey("raw", k);
  return b64url(new Uint8Array(raw));
}

export async function importKey(b64) {
  return crypto.subtle.importKey("raw", unb64url(b64), { name: "AES-GCM" }, false, ["decrypt"]);
}

// { ciphertext, iv, keyB64 }, all base64url. Only ciphertext and iv go to the server.
export async function encryptText(plaintext) {
  const key = await generateKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext));
  return {
    ciphertext: b64url(new Uint8Array(ct)),
    iv: b64url(iv),
    keyB64: await exportKey(key)
  };
}

export async function decryptText(ciphertextB64, ivB64, keyB64) {
  const key = await importKey(keyB64);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64url(ivB64) }, key, unb64url(ciphertextB64));
  return dec.decode(pt);
}

// ---- 0.3.2: passphrase links (staff page creates, public page opens) ----
// The passphrase is stretched with PBKDF2-SHA-256 over a random 16-byte salt
// into 64 bytes. The first 32 (passAuth) go to the server, which keeps only a
// SHA-256 of them and asks for them again before it hands the secret out. The
// last 32 (passKey) never leave the browser: the secret is encrypted with
// SHA-256(link key || passKey), so the full link alone cannot open it. The
// recipient message stays under the plain link key, so it shows before the
// passphrase is typed.

export const PASS_ITERATIONS = 310000;
export const PASS_MIN = 4;
export const PASS_MAX = 100;

// Leading and trailing spaces are dropped (a pasted passphrase often brings
// one) and the text is put in one Unicode form, so the same visible
// passphrase always gives the same bytes.
export const cleanPassphrase = p => String(p == null ? "" : p).normalize("NFC").trim();

// { authToken, passKey }, 32 bytes each, from the passphrase and the salt bytes.
export async function derivePass(passphrase, saltBytes) {
  const base = await crypto.subtle.importKey("raw", enc.encode(cleanPassphrase(passphrase)), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: PASS_ITERATIONS }, base, 512));
  return { authToken: bits.slice(0, 32), passKey: bits.slice(32) };
}

// The AES-GCM key for a passphrase link's secret: SHA-256(link key bytes || passKey).
export async function combineKey(linkKeyBytes, passKey) {
  const both = new Uint8Array(linkKeyBytes.length + passKey.length);
  both.set(linkKeyBytes, 0);
  both.set(passKey, linkKeyBytes.length);
  const raw = await crypto.subtle.digest("SHA-256", both);
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function seal(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text));
  return { ct: b64url(new Uint8Array(ct)), iv: b64url(iv) };
}

// Encrypts a secret with the staff page's options. Returns
// { ciphertext, iv, keyB64, note: { ct, iv } | null, passSalt, passAuth }:
// everything but keyB64 is sent to the server; keyB64 goes in the link.
// note and passphrase are optional (empty means none).
export async function encryptWithOptions(secret, { note = "", passphrase = "" } = {}) {
  const key = await generateKey();
  const keyBytes = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  let secretKey = key, passSalt = null, passAuth = null;
  if (cleanPassphrase(passphrase)) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const { authToken, passKey } = await derivePass(passphrase, salt);
    secretKey = await combineKey(keyBytes, passKey);
    passSalt = b64url(salt);
    passAuth = b64url(authToken);
  }
  const s = await seal(secretKey, secret);
  return {
    ciphertext: s.ct,
    iv: s.iv,
    keyB64: b64url(keyBytes),
    note: note ? await seal(key, note) : null,
    passSalt,
    passAuth
  };
}

// Recipient side: { passAuth (to send), passKey (to keep) } for a typed passphrase.
export async function passAuthFor(passphrase, passSaltB64) {
  const { authToken, passKey } = await derivePass(passphrase, unb64url(passSaltB64));
  return { passAuth: b64url(authToken), passKey };
}

// Opens a revealed secret: with passKey for a passphrase link, without for any other.
export async function decryptSecret(ciphertextB64, ivB64, keyB64, passKey = null) {
  if (!passKey) return decryptText(ciphertextB64, ivB64, keyB64);
  const key = await combineKey(unb64url(keyB64), passKey);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64url(ivB64) }, key, unb64url(ciphertextB64));
  return dec.decode(pt);
}
