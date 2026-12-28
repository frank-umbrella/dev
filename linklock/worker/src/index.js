// linklock-worker: storage and one-time reveal for LinkLock.
//
// The page encrypts in the browser and sends only ciphertext and iv. The key
// stays in the link after the #, so it never reaches this worker. Burn after
// read is enforced here: each reveal is counted by one guarded SQL statement
// in the same transaction that reads (and, on the last view, deletes) the
// secret, so no more callers than the link allows can ever receive it.
//
// 0.2.0: staff sign-in. A link made with a staff member's Firebase ID token
// (the staff page, /linklock/dash/) records its owner and an optional label;
// when it is opened, the opener's IP address is stored on it and an audit row
// is written in the same transaction as the burn. A link made without a token
// (the public page) works exactly as in 0.1.0 and stores nothing about anyone.
//
// 0.3.0: link options, staff links only, all encrypted or derived in the
// browser so this worker still cannot read anything:
//   note       a message shown to the recipient before they reveal, encrypted
//              with the key in the link (stored as note_ct, note_iv).
//   maxViews   1 to 10 openings; the secret is deleted on the last one.
//   passphrase the browser sends passSalt and passAuth (a PBKDF2-derived token,
//              not the passphrase). Only SHA-256(passAuth) is stored. The
//              secret itself is encrypted with a key that also needs the
//              passphrase, so even the full link cannot open it alone. Five
//              wrong tries lock the link for good.
// A public (anonymous) link is refused any of these options.
//
// 0.4.0: GET /stats, counts of staff links for the Stats view. Public links
// have no owner and are never counted. No labels, ids or IP addresses.
//
// 0.5.0: templates, the title and text an admin sets for the three pages a
// recipient can land on. They travel as `page` on the meta answer and on a
// 410 viewed or expired, for links with an owner only: a public link always
// gets the built-in wording. Plain text; the page never renders it as HTML.
//
// 0.6.0: GET /audit, the log kept since 0.2.0, for admins only. It is the one
// place an opener's IP address is ever sent out. Nothing here can change or
// remove an entry; the daily cron drops them after a year.
//
// Routes (JSON in and out, Cache-Control: no-store on every answer):
//   GET    /health             { ok, version }                      any origin
//   POST   /links              { ciphertext, iv, ttl[, label, note, maxViews, passSalt, passAuth] } -> 201 { id, expiresAt }
//                              With Authorization: staff only, owner + label + options stored.
//   GET    /links/:id/meta     what the recipient page needs before Reveal, burns nothing:
//                              200 { note, needsPass, passSalt, viewsLeft[, page] }, or the reveal's 404 / 410
//   POST   /links/:id/reveal   [{ passAuth }] 200 { ciphertext, iv, viewsLeft } while views remain;
//                              then 410 viewed / expired (either may carry page) / deleted / locked, or 404;
//                              401 { error: bad_passphrase, attemptsLeft } for a wrong passphrase,
//                              401 { error: passphrase_required } when none was sent (not counted)
//   DELETE /links/:id          staff: withdraw a link still open (owner or admin)
//   GET    /my/links           staff: the caller's own links, newest first
//   GET    /stats             ?days=30|90|365&scope=me|team&tz=<minutes east of UTC>
//                              staff: counts for the caller's own links; team is admin only
//   GET    /templates          admin: { templates: { reveal, viewed, expired } }, null for a built-in one
//   PUT    /templates/:name    admin: { title, text }; both empty goes back to the built-in wording
//   GET    /audit              ?days=7|30|90|365[&event=][&person=<email>][&q=][&before=<cursor>]
//                              admin: { entries, next, people }, newest first, AUDIT_PAGE at a time
//   POST   /me/session         staff: logs a sign-in, returns { email, role, isAdmin }
//   OPTIONS                    CORS preflight
// Everything except /health answers only the allowed origins below.
//
// Privacy: request data is never logged. IP addresses are stored only on
// owned links (viewer_ip) and in the audit table, never for a public link.
// The rate limiter is keyed by CF-Connecting-IP in memory only.

import { HttpError, requireStaff } from './auth.js';

