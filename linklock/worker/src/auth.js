// Staff sign-in check for linklock-worker 0.2.0.
//
// Trimmed copy of crm/worker/src/auth.js (verifyIdToken, rosterRole,
// staleSignIn and the shape of requireCrm). Keep the token checks in step
// with that copy.
//
// The staff page sends the person's Firebase ID token as
// `Authorization: Bearer <jwt>`. The worker checks it with WebCrypto against
// Google's published keys, requires a verified @umbrellaautomation.com
// address, then reads the person's roster entry (loadout_users/{uid}) and the
// Onboarding default (loadout_settings/gate) with the service account, and
// lets the person in only when LinkLock is switched on for them.

import { readDocs } from './firestore.js';

export const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const STAFF_EMAIL = /@umbrellaautomation\.com$/i;
const LEEWAY_S = 60;
const DEFAULT_KEYS_TTL_S = 3600;
// The app's key on the Access page (apps.linklock, loadout_settings/gate.linklock).
export const APP_KEY = 'linklock';

export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

// ---------------------------------------------------------------------
// Google's signing keys, cached in module memory for the response's max-age
// ---------------------------------------------------------------------

let keyCache = { keys: null, expiresAt: 0 };

export function _resetKeyCache() {
  keyCache = { keys: null, expiresAt: 0 };
}

export function maxAgeSeconds(cacheControl) {
  const m = /(?:^|,)\s*max-age\s*=\s*(\d+)/i.exec(cacheControl || '');
  return m ? Number(m[1]) : null;
}

export async function importKeySet(jwks) {
  const keys = new Map();
  for (const k of jwks || []) {
    if (!k || k.kty !== 'RSA' || !k.kid || !k.n || !k.e) continue;
    if (k.alg && k.alg !== 'RS256') continue;
    keys.set(k.kid, await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: k.n, e: k.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    ));
  }
  return keys;
}

async function signingKeys(deps) {
  if (deps.keys) return importKeySet(deps.keys);
  const now = deps.now();
  if (keyCache.keys && keyCache.expiresAt > now) return keyCache.keys;
  let resp;
  try {
    resp = await deps.fetch(JWKS_URL, { headers: { 'User-Agent': 'linklock-worker' } });
  } catch {
    throw new HttpError(502, 'keys_unreachable');
  }
  if (!resp.ok) throw new HttpError(502, 'keys_unreachable');
  const body = await resp.json();
  const keys = await importKeySet(body && body.keys);
  const ttl = maxAgeSeconds(resp.headers.get('Cache-Control'));
  keyCache = { keys, expiresAt: now + Math.max(60, ttl == null ? DEFAULT_KEYS_TTL_S : ttl) * 1000 };
  return keys;
}

// ---------------------------------------------------------------------
// Token verification
// ---------------------------------------------------------------------

export function b64urlToBytes(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('not base64url');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const decodeJson = part => JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
const unauthorized = () => new HttpError(401, 'unauthorized');

// Returns the token's claims, or throws a 401 HttpError.
export async function verifyIdToken(jwt, projectId, deps) {
  const parts = typeof jwt === 'string' ? jwt.split('.') : [];
  if (parts.length !== 3) throw unauthorized();
  let header, payload, sig;
  try {
    header = decodeJson(parts[0]);
    payload = decodeJson(parts[1]);
    sig = b64urlToBytes(parts[2]);
  } catch {
    throw unauthorized();
  }
  if (!header || header.alg !== 'RS256') throw unauthorized();
  if (typeof header.kid !== 'string' || !header.kid) throw unauthorized();

  const keys = await signingKeys(deps);
  const key = keys.get(header.kid);
  if (!key) throw unauthorized();
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw unauthorized();

  const nowS = Math.floor(deps.now() / 1000);
  if (!payload || typeof payload !== 'object') throw unauthorized();
  if (payload.aud !== projectId) throw unauthorized();
  if (payload.iss !== 'https://securetoken.google.com/' + projectId) throw unauthorized();
  if (typeof payload.exp !== 'number' || payload.exp + LEEWAY_S <= nowS) throw unauthorized();
  if (typeof payload.iat !== 'number' || payload.iat - LEEWAY_S > nowS) throw unauthorized();
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw unauthorized();
  return payload;
}

// ---------------------------------------------------------------------
// Roster and the LinkLock switch
// ---------------------------------------------------------------------

// Mirrors loadoutRole(): active defaults to true, role defaults to tech.
export function rosterRole(doc) {
  if (!doc) return null;
  if ((doc.active === undefined || doc.active === null ? true : doc.active) !== true) return 'none';
  return doc.role || 'tech';
}

// Same test as the staff page and the Access Portal (def: false): an admin
// always; otherwise the person's own apps.linklock if set; otherwise the
// Onboarding default gate.linklock, where a missing key is OFF.
export function linklockOpen(role, roster, gate) {
  if (!role || role === 'none') return false;
  if (role === 'admin') return true;
  const apps = roster && roster.apps && typeof roster.apps === 'object' ? roster.apps : null;
  if (apps && Object.prototype.hasOwnProperty.call(apps, APP_KEY)) return apps[APP_KEY] === true;
  return !!(gate && gate[APP_KEY] === true);
}

// Access Portal "Sign out everywhere": a sign-in made before signOutAt is stale.
export function staleSignIn(roster, claims) {
  const at = roster && roster.signOutAt;
  const ms = at instanceof Date ? at.getTime() : 0;
  if (!ms) return false;
  const t = Number(claims && claims.auth_time);
  return !(t > 0) || t * 1000 <= ms;
}

// { uid, email, role, isAdmin } for someone LinkLock is switched on for.
// Otherwise throws an HttpError: 401 no, bad or stale token; 403 wrong
// domain, unverified, not on the roster, paused, or switched off; 502/503
// when the worker itself cannot check.
// deps: { now, fetch, keys, read(path) } may stand in for the network in tests.
export async function requireStaff(request, env, deps = {}) {
  const d = {
    now: deps.now || (() => Date.now()),
    fetch: deps.fetch || ((...a) => fetch(...a)),
    keys: deps.keys || null,
  };
  if (!env.FIREBASE_PROJECT_ID) throw new HttpError(503, 'not_configured');
  const m = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('Authorization') || '');
  if (!m) throw unauthorized();
  const claims = await verifyIdToken(m[1], env.FIREBASE_PROJECT_ID, d);
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
  if (claims.email_verified !== true || !STAFF_EMAIL.test(email)) throw new HttpError(403, 'forbidden');

  let roster, gate;
  try {
    const paths = ['loadout_users/' + encodeURIComponent(claims.sub), 'loadout_settings/gate'];
    if (deps.read) [roster, gate] = await Promise.all(paths.map(p => deps.read(p)));
    else {
      if (!env.FIREBASE_SERVICE_ACCOUNT) throw new HttpError(503, 'not_configured');
      [roster, gate] = await readDocs(env, paths);
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    // The error name only: the message may carry Firestore's answer.
    console.error('linklock-worker roster read failed', e && e.name);
    throw new HttpError(502, 'roster_unreachable');
  }
  if (!roster) throw new HttpError(403, 'forbidden');
  if (staleSignIn(roster, claims)) throw new HttpError(401, 'stale');
  const role = rosterRole(roster);
  if (!linklockOpen(role, roster, gate)) throw new HttpError(403, 'forbidden');
  return { uid: claims.sub, email, role, isAdmin: role === 'admin' };
}
