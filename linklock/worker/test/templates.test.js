// linklock-worker 0.5.0: the admin's wording for the recipient pages. Same
// made-up world as staff.test.js: made-up key, made-up people, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { handle, cleanText, MAX_TEMPLATE_TEXT, MAX_LABEL, TEMPLATES } from '../src/index.js';
import { MAX_TITLE, MAX_TEXT, TEMPLATE_PAGES } from '../../wording.js';
import { FakeD1 } from './fake-d1.js';

const files = names => names.map(n => fileURLToPath(new URL('../migrations/' + n + '.sql', import.meta.url)));
const OLD = files(['0001_init', '0002_staff', '0003_options']);
const NEW = files(['0004_templates']);
const PROJECT = 'watchtower-6fbe1';
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const BASE = 'https://linklock-worker.umbrelladev.workers.dev';
const NOW = Date.UTC(2026, 11, 28, 15, 0, 0);
const nowS = Math.floor(NOW / 1000);
const DAY = 86400000;
const PAGE = { title: 'A password from Umbrella Automation', text: 'Click Reveal when you are ready.\n\nQuestions? Reply to our email.' };

const b64url = b => Buffer.from(b).toString('base64url');
const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const KEYS = [Object.assign(await crypto.subtle.exportKey('jwk', publicKey), { kid: 'k1', alg: 'RS256' })];
const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
async function token(sub) {
  const h = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const b = enc({ aud: PROJECT, iss: 'https://securetoken.google.com/' + PROJECT, sub, iat: nowS - 100, exp: nowS + 3000, auth_time: nowS - 100,
    email: sub + '@umbrellaautomation.com', email_verified: true });
  return h + '.' + b + '.' + b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(h + '.' + b))));
}
const ROSTER = { 'loadout_users/boss': { role: 'admin' }, 'loadout_users/tech': { role: 'tech', apps: { linklock: true } }, 'loadout_users/off': { role: 'tech' } };
const setup = (migrations = OLD.concat(NEW), extra = {}) => ({
  env: Object.assign({ DB: new FakeD1(migrations), FIREBASE_PROJECT_ID: PROJECT }, extra),
  deps: { keys: KEYS, read: async p => ROSTER[p] || null, fetch: () => { throw new Error('no network'); } },
});
async function call(s, method, path, { who, body, ip = '203.0.113.10', now = NOW } = {}) {
  const headers = { Origin: ORIGIN, 'CF-Connecting-IP': ip };
  if (who) headers.Authorization = 'Bearer ' + await token(who);
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await handle(new Request(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), s.env, now, s.deps);
  return { status: r.status, headers: r.headers, body: await r.json() };
}
const save = (s, name, body = PAGE, who = 'boss') => call(s, 'PUT', '/templates/' + name, { who, body });
const make = async (s, who, extra = {}) => (await call(s, 'POST', '/links', { who, body: Object.assign({ ciphertext: 'QUJD', iv: 'aXY', ttl: 3600 }, extra) })).body.id;
const meta = (s, id, now = NOW) => call(s, 'GET', '/links/' + id + '/meta', { now });
const reveal = (s, id, now = NOW) => call(s, 'POST', '/links/' + id + '/reveal', { now });
const rows = (s, sql, ...p) => s.env.DB.rows(sql, ...p);

test('limits and page names match the staff page\'s', () => {
  assert.equal(MAX_TITLE, MAX_LABEL);
  assert.equal(MAX_TEXT, MAX_TEMPLATE_TEXT);
  assert.deepEqual(Object.keys(TEMPLATE_PAGES), TEMPLATES);
});

test('an admin saves, lists and resets a template; every change is logged', async () => {
  const s = setup();
  assert.deepEqual((await call(s, 'GET', '/templates', { who: 'boss' })).body, { templates: { reveal: null, viewed: null, expired: null } });
  const saved = await save(s, 'reveal');
  assert.equal(saved.status, 200);
  const stored = Object.assign({}, PAGE, { updatedAt: NOW, updatedBy: 'boss@umbrellaautomation.com' });
  assert.deepEqual(saved.body, { name: 'reveal', template: stored });
  assert.deepEqual((await call(s, 'GET', '/templates', { who: 'boss' })).body.templates, { reveal: stored, viewed: null, expired: null });
  await save(s, 'reveal', { title: '', text: 'Second version' });
  assert.deepEqual(rows(s, 'SELECT name, title, body FROM templates'), [{ name: 'reveal', title: null, body: 'Second version' }]);
  assert.deepEqual((await save(s, 'reveal', { title: '  ', text: '\n' })).body, { name: 'reveal', template: null });
  assert.deepEqual(rows(s, 'SELECT * FROM templates'), []);
  assert.deepEqual(rows(s, 'SELECT event, user_email, ip, link_id, detail FROM audit ORDER BY id'), ['template_saved', 'template_saved', 'template_reset'].map(event =>
    ({ event, user_email: 'boss@umbrellaautomation.com', ip: '203.0.113.10', link_id: null, detail: 'reveal' })));
});

test('only an admin may read or change templates', async () => {
  const s = setup();
  for (const [who, status, error] of [[null, 401, 'unauthorized'], ['tech', 403, 'admin_only'], ['off', 403, 'forbidden']]) {
    for (const r of [await call(s, 'GET', '/templates', { who }), await save(s, 'reveal', PAGE, who)]) {
      assert.equal(r.status, status, String(who)); assert.equal(r.body.error, error);
    }
  }
  assert.deepEqual(rows(s, 'SELECT * FROM templates'), []);
  assert.deepEqual(rows(s, 'SELECT * FROM audit'), []);
});

