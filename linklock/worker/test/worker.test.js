import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import worker, { handle, cleanup, VERSION, TTLS, MAX_BODY, TOMBSTONE_MS } from '../src/index.js';
import { FakeD1 } from './fake-d1.js';

// In-memory database loaded from the real migrations, in order. Nothing touches the network.
const MIGRATION_1 = fileURLToPath(new URL('../migrations/0001_init.sql', import.meta.url));
const MIGRATION_2 = fileURLToPath(new URL('../migrations/0002_staff.sql', import.meta.url));
const MIGRATION_3 = fileURLToPath(new URL('../migrations/0003_options.sql', import.meta.url));
const MIGRATION = [MIGRATION_1, MIGRATION_2, MIGRATION_3];
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const BASE = 'https://linklock-worker.umbrelladev.workers.dev';
const NOW = Date.UTC(2026, 11, 18, 15, 0, 0);
const CT = 'QUJDREVGR0hJSktMTU5PUA';
const IV = 'aXYtYnl0ZXMtMTI';

const freshEnv = (extra = {}) => Object.assign({ DB: new FakeD1(MIGRATION) }, extra);

function req(method, path, { origin = ORIGIN, body, type = 'application/json', headers = {} } = {}) {
  const h = Object.assign({}, headers);
  if (origin) h.Origin = origin;
  if (body !== undefined && type) h['Content-Type'] = type;
  return new Request(BASE + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
}
async function call(env, r, now = NOW) {
  const res = await handle(r, env, now);
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}
async function create(env, body = { ciphertext: CT, iv: IV, ttl: 3600 }, now = NOW) {
  return call(env, req('POST', '/links', { body }), now);
}
const reveal = (env, id, now = NOW, opts = {}) => call(env, req('POST', '/links/' + id + '/reveal', opts), now);

// ---- health, routing, methods ----

test('health answers any origin with the version and no-store', async () => {
  const env = freshEnv();
  const r = await call(env, req('GET', '/health', { origin: 'https://evil.example' }));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, version: VERSION });
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
});

test('health refuses POST with 405', async () => {
  const r = await call(freshEnv(), req('POST', '/health', { body: {} }));
  assert.equal(r.status, 405);
});

test('unknown path is 404', async () => {
  const r = await call(freshEnv(), req('GET', '/nope'));
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: 'not_found' });
});

test('wrong methods are 405 on both routes', async () => {
  const env = freshEnv();
  for (const m of ['GET', 'PUT', 'DELETE']) {
    assert.equal((await call(env, req(m, '/links'))).status, 405, m + ' /links');
    assert.equal((await call(env, req(m, '/links/' + 'a'.repeat(22) + '/reveal'))).status, 405, m + ' reveal');
  }
});

test('every answer carries Cache-Control: no-store', async () => {
  const env = freshEnv();
  const c = await create(env);
  for (const r of [c, await reveal(env, c.body.id), await reveal(env, c.body.id), await call(env, req('GET', '/x'))]) {
    assert.equal(r.headers.get('Cache-Control'), 'no-store');
  }
});

// ---- CORS ----

test('CORS: production origin and localhost on any port are allowed', async () => {
  const env = freshEnv();
  for (const o of [ORIGIN, 'http://localhost:5173', 'http://127.0.0.1:3400']) {
    const pre = await handle(req('OPTIONS', '/links', { origin: o }), env, NOW);
    assert.equal(pre.status, 204, o);
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), o);
    assert.match(pre.headers.get('Access-Control-Allow-Methods'), /POST/);
    assert.match(pre.headers.get('Access-Control-Allow-Headers'), /Content-Type/);
    const r = await call(env, req('POST', '/links', { origin: o, body: { ciphertext: CT, iv: IV, ttl: 900 } }));
    assert.equal(r.status, 201, o);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), o);
  }
});

