import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { verifyMessage } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { handle } from '../supabase/functions/zocial/core.mjs';
import { allowText, deviceOf, EVERYONE, likeText, newKey, offText, sign } from '../supabase/functions/zocial/likes.mjs';

let db; const q = async (sql, args) => (await db.query(sql, args)).rows;
before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  for (const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
});
const contract = '0x81db723b6769aaf2380c45062580fc73ad050d99', A = '0x' + 'aa'.repeat(20), B = '0x' + 'bb'.repeat(20);
const authors = new Map([[1, A], [2, A], [3, B]]), base = new Map(), empty = new Set();
for (let i = 100; i < 420; i++) authors.set(i, A);
let clock = Date.UTC(2026, 11, 25);
const deps = {
  contract, now: () => clock, signed: (address, message, signature) => verifyMessage({ address, message, signature }).catch(() => false),
  canLike: async (who) => !empty.has(who), authorOf: async (p) => authors.get(p) ?? null, onBase: async (p, who) => base.get(p + who) ?? 0,
  allow: async (a) => (await q('select allow_likes($1,$2,$3,$4,$5) as v', [a.who, a.person, a.device, a.until, a.signature]))[0].v,
  allowed: async (who, device) => (await q('select person, until_ms from allowed where who=$1 and device=$2 and off_at is null', [who, device])).map((r) => ({ person: r.person, until: Number(r.until_ms) })),
  like: async (l) => (await q('select like_post($1,$2,$3,$4,$5,$6) as v', [l.post, l.who, l.kind, l.at, l.device, l.signature]))[0].v,
  off: async (who, device) => { await q('select stop_likes($1,$2)', [who, device]); },
  counts: async (posts, who) => (await q('select like_counts($1,$2) as v', [posts, who]))[0].v,
};
const call = async (method, path, body) => { const r = await handle(new Request('http://x/functions/v1/zocial' + path, { method, body: body && JSON.stringify(body) }), deps); return [r.status, await r.json()]; };
async function person() {
  const wallet = privateKeyToAccount(generatePrivateKey()), key = await newKey(), device = await deviceOf(key), who = wallet.address.toLowerCase();
  const p = { wallet, key, device, who,
    allow: async (to, over = {}) => { const a = { who, person: to, device, until: clock + 80 * 864e5, ...over }; return call('POST', '/allow', { ...a, signature: await wallet.signMessage({ message: allowText({ ...a, contract }) }), ...over.after }); },
    like: async (post, kind, over = {}) => { const l = { who, post, kind, at: ++clock, ...over }; return call('POST', '/like', { ...l, device, signature: await sign(key, likeText({ ...l, contract })), ...over.after }); },
    off: async () => { const o = { who, device, at: ++clock }; return call('POST', '/off', { ...o, signature: await sign(key, offText({ ...o, contract })) }); } };
  return p;
}
const count = async (id, who = '') => (await call('GET', `/likes?ids=${id}${who && '&who=' + who}`))[1][id];

test('one approval covers that person only, and every like after it needs no wallet', async () => {
  const p = await person();
  assert.equal((await p.like(1, 1))[0], 403);
  assert.equal((await p.allow(A))[0], 201);
  assert.equal((await p.like(1, 1))[0], 201); assert.equal((await p.like(2, 3))[0], 201);
  assert.equal((await p.like(3, 1))[0], 403); // someone else's post
  assert.equal((await p.allow(EVERYONE))[0], 201); assert.equal((await p.like(3, 1))[0], 201);
  assert.deepEqual(await count(1, p.who), { n: [1, 0, 0, 0, 0, 0], mine: 1 });
});
test('changing and taking back count once, and an old like sent again does nothing', async () => {
  const p = await person(); await p.allow(EVERYONE); const n = async () => (await count(3))?.n;
  const start = await n(); await p.like(3, 2); assert.deepEqual(await n(), start.map((x, i) => x + (i === 1)));
  const at = clock; await p.like(3, 4); assert.deepEqual(await n(), start.map((x, i) => x + (i === 3)));
  assert.equal((await p.like(3, 2, { at }))[0], 409);
  await p.like(3, 0); assert.deepEqual(await n(), start);
  assert.deepEqual(await count(99), undefined);
});
test('nobody can like for a wallet that did not sign, or change what was signed', async () => {
  const p = await person(), thief = await person();
  assert.equal((await p.allow(A, { after: { person: EVERYONE } }))[0], 403);
  assert.equal((await p.allow(A, { after: { device: thief.device } }))[0], 403);
  assert.equal((await thief.allow(EVERYONE, { after: { who: p.who } }))[0], 403);
  await p.allow(EVERYONE);
  assert.equal((await thief.like(1, 1, { who: p.who }))[0], 403);
  assert.equal((await p.like(1, 1, { after: { kind: 2 } }))[0], 403);
  assert.equal((await p.like(1, 1, { after: { post: 2 } }))[0], 403);
});
test('off is for good on that device, even with the old approval sent again', async () => {
  const p = await person(); await p.allow(EVERYONE); assert.equal((await p.like(1, 1))[0], 201);
  assert.equal((await p.off())[0], 200);
  assert.equal((await p.like(2, 1))[0], 403); assert.equal((await p.allow(EVERYONE))[0], 410); assert.equal((await p.allow(A))[0], 410);
  assert.equal((await count(1, p.who)).mine, 1); // what was liked before stays
});
test('an approval ends, and cannot be made longer than it should be', async () => {
  const p = await person(), was = clock;
  assert.equal((await p.allow(A, { until: clock + 200 * 864e5 }))[0], 400); assert.equal((await p.allow(A, { until: clock - 1 }))[0], 400);
  await p.allow(A); clock += 81 * 864e5; assert.equal((await p.like(1, 1))[0], 403); clock = was;
});
test('a like already on Base is not counted twice, and an unused wallet is refused', async () => {
  const p = await person(); await p.allow(EVERYONE); base.set(1 + p.who, 2); assert.equal((await p.like(1, 1))[0], 409);
  const e = await person(); empty.add(e.who); assert.equal((await e.allow(A))[0], 403);
});
test('nonsense is refused', async () => {
  const p = await person(); await p.allow(EVERYONE);
  for (const [post, kind] of [[0, 1], [1.5, 1], ['1', 1], [1, 7], [1, -1], [1, '1']]) assert.equal((await p.like(post, kind))[0], 400);
  assert.equal((await p.like(999, 1))[0], 404); assert.equal((await p.like(1, 1, { at: clock - 6 * 60_000 }))[0], 400);
  for (const path of ['/allow', '/like', '/off']) for (const body of [null, {}, []]) assert.equal((await call('POST', path, body))[0], 400);
  for (const ids of ['', '1;drop', '0', Array.from({ length: 301 }, (_, i) => i + 1).join()]) assert.equal((await call('GET', '/likes?ids=' + ids))[0], 400);
});
test('one wallet cannot flood it', async () => {
  const p = await person(); await p.allow(EVERYONE);
  await q(`insert into likes (post_id, who, kind, at_ms, device, signature) select g, $1, 1, 1, $2, repeat('x',86) from generate_series(100,399) g`, [p.who, p.device]);
  assert.equal((await p.like(1, 1))[0], 429);
});
test('a browser cannot touch the like tables or functions directly', async () => {
  for (const role of ['anon', 'authenticated']) for (const sql of ['select * from likes', 'select * from allowed', `select like_counts(array[1::bigint], null)`, `select stop_likes('a','b')`]) {
    await db.exec('set role ' + role);
    try { await assert.rejects(db.query(sql), /permission denied/, `${role}: ${sql}`); } finally { await db.exec('reset role'); }
  }
});
