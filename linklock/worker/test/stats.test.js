// linklock-worker 0.4.0: GET /stats. Links are seeded straight into the
// database so each test controls when they were made and opened. Same made-up
// world as staff.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { handle } from '../src/index.js';
import { FakeD1 } from './fake-d1.js';
import { statsFromRows } from '../../dash/stats-util.js';

const MIGRATIONS = ['0001_init', '0002_staff', '0003_options', '0004_templates'].map(n => fileURLToPath(new URL('../migrations/' + n + '.sql', import.meta.url)));
const PROJECT = 'watchtower-6fbe1';
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const BASE = 'https://linklock-worker.umbrelladev.workers.dev';
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 18, 15, 0, 0); // a Friday
const nowS = Math.floor(NOW / 1000);
const VIEWER_IP = '198.51.100.20';
const ENDINGS = ['opened', 'unopened', 'expired', 'deleted', 'locked'];

const b64url = b => Buffer.from(b).toString('base64url');
const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const KEYS = [Object.assign(await crypto.subtle.exportKey('jwk', publicKey), { kid: 'k1', alg: 'RS256' })];
const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
const email = who => who + '@umbrellaautomation.com';
async function token(sub) {
  const h = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const b = enc({ aud: PROJECT, iss: 'https://securetoken.google.com/' + PROJECT, sub, iat: nowS - 100, exp: nowS + 3000, auth_time: nowS - 100,
    email: email(sub), email_verified: true });
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(h + '.' + b));
  return h + '.' + b + '.' + b64url(new Uint8Array(s));
}
const ROSTER = new Map(Object.entries({
  'loadout_users/tech': { role: 'tech', apps: { linklock: true } },
  'loadout_users/tech2': { role: 'tech', apps: { linklock: true } },
  'loadout_users/off': { role: 'tech', apps: { linklock: false } },
  'loadout_users/boss': { role: 'admin' },
}));

function setup(extra = {}) {
  const env = Object.assign({ DB: new FakeD1(MIGRATIONS), FIREBASE_PROJECT_ID: PROJECT }, extra);
  const deps = { keys: KEYS, read: async p => (ROSTER.has(p) ? structuredClone(ROSTER.get(p)) : null), fetch: () => { throw new Error('no network'); } };
  return { env, deps, n: 0, seeded: [] };
}
async function stats(s, who, query = '', { method = 'GET', ip, origin = ORIGIN } = {}) {
  const headers = { Origin: origin };
  if (who) headers.Authorization = 'Bearer ' + await token(who);
  if (ip) headers['CF-Connecting-IP'] = ip;
  const r = await handle(new Request(BASE + '/stats' + query, { method, headers }), s.env, NOW, s.deps);
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null, text };
}

// One link. at: when it was made; views: when it was opened, oldest first.
// owner null is a public link. audit: false leaves out its link_viewed rows.
function seed(s, { owner = 'tech', at = NOW - HOUR, ttl = 7 * DAY, status = 'active', views = [], maxViews = 1, note = false, pass = false, audit = true, viewedAt } = {}) {
  const id = 'seedlink' + String(++s.n).padStart(14, '0');
  const seenAt = viewedAt !== undefined ? viewedAt : views.length ? views[views.length - 1] : null;
  s.env.DB.prepare(
    'INSERT INTO links (id, status, created_at, expires_at, viewed_at, owner_uid, owner_email, label, viewer_ip, max_views, views, note_ct, note_iv, pass_salt, pass_hash) ' +
    'VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)'
  ).bind(id, status, at, at + ttl, seenAt, owner, owner && email(owner), owner && 'Seeded label', owner && views.length ? VIEWER_IP : null, maxViews, views.length,
    note ? 'bm90ZWN0' : null, note ? 'bm90ZWl2' : null, pass ? 'cGFzc3NhbHQ' : null, pass ? 'cGFzc2hhc2g' : null).exec();
  if (status === 'active') s.env.DB.prepare('INSERT INTO secrets (id, ciphertext, iv) VALUES (?1, ?2, ?3)').bind(id, 'c2VjcmV0Y3Q', 'c2VjcmV0aXY').exec();
  if (owner && audit) for (const t of views) s.env.DB.prepare('INSERT INTO audit (ts, event, ip, link_id) VALUES (?1, \'link_viewed\', ?2, ?3)').bind(t, VIEWER_IP, id).exec();
  if (owner) s.seeded.push({ owner: email(owner), status, createdAt: at, expiresAt: at + ttl, viewedAt: seenAt, viewTimes: views, maxViews, views: views.length, hasNote: note, hasPass: pass });
  return id;
}
const sum = (list, k) => list.reduce((t, x) => t + x[k], 0);
const addsUp = t => assert.equal(ENDINGS.reduce((n, k) => n + t[k], 0), t.created, JSON.stringify(t));
const onDay = (body, day) => body.series.find(p => p.day === day);

