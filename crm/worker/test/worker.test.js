import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, parseId, VERSION } from '../src/index.js';
import { crmLevel, crmOpen, staleSignIn } from '../src/auth.js';
import { encryptValue, decryptValue, fingerprint } from '../src/crypto.js';
import { queryAll } from '../src/firestore.js';

// Made-up signing key, made-up people, made-up clients, an in-memory database. Nothing touches the network.
const PROJECT = 'watchtower-6fbe1';
const ORIGIN = 'https://devriz.umbrellaautomation.com';
const NOW = Date.UTC(2026, 11, 10, 15, 0, 0);
const nowS = Math.floor(NOW / 1000);
const KEY32 = Buffer.from(new Uint8Array(32).map((_, i) => i * 7 + 3)).toString('base64');
const env = { FIREBASE_PROJECT_ID: PROJECT, APP_ORIGINS: ORIGIN, CRM_KEY: KEY32 };
const LONG_AGO = new Date(Date.UTC(2026, 0, 5));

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

// Saved rows of two made-up clients, each with the "add" history entry that created it.
const ROWS = {
  rowA: { client: 'MGD00001', section: 'admin-accounts', group: 'server', order: 1, v: { name: 'Domain administrator', user: 'administrator' } },
  rowG: { client: 'MGD00001', section: 'computers', group: 'general', order: 1, v: { name: 'MGD-FRONT01' } },
  rowN: { client: 'MGD00001', section: 'network', group: 'network', order: 1, v: {} },
  rowC: { client: 'MGD00001', section: 'contacts', group: 'basic', order: 1, v: { name: 'Jordan' } },
  'profile-MGD00001': { client: 'MGD00001', section: 'profile', group: 'basic', order: 1, v: { phone: '(555) 010-0100' } },
  rowH: { client: 'HLG00002', section: 'network', group: 'general', order: 1, v: { name: 'Router' } },
};
const A = 'MGD00001__rowA__pw', AC = 'MGD00001__rowA__codes', G = 'MGD00001__rowG__pw';

function world() {
  const docs = new Map(Object.entries({
    'loadout_users/boss': { role: 'admin' },
    'loadout_users/tech': { role: 'tech', apps: { crm: true } },
    'loadout_users/srv': { role: 'tech', apps: { crm: true } },
    'loadout_users/newbie': { role: 'tech', apps: { crm: true } },
    'loadout_users/reader': { role: 'tech', apps: { crm: true, ro_crm: true } },
    'loadout_users/off': { role: 'tech', apps: { crm: false } },
    'loadout_users/paused': { role: 'tech', active: false, apps: { crm: true } },
    'loadout_users/nodefault': { role: 'tech' },
    'loadout_users/kicked': { role: 'tech', apps: { crm: true }, signOutAt: new Date(NOW - 10_000) },
    'crm_members/tech': { groups: ['basic', 'general'] },
    'crm_members/reader': { groups: ['general'] },
    'crm_members/nodefault': { groups: ['general'] },
    'crm_members/srv': { groups: ['server'] },
    'crm_members/kicked': { groups: ['server', 'general'] },
  }));
  let n = 0;
  const addHistory = (row, action, group, at = new Date()) => docs.set('crm_history/h' + (++n), { row, client: 'x', section: 'x', group, action, at });
  for (const [id, r] of Object.entries(ROWS)) { docs.set('crm_rows/' + id, structuredClone(r)); addHistory(id, 'add', r.group, LONG_AGO); }
  const writes = [];
  let failLog = false;
  const under = (prefix, field, value) => [...docs].filter(([p, d]) => p.startsWith(prefix) && d[field] === value).map(([p, d]) => Object.assign({ id: p.split('/').pop() }, structuredClone(d)));
  const db = {
    get: async p => docs.has(p) ? Object.assign({ id: p.split('/').pop() }, structuredClone(docs.get(p))) : null,
    byClient: async c => under('crm_secrets/', 'clientId', c),
    rowsByClient: async c => under('crm_rows/', 'client', c),
    grantsOf: async (uid, c) => under('crm_grants/', 'uid', uid).filter(g => g.client === c),
    historyOf: async r => under('crm_history/', 'row', r),
    allSecrets: async max => [...docs].filter(([p]) => p.startsWith('crm_secrets/')).slice(0, max).map(([p, d]) => {
      const { ct, iv, ...rest } = d; return Object.assign({ id: p.split('/').pop() }, structuredClone(rest)); }),
    allRows: async max => [...docs].filter(([p]) => p.startsWith('crm_rows/')).slice(0, max).map(([p, d]) => Object.assign({ id: p.split('/').pop() }, structuredClone(d))),
    write: async ws => {
      if (failLog && ws.some(w => w.path.startsWith('crm_reveal_log/'))) throw new Error('log down');
      for (const w of ws) {
        if (w.op === 'create' && docs.has(w.path)) throw Object.assign(new Error('exists'), { status: 409 });
        if (w.op === 'update' && !docs.has(w.path)) throw Object.assign(new Error('missing'), { status: 404 });
      }
      for (const w of ws) { writes.push(w); docs.set(w.path, w.op === 'update' ? Object.assign({}, docs.get(w.path), w.data) : w.data); }
    },
  };
  const deps = { keys: KEYS, now: () => NOW, fetch: () => { throw new Error('no network'); }, read: async p => db.get(p), db };
  const logs = () => writes.filter(x => x.path.startsWith('crm_reveal_log/')).map(x => x.data);
  return { docs, writes, logs, db, deps, addHistory, failLog: v => { failLog = v; } };
}

async function call(w, who, path, body, { origin = ORIGIN, claims, e = env } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: origin };
  if (who) headers.Authorization = 'Bearer ' + await token(who, claims);
  const r = await handle(new Request('https://crm.test' + path, { method: 'POST', headers, body: JSON.stringify(body) }), e, w.deps);
  return { status: r.status, body: await r.json(), headers: r.headers };
}
const reveal = (w, who, id, action = 'reveal') => call(w, who, '/secrets/reveal', { id, action });
const set = (w, who, id, value, extra = {}) => call(w, who, '/secrets/set', Object.assign({ id, value }, extra));

