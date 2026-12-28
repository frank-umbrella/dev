// crm-worker: the only way client passwords are stored or read
// (CRM PLAN section 5; stage 3, rate cap 0.2.0, saved rows 0.3.0, read only and backup codes 0.4.0, timed access and password health 0.5.0).
//
// Passwords live in Firestore crm_secrets, encrypted with CRM_KEY (see
// crypto.js). The rules let no browser read or write crm_secrets at all; this
// worker reaches it with a service account. Every request re-checks the
// sign-in token, the CRM switch and the person's access groups
// (auth.js requireCrm). Every reveal, copy and change is written to
// crm_reveal_log BEFORE the answer goes back: if the log cannot be written,
// nothing is revealed.
//
// 0.3.0 (stage 4b): a password is filed under its saved row, with the id
// <clientId>__<rowId>__<colKey>. The worker reads crm_rows/{rowId} itself on
// every call; the row decides the client, the section (so which columns are
// passwords) and the access group. Nothing the browser says about group,
// section or label is used. The old position ids (<client>__<tab><n>__<row>__<col>)
// are refused on every route; their stored data is left alone.
//
// Routes (all POST, JSON in and out, from APP_ORIGINS only):
//   /secrets/list    { clientId }                       which password fields of rows you hold are set
//   /secrets/reveal  { id, action: "reveal" | "copy" }  the value, logged
//   /secrets/set     { id, value }                      store a new value, logged
//   /secrets/health  {}                                 admins: which passwords are old, short or reused, logged
// Reveals and copies are capped per person (RATE_LIMIT per RATE_WINDOW_MIN).

import { HttpError, requireCrm, holdsGroup } from './auth.js';
import { getAccessToken, getDoc, queryEq, queryAll, commitWrites, SCOPE_DATASTORE } from './firestore.js';
import { encryptValue, decryptValue, fingerprint } from './crypto.js';

export const VERSION = '0.5.0';
const PART_RE = /^[A-Za-z0-9_-]{1,40}$/;
const COL_RE = /^[a-z0-9]{1,20}$/;
const MAX_VALUE = 2000;
const MAX_LABEL = 200;
const MAX_ROWS = 1000;      // rows read per client by /secrets/list
const MAX_SECRETS = 2000;   // stored passwords read per client by /secrets/list; at the cap the answer says truncated
const SHORT_UNDER = 12;     // characters
const OLD_MONTHS = 12;
const MAX_SCAN = 20000;     // secrets, and rows, read by one /secrets/health; past it the answer says truncated
const MAX_HISTORY = 500;    // history entries read per row by the re-created-row check

// The password columns of each section, by key, with the name shown in the Reveal log.
// Mirrored in crm/app.js (SECTIONS: columns marked as passwords); keep the two in step.
// Profile, contacts and support have none. codes (0.4.0) holds an account's 2FA backup codes, usually
// several lines, and is treated exactly like a password.
// A new column key also needs adding to the re-created-row rule for crm_rows in crm/crm.rules.
export const PW_SECTIONS = {
  computers: { title: 'Computers', cols: { pw: 'Local password' } },
  'admin-accounts': { title: 'Administrator accounts', cols: { pw: 'Password', codes: 'Backup codes' } },
  'staff-accounts': { title: 'Staff accounts', cols: { pw: 'Password', codes: 'Backup codes' } },
  network: { title: 'Network and ISP', cols: { pw: 'Password' } },
  devices: { title: 'Devices', cols: { pw: 'Password' } },
  domains: { title: 'Domain and hosting', cols: { pw: 'Password' } },
  drives: { title: 'Mapped drives', cols: { pw: 'Password' } },
  apps: { title: 'Applications and licences', cols: { pw: 'Licence key' } },   // under pw on purpose: a new key would need another lookup in the rules
};
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const pwCol = (section, col) => typeof section === 'string' && own(PW_SECTIONS, section) && own(PW_SECTIONS[section].cols, col);

