import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { verifyMessage } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { handle } from '../supabase/functions/zocial/core.mjs';
import { askText, openText } from '../supabase/functions/zocial/casual.mjs';
import { deviceOf, newKey, sign } from '../supabase/functions/zocial/likes.mjs';
let db; const q = async (sql, args) => (await db.query(sql, args)).rows;
before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  for (const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
});
const contract = '0x81db723b6769aaf2380c45062580fc73ad050d99'; let clock = Date.UTC(2026, 11, 26);
const deps = {
  contract, now: () => clock, canLike: async () => true, signed: (address, message, signature) => verifyMessage({ address, message, signature }).catch(() => false),
  casualOpen: async (a) => (await q('select casual_open($1,$2,$3,$4) v', [a.who, a.device, a.until, a.signature]))[0].v,
  casualMay: async (who, d, now) => (await q('select 1 from casual_devices where who=$1 and device=$2 and off_at is null and until_ms>$3', [who, d, now])).length > 0,
  casualOff: async (who, d) => { await q('update casual_devices set off_at=now() where who=$1 and device=$2', [who, d]); },
  casualWrite: async (p) => { const id = Number((await q('select casual_write($1,$2,$3,$4,$5) v', [p.who, p.text, p.to, p.channel, p.at]))[0].v); return id === -1 ? 'slow' : id; },
  casualRemove: async (who, id) => (await q('delete from casual_posts where id=$1 and who=$2 returning id', [id, who])).length > 0,
  casualReport: async (who, id, reason) => (await q('select casual_report($1,$2,$3) v', [who, id, reason]))[0].v,
  casualFriend: async (who, f, on, at) => (await q('select casual_friend($1,$2,$3,$4) v', [who, f, on, at]))[0].v,
  casualFriends: async (who) => (await q('select friend from casual_friends where who=$1 and on_list', [who])).map((r) => r.friend),
  casualFeed: async (f) => (await q('select casual_feed($1,$2,$3,$4,$5) v', [f.who, f.before, f.channel, f.author, f.limit]))[0].v,
};
const call = async (method, path, body) => { const r = await handle(new Request('http://x/functions/v1/zocial' + path, { method, body: body && JSON.stringify(body) }), deps); return [r.status, await r.json()]; };
const person = async (go = true) => {
  const wallet = privateKeyToAccount(generatePrivateKey()), who = wallet.address.toLowerCase(), key = await newKey(), device = await deviceOf(key), until = clock + 30 * 864e5;
  const p = { who, key, device, start: async (by = wallet) => call('POST', '/casual-open', { who, device, until, signature: await by.signMessage({ message: openText({ contract, who, device, until }) }) }) };
  p.signed = async (what, body = {}) => { const a = { who, what, at: ++clock, body, device }; return { ...a, signature: await sign(key, askText({ ...a, contract })) }; };
  p.ask = async (what, body) => call('POST', '/casual', await p.signed(what, body));
  p.sees = async (body = {}) => (await p.ask('feed', body))[1].posts.map((x) => x.text);
  if (go) assert.equal((await p.start())[0], 201); return p;
};
const anyone = async (query = '') => (await call('GET', '/casual' + query))[1].posts.map((x) => x.text);