test('CORS: other origins, https localhost and no origin are refused, never *', async () => {
  const env = freshEnv();
  const bad = ['https://evil.example', 'https://devriz.umbrellaautomation.com.evil.example', 'http://devriz.umbrellaautomation.com',
    'https://localhost:5173', 'http://localhost', 'http://localhost.evil.example:80', 'null'];
  for (const o of bad) {
    const pre = await handle(req('OPTIONS', '/links', { origin: o }), env, NOW);
    assert.equal(pre.status, 403, o);
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), null, o);
    const r = await call(env, req('POST', '/links', { origin: o, body: { ciphertext: CT, iv: IV, ttl: 900 } }));
    assert.equal(r.status, 403, o);
  }
  const none = await call(env, req('POST', '/links', { origin: null, body: { ciphertext: CT, iv: IV, ttl: 900 } }));
  assert.equal(none.status, 403);
  assert.equal(env.DB.rows('SELECT * FROM links').length, 0);
});

// ---- create validation ----

test('create: returns 201 with a 22-char id and the expiry the server chose', async () => {
  const env = freshEnv();
  const r = await create(env, { ciphertext: CT, iv: IV, ttl: 86400 });
  assert.equal(r.status, 201);
  assert.match(r.body.id, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(r.body.expiresAt, NOW + 86400 * 1000);
  const [link] = env.DB.rows('SELECT * FROM links');
  // 0.2.0: the staff columns exist but stay empty for a link made without sign-in.
  // 0.3.0: so do the options; a public link is always one view.
  assert.deepEqual(link, { id: r.body.id, status: 'active', created_at: NOW, expires_at: NOW + 86400000, viewed_at: null,
    owner_uid: null, owner_email: null, label: null, viewer_ip: null,
    max_views: 1, views: 0, note_ct: null, note_iv: null, pass_salt: null, pass_hash: null, pass_fails: 0 });
  assert.deepEqual(env.DB.rows('SELECT * FROM secrets'), [{ id: r.body.id, ciphertext: CT, iv: IV }]);
});

test('create: ids are different each time', async () => {
  const env = freshEnv();
  const ids = new Set();
  for (let i = 0; i < 50; i++) ids.add((await create(env)).body.id);
  assert.equal(ids.size, 50);
});

test('create: each allowed ttl works and matches the page choices', async () => {
  assert.deepEqual(TTLS, [900, 3600, 86400, 604800]);
  const env = freshEnv();
  for (const ttl of TTLS) assert.equal((await create(env, { ciphertext: CT, iv: IV, ttl })).status, 201, String(ttl));
});

test('create: bad ttl values are refused', async () => {
  const env = freshEnv();
  for (const ttl of [0, 60, 901, 604801, -900, '3600', null, 3600.5, undefined]) {
    const r = await create(env, { ciphertext: CT, iv: IV, ttl });
    assert.equal(r.status, 400, String(ttl));
    assert.deepEqual(r.body, { error: 'bad_ttl' });
  }
});

test('create: ciphertext must be a 1..9999 char base64url string', async () => {
  const env = freshEnv();
  for (const ciphertext of ['', 'a'.repeat(10000), 'abc=', 'ab+c', 'ab/c', 'ab c', 'ab.c', 123, null, undefined, ['a']]) {
    const r = await create(env, { ciphertext, iv: IV, ttl: 900 });
    assert.equal(r.status, 400, JSON.stringify(ciphertext));
    assert.deepEqual(r.body, { error: 'bad_ciphertext' });
  }
  assert.equal((await create(env, { ciphertext: 'a', iv: IV, ttl: 900 })).status, 201);
  assert.equal((await create(env, { ciphertext: 'A-_z'.repeat(2499) + 'abc', iv: IV, ttl: 900 })).status, 201);
});

test('create: iv must be a 1..63 char base64url string', async () => {
  const env = freshEnv();
  for (const iv of ['', 'a'.repeat(64), 'iv==', 'i+v', 42, null, undefined]) {
    const r = await create(env, { ciphertext: CT, iv, ttl: 900 });
    assert.equal(r.status, 400, JSON.stringify(iv));
    assert.deepEqual(r.body, { error: 'bad_iv' });
  }
  assert.equal((await create(env, { ciphertext: CT, iv: 'a'.repeat(63), ttl: 900 })).status, 201);
});

test('create: wrong content type is 415', async () => {
  const env = freshEnv();
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'application/jsonx', null]) {
    const r = await call(env, req('POST', '/links', { body: JSON.stringify({ ciphertext: CT, iv: IV, ttl: 900 }), type }));
    assert.equal(r.status, 415, String(type));
  }
  const ok = await call(env, req('POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 }, type: 'application/json; charset=utf-8' }));
  assert.equal(ok.status, 201);
});

test('create: bodies over 16 KB are 413, by header or by actual size', async () => {
  const env = freshEnv();
  const big = JSON.stringify({ ciphertext: CT, iv: IV, ttl: 900, pad: 'x'.repeat(MAX_BODY) });
  const r = await call(env, req('POST', '/links', { body: big }));
  assert.equal(r.status, 413);
  const lied = await call(env, req('POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 }, headers: { 'Content-Length': String(MAX_BODY + 1) } }));
  assert.equal(lied.status, 413);
  assert.equal(env.DB.rows('SELECT * FROM links').length, 0);
});

test('create: malformed JSON and non-object bodies are 400', async () => {
  const env = freshEnv();
  for (const body of ['{', 'null', '[]', '"x"', '12']) {
    const r = await call(env, req('POST', '/links', { body }));
    assert.equal(r.status, 400, body);
    assert.deepEqual(r.body, { error: 'bad_json' });
  }
});

// ---- reveal ----

test('create then reveal returns the same ciphertext and iv, and marks the link viewed', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env);
  const r = await reveal(env, id, NOW + 5000);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ciphertext: CT, iv: IV, viewsLeft: 0 });
  assert.deepEqual(env.DB.rows('SELECT * FROM secrets'), []);
  const [link] = env.DB.rows('SELECT status, viewed_at FROM links');
  assert.deepEqual(link, { status: 'viewed', viewed_at: NOW + 5000 });
});