test('version 0.4.0 on the health route', async () => {
  const r = await handle(new Request('https://crm.test/', { method: 'GET' }), env, {});
  assert.equal(VERSION, '0.4.0');
  assert.equal((await r.json()).version, '0.4.0');
});

test('crypto: round trip, fresh IV each time, bound to the id and client', async () => {
  const a = await encryptValue(env, A + '|MGD00001', 'Example-1'), b = await encryptValue(env, A + '|MGD00001', 'Example-1');
  assert.notEqual(a.ct, b.ct);
  assert.equal(await decryptValue(env, A + '|MGD00001', a), 'Example-1');
  await assert.rejects(decryptValue(env, G + '|MGD00001', a));
  await assert.rejects(decryptValue(env, A + '|HLG00002', a));
  await assert.rejects(decryptValue(Object.assign({}, env, { CRM_KEY: Buffer.alloc(32, 9).toString('base64') }), A + '|MGD00001', a));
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

test('access level: own setting, default, and the keys that are ignored', () => {
  const cases = [
    // role, apps, gate, expected
    ['tech', { crm: true, ro_crm: true }, null, 'read'],
    ['tech', { crm: true, ro_crm: false }, { crm: true, ro_crm: true }, 'full'],
    ['tech', { crm: true }, { crm: true, ro_crm: true }, 'full'],          // own setting wins over a read-only default
    ['tech', { crm: false, ro_crm: true }, { crm: true }, 'off'],
    ['tech', undefined, { crm: true, ro_crm: true }, 'read'],
    ['tech', {}, { crm: true, ro_crm: false }, 'full'],
    ['tech', {}, { ro_crm: true }, 'off'],
    ['tech', {}, null, 'off'],
    ['tech', { ro_crm: true }, { crm: true }, 'full'],                     // ro_crm without a bool crm is ignored
    ['tech', { ro_crm: false }, { crm: true, ro_crm: true }, 'read'],
    ['tech', { crm: 'yes', ro_crm: false }, { crm: true, ro_crm: true }, 'read'],
    ['admin', { crm: false, ro_crm: true }, { crm: false, ro_crm: true }, 'full'],
    ['none', { crm: true }, { crm: true }, 'off'],
  ];
  for (const [role, apps, gate, want] of cases) assert.equal(crmLevel(role, { apps }, gate), want, JSON.stringify([role, apps, gate]));
});

test('read only: lists, reveals and copies as before; every set refused and logged; nothing stored', async () => {
  const w = world();
  // an empty field first, then a stored one
  let r = await set(w, 'reader', G, 'planted');
  assert.equal(r.status, 403); assert.equal(r.body.error, 'read_only');
  assert.equal(w.docs.has('crm_secrets/' + G), false);
  await set(w, 'boss', G, 'Example-Front-01');
  assert.equal((await set(w, 'reader', G, 'planted')).body.error, 'read_only');
  assert.equal((await set(w, 'reader', A, 'planted')).body.error, 'read_only');   // a group they do not hold either
  const refused = w.logs().filter(l => l.action === 'refused');
  assert.deepEqual(refused.map(l => [l.email, l.tried, l.reason]), Array(3).fill(['reader@umbrellaautomation.com', 'set', 'read_only']));
  assert.equal(refused[0].label, 'MGD-FRONT01: Local password');
  r = await call(w, 'reader', '/secrets/list', { clientId: 'MGD00001' });
  assert.deepEqual(r.body.secrets.map(s => [s.id, s.set]), [[G, true]]);
  assert.equal((await reveal(w, 'reader', G)).body.value, 'Example-Front-01');
  assert.equal((await reveal(w, 'reader', G, 'copy')).body.value, 'Example-Front-01');
  assert.equal((await reveal(w, 'reader', A)).body.error, 'locked');
  assert.deepEqual(w.logs().filter(l => l.uid === 'reader' && l.action !== 'refused').map(l => l.action), ['reveal', 'copy']);
});

test('read only follows the default live, and never applies to an admin', async () => {
  const w = world();
  w.docs.set('loadout_settings/gate', { crm: true, ro_crm: true });
  assert.equal((await set(w, 'nodefault', G, 'v')).body.error, 'read_only');
  assert.equal((await set(w, 'tech', G, 'v')).status, 200);             // own setting: full
  assert.equal((await reveal(w, 'nodefault', G)).status, 200);
  w.docs.set('loadout_settings/gate', { crm: true, ro_crm: false });
  assert.equal((await set(w, 'nodefault', G, 'v2')).status, 200);
  w.docs.set('loadout_users/boss', { role: 'admin', apps: { crm: true, ro_crm: true } });
  assert.equal((await set(w, 'boss', G, 'v3')).status, 200);
});

test('id shape: exactly three parts, no "__" inside a part, old position ids refused', () => {
  assert.deepEqual(parseId(A), { id: A, clientId: 'MGD00001', rowId: 'rowA', col: 'pw' });
  assert.ok(parseId('MGD00001__profile-MGD00001__pw'));
  for (const bad of ['MGD00001__rowA', 'MGD00001__rowA__pw__x', 'MGD00001___rowA__pw', 'MGD00001__rowA___pw', 'MGD00001__accounts0__0__3',
    '../x', 'MGD00001__row A__pw', 'MGD00001__rowA__PW', '__rowA__pw', 'MGD00001____pw', '', 'MGD00001__' + 'r'.repeat(41) + '__pw']) {
    assert.equal(parseId(bad), null, bad);
  }
});

test('admin: set, list, reveal and copy; the browser cannot choose group or label; every step logged', async () => {
  const w = world();
  let r = await set(w, 'boss', A, 'Example-Domain-77', { clientId: 'HLG00002', group: 'basic', label: 'Something else', section: 'contacts' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  const stored = w.docs.get('crm_secrets/' + A);
  assert.ok(stored.ct && stored.iv && !JSON.stringify(stored).includes('Example-Domain-77'));
  assert.equal(stored.group, 'server');                              // from the row, not the request
  assert.equal(stored.clientId, 'MGD00001');
  assert.equal(stored.label, 'Domain administrator: Password');
  r = await call(w, 'boss', '/secrets/list', { clientId: 'MGD00001' });
  assert.equal(r.status, 200);
  const ids = r.body.secrets.map(s => s.id).sort();
  assert.deepEqual(ids, [AC, A, G, 'MGD00001__rowN__pw']);          // contacts and profile have no password column
  const a = r.body.secrets.find(s => s.id === A);
  assert.equal(a.set, true); assert.equal(a.updatedBy, 'boss@umbrellaautomation.com');
  assert.equal(r.body.secrets.find(s => s.id === G).set, false);
  for (const s of r.body.secrets) assert.deepEqual(Object.keys(s).filter(k => !['id', 'set', 'updatedAt', 'updatedBy'].includes(k)), []);
  assert.ok(!JSON.stringify(r.body).includes(stored.ct));
  r = await reveal(w, 'boss', A, 'copy');
  assert.equal(r.body.value, 'Example-Domain-77');
  assert.deepEqual(w.logs().map(l => l.action), ['add', 'copy']);
  const last = w.logs().at(-1);
  assert.equal(last.email, 'boss@umbrellaautomation.com');
  assert.deepEqual([last.clientId, last.rowId, last.col, last.label, last.group], ['MGD00001', 'rowA', 'pw', 'Domain administrator: Password', 'server']);
  // a nameless row gets its section's title in the log
  await set(w, 'boss', 'MGD00001__rowN__pw', 'Example-Router-08');
  assert.equal(w.logs().at(-1).label, 'Network and ISP: Password');
});

test('group holder: adds to an empty field, reveals, copies and changes; the stored group stays the row group', async () => {
  const w = world();
  let r = await set(w, 'tech', G, 'Example-Front-01', { group: 'basic' });
  assert.equal(r.status, 200);
  assert.equal(w.docs.get('crm_secrets/' + G).group, 'general');
  assert.equal((await reveal(w, 'tech', G)).body.value, 'Example-Front-01');
  assert.equal((await reveal(w, 'tech', G, 'copy')).body.value, 'Example-Front-01');
  assert.equal((await set(w, 'tech', G, 'Example-Front-02')).status, 200);
  assert.equal((await reveal(w, 'boss', G)).body.value, 'Example-Front-02');
  assert.deepEqual(w.logs().map(l => l.action), ['add', 'reveal', 'copy', 'change', 'reveal']);
  // list for a tech: only rows of groups they hold
  r = await call(w, 'tech', '/secrets/list', { clientId: 'MGD00001' });
  assert.deepEqual(r.body.secrets.map(s => s.id), [G]);
});

test('backup codes: a second password column on accounts, several lines, stored and logged apart from the password', async () => {
  const w = world(), codes = '1111-2222\n3333-4444\n5555-6666';
  await set(w, 'srv', A, 'Example-Domain-77');
  assert.equal((await set(w, 'srv', AC, codes)).status, 200);
  const stored = w.docs.get('crm_secrets/' + AC);
  assert.deepEqual([stored.col, stored.group, stored.label], ['codes', 'server', 'Domain administrator: Backup codes']);
  assert.ok(!JSON.stringify(stored).includes('1111'));
  assert.equal((await reveal(w, 'srv', AC)).body.value, codes);
  assert.equal((await reveal(w, 'srv', AC, 'copy')).body.value, codes);
  assert.equal((await reveal(w, 'srv', A)).body.value, 'Example-Domain-77');
  assert.equal((await set(w, 'srv', AC, '7777-8888')).status, 200);
  assert.deepEqual(w.logs().map(l => [l.action, l.col]), [['add', 'pw'], ['add', 'codes'], ['reveal', 'codes'], ['copy', 'codes'], ['reveal', 'pw'], ['change', 'codes']]);
  const r = await call(w, 'srv', '/secrets/list', { clientId: 'MGD00001' });
  assert.deepEqual(r.body.secrets.map(s => [s.id, s.set]), [[A, true], [AC, true]]);
  assert.ok(!JSON.stringify(r.body).includes('7777'));
  // the same doors as a password: group, read only, and only on account sections
  w.docs.set('crm_members/reader', { groups: ['server'] });
  assert.equal((await reveal(w, 'tech', AC)).body.error, 'locked');
  assert.equal((await set(w, 'reader', AC, 'planted')).body.error, 'read_only');
  assert.equal((await reveal(w, 'reader', AC)).body.value, '7777-8888');
  for (const id of ['MGD00001__rowG__codes', 'MGD00001__rowN__codes', 'MGD00001__rowC__codes']) assert.equal((await set(w, 'boss', id, 'v')).body.error, 'not_password', id);
});

test('backup codes of a deleted row are not opened by adding the row again in another group', async () => {
  const w = world();
  await set(w, 'boss', AC, '1111-2222');
  w.docs.delete('crm_rows/rowA'); w.addHistory('rowA', 'delete', 'server');
  w.docs.set('crm_rows/rowA', Object.assign(structuredClone(ROWS.rowA), { group: 'general' }));
  w.addHistory('rowA', 'add', 'general', new Date(Date.now() + 1000));
  assert.equal((await reveal(w, 'tech', AC)).body.error, 'needs_admin');
  const r = await call(w, 'tech', '/secrets/list', { clientId: 'MGD00001' });
  assert.deepEqual(r.body.secrets.find(s => s.id === AC), { id: AC, set: true, needsAdmin: true });
  assert.equal(r.body.secrets.find(s => s.id === A).set, false);
});

test('non-holder refused on reveal, copy and set, and each refusal is logged', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77');
  for (const [who, id, path, body] of [
    ['tech', A, '/secrets/reveal', { action: 'reveal' }], ['tech', A, '/secrets/reveal', { action: 'copy' }],
    ['tech', A, '/secrets/set', { value: 'planted', group: 'general' }], ['newbie', G, '/secrets/set', { value: 'planted' }],
    ['tech', 'MGD00001__rowN__pw', '/secrets/set', { value: 'planted' }],
  ]) {
    const r = await call(w, who, path, Object.assign({ id }, body));
    assert.equal(r.status, 403, who + ' ' + path); assert.equal(r.body.error, 'locked');
    assert.ok(!JSON.stringify(r.body).includes('Example-Domain-77'));
  }
  const refused = w.logs().filter(l => l.action === 'refused');
  assert.deepEqual(refused.map(l => l.tried), ['reveal', 'copy', 'set', 'set', 'set']);
  assert.equal(refused[0].group, 'server'); assert.equal(refused[0].label, 'Domain administrator: Password');
  assert.equal(w.docs.has('crm_secrets/' + G), false);                 // nothing planted
  assert.equal((await reveal(w, 'boss', A)).body.value, 'Example-Domain-77');   // and nothing overwritten
});

test('mapped drives and applications hold a password or licence key; support numbers hold none', async () => {
  const w = world();
  const add = (id, section, group, name) => { w.docs.set('crm_rows/' + id, { client: 'MGD00001', section, group, order: 1, v: { name } }); w.addHistory(id, 'add', group, LONG_AGO); };
  add('rowD', 'drives', 'server', 'S:'); add('rowL', 'apps', 'server', 'Example Charting'); add('rowS', 'support', 'basic', 'Example Fiber');
  const D = 'MGD00001__rowD__pw', L = 'MGD00001__rowL__pw';
  assert.equal((await set(w, 'srv', D, 'Example-Drive-61')).status, 200);
  assert.equal((await set(w, 'srv', L, 'AAAA-BBBB-CCCC-0000')).status, 200);
  assert.equal((await reveal(w, 'srv', L)).body.value, 'AAAA-BBBB-CCCC-0000');
  assert.deepEqual(w.logs().map(l => l.label), ['S:: Password', 'Example Charting: Licence key', 'Example Charting: Licence key']);
  for (const id of [D, L]) assert.equal((await reveal(w, 'tech', id)).body.error, 'locked');
  for (const id of ['MGD00001__rowS__pw', 'MGD00001__rowD__codes', 'MGD00001__rowL__codes']) assert.equal((await set(w, 'boss', id, 'v')).body.error, 'not_password', id);
  const r = await call(w, 'boss', '/secrets/list', { clientId: 'MGD00001' });
  assert.deepEqual(r.body.secrets.map(s => s.id).filter(i => /row[DLS]__/.test(i)), [D, L]);
});

// ---- timed access (0.5.0) ----
const HOUR = 3600_000;
// an approval as the rules let an admin write it: made just now, open for an hour, unless changed
const grant = (w, uid, row, over = {}, docId = uid + '__' + row) => w.docs.set('crm_grants/' + docId, Object.assign(
  { uid, row, client: 'MGD00001', group: 'server', at: new Date(Date.now() - 60_000), until: new Date(Date.now() + HOUR), by: 'boss@umbrellaautomation.com', request: uid + '__' + row + '__1' }, over));
const listed = async (w, who) => (await call(w, who, '/secrets/list', { clientId: 'MGD00001' })).body.secrets.map(s => s.id);

test('a live grant opens one row for list, reveal and copy, is logged as such, and never sets', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77'); await set(w, 'boss', 'MGD00001__rowN__pw', 'Example-Router-08');
  assert.deepEqual(await listed(w, 'tech'), [G]);
  grant(w, 'tech', 'rowA');
  assert.deepEqual(await listed(w, 'tech'), [A, AC, G]);
  assert.equal((await reveal(w, 'tech', A)).body.value, 'Example-Domain-77');
  assert.equal((await reveal(w, 'tech', A, 'copy')).body.value, 'Example-Domain-77');
  assert.deepEqual(w.logs().slice(-2).map(l => [l.action, l.email, l.via, l.request, l.group]), [['reveal', 'tech@umbrellaautomation.com', 'grant', 'tech__rowA__1', 'server'], ['copy', 'tech@umbrellaautomation.com', 'grant', 'tech__rowA__1', 'server']]);
  // setting: refused on a filled field and an empty one, and logged
  for (const id of [A, AC]) { const r = await set(w, 'tech', id, 'planted'); assert.equal(r.status, 403); assert.equal(r.body.error, 'locked'); }
  assert.equal(w.logs().at(-1).action, 'refused'); assert.equal(w.logs().at(-1).tried, 'set');
  assert.equal(w.docs.has('crm_secrets/' + AC), false);
  assert.equal((await reveal(w, 'boss', A)).body.value, 'Example-Domain-77');
  // only that row, and only that person
  assert.equal((await reveal(w, 'tech', 'MGD00001__rowN__pw')).body.error, 'locked');
  assert.equal((await reveal(w, 'reader', A)).body.error, 'locked');
  // someone who holds the group is not logged as using a grant
  grant(w, 'srv', 'rowA'); await reveal(w, 'srv', A);
  assert.equal(w.logs().at(-1).via, undefined);
  // a read only person and one with no groups at all may use a grant too
  grant(w, 'reader', 'rowA'); grant(w, 'newbie', 'rowA');
  for (const who of ['reader', 'newbie']) assert.equal((await reveal(w, who, A)).status, 200, who);
  assert.equal((await set(w, 'reader', A, 'planted')).body.error, 'read_only');
});

test('grants that open nothing: past its time, another group or client, wrong names inside, missing times, ended', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77');
  const cases = {
    'past its time': { until: new Date(Date.now() - 1) }, 'group differs': { group: 'network' }, 'client differs': { client: 'HLG00002' },
    'uid differs': { uid: 'reader' }, 'row differs': { row: 'rowN' }, 'until is text': { until: '2099-01-01' }, 'until missing': { until: null }, 'at missing': { at: null },
  };
  for (const [what, over] of Object.entries(cases)) {
    grant(w, 'tech', 'rowA', over);
    for (const a of ['reveal', 'copy']) { const r = await reveal(w, 'tech', A, a); assert.equal(r.status, 403, what); assert.equal(r.body.error, 'locked', what); }
    assert.deepEqual(await listed(w, 'tech'), [G], what);
  }
  grant(w, 'tech', 'rowA'); assert.equal((await reveal(w, 'tech', A)).status, 200);
  w.docs.delete('crm_grants/tech__rowA');                                // an admin ended it: read fresh, so it stops at once
  assert.equal((await reveal(w, 'tech', A)).body.error, 'locked');
  // the clock is this server's: a grant that runs out between two calls
  grant(w, 'tech', 'rowA', { until: new Date(Date.now() + 150) });
  assert.equal((await reveal(w, 'tech', A)).status, 200);
  await new Promise(r => setTimeout(r, 200));
  assert.equal((await reveal(w, 'tech', A)).body.error, 'locked');
});

test('a grant ends when the row moves, is deleted, or is added again under the same id', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77'); grant(w, 'tech', 'rowA');
  w.docs.get('crm_rows/rowA').group = 'network'; w.addHistory('rowA', 'change', 'network');
  assert.equal((await reveal(w, 'tech', A)).body.error, 'locked');
  assert.deepEqual(await listed(w, 'tech'), [G]);
  w.docs.get('crm_rows/rowA').group = 'server';
  assert.equal((await reveal(w, 'tech', A)).status, 200);                // moved back: the same row, the same group
  const row = w.docs.get('crm_rows/rowA');
  w.docs.delete('crm_rows/rowA'); w.addHistory('rowA', 'delete', 'server');
  assert.equal((await reveal(w, 'tech', A)).body.error, 'no_row');
  w.docs.set('crm_rows/rowA', row); w.addHistory('rowA', 'add', 'server');   // same id, same group, a different record
  assert.equal((await reveal(w, 'tech', A)).body.error, 'locked');
  assert.deepEqual(await listed(w, 'tech'), [G]);
  assert.equal((await reveal(w, 'srv', A)).status, 200);                 // the group itself is as before
  // approved again for the new record: opens
  grant(w, 'tech', 'rowA', { at: new Date(Date.now() + 1000) });
  assert.equal((await reveal(w, 'tech', A)).status, 200);
  // the history cannot be read: closed
  w.db.historyOf = async () => { throw new Error('down'); };
  assert.equal((await reveal(w, 'tech', A)).body.error, 'locked');
});

