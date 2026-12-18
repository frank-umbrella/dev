// linklock-worker: storage and one-time reveal for LinkLock 0.2.0.
//
// The page encrypts in the browser and sends only ciphertext and iv. The key
// stays in the link after the #, so it never reaches this worker. Burn after
// read is enforced here: the reveal deletes the secret and returns it in one
// SQL statement, so exactly one caller can ever receive it.
//
// Routes (JSON in and out, Cache-Control: no-store on every answer):
//   GET  /health              { ok, version }               any origin
//   POST /links               { ciphertext, iv, ttl }  ->  201 { id, expiresAt }
//   POST /links/:id/reveal    ->  200 { ciphertext, iv } once; then 410 viewed / 410 expired / 404
//   OPTIONS                   CORS preflight
// Everything except /health answers only the allowed origins below.
//
// Privacy: no IP address, user agent or other visitor detail is stored or
// logged. The rate limiter is keyed by CF-Connecting-IP in memory only.

export const VERSION = '0.1.0';

const PROD_ORIGIN = 'https://devriz.umbrellaautomation.com';
const LOCAL_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
// Must match the "Expires after" choices in linklock/index.html.
export const TTLS = [900, 3600, 86400, 604800];
export const MAX_BODY = 16 * 1024;
const MAX_CIPHERTEXT = 9999;
const MAX_IV = 63;
export const TOMBSTONE_MS = 30 * 24 * 60 * 60 * 1000;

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
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '600';
  }
  return h;
}

function json(origin, status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: Object.assign(baseHeaders(origin), extra) });
}

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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

async function createLink(request, env, now) {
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
  await env.DB.batch([
    env.DB.prepare('INSERT INTO links (id, status, created_at, expires_at) VALUES (?1, \'active\', ?2, ?3)').bind(id, now, expiresAt),
    env.DB.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?1, ?2, ?3)').bind(id, ciphertext, iv),
  ]);
  return { id, expiresAt };
}

// The DELETE ... RETURNING is the burn: SQLite runs it as one statement, so of
// any number of simultaneous reveals only one gets the row back. The UPDATE in
// the same batch (one transaction) marks the link viewed only once its secret
// is gone and only while it was still active and in date.
async function revealLink(env, id, now) {
  const [burned] = await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM secrets WHERE id = ?1 AND EXISTS (SELECT 1 FROM links WHERE id = ?1 AND status = \'active\' AND expires_at > ?2) RETURNING ciphertext, iv'
    ).bind(id, now),
    env.DB.prepare(
      'UPDATE links SET status = \'viewed\', viewed_at = ?2 WHERE id = ?1 AND status = \'active\' AND expires_at > ?2 AND NOT EXISTS (SELECT 1 FROM secrets WHERE id = ?1)'
    ).bind(id, now),
  ]);
  const row = burned && burned.results && burned.results[0];
  if (row) return { status: 200, body: { ciphertext: row.ciphertext, iv: row.iv } };

  const link = await env.DB.prepare('SELECT status, expires_at FROM links WHERE id = ?1').bind(id).first();
  if (!link) return { status: 404, body: { error: 'not_found' } };
  if (link.status === 'viewed') return { status: 410, body: { error: 'viewed' } };
  if (link.status === 'active') {
    // Active but past its expiry and the cron has not run yet: clean it now.
    await env.DB.batch([
      env.DB.prepare('DELETE FROM secrets WHERE id = ?1').bind(id),
      env.DB.prepare('UPDATE links SET status = \'expired\' WHERE id = ?1 AND status = \'active\'').bind(id),
    ]);
  }
  return { status: 410, body: { error: 'expired' } };
}

export async function cleanup(env, now = Date.now()) {
  const res = await env.DB.batch([
    env.DB.prepare('DELETE FROM secrets WHERE id IN (SELECT id FROM links WHERE status = \'active\' AND expires_at <= ?1)').bind(now),
    env.DB.prepare('UPDATE links SET status = \'expired\' WHERE status = \'active\' AND expires_at <= ?1').bind(now),
    // A secret whose link row is gone or no longer active should not exist; remove any that do.
    env.DB.prepare('DELETE FROM secrets WHERE id NOT IN (SELECT id FROM links WHERE status = \'active\')'),
    env.DB.prepare('DELETE FROM links WHERE expires_at < ?1').bind(now - TOMBSTONE_MS),
  ]);
  const changes = r => (r && r.meta && r.meta.changes) || 0;
  return { expired: changes(res[1]), purged: changes(res[3]) };
}

export async function handle(request, env, now = Date.now()) {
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

  const revealMatch = path.match(/^\/links\/([^/]+)\/reveal$/);
  const isCreate = path === '/links';
  if (!isCreate && !revealMatch) return json(origin, 404, { error: 'not_found' });
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: baseHeaders(origin) });
  if (method !== 'POST') return json(origin, 405, { error: 'method' }, { Allow: 'POST, OPTIONS' });

  try {
    if (isCreate) {
      if (await overLimit(env.CREATE_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
      const out = await createLink(request, env, now);
      return json(origin, 201, out);
    }
    if (await overLimit(env.REVEAL_LIMITER, request)) return json(origin, 429, { error: 'rate_limited' });
    const id = revealMatch[1];
    if (!ID_RE.test(id)) return json(origin, 404, { error: 'not_found' });
    const out = await revealLink(env, id, now);
    return json(origin, out.status, out.body);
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