export const VERSION = '0.6.0';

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
export const MAX_VIEWS = 10;
// The page allows 300 characters (UTF-16 units). The worst case is 3 UTF-8
// bytes per unit, plus the 16-byte GCM tag: 916 bytes, 1222 in base64url.
export const MAX_NOTE_CT = 1222;
export const MAX_PASS_FAILS = 5;
// The three pages an admin can word. linklock/wording.js has the same limits.
export const TEMPLATES = ['reveal', 'viewed', 'expired'];
export const MAX_TEMPLATE_TEXT = 600;
const OPTION_KEYS = ['note', 'maxViews', 'passSalt', 'passAuth'];
// Sent on every answer of the meta route, so the recipient page can tell an
// unknown link (404 with this header) from an older worker without the route.
const META_HEADERS = { 'LinkLock-Meta': '1', 'Access-Control-Expose-Headers': 'LinkLock-Meta' };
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
    h['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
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

function b64url(bytes) {
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// The bytes of a base64url string, or null if it is not one of exactly `len` bytes.
function bytesOf(str, len) {
  if (typeof str !== 'string' || !B64URL_RE.test(str) || str.length !== Math.ceil(len * 4 / 3)) return null;
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  let bin;
  try { bin = atob(s); } catch { return null; }
  if (bin.length !== len) return null;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const isB64 = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && B64URL_RE.test(v);
const present = v => v !== undefined && v !== null;

// What is stored for a passphrase: SHA-256 of the 32-byte token the browser
// derived, never the token itself. null if passAuth is missing or malformed.
async function passHash(passAuth) {
  const token = bytesOf(passAuth, 32);
  if (!token) return null;
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', token)));
}

// Same length strings compared without stopping at the first difference.
function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// The staff-only options of a create body. Throws a 400 for anything off.
async function readOptions(body) {
  let maxViews = 1;
  if (present(body.maxViews)) {
    if (!Number.isInteger(body.maxViews) || body.maxViews < 1 || body.maxViews > MAX_VIEWS) throw new HttpError(400, 'bad_max_views');
    maxViews = body.maxViews;
  }
  let note = null;
  if (present(body.note)) {
    const n = body.note;
    if (typeof n !== 'object' || Array.isArray(n) || !isB64(n.ct, MAX_NOTE_CT) || !isB64(n.iv, MAX_IV)) throw new HttpError(400, 'bad_note');
    note = { ct: n.ct, iv: n.iv };
  }
  let pass = null;
  if (present(body.passSalt) || present(body.passAuth)) {
    if (!bytesOf(body.passSalt, 16)) throw new HttpError(400, 'bad_passphrase_fields');
    const hash = await passHash(body.passAuth);
    if (!hash) throw new HttpError(400, 'bad_passphrase_fields');
    pass = { salt: body.passSalt, hash };
  }
  return { maxViews, note, pass };
}

// A reveal may carry { passAuth }. No body, or a body that is not JSON, is an
// empty one, so the 0.3.1 page (which sends nothing) keeps working.
async function readRevealBody(request) {
  const type = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!/^application\/json\s*(;|$)/.test(type)) return {};
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > MAX_BODY) throw new HttpError(413, 'too_large');
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY) throw new HttpError(413, 'too_large');
  const text = new TextDecoder().decode(buf);
  if (!text.trim()) return {};
  let body;
  try { body = JSON.parse(text); } catch { throw new HttpError(400, 'bad_json'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_json');
  return body;
}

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

// The same for a template's text, which may run over several lines: line
// breaks stay, and more than one empty line in a row becomes one.
export function cleanText(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const s = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/ +/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!s) return null;
  return s.length > MAX_TEMPLATE_TEXT ? undefined : s;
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
    // Anonymous: exactly 0.1.0, one view, no note, no passphrase. The options
    // are refused rather than ignored, so nobody believes they set one. Any
    // other body key (a label included) is ignored.
    if (OPTION_KEYS.some(k => present(body[k]))) throw new HttpError(400, 'staff_only');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO links (id, status, created_at, expires_at) VALUES (?1, \'active\', ?2, ?3)').bind(id, now, expiresAt),
      env.DB.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?1, ?2, ?3)').bind(id, ciphertext, iv),
    ]);
    return { id, expiresAt };
  }
  const label = cleanLabel(body.label);
  if (label === undefined) throw new HttpError(400, 'bad_label');
  const { maxViews, note, pass } = await readOptions(body);
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO links (id, status, created_at, expires_at, owner_uid, owner_email, label, max_views, note_ct, note_iv, pass_salt, pass_hash) ' +
      'VALUES (?1, \'active\', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)'
    ).bind(id, now, expiresAt, who.uid, who.email, label, maxViews,
      note ? note.ct : null, note ? note.iv : null, pass ? pass.salt : null, pass ? pass.hash : null),
    env.DB.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?1, ?2, ?3)').bind(id, ciphertext, iv),
    env.DB.prepare(
      'INSERT INTO audit (ts, event, user_uid, user_email, ip, link_id) VALUES (?1, \'link_created\', ?2, ?3, ?4, ?5)'
    ).bind(now, who.uid, who.email, clientIp(request), id),
  ]);
  return { id, expiresAt };
}

