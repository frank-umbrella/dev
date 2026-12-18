// linklock-worker 0.3.0: link options (message, number of views, passphrase)
// and the non-burning meta route. Same made-up world as staff.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { handle, cleanup, MAX_NOTE_CT, OWNED_KEEP_MS } from '../src/index.js';
import { FakeD1 } from './fake-d1.js';
import { encryptWithOptions, passAuthFor, decryptSecret, decryptText } from '../../crypto.js';

const M1 = fileURLToPath(new URL('../migrations/0001_init.sql', import.meta.url));
const M2 = fileURLToPath(new URL('../migrations/0002_staff.sql', import.meta.url));
const M3 = fileURLToPath(new URL('../migrations/0003_options.sql', import.meta.url));
const PROJECT = 'watchtower-6fbe1';
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const BASE = 'https://linklock-worker.umbrelladev.workers.dev';
const NOW = Date.UTC(2026, 11, 18, 15, 0, 0);
const nowS = Math.floor(NOW / 1000);
const CT = 'QUJDREVGR0hJSktMTU5PUA';
const IV = 'aXYtYnl0ZXMtMTI';
const NOTE = { ct: 'bm90ZS1jaXBoZXJ0ZXh0LWJ5dGVz', iv: 'bm90ZS1pdi0xMjM0' };
const STAFF_IP = '203.0.113.10';
const VIEWER_IP = '198.51.100.20';

const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const SALT = b64url(new Uint8Array(16).fill(7));
const AUTH = b64url(new Uint8Array(32).fill(9));
const WRONG = b64url(new Uint8Array(32).fill(8));

const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const KEYS = [Object.assign(await crypto.subtle.exportKey('jwk', publicKey), { kid: 'k1', alg: 'RS256' })];
const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
async function token(sub) {
  const h = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const b = enc({ aud: PROJECT, iss: 'https://securetoken.google.com/' + PROJECT, sub, iat: nowS - 100, exp: nowS + 3000, auth_time: nowS - 100,
    email: sub + '@umbrellaautomation.com', email_verified: true });
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(h + '.' + b));
  return h + '.' + b + '.' + b64url(new Uint8Array(s));
}
const ROSTER = new Map(Object.entries({ 'loadout_users/tech': { role: 'tech', apps: { linklock: true } }, 'loadout_users/boss': { role: 'admin' } }));

function setup(extra = {}, db = null) {
  const env = Object.assign({ DB: db || new FakeD1([M1, M2, M3]), FIREBASE_PROJECT_ID: PROJECT }, extra);
  const deps = { keys: KEYS, read: async p => (ROSTER.has(p) ? structuredClone(ROSTER.get(p)) : null), fetch: () => { throw new Error('no network'); } };
  return { env, deps };
}

async function call(s, method, path, { who, body, rawBody, type, ip, origin = ORIGIN, now = NOW } = {}) {
  const headers = { Origin: origin };
  if (ip) headers['CF-Connecting-IP'] = ip;
  if (who) headers.Authorization = 'Bearer ' + await token(who);
  if (type) headers['Content-Type'] = type;
  else if (body !== undefined) headers['Content-Type'] = 'application/json';
  const payload = rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body);
  const r = await handle(new Request(BASE + path, { method, headers, body: payload }), s.env, now, s.deps);
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : null };
}
const create = (s, extra = {}, opts = {}) => call(s, 'POST', '/links', Object.assign({ who: 'tech', ip: STAFF_IP, body: Object.assign({ ciphertext: CT, iv: IV, ttl: 3600 }, extra) }, opts));
const anon = (s, extra = {}) => call(s, 'POST', '/links', { body: Object.assign({ ciphertext: CT, iv: IV, ttl: 3600 }, extra) });
const reveal = (s, id, opts = {}) => call(s, 'POST', '/links/' + id + '/reveal', Object.assign({ ip: VIEWER_IP }, opts));
const revealPass = (s, id, passAuth, opts = {}) => reveal(s, id, Object.assign({ body: { passAuth } }, opts));
const meta = (s, id, opts = {}) => call(s, 'GET', '/links/' + id + '/meta', Object.assign({ ip: VIEWER_IP }, opts));
const rows = (s, sql, ...p) => s.env.DB.rows(sql, ...p);
const dump = s => JSON.stringify([rows(s, 'SELECT * FROM links'), rows(s, 'SELECT * FROM audit')]);

