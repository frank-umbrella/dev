// Password encryption for the CRM (PLAN section 5).
//
// AES-256-GCM with a 32-byte key held only as the worker secret CRM_KEY
// (base64). Each value gets a fresh 12-byte IV. The secret's own id is bound
// in as additional data, so a stored value copied onto another record does
// not decrypt there. keyVersion lets the key be rotated later: CRM_KEY is
// version 1; a CRM_KEY_2 would be version 2.

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
export function unb64(s) {
  const bin = atob(String(s || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const keyCache = new Map();
async function keyFor(env, version) {
  const name = version === 1 ? 'CRM_KEY' : 'CRM_KEY_' + version;
  const raw = env[name];
  if (!raw) throw new Error(name + ' is not set');
  const hit = keyCache.get(name);
  if (hit && hit.raw === raw) return hit.key;
  const bytes = unb64(String(raw).trim());
  if (bytes.length !== 32) throw new Error(name + ' must be 32 bytes, base64');
  const key = await crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  keyCache.set(name, { raw, key });
  return key;
}

export const CURRENT_KEY_VERSION = 1;

export async function encryptValue(env, id, plaintext) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(env, CURRENT_KEY_VERSION);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, key, enc.encode(plaintext));
  return { ct: b64(new Uint8Array(ct)), iv: b64(iv), keyVersion: CURRENT_KEY_VERSION };
}

export async function decryptValue(env, id, stored) {
  const key = await keyFor(env, Number(stored.keyVersion) || 1);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(stored.iv), additionalData: enc.encode(id) }, key, unb64(stored.ct));
  return dec.decode(pt);
}