// One of everything, several people, a public link, spread over the year.
function fill(s) {
  seed(s, { note: true });
  seed(s, { ttl: 20 * HOUR, maxViews: 3 });
  seed(s, { at: NOW - 3 * DAY, maxViews: 5, views: [NOW - 2 * DAY, NOW - DAY], note: true });
  seed(s, { at: NOW - 5 * DAY, status: 'viewed', views: [NOW - 5 * DAY + 10 * MIN] });
  seed(s, { at: NOW - 6 * DAY, status: 'viewed', maxViews: 2, views: [NOW - 6 * DAY + 30 * MIN, NOW - DAY], pass: true });
  seed(s, { at: NOW - 9 * DAY, status: 'expired' });
  seed(s, { at: NOW - 2 * DAY, ttl: HOUR });
  seed(s, { at: NOW - 4 * DAY, status: 'deleted' });
  seed(s, { at: NOW - 4 * DAY, status: 'deleted', maxViews: 3, views: [NOW - 3 * DAY] });
  seed(s, { at: NOW - 8 * DAY, status: 'locked', pass: true });
  seed(s, { at: NOW - 8 * DAY, status: 'locked', pass: true, maxViews: 4, views: [NOW - 7 * DAY] });
  seed(s, { at: NOW - 60 * DAY, status: 'viewed', views: [NOW - 59 * DAY] });
  seed(s, { at: NOW - 200 * DAY, status: 'expired' });
  seed(s, { owner: 'tech2', at: NOW - 2 * DAY, status: 'viewed', views: [NOW - DAY] });
  seed(s, { owner: 'tech2', at: NOW - 100 * DAY, status: 'viewed', views: [NOW - 99 * DAY] });
  seed(s, { owner: 'boss', ttl: 2 * HOUR });
  seed(s, { owner: null });
  seed(s, { owner: null, status: 'viewed', views: [NOW - 30 * MIN] });
}

test('stats needs a sign-in, and team needs an admin', async () => {
  const s = setup();
  assert.deepEqual([(await stats(s, null)).status, (await stats(s, null, '?scope=team')).status], [401, 401]);
  assert.equal((await stats(s, 'off')).status, 403);
  const r = await stats(s, 'tech', '?scope=team');
  assert.deepEqual([r.status, r.body], [403, { error: 'forbidden' }]);
  assert.equal((await stats(s, 'boss', '?scope=team')).status, 200);
  assert.equal((await stats(s, 'tech', '', { method: 'POST' })).status, 405);
  assert.equal((await stats(s, 'tech', '', { origin: 'https://evil.example' })).status, 403);
});

test('stats shares the staff read limiter', async () => {
  const s = setup({ REVEAL_LIMITER: { limit: async () => ({ success: false }) } });
  const r = await stats(s, 'tech', '', { ip: '203.0.113.10' });
  assert.deepEqual([r.status, r.body], [429, { error: 'rate_limited' }]);
});

test('bad days and scope are 400; a bad tz is 0 and a wild one is clamped', async () => {
  const s = setup();
  for (const q of ['7', '0', '-30', '30.5', '030', 'abc', '', '1e2']) {
    const r = await stats(s, 'tech', '?days=' + q);
    assert.deepEqual([r.status, r.body], [400, { error: 'bad_days' }], q);
  }
  assert.deepEqual((await stats(s, 'tech', '?scope=all')).body, { error: 'bad_scope' });
  const d = (await stats(s, 'tech')).body;
  assert.deepEqual([d.days, d.scope, d.bucket], [30, 'me', 'day']);
  const from = async tz => (await stats(s, 'tech', '?tz=' + tz)).body.from;
  assert.equal(await from('abc'), d.from);
  assert.equal(await from('99999'), await from('840'));
  assert.equal(await from('-99999'), await from('-840'));
});

