// linklock-worker: storage and one-time reveal for LinkLock.
//
// The page encrypts in the browser and sends only ciphertext and iv. The key
// stays in the link after the #, so it never reaches this worker. Burn after
// read is enforced here: the reveal deletes the secret and returns it in one
// SQL statement, so exactly one caller can ever receive it.
//
// 0.2.0: staff sign-in. A link made with a staff member's Firebase ID token
// (the staff page, /linklock/dash/) records its owner and an optional label;
// when it is opened, the opener's IP address is stored on it and an audit row
// is written in the same transaction as the burn. A link made without a token
// (the public page) works exactly as in 0.1.0 and stores nothing about anyone.
//
// Routes (JSON in and out, Cache-Control: no-store on every answer):
//   GET    /health             { ok, version }                      any origin
//   POST   /links              { ciphertext, iv, ttl[, label] } -> 201 { id, expiresAt }
//                              With Authorization: staff only, owner + label stored.
//   POST   /links/:id/reveal   200 { ciphertext, iv } once; then 410 viewed / expired / deleted, or 404
//   DELETE /links/:id          staff: withdraw an unopened link (owner or admin)
//   GET    /my/links           staff: the caller's own links, newest first
//   POST   /me/session         staff: logs a sign-in, returns { email, role, isAdmin }
//   OPTIONS                    CORS preflight
// Everything except /health answers only the allowed origins below.
//
// Privacy: request data is never logged. IP addresses are stored only on
// owned links (viewer_ip) and in the audit table, never for a public link.
// The rate limiter is keyed by CF-Connecting-IP in memory only.

import { HttpError, requireStaff } from './auth.js';

export const VERSION = '0.2.0';

const PROD_ORIGIN = 'https://devriz.umbrellaautomation.com';
const LOCAL_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
// Must match the "Expires after" choices in linklock/index.html and linklock/dash/index.html.
export const TTLS = [900, 3600, 86400, 604800];
export const MAX_BODY = 16 * 1024;
const MAX_CIPHERTEXT = 9999;
const MAX_IV = 63;
export const MAX_LABEL = 80;
export const MAX_MY_LINKS = 500;
const DAY_MS = 24 * 60 * 60 * 1000;
export const TOMBSTONE_MS = 30 * DAY_MS;
export const OWNED_KEEP_MS = 365 * DAY_MS;
export const AUDIT_KEEP_MS = 365 * DAY_MS;

export function allowedOrigin(origin) {
  return typeof origin === 'string' && (origin === PROD_ORIGIN || LOCAL_ORIGIN_RE.test(origin));
}

function baseHeaders(origin) {
  const h = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (allowedOrigin(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    h['Access-Control-Max-Age'] = '600';
  }
  return h;
}

function json(origin, status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: Object.assign(baseHeaders(origin), extra) });
}

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const clientIp = request => request.headers.get('CF-Connecting-IP') || null;

async function readJson(request) {
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!/^application\/json\s*(;|$)/.test(type)) throw new HttpError(415, 'content_type');
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_BODY) throw new HttpError(413, 'too_large');
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY) throw new HttpError(413, 'too_large');
  let body;
  try { body = JSON.parse(new TextDecoder().decode(buf)); } catch { throw new HttpError(400, 'bad_json'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_json');
  return body;
}

// Fails open: if the limiter itself errors, the request goes through.
async function overLimit(limiter, request) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!limiter || !ip) return false;
  try {
    const { success } = await limiter.limit({ key: ip });
    return !success;
  } catch {
    return false;
  }
}

