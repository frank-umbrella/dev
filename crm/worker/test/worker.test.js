import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/index.js';
import { crmOpen, staleSignIn } from '../src/auth.js';
import { encryptValue, decryptValue } from '../src/crypto.js';

// Made-up signing key, made-up people, an in-memory database. Nothing touches the network.
const PROJECT = 'watchtower-6fbe1';
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const NOW = Date.UTC(2026, 11, 10, 15, 0, 0);
const nowS = Math.floor(NOW / 1000);
const KEY32 = Buffer.from(new Uint8Array(32).map((_, i) => i * 7 + 3)).toString('base64');
const env = { FIREBASE_PROJECT_ID: PROJECT, APP_ORIGINS: ORIGIN, CRM_KEY: KEY32 };

const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const KEYS = [Object.assign(await crypto.subtle.exportKey('jwk', publicKey), { kid: 'k1', alg: 'RS256' })];
const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
async function token(sub, claims = {}) {
  const h = enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const b = enc(Object.assign({ aud: PROJECT, iss: 'https://securetoken.google.com/' + PROJECT, sub, iat: nowS - 100, exp: nowS + 3000, auth_time: nowS - 100,
    email: sub + '@umbrellaautomation.com', email_verified: true }, claims));
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(h + '.' + b));
  return h + '.' + b + '.' + b64url(new Uint8Array(s));
}

function world() {
  const docs = new Map(Object.entries({
    'loadout_users/boss': { role: 'admin' },
    'loadout_users/tech': { role: 'tech', apps: { crm: true } },
    'loadout_users/newbie': { role: 'tech', apps: { crm: true } },
    'loadout_users/off': { role: 'tech', apps: { crm: false } },
    'loadout_users/paused': { role: 'tech', active: false, apps: { crm: true } },
    'loadout_users/nodefault': { role: 'tech' },
    'loadout_users/kicked': { role: 'tech', apps: { crm: true }, signOutAt: new Date(NOW - 10_000) },
    'crm_members/tech': { groups: ['basic', 'general'] },
    'crm_members/kicked': { groups: ['server'] },
  }));
  const writes = [];
  let failLog = false;
  const db = {
    get: async p => docs.has(p) ? Object.assign({ id: p.split('/').pop() }, docs.get(p)) : null,
    byClient: async c => [...docs].filter(([p, d]) => p.startsWith('crm_secrets/') && d.clientId === c).map(([p, d]) => Object.assign({ id: p.split('/').pop() }, d)),
    write: async ws => {
      if (failLog && ws.some(w => w.path.startsWith('crm_reveal_log/'))) throw new Error('log down');
      for (const w of ws) {
        if (w.op === 'create' && docs.has(w.path)) throw Object.assign(new Error('exists'), { status: 409 });
        if (w.op === 'update' && !docs.has(w.path)) throw Object.assign(new Error('missing'), { status: 404 });
      }
      for (const w of ws) { writes.push(w); docs.set(w.path, w.data); }
    },
  };
  const deps = { keys: KEYS, now: () => NOW, fetch: () => { throw new Error('no network'); }, read: async p => db.get(p).then(d => d), db };
  return { docs, writes, db, deps, failLog: v => { failLog = v; } };
}

async function call(w, who, path, body, { origin = ORIGIN, claims } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: origin };
  if (who) headers.Authorization = 'Bearer ' + await token(who, claims);
  const r = await handle(new Request('https://crm.test' + path, { method: 'POST', headers, body: JSON.stringify(body) }), env, w.deps);
  return { status: r.status, body: await r.json(), headers: r.headers };
}
const ID = 'MGD00001__accounts0__0__3';

test('crypto: round trip, fresh IV each time, bound to the id', async () => {
  const a = await encryptValue(env, ID, 'Hunter2!'), b = await encryptValue(env, ID, 'Hunter2!');
  assert.notEqual(a.ct, b.ct);
  assert.equal(await decryptValue(env, ID, a), 'Hunter2!');
  await assert.rejects(decryptValue(env, 'MGD00001__accounts0__2__3', a));          // copied to another record: refused
  await assert.rejects(decryptValue(Object.assign({}, env, { CRM_KEY: Buffer.alloc(32, 9).toString('base64') }), ID, a));
});

