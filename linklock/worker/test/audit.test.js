// linklock-worker 0.6.0: GET /audit. Same made-up world as staff.test.js:
// made-up key, made-up people, documentation IP addresses, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { handle, AUDIT_EVENTS, AUDIT_PAGE } from '../src/index.js';
import { FakeD1 } from './fake-d1.js';

const MIGRATIONS = ['0001_init', '0002_staff', '0003_options', '0004_templates'].map(n => fileURLToPath(new URL('../migrations/' + n + '.sql', import.meta.url)));
const PROJECT = 'watchtower-6fbe1';
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const BASE = 'https://linklock-worker.umbrelladev.workers.dev';
const NOW = Date.UTC(2026, 11, 28, 15, 0, 0);
const HOUR = 3600000, DAY = 24 * HOUR;
const STAFF_IP = '203.0.113.10', VIEWER_IP = '198.51.100.20';
const mail = who => who + '@umbrellaautomation.com';

const b64url = b => Buffer.from(b).toString('base64url');
const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const KEYS = [Object.assign(await crypto.subtle.exportKey('jwk', publicKey), { kid: 'k1', alg: 'RS256' })];
const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
async function token(sub, at) {
  const nowS = Math.floor(at / 1000);
  const h = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const b = enc({ aud: PROJECT, iss: 'https://securetoken.google.com/' + PROJECT, sub, iat: nowS - 100, exp: nowS + 3000, auth_time: nowS - 100, email: mail(sub), email_verified: true });
  return h + '.' + b + '.' + b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(h + '.' + b))));
}
const ROSTER = { 'loadout_users/boss': { role: 'admin' }, 'loadout_users/tech': { role: 'tech', apps: { linklock: true } }, 'loadout_users/tech2': { role: 'tech', apps: { linklock: true } } };
const setup = (extra = {}) => ({
  env: Object.assign({ DB: new FakeD1(MIGRATIONS), FIREBASE_PROJECT_ID: PROJECT }, extra),
  deps: { keys: KEYS, read: async p => ROSTER[p] || null, fetch: () => { throw new Error('no network'); } },
});
async function call(s, method, path, { who, body, ip = STAFF_IP, now = NOW } = {}) {
  const headers = { Origin: ORIGIN, 'CF-Connecting-IP': ip };
  if (who) headers.Authorization = 'Bearer ' + await token(who, now);
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await handle(new Request(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), s.env, now, s.deps);
  const text = await r.text();
  return { status: r.status, body: JSON.parse(text), text };
}
const audit = (s, query = '', who = 'boss', now = NOW) => call(s, 'GET', '/audit' + query, { who, now });
const make = async (s, who, extra = {}, now = NOW) => (await call(s, 'POST', '/links', { who, now, body: Object.assign({ ciphertext: 'QUJD', iv: 'aXY', ttl: 3600 }, extra) })).body.id;
const add = (s, ts, event, o = {}) => s.env.DB.prepare('INSERT INTO audit (ts, event, user_uid, user_email, ip, link_id, detail) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
  .bind(ts, event, o.uid || null, o.email || null, o.ip || null, o.link || null, o.detail || null).exec();

test('everything staff do is listed newest first, with who, where and which link', async () => {
  const s = setup();
  await call(s, 'POST', '/me/session', { who: 'tech', now: NOW - 5000 });
  const id = await make(s, 'tech', { label: 'Front desk Wi-Fi' }, NOW - 4000);
  await call(s, 'POST', '/links/' + id + '/reveal', { ip: VIEWER_IP, now: NOW - 3000 });
  const gone = await make(s, 'tech', {}, NOW - 2000);
  await call(s, 'DELETE', '/links/' + gone, { who: 'boss', now: NOW - 1000 });
  await call(s, 'PUT', '/templates/viewed', { who: 'boss', body: { title: '', text: 'Used.' } });
  const { status, body } = await audit(s);
  assert.equal(status, 200);
  const blank = { user: null, ip: null, linkId: null, detail: null, label: null, owner: null, status: null };
  assert.deepEqual(body.entries.map(({ id: _, ...e }) => e), [
    { ts: NOW, event: 'template_saved', user: mail('boss'), ip: STAFF_IP, detail: 'viewed' },
    { ts: NOW - 1000, event: 'link_deleted', user: mail('boss'), ip: STAFF_IP, linkId: gone, owner: mail('tech'), status: 'deleted' },
    { ts: NOW - 2000, event: 'link_created', user: mail('tech'), ip: STAFF_IP, linkId: gone, owner: mail('tech'), status: 'deleted' },
    { ts: NOW - 3000, event: 'link_viewed', ip: VIEWER_IP, linkId: id, label: 'Front desk Wi-Fi', owner: mail('tech'), status: 'viewed' },
    { ts: NOW - 4000, event: 'link_created', user: mail('tech'), ip: STAFF_IP, linkId: id, label: 'Front desk Wi-Fi', owner: mail('tech'), status: 'viewed' },
    { ts: NOW - 5000, event: 'login', user: mail('tech'), ip: STAFF_IP },
  ].map(e => Object.assign({}, blank, e)));
  assert.equal(body.next, null);
  assert.deepEqual(body.people, [mail('boss'), mail('tech')]);
});

test('only an admin gets the log', async () => {
  const s = setup();
  const id = await make(s, 'tech'); await call(s, 'POST', '/links/' + id + '/reveal', { ip: VIEWER_IP });
  for (const [who, status, error] of [[null, 401, 'unauthorized'], ['tech', 403, 'admin_only']]) {
    const r = await audit(s, '', who);
    assert.equal(r.status, status); assert.deepEqual(r.body, { error });
  }
  // and the opener's address appears in no answer a non-admin can get
  for (const path of ['/my/links', '/stats', '/stats?days=365']) assert.ok(!(await call(s, 'GET', path, { who: 'tech' })).text.includes(VIEWER_IP), path);
});

test('no ciphertext, message or passphrase check ever appears', async () => {
  const s = setup();
  await make(s, 'tech', { ciphertext: 'U0VDUkVU', note: { ct: 'Tk9URQ', iv: 'Tk9URUlW' }, passSalt: b64url(new Uint8Array(16).fill(7)), passAuth: b64url(new Uint8Array(32).fill(9)) });
  const { text } = await audit(s);
  const { note_ct, pass_salt, pass_hash } = s.env.DB.rows('SELECT note_ct, pass_salt, pass_hash FROM links')[0];
  for (const x of ['U0VDUkVU', 'Tk9URQ', note_ct, pass_salt, pass_hash]) assert.ok(x && !text.includes(x), x);
});

test('a public link never shows up', async () => {
  const s = setup();
  const id = await make(s, null); await call(s, 'POST', '/links/' + id + '/reveal', { ip: VIEWER_IP });
  assert.deepEqual((await audit(s)).body.entries, []);
});

test('range, event, person and search narrow it down, together too', async () => {
  const s = setup();
  const a = await make(s, 'tech', { label: 'Router 100% done' }, NOW - 2 * HOUR), b = await make(s, 'tech2', { label: 'Guest Wi-Fi' }, NOW - HOUR);
  await call(s, 'POST', '/links/' + a + '/reveal', { ip: VIEWER_IP, now: NOW - 1.5 * HOUR });
  add(s, NOW - 6 * DAY, 'login', { email: mail('tech') }); add(s, NOW - 20 * DAY, 'login', { email: mail('tech') }); add(s, NOW - 200 * DAY, 'login', { email: mail('tech2') });
  const n = async q => (await audit(s, q)).body.entries.length;
  assert.deepEqual([await n('?days=7'), await n(''), await n('?days=90'), await n('?days=365')], [4, 5, 5, 6]);
  assert.equal(await n('?days=365&event=login'), 3);
  assert.equal(await n('?person=' + mail('TECH')), 4, 'their sign-ins, their link, and it being opened');
  assert.equal(await n('?q=wi-fi'), 1);
  assert.equal(await n('?q=' + encodeURIComponent('100%')), 2, 'a % is just a %');
  assert.equal(await n('?q=' + b), 1);
  assert.equal(await n('?q=' + VIEWER_IP), 1);
  assert.equal(await n('?event=link_viewed&person=' + mail('tech') + '&q=router'), 1);
  assert.equal(await n('?event=link_viewed&person=' + mail('tech2')), 0);
});

test('pages follow on without gaps or repeats, also when entries share a time', async () => {
  const s = setup();
  for (let i = 0; i < AUDIT_PAGE * 2 + 50; i++) add(s, NOW - Math.floor(i / 7) * 1000, 'login', { email: mail('tech') });
  const seen = []; let next = '', pages = 0;
  do {
    const { body } = await audit(s, next ? '?before=' + next : '');
    seen.push(...body.entries.map(e => e.id)); next = body.next; pages++;
  } while (next);
  assert.equal(pages, 3);
  assert.equal(seen.length, AUDIT_PAGE * 2 + 50);
  assert.equal(new Set(seen).size, seen.length);
});

test('bad parameters are 400', async () => {
  const s = setup();
  for (const [q, error] of [['?days=31', 'bad_days'], ['?event=nope', 'bad_event'], ['?before=x', 'bad_before'], ['?before=1.2.3', 'bad_before'], ['?q=' + 'x'.repeat(101), 'bad_q'], ['?person=' + 'x'.repeat(101), 'bad_person']]) {
    const r = await audit(s, q); assert.equal(r.status, 400, q); assert.equal(r.body.error, error);
  }
});

test('every event the worker writes is one the log can filter by', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  const written = new Set([...src.matchAll(/\\?'(login|link_[a-z]+|template_[a-z]+)\\?'/g)].map(m => m[1]));
  assert.deepEqual([...written].sort(), [...AUDIT_EVENTS].sort());
});

test('the log is read-only, and rate limited like the other signed-in reads', async () => {
  const s = setup();
  for (const m of ['POST', 'PUT', 'DELETE']) assert.equal((await call(s, m, '/audit', { who: 'boss' })).status, 405);
  assert.equal((await audit(setup({ REVEAL_LIMITER: { limit: async () => ({ success: false }) } }))).status, 429);
});
