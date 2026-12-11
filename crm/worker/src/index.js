// crm-worker 0.1.0: the only way client passwords are stored or read
// (CRM PLAN section 5, stage 3).
//
// Passwords live in Firestore crm_secrets, encrypted with CRM_KEY (see
// crypto.js). The rules let no browser read or write crm_secrets at all; this
// worker reaches it with a service account. Every request re-checks the
// sign-in token, the CRM switch and the person's access groups
// (auth.js requireCrm). Every reveal, copy and change is written to
// crm_reveal_log BEFORE the answer goes back: if the log cannot be written,
// nothing is revealed.
//
// Routes (all POST, JSON in and out, from APP_ORIGINS only):
//   /secrets/list    { clientId }                       which fields have a value
//   /secrets/reveal  { id, action: "reveal" | "copy" }  the value, logged
//   /secrets/set     { id, clientId, group, label, value }  store a new value, logged
// 0.2.0: reveals and copies are capped per person (RATE_LIMIT per RATE_WINDOW_MIN).

import { HttpError, requireCrm, holdsGroup } from './auth.js';
import { getAccessToken, getDoc, queryEq, commitWrites, SCOPE_DATASTORE } from './firestore.js';
import { encryptValue, decryptValue } from './crypto.js';

export const VERSION = '0.2.0';
const ID_RE = /^[A-Za-z0-9_-]{1,160}$/;
const CLIENT_RE = /^[A-Za-z0-9_-]{1,40}$/;
const GROUP_RE = /^[a-z0-9-]{1,30}$/;
const MAX_VALUE = 2000;
const MAX_LABEL = 200;

function origins(env) {
  return String(env.APP_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
}
function corsHeaders(env, origin) {
  const h = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
  if (origin && origins(env).includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    h['Access-Control-Max-Age'] = '600';
  }
  return h;
}
function json(env, origin, status, body) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(env, origin) });
}

// Real Firestore, or a stand-in for tests (deps.db).
function realDb(env) {
  const tok = () => getAccessToken(env, SCOPE_DATASTORE);
  return {
    get: async path => getDoc(env, await tok(), path),
    byClient: async clientId => queryEq(env, await tok(), 'crm_secrets', 'clientId', clientId, 500),
    write: async writes => commitWrites(env, await tok(), writes),
  };
}

// The encryption is bound to the field, its client and its group: a stored value moved to
// another field or group in the database does not decrypt.
const boundTo = (id, clientId, group) => id + '|' + clientId + '|' + group;

function randomId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}
function logWrite(who, action, secret, extra = {}) {
  return {
    op: 'create',
    path: 'crm_reveal_log/' + Date.now().toString(36) + '-' + randomId(),
    data: Object.assign({
      action, at: new Date(), uid: who.uid, email: who.email, name: who.name || '',
      secretId: secret.id, clientId: secret.clientId || '', label: secret.label || '', group: secret.group || '',
    }, extra),
  };
}

// crm_rate/{uid}: { windowStart, count }. Closed to browsers by the rules; only this worker writes it.
async function nextRate(env, who, db) {
  const limit = Math.max(1, Number(env.RATE_LIMIT) || 30);
  const windowMin = Math.max(1, Number(env.RATE_WINDOW_MIN) || 10);
  const path = 'crm_rate/' + encodeURIComponent(who.uid);
  const cur = await db.get(path);
  const now = new Date();
  const fresh = !cur || !(cur.windowStart instanceof Date) || now - cur.windowStart > windowMin * 60_000;
  const count = fresh ? 1 : (Number(cur.count) || 0) + 1;
  const data = { windowStart: fresh ? now : cur.windowStart, count, email: who.email };
  return { over: count > limit, count, limit, windowMin, write: { op: 'set', path, data } };
}

// Email the owner once per window when someone hits the cap. Optional: needs RESEND_API_KEY
// (secret), ALERT_TO and SENDER_FROM (vars). Without them the "limit" log entry is the alert.
// Never throws: an email failure must not change what the person is told.
async function alertOwner(env, who, rate, deps = {}) {
  if (!env.RESEND_API_KEY || !env.ALERT_TO || !env.SENDER_FROM) return;
  const f = deps.fetch || fetch;
  try {
    const r = await f('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.SENDER_FROM, to: [env.ALERT_TO],
        subject: 'CRM: ' + who.email + ' hit the reveal limit',
        text: who.email + ' tried more than ' + rate.limit + ' password reveals or copies within ' + rate.windowMin + ' minutes. ' +
          'Further reveals are refused until the window passes. See the Reveal log in the CRM for what they opened.',
      }),
    });
    if (!r.ok) console.error('crm-worker alert email', r.status);
  } catch (e) { console.error('crm-worker alert email', e && e.message); }
}

async function readBody(request) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > 16384) throw new HttpError(413, 'too_large', 'Request is too large');
  const text = await request.text();
  if (text.length > 16384) throw new HttpError(413, 'too_large', 'Request is too large');
  let body;
  try { body = JSON.parse(text); } catch { throw new HttpError(400, 'bad_json', 'Body is not JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_json', 'Body must be an object');
  return body;
}

async function list(who, body, db) {
  if (!CLIENT_RE.test(String(body.clientId || ''))) throw new HttpError(400, 'bad_client', 'clientId is missing or malformed');
  const rows = await db.byClient(body.clientId);
  // metadata only: never ct or iv
  return { secrets: rows.map(r => ({ id: r.id, group: r.group, label: r.label, updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : null, updatedBy: r.updatedByName || r.updatedBy || '' })) };
}