// Control characters and bidirectional overrides become spaces, runs of
// whitespace collapse, ends are trimmed. Empty means no label. Longer than
// MAX_LABEL (after cleaning) is refused rather than cut, so nothing is lost
// silently; the staff page stops at the same length.
// Returns the cleaned label, or null, or undefined when it is not acceptable.
export function cleanLabel(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const s = raw.replace(/[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length > MAX_LABEL ? undefined : s;
}

async function createLink(request, env, now, who) {
  const body = await readJson(request);
  const { ciphertext, iv, ttl } = body;
  if (typeof ciphertext !== 'string' || ciphertext.length < 1 || ciphertext.length > MAX_CIPHERTEXT || !B64URL_RE.test(ciphertext)) {
    throw new HttpError(400, 'bad_ciphertext');
  }
  if (typeof iv !== 'string' || iv.length < 1 || iv.length > MAX_IV || !B64URL_RE.test(iv)) {
    throw new HttpError(400, 'bad_iv');
  }
  if (typeof ttl !== 'number' || !TTLS.includes(ttl)) throw new HttpError(400, 'bad_ttl');
  const id = newId();
  const expiresAt = now + ttl * 1000;
  if (!who) {
    // Anonymous: exactly 0.1.0. Any other body key (a label included) is ignored.
    await env.DB.batch([
      env.DB.prepare('INSERT INTO links (id, status, created_at, expires_at) VALUES (?1, \'active\', ?2, ?3)').bind(id, now, expiresAt),
      env.DB.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?1, ?2, ?3)').bind(id, ciphertext, iv),
    ]);
    return { id, expiresAt };
  }
  const label = cleanLabel(body.label);
  if (label === undefined) throw new HttpError(400, 'bad_label');
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO links (id, status, created_at, expires_at, owner_uid, owner_email, label) VALUES (?1, \'active\', ?2, ?3, ?4, ?5, ?6)'
    ).bind(id, now, expiresAt, who.uid, who.email, label),
    env.DB.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?1, ?2, ?3)').bind(id, ciphertext, iv),
    env.DB.prepare(
      'INSERT INTO audit (ts, event, user_uid, user_email, ip, link_id) VALUES (?1, \'link_created\', ?2, ?3, ?4, ?5)'
    ).bind(now, who.uid, who.email, clientIp(request), id),
  ]);
  return { id, expiresAt };
}

// One batch, one transaction:
// 1. The DELETE ... RETURNING is the burn: SQLite runs it as one statement, so
//    of any number of simultaneous reveals only one gets the row back.
// 2. The UPDATE marks the link viewed only once its secret is gone and only
//    while it was still active and in date. For an owned link it also stores
//    the opener's IP; for a public link viewer_ip stays NULL.
// 3. The INSERT writes the audit row only for an owned link this batch just
//    marked viewed, and only if none exists yet, so a view is never logged
//    without its burn, nor burned without its log.
async function revealLink(env, id, now, ip) {
  const [burned] = await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM secrets WHERE id = ?1 AND EXISTS (SELECT 1 FROM links WHERE id = ?1 AND status = \'active\' AND expires_at > ?2) RETURNING ciphertext, iv'
    ).bind(id, now),
    env.DB.prepare(
      'UPDATE links SET status = \'viewed\', viewed_at = ?2, viewer_ip = CASE WHEN owner_uid IS NOT NULL THEN ?3 ELSE NULL END ' +
      'WHERE id = ?1 AND status = \'active\' AND expires_at > ?2 AND NOT EXISTS (SELECT 1 FROM secrets WHERE id = ?1)'
    ).bind(id, now, ip),
    env.DB.prepare(
      'INSERT INTO audit (ts, event, ip, link_id) SELECT ?2, \'link_viewed\', ?3, id FROM links ' +
      'WHERE id = ?1 AND owner_uid IS NOT NULL AND status = \'viewed\' AND viewed_at = ?2 ' +
      'AND NOT EXISTS (SELECT 1 FROM audit WHERE link_id = ?1 AND event = \'link_viewed\')'
    ).bind(id, now, ip),
  ]);
  const row = burned && burned.results && burned.results[0];
  if (row) return { status: 200, body: { ciphertext: row.ciphertext, iv: row.iv } };

  const link = await env.DB.prepare('SELECT status, expires_at FROM links WHERE id = ?1').bind(id).first();
  if (!link) return { status: 404, body: { error: 'not_found' } };
  if (link.status === 'viewed') return { status: 410, body: { error: 'viewed' } };
  if (link.status === 'deleted') return { status: 410, body: { error: 'deleted' } };
  if (link.status === 'active') await expireNow(env, id);
  return { status: 410, body: { error: 'expired' } };
}