// <clientId>__<rowId>__<colKey>, or null. Exactly three parts; no part may contain "__";
// "___" anywhere is refused too, so an id can only be split one way.
export function parseId(id) {
  if (typeof id !== 'string' || id.length > 110 || id.includes('___')) return null;
  const p = id.split('__');
  if (p.length !== 3) return null;
  const [clientId, rowId, col] = p;
  if (!PART_RE.test(clientId) || !PART_RE.test(rowId) || !COL_RE.test(col)) return null;
  return { id, clientId, rowId, col };
}
export const makeId = (clientId, rowId, col) => clientId + '__' + rowId + '__' + col;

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

const HEALTH_FIELDS = ['clientId', 'rowId', 'col', 'updatedAt', 'fp', 'fpv', 'short'];

// Real Firestore, or a stand-in for tests (deps.db).
function realDb(env) {
  const tok = () => getAccessToken(env, SCOPE_DATASTORE);
  return {
    get: async path => getDoc(env, await tok(), path),
    byClient: async clientId => queryEq(env, await tok(), 'crm_secrets', 'clientId', clientId, MAX_SECRETS),
    rowsByClient: async clientId => queryEq(env, await tok(), 'crm_rows', 'client', clientId, MAX_ROWS),
    // { uid, client } on two equality filters needs no composite index
    grantsOf: async (uid, clientId) => queryEq(env, await tok(), 'crm_grants', { uid, client: clientId }, null, MAX_ROWS),
    historyOf: async rowId => queryEq(env, await tok(), 'crm_history', 'row', rowId, MAX_HISTORY),
    // whole collections, a page at a time; only the named fields leave the database, never ct or iv
    allSecrets: async max => queryAll(env, await tok(), 'crm_secrets', { fields: HEALTH_FIELDS, max }),
    allRows: async max => queryAll(env, await tok(), 'crm_rows', { fields: ['client', 'section', 'group', 'v.name'], max }),
    write: async writes => commitWrites(env, await tok(), writes),
  };
}

// The encryption is bound to the field's id and its client, not its group: a row moved to
// another group keeps its password readable (by the new group only, since the group check reads
// the row), and a stored value copied to another field or client does not decrypt.
const boundTo = (id, clientId) => id + '|' + clientId;

// What the Reveal log shows for a field, built here from the row, never from the browser.
function labelFor(row, col) {
  const sec = row && own(PW_SECTIONS, row.section) ? PW_SECTIONS[row.section] : null;
  if (!sec) return '';
  const name = String((row.v && typeof row.v.name === 'string' && row.v.name) || sec.title);
  return (name + ': ' + (own(sec.cols, col) ? sec.cols[col] : col)).slice(0, MAX_LABEL);
}

