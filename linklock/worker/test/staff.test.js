import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { handle, cleanup, cleanLabel, VERSION, TOMBSTONE_MS, OWNED_KEEP_MS, AUDIT_KEEP_MS } from '../src/index.js';
import { linklockOpen, staleSignIn, rosterRole } from '../src/auth.js';
import { serviceAccountAssertion, parseServiceAccount, decodeFields } from '../src/firestore.js';
import { FakeD1 } from './fake-d1.js';

// Made-up signing key, made-up people, an in-memory database. Nothing touches the network.
const M1 = fileURLToPath(new URL('../migrations/0001_init.sql', import.meta.url));
const M2 = fileURLToPath(new URL('../migrations/0002_staff.sql', import.meta.url));
const M3 = fileURLToPath(new URL('../migrations/0003_options.sql', import.meta.url));
const M4 = fileURLToPath(new URL('../migrations/0004_templates.sql', import.meta.url));
const PROJECT = 'watchtower-6fbe1';
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const BASE = 'https://linklock-worker.umbrelladev.workers.dev';
const NOW = Date.UTC(2026, 11, 18, 15, 0, 0);
const nowS = Math.floor(NOW / 1000);
const CT = 'QUJDREVGR0hJSktMTU5PUA';
const IV = 'aXYtYnl0ZXMtMTI';
const STAFF_IP = '203.0.113.10';
const VIEWER_IP = '198.51.100.20';

const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const KEYS = [Object.assign(await crypto.subtle.exportKey('jwk', publicKey), { kid: 'k1', alg: 'RS256' })];
const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
async function token(sub, claims = {}, header = {}) {
  const h = enc(Object.assign({ alg: 'RS256', kid: 'k1', typ: 'JWT' }, header));
  const b = enc(Object.assign({ aud: PROJECT, iss: 'https://securetoken.google.com/' + PROJECT, sub, iat: nowS - 100, exp: nowS + 3000, auth_time: nowS - 100,
    email: sub + '@umbrellaautomation.com', email_verified: true }, claims));
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(h + '.' + b));
  return h + '.' + b + '.' + b64url(new Uint8Array(s));
}

// The roster and the Onboarding default, as Firestore would hand them back.
function world(gate = null) {
  const docs = new Map(Object.entries({
    'loadout_users/boss': { role: 'admin' },
    'loadout_users/tech': { role: 'tech', apps: { linklock: true } },
    'loadout_users/tech2': { role: 'tech', apps: { linklock: true } },
    'loadout_users/off': { role: 'tech', apps: { linklock: false } },
    'loadout_users/nodefault': { role: 'tech' },
    'loadout_users/paused': { role: 'tech', active: false, apps: { linklock: true } },
    'loadout_users/pausedadmin': { role: 'admin', active: false },
    'loadout_users/kicked': { role: 'tech', apps: { linklock: true }, signOutAt: new Date(NOW - 10_000) },
    'loadout_users/crmonly': { role: 'tech', apps: { crm: true } },
  }));
  if (gate) docs.set('loadout_settings/gate', gate);
  const reads = [];
  return { docs, reads, read: async p => { reads.push(p); return docs.has(p) ? structuredClone(docs.get(p)) : null; } };
}

function setup({ gate = null, extra = {} } = {}) {
  const w = world(gate);
  const env = Object.assign({ DB: new FakeD1([M1, M2, M3, M4]), FIREBASE_PROJECT_ID: PROJECT }, extra);
  const deps = { keys: KEYS, read: w.read, fetch: () => { throw new Error('no network'); } };
  return { env, w, deps };
}

async function call(s, method, path, { who, claims, auth, body, ip, origin = ORIGIN, now = NOW } = {}) {
  const headers = { Origin: origin };
  if (ip) headers['CF-Connecting-IP'] = ip;
  if (who) headers.Authorization = 'Bearer ' + await token(who, claims);
  if (auth !== undefined) headers.Authorization = auth;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await handle(new Request(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), s.env, now, s.deps);
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : null };
}
const create = (s, who, extra = {}, opts = {}) => call(s, 'POST', '/links', Object.assign({ who, ip: STAFF_IP, body: Object.assign({ ciphertext: CT, iv: IV, ttl: 3600 }, extra) }, opts));
const reveal = (s, id, opts = {}) => call(s, 'POST', '/links/' + id + '/reveal', Object.assign({ ip: VIEWER_IP }, opts));
const del = (s, who, id, opts = {}) => call(s, 'DELETE', '/links/' + id, Object.assign({ who, ip: STAFF_IP }, opts));
const mine = (s, who, opts = {}) => call(s, 'GET', '/my/links', Object.assign({ who }, opts));
const rows = (s, sql, ...p) => s.env.DB.rows(sql, ...p);