// What the link row says about whether it can still be opened. Both reveal and
// meta answer with this for a link that cannot: 404 unknown, 410 with why.
// null means it is active and in date.
const LINK_COLS = 'owner_uid, status, expires_at, views, max_views, note_ct, note_iv, pass_salt, pass_hash';
const readLink = (env, id) => env.DB.prepare('SELECT ' + LINK_COLS + ' FROM links WHERE id = ?1').bind(id).first();
function endedReply(link, now) {
  if (!link) return { status: 404, body: { error: 'not_found' } };
  if (link.status === 'active' && link.expires_at > now) return null;
  if (link.status === 'viewed' || link.status === 'deleted' || link.status === 'locked') return { status: 410, body: { error: link.status } };
  return { status: 410, body: { error: 'expired' } };
}

// The admin's wording for a page, or null for the built-in one. Wording never
// stands between a recipient and their password: any trouble reading it means
// built-in.
async function pageFor(env, link, name) {
  if (!link || !link.owner_uid || !TEMPLATES.includes(name)) return null;
  try {
    const t = await env.DB.prepare('SELECT title, body FROM templates WHERE name = ?1').bind(name).first();
    return t ? { title: t.title ?? null, text: t.body ?? null } : null;
  } catch (e) {
    console.error('linklock-worker template read failed', e && e.name);
    return null;
  }
}
async function withPage(env, link, reply) {
  const page = await pageFor(env, link, reply.body.error);
  if (page) reply.body.page = page;
  return reply;
}

// The ended answer for a reveal; an active link past its expiry is cleaned now.
async function endReveal(env, id, link, now) {
  if (link && link.status === 'active') await expireNow(env, id);
  return withPage(env, link, endedReply(link, now) || { status: 410, body: { error: 'expired' } });
}

// For the recipient page before Reveal: never writes, never burns, never says
// who made the link. A public link answers { note: null, needsPass: false,
// passSalt: null, viewsLeft: 1 }.
async function linkMeta(env, id, now) {
  const link = await readLink(env, id);
  const ended = endedReply(link, now);
  if (ended) return withPage(env, link, ended);
  const body = {
    note: link.note_ct && link.note_iv ? { ct: link.note_ct, iv: link.note_iv } : null,
    needsPass: !!link.pass_hash,
    passSalt: link.pass_hash ? link.pass_salt : null,
    viewsLeft: link.max_views - link.views,
  };
  const page = await pageFor(env, link, 'reveal');
  if (page) body.page = page;
  return { status: 200, body };
}

// The UPDATE that ends a link also clears what only a live link needs: the
// encrypted message and the passphrase check.
const CLEAR_LIVE = 'note_ct = NULL, note_iv = NULL, pass_hash = NULL';