test('a grant for a row added again in another group does not open the old password either', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77');
  w.docs.delete('crm_rows/rowA'); w.addHistory('rowA', 'delete', 'server');
  w.docs.set('crm_rows/rowA', Object.assign(structuredClone(ROWS.rowA), { group: 'network' })); w.addHistory('rowA', 'add', 'network', new Date(Date.now() + 1000));
  grant(w, 'tech', 'rowA', { group: 'network', at: new Date(Date.now() + 2000) });   // approved after the new row was made
  assert.equal((await reveal(w, 'tech', A)).body.error, 'needs_admin');
  const r = await call(w, 'tech', '/secrets/list', { clientId: 'MGD00001' });
  assert.deepEqual(r.body.secrets.find(s => s.id === A), { id: A, set: true, needsAdmin: true });
});

test('paused, signed out everywhere or switched off beats a grant, and the reveal limit still counts', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77');
  for (const who of ['off', 'paused', 'kicked', 'nodefault', 'stranger']) {
    grant(w, who, 'rowA');
    if (who === 'kicked') w.docs.set('crm_members/kicked', { groups: [] });
    for (const path of ['/secrets/reveal', '/secrets/list']) assert.ok([401, 403].includes((await call(w, who, path, { id: A, action: 'reveal', clientId: 'MGD00001' })).status), who + path);
  }
  grant(w, 'tech', 'rowA');
  for (let i = 0; i < 30; i++) assert.equal((await reveal(w, 'tech', A)).status, 200);
  assert.equal((await reveal(w, 'tech', A)).status, 429);
  assert.deepEqual([w.logs().at(-1).action, w.logs().at(-1).via], ['limit', 'grant']);
});