test('reveal needs no body and no content type', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env);
  const r = await call(env, new Request(BASE + '/links/' + id + '/reveal', { method: 'POST', headers: { Origin: ORIGIN } }));
  assert.equal(r.status, 200);
});

test('second reveal is 410 viewed', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env);
  assert.equal((await reveal(env, id)).status, 200);
  const again = await reveal(env, id);
  assert.equal(again.status, 410);
  assert.deepEqual(again.body, { error: 'viewed' });
});

test('two reveals fired together give exactly one 200', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env);
  const results = await Promise.all(Array.from({ length: 8 }, () => reveal(env, id)));
  const ok = results.filter(r => r.status === 200);
  assert.equal(ok.length, 1);
  assert.deepEqual(ok[0].body, { ciphertext: CT, iv: IV, viewsLeft: 0 });
  for (const r of results.filter(r => r.status !== 200)) assert.deepEqual([r.status, r.body], [410, { error: 'viewed' }]);
});

test('the burn statement itself hands the row out only once', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env);
  const sql = 'DELETE FROM secrets WHERE id = ?1 AND EXISTS (SELECT 1 FROM links WHERE id = ?1 AND status = \'active\' AND expires_at > ?2) RETURNING ciphertext, iv';
  const a = await env.DB.prepare(sql).bind(id, NOW).all();
  const b = await env.DB.prepare(sql).bind(id, NOW).all();
  assert.equal(a.results.length, 1);
  assert.equal(b.results.length, 0);
});

test('expired link is 410 expired, its secret is gone, and it stays expired', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env, { ciphertext: CT, iv: IV, ttl: 900 });
  const at = NOW + 900 * 1000; // exactly at expiry counts as expired
  const r = await reveal(env, id, at);
  assert.equal(r.status, 410);
  assert.deepEqual(r.body, { error: 'expired' });
  assert.deepEqual(env.DB.rows('SELECT * FROM secrets'), []);
  assert.equal(env.DB.rows('SELECT status FROM links')[0].status, 'expired');
  const again = await reveal(env, id, at + 1);
  assert.deepEqual([again.status, again.body], [410, { error: 'expired' }]);
});

test('a link one millisecond before expiry still reveals', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env, { ciphertext: CT, iv: IV, ttl: 900 });
  assert.equal((await reveal(env, id, NOW + 900 * 1000 - 1)).status, 200);
});