// A passphrase link: the passphrase is checked first, in constant time, and a
// wrong one never costs a view. Then one batch, one transaction:
// 1. The guarded UPDATE ... RETURNING counts the view. It matches only while
//    the link is active, in date, under its view limit, the passphrase hash
//    matches and the secret still exists; SQLite runs it as one statement, so
//    of any number of simultaneous reveals at most max_views get a row back.
//    On the last view it flips the status to viewed and clears the message.
//    For an owned link it stores the opener's IP (the latest opener's).
// 2. The SELECT reads the secret. Only a caller whose UPDATE matched gets it.
// 3. The DELETE burns the secret once the link is used up.
// 4. The INSERT writes one link_viewed row per counted view of an owned link:
//    only when there are fewer such rows than views, so a view is never
//    logged without being counted, nor counted without its log.
async function revealLink(env, id, now, ip, body) {
  const link = await readLink(env, id);
  if (endedReply(link, now)) return endReveal(env, id, link, now);
  let hash = null;
  if (link.pass_hash) {
    // No passphrase sent at all is not a guess: a page too old to know about
    // passphrases must not be able to lock the link by clicking Reveal.
    if (!present(body.passAuth)) return { status: 401, body: { error: 'passphrase_required' } };
    hash = await passHash(body.passAuth);
    if (!hash || !sameText(hash, link.pass_hash)) return passFailed(env, id, now, ip);
  }
  const res = await env.DB.batch([
    env.DB.prepare(
      'UPDATE links SET views = views + 1, viewed_at = ?2, viewer_ip = CASE WHEN owner_uid IS NOT NULL THEN ?3 ELSE NULL END, ' +
      'status = CASE WHEN views + 1 >= max_views THEN \'viewed\' ELSE \'active\' END, ' +
      'note_ct = CASE WHEN views + 1 >= max_views THEN NULL ELSE note_ct END, ' +
      'note_iv = CASE WHEN views + 1 >= max_views THEN NULL ELSE note_iv END, ' +
      'pass_hash = CASE WHEN views + 1 >= max_views THEN NULL ELSE pass_hash END ' +
      'WHERE id = ?1 AND status = \'active\' AND expires_at > ?2 AND views < max_views ' +
      'AND (pass_hash IS NULL OR pass_hash = ?4) AND EXISTS (SELECT 1 FROM secrets WHERE id = ?1) ' +
      'RETURNING views, max_views'
    ).bind(id, now, ip, hash),
    env.DB.prepare('SELECT ciphertext, iv FROM secrets WHERE id = ?1').bind(id),
    env.DB.prepare('DELETE FROM secrets WHERE id = ?1 AND EXISTS (SELECT 1 FROM links WHERE id = ?1 AND status = \'viewed\')').bind(id),
    env.DB.prepare(
      'INSERT INTO audit (ts, event, ip, link_id) SELECT ?2, \'link_viewed\', ?3, id FROM links ' +
      'WHERE id = ?1 AND owner_uid IS NOT NULL AND viewed_at = ?2 ' +
      'AND views > (SELECT COUNT(*) FROM audit WHERE link_id = ?1 AND event = \'link_viewed\')'
    ).bind(id, now, ip),
  ]);
  const counted = res[0] && res[0].results && res[0].results[0];
  const secret = res[1] && res[1].results && res[1].results[0];
  if (counted && secret) {
    return { status: 200, body: { ciphertext: secret.ciphertext, iv: secret.iv, viewsLeft: counted.max_views - counted.views } };
  }
  // Another reveal took the last view, or the link expired or was deleted meanwhile.
  return endReveal(env, id, await readLink(env, id), now);
}

// A wrong or malformed passphrase, one batch: count the failure (never past
// MAX_PASS_FAILS, however many guesses arrive at once) and, on the last one,
// lock the link for good: burn the secret, log link_locked for an owned link,
// clear the message and the passphrase check.
async function passFailed(env, id, now, ip) {
  const res = await env.DB.batch([
    env.DB.prepare(
      'UPDATE links SET pass_fails = pass_fails + 1 WHERE id = ?1 AND status = \'active\' AND expires_at > ?2 ' +
      'AND pass_hash IS NOT NULL AND pass_fails < ?3 RETURNING pass_fails'
    ).bind(id, now, MAX_PASS_FAILS),
    env.DB.prepare(
      'DELETE FROM secrets WHERE id = ?1 AND EXISTS (SELECT 1 FROM links WHERE id = ?1 AND status = \'active\' AND pass_fails >= ?2)'
    ).bind(id, MAX_PASS_FAILS),
    env.DB.prepare(
      'INSERT INTO audit (ts, event, ip, link_id) SELECT ?2, \'link_locked\', ?3, id FROM links ' +
      'WHERE id = ?1 AND status = \'active\' AND pass_fails >= ?4 AND owner_uid IS NOT NULL'
    ).bind(id, now, ip, MAX_PASS_FAILS),
    env.DB.prepare(
      'UPDATE links SET status = \'locked\', ' + CLEAR_LIVE + ' WHERE id = ?1 AND status = \'active\' AND pass_fails >= ?2'
    ).bind(id, MAX_PASS_FAILS),
  ]);
  const row = res[0] && res[0].results && res[0].results[0];
  if (row && row.pass_fails < MAX_PASS_FAILS) {
    return { status: 401, body: { error: 'bad_passphrase', attemptsLeft: MAX_PASS_FAILS - row.pass_fails } };
  }
  if (row) return { status: 410, body: { error: 'locked' } };
  return endReveal(env, id, await readLink(env, id), now);
}

