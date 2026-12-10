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

import { HttpError, requireCrm, holdsGroup } from './auth.js';
import { getAccessToken, getDoc, queryEq, commitWrites, SCOPE_DATASTORE } from './firestore.js';
import { encryptValue, decryptValue } from './crypto.js';

export const VERSION = '0.1.0';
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

async function readBody(request) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > 16384) throw new HttpError(413, 'too_large', 'Request is too large');
  let body;
  try { body = await request.json(); } catch { throw new HttpError(400, 'bad_json', 'Body is not JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_json', 'Body must be an object');
  return body;
}

async function list(who, body, db) {
  if (!CLIENT_RE.test(String(body.clientId || ''))) throw new HttpError(400, 'bad_client', 'clientId is missing or malformed');
  const rows = await db.byClient(body.clientId);
  // metadata only: never ct or iv
  return { secrets: rows.map(r => ({ id: r.id, group: r.group, label: r.label, updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : null, updatedBy: r.updatedByName || r.updatedBy || '' })) };
}

async function reveal(env, who, body, db) {
  const id = String(body.id || '');
  if (!ID_RE.test(id)) throw new HttpError(400, 'bad_id', 'id is missing or malformed');
  const action = body.action === 'copy' ? 'copy' : body.action === 'reveal' ? 'reveal' : null;
  if (!action) throw new HttpError(400, 'bad_action', 'action must be reveal or copy');
  const secret = await db.get('crm_secrets/' + id);
  if (!secret) throw new HttpError(404, 'not_found', 'No value is stored for this field');
  if (!holdsGroup(who, secret.group)) throw new HttpError(403, 'locked', 'Needs the ' + secret.group + ' group');
  const value = await decryptValue(env, id, secret);
  await db.write([logWrite(who, action, secret)]);   // log first; a failure here throws and reveals nothing
  return { value };
}

async function set(env, who, body, db) {
  const id = String(body.id || ''), clientId = String(body.clientId || ''), group = String(body.group || '');
  const label = String(body.label || '').slice(0, MAX_LABEL), value = body.value;
  if (!ID_RE.test(id)) throw new HttpError(400, 'bad_id', 'id is missing or malformed');
  if (!CLIENT_RE.test(clientId) || !id.startsWith(clientId + '__')) throw new HttpError(400, 'bad_client', 'clientId is missing or does not match the id');
  if (!GROUP_RE.test(group)) throw new HttpError(400, 'bad_group', 'group is missing or malformed');
  if (typeof value !== 'string' || !value.length || value.length > MAX_VALUE) throw new HttpError(400, 'bad_value', 'value must be 1 to ' + MAX_VALUE + ' characters');
  const existing = await db.get('crm_secrets/' + id);
  // Changing a value needs the group it is stored under now; moving it to another group needs that one too.
  if (existing && !holdsGroup(who, existing.group)) throw new HttpError(403, 'locked', 'Needs the ' + existing.group + ' group');
  if (!holdsGroup(who, group)) throw new HttpError(403, 'locked', 'Needs the ' + group + ' group');
  const sealed = await encryptValue(env, id, value);
  const doc = Object.assign({ clientId, group, label, updatedAt: new Date(), updatedBy: who.email, updatedByName: who.name || '' }, sealed);
  const secret = { id, clientId, group, label };
  await db.write([{ op: 'set', path: 'crm_secrets/' + id, data: doc }, logWrite(who, existing ? 'change' : 'add', secret)]);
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
    else if (url.pathname === '/secrets/reveal') out = await reveal(env, who, body, db);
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