test('each post is seen only by who it is for', async () => {
  const [a, friend, other] = [await person(), await person(), await person()];
  for (const [text, to, channel] of [['all', 'everyone'], ['close', 'friends'], ['mine', 'me'], ['beat', 'channel', 'beats']]) assert.equal((await a.ask('write', { text, to, ...(channel && { channel }) }))[0], 201);
  assert.equal((await a.ask('friend', { person: friend.who, on: true }))[0], 200);
  assert.deepEqual(await a.sees(), ['beat', 'mine', 'close', 'all']); assert.deepEqual(await friend.sees(), ['close', 'all']);
  assert.deepEqual(await other.sees(), ['all']); assert.deepEqual(await anyone(), ['all']);
  for (const by of [other, friend]) assert.deepEqual(await by.sees({ channel: 'beats' }), ['beat']); assert.deepEqual(await anyone('?channel=beats'), ['beat']);
  assert.deepEqual(await other.sees({ author: a.who }), ['beat', 'all']); assert.deepEqual(await anyone('?author=' + a.who), ['beat', 'all']);
  await friend.ask('write', { text: 'not back', to: 'friends' }); assert.ok(!(await a.sees()).includes('not back')); // a list works one way
  await a.ask('friend', { person: friend.who, on: false }); assert.ok(!(await friend.sees()).includes('close'));
  assert.deepEqual((await a.ask('friends'))[1].friends, []);
});
test('deleting is real, and only for your own', async () => {
  const [a, b] = [await person(), await person()], [, { id }] = await a.ask('write', { text: 'oops', to: 'everyone' });
  assert.equal((await b.ask('remove', { id }))[0], 404); assert.equal((await a.ask('remove', { id }))[0], 200);
  assert.equal((await q('select 1 from casual_posts where id=$1', [id])).length, 0); assert.equal((await a.ask('remove', { id }))[0], 404);
});
test('nobody can speak or read as someone else', async () => {
  const [a, b] = [await person(), await person()]; await a.ask('write', { text: 'secret', to: 'me' });
  const s = await b.signed('feed'); assert.equal((await call('POST', '/casual', { ...s, who: a.who }))[0], 403);
  const again = { ...s, who: a.who }; again.signature = await sign(b.key, askText({ ...again, contract })); assert.equal((await call('POST', '/casual', again))[0], 403); // b's own key, a's name
  const w = await a.signed('write', { text: 'secret two', to: 'me' }); assert.equal((await call('POST', '/casual', { ...w, body: { ...w.body, to: 'everyone' } }))[0], 403);
  const c = await person(false); assert.equal((await c.ask('feed'))[0], 403); assert.equal((await c.start(privateKeyToAccount(generatePrivateKey())))[0], 403);
});
test('a request sent twice posts once, an old one is refused, and off means off', async () => {
  const a = await person(), w = await a.signed('write', { text: 'one', to: 'everyone' });
  assert.equal((await call('POST', '/casual', w))[0], 201); assert.equal((await call('POST', '/casual', w))[0], 409);
  const late = await a.signed('write', { text: 'late', to: 'everyone' }); clock += 6 * 60_000; assert.equal((await call('POST', '/casual', late))[0], 400);
  assert.equal((await a.ask('off'))[0], 200); assert.equal((await a.ask('feed'))[0], 403); assert.equal((await a.start())[0], 410);
});
test('refuses what is not a post, and too many of them', async () => {
  const a = await person();
  for (const body of [{ text: ' \u200B ', to: 'everyone' }, { text: 'x', to: 'nobody' }, { text: 'x', to: 'channel' }, { text: 'x', to: 'channel', channel: 'No Spaces' }, { text: 'x'.repeat(1001), to: 'me' }, { to: 'me' }]) assert.equal((await a.ask('write', body))[0], 400, JSON.stringify(body).slice(0, 60));
  assert.equal((await a.ask('write', { text: '😀'.repeat(1000), to: 'me' }))[0], 201);
  for (let i = 0; i < 59; i++) assert.equal((await a.ask('write', { text: 'n' + i, to: 'me' }))[0], 201);
  assert.equal((await a.ask('write', { text: 'more', to: 'me' }))[0], 429); assert.equal((await a.ask('hasOwnProperty'))[0], 400); assert.equal((await call('GET', '/casual?before=x'))[0], 400);
  const first = (await a.ask('feed'))[1].posts; assert.equal(first.length, 20); assert.equal((await a.ask('feed', { before: first.at(-1).id }))[1].posts[0].id, first.at(-1).id - 1);
  for (const p of first.slice(0, 10)) assert.equal((await a.ask('remove', { id: p.id }))[0], 200);
  assert.equal((await a.ask('write', { text: 'again', to: 'me' }))[0], 429, 'deleting does not make room for more');
  await q("update casual_writes set at = at - interval '61 minutes' where who = $1", [a.who]); assert.equal((await a.ask('write', { text: 'an hour later', to: 'me' }))[0], 201);
});
test('the public cannot reach the tables', async () => {
  for (const t of ['casual_writes', 'casual_posts', 'casual_friends', 'casual_devices']) for (const r of ['anon', 'authenticated']) assert.equal((await q('select has_table_privilege($1,$2,$3) v', [r, 'public.' + t, 'select']))[0].v, false);
  assert.equal((await q("select has_function_privilege('anon','casual_feed(text,bigint,text,text,integer)','execute') v"))[0].v, false);
});
test('report: only a post you can see, counted once per reason, and it goes with the post', async () => {
  const [a, friend, other] = [await person(), await person(), await person()], put = async (text, to) => (await a.ask('write', { text, to }))[1].id, [open, close, mine] = [await put('o', 'everyone'), await put('c', 'friends'), await put('m', 'me')];
  await a.ask('friend', { person: friend.who, on: true }); const anon = async (id, reason = 'spam') => (await call('POST', '/casual-report', { id, reason }))[0], by = async (p, id) => (await p.ask('report', { id, reason: 'hate' }))[0];
  assert.deepEqual([await anon(open), await anon(open), await anon(close), await anon(mine), await anon(99999)], [201, 201, 404, 404, 404]); assert.deepEqual([await by(friend, close), await by(other, close), await by(friend, mine)], [201, 404, 404]);
  for (const bad of [[open, 'x'], ['1 or 1', 'spam'], [null, 'spam']]) assert.equal(await anon(...bad), 400);
  assert.deepEqual(await q('select post_id, reason, times from casual_reports order by 1'), [{ post_id: open, reason: 'spam', times: 2 }, { post_id: close, reason: 'hate', times: 1 }]);
  await a.ask('remove', { id: open }); assert.equal((await q('select 1 from casual_reports')).length, 1);
  await db.exec('set role anon'); for (const sql of ['select * from casual_reports', `select casual_report(null, ${close}, 'spam')`]) await assert.rejects(db.query(sql), /permission denied/); await db.exec('reset role');
});