// ---- version, CORS ----

test('version is 0.5.0', async () => {
  assert.equal(VERSION, '0.5.0');
  const r = await call(setup(), 'GET', '/health');
  assert.deepEqual(r.body, { ok: true, version: '0.5.0' });
});

test('CORS preflight allows Authorization and DELETE on every staff route', async () => {
  const s = setup();
  for (const p of ['/links', '/links/' + 'a'.repeat(22), '/links/' + 'a'.repeat(22) + '/reveal', '/my/links', '/me/session']) {
    const r = await call(s, 'OPTIONS', p);
    assert.equal(r.status, 204, p);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    const methods = r.headers.get('Access-Control-Allow-Methods').split(/,\s*/);
    for (const m of ['GET', 'POST', 'DELETE', 'OPTIONS']) assert.ok(methods.includes(m), p + ' ' + m);
    assert.match(r.headers.get('Access-Control-Allow-Headers'), /\bAuthorization\b/);
    assert.match(r.headers.get('Access-Control-Allow-Headers'), /\bContent-Type\b/);
  }
  const bad = await call(s, 'OPTIONS', '/my/links', { origin: 'https://evil.example' });
  assert.equal(bad.status, 403);
});

test('wrong methods on the new routes are 405, and staff routes refuse other origins', async () => {
  const s = setup();
  assert.equal((await call(s, 'POST', '/my/links', { who: 'tech' })).status, 405);
  assert.equal((await call(s, 'GET', '/me/session', { who: 'tech' })).status, 405);
  assert.equal((await call(s, 'POST', '/links/' + 'a'.repeat(22), { who: 'tech' })).status, 405);
  assert.equal((await call(s, 'GET', '/my/links', { who: 'tech', origin: 'https://evil.example' })).status, 403);
  assert.equal(s.w.reads.length, 0, 'no roster read for a refused origin or method');
});

// ---- anonymous stays anonymous ----

test('anonymous create stores no owner, label, IP or audit row, and ignores a label key', async () => {
  const s = setup();
  const r = await call(s, 'POST', '/links', { ip: STAFF_IP, body: { ciphertext: CT, iv: IV, ttl: 900, label: 'should be ignored', owner: 'x' } });
  assert.equal(r.status, 201);
  const [link] = rows(s, 'SELECT owner_uid, owner_email, label, viewer_ip FROM links');
  assert.deepEqual(link, { owner_uid: null, owner_email: null, label: null, viewer_ip: null });
  assert.equal(rows(s, 'SELECT * FROM audit').length, 0);
  assert.equal(s.w.reads.length, 0, 'no roster read without a token');
});