// ---- meta ----

test('meta of an active public link: nothing set, one view, and it writes nothing', async () => {
  const s = setup();
  const { body: { id } } = await anon(s);
  const before = dump(s);
  const r = await meta(s, id);
  assert.deepEqual([r.status, r.body], [200, { note: null, needsPass: false, passSalt: null, viewsLeft: 1 }]);
  assert.equal(r.headers.get('LinkLock-Meta'), '1');
  assert.match(r.headers.get('Access-Control-Expose-Headers'), /LinkLock-Meta/);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.equal(dump(s), before);
  assert.equal(rows(s, 'SELECT * FROM secrets').length, 1);
});

test('meta of a staff link with every option, and nothing about who made it', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { label: 'Front desk Wi-Fi', note: NOTE, maxViews: 4, passSalt: SALT, passAuth: AUTH });
  const r = await meta(s, id);
  assert.deepEqual([r.status, r.body], [200, { note: NOTE, needsPass: true, passSalt: SALT, viewsLeft: 4 }]);
  const text = JSON.stringify(r.body);
  assert.ok(!text.includes('tech') && !text.includes('Front desk') && !text.includes(STAFF_IP) && !text.includes(CT));
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event <> \'link_created\'').length, 0, 'meta logs nothing');
});

test('meta answers like reveal for unknown, malformed, viewed, expired, deleted and locked links, without writing', async () => {
  const s = setup();
  const viewed = (await create(s)).body.id;
  await reveal(s, viewed);
  const expired = (await create(s, { ttl: 900 })).body.id;
  const deleted = (await create(s)).body.id;
  await call(s, 'DELETE', '/links/' + deleted, { who: 'tech' });
  const locked = (await create(s, { passSalt: SALT, passAuth: AUTH })).body.id;
  for (let i = 0; i < 5; i++) await revealPass(s, locked, WRONG);
  const later = NOW + 900 * 1000;
  const before = dump(s);
  const want = [['A'.repeat(22), 404, 'not_found'], ['short', 404, 'not_found'], [viewed, 410, 'viewed'], [expired, 410, 'expired'],
    [deleted, 410, 'deleted'], [locked, 410, 'locked']];
  for (const [id, status, error] of want) {
    const r = await meta(s, id, { now: later });
    assert.deepEqual([r.status, r.body], [status, { error }], id);
    assert.equal(r.headers.get('LinkLock-Meta'), '1', 'the header tells the page this worker has the route');
  }
  assert.equal(dump(s), before, 'not even the overdue link is flipped by meta');
  assert.equal(rows(s, 'SELECT status FROM links WHERE id = ?', expired)[0].status, 'active');
});

test('meta: wrong method, refused origin, rate limit; and an old worker\'s 404 has no LinkLock-Meta header', async () => {
  const s = setup({ REVEAL_LIMITER: { limit: async () => ({ success: false }) } });
  const id = (await anon(s)).body.id;
  assert.equal((await call(s, 'POST', '/links/' + id + '/meta')).status, 405);
  assert.equal((await meta(s, id, { origin: 'https://evil.example' })).status, 403);
  const limited = await meta(s, id);
  assert.deepEqual([limited.status, limited.body], [429, { error: 'rate_limited' }]);
  const unknownRoute = await call(s, 'GET', '/links/' + id + '/nope');
  assert.equal(unknownRoute.status, 404);
  assert.equal(unknownRoute.headers.get('LinkLock-Meta'), null);
});

// ---- create: options ----

test('a public link refuses every option, and stores nothing when it does', async () => {
  const s = setup();
  for (const extra of [{ maxViews: 2 }, { maxViews: 1 }, { note: NOTE }, { passSalt: SALT, passAuth: AUTH }, { passSalt: SALT }, { passAuth: AUTH }]) {
    const r = await anon(s, extra);
    assert.deepEqual([r.status, r.body], [400, { error: 'staff_only' }], JSON.stringify(extra));
  }
  assert.equal(rows(s, 'SELECT * FROM links').length, 0);
  const ok = await anon(s, { maxViews: null, note: null, label: 'ignored' });
  assert.equal(ok.status, 201, 'null options are the same as none');
  assert.deepEqual(rows(s, 'SELECT max_views, note_ct, pass_hash, label FROM links'), [{ max_views: 1, note_ct: null, pass_hash: null, label: null }]);
});