// Active but past its expiry and the cron has not run yet: clean it now, and
// log the expiry for an owned link the same way the cron does.
async function expireNow(env, id) {
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO audit (ts, event, link_id) SELECT expires_at, \'link_expired\', id FROM links WHERE id = ?1 AND status = \'active\' AND owner_uid IS NOT NULL'
    ).bind(id),
    env.DB.prepare('DELETE FROM secrets WHERE id = ?1').bind(id),
    env.DB.prepare('UPDATE links SET status = \'expired\' WHERE id = ?1 AND status = \'active\'').bind(id),
  ]);
}

// An active link past its expiry is reported as expired, whether or not the
// cron has caught up with it.
const reportedStatus = (status, expiresAt, now) => (status === 'active' && expiresAt <= now ? 'expired' : status);

async function myLinks(env, who, now) {
  const { results } = await env.DB.prepare(
    'SELECT id, label, status, created_at, expires_at, viewed_at FROM links WHERE owner_uid = ?1 ORDER BY created_at DESC, id LIMIT ?2'
  ).bind(who.uid, MAX_MY_LINKS).all();
  return {
    links: (results || []).map(r => ({
      id: r.id,
      label: r.label ?? null,
      status: reportedStatus(r.status, r.expires_at, now),
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      viewedAt: r.viewed_at ?? null,
    })),
  };
}

// Only the owner or an admin, only an owned link, only while it is active and
// in date. A link the caller may not touch, or a public link, is 404 so its
// existence is not revealed.
async function deleteLink(request, env, who, id, now) {
  const link = await env.DB.prepare('SELECT owner_uid, status, expires_at FROM links WHERE id = ?1').bind(id).first();
  if (!link || !link.owner_uid || (link.owner_uid !== who.uid && !who.isAdmin)) throw new HttpError(404, 'not_found');
  const current = reportedStatus(link.status, link.expires_at, now);
  if (current !== 'active') return { status: 409, body: { error: 'conflict', status: current } };
  // Same shape as the reveal: the secret goes only while the link is still
  // active, the status flips only once the secret is gone, and the audit row
  // is written only for a link this batch marked deleted.
  const res = await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM secrets WHERE id = ?1 AND EXISTS (SELECT 1 FROM links WHERE id = ?1 AND status = \'active\' AND expires_at > ?2)'
    ).bind(id, now),
    env.DB.prepare(
      'UPDATE links SET status = \'deleted\' WHERE id = ?1 AND status = \'active\' AND expires_at > ?2 AND NOT EXISTS (SELECT 1 FROM secrets WHERE id = ?1)'
    ).bind(id, now),
    env.DB.prepare(
      'INSERT INTO audit (ts, event, user_uid, user_email, ip, link_id) SELECT ?2, \'link_deleted\', ?3, ?4, ?5, id FROM links ' +
      'WHERE id = ?1 AND status = \'deleted\' AND NOT EXISTS (SELECT 1 FROM audit WHERE link_id = ?1 AND event = \'link_deleted\')'
    ).bind(id, now, who.uid, who.email, clientIp(request)),
  ]);
  const changed = r => (r && r.meta && r.meta.changes) || 0;
  if (changed(res[1]) === 1) return { status: 200, body: { ok: true, id, status: 'deleted' } };
  // Opened in the moment between the check and the delete.
  const after = await env.DB.prepare('SELECT status, expires_at FROM links WHERE id = ?1').bind(id).first();
  return { status: 409, body: { error: 'conflict', status: after ? reportedStatus(after.status, after.expires_at, now) : 'deleted' } };
}