test('a viewed link stays "viewed" after its expiry passes', async () => {
  const env = freshEnv();
  const { body: { id } } = await create(env, { ciphertext: CT, iv: IV, ttl: 900 });
  await reveal(env, id);
  const r = await reveal(env, id, NOW + 2 * 900 * 1000);
  assert.deepEqual([r.status, r.body], [410, { error: 'viewed' }]);
});

test('unknown or malformed id is 404', async () => {
  const env = freshEnv();
  for (const id of ['A'.repeat(22), 'short', 'a'.repeat(23), 'abc%20def' + 'x'.repeat(13)]) {
    const r = await reveal(env, id);
    assert.equal(r.status, 404, id);
    assert.deepEqual(r.body, { error: 'not_found' });
  }
});

// ---- scheduled cleanup ----

test('cleanup expires overdue active links and deletes their secrets, leaving live ones alone', async () => {
  const env = freshEnv();
  const short = (await create(env, { ciphertext: CT, iv: IV, ttl: 900 })).body.id;
  const long = (await create(env, { ciphertext: CT, iv: IV, ttl: 604800 })).body.id;
  const out = await cleanup(env, NOW + 3600 * 1000);
  assert.equal(out.expired, 1);
  const status = Object.fromEntries(env.DB.rows('SELECT id, status FROM links').map(r => [r.id, r.status]));
  assert.deepEqual(status, { [short]: 'expired', [long]: 'active' });
  assert.deepEqual(env.DB.rows('SELECT id FROM secrets'), [{ id: long }]);
  assert.deepEqual((await reveal(env, short, NOW + 3600 * 1000)).body, { error: 'expired' });
  assert.equal((await reveal(env, long, NOW + 3600 * 1000)).status, 200);
});

test('cleanup purges tombstones more than 30 days past expiry, not before', async () => {
  const env = freshEnv();
  const viewed = (await create(env, { ciphertext: CT, iv: IV, ttl: 900 })).body.id;
  await reveal(env, viewed);
  const expired = (await create(env, { ciphertext: CT, iv: IV, ttl: 900 })).body.id;
  const exp = NOW + 900 * 1000;
  await cleanup(env, exp + TOMBSTONE_MS);
  assert.equal(env.DB.rows('SELECT * FROM links').length, 2, 'kept at exactly 30 days');
  const out = await cleanup(env, exp + TOMBSTONE_MS + 1);
  assert.equal(out.purged, 2);
  assert.equal(env.DB.rows('SELECT * FROM links').length, 0);
  assert.deepEqual((await reveal(env, expired, exp + TOMBSTONE_MS + 2)).body, { error: 'not_found' });
});

test('cleanup removes stray secrets with no active link', async () => {
  const env = freshEnv();
  env.DB.db.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?, ?, ?)').run('orphan', CT, IV);
  await cleanup(env, NOW);
  assert.deepEqual(env.DB.rows('SELECT * FROM secrets'), []);
});

test('the scheduled handler runs cleanup through waitUntil', async () => {
  const env = freshEnv();
  const id = (await create(env, { ciphertext: CT, iv: IV, ttl: 900 }, Date.now() - 3600 * 1000)).body.id;
  const waits = [];
  worker.scheduled({}, env, { waitUntil: p => waits.push(p) });
  assert.equal(waits.length, 1);
  await waits[0];
  assert.equal(env.DB.rows('SELECT status FROM links WHERE id = ?', id)[0].status, 'expired');
});

// ---- rate limiting ----

function fakeLimiter(limit) {
  const seen = new Map();
  const keys = [];
  return { keys, async limit({ key }) { keys.push(key); const n = (seen.get(key) || 0) + 1; seen.set(key, n); return { success: n <= limit }; } };
}