test('access: mirrors the rules (admin, own switch, default off, paused, stale)', () => {
  assert.equal(crmOpen('admin', {}, null), true);
  assert.equal(crmOpen('tech', { apps: { crm: true } }, null), true);
  assert.equal(crmOpen('tech', { apps: { crm: false } }, { crm: true }), false);
  assert.equal(crmOpen('tech', {}, null), false);
  assert.equal(crmOpen('tech', {}, { crm: true }), true);
  assert.equal(crmOpen('none', { apps: { crm: true } }, null), false);
  assert.equal(staleSignIn({ signOutAt: new Date(NOW) }, { auth_time: nowS - 100 }), true);
  assert.equal(staleSignIn({ signOutAt: new Date(NOW - 500_000) }, { auth_time: nowS - 100 }), false);
});

test('set, list and reveal for an admin; every step is logged; list never leaks ciphertext', async () => {
  const w = world();
  let r = await call(w, 'boss', '/secrets/set', { id: ID, clientId: 'MGD00001', group: 'server', label: 'Domain administrator: Password', value: 'S3cret-Value' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  const stored = w.docs.get('crm_secrets/' + ID);
  assert.ok(stored.ct && stored.iv && !JSON.stringify(stored).includes('S3cret-Value'));
  r = await call(w, 'boss', '/secrets/list', { clientId: 'MGD00001' });
  assert.equal(r.body.secrets.length, 1);
  assert.ok(!('ct' in r.body.secrets[0]) && !('iv' in r.body.secrets[0]));
  r = await call(w, 'boss', '/secrets/reveal', { id: ID, action: 'copy' });
  assert.equal(r.body.value, 'S3cret-Value');
  const log = w.writes.filter(x => x.path.startsWith('crm_reveal_log/')).map(x => x.data.action);
  assert.deepEqual(log, ['add', 'copy']);
  assert.equal(w.writes.at(-1).data.email, 'boss@umbrellaautomation.com');
});

test('groups decide: a tech reads General but not Server admin, and cannot write into a group they lack', async () => {
  const w = world();
  await call(w, 'boss', '/secrets/set', { id: ID, clientId: 'MGD00001', group: 'server', label: 'x', value: 'srv' });
  const gid = 'MGD00001__computers0__0__4';
  await call(w, 'boss', '/secrets/set', { id: gid, clientId: 'MGD00001', group: 'general', label: 'x', value: 'pc' });
  assert.equal((await call(w, 'tech', '/secrets/reveal', { id: gid, action: 'reveal' })).body.value, 'pc');
  assert.equal((await call(w, 'tech', '/secrets/reveal', { id: ID, action: 'reveal' })).status, 403);
  assert.equal((await call(w, 'newbie', '/secrets/reveal', { id: gid, action: 'reveal' })).status, 403);
  assert.equal((await call(w, 'tech', '/secrets/set', { id: ID, clientId: 'MGD00001', group: 'general', label: 'x', value: 'hijack' })).status, 403);   // stored under server
  assert.equal((await call(w, 'tech', '/secrets/set', { id: 'MGD00001__network0__1__3', clientId: 'MGD00001', group: 'cloud', label: 'x', value: 'v' })).status, 403);
  // review finding 1: a tech cannot plant a value on an empty field, under any group
  const planted = await call(w, 'tech', '/secrets/set', { id: 'MGD00001__accounts0__1__3', clientId: 'MGD00001', group: 'basic', label: 'x', value: 'known' });
  assert.equal(planted.status, 403); assert.equal(planted.body.error, 'admin_only');
  // and changing a value keeps the record's group, whatever the request says
  await call(w, 'tech', '/secrets/set', { id: gid, clientId: 'MGD00001', group: 'basic', label: 'renamed', value: 'pc3' });
  assert.equal(w.docs.get('crm_secrets/' + gid).group, 'general');
  assert.equal(w.docs.get('crm_secrets/' + gid).label, 'x');
  // a refused reveal is logged
  assert.ok(w.writes.some(x => x.data && x.data.action === 'refused'));
  assert.equal((await call(w, 'tech', '/secrets/set', { id: gid, clientId: 'MGD00001', group: 'general', label: 'x', value: 'pc2' })).status, 200);
});

test('refused: switched off, no default, paused, signed out everywhere, no token, other origin, other email domain', async () => {
  const w = world();
  await call(w, 'boss', '/secrets/set', { id: ID, clientId: 'MGD00001', group: 'basic', label: 'x', value: 'v' });
  for (const who of ['off', 'nodefault', 'paused', 'stranger']) assert.equal((await call(w, who, '/secrets/reveal', { id: ID, action: 'reveal' })).status, 403, who);
  assert.equal((await call(w, 'kicked', '/secrets/reveal', { id: ID, action: 'reveal' })).status, 401);
  assert.equal((await call(w, null, '/secrets/reveal', { id: ID, action: 'reveal' })).status, 401);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: ID, action: 'reveal' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: ID, action: 'reveal' }, { claims: { email: 'boss@gmail.com' } })).status, 403);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: ID, action: 'reveal' }, { claims: { email_verified: false } })).status, 403);
});