test('reveal of an anonymous link writes no IP and no audit row', async () => {
  const s = setup();
  const { body: { id } } = await call(s, 'POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 } });
  const r = await reveal(s, id);
  assert.equal(r.status, 200);
  assert.deepEqual(rows(s, 'SELECT status, viewer_ip FROM links'), [{ status: 'viewed', viewer_ip: null }]);
  assert.equal(rows(s, 'SELECT * FROM audit').length, 0);
  assert.ok(!JSON.stringify(rows(s, 'SELECT * FROM links')).includes(VIEWER_IP));
});

// ---- staff create ----

test('staff create stores owner, email, label and a link_created audit row with the staff IP', async () => {
  const s = setup();
  const r = await create(s, 'tech', { label: 'Front desk Wi-Fi' });
  assert.equal(r.status, 201);
  assert.match(r.body.id, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(r.body.expiresAt, NOW + 3600 * 1000);
  const [link] = rows(s, 'SELECT * FROM links');
  assert.deepEqual(link, { id: r.body.id, status: 'active', created_at: NOW, expires_at: NOW + 3600000, viewed_at: null,
    owner_uid: 'tech', owner_email: 'tech@umbrellaautomation.com', label: 'Front desk Wi-Fi', viewer_ip: null,
    max_views: 1, views: 0, note_ct: null, note_iv: null, pass_salt: null, pass_hash: null, pass_fails: 0 });
  assert.deepEqual(rows(s, 'SELECT ts, event, user_uid, user_email, ip, link_id FROM audit'),
    [{ ts: NOW, event: 'link_created', user_uid: 'tech', user_email: 'tech@umbrellaautomation.com', ip: STAFF_IP, link_id: r.body.id }]);
  assert.deepEqual(rows(s, 'SELECT * FROM secrets'), [{ id: r.body.id, ciphertext: CT, iv: IV }]);
});

test('staff create still validates the body like the public route', async () => {
  const s = setup();
  assert.deepEqual((await create(s, 'tech', { ttl: 60 })).body, { error: 'bad_ttl' });
  assert.deepEqual((await create(s, 'tech', { ciphertext: 'a+b' })).body, { error: 'bad_ciphertext' });
  assert.equal(rows(s, 'SELECT * FROM links').length + rows(s, 'SELECT * FROM audit').length, 0);
});

test('label: trimmed, control and direction characters removed, empty is null, over 80 refused, non-string refused', async () => {
  assert.equal(cleanLabel(undefined), null);
  assert.equal(cleanLabel(null), null);
  assert.equal(cleanLabel(''), null);
  assert.equal(cleanLabel('   \t\n '), null);
  assert.equal(cleanLabel('  Printer\tadmin\r\nlogin  '), 'Printer admin login');
  assert.equal(cleanLabel('a\u0000b\u007Fc\u0085d'), 'a b c d');
  assert.equal(cleanLabel('safe\u202Etxt.exe'), 'safe txt.exe');
  assert.equal(cleanLabel('x'.repeat(80)), 'x'.repeat(80));
  assert.equal(cleanLabel('  ' + 'x'.repeat(80) + '  '), 'x'.repeat(80));
  assert.equal(cleanLabel('x'.repeat(81)), undefined);
  assert.equal(cleanLabel(42), undefined);
  assert.equal(cleanLabel(['a']), undefined);

  const s = setup();
  assert.equal((await create(s, 'tech', { label: '  \u0007Router\u0007  ' })).status, 201);
  assert.equal((await create(s, 'tech', { label: '   ' })).status, 201);
  assert.equal((await create(s, 'tech')).status, 201);
  assert.deepEqual(rows(s, 'SELECT label FROM links ORDER BY label').map(r => r.label), [null, null, 'Router']);
  for (const label of ['y'.repeat(81), 5, { a: 1 }, true]) {
    const r = await create(s, 'tech', { label });
    assert.deepEqual([r.status, r.body], [400, { error: 'bad_label' }], JSON.stringify(label));
  }
  assert.equal(rows(s, 'SELECT * FROM links').length, 3);
});

// ---- sign-in checks ----

test('a bad, expired, wrong-project or stale token is 401 and never falls back to anonymous', async () => {
  const s = setup();
  const good = await token('tech');
  const tampered = good.slice(0, -4) + (good.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA');
  const cases = [
    { auth: 'Bearer not-a-jwt' },
    { auth: 'Bearer ' + tampered },
    { auth: 'Basic ' + good },
    { auth: '' },
    { who: 'tech', claims: { exp: nowS - 120 } },
    { who: 'tech', claims: { iat: nowS + 600 } },
    { who: 'tech', claims: { aud: 'other-project' } },
    { who: 'tech', claims: { iss: 'https://securetoken.google.com/other-project' } },
    { who: 'tech', claims: { sub: '' } },
  ];
  for (const c of cases) {
    const r = await call(s, 'POST', '/links', Object.assign({ body: { ciphertext: CT, iv: IV, ttl: 900 } }, c));
    assert.deepEqual([r.status, r.body], [401, { error: 'unauthorized' }], JSON.stringify(c));
  }
  const wrongKid = await call(s, 'POST', '/links', { auth: 'Bearer ' + (await token('tech', {}, { kid: 'nope' })), body: { ciphertext: CT, iv: IV, ttl: 900 } });
  assert.equal(wrongKid.status, 401);
  const stale = await create(s, 'kicked');
  assert.deepEqual([stale.status, stale.body], [401, { error: 'stale' }]);
  const freshAfterKick = await create(s, 'kicked', {}, { claims: { auth_time: nowS - 5 } });
  assert.equal(freshAfterKick.status, 201, 'a sign-in after Sign out everywhere works');
  assert.equal(rows(s, 'SELECT * FROM links').length, 1);
  for (const p of [['GET', '/my/links'], ['POST', '/me/session'], ['DELETE', '/links/' + 'a'.repeat(22)]]) {
    assert.equal((await call(s, p[0], p[1])).status, 401, p.join(' ') + ' without a token');
    assert.equal((await call(s, p[0], p[1], { auth: 'Bearer junk' })).status, 401, p.join(' ') + ' junk token');
  }
});

test('wrong domain, unverified, no roster entry, paused, or switched off is 403', async () => {
  const s = setup();
  const cases = [
    ['tech', { email: 'tech@gmail.com' }],
    ['tech', { email: 'tech@umbrellaautomation.com.evil.example' }],
    ['tech', { email_verified: false }],
    ['tech', { email: undefined }],
    ['stranger', {}],
    ['paused', {}],
    ['pausedadmin', {}],
    ['off', {}],
    ['nodefault', {}],
    ['crmonly', {}],
  ];
  for (const [who, claims] of cases) {
    const r = await create(s, who, {}, { claims });
    assert.deepEqual([r.status, r.body], [403, { error: 'forbidden' }], who + ' ' + JSON.stringify(claims));
    assert.equal((await mine(s, who, { claims })).status, 403);
  }
  assert.equal(rows(s, 'SELECT * FROM links').length + rows(s, 'SELECT * FROM audit').length, 0);
});

test('the Onboarding default opens LinkLock for people without their own switch; their own switch wins', async () => {
  const on = setup({ gate: { linklock: true } });
  assert.equal((await create(on, 'nodefault')).status, 201, 'gate on, no own switch');
  assert.equal((await create(on, 'crmonly')).status, 201, 'gate on, own switch for another app only');
  assert.equal((await create(on, 'off')).status, 403, 'own switch off beats the gate');
  const offGate = setup({ gate: { linklock: false } });
  assert.equal((await create(offGate, 'tech')).status, 201, 'own switch on beats a gate that is off');
  assert.equal((await create(offGate, 'nodefault')).status, 403);
  const otherKeys = setup({ gate: { crm: true, backups: true } });
  assert.equal((await create(otherKeys, 'nodefault')).status, 403, 'a missing gate key is off');
});

test('an admin is always let in, even with their own switch off', async () => {
  const s = setup({ gate: { linklock: false } });
  s.w.docs.set('loadout_users/boss', { role: 'admin', apps: { linklock: false } });
  assert.equal((await create(s, 'boss')).status, 201);
  const r = await call(s, 'POST', '/me/session', { who: 'boss', ip: STAFF_IP });
  assert.deepEqual([r.status, r.body], [200, { email: 'boss@umbrellaautomation.com', role: 'admin', isAdmin: true }]);
});

test('access helpers mirror the page and the Access Portal', () => {
  assert.equal(rosterRole(null), null);
  assert.equal(rosterRole({}), 'tech');
  assert.equal(rosterRole({ active: false, role: 'admin' }), 'none');
  assert.equal(linklockOpen('admin', { apps: { linklock: false } }, null), true);
  assert.equal(linklockOpen('none', { apps: { linklock: true } }, { linklock: true }), false);
  assert.equal(linklockOpen('tech', {}, null), false);
  assert.equal(linklockOpen('tech', {}, { linklock: true }), true);
  assert.equal(linklockOpen('tech', { apps: { linklock: false } }, { linklock: true }), false);
  assert.equal(linklockOpen('tech', { apps: { linklock: 'yes' } }, { linklock: true }), false);
  assert.equal(staleSignIn({ signOutAt: new Date(NOW) }, { auth_time: nowS - 100 }), true);
  assert.equal(staleSignIn({ signOutAt: new Date(NOW - 500_000) }, { auth_time: nowS - 100 }), false);
  assert.equal(staleSignIn({}, { auth_time: nowS }), false);
});

test('Firestore unreachable is 502, a missing project id is 503, and neither creates anything', async () => {
  const s = setup();
  s.deps.read = async () => { throw new Error('down'); };
  assert.deepEqual((await create(s, 'tech')).body, { error: 'roster_unreachable' });
  const t = setup({ extra: { FIREBASE_PROJECT_ID: '' } });
  assert.deepEqual((await create(t, 'tech')).body, { error: 'not_configured' });
  const u = setup();
  delete u.deps.read;
  const r = await create(u, 'tech');
  assert.deepEqual([r.status, r.body], [503, { error: 'not_configured' }], 'no service account secret');
  assert.equal(rows(s, 'SELECT * FROM links').length + rows(t, 'SELECT * FROM links').length + rows(u, 'SELECT * FROM links').length, 0);
});

// ---- reveal of an owned link ----

test('reveal of an owned link stores the viewer IP and a link_viewed audit row with no user', async () => {
  const s = setup();
  const { body: { id } } = await create(s, 'tech', { label: 'Laptop' });
  const r = await reveal(s, id, { now: NOW + 5000 });
  assert.deepEqual([r.status, r.body], [200, { ciphertext: CT, iv: IV, viewsLeft: 0 }]);
  assert.deepEqual(rows(s, 'SELECT status, viewed_at, viewer_ip FROM links'), [{ status: 'viewed', viewed_at: NOW + 5000, viewer_ip: VIEWER_IP }]);
  assert.deepEqual(rows(s, 'SELECT ts, event, user_uid, user_email, ip, link_id FROM audit WHERE event = \'link_viewed\''),
    [{ ts: NOW + 5000, event: 'link_viewed', user_uid: null, user_email: null, ip: VIEWER_IP, link_id: id }]);
  assert.deepEqual(rows(s, 'SELECT * FROM secrets'), []);
  const again = await reveal(s, id, { now: NOW + 6000 });
  assert.deepEqual([again.status, again.body], [410, { error: 'viewed' }]);
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_viewed\'').length, 1);
});

test('simultaneous reveals of an owned link: exactly one 200 and exactly one link_viewed row', async () => {
  const s = setup();
  const { body: { id } } = await create(s, 'tech');
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => reveal(s, id, { ip: '198.51.100.' + (30 + i) })));
  const ok = results.filter(r => r.status === 200);
  assert.equal(ok.length, 1);
  for (const r of results.filter(r => r.status !== 200)) assert.deepEqual([r.status, r.body], [410, { error: 'viewed' }]);
  const viewed = rows(s, 'SELECT ip FROM audit WHERE event = \'link_viewed\'');
  assert.equal(viewed.length, 1);
  assert.equal(rows(s, 'SELECT viewer_ip FROM links')[0].viewer_ip, viewed[0].ip);
});