test('an account with no links: zeros, a full series, no rate, no median', async () => {
  const s = setup();
  for (const [days, len, first] of [[30, 30, '2026-11-19'], [90, 90, '2026-09-20'], [365, 53, '2025-12-15']]) {
    const { body } = await stats(s, 'tech', '?days=' + days);
    assert.deepEqual(body.totals, { created: 0, opened: 0, unopened: 0, expired: 0, deleted: 0, locked: 0, viewsTotal: 0 });
    assert.equal(body.openRate, null);
    assert.equal(body.medianMinutesToOpen, null);
    assert.deepEqual(body.options, { withNote: 0, withPass: 0, multiView: 0, live: 0 });
    assert.equal(body.expiringSoon, 0);
    assert.equal(body.series.length, len, String(days));
    assert.equal(body.series[0].day, first);
    assert.ok(body.series.every(p => p.created === 0 && p.opened === 0));
    assert.equal(body.to, NOW);
    assert.ok(!('people' in body));
  }
  assert.deepEqual((await stats(s, 'boss', '?scope=team')).body.people, []);
});

test('the five endings add up to created, views or no views', async () => {
  const s = setup();
  fill(s);
  const { body } = await stats(s, 'tech');
  assert.deepEqual(body.totals, { created: 11, opened: 5, unopened: 2, expired: 2, deleted: 1, locked: 1, viewsTotal: 7 });
  assert.equal(body.openRate, 5 / 9);
  assert.deepEqual(body.options, { withNote: 2, withPass: 3, multiView: 5, live: 3 });
  for (const q of ['?days=90', '?days=365']) addsUp((await stats(s, 'tech', q)).body.totals);
  for (const d of [30, 90, 365]) {
    const team = (await stats(s, 'boss', '?scope=team&days=' + d)).body;
    addsUp(team.totals);
    assert.equal(sum(team.series, 'created'), team.totals.created);
  }
});

test('a multi-view link is one link opened, however many views it had', async () => {
  const s = setup();
  seed(s, { at: NOW - 3 * DAY, maxViews: 5, views: [NOW - 2 * DAY, NOW - 2 * DAY + HOUR, NOW - DAY] });
  const { body } = await stats(s, 'tech');
  assert.deepEqual([body.totals.created, body.totals.opened, body.totals.viewsTotal, body.options.multiView], [1, 1, 3, 1]);
  assert.equal(sum(body.series, 'opened'), 3, 'the chart counts each view on its day');
  assert.deepEqual([onDay(body, '2026-12-16').opened, onDay(body, '2026-12-17').opened], [2, 1]);
  assert.equal(body.medianMinutesToOpen, 24 * 60, 'the first view is the one that counts');
});

test('days are cut at the viewer\'s midnight, on both sides of it', async () => {
  const s = setup();
  const utcMidnight = Date.UTC(2026, 11, 17);
  seed(s, { at: utcMidnight - 1 });
  seed(s, { at: utcMidnight });
  const made = async tz => { const b = (await stats(s, 'tech', '?tz=' + tz)).body; return ['2026-12-16', '2026-12-17'].map(d => onDay(b, d).created); };
  assert.deepEqual(await made(0), [1, 1]);
  assert.deepEqual(await made(-300), [2, 0], 'five hours behind UTC both are still the 16th');
  assert.deepEqual(await made(60), [0, 2], 'an hour ahead both are the 17th');

  // The range itself starts at local midnight: 19 Nov for 30 days.
  const edge = setup();
  const start = Date.UTC(2026, 10, 19) + 5 * HOUR;
  seed(edge, { at: start - 1, status: 'expired' });
  seed(edge, { at: start, status: 'expired' });
  const b = (await stats(edge, 'tech', '?tz=-300')).body;
  assert.deepEqual([b.from, b.totals.created, b.series[0].day, b.series[0].created], [start, 1, '2026-11-19', 1]);
});

test('a year is bucketed by weeks that start on Monday', async () => {
  const s = setup();
  seed(s, { at: Date.UTC(2026, 11, 13, 23, 59), status: 'expired' }); // Sunday
  seed(s, { at: Date.UTC(2026, 11, 14, 0, 0), status: 'viewed', views: [Date.UTC(2026, 11, 16)] }); // Monday
  const { body } = await stats(s, 'tech', '?days=365');
  assert.equal(body.bucket, 'week');
  assert.ok(body.series.every(p => new Date(p.day + 'T00:00:00Z').getUTCDay() === 1));
  assert.ok(body.series.every((p, i) => !i || Date.parse(p.day) - Date.parse(body.series[i - 1].day) === 7 * DAY));
  assert.deepEqual(body.series.slice(-2), [{ day: '2026-12-07', created: 1, opened: 0 }, { day: '2026-12-14', created: 1, opened: 1 }]);
  assert.equal((await stats(s, 'tech', '?days=90')).body.bucket, 'day');
});