test('staff create stores the options; the passphrase only as a hash of the token', async () => {
  const s = setup();
  const r = await create(s, { note: NOTE, maxViews: 3, passSalt: SALT, passAuth: AUTH });
  assert.equal(r.status, 201);
  const [link] = rows(s, 'SELECT max_views, views, note_ct, note_iv, pass_salt, pass_hash, pass_fails FROM links');
  const hash = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(32).fill(9))));
  assert.deepEqual(link, { max_views: 3, views: 0, note_ct: NOTE.ct, note_iv: NOTE.iv, pass_salt: SALT, pass_hash: hash, pass_fails: 0 });
  assert.ok(!dump(s).includes(AUTH), 'the token itself is never stored');
});

test('staff create validates maxViews, note and the passphrase fields', async () => {
  const s = setup();
  for (const maxViews of [0, 11, -1, 2.5, '3', true, [2], {}]) {
    assert.deepEqual((await create(s, { maxViews })).body, { error: 'bad_max_views' }, JSON.stringify(maxViews));
  }
  for (const note of ['text', 5, [NOTE], {}, { ct: NOTE.ct }, { iv: NOTE.iv }, { ct: 'a+b', iv: NOTE.iv }, { ct: NOTE.ct, iv: 'a'.repeat(64) },
    { ct: '', iv: NOTE.iv }, { ct: 'a'.repeat(MAX_NOTE_CT + 1), iv: NOTE.iv }]) {
    assert.deepEqual((await create(s, { note })).body, { error: 'bad_note' }, JSON.stringify(note).slice(0, 60));
  }
  const pf = [{ passSalt: SALT }, { passAuth: AUTH }, { passSalt: SALT.slice(1), passAuth: AUTH }, { passSalt: SALT + 'A', passAuth: AUTH },
    { passSalt: SALT, passAuth: AUTH.slice(1) }, { passSalt: SALT, passAuth: AUTH + 'A' }, { passSalt: SALT, passAuth: 'a+'.repeat(21) + 'a' },
    { passSalt: 16, passAuth: AUTH }, { passSalt: SALT, passAuth: true }];
  for (const extra of pf) assert.deepEqual((await create(s, extra)).body, { error: 'bad_passphrase_fields' }, JSON.stringify(extra));
  assert.equal(rows(s, 'SELECT * FROM links').length, 0);
  for (const maxViews of [1, 10]) assert.equal((await create(s, { maxViews })).status, 201);
  assert.equal((await create(s, { note: { ct: 'a'.repeat(MAX_NOTE_CT), iv: NOTE.iv } })).status, 201);
});

test('a 300-character message of 3-byte characters, encrypted like the page, fits the note limit', async () => {
  const out = await encryptWithOptions('pw', { note: '\u2713'.repeat(300) });
  assert.ok(out.note.ct.length <= MAX_NOTE_CT, String(out.note.ct.length));
  const s = setup();
  assert.equal((await create(s, { ciphertext: out.ciphertext, iv: out.iv, note: out.note })).status, 201);
});

// ---- multi-view ----

test('a 3-view link: each reveal counts, logs and stores the latest IP; the third burns it', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { maxViews: 3, note: NOTE });
  const ips = ['198.51.100.1', '198.51.100.2', '198.51.100.3'];
  for (let i = 0; i < 3; i++) {
    const r = await reveal(s, id, { ip: ips[i], now: NOW + (i + 1) * 1000 });
    assert.deepEqual([r.status, r.body], [200, { ciphertext: CT, iv: IV, viewsLeft: 2 - i }], 'view ' + (i + 1));
    const [link] = rows(s, 'SELECT status, views, viewed_at, viewer_ip, note_ct FROM links');
    assert.deepEqual(link, { status: i < 2 ? 'active' : 'viewed', views: i + 1, viewed_at: NOW + (i + 1) * 1000, viewer_ip: ips[i], note_ct: i < 2 ? NOTE.ct : null });
    if (i < 2) assert.deepEqual((await meta(s, id)).body.viewsLeft, 2 - i);
  }
  assert.deepEqual(rows(s, 'SELECT * FROM secrets'), []);
  assert.deepEqual(rows(s, 'SELECT ts, ip FROM audit WHERE event = \'link_viewed\' ORDER BY ts'), ips.map((ip, i) => ({ ts: NOW + (i + 1) * 1000, ip })));
  const again = await reveal(s, id);
  assert.deepEqual([again.status, again.body], [410, { error: 'viewed' }]);
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_viewed\'').length, 3);
  assert.deepEqual(rows(s, 'SELECT note_ct, note_iv FROM links'), [{ note_ct: null, note_iv: null }], 'message cleared on the last view');
});