// Active but past its expiry and the cron has not run yet: clean it now, and
// log the expiry for an owned link the same way the cron does.
async function expireNow(env, id) {
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO audit (ts, event, link_id) SELECT expires_at, \'link_expired\', id FROM links WHERE id = ?1 AND status = \'active\' AND owner_uid IS NOT NULL'
    ).bind(id),
    env.DB.prepare('DELETE FROM secrets WHERE id = ?1').bind(id),
    env.DB.prepare('UPDATE links SET status = \'expired\', ' + CLEAR_LIVE + ' WHERE id = ?1 AND status = \'active\'').bind(id),
  ]);
}

// An active link past its expiry is reported as expired, whether or not the
// cron has caught up with it.
const reportedStatus = (status, expiresAt, now) => (status === 'active' && expiresAt <= now ? 'expired' : status);

async function myLinks(env, who, now) {
  const { results } = await env.DB.prepare(
    'SELECT id, label, status, created_at, expires_at, viewed_at, max_views, views, ' +
    'note_ct IS NOT NULL AS has_note, pass_salt IS NOT NULL AS has_pass ' +
    'FROM links WHERE owner_uid = ?1 ORDER BY created_at DESC, id LIMIT ?2'
  ).bind(who.uid, MAX_MY_LINKS).all();
  // hasNote is true while the link still carries its message (it is cleared
  // when the link ends); hasPass stays true, because pass_salt is kept.
  // The message, the salt and the passphrase hash themselves never leave here.
  return {
    links: (results || []).map(r => ({
      id: r.id,
      label: r.label ?? null,
      status: reportedStatus(r.status, r.expires_at, now),
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      viewedAt: r.viewed_at ?? null,
      maxViews: r.max_views,
      views: r.views,
      hasNote: !!r.has_note,
      hasPass: !!r.has_pass,
    })),
  };
}

// ---- stats ----

export const STATS_DAYS = [30, 90, 365];
const MAX_PEOPLE = 200;
const MINUTE_MS = 60 * 1000;

// How a link ended, exactly one per link, so the five always add up to the
// links created. Any view at all makes it opened, even if it was later locked,
// deleted or expired with views to spare. ?3 is now.
const ENDING = 'CASE WHEN views > 0 OR status = \'viewed\' THEN \'opened\' ' +
  'WHEN status = \'active\' AND expires_at > ?3 THEN \'unopened\' ' +
  'WHEN status IN (\'active\', \'expired\') THEN \'expired\' ELSE status END';
const countEnding = name => 'COALESCE(SUM(ending = \'' + name + '\'), 0) AS ' + name;

// Days are numbered from 1970-01-01, a Thursday, in the viewer's local time.
const dayKey = i => new Date(i * DAY_MS).toISOString().slice(0, 10);
const mondayOf = i => i - (i + 3) % 7;

function statsParams(q, who, now) {
  const days = q.has('days') ? STATS_DAYS.find(d => String(d) === q.get('days')) : 30;
  if (!days) throw new HttpError(400, 'bad_days');
  const scope = q.has('scope') ? q.get('scope') : 'me';
  if (scope !== 'me' && scope !== 'team') throw new HttpError(400, 'bad_scope');
  if (scope === 'team' && !who.isAdmin) throw new HttpError(403, 'forbidden');
  const raw = Math.trunc(Number(q.get('tz')));
  const off = (Number.isFinite(raw) ? Math.max(-840, Math.min(840, raw)) : 0) * MINUTE_MS;
  const lastDay = Math.floor((now + off) / DAY_MS);
  const firstDay = lastDay - days + 1;
  return { days, scope, off, firstDay, lastDay, from: firstDay * DAY_MS - off };
}