test('the view record and the burn are one transaction: if the audit write fails, the secret is not burned', async () => {
  const s = setup();
  const { body: { id } } = await create(s, 'tech');
  s.env.DB.db.exec('CREATE TRIGGER block_view BEFORE INSERT ON audit WHEN NEW.event = \'link_viewed\' BEGIN SELECT RAISE(ABORT, \'blocked\'); END');
  const r = await reveal(s, id);
  assert.equal(r.status, 500);
  assert.equal(rows(s, 'SELECT * FROM secrets').length, 1, 'secret still there');
  assert.deepEqual(rows(s, 'SELECT status, viewer_ip FROM links'), [{ status: 'active', viewer_ip: null }]);
  s.env.DB.db.exec('DROP TRIGGER block_view');
  assert.equal((await reveal(s, id)).status, 200);
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_viewed\'').length, 1);
});

test('reveal with no CF-Connecting-IP still works and stores a null IP', async () => {
  const s = setup();
  const { body: { id } } = await create(s, 'tech');
  const r = await call(s, 'POST', '/links/' + id + '/reveal');
  assert.equal(r.status, 200);
  assert.deepEqual(rows(s, 'SELECT ip FROM audit WHERE event = \'link_viewed\''), [{ ip: null }]);
});

// ---- my links ----