test('fails closed: if the log cannot be written, nothing is revealed', async () => {
  const w = world();
  await call(w, 'boss', '/secrets/set', { id: ID, clientId: 'MGD00001', group: 'basic', label: 'x', value: 'v' });
  w.failLog(true);
  const r = await call(w, 'boss', '/secrets/reveal', { id: ID, action: 'reveal' });
  assert.equal(r.status, 500);
  assert.ok(!JSON.stringify(r.body).includes('"v"'));
});

test('input checks: bad ids, mismatched client, oversize values, unknown action', async () => {
  const w = world();
  assert.equal((await call(w, 'boss', '/secrets/set', { id: '../x', clientId: 'MGD00001', group: 'basic', value: 'v' })).status, 400);
  assert.equal((await call(w, 'boss', '/secrets/set', { id: 'HLG00002__a0__0__1', clientId: 'MGD00001', group: 'basic', value: 'v' })).status, 400);
  assert.equal((await call(w, 'boss', '/secrets/set', { id: 'MGD00001__junk', clientId: 'MGD00001', group: 'basic', value: 'v' })).status, 400);
  assert.equal((await call(w, 'boss', '/secrets/set', { id: ID, clientId: 'MGD00001', group: 'basic', value: 'x'.repeat(2001) })).status, 400);
  assert.equal((await call(w, 'boss', '/secrets/set', { id: ID, clientId: 'MGD00001', group: 'Basic!', value: 'v' })).status, 400);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: ID, action: 'peek' })).status, 400);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: ID, action: 'reveal' })).status, 404);
});

test('reveal cap: the 31st reveal in 10 minutes is refused, logged as limit, and alerts once', async () => {
  const w = world();
  const sent = [];
  w.deps.fetch = async (url, opts) => { sent.push(JSON.parse(opts.body)); return new Response('{}', { status: 200 }); };
  const e2 = Object.assign({}, env, { RESEND_API_KEY: 'test', ALERT_TO: 'owner@umbrellaautomation.com', SENDER_FROM: 'crm@example.test' });
  const go = async () => {
    const headers = { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: 'Bearer ' + await token('boss') };
    const r = await handle(new Request('https://crm.test/secrets/reveal', { method: 'POST', headers, body: JSON.stringify({ id: ID, action: 'reveal' }) }), e2, w.deps);
    return r.status;
  };
  const setH = { 'Content-Type': 'application/json', Origin: ORIGIN, Authorization: 'Bearer ' + await token('boss') };
  await handle(new Request('https://crm.test/secrets/set', { method: 'POST', headers: setH, body: JSON.stringify({ id: ID, clientId: 'MGD00001', group: 'basic', label: 'x', value: 'v' }) }), e2, w.deps);
  for (let i = 0; i < 30; i++) assert.equal(await go(), 200, 'reveal ' + (i + 1));
  assert.equal(await go(), 429);
  assert.equal(await go(), 429);
  assert.equal(sent.length, 1);                       // one alert per window, not one per refusal
  assert.match(sent[0].subject, /boss@umbrellaautomation\.com hit the reveal limit/);
  assert.equal(w.writes.filter(x => x.data && x.data.action === 'limit').length, 2);
  // a fresh window opens again
  w.docs.set('crm_rate/boss', { windowStart: new Date(Date.now() - 11 * 60_000), count: 99 });
  assert.equal(await go(), 200);
});