// Every query aggregates in SQL, so what comes back is at most one row per day
// (365) or per person (MAX_PEOPLE), however many links there are.
async function linkStats(env, who, query, now) {
  const { days, scope, off, firstDay, lastDay, from } = statsParams(query, who, now);
  const team = scope === 'team';
  // ?1 is the owner for scope=me and NULL for scope=team, so both bind alike.
  const mine = team ? '(?1 IS NULL AND l.owner_uid IS NOT NULL)' : 'l.owner_uid = ?1';
  const owner = team ? null : who.uid;
  const inRange = mine + ' AND l.created_at >= ?2 AND l.created_at <= ?3';
  // D1 binds numbers as REAL, so the day number is cut back to a whole one.
  const day = col => 'CAST((' + col + ' + ?4) / ' + DAY_MS + ' AS INTEGER)';
  const statements = [
    env.DB.prepare(
      'SELECT COUNT(*) AS created, ' + ['opened', 'unopened', 'expired', 'deleted', 'locked'].map(countEnding).join(', ') + ', ' +
      'COALESCE(SUM(views), 0) AS viewsTotal, COALESCE(SUM(note), 0) AS withNote, COALESCE(SUM(pass), 0) AS withPass, ' +
      'COALESCE(SUM(max_views > 1), 0) AS multiView, COALESCE(SUM(live), 0) AS live ' +
      'FROM (SELECT ' + ENDING + ' AS ending, views, max_views, note_ct IS NOT NULL AS note, pass_salt IS NOT NULL AS pass, ' +
      'status = \'active\' AND expires_at > ?3 AS live FROM links l WHERE ' + inRange + ')'
    ).bind(owner, from, now),
    // The first view is the earliest link_viewed row; viewed_at (the latest
    // view) stands in when there is none.
    env.DB.prepare(
      'SELECT AVG(wait) AS median FROM (' +
      'SELECT wait, ROW_NUMBER() OVER (ORDER BY wait) AS rn, COUNT(*) OVER () AS n FROM (' +
      'SELECT COALESCE((SELECT MIN(a.ts) FROM audit a WHERE a.link_id = l.id AND a.event = \'link_viewed\'), l.viewed_at) - l.created_at AS wait ' +
      'FROM links l WHERE ' + inRange + ' AND (l.views > 0 OR l.status = \'viewed\')) WHERE wait IS NOT NULL) ' +
      'WHERE rn IN ((n + 1) / 2, (n + 2) / 2)'
    ).bind(owner, from, now),
    env.DB.prepare(
      'SELECT COUNT(*) AS n FROM links l WHERE ' + mine + ' AND l.status = \'active\' AND l.views = 0 AND l.expires_at > ?2 AND l.expires_at <= ?3'
    ).bind(owner, now, now + DAY_MS),
    env.DB.prepare(
      'SELECT ' + day('l.created_at') + ' AS day, COUNT(*) AS n FROM links l WHERE ' + inRange + ' GROUP BY 1 LIMIT 366'
    ).bind(owner, from, now, off),
    // Views in the range, whenever the link was made. link_viewed rows carry
    // no owner, so the link says whose it is.
    env.DB.prepare(
      'SELECT ' + day('a.ts') + ' AS day, COUNT(*) AS n FROM audit a JOIN links l ON l.id = a.link_id ' +
      'WHERE a.event = \'link_viewed\' AND a.ts >= ?2 AND a.ts <= ?3 AND ' + mine + ' GROUP BY 1 LIMIT 366'
    ).bind(owner, from, now, off),
  ];
  if (team) {
    // With a single MAX(), SQLite takes owner_email from that same row: the
    // address on the person's latest link.
    statements.push(env.DB.prepare(
      'SELECT owner_email AS email, COUNT(*) AS created, ' + ['opened', 'unopened', 'expired', 'locked'].map(countEnding).join(', ') + ', ' +
      'MAX(created_at) AS lastCreated FROM (SELECT owner_uid, owner_email, created_at, ' + ENDING + ' AS ending FROM links l WHERE ' + inRange + ') ' +
      'GROUP BY owner_uid ORDER BY created DESC, lastCreated DESC LIMIT ' + MAX_PEOPLE
    ).bind(owner, from, now));
  }
  const [t, median, soon, made, seen, people] = (await env.DB.batch(statements)).map(r => (r && r.results) || []);
  const { withNote, withPass, multiView, live, ...totals } = t[0];
  const known = totals.created - totals.unopened;
  const wait = median[0] ? median[0].median : null;

  const weekly = days === 365;
  const bucketOf = i => dayKey(weekly ? mondayOf(i) : i);
  const series = new Map();
  for (let i = firstDay; i <= lastDay; i++) series.set(bucketOf(i), { day: bucketOf(i), created: 0, opened: 0 });
  for (const r of made) series.get(bucketOf(r.day)).created += r.n;
  for (const r of seen) series.get(bucketOf(r.day)).opened += r.n;

  const out = {
    scope, days, from, to: now, bucket: weekly ? 'week' : 'day', totals,
    openRate: known ? totals.opened / known : null,
    medianMinutesToOpen: wait === null ? null : Math.round(wait / MINUTE_MS * 100) / 100,
    // withNote can only count links that can still be opened (live), because
    // the message is erased when a link ends.
    options: { withNote, withPass, multiView, live },
    expiringSoon: soon[0].n,
    series: [...series.values()],
  };
  if (team) out.people = people;
  return out;
}

// ---- templates ----