test('/my/links: only the caller\'s links, newest first, expiry computed, no IP or ciphertext', async () => {
  const s = setup();
  const a = (await create(s, 'tech', { label: 'First', ttl: 900 }, { now: NOW })).body.id;
  const b = (await create(s, 'tech', { label: 'Second', ttl: 86400 }, { now: NOW + 1000 })).body.id;
  const c = (await create(s, 'tech', { ttl: 86400 }, { now: NOW + 2000 })).body.id;
  await create(s, 'tech2', { label: 'Not yours' }, { now: NOW + 3000 });
  await call(s, 'POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 } });
  await reveal(s, b, { now: NOW + 5000 });
  await del(s, 'tech', c, { now: NOW + 6000 });
  const at = NOW + 900 * 1000; // link a has just expired; the cron has not run
  const r = await mine(s, 'tech', { now: at });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { links: [
    { id: c, label: null, status: 'deleted', createdAt: NOW + 2000, expiresAt: NOW + 2000 + 86400000, viewedAt: null, maxViews: 1, views: 0, hasNote: false, hasPass: false },
    { id: b, label: 'Second', status: 'viewed', createdAt: NOW + 1000, expiresAt: NOW + 1000 + 86400000, viewedAt: NOW + 5000, maxViews: 1, views: 1, hasNote: false, hasPass: false },
    { id: a, label: 'First', status: 'expired', createdAt: NOW, expiresAt: NOW + 900000, viewedAt: null, maxViews: 1, views: 0, hasNote: false, hasPass: false },
  ] });
  const text = JSON.stringify(r.body);
  assert.ok(!text.includes(VIEWER_IP) && !text.includes(STAFF_IP) && !text.includes(CT) && !text.includes('Not yours'));
  assert.equal(rows(s, 'SELECT status FROM links WHERE id = ?', a)[0].status, 'active', 'listing does not change the row');
});