test('8 reveals of a 3-view link at once: exactly 3 succeed, 3 view rows, never more', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { maxViews: 3 });
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => reveal(s, id, { ip: '198.51.100.' + (30 + i) })));
  const ok = results.filter(r => r.status === 200);
  assert.equal(ok.length, 3);
  assert.deepEqual(ok.map(r => r.body.viewsLeft).sort(), [0, 1, 2]);
  for (const r of results.filter(r => r.status !== 200)) assert.deepEqual([r.status, r.body], [410, { error: 'viewed' }]);
  assert.deepEqual(rows(s, 'SELECT status, views FROM links'), [{ status: 'viewed', views: 3 }]);
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_viewed\'').length, 3);
  assert.deepEqual(rows(s, 'SELECT * FROM secrets'), []);
});

test('a partly opened link can be deleted; the message goes with it and the link then reveals as deleted', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { maxViews: 5, note: NOTE });
  await reveal(s, id);
  await reveal(s, id);
  const mine = await call(s, 'GET', '/my/links', { who: 'tech' });
  assert.deepEqual(mine.body.links.map(l => [l.status, l.views, l.maxViews, l.hasNote, l.hasPass]), [['active', 2, 5, true, false]]);
  const d = await call(s, 'DELETE', '/links/' + id, { who: 'tech', ip: STAFF_IP });
  assert.equal(d.status, 200);
  assert.deepEqual(rows(s, 'SELECT status, views, note_ct, note_iv FROM links'), [{ status: 'deleted', views: 2, note_ct: null, note_iv: null }]);
  assert.deepEqual((await reveal(s, id)).body, { error: 'deleted' });
  const after = await call(s, 'GET', '/my/links', { who: 'tech' });
  assert.equal(after.body.links[0].hasNote, false, 'hasNote follows the stored message, which ends with the link');
});

test('a public link always burns on its first reveal', async () => {
  const s = setup();
  const { body: { id } } = await anon(s);
  assert.deepEqual((await reveal(s, id)).body, { ciphertext: CT, iv: IV, viewsLeft: 0 });
  assert.equal((await reveal(s, id)).status, 410);
});

// ---- passphrase ----

test('passphrase, end to end with the page\'s crypto: the full link alone cannot open the secret', async () => {
  const s = setup();
  const secret = 'Guest Wi-Fi: 4821-ABXQ-77';
  const made = await encryptWithOptions(secret, { note: 'For the front desk. Call me if it fails.', passphrase: 'blue river lamp' });
  const r = await create(s, { ciphertext: made.ciphertext, iv: made.iv, note: made.note, passSalt: made.passSalt, passAuth: made.passAuth });
  assert.equal(r.status, 201);
  const id = r.body.id;
  const m = await meta(s, id);
  assert.equal(m.body.needsPass, true);
  assert.equal(await decryptText(m.body.note.ct, m.body.note.iv, made.keyB64), 'For the front desk. Call me if it fails.', 'the message opens with the link key alone');

  const wrong = await passAuthFor('blue river lamb', m.body.passSalt);
  const bad = await revealPass(s, id, wrong.passAuth);
  assert.deepEqual([bad.status, bad.body], [401, { error: 'bad_passphrase', attemptsLeft: 4 }]);
  assert.deepEqual(rows(s, 'SELECT views, pass_fails, status FROM links'), [{ views: 0, pass_fails: 1, status: 'active' }], 'no view spent');

  const right = await passAuthFor('blue river lamp', m.body.passSalt);
  const got = await revealPass(s, id, right.passAuth);
  assert.equal(got.status, 200);
  assert.equal(await decryptSecret(got.body.ciphertext, got.body.iv, made.keyB64, right.passKey), secret);
  await assert.rejects(decryptText(got.body.ciphertext, got.body.iv, made.keyB64), 'the link key without the passphrase fails');
  await assert.rejects(decryptSecret(got.body.ciphertext, got.body.iv, made.keyB64, wrong.passKey));
  assert.deepEqual(rows(s, 'SELECT status, pass_hash, pass_salt FROM links'), [{ status: 'viewed', pass_hash: null, pass_salt: made.passSalt }]);
  const text = dump(s);
  assert.ok(!text.includes(made.passAuth) && !text.includes('blue river') && !text.includes('front desk'));
});