// A 403 with its own code, so the staff page can tell "not an admin" from
// "LinkLock is off for you" and keep the person signed in.
function requireAdmin(who) {
  if (!who.isAdmin) throw new HttpError(403, 'admin_only');
  return who;
}

const templateOut = t => ({ title: t.title ?? null, text: t.body ?? null, updatedAt: t.updated_at, updatedBy: t.updated_by });

async function listTemplates(env) {
  const { results } = await env.DB.prepare('SELECT name, title, body, updated_at, updated_by FROM templates').all();
  const templates = Object.fromEntries(TEMPLATES.map(n => [n, null]));
  for (const t of results || []) templates[t.name] = templateOut(t);
  return { templates };
}

async function saveTemplate(request, env, who, name, now) {
  const body = await readJson(request);
  const title = cleanLabel(body.title);
  if (title === undefined) throw new HttpError(400, 'bad_title');
  const text = cleanText(body.text);
  if (text === undefined) throw new HttpError(400, 'bad_text');
  const custom = !!(title || text);
  await env.DB.batch([
    custom
      ? env.DB.prepare(
        'INSERT INTO templates (name, title, body, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) ' +
        'ON CONFLICT (name) DO UPDATE SET title = ?2, body = ?3, updated_at = ?4, updated_by = ?5'
      ).bind(name, title, text, now, who.email)
      : env.DB.prepare('DELETE FROM templates WHERE name = ?1').bind(name),
    env.DB.prepare('INSERT INTO audit (ts, event, user_uid, user_email, ip, detail) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(now, custom ? 'template_saved' : 'template_reset', who.uid, who.email, clientIp(request), name),
  ]);
  return { name, template: custom ? templateOut({ title, body: text, updated_at: now, updated_by: who.email }) : null };
}

// ---- audit log ----

export const AUDIT_DAYS = [7, 30, 90, 365];
export const AUDIT_EVENTS = ['login', 'link_created', 'link_viewed', 'link_locked', 'link_deleted', 'link_expired', 'template_saved', 'template_reset'];
export const AUDIT_PAGE = 200;
const MAX_QUERY = 100;

function auditParams(q, now) {
  const days = q.has('days') ? AUDIT_DAYS.find(d => String(d) === q.get('days')) : 30;
  if (!days) throw new HttpError(400, 'bad_days');
  const event = q.get('event') || null;
  if (event && !AUDIT_EVENTS.includes(event)) throw new HttpError(400, 'bad_event');
  const text = k => {
    const v = (q.get(k) || '').trim().toLowerCase();
    if (v.length > MAX_QUERY) throw new HttpError(400, 'bad_' + k);
    return v || null;
  };
  // Where the last page ended: "<ts>.<id>" of its last entry.
  const before = q.get('before');
  const m = before ? /^(\d{1,15})\.(\d{1,15})$/.exec(before) : null;
  if (before && !m) throw new HttpError(400, 'bad_before');
  return { from: now - days * DAY_MS, event, person: text('person'), q: text('q'), ts: m ? Number(m[1]) : null, id: m ? Number(m[2]) : null };
}

// person matches what someone did and what happened to their links. The link
// columns are NULL for a sign-in, a template change, or a link since purged.
async function auditLog(env, query, now) {
  const p = auditParams(query, now);
  const has = col => 'instr(lower(COALESCE(' + col + ', \'\')), ?5) > 0';
  const [rows, people] = (await env.DB.batch([
    env.DB.prepare(
      'SELECT a.id, a.ts, a.event, a.user_email, a.ip, a.link_id, a.detail, l.label, l.owner_email, l.status, l.expires_at ' +
      'FROM audit a LEFT JOIN links l ON l.id = a.link_id WHERE a.ts >= ?1 AND a.ts <= ?2 AND (?3 IS NULL OR a.event = ?3) ' +
      'AND (?4 IS NULL OR a.user_email = ?4 OR l.owner_email = ?4) ' +
      'AND (?5 IS NULL OR ' + ['l.label', 'a.link_id', 'a.ip', 'a.user_email', 'l.owner_email'].map(has).join(' OR ') + ') ' +
      'AND (?6 IS NULL OR a.ts < ?6 OR (a.ts = ?6 AND a.id < ?7)) ORDER BY a.ts DESC, a.id DESC LIMIT ' + (AUDIT_PAGE + 1)
    ).bind(p.from, now, p.event, p.person, p.q, p.ts, p.id),
    env.DB.prepare('SELECT DISTINCT user_email AS email FROM audit WHERE user_email IS NOT NULL ORDER BY 1 LIMIT ' + MAX_PEOPLE),
  ])).map(r => (r && r.results) || []);
  const page = rows.slice(0, AUDIT_PAGE), last = page[page.length - 1];
  return {
    entries: page.map(r => ({
      id: r.id,
      ts: r.ts,
      event: r.event,
      user: r.user_email ?? null,
      ip: r.ip ?? null,
      linkId: r.link_id ?? null,
      detail: r.detail ?? null,
      label: r.label ?? null,
      owner: r.owner_email ?? null,
      status: r.status ? reportedStatus(r.status, r.expires_at, now) : null,
    })),
    next: rows.length > AUDIT_PAGE ? last.ts + '.' + last.id : null,
    people: people.map(r => r.email),
  };
}

// Only the owner or an admin, only an owned link, only while it is active and
// in date (a multi-view link part way through its views included). A link
// the caller may not touch, or a public link, is 404 so its existence is not
// revealed.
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
      'UPDATE links SET status = \'deleted\', ' + CLEAR_LIVE + ' WHERE id = ?1 AND status = \'active\' AND expires_at > ?2 AND NOT EXISTS (SELECT 1 FROM secrets WHERE id = ?1)'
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
    env.DB.prepare('UPDATE links SET status = \'expired\', ' + CLEAR_LIVE + ' WHERE status = \'active\' AND expires_at <= ?1').bind(now),
    // A secret whose link row is gone or no longer active should not exist; remove any that do.
    env.DB.prepare('DELETE FROM secrets WHERE id NOT IN (SELECT id FROM links WHERE status = \'active\')'),
    env.DB.prepare('DELETE FROM links WHERE owner_uid IS NULL AND expires_at < ?1').bind(now - TOMBSTONE_MS),
    env.DB.prepare('DELETE FROM links WHERE owner_uid IS NOT NULL AND expires_at < ?1').bind(now - OWNED_KEEP_MS),
    env.DB.prepare('DELETE FROM audit WHERE ts < ?1').bind(now - AUDIT_KEEP_MS),
    // Ended links (viewed, expired, deleted, locked: all tombstones, kept as
    // above) never keep a message or a passphrase check. Each end clears them
    // already; this catches anything left by a 0.2.0 worker around deploy.
    env.DB.prepare('UPDATE links SET ' + CLEAR_LIVE + ' WHERE status <> \'active\' AND (note_ct IS NOT NULL OR note_iv IS NOT NULL OR pass_hash IS NOT NULL)'),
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
  if (path === '/stats') return { name: 'stats', methods: ['GET'] };
  if (path === '/audit') return { name: 'audit', methods: ['GET'] };
  if (path === '/templates') return { name: 'templates', methods: ['GET'] };
  if (path === '/me/session') return { name: 'session', methods: ['POST'] };
  let m = path.match(/^\/templates\/([^/]+)$/);
  if (m) return { name: 'template', methods: ['PUT'], id: m[1] };
  m = path.match(/^\/links\/([^/]+)\/reveal$/);
  if (m) return { name: 'reveal', methods: ['POST'], id: m[1] };
  m = path.match(/^\/links\/([^/]+)\/meta$/);
  if (m) return { name: 'meta', methods: ['GET'], id: m[1] };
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
      const body = await readRevealBody(request);
      const out = await revealLink(env, r.id, now, clientIp(request), body);
      return json(origin, out.status, out.body);
    }
    if (r.name === 'meta') {
      if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' }, META_HEADERS);
      if (!ID_RE.test(r.id)) return json(origin, 404, { error: 'not_found' }, META_HEADERS);
      const out = await linkMeta(env, r.id, now);
      return json(origin, out.status, out.body, META_HEADERS);
    }
    if (r.name === 'mine') {
      if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      return json(origin, 200, await myLinks(env, await staff(), now));
    }
    if (r.name === 'stats') {
      if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      return json(origin, 200, await linkStats(env, await staff(), url.searchParams, now));
    }
    if (r.name === 'audit') {
      if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      requireAdmin(await staff());
      return json(origin, 200, await auditLog(env, url.searchParams, now));
    }
    if (r.name === 'templates') {
      if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      requireAdmin(await staff());
      return json(origin, 200, await listTemplates(env));
    }
    if (r.name === 'template') {
      if (await overLimit(env.CREATE_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      const who = requireAdmin(await staff());
      if (!TEMPLATES.includes(r.id)) return json(origin, 404, { error: 'not_found' });
      return json(origin, 200, await saveTemplate(request, env, who, r.id, now));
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