test('rate limit: creates over the cap get 429, keyed by CF-Connecting-IP', async () => {
  const CREATE_LIMITER = fakeLimiter(2);
  const env = freshEnv({ CREATE_LIMITER });
  const send = ip => call(env, req('POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 }, headers: { 'CF-Connecting-IP': ip } }));
  assert.equal((await send('203.0.113.5')).status, 201);
  assert.equal((await send('203.0.113.5')).status, 201);
  const third = await send('203.0.113.5');
  assert.deepEqual([third.status, third.body], [429, { error: 'rate_limited' }]);
  assert.equal((await send('203.0.113.6')).status, 201);
  assert.deepEqual(CREATE_LIMITER.keys, ['203.0.113.5', '203.0.113.5', '203.0.113.5', '203.0.113.6']);
  assert.equal(env.DB.rows('SELECT * FROM links').length, 3);
});

test('rate limit: a blocked reveal does not burn the link', async () => {
  const REVEAL_LIMITER = fakeLimiter(0);
  const env = freshEnv({ REVEAL_LIMITER });
  const { body: { id } } = await create(env);
  const r = await reveal(env, id, NOW, { headers: { 'CF-Connecting-IP': '203.0.113.9' } });
  assert.equal(r.status, 429);
  assert.equal(env.DB.rows('SELECT * FROM secrets').length, 1);
  delete env.REVEAL_LIMITER;
  assert.equal((await reveal(env, id)).status, 200);
});

test('rate limit: a limiter error lets the request through', async () => {
  const env = freshEnv({ CREATE_LIMITER: { limit: async () => { throw new Error('down'); } } });
  const r = await call(env, req('POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 }, headers: { 'CF-Connecting-IP': '203.0.113.1' } }));
  assert.equal(r.status, 201);
});

test('nothing about the visitor is stored', async () => {
  const env = freshEnv();
  const { body: { id } } = await call(env, req('POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 }, headers: { 'CF-Connecting-IP': '198.51.100.77', 'User-Agent': 'UA-MARKER' } }));
  await reveal(env, id, NOW, { headers: { 'CF-Connecting-IP': '198.51.100.78', 'User-Agent': 'UA-MARKER' } });
  const dump = JSON.stringify([env.DB.rows('SELECT * FROM links'), env.DB.rows('SELECT * FROM secrets'), env.DB.rows('SELECT * FROM audit')]);
  assert.equal(env.DB.rows('SELECT * FROM audit').length, 0);
  assert.ok(!dump.includes('198.51.100') && !dump.includes('UA-MARKER'));
});

// ---- round trip the way the page does it ----

const b64url = bytes => Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => new Uint8Array(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'));

test('round trip: AES-GCM encrypt like the page, create, reveal, decrypt', async () => {
  const env = freshEnv();
  const secret = 'P@ss w0rd with unicode: caf\u00e9 \u2713\nsecond line';
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(secret));
  const keyB64 = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', key)));

  const made = await create(env, { ciphertext: b64url(new Uint8Array(ct)), iv: b64url(iv), ttl: 86400 });
  assert.equal(made.status, 201);
  const link = 'https://devriz.umbrellaautomation.com/linklock/#w.' + made.body.id + '.' + keyB64;
  const parts = new URL(link).hash.slice(1).split('.');
  assert.equal(parts.length, 3);
  assert.equal(parts[0], 'w');

  const got = await reveal(env, parts[1]);
  assert.equal(got.status, 200);
  const k = await crypto.subtle.importKey('raw', unb64url(parts[2]), { name: 'AES-GCM' }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64url(got.body.iv) }, k, unb64url(got.body.ciphertext));
  assert.equal(new TextDecoder().decode(pt), secret);
  assert.equal((await reveal(env, parts[1])).status, 410);
});

async function encryptedLength(text) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { ciphertext: b64url(new Uint8Array(ct)), iv: b64url(iv) };
}

test('a 4000-character plain-text secret (the page maximum) fits the limits', async () => {
  const env = freshEnv();
  const { ciphertext, iv } = await encryptedLength('x'.repeat(4000));
  assert.ok(ciphertext.length <= 9999, String(ciphertext.length));
  assert.equal((await create(env, { ciphertext, iv, ttl: 900 })).status, 201);
});

test('a 4000-character secret of multi-byte characters is too big and is refused', async () => {
  // The page checks the ciphertext length before sending, so it shows its own message.
  const env = freshEnv();
  const { ciphertext, iv } = await encryptedLength('\u2713'.repeat(4000));
  assert.ok(ciphertext.length > 9999);
  assert.deepEqual((await create(env, { ciphertext, iv, ttl: 900 })).body, { error: 'bad_ciphertext' });
});