// ---- password health (0.5.0) ----
const health = (w, who) => call(w, who, '/secrets/health', {});

test('fingerprint: keyed, the same for the same value, not the encryption key used directly, not a plain hash', async () => {
  const a = await fingerprint(env, 'Example-Domain-77'), b = await fingerprint(env, 'Example-Domain-77'), c = await fingerprint(env, 'Example-Domain-78');
  assert.equal(a.fp, b.fp); assert.notEqual(a.fp, c.fp); assert.equal(a.fpv, 1);
  const other = await fingerprint(Object.assign({}, env, { CRM_KEY: Buffer.alloc(32, 9).toString('base64') }), 'Example-Domain-77');
  assert.notEqual(other.fp, a.fp);
  const text = new TextEncoder().encode('Example-Domain-77'), b64 = x => Buffer.from(x).toString('base64');
  assert.notEqual(a.fp, b64(await crypto.subtle.digest('SHA-256', text)));
  const raw = await crypto.subtle.importKey('raw', Buffer.from(KEY32, 'base64'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  assert.notEqual(a.fp, b64(await crypto.subtle.sign('HMAC', raw, text)));
  await assert.rejects(fingerprint({ CRM_KEY: 'c2hvcnQ=' }, 'x'));
});

test('health: old, short, reused across clients and unchecked are flagged; nothing about the value leaves', async () => {
  const w = world(), H = 'HLG00002__rowH__pw', N = 'MGD00001__rowN__pw';
  await set(w, 'boss', A, 'Example-Domain-77'); await set(w, 'boss', H, 'Example-Domain-77'); await set(w, 'boss', G, 'short-pw'); await set(w, 'boss', N, 'Example-Router-08');
  await set(w, 'boss', AC, 'short-pw');                                             // codes: neither short nor a reuse of G
  const old = new Date(); old.setUTCMonth(old.getUTCMonth() - 13);
  w.docs.get('crm_secrets/' + AC).updatedAt = old;
  const n = w.docs.get('crm_secrets/' + N); delete n.fp; delete n.fpv; delete n.short;   // stored before 0.5.0
  const before = w.logs().length, r = await health(w, 'boss');
  assert.equal(r.status, 200); assert.equal(r.body.total, 5); assert.equal(r.body.truncated, false);
  const by = Object.fromEntries(r.body.fields.map(f => [f.id, f]));
  assert.deepEqual(Object.fromEntries(Object.entries(by).map(([k, f]) => [k, f.flags])), { [A]: ['reused'], [H]: ['reused'], [G]: ['short'], [N]: ['unchecked'], [AC]: ['old'] });
  assert.equal(by[A].reuse, 1); assert.equal(by[H].reuse, 1); assert.equal(by[G].reuse, undefined);
  assert.deepEqual(Object.keys(by[A]).sort(), ['clientId', 'col', 'flags', 'id', 'label', 'reuse', 'rowId', 'section', 'setAt']);
  const raw = JSON.stringify(r.body), s = w.docs.get('crm_secrets/' + A);
  for (const x of [s.fp, s.ct, s.iv, 'Example-Domain-77', 'short-pw', 'fpv', 'length']) assert.equal(raw.includes(x), false);
  assert.equal(w.logs().length, before + 1);
  assert.deepEqual([w.logs().at(-1).action, w.logs().at(-1).email], ['health', 'boss@umbrellaautomation.com']);
  // changing the unchecked one clears it, and the marks follow the new value
  await set(w, 'boss', N, 'Example-Router-09'); await set(w, 'boss', H, 'Example-Harbor-11');
  assert.deepEqual((await health(w, 'boss')).body.fields.map(f => f.id).sort(), [AC, G].sort());
});

test('health: licence keys, limits of short and old, and rows that no longer count', async () => {
  const w = world();
  w.docs.set('crm_rows/rowL', { client: 'MGD00001', section: 'apps', group: 'server', order: 1, v: { name: 'Example Charting' } });
  w.docs.set('crm_rows/rowL2', { client: 'MGD00001', section: 'apps', group: 'server', order: 2, v: { name: 'Example Office' } });
  await set(w, 'boss', 'MGD00001__rowL__pw', 'KEY-1'); await set(w, 'boss', 'MGD00001__rowL2__pw', 'KEY-1');
  assert.equal(w.docs.get('crm_secrets/MGD00001__rowL__pw').fp, null);
  await set(w, 'boss', A, '12345678901\u{1F600}'); await set(w, 'boss', G, '12345678901');          // 12 characters, 11 characters
  assert.deepEqual((await health(w, 'boss')).body.fields.map(f => [f.id, f.flags]), [[G, ['short']]]);
  const a = w.docs.get('crm_secrets/' + A); a.updatedAt = new Date(Date.now() - 360 * 86400_000);
  assert.equal((await health(w, 'boss')).body.fields.some(f => f.id === A), false);
  a.updatedAt = null; assert.deepEqual((await health(w, 'boss')).body.fields.find(f => f.id === A).flags, ['old']);
  // a deleted row, an old position id and a copy filed under another client are not counted
  w.docs.delete('crm_rows/rowG'); w.docs.set('crm_secrets/MGD00001__admin0__1__pw', { clientId: 'MGD00001', short: true });
  w.docs.set('crm_secrets/HLG00002__rowA__pw', { clientId: 'HLG00002', short: true });
  const r = await health(w, 'boss');
  assert.equal(r.body.total, 3); assert.deepEqual(r.body.fields.map(f => f.id), [A]);
});

test('health: admins only, refusals logged, and no answer when the log is down', async () => {
  const w = world();
  for (const who of ['tech', 'srv', 'reader']) { const r = await health(w, who); assert.equal(r.status, 403); assert.equal(r.body.error, 'admin_only'); assert.equal(r.body.fields, undefined); }
  assert.deepEqual([w.logs().at(-1).action, w.logs().at(-1).tried], ['refused', 'health']);
  for (const who of ['off', 'paused', 'kicked']) assert.ok([401, 403].includes((await health(w, who)).status), who);
  assert.equal((await call(w, null, '/secrets/health', {})).status, 401);
  w.failLog(true); assert.equal((await health(w, 'boss')).status, 500);
});

test('health: more than one read can hold is said, not hidden', async () => {
  const w = world(), many = n => Array.from({ length: n }, (_, i) => ({ id: 'MGD00001__r' + i + '__pw', clientId: 'MGD00001', updatedAt: new Date(), short: true, fp: 'f' + i, fpv: 1 }));
  w.db.allSecrets = async max => many(Math.min(max, 25000)); w.db.allRows = async max => Array.from({ length: Math.min(max, 20000) }, (_, i) => ({ id: 'r' + i, client: 'MGD00001', section: 'devices', group: 'basic', v: {} }));
  const r = await health(w, 'boss');
  assert.equal(r.body.truncated, true); assert.equal(r.body.fields.length, 20000);
});

test('reading a whole collection: pages by name, asks only for the named fields, stops at the limit', async () => {
  const real = globalThis.fetch, asked = [];
  const names = Array.from({ length: 7 }, (_, i) => 'projects/p/databases/(default)/documents/crm_secrets/s' + i);
  globalThis.fetch = async (u, o) => {
    const q = JSON.parse(o.body).structuredQuery; asked.push(q);
    const from = q.startAt ? names.indexOf(q.startAt.values[0].referenceValue) + 1 : 0;
    return new Response(JSON.stringify(names.slice(from, from + q.limit).map(name => ({ document: { name, fields: {} } }))));
  };
  try {
    assert.equal((await queryAll({ FIREBASE_PROJECT_ID: 'p' }, 't', 'crm_secrets', { pageSize: 3, fields: ['clientId', 'v.name'] })).length, 7);
    assert.deepEqual(asked.map(q => q.limit), [3, 3, 3]);
    assert.deepEqual(asked[0].select, { fields: [{ fieldPath: 'clientId' }, { fieldPath: 'v.name' }] });
    asked.length = 0;
    assert.equal((await queryAll({ FIREBASE_PROJECT_ID: 'p' }, 't', 'crm_secrets', { pageSize: 3, max: 5 })).length, 5);
    assert.deepEqual(asked.map(q => q.limit), [3, 2]); assert.equal(asked[0].select, undefined);
  } finally { globalThis.fetch = real; }
});

test('row checks: missing row, row of another client, column that is not a password', async () => {
  const w = world();
  const cases = [
    ['MGD00001__gone__pw', 404, 'no_row'],
    ['MGD00001__rowH__pw', 403, 'wrong_client'],           // rowH belongs to HLG00002
    ['MGD00001__rowG__user', 403, 'not_password'],         // a plain column
    ['MGD00001__rowC__pw', 403, 'not_password'],           // contacts has no password column
    ['MGD00001__profile-MGD00001__pw', 403, 'not_password'],
  ];
  for (const [id, status, code] of cases) {
    for (const r of [await reveal(w, 'boss', id), await reveal(w, 'boss', id, 'copy'), await set(w, 'boss', id, 'v')]) {
      assert.equal(r.status, status, id); assert.equal(r.body.error, code, id);
    }
  }
  assert.equal(w.logs().filter(l => l.action === 'refused').length, cases.length * 3);
  assert.ok(![...w.docs.keys()].some(k => k.startsWith('crm_secrets/')));
});

test('malformed ids are refused on every route before anything is read', async () => {
  const w = world();
  let reads = 0; const get = w.db.get; w.db.get = async p => { if (!p.startsWith('loadout_') && !p.startsWith('crm_members')) reads++; return get(p); };
  for (const id of ['MGD00001__rowG', 'MGD00001__rowG__pw__x', 'MGD00001___rowG__pw', 'MGD00001__accounts0__0__3', '../x', 'MGD00001__ro/wG__pw', 42]) {
    assert.equal((await reveal(w, 'boss', id)).status, 400, String(id));
    assert.equal((await set(w, 'boss', id, 'v')).status, 400, String(id));
  }
  for (const clientId of ['A__B', '', '../x', 'x'.repeat(41)]) assert.equal((await call(w, 'boss', '/secrets/list', { clientId })).status, 400, clientId);
  assert.equal(reads, 0);
  assert.equal((await set(w, 'boss', G, 'x'.repeat(2001))).status, 400);
  assert.equal((await set(w, 'boss', G, '')).status, 400);
  assert.equal((await reveal(w, 'boss', G, 'peek')).status, 400);
  assert.equal((await reveal(w, 'boss', G)).status, 404);              // well formed, nothing stored
});

test('old position-id secrets are left alone and never listed or revealed', async () => {
  const w = world();
  const old = 'MGD00001__accounts0__0__3';
  w.docs.set('crm_secrets/' + old, Object.assign({ clientId: 'MGD00001', group: 'basic', label: 'x' }, await encryptValue(env, old + '|MGD00001|basic', 'Example-Old')));
  const r = await call(w, 'boss', '/secrets/list', { clientId: 'MGD00001' });
  assert.ok(!r.body.secrets.some(s => s.id === old));
  assert.equal((await reveal(w, 'boss', old)).status, 400);
  assert.ok(w.docs.has('crm_secrets/' + old));
});

test('row moved to another group by an admin: the new group reads it, the old one cannot, no re-encryption', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77');
  assert.equal((await reveal(w, 'srv', A)).body.value, 'Example-Domain-77');
  assert.equal((await reveal(w, 'tech', A)).status, 403);
  const before = structuredClone(w.docs.get('crm_secrets/' + A));
  w.docs.get('crm_rows/rowA').group = 'general';                       // the admin's move (rules: admin only)
  w.addHistory('rowA', 'change', 'general');
  assert.equal((await reveal(w, 'tech', A)).body.value, 'Example-Domain-77');
  const r = await reveal(w, 'srv', A);
  assert.equal(r.status, 403); assert.equal(r.body.error, 'locked');
  assert.deepEqual(w.docs.get('crm_secrets/' + A), before);             // still the same ciphertext
  assert.equal(w.logs().at(-1).group, 'general');                       // the log names the group as it is now
});

test('a ciphertext copied onto another id does not decrypt, and reveals nothing', async () => {
  const w = world();
  await set(w, 'boss', G, 'Example-Front-01');
  await set(w, 'boss', A, 'Example-Domain-77');
  const g = w.docs.get('crm_secrets/' + G);
  w.docs.set('crm_secrets/' + A, Object.assign({}, w.docs.get('crm_secrets/' + A), { ct: g.ct, iv: g.iv }));
  const r = await reveal(w, 'boss', A);
  assert.equal(r.status, 500);
  assert.ok(!JSON.stringify(r.body).includes('Example'));
});

test('deleted row: list omits it, reveal and set refused and logged, the secret is kept; an admin restore brings it back', async () => {
  const w = world();
  await set(w, 'boss', G, 'Example-Front-01');
  const row = w.docs.get('crm_rows/rowG');
  w.docs.delete('crm_rows/rowG'); w.addHistory('rowG', 'delete', 'general');
  let r = await call(w, 'tech', '/secrets/list', { clientId: 'MGD00001' });
  assert.ok(!r.body.secrets.some(s => s.id === G));
  for (const x of [await reveal(w, 'tech', G), await reveal(w, 'boss', G, 'copy'), await set(w, 'boss', G, 'v')]) { assert.equal(x.status, 404); assert.equal(x.body.error, 'no_row'); }
  assert.equal(w.logs().filter(l => l.action === 'refused').length, 3);
  assert.ok(w.docs.has('crm_secrets/' + G));
  w.docs.set('crm_rows/rowG', row); w.addHistory('rowG', 'restore', 'general');
  assert.equal((await reveal(w, 'tech', G)).body.value, 'Example-Front-01');
  r = await call(w, 'tech', '/secrets/list', { clientId: 'MGD00001' });
  assert.equal(r.body.secrets.find(s => s.id === G).set, true);
});

test('admin restore of a deleted row into another group: the new group reads it', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77');
  w.docs.delete('crm_rows/rowA'); w.addHistory('rowA', 'delete', 'server');
  w.docs.set('crm_rows/rowA', Object.assign(structuredClone(ROWS.rowA), { group: 'general' })); w.addHistory('rowA', 'restore', 'general');
  assert.equal((await reveal(w, 'tech', A)).body.value, 'Example-Domain-77');
});

