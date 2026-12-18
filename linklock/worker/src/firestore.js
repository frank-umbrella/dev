// Read-only Firestore REST access through a Google service account.
//
// Trimmed from crm/worker/src/firestore.js: the worker signs a JWT with the
// service account's private key, trades it for an OAuth access token, and
// reads documents with it. crm-worker signs with the jose library; this copy
// signs with WebCrypto directly so the worker needs no dependency. The
// service account bypasses security rules, so watchtower/firestore.rules does
// not change for LinkLock.

export const FIRESTORE_BASE = 'https://firestore.googleapis.com/v1';
export const SCOPE_DATASTORE = 'https://www.googleapis.com/auth/datastore';

let tokenCache = { token: null, expiresAt: 0 };

export function _resetTokenCache() {
  tokenCache = { token: null, expiresAt: 0 };
}

// A key piped through PowerShell 5.1 arrives with a UTF-8 byte-order mark in
// front, which JSON.parse rejects. Strip it and stray whitespace.
export function parseServiceAccount(raw) {
  const text = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON (did the key file get a byte-order mark?)');
  }
}

const b64url = bytes => {
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64urlJson = o => b64url(new TextEncoder().encode(JSON.stringify(o)));

function pemToDer(pem) {
  const body = String(pem || '').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// The signed assertion Google's token endpoint trades for an access token.
export async function serviceAccountAssertion(sa, scope, nowMs = Date.now()) {
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(nowMs / 1000);
  const head = b64urlJson({ alg: 'RS256', typ: 'JWT' });
  const claims = b64urlJson({ iss: sa.client_email, aud: tokenUri, scope, iat, exp: iat + 3600 });
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claims));
  return { tokenUri, jwt: head + '.' + claims + '.' + b64url(new Uint8Array(sig)) };
}

export async function getAccessToken(env) {
  if (tokenCache.token && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error('FIREBASE_SERVICE_ACCOUNT secret is not set');
  const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
  const { tokenUri, jwt } = await serviceAccountAssertion(sa, SCOPE_DATASTORE);
  const resp = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + jwt,
  });
  if (!resp.ok) throw new Error('Service account token exchange failed: ' + resp.status);
  const data = await resp.json();
  tokenCache = { token: data.access_token, expiresAt: Date.now() + (data.expires_in - 120) * 1000 };
  return data.access_token;
}

// ---------------------------------------------------------------------
// Value codec: Firestore REST typed values -> plain JS
// ---------------------------------------------------------------------

export function decodeValue(fv) {
  if (!fv || typeof fv !== 'object') return null;
  if ('nullValue' in fv) return null;
  if ('booleanValue' in fv) return fv.booleanValue;
  if ('integerValue' in fv) return Number(fv.integerValue);
  if ('doubleValue' in fv) return Number(fv.doubleValue);
  if ('stringValue' in fv) return fv.stringValue;
  if ('timestampValue' in fv) return new Date(fv.timestampValue);
  if ('referenceValue' in fv) return fv.referenceValue;
  if ('bytesValue' in fv) return fv.bytesValue;
  // An empty array or map comes back with the inner key missing.
  if ('arrayValue' in fv) return (fv.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in fv) return decodeFields(fv.mapValue.fields || {});
  return null;
}

export function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) out[k] = decodeValue(v);
  return out;
}

// ---------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------

function docsRoot(env) {
  return 'projects/' + env.FIREBASE_PROJECT_ID + '/databases/(default)/documents';
}

// One document as plain fields, or null when it does not exist.
export async function getDoc(env, token, path) {
  const resp = await fetch(FIRESTORE_BASE + '/' + docsRoot(env) + '/' + path, { headers: { Authorization: 'Bearer ' + token } });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error('Firestore GET failed: ' + resp.status);
  return decodeFields((await resp.json()).fields);
}

// Several documents with one access token, in the order asked.
export async function readDocs(env, paths) {
  const token = await getAccessToken(env);
  return Promise.all(paths.map(p => getDoc(env, token, p)));
}
