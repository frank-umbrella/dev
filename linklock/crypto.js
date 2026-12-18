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