test('a deleted row re-created by a non-admin in another group does not open its old password', async () => {
  const w = world();
  await set(w, 'boss', A, 'Example-Domain-77');
  w.docs.delete('crm_rows/rowA'); w.addHistory('rowA', 'delete', 'server');
  // what the 4a rules allow a tech holding General: create crm_rows/rowA again, in General, as "add"
  w.docs.set('crm_rows/rowA', Object.assign(structuredClone(ROWS.rowA), { group: 'general' }));
  w.addHistory('rowA', 'add', 'general', new Date(Date.now() + 1000));
  let r = await reveal(w, 'tech', A);
  assert.equal(r.status, 403); assert.equal(r.body.error, 'needs_admin');
  assert.ok(!JSON.stringify(r.body).includes('Example-Domain-77'));
  assert.equal((await reveal(w, 'tech', A, 'copy')).status, 403);
  assert.equal((await set(w, 'tech', A, 'overwrite')).status, 403);
  r = await call(w, 'tech', '/secrets/list', { clientId: 'MGD00001' });
  assert.deepEqual(r.body.secrets.find(s => s.id === A), { id: A, set: true, needsAdmin: true });
  assert.equal(w.logs().filter(l => l.action === 'refused' && l.reason === 'needs_admin').length, 3);
  // an admin can still open it, and setting it again stamps the new group
  assert.equal((await reveal(w, 'boss', A)).body.value, 'Example-Domain-77');
  assert.equal((await set(w, 'boss', A, 'Example-Domain-78')).status, 200);
  assert.equal((await reveal(w, 'tech', A)).body.value, 'Example-Domain-78');
  // if the history cannot be read, a group mismatch fails closed
  w.docs.get('crm_rows/rowA').group = 'basic';
  w.db.historyOf = async () => { throw new Error('down'); };
  assert.equal((await reveal(w, 'tech', A)).status, 403);
});