export async function cleanup(env, now = Date.now()) {
  const res = await env.DB.batch([
    // Log owned links before they are flipped; ts is when the link expired.
    env.DB.prepare(
      'INSERT INTO audit (ts, event, link_id) SELECT expires_at, \'link_expired\', id FROM links WHERE status = \'active\' AND expires_at <= ?1 AND owner_uid IS NOT NULL'
    ).bind(now),
    env.DB.prepare('DELETE FROM secrets WHERE id IN (SELECT id FROM links WHERE status = \'active\' AND expires_at <= ?1)').bind(now),
    env.DB.prepare('UPDATE links SET status = \'expired\' WHERE status = \'active\' AND expires_at <= ?1').bind(now),
    // A secret whose link row is gone or no longer active should not exist; remove any that do.
    env.DB.prepare('DELETE FROM secrets WHERE id NOT IN (SELECT id FROM links WHERE status = \'active\')'),
    env.DB.prepare('DELETE FROM links WHERE owner_uid IS NULL AND expires_at < ?1').bind(now - TOMBSTONE_MS),
    env.DB.prepare('DELETE FROM links WHERE owner_uid IS NOT NULL AND expires_at < ?1').bind(now - OWNED_KEEP_MS),
    env.DB.prepare('DELETE FROM audit WHERE ts < ?1').bind(now - AUDIT_KEEP_MS),
  ]);
  const changes = r => (r && r.meta && r.meta.changes) || 0;
  return {
    expired: changes(res[2]),
    expiredLogged: changes(res[0]),
    purged: changes(res[4]) + changes(res[5]),
    purgedAnonymous: changes(res[4]),
    purgedOwned: changes(res[5]),
    purgedAudit: changes(res[6]),
  };
}

// Route table: path pattern -> allowed methods.
function route(path) {
  if (path === '/links') return { name: 'create', methods: ['POST'] };
  if (path === '/my/links') return { name: 'mine', methods: ['GET'] };
  if (path === '/me/session') return { name: 'session', methods: ['POST'] };
  let m = path.match(/^\/links\/([^/]+)\/reveal$/);
  if (m) return { name: 'reveal', methods: ['POST'], id: m[1] };
  m = path.match(/^\/links\/([^/]+)$/);
  if (m) return { name: 'delete', methods: ['DELETE'], id: m[1] };
  return null;
}

// deps (tests only): { keys, read, fetch, now } stand in for Google's keys,
// Firestore and the clock used for token checks.
export async function handle(request, env, now = Date.now(), deps = {}) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === '/health') {
    if (method === 'OPTIONS' && allowedOrigin(origin)) return new Response(null, { status: 204, headers: baseHeaders(origin) });
    if (method !== 'GET') return json(origin, 405, { error: 'method' }, { Allow: 'GET' });
    return json(origin, 200, { ok: true, version: VERSION });
  }

  if (!allowedOrigin(origin)) return json(origin, 403, { error: 'origin' });

  const r = route(path);
  if (!r) return json(origin, 404, { error: 'not_found' });
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: baseHeaders(origin) });
  if (!r.methods.includes(method)) return json(origin, 405, { error: 'method' }, { Allow: r.methods.concat('OPTIONS').join(', ') });

  const staff = () => requireStaff(request, env, Object.assign({ now: () => now }, deps));
  try {
    if (r.name === 'create') {
      if (await overLimit(env.CREATE_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      // A token that is present but bad is a 401, never a silent fall back to anonymous.
      const who = request.headers.has('Authorization') ? await staff() : null;
      return json(origin, 201, await createLink(request, env, now, who));
    }
    if (r.name === 'reveal') {
      if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      if (!ID_RE.test(r.id)) return json(origin, 404, { error: 'not_found' });
      const out = await revealLink(env, r.id, now, clientIp(request));
      return json(origin, out.status, out.body);
    }
    if (r.name === 'mine') {
      if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      return json(origin, 200, await myLinks(env, await staff(), now));
    }
    if (r.name === 'delete') {
      if (await overLimit(env.CREATE_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      const who = await staff();
      if (!ID_RE.test(r.id)) return json(origin, 404, { error: 'not_found' });
      const out = await deleteLink(request, env, who, r.id, now);
      return json(origin, out.status, out.body);
    }
    // session
    if (await overLimit(env.CREATE_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
    const who = await staff();
    await env.DB.prepare('INSERT INTO audit (ts, event, user_uid, user_email, ip) VALUES (?1, \'login\', ?2, ?3, ?4)')
      .bind(now, who.uid, who.email, clientIp(request)).run();
    return json(origin, 200, { email: who.email, role: who.role, isAdmin: who.isAdmin });
  } catch (e) {
    if (e instanceof HttpError) return json(origin, e.status, { error: e.code });
    // Log only the error name; never request data.
    console.error('linklock-worker internal error', e && e.name);
    return json(origin, 500, { error: 'internal' });
  }
}

export default {
  fetch: (request, env) => handle(request, env),
  scheduled: (event, env, ctx) => { ctx.waitUntil(cleanup(env)); },
};