function randomId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}
// f: { id, clientId, rowId, col, label, group } for the field, as the worker found it
function logWrite(who, action, f, extra = {}) {
  return {
    op: 'create',
    path: 'crm_reveal_log/' + Date.now().toString(36) + '-' + randomId(),
    data: Object.assign({
      action, at: new Date(), uid: who.uid, email: who.email, name: who.name || '',
      secretId: f.id, clientId: f.clientId || '', rowId: f.rowId || '', col: f.col || '', label: f.label || '', group: f.group || '',
    }, extra),
  };
}
// A refused attempt is logged too; if even that fails, still refuse.
async function refuse(db, who, f, tried, err) {
  try { await db.write([logWrite(who, 'refused', f, { tried, reason: err.code })]); } catch (e) { console.error('crm-worker refused-log', e && e.message); }
  throw err;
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

// Found while building 4b (2026-12-16): the 4a rules let anyone holding a group create a row
// with any unused id, including the id of a row an admin deleted. Passwords of deleted rows are
// kept so a restore brings them back, so a row re-created under that id in another group would
// otherwise open its old passwords to that group. Each secret records its row's group when it
// was last set. When the row's group differs now, the row was either moved by an admin (rules:
// group changes are admin only; restoring a deleted row is admin only and saved as "restore") or
// re-created with "add" after the password was saved. The second is refused to non-admins until
// an admin sets the password again.
const NEEDS_ADMIN = () => new HttpError(403, 'needs_admin', 'This row was re-created after its password was saved. An admin must set the password again.');
async function recreatedSince(db, rowId, secret) {
  if (!(secret.updatedAt instanceof Date)) return true;   // cannot tell: fail closed
  const since = secret.updatedAt.getTime();
  let hist;
  try { hist = await db.historyOf(rowId); } catch (e) { console.error('crm-worker history read', e && e.message); return true; }
  if (!Array.isArray(hist) || hist.length >= MAX_HISTORY) return true;   // cannot tell: fail closed
  return hist.some(h => h && h.action === 'add' && (!(h.at instanceof Date) || h.at.getTime() >= since));
}
// Timed access (0.5.0): crm_grants/<uid>__<rowId>, which only an admin's approval can write (the
// rules check it against the request). It is read fresh on every call and opens this one row, for
// list, reveal and copy only, while: its time has not passed by this server's clock, the row is
// still in the client and group it was approved in, and the row was not deleted and added again
// since. Setting a value never asks for a grant.
const grantFits = (g, who, row, rowId) => !!g && g.uid === who.uid && g.row === rowId && g.client === row.client && g.group === row.group
  && g.at instanceof Date && g.until instanceof Date && g.until.getTime() > Date.now();
async function liveGrant(db, who, row, rowId) {
  const g = await db.get('crm_grants/' + encodeURIComponent(who.uid) + '__' + rowId);
  return grantFits(g, who, row, rowId) && !(await recreatedSince(db, rowId, { updatedAt: g.at })) ? g : null;
}
async function trusted(db, who, row, secret) {
  if (who.admin || !secret || secret.group === row.group) return true;
  return !(await recreatedSince(db, row.id, secret));
}

// Reads the row and the stored secret for a parsed id and runs the checks every route shares.
// The row is the authority: it must exist, belong to the id's client, have colKey as a password
// column of its section, and the caller must hold the row's group as it is now.
// 0.5.0: without the group, a live grant for this row opens it for reveal and copy, never for set.
// Returns { f, row, secret, grant } (grant is null when the group opens the row); any refusal is logged first.
async function fieldFor(db, who, p, tried) {
  const [row, secret] = await Promise.all([db.get('crm_rows/' + p.rowId), db.get('crm_secrets/' + p.id)]);
  const f = { id: p.id, clientId: p.clientId, rowId: p.rowId, col: p.col, label: row ? labelFor(row, p.col) : '', group: row ? String(row.group || '') : '' };
  if (tried === 'set' && who.readOnly) return refuse(db, who, f, tried, new HttpError(403, 'read_only', 'Your CRM access is read only. Ask an admin for full access.'));
  if (!row) return refuse(db, who, f, tried, new HttpError(404, 'no_row', 'This row was deleted or does not exist'));
  if (row.client !== p.clientId) return refuse(db, who, f, tried, new HttpError(403, 'wrong_client', 'This row belongs to another client'));
  if (!pwCol(row.section, p.col)) return refuse(db, who, f, tried, new HttpError(403, 'not_password', 'That column is not a password column of this row'));
  let grant = null;
  if (!holdsGroup(who, row.group) && tried !== 'set') grant = await liveGrant(db, who, row, p.rowId);
  if (!holdsGroup(who, row.group) && !grant) return refuse(db, who, f, tried, new HttpError(403, 'locked', 'Needs the ' + row.group + ' group'));
  if (secret && secret.clientId !== p.clientId) return refuse(db, who, f, tried, new HttpError(403, 'wrong_client', 'The stored value belongs to another client'));
  return { f, row: Object.assign({}, row, { id: p.rowId }), secret, grant };
}

async function list(who, body, db) {
  const clientId = String(body.clientId || '');
  if (!PART_RE.test(clientId) || clientId.includes('__')) throw new HttpError(400, 'bad_client', 'clientId is missing or malformed');
  const [rows, stored] = await Promise.all([db.rowsByClient(clientId), db.byClient(clientId)]);
  const byId = new Map(stored.map(s => [s.id, s]));
  const out = [];
  let grants = new Map();
  if (!who.admin && rows.some(r => r && !holdsGroup(who, r.group) && own(PW_SECTIONS, r.section))) grants = new Map((await db.grantsOf(who.uid, clientId)).map(g => [g.row, g]));
  // Rows whose group the caller does not hold, and has no live grant for, are left out entirely: crm_names already shows
  // them by name, and nothing about their passwords is said here. Deleted rows are not in
  // crm_rows, so their stored passwords are not listed either.
  for (const row of rows) {
    if (!row || row.client !== clientId || !own(PW_SECTIONS, row.section)) continue;
    if (!holdsGroup(who, row.group)) {
      const g = grants.get(row.id);
      if (!grantFits(g, who, row, row.id) || await recreatedSince(db, row.id, { updatedAt: g.at })) continue;
    }
    for (const col of Object.keys(PW_SECTIONS[row.section].cols)) {
      const p = parseId(makeId(clientId, row.id, col));
      if (!p) continue;
      const s = byId.get(p.id);
      if (!s || s.clientId !== clientId) { out.push({ id: p.id, set: false }); continue; }
      // metadata only: never ct or iv
      if (!(await trusted(db, who, row, s))) { out.push({ id: p.id, set: true, needsAdmin: true }); continue; }
      out.push({ id: p.id, set: true, updatedAt: s.updatedAt instanceof Date ? s.updatedAt.toISOString() : null, updatedBy: s.updatedByName || s.updatedBy || '' });
    }
  }
  return { secrets: out, truncated: rows.length >= MAX_ROWS || stored.length >= MAX_SECRETS };
}

async function reveal(env, who, body, db, deps = {}) {
  const p = parseId(String(body.id || ''));
  if (!p) throw new HttpError(400, 'bad_id', 'id is missing or malformed');
  const action = body.action === 'copy' ? 'copy' : body.action === 'reveal' ? 'reveal' : null;
  if (!action) throw new HttpError(400, 'bad_action', 'action must be reveal or copy');
  const { f, row, secret, grant } = await fieldFor(db, who, p, action);
  const through = grant ? { via: 'grant', request: String(grant.request || '') } : {};
  if (!secret) throw new HttpError(404, 'not_found', 'No value is stored for this field');
  if (!(await trusted(db, who, row, secret))) return refuse(db, who, f, action, NEEDS_ADMIN());
  // Reveal cap (owner, 2026-12-11): at most RATE_LIMIT reveals and copies per person in
  // RATE_WINDOW_MIN minutes. Over it: refused (429), logged as "limit", and the first time in a
  // window an alert goes out (email when configured). The counter is written together with the
  // log entry, so a reveal that counts is a reveal that was logged.
  const rate = await nextRate(env, who, db);
  if (rate.over) {
    const writes = [rate.write, logWrite(who, 'limit', f, Object.assign({ count: rate.count }, through))];
    try { await db.write(writes); } catch (e) { console.error('crm-worker limit-log', e && e.message); }
    if (rate.count === rate.limit + 1) await alertOwner(env, who, rate, deps);
    throw new HttpError(429, 'too_many', 'Too many reveals: ' + rate.limit + ' in ' + rate.windowMin + ' minutes. Try again later, or ask an admin.');
  }
  const value = await decryptValue(env, boundTo(p.id, p.clientId), secret);
  await db.write([rate.write, logWrite(who, action, f, through)]);   // log first; a failure here throws and reveals nothing
  return { value };
}

// Who may set (stage 4b): an admin, or anyone holding the row's group, adds a password to an
// empty field or changes one. Read-only people may not (0.4.0, refused in fieldFor). Only id and value are read from the body: the group, section and
// label come from the row. The row's group is stamped on the secret (see recreatedSince).
async function set(env, who, body, db) {
  const p = parseId(String(body.id || ''));
  if (!p) throw new HttpError(400, 'bad_id', 'id is missing or malformed');
  const value = body.value;
  if (typeof value !== 'string' || !value.length || value.length > MAX_VALUE) throw new HttpError(400, 'bad_value', 'value must be 1 to ' + MAX_VALUE + ' characters');
  const { f, row, secret: existing } = await fieldFor(db, who, p, 'set');
  if (!(await trusted(db, who, row, existing))) return refuse(db, who, f, 'set', NEEDS_ADMIN());
  const sealed = await encryptValue(env, boundTo(p.id, p.clientId), value);
  const doc = Object.assign({ clientId: p.clientId, rowId: p.rowId, col: p.col, group: f.group, label: f.label,
    updatedAt: new Date(), updatedBy: who.email, updatedByName: who.name || '' }, sealed);
  // for /secrets/health: kept beside the value, closed to browsers. Null on fields that are not checked.
  Object.assign(doc, checked(row.section, p.col) ? Object.assign({ short: [...value].length < SHORT_UNDER }, await fingerprint(env, value)) : { short: null, fp: null, fpv: null });
  // precondition: a first write must not overwrite one that landed in between, and a change must still find its record
  await db.write([{ op: existing ? 'update' : 'create', path: 'crm_secrets/' + p.id, data: doc }, logWrite(who, existing ? 'change' : 'add', f)]);
  return { ok: true, updatedAt: doc.updatedAt.toISOString() };
}

// Password health (0.5.0), admins only. Nothing is decrypted: short and fp were stored when the
// value was set. The answer never holds a value, its length or its fingerprint; a reuse group is a
// number made up for this answer. Backup codes and licence keys are not checked for short or reuse
// (they are not chosen by a person, and one key may rightly cover several computers), only for age.
// Values set before 0.5.0 have no fingerprint and are reported as unchecked until next changed.
const checked = (section, col) => col !== 'codes' && section !== 'apps';
async function health(who, db, now) {
  if (!who.admin) return refuse(db, who, { id: '' }, 'health', new HttpError(403, 'admin_only', 'Only admins see password health'));
  await db.write([logWrite(who, 'health', { id: '' })]);   // log first, once per viewing
  const [secrets, rows] = await Promise.all([db.allSecrets(MAX_SCAN + 1), db.allRows(MAX_SCAN + 1)]);
  const truncated = secrets.length > MAX_SCAN || rows.length > MAX_SCAN;
  const byRow = new Map(rows.slice(0, MAX_SCAN).map(r => [r.id, r]));
  const old = new Date(now); old.setUTCMonth(old.getUTCMonth() - OLD_MONTHS);
  const live = [], groups = new Map();
  for (const s of secrets.slice(0, MAX_SCAN)) {
    const p = parseId(s.id), row = p && byRow.get(p.rowId);
    // the same checks as list: old position ids, deleted rows and copies filed under another client do not count
    if (!row || row.client !== p.clientId || s.clientId !== p.clientId || !pwCol(row.section, p.col)) continue;
    const check = checked(row.section, p.col), key = check && typeof s.fp === 'string' && s.fp ? s.fpv + '|' + s.fp : null;
    live.push({ p, s, row, check, key });
    if (key) groups.set(key, (groups.get(key) || 0) + 1);
  }
  const numbers = new Map(), fields = [];
  for (const { p, s, row, check, key } of live) {
    const flags = [];
    if (!(s.updatedAt instanceof Date) || s.updatedAt < old) flags.push('old');
    if (check && s.short === true) flags.push('short');
    if (key && groups.get(key) > 1) flags.push('reused');
    if (check && !key) flags.push('unchecked');
    if (!flags.length) continue;
    const f = { id: p.id, clientId: p.clientId, rowId: p.rowId, col: p.col, section: row.section, label: labelFor(row, p.col), flags, setAt: s.updatedAt instanceof Date ? s.updatedAt.toISOString() : null };
    if (flags.includes('reused')) { if (!numbers.has(key)) numbers.set(key, numbers.size + 1); f.reuse = numbers.get(key); }
    fields.push(f);
  }
  return { fields, total: live.length, truncated };
}

export async function handle(request, env, deps = {}) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/') return json(env, origin, 200, { ok: true, name: 'crm-worker', version: VERSION, now: Date.now() });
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
    else if (url.pathname === '/secrets/health') out = await health(who, db, (deps.now || Date.now)());
    else throw new HttpError(404, 'not_found', 'No such route');
    return json(env, origin, 200, out);
  } catch (e) {
    if (e instanceof HttpError) return json(env, origin, e.status, { error: e.code, detail: e.message });
    console.error('crm-worker', e && e.stack ? e.stack : e);
    return json(env, origin, 500, { error: 'internal', detail: 'Something went wrong' });
  }
}

export default { fetch: (request, env) => handle(request, env) };