test('refused: switched off, no default, paused, signed out everywhere, no token, other origin, other email domain', async () => {
  const w = world();
  await set(w, 'boss', G, 'v');
  for (const who of ['off', 'nodefault', 'paused', 'stranger']) assert.equal((await reveal(w, who, G)).status, 403, who);
  assert.equal((await reveal(w, 'kicked', G)).status, 401);
  assert.equal((await call(w, null, '/secrets/reveal', { id: G, action: 'reveal' })).status, 401);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: G, action: 'reveal' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: G, action: 'reveal' }, { claims: { email: 'boss@gmail.com' } })).status, 403);
  assert.equal((await call(w, 'boss', '/secrets/reveal', { id: G, action: 'reveal' }, { claims: { email_verified: false } })).status, 403);
  for (const who of ['off', 'paused', 'kicked']) assert.notEqual((await set(w, who, G, 'x')).status, 200, who);
});

test('log first: the log entry is written before the value goes back, and a log failure reveals nothing', async () => {
  const w = world();
  await set(w, 'boss', G, 'Example-Front-01');
  const write = w.db.write; let logged = false;
  w.db.write = async ws => { await write(ws); if (ws.some(x => x.path.startsWith('crm_reveal_log/') && x.data.action === 'reveal')) logged = true; };
  const r = await reveal(w, 'tech', G);
  assert.equal(r.body.value, 'Example-Front-01'); assert.ok(logged);
  w.db.write = write;
  w.failLog(true);
  for (const x of [await reveal(w, 'tech', G), await reveal(w, 'boss', G, 'copy')]) {
    assert.equal(x.status, 500);
    assert.ok(!JSON.stringify(x.body).includes('Example-Front-01'));
  }
  // a set whose log cannot be written stores nothing either
  assert.equal((await set(w, 'boss', A, 'Example-Domain-77')).status, 500);
  assert.equal(w.docs.has('crm_secrets/' + A), false);
});