test('/my/links gives an admin only their own links too, and an empty list for someone with none', async () => {
  const s = setup();
  await create(s, 'tech');
  const boss = await mine(s, 'boss');
  assert.deepEqual([boss.status, boss.body], [200, { links: [] }]);
});

test('/my/links caps at 500 rows', async () => {
  const s = setup();
  const stmt = s.env.DB.db.prepare('INSERT INTO links (id, status, created_at, expires_at, owner_uid, owner_email) VALUES (?, \'viewed\', ?, ?, \'tech\', \'tech@umbrellaautomation.com\')');
  for (let i = 0; i < 505; i++) stmt.run('id' + String(i).padStart(20, '0'), NOW - i, NOW + 1000);
  const r = await mine(s, 'tech');
  assert.equal(r.body.links.length, 500);
  assert.equal(r.body.links[0].createdAt, NOW);
});

// ---- delete ----

test('delete by the owner: secret gone, status deleted, audit row, and the link then reveals as 410 deleted', async () => {
  const s = setup();
  const { body: { id } } = await create(s, 'tech');
  const r = await del(s, 'tech', id, { now: NOW + 1000 });
  assert.deepEqual([r.status, r.body], [200, { ok: true, id, status: 'deleted' }]);
  assert.deepEqual(rows(s, 'SELECT * FROM secrets'), []);
  assert.equal(rows(s, 'SELECT status FROM links')[0].status, 'deleted');
  assert.deepEqual(rows(s, 'SELECT ts, event, user_uid, user_email, ip, link_id FROM audit WHERE event = \'link_deleted\''),
    [{ ts: NOW + 1000, event: 'link_deleted', user_uid: 'tech', user_email: 'tech@umbrellaautomation.com', ip: STAFF_IP, link_id: id }]);
  const rv = await reveal(s, id, { now: NOW + 2000 });
  assert.deepEqual([rv.status, rv.body], [410, { error: 'deleted' }]);
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_viewed\'').length, 0);
});

test('delete by an admin works on someone else\'s link; a stranger gets 404', async () => {
  const s = setup();
  const one = (await create(s, 'tech')).body.id;
  const stranger = await del(s, 'tech2', one);
  assert.deepEqual([stranger.status, stranger.body], [404, { error: 'not_found' }]);
  assert.equal(rows(s, 'SELECT status FROM links')[0].status, 'active');
  const r = await del(s, 'boss', one);
  assert.equal(r.status, 200);
  assert.equal(rows(s, 'SELECT user_uid FROM audit WHERE event = \'link_deleted\'')[0].user_uid, 'boss');
});

test('delete of an unknown id, a malformed id, or a public link is 404, even for an admin', async () => {
  const s = setup();
  const anon = (await call(s, 'POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 } })).body.id;
  for (const id of ['A'.repeat(22), 'short', anon]) {
    const r = await del(s, 'boss', id);
    assert.deepEqual([r.status, r.body], [404, { error: 'not_found' }], id);
  }
  assert.equal(rows(s, 'SELECT * FROM secrets').length, 1);
  assert.equal(rows(s, 'SELECT * FROM audit').length, 0);
});

test('delete of a viewed, expired or already deleted link is 409 with its status', async () => {
  const s = setup();
  const viewed = (await create(s, 'tech')).body.id;
  await reveal(s, viewed);
  const expired = (await create(s, 'tech', { ttl: 900 })).body.id;
  const deleted = (await create(s, 'tech')).body.id;
  await del(s, 'tech', deleted);
  const later = NOW + 900 * 1000;
  for (const [id, status] of [[viewed, 'viewed'], [expired, 'expired'], [deleted, 'deleted']]) {
    const r = await del(s, 'tech', id, { now: later });
    assert.deepEqual([r.status, r.body], [409, { error: 'conflict', status }], status);
  }
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_deleted\'').length, 1);
});

