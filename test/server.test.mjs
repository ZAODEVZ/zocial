import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { fingerprint, handle, jpegSize, MAX_PHOTO } from '../supabase/functions/zocial/core.mjs';

// The smallest file that passes as a JPEG of this size, padded to the length asked for.
const jpeg = (width, height, length = 200, fill = 1) => { const b = new Uint8Array(length).fill(fill); b.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]); return b; };
let db;
before(async () => {
  db = new PGlite(); // a real Postgres, in memory
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  for (const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
});
const files = new Map(), onBase = new Map();
const q = async (sql, args) => (await db.query(sql, args)).rows;
const deps = {
  photoOf: async (post) => (onBase.has(post) ? onBase.get(post) : null),
  find: async (hash) => { const [r] = await q('select taken_down_at from photos where hash=$1', [hash]); return r ? { down: r.taken_down_at !== null } : null; },
  save: async (hash, bytes, post) => { files.set(hash, bytes); await q('insert into photos (hash, post_id, bytes) values ($1,$2,$3) on conflict do nothing', [hash, post, bytes.length]); },
  report: async (post, reason) => { await q('select report_post($1,$2)', [post, reason]); },
  hidden: async () => { const r = await q('select kind, value from hidden'); return { posts: r.filter((x) => x.kind === 'post').map((x) => x.value), people: r.filter((x) => x.kind === 'person').map((x) => x.value) }; },
};
const send = async (method, path, body) => { const r = await handle(new Request('http://x/functions/v1/zocial' + path, { method, body }), deps); return [r.status, r.status === 204 ? null : await r.json()]; };

test('takes a photo only when the post on Base carries its fingerprint', async () => {
  const good = jpeg(800, 600), hash = await fingerprint(good);
  assert.equal((await send('POST', '/photo?post=1', good))[0], 404); // no such post yet
  onBase.set('1', '0x' + hash); onBase.set('2', '');
  assert.equal((await send('POST', '/photo?post=2', good))[0], 403); // a post without a photo
  assert.equal((await send('POST', '/photo?post=1', jpeg(800, 600, 200, 9)))[0], 403); // another photo
  assert.equal(files.size, 0);
  assert.deepEqual(await send('POST', '/photo?post=1', good), [201, { hash }]);
  assert.deepEqual(await send('POST', '/photo?post=1', good), [200, { hash }]); // again, no harm
  assert.deepEqual(await q('select post_id, bytes from photos'), [{ post_id: 1, bytes: 200 }]);
});
test('refuses what is not a photo, too big, too wide, or for no post', async () => {
  assert.equal((await send('POST', '/photo?post=1', new TextEncoder().encode('<svg onload=alert(1)>')))[0], 415);
  assert.equal((await send('POST', '/photo?post=1', new Uint8Array([0xff, 0xd8, 0xff, 0xd9])))[0], 415);
  assert.equal((await send('POST', '/photo?post=1', jpeg(9000, 10)))[0], 415);
  assert.equal((await send('POST', '/photo?post=1', jpeg(10, 10, MAX_PHOTO + 1)))[0], 413);
  assert.equal((await send('POST', '/photo?post=0', jpeg(10, 10)))[0], 400);
  assert.equal((await send('POST', '/photo?post=1%3Bdrop', jpeg(10, 10)))[0], 400);
  assert.deepEqual(jpegSize(jpeg(1600, 900)), { width: 1600, height: 900 });
});
test('a photo we took down cannot be sent again', async () => {
  const bad = jpeg(50, 50, 300), hash = await fingerprint(bad); onBase.set('3', '0x' + hash);
  assert.equal((await send('POST', '/photo?post=3', bad))[0], 201);
  await q('update photos set taken_down_at = now() where hash=$1', [hash]);
  assert.equal((await send('POST', '/photo?post=3', bad))[0], 410);
  assert.deepEqual(await send('GET', '/photo?hash=' + hash), [200, { state: 'down' }]);
  assert.deepEqual(await send('GET', '/photo?hash=' + '0'.repeat(64)), [200, { state: 'none' }]);
});
test('reports are counted in one row, and bad ones are refused', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await send('POST', '/report', '{"post":1,"reason":"spam"}'))[0], 201);
  assert.deepEqual(await q('select post_id, reason, times from reports'), [{ post_id: 1, reason: 'spam', times: 3 }]);
  for (const bad of ['{"post":1,"reason":"x"}', '{"post":"1 or 1","reason":"spam"}', 'nope', 'null']) assert.equal((await send('POST', '/report', bad))[0], 400);
  assert.equal((await send('POST', '/report', '{"post":99,"reason":"spam"}'))[0], 404);
});
test('gives the hidden list, and the database refuses a malformed one', async () => {
  await q(`insert into hidden (kind, value) values ('post','7'), ('person','0x${'ab'.repeat(20)}')`);
  assert.deepEqual(await send('GET', '/hidden'), [200, { posts: ['7'], people: ['0x' + 'ab'.repeat(20)] }]);
  await assert.rejects(q(`insert into hidden (kind, value) values ('person','someone')`));
});
test('a browser cannot touch the tables or the report function directly', async () => {
  for (const role of ['anon', 'authenticated']) for (const sql of ['select * from photos', 'select * from hidden', 'select * from reports', `insert into hidden values ('post','1')`, `select report_post(1,'spam')`]) {
    await db.exec('set role ' + role);
    try { await assert.rejects(db.query(sql), /permission denied/, `${role}: ${sql}`); } finally { await db.exec('reset role'); }
  }
  const open = await q(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`);
  assert.deepEqual(open, []);
  assert.deepEqual(await q('select public, file_size_limit, allowed_mime_types from storage.buckets order by id'), [{ public: true, file_size_limit: MAX_PHOTO, allowed_mime_types: ['image/jpeg'] }, { public: false, file_size_limit: MAX_PHOTO, allowed_mime_types: ['image/jpeg'] }]); // photos, then stories, which is closed
});
test('answers a browser on another site, and nothing else is there', async () => {
  assert.equal((await send('OPTIONS', '/photo'))[0], 204);
  assert.equal((await send('GET', '/photo'))[0], 400); assert.equal((await send('POST', '/hidden', 'x'))[0], 404);
});
test('a Farcaster person or post can be hidden, and nothing else gets into that list', async () => {
  const key = `42:0x${'cd'.repeat(20)}`; await q(`insert into hidden (kind, value) values ('person','fid:123'), ('post','${key}')`);
  const [, h] = await send('GET', '/hidden'); assert.ok(h.people.includes('fid:123') && h.posts.includes(key));
  for (const [k, v] of [['person', 'fid:0'], ['person', 'fid:12x'], ['post', '42:0xzz'], ['post', 'fid:123']]) await assert.rejects(q(`insert into hidden (kind, value) values ('${k}','${v}')`));
});