test('reveal cap: the 31st reveal in 10 minutes is refused, logged as limit, and alerts once', async () => {
  const w = world();
  const sent = [];
  w.deps.fetch = async (url, opts) => { sent.push(JSON.parse(opts.body)); return new Response('{}', { status: 200 }); };
  const e = Object.assign({}, env, { RESEND_API_KEY: 'test', ALERT_TO: 'owner@umbrellaautomation.com', SENDER_FROM: 'crm@example.test' });
  await call(w, 'tech', '/secrets/set', { id: G, value: 'v' }, { e });
  const go = async () => (await call(w, 'tech', '/secrets/reveal', { id: G, action: 'reveal' }, { e })).status;
  for (let i = 0; i < 30; i++) assert.equal(await go(), 200, 'reveal ' + (i + 1));
  assert.equal(await go(), 429);
  assert.equal((await call(w, 'tech', '/secrets/reveal', { id: G, action: 'copy' }, { e })).status, 429);
  assert.equal(sent.length, 1);                       // one alert per window, not one per refusal
  assert.match(sent[0].subject, /tech@umbrellaautomation\.com hit the reveal limit/);
  const limits = w.logs().filter(x => x.action === 'limit');
  assert.equal(limits.length, 2); assert.equal(limits[0].rowId, 'rowG');
  // a fresh window opens again
  w.docs.set('crm_rate/tech', { windowStart: new Date(Date.now() - 11 * 60_000), count: 99 });
  assert.equal(await go(), 200);
});