test('rate limit: delete and session use the create limiter, my links the reveal limiter', async () => {
  const deny = { limit: async () => ({ success: false }) };
  const s = setup({ extra: { CREATE_LIMITER: deny, REVEAL_LIMITER: deny } });
  const opts = { ip: STAFF_IP };
  assert.equal((await call(s, 'GET', '/my/links', Object.assign({ who: 'tech' }, opts))).status, 429);
  assert.equal((await call(s, 'POST', '/me/session', Object.assign({ who: 'tech' }, opts))).status, 429);
  assert.equal((await call(s, 'DELETE', '/links/' + 'a'.repeat(22), Object.assign({ who: 'tech' }, opts))).status, 429);
  assert.equal(s.w.reads.length, 0, 'refused before any roster read');
});

// ---- session ----

test('/me/session logs a login with the IP and returns who you are', async () => {
  const s = setup();
  const r = await call(s, 'POST', '/me/session', { who: 'tech', ip: STAFF_IP });
  assert.deepEqual([r.status, r.body], [200, { email: 'tech@umbrellaautomation.com', role: 'tech', isAdmin: false }]);
  assert.deepEqual(rows(s, 'SELECT ts, event, user_uid, user_email, ip, link_id FROM audit'),
    [{ ts: NOW, event: 'login', user_uid: 'tech', user_email: 'tech@umbrellaautomation.com', ip: STAFF_IP, link_id: null }]);
  const off = await call(s, 'POST', '/me/session', { who: 'off', ip: STAFF_IP });
  assert.equal(off.status, 403);
  assert.equal(rows(s, 'SELECT * FROM audit').length, 1);
});

test('emails are stored in lower case', async () => {
  const s = setup();
  await create(s, 'tech', {}, { claims: { email: 'Tech@UmbrellaAutomation.com' } });
  assert.equal(rows(s, 'SELECT owner_email FROM links')[0].owner_email, 'tech@umbrellaautomation.com');
});

// ---- cleanup and retention ----