test('five wrong passphrases lock the link for good; a missing one is refused but not counted', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { passSalt: SALT, passAuth: AUTH, note: NOTE, maxViews: 2 });
  const left = [];
  for (const none of [await reveal(s, id, { body: {}, ip: VIEWER_IP }), await call(s, 'POST', '/links/' + id + '/reveal', { ip: VIEWER_IP })]) {
    assert.deepEqual([none.status, none.body], [401, { error: 'passphrase_required' }], 'the old page sends no passphrase: refused, not a guess');
  }
  assert.equal(rows(s, 'SELECT pass_fails FROM links')[0].pass_fails, 0);
  for (const body of [{ passAuth: WRONG }, { passAuth: 12 }, { passAuth: 'nonsense' }, { passAuth: WRONG }]) {
    const r = await reveal(s, id, { body, ip: VIEWER_IP });
    assert.equal(r.status, 401);
    left.push(r.body.attemptsLeft);
  }
  assert.deepEqual(left, [4, 3, 2, 1]);
  const fifth = await revealPass(s, id, WRONG);
  assert.deepEqual([fifth.status, fifth.body], [410, { error: 'locked' }]);
  assert.deepEqual(rows(s, 'SELECT status, views, pass_fails, note_ct, note_iv, pass_hash FROM links'),
    [{ status: 'locked', views: 0, pass_fails: 5, note_ct: null, note_iv: null, pass_hash: null }]);
  assert.deepEqual(rows(s, 'SELECT * FROM secrets'), []);
  assert.deepEqual(rows(s, 'SELECT ts, event, user_uid, ip, link_id FROM audit WHERE event = \'link_locked\''),
    [{ ts: NOW, event: 'link_locked', user_uid: null, ip: VIEWER_IP, link_id: id }]);
  for (const r of [await revealPass(s, id, AUTH), await meta(s, id), await revealPass(s, id, WRONG)]) assert.deepEqual([r.status, r.body], [410, { error: 'locked' }]);
  assert.equal(rows(s, 'SELECT pass_fails FROM links')[0].pass_fails, 5);
  const mine = await call(s, 'GET', '/my/links', { who: 'tech' });
  assert.deepEqual(mine.body.links.map(l => [l.status, l.hasPass, l.hasNote]), [['locked', true, false]]);
  const d = await call(s, 'DELETE', '/links/' + id, { who: 'tech' });
  assert.deepEqual([d.status, d.body], [409, { error: 'conflict', status: 'locked' }]);
});

test('wrong guesses do not reset on a right one, and a right one after some wrong ones still opens', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { passSalt: SALT, passAuth: AUTH, maxViews: 3 });
  await revealPass(s, id, WRONG);
  await revealPass(s, id, WRONG);
  const ok = await revealPass(s, id, AUTH);
  assert.deepEqual([ok.status, ok.body.viewsLeft], [200, 2]);
  assert.deepEqual((await revealPass(s, id, WRONG)).body, { error: 'bad_passphrase', attemptsLeft: 2 });
  assert.deepEqual(rows(s, 'SELECT views, pass_fails FROM links'), [{ views: 1, pass_fails: 3 }]);
});