test('bad names, bodies and lengths are refused and change nothing', async () => {
  const s = setup();
  assert.equal((await save(s, 'locked')).status, 404);
  assert.equal((await save(s, 'reveal', { title: 'x'.repeat(81), text: 'ok' })).body.error, 'bad_title');
  assert.equal((await save(s, 'reveal', { title: 5, text: 'ok' })).body.error, 'bad_title');
  assert.equal((await save(s, 'reveal', { title: 'ok', text: 'x'.repeat(601) })).body.error, 'bad_text');
  assert.equal((await save(s, 'reveal', { title: 'ok', text: ['x'] })).body.error, 'bad_text');
  assert.equal((await save(s, 'reveal', { title: 'x'.repeat(80), text: 'x'.repeat(600) })).status, 200);
  assert.equal((await call(s, 'POST', '/templates/reveal', { who: 'boss', body: PAGE })).status, 405);
  assert.equal(rows(s, 'SELECT * FROM audit').length, 1);
});

test('text keeps its line breaks and loses control and direction characters', () => {
  assert.equal(cleanText('  One\r\nTwo\r\r\r\rThree\tfour  \u202Efive\u0007 '), 'One\nTwo\n\nThree four five');
  assert.equal(cleanText(' \n '), null);
  assert.equal(cleanText(undefined), null);
  assert.equal(cleanText(7), undefined);
});

test('a staff link carries the wording before the reveal, and once it is used up or expired', async () => {
  const s = setup();
  await save(s, 'reveal'); await save(s, 'viewed', { title: '', text: 'Already used.' }); await save(s, 'expired', { title: 'Too late', text: '' });
  const id = await make(s, 'tech');
  assert.deepEqual((await meta(s, id)).body, { note: null, needsPass: false, passSalt: null, viewsLeft: 1, page: PAGE });
  assert.deepEqual((await reveal(s, id)).body, { ciphertext: 'QUJD', iv: 'aXY', viewsLeft: 0 });
  const used = { error: 'viewed', page: { title: null, text: 'Already used.' } };
  assert.deepEqual((await reveal(s, id)).body, used);
  assert.deepEqual((await meta(s, id)).body, used);
  const late = await make(s, 'tech');
  const gone = { error: 'expired', page: { title: 'Too late', text: null } };
  assert.deepEqual((await meta(s, late, NOW + DAY)).body, gone);
  assert.deepEqual((await reveal(s, late, NOW + DAY)).body, gone);
});

test('a public link, an unknown link, and a withdrawn link always get the built-in wording', async () => {
  const s = setup();
  for (const n of TEMPLATES) await save(s, n);
  const pub = await make(s);
  assert.deepEqual((await meta(s, pub)).body, { note: null, needsPass: false, passSalt: null, viewsLeft: 1 });
  await reveal(s, pub);
  assert.deepEqual((await reveal(s, pub)).body, { error: 'viewed' });
  const late = await make(s);
  assert.deepEqual((await meta(s, late, NOW + DAY)).body, { error: 'expired' });
  assert.deepEqual((await meta(s, 'A'.repeat(22))).body, { error: 'not_found' });
  const own = await make(s, 'tech');
  await call(s, 'DELETE', '/links/' + own, { who: 'tech' });
  assert.deepEqual((await meta(s, own)).body, { error: 'deleted' });
});

test('trouble reading a template never blocks a reveal', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const s = setup(OLD); // the templates table does not exist
  const id = await make(s, 'tech');
  assert.deepEqual((await meta(s, id)).body, { note: null, needsPass: false, passSalt: null, viewsLeft: 1 });
  assert.equal((await reveal(s, id)).status, 200);
  assert.deepEqual((await reveal(s, id)).body, { error: 'viewed' });
  assert.ok(log.mock.calls.every(c => c.arguments.length === 2 && !String(c.arguments).includes(id)));
});

test('rate limits: reading uses the reveal limiter, saving the create limiter', async () => {
  const no = { limit: async () => ({ success: false }) };
  const a = setup(undefined, { REVEAL_LIMITER: no });
  assert.equal((await call(a, 'GET', '/templates', { who: 'boss' })).status, 429);
  const b = setup(undefined, { CREATE_LIMITER: no });
  assert.equal((await save(b, 'reveal')).status, 429);
});

test('preflight allows PUT', async () => {
  const r = await handle(new Request(BASE + '/templates/reveal', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), setup().env);
  assert.equal(r.status, 204);
  assert.match(r.headers.get('Access-Control-Allow-Methods'), /PUT/);
});

test('migration 0004 keeps every link, secret and audit row, and the 0.4.0 inserts still work', async () => {
  const s = setup(OLD);
  const id = await make(s, 'tech', { label: 'Kept' });
  const before = ['links', 'secrets', 'audit'].map(t => rows(s, 'SELECT * FROM ' + t));
  s.env.DB.migrate(NEW);
  assert.deepEqual(rows(s, 'SELECT * FROM links'), before[0]);
  assert.deepEqual(rows(s, 'SELECT * FROM secrets'), before[1]);
  assert.deepEqual(rows(s, 'SELECT * FROM audit'), before[2].map(r => Object.assign({}, r, { detail: null })));
  assert.equal((await reveal(s, id)).status, 200);
});