test('cleanup logs link_expired for owned links only, at their expiry time, once', async () => {
  const s = setup();
  const owned = (await create(s, 'tech', { ttl: 900 })).body.id;
  const anon = (await call(s, 'POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 } })).body.id;
  const out = await cleanup(s.env, NOW + 3600 * 1000);
  assert.equal(out.expired, 2);
  assert.equal(out.expiredLogged, 1);
  assert.deepEqual(rows(s, 'SELECT ts, event, user_uid, ip, link_id FROM audit WHERE event = \'link_expired\''),
    [{ ts: NOW + 900000, event: 'link_expired', user_uid: null, ip: null, link_id: owned }]);
  await cleanup(s.env, NOW + 7200 * 1000);
  assert.equal(rows(s, 'SELECT * FROM audit WHERE event = \'link_expired\'').length, 1);
  assert.ok(!rows(s, 'SELECT link_id FROM audit').some(r => r.link_id === anon));
});

test('a reveal that finds an owned link just past expiry logs link_expired once, and the cron does not repeat it', async () => {
  const s = setup();
  const id = (await create(s, 'tech', { ttl: 900 })).body.id;
  const r = await reveal(s, id, { now: NOW + 900 * 1000 });
  assert.deepEqual([r.status, r.body], [410, { error: 'expired' }]);
  await cleanup(s.env, NOW + 2 * 900 * 1000);
  assert.deepEqual(rows(s, 'SELECT ts, ip FROM audit WHERE event = \'link_expired\''), [{ ts: NOW + 900000, ip: null }]);
});

test('retention: anonymous tombstones go after 30 days, owned rows and audit rows after 365 days', async () => {
  const s = setup();
  const owned = (await create(s, 'tech', { ttl: 900 })).body.id;
  const anon = (await call(s, 'POST', '/links', { body: { ciphertext: CT, iv: IV, ttl: 900 } })).body.id;
  const exp = NOW + 900 * 1000;
  let out = await cleanup(s.env, exp + TOMBSTONE_MS + 1);
  assert.deepEqual([out.purgedAnonymous, out.purgedOwned], [1, 0]);
  assert.deepEqual(rows(s, 'SELECT id FROM links'), [{ id: owned }]);
  assert.ok(anon);
  // audit: link_created at NOW and link_expired at exp; each goes 365 days after its own ts
  out = await cleanup(s.env, NOW + AUDIT_KEEP_MS);
  assert.equal(out.purgedAudit, 0, 'kept at exactly 365 days');
  out = await cleanup(s.env, NOW + AUDIT_KEEP_MS + 1);
  assert.equal(out.purgedAudit, 1);
  assert.deepEqual(rows(s, 'SELECT event FROM audit').map(r => r.event), ['link_expired']);
  assert.deepEqual(rows(s, 'SELECT id FROM links'), [{ id: owned }], 'owned row outlives its creation audit row');
  out = await cleanup(s.env, exp + OWNED_KEEP_MS);
  assert.deepEqual([out.purgedOwned, out.purgedAudit], [0, 0], 'kept at exactly 365 days after expiry');
  out = await cleanup(s.env, exp + OWNED_KEEP_MS + 1);
  assert.deepEqual([out.purgedOwned, out.purgedAudit], [1, 1]);
  assert.equal(rows(s, 'SELECT * FROM links').length + rows(s, 'SELECT * FROM audit').length, 0);
});

// ---- migration ----

test('migration 0002 on top of a 0001 database keeps every row and makes the new columns empty', async () => {
  const db = new FakeD1(M1);
  const ins = db.db.prepare('INSERT INTO links (id, status, created_at, expires_at, viewed_at) VALUES (?, ?, ?, ?, ?)');
  ins.run('a'.repeat(22), 'active', NOW, NOW + 900000, null);
  ins.run('b'.repeat(22), 'viewed', NOW - 5, NOW + 900000, NOW - 1);
  ins.run('c'.repeat(22), 'expired', NOW - 9, NOW - 2, null);
  db.db.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?, ?, ?)').run('a'.repeat(22), CT, IV);
  const before = db.rows('SELECT * FROM links ORDER BY id');
  db.migrate(M2);
  const after = db.rows('SELECT * FROM links ORDER BY id');
  assert.deepEqual(after, before.map(r => Object.assign({}, r, { owner_uid: null, owner_email: null, label: null, viewer_ip: null })));
  assert.deepEqual(db.rows('SELECT * FROM secrets'), [{ id: 'a'.repeat(22), ciphertext: CT, iv: IV }]);
  assert.deepEqual(db.rows('SELECT * FROM audit'), []);
  const idx = db.rows('SELECT name FROM sqlite_master WHERE type = \'index\' AND sql IS NOT NULL ORDER BY name').map(r => r.name);
  assert.deepEqual(idx, ['audit_link', 'audit_ts', 'links_expires_at', 'links_owner_created']);
  // the old link still reveals through the worker (0.3.0 needs 0003 too), and a 'deleted' status is now allowed
  db.migrate(M3);
  const env = { DB: db, FIREBASE_PROJECT_ID: PROJECT };
  const r = await handle(new Request(BASE + '/links/' + 'a'.repeat(22) + '/reveal', { method: 'POST', headers: { Origin: ORIGIN } }), env, NOW);
  assert.equal(r.status, 200);
  db.db.prepare('UPDATE links SET status = \'deleted\' WHERE id = ?').run('c'.repeat(22));
  assert.throws(() => db.db.prepare('UPDATE links SET status = \'gone\' WHERE id = ?').run('c'.repeat(22)));
});

// ---- service account signing (no network) ----

test('service account assertion is a valid RS256 JWT for Google\'s token endpoint', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64');
  const pem = '-----BEGIN PRIVATE KEY-----\n' + der.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
  const sa = parseServiceAccount('\uFEFF' + JSON.stringify({ client_email: 'sa@example.iam.gserviceaccount.com', private_key: pem }) + '\n');
  const { tokenUri, jwt } = await serviceAccountAssertion(sa, 'https://www.googleapis.com/auth/datastore', NOW);
  assert.equal(tokenUri, 'https://oauth2.googleapis.com/token');
  const [h, b, sig] = jwt.split('.');
  const dec = p => JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
  assert.deepEqual(dec(h), { alg: 'RS256', typ: 'JWT' });
  assert.deepEqual(dec(b), { iss: 'sa@example.iam.gserviceaccount.com', aud: tokenUri, scope: 'https://www.googleapis.com/auth/datastore', iat: nowS, exp: nowS + 3600 });
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', kp.publicKey, Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64'), new TextEncoder().encode(h + '.' + b));
  assert.equal(ok, true);
});

test('Firestore values decode to plain fields, timestamps to Dates', () => {
  const d = decodeFields({ role: { stringValue: 'tech' }, active: { booleanValue: true }, signOutAt: { timestampValue: '2026-12-18T15:00:00Z' },
    apps: { mapValue: { fields: { linklock: { booleanValue: true } } } }, n: { integerValue: '3' }, empty: { mapValue: {} } });
  assert.deepEqual(d, { role: 'tech', active: true, signOutAt: new Date('2026-12-18T15:00:00Z'), apps: { linklock: true }, n: 3, empty: {} });
  assert.equal(staleSignIn(d, { auth_time: nowS - 1 }), true);
});