async function reveal(env, who, body, db, deps = {}) {
  const id = String(body.id || '');
  if (!ID_RE.test(id)) throw new HttpError(400, 'bad_id', 'id is missing or malformed');
  const action = body.action === 'copy' ? 'copy' : body.action === 'reveal' ? 'reveal' : null;
  if (!action) throw new HttpError(400, 'bad_action', 'action must be reveal or copy');
  const secret = await db.get('crm_secrets/' + id);
  if (!secret) throw new HttpError(404, 'not_found', 'No value is stored for this field');
  if (!holdsGroup(who, secret.group)) {
    // a refused attempt is logged too; if even that fails, still refuse
    try { await db.write([logWrite(who, 'refused', secret)]); } catch (e) { console.error('crm-worker refused-log', e && e.message); }
    throw new HttpError(403, 'locked', 'Needs the ' + secret.group + ' group');
  }
  // Reveal cap (owner, 2026-12-11): at most RATE_LIMIT reveals and copies per person in
  // RATE_WINDOW_MIN minutes. Over it: refused (429), logged as "limit", and the first time in a
  // window an alert goes out (email when configured). The counter is written together with the
  // log entry, so a reveal that counts is a reveal that was logged.
  const rate = await nextRate(env, who, db);
  if (rate.over) {
    const writes = [rate.write, logWrite(who, 'limit', secret, { count: rate.count })];
    try { await db.write(writes); } catch (e) { console.error('crm-worker limit-log', e && e.message); }
    if (rate.count === rate.limit + 1) await alertOwner(env, who, rate, deps);
    throw new HttpError(429, 'too_many', 'Too many reveals: ' + rate.limit + ' in ' + rate.windowMin + ' minutes. Try again later, or ask an admin.');
  }
  const value = await decryptValue(env, boundTo(id, secret.clientId, secret.group), secret);
  await db.write([rate.write, logWrite(who, action, secret)]);   // log first; a failure here throws and reveals nothing
  return { value };
}

async function set(env, who, body, db) {
  const id = String(body.id || ''), clientId = String(body.clientId || ''), group = String(body.group || '');
  const label = String(body.label || '').slice(0, MAX_LABEL), value = body.value;
  if (!CLIENT_RE.test(clientId)) throw new HttpError(400, 'bad_client', 'clientId is missing or malformed');
  // field ids have one shape: <client>__<tab><section>__<row>__<col>
  if (!ID_RE.test(id) || !new RegExp('^' + clientId + '__[a-z]+\\d+__\\d+__\\d+$').test(id)) throw new HttpError(400, 'bad_id', 'id is missing, malformed, or for another client');
  if (!GROUP_RE.test(group)) throw new HttpError(400, 'bad_group', 'group is missing or malformed');
  if (typeof value !== 'string' || !value.length || value.length > MAX_VALUE) throw new HttpError(400, 'bad_value', 'value must be 1 to ' + MAX_VALUE + ' characters');
  const existing = await db.get('crm_secrets/' + id);
  // Security review 2026-12-11: the browser must not choose a record's group. Only an admin
  // creates a record or moves it to another group; anyone else may only change the value of
  // an existing record, which keeps the group it already has, and needs that group.
  if (!existing && !who.admin) throw new HttpError(403, 'admin_only', 'Only an admin can add a password to an empty field');
  if (existing && !holdsGroup(who, existing.group)) throw new HttpError(403, 'locked', 'Needs the ' + existing.group + ' group');
  const finalGroup = existing && !who.admin ? existing.group : group;
  const finalLabel = existing && !who.admin ? (existing.label || label) : label;
  const sealed = await encryptValue(env, boundTo(id, clientId, finalGroup), value);
  const doc = Object.assign({ clientId, group: finalGroup, label: finalLabel, updatedAt: new Date(), updatedBy: who.email, updatedByName: who.name || '' }, sealed);
  const secret = { id, clientId, group: finalGroup, label: finalLabel };
  // precondition: a first write must not overwrite one that landed in between, and a change must still find its record
  await db.write([{ op: existing ? 'update' : 'create', path: 'crm_secrets/' + id, data: doc }, logWrite(who, existing ? 'change' : 'add', secret)]);
  return { ok: true, updatedAt: doc.updatedAt.toISOString() };
}

export async function handle(request, env, deps = {}) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/') return json(env, origin, 200, { ok: true, name: 'crm-worker', version: VERSION });
  if (!origins(env).includes(origin)) return json(env, origin, 403, { error: 'origin', detail: 'Origin not allowed' });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env, origin) });
  if (request.method !== 'POST') return json(env, origin, 405, { error: 'method', detail: 'POST only' });
  try {
    if (!env.CRM_KEY) throw new HttpError(503, 'not_configured', 'CRM_KEY is not set');
    const body = await readBody(request);
    const who = await requireCrm(request, env, deps);
    const db = deps.db || realDb(env);
    let out;
    if (url.pathname === '/secrets/list') out = await list(who, body, db);
    else if (url.pathname === '/secrets/reveal') out = await reveal(env, who, body, db, deps);
    else if (url.pathname === '/secrets/set') out = await set(env, who, body, db);
    else throw new HttpError(404, 'not_found', 'No such route');
    return json(env, origin, 200, out);
  } catch (e) {
    if (e instanceof HttpError) return json(env, origin, e.status, { error: e.code, detail: e.message });
    console.error('crm-worker', e && e.stack ? e.stack : e);
    return json(env, origin, 500, { error: 'internal', detail: 'Something went wrong' });
  }
}

export default { fetch: (request, env) => handle(request, env) };