test('12 wrong guesses at once: never more than 5 counted, one lock, one link_locked row', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { passSalt: SALT, passAuth: AUTH });
  const results = await Promise.all(Array.from({ length: 12 }, () => revealPass(s, id, WRONG)));
  const by = results.reduce((m, r) => { const k = r.status + ' ' + (r.body.attemptsLeft ?? r.body.error); m[k] = (m[k] || 0) + 1; return m; }, {});
  assert.deepEqual(by, { '401 4': 1, '401 3': 1, '401 2': 1, '401 1': 1, '410 locked': 8 });
  assert.deepEqual(rows(s, 'SELECT status, pass_fails FROM links'), [{ status: 'locked', pass_fails: 5 }]);
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_locked\'').length, 1);
});

test('a right passphrase racing wrong ones: the link either opens or locks, never both, never more than 5 fails', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { passSalt: SALT, passAuth: AUTH });
  const results = await Promise.all([...Array.from({ length: 6 }, () => revealPass(s, id, WRONG)), revealPass(s, id, AUTH)]);
  const opened = results.filter(r => r.status === 200).length;
  const [link] = rows(s, 'SELECT status, pass_fails FROM links');
  assert.ok(link.pass_fails <= 5);
  assert.equal(opened, link.status === 'viewed' ? 1 : 0);
  assert.ok(['viewed', 'locked'].includes(link.status));
});

test('a passphrase link past its expiry is expired, not a wrong-passphrase answer', async () => {
  const s = setup();
  const { body: { id } } = await create(s, { passSalt: SALT, passAuth: AUTH, ttl: 900 });
  const r = await revealPass(s, id, WRONG, { now: NOW + 900 * 1000 });
  assert.deepEqual([r.status, r.body], [410, { error: 'expired' }]);
  assert.deepEqual(rows(s, 'SELECT status, pass_fails, pass_hash FROM links'), [{ status: 'expired', pass_fails: 0, pass_hash: null }]);
});

// ---- old request shapes (the 0.3.1 page during deploy) ----

test('old shapes still work: public create, staff create without options, reveal with no body or a non-JSON body', async () => {
  const s = setup();
  const a = (await anon(s)).body.id;
  const b = (await create(s, { label: 'Laptop' })).body.id;
  const c = (await create(s)).body.id;
  const d = (await create(s)).body.id;
  assert.deepEqual(rows(s, 'SELECT DISTINCT max_views, pass_hash, note_ct FROM links'), [{ max_views: 1, pass_hash: null, note_ct: null }]);
  assert.equal((await call(s, 'POST', '/links/' + a + '/reveal')).status, 200);
  assert.equal((await call(s, 'POST', '/links/' + b + '/reveal', { rawBody: 'whatever', type: 'text/plain' })).status, 200);
  assert.equal((await call(s, 'POST', '/links/' + c + '/reveal', { rawBody: '', type: 'application/json' })).status, 200);
  const bad = await call(s, 'POST', '/links/' + d + '/reveal', { rawBody: '{', type: 'application/json' });
  assert.deepEqual([bad.status, bad.body], [400, { error: 'bad_json' }]);
  assert.equal(rows(s, 'SELECT * FROM secrets WHERE id = ?', d).length, 1, 'a refused body burns nothing');
  assert.equal((await reveal(s, d, { body: {} })).status, 200);
});

// ---- cleanup ----

test('cleanup: an expiring link loses its message and passphrase hash; locked rows are tombstones kept 365 days', async () => {
  const s = setup();
  const exp = (await create(s, { ttl: 900, note: NOTE, passSalt: SALT, passAuth: AUTH })).body.id;
  const locked = (await create(s, { ttl: 900, passSalt: SALT, passAuth: AUTH })).body.id;
  for (let i = 0; i < 5; i++) await revealPass(s, locked, WRONG);
  await cleanup(s.env, NOW + 3600 * 1000);
  assert.deepEqual(rows(s, 'SELECT status, note_ct, note_iv, pass_hash, pass_salt FROM links WHERE id = ?', exp),
    [{ status: 'expired', note_ct: null, note_iv: null, pass_hash: null, pass_salt: SALT }]);
  const end = NOW + 900 * 1000;
  await cleanup(s.env, end + OWNED_KEEP_MS);
  assert.equal(rows(s, 'SELECT * FROM links WHERE id = ?', locked).length, 1, 'kept at exactly 365 days');
  const out = await cleanup(s.env, end + OWNED_KEEP_MS + 1);
  assert.equal(out.purgedOwned, 2);
  assert.equal(rows(s, 'SELECT * FROM links').length, 0);
});