test('median time to open: odd, even, and without an audit row', async () => {
  const s = setup();
  const opened = (min, extra = {}) => seed(s, Object.assign({ at: NOW - 2 * DAY, status: 'viewed', views: [NOW - 2 * DAY + min * MIN] }, extra));
  opened(10); opened(300); opened(20);
  seed(s, {});
  assert.equal((await stats(s, 'tech')).body.medianMinutesToOpen, 20);
  opened(30);
  assert.equal((await stats(s, 'tech')).body.medianMinutesToOpen, 25);
  opened(40, { audit: false });
  assert.equal((await stats(s, 'tech')).body.medianMinutesToOpen, 30, 'viewed_at stands in for the missing audit row');
});

test('expiring soon: unopened, within 24 hours, whatever the range', async () => {
  const s = setup();
  seed(s, { at: NOW - HOUR, ttl: 25 * HOUR });
  seed(s, { at: NOW - HOUR, ttl: 25 * HOUR + 1 });
  seed(s, { at: NOW - HOUR, ttl: HOUR });
  seed(s, { at: NOW - HOUR, ttl: 5 * HOUR, maxViews: 3, views: [NOW - MIN] });
  seed(s, { at: NOW - HOUR, ttl: 5 * HOUR, status: 'deleted' });
  seed(s, { at: NOW - 40 * DAY, ttl: 40 * DAY + HOUR });
  seed(s, { owner: 'tech2', at: NOW - HOUR, ttl: 5 * HOUR });
  assert.equal((await stats(s, 'tech')).body.expiringSoon, 2);
  assert.equal((await stats(s, 'boss', '?scope=team')).body.expiringSoon, 3);
});

test('me is only ever the caller; team has a row per person, busiest first', async () => {
  const s = setup();
  fill(s);
  const two = (await stats(s, 'tech2')).body;
  assert.deepEqual([two.totals.created, two.totals.opened, two.totals.viewsTotal, sum(two.series, 'opened')], [1, 1, 1, 1]);
  assert.equal((await stats(s, 'boss')).body.totals.created, 1, 'an admin asking for me gets their own');
  const team = (await stats(s, 'boss', '?scope=team')).body;
  assert.equal(team.totals.created, 13, 'public links are not counted');
  assert.deepEqual(team.people, [
    { email: email('tech'), created: 11, opened: 5, unopened: 2, expired: 2, locked: 1, lastCreated: NOW - HOUR },
    { email: email('boss'), created: 1, opened: 0, unopened: 1, expired: 0, locked: 0, lastCreated: NOW - HOUR },
    { email: email('tech2'), created: 1, opened: 1, unopened: 0, expired: 0, locked: 0, lastCreated: NOW - 2 * DAY },
  ]);
  assert.ok(!(await stats(s, 'tech')).text.includes(email('tech2')));
});

test('no label, id, IP, ciphertext, message or passphrase field in any answer', async () => {
  const s = setup();
  fill(s);
  for (const [who, q] of [['tech', ''], ['boss', '?scope=team'], ['boss', '?scope=team&days=365']]) {
    const { text } = await stats(s, who, q);
    for (const secret of ['Seeded label', 'seedlink', VIEWER_IP, 'c2VjcmV0Y3Q', 'c2VjcmV0aXY', 'bm90ZWN0', 'bm90ZWl2', 'cGFzc3NhbHQ', 'cGFzc2hhc2g']) {
      assert.ok(!text.includes(secret), secret);
    }
    assert.ok(!/label|"id"|"ip"|uid|cipher|note_|salt|hash/i.test(text));
  }
});

test('the demo\'s own arithmetic gives the same answer as this worker', async () => {
  const s = setup();
  fill(s);
  for (const days of [30, 90, 365]) for (const tz of [0, -300, 330]) {
    const mine = s.seeded.filter(r => r.owner === email('tech'));
    assert.deepEqual(statsFromRows(mine, { days, tz, now: NOW }), (await stats(s, 'tech', '?days=' + days + '&tz=' + tz)).body);
    assert.deepEqual(statsFromRows(s.seeded, { days, tz, scope: 'team', now: NOW }), (await stats(s, 'boss', '?scope=team&days=' + days + '&tz=' + tz)).body);
  }
});