test('cleanup clears a message or passphrase hash left on an ended row (for example by a 0.2.0 worker)', async () => {
  const s = setup();
  const id = (await create(s, { note: NOTE, passSalt: SALT, passAuth: AUTH })).body.id;
  s.env.DB.db.prepare('UPDATE links SET status = \'viewed\' WHERE id = ?').run(id);
  await cleanup(s.env, NOW);
  assert.deepEqual(rows(s, 'SELECT note_ct, note_iv, pass_hash FROM links'), [{ note_ct: null, note_iv: null, pass_hash: null }]);
});

// ---- migration ----

test('migration 0003 on a 0002 database keeps every row, counts viewed links as one view, allows locked', async () => {
  const db = new FakeD1([M1, M2]);
  const ins = db.db.prepare('INSERT INTO links (id, status, created_at, expires_at, viewed_at, owner_uid, owner_email, label, viewer_ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  ins.run('a'.repeat(22), 'active', NOW, NOW + 900000, null, 'tech', 'tech@umbrellaautomation.com', 'Router', null);
  ins.run('b'.repeat(22), 'viewed', NOW - 5, NOW + 900000, NOW - 1, 'tech', 'tech@umbrellaautomation.com', null, VIEWER_IP);
  ins.run('c'.repeat(22), 'expired', NOW - 9, NOW - 2, null, null, null, null, null);
  ins.run('d'.repeat(22), 'deleted', NOW - 9, NOW + 900000, null, 'tech', 'tech@umbrellaautomation.com', 'Old', null);
  ins.run('e'.repeat(22), 'viewed', NOW - 9, NOW + 900000, NOW - 3, null, null, null, null);
  db.db.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?, ?, ?)').run('a'.repeat(22), CT, IV);
  db.db.prepare('INSERT INTO audit (ts, event, ip, link_id) VALUES (?, \'link_viewed\', ?, ?)').run(NOW - 1, VIEWER_IP, 'b'.repeat(22));
  const before = db.rows('SELECT * FROM links ORDER BY id');
  const auditBefore = db.rows('SELECT * FROM audit');
  db.migrate(M3);
  const after = db.rows('SELECT * FROM links ORDER BY id');
  assert.deepEqual(after, before.map(r => Object.assign({}, r, { max_views: 1, views: r.status === 'viewed' ? 1 : 0,
    note_ct: null, note_iv: null, pass_salt: null, pass_hash: null, pass_fails: 0 })));
  assert.deepEqual(db.rows('SELECT * FROM secrets'), [{ id: 'a'.repeat(22), ciphertext: CT, iv: IV }]);
  assert.deepEqual(db.rows('SELECT * FROM audit'), auditBefore);
  const idx = db.rows('SELECT name FROM sqlite_master WHERE type = \'index\' AND sql IS NOT NULL ORDER BY name').map(r => r.name);
  assert.deepEqual(idx, ['audit_link', 'audit_ts', 'links_expires_at', 'links_owner_created']);
  db.db.prepare('UPDATE links SET status = \'locked\' WHERE id = ?').run('c'.repeat(22));
  assert.throws(() => db.db.prepare('UPDATE links SET status = \'gone\' WHERE id = ?').run('c'.repeat(22)));
  assert.throws(() => db.db.prepare('UPDATE links SET max_views = 11 WHERE id = ?').run('c'.repeat(22)));
  assert.throws(() => db.db.prepare('UPDATE links SET max_views = 0 WHERE id = ?').run('c'.repeat(22)));
  // the 0002-era open link still reveals once, logs one view, and lists with the new fields
  const s = setup({}, db);
  const r = await reveal(s, 'a'.repeat(22));
  assert.deepEqual([r.status, r.body], [200, { ciphertext: CT, iv: IV, viewsLeft: 0 }]);
  assert.equal(db.rows('SELECT * FROM audit WHERE link_id = ? AND event = \'link_viewed\'', 'a'.repeat(22)).length, 1);
  const mine = await call(s, 'GET', '/my/links', { who: 'tech' });
  assert.deepEqual(mine.body.links.map(l => [l.id[0], l.status, l.views, l.maxViews]), [['a', 'viewed', 1, 1], ['b', 'viewed', 1, 1], ['d', 'deleted', 0, 1]]);
});
