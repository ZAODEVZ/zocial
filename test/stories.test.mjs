import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { verifyMessage } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { handle } from '../supabase/functions/zocial/core.mjs';
import { askText, openText } from '../supabase/functions/zocial/casual.mjs';
import { deviceOf, newKey, sign } from '../supabase/functions/zocial/likes.mjs';
let db; const q = async (sql, args) => (await db.query(sql, args)).rows, files = new Map();
before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  for (const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
});
const contract = '0x81db723b6769aaf2380c45062580fc73ad050d99'; let clock = Date.UTC(2027, 0, 2);
const one = async (sql, args) => (await q(sql, args))[0].v;
const deps = {
  contract, now: () => clock, canLike: async () => true, signed: (address, message, signature) => verifyMessage({ address, message, signature }).catch(() => false),
  casualOpen: (a) => one('select casual_open($1,$2,$3,$4) v', [a.who, a.device, a.until, a.signature]),
  casualMay: async (who, d, now) => (await q('select 1 from casual_devices where who=$1 and device=$2 and off_at is null and until_ms>$3', [who, d, now])).length > 0,
  casualFriend: (who, f, on, at) => one('select casual_friend($1,$2,$3,$4) v', [who, f, on, at]),
  storyWrite: async (s) => { const file = s.bytes && crypto.randomUUID() + '.jpg'; if (file) files.set(file, s.bytes); const id = Number(await one('select casual_story_write($1,$2,$3,$4,$5) v', [s.who, s.text, file, s.to, s.at])); if (id < 1 && file) files.delete(file); return id === -1 ? 'slow' : id === -2 ? 'full' : id; },
  storyList: (who) => one('select casual_story_list($1) v', [who]),
  storyLook: (who, id, heart) => one('select casual_story_look($1,$2,$3) v', [who, id, heart]),
  storyViewers: (who, id) => one('select casual_story_viewers($1,$2) v', [who, id]),
  storyReport: (who, id, reason) => one('select casual_story_report($1,$2,$3) v', [who, id, reason]),
  storyRemove: async (who, id) => (await q('delete from casual_stories where id=$1 and who=$2 returning id', [id, who])).length > 0,
};
const call = async (method, path, body) => { const r = await handle(new Request('http://x/functions/v1/zocial' + path, { method, body: body && JSON.stringify(body) }), deps); return [r.status, await r.json()]; };
const person = async () => {
  const wallet = privateKeyToAccount(generatePrivateKey()), who = wallet.address.toLowerCase(), key = await newKey(), device = await deviceOf(key), until = clock + 30 * 864e5;
  assert.equal((await call('POST', '/casual-open', { who, device, until, signature: await wallet.signMessage({ message: openText({ contract, who, device, until }) }) }))[0], 201);
  const p = { who }; p.signed = async (what, body = {}) => { const a = { who, what, at: ++clock, body, device }; return { ...a, signature: await sign(key, askText({ ...a, contract })) }; };
  p.ask = async (what, body) => call('POST', what === 'story' ? '/casual-story' : '/casual', await p.signed(what, body));
  p.sees = async () => (await p.ask('stories'))[1].stories; p.ids = async () => (await p.sees()).map((s) => s.id); return p;
};
const anyone = async () => (await call('GET', '/stories'))[1].stories.map((s) => s.id);
const jpeg = fs.readFileSync('practice/square.jpg'), photo = jpeg.toString('base64');
const put = async (p, body) => { const [code, got] = await p.ask('story', { text: '', to: 'everyone', ...body }); assert.equal(code, 201, got.error); return got.id; };

test('each story is seen only by who it is for, and ends after 24 hours', async () => {
  const [a, friend, other] = [await person(), await person(), await person()], all = await put(a, { text: 'all' }), close = await put(a, { text: 'close', to: 'friends', photo });
  await a.ask('friend', { person: friend.who, on: true });
  assert.deepEqual(await a.ids(), [all, close]); assert.deepEqual(await friend.ids(), [all, close]); assert.deepEqual(await other.ids(), [all]); assert.deepEqual(await anyone(), [all]);
  assert.match((await friend.sees())[1].file, /^[0-9a-f-]{36}\.jpg$/);
  await a.ask('friend', { person: friend.who, on: false }); assert.deepEqual(await friend.ids(), [all]);
  await q("update casual_stories set created_at = now() - interval '23 hours 59 minutes' where id = $1", [all]); assert.deepEqual(await other.ids(), [all]);
  await q("update casual_stories set created_at = now() - interval '24 hours 1 minute' where id = $1", [all]); assert.deepEqual(await anyone(), []); assert.deepEqual(await a.ids(), [close]);
  assert.equal((await other.ask('look', { id: all }))[0], 404); await a.ask('unstory', { id: close });
});
test('views and hearts: counted once, only the writer sees them, never your own', async () => {
  const [a, b, c] = [await person(), await person(), await person()], id = await put(a, { text: 'look' }), secret = await put(a, { text: 'friends', to: 'friends' });
  for (let i = 0; i < 3; i++) assert.equal((await b.ask('look', { id }))[0], 200);
  await c.ask('look', { id, heart: true }); await c.ask('look', { id }); // looking again keeps the heart
  assert.equal((await a.ask('look', { id }))[0], 404); assert.equal((await c.ask('look', { id: secret }))[0], 404);
  const mine = (await a.sees()).find((s) => s.id === id), theirs = (await c.sees()).find((s) => s.id === id);
  assert.deepEqual([mine.views, mine.hearts], [2, 1]); assert.ok(!('views' in theirs) && !('hearts' in theirs)); assert.deepEqual([theirs.seen, theirs.heart], [true, true]);
  assert.deepEqual((await a.ask('viewers', { id }))[1].viewers, [{ who: c.who, heart: true }, { who: b.who, heart: false }]); assert.deepEqual((await b.ask('viewers', { id }))[1].viewers, []);
  await c.ask('look', { id, heart: false }); assert.equal((await a.sees()).find((s) => s.id === id).hearts, 0);
  await a.ask('unstory', { id }); assert.equal((await q('select 1 from casual_story_views where story_id=$1', [id])).length, 0); await a.ask('unstory', { id: secret });
});
test('refuses what is not a story, and leaves no file behind', async () => {
  const a = await person(), had = files.size, bad = async (code, body) => assert.equal((await a.ask('story', { text: '', to: 'everyone', ...body }))[0], code, JSON.stringify(body).slice(0, 50));
  await bad(400, {}); await bad(400, { text: ' \u200B ' }); await bad(400, { text: 'x', to: 'me' }); await bad(400, { text: 'x'.repeat(281) }); await bad(400, { text: 'x', photo: 5 });
  await bad(415, { photo: btoa('<svg onload=alert(1)>') }); await bad(415, { photo: '***' });
  await bad(413, { photo: Buffer.concat([jpeg, Buffer.alloc(510_000)]).toString('base64') }); await bad(413, { photo: 'A'.repeat(800_000) });
  assert.equal(files.size, had);
  const s = await a.signed('story', { text: 'one', to: 'everyone', photo }); assert.equal((await call('POST', '/casual-story', { ...s, body: { ...s.body, to: 'friends' } }))[0], 403);
  assert.equal((await call('POST', '/casual-story', s))[0], 201); assert.equal((await call('POST', '/casual-story', s))[0], 409); assert.equal(files.size, had + 1);
});
test('twenty at once, and only your own can be deleted', async () => {
  const [a, b] = [await person(), await person()]; let id; for (let i = 0; i < 20; i++) id = await put(a, { text: 'n' + i });
  const [code, { error }] = await a.ask('story', { text: 'more', to: 'everyone' }); assert.equal(code, 429); assert.match(error, /20 stories up/);
  assert.equal((await b.ask('unstory', { id }))[0], 404); assert.equal((await a.ask('unstory', { id }))[0], 200); await put(a, { text: 'room again' });
});
test('report: only what you can see, and the public cannot reach the tables', async () => {
  const [a, b] = [await person(), await person()], open = await put(a, { text: 'o' }), close = await put(a, { text: 'c', to: 'friends' });
  const anon = async (id) => (await call('POST', '/casual-report', { id, reason: 'spam', story: true }))[0];
  assert.deepEqual([await anon(open), await anon(open), await anon(close), (await b.ask('report', { id: close, reason: 'hate', story: true }))[0]], [201, 201, 404, 404]);
  assert.deepEqual(await q('select story_id, reason, times from casual_story_reports'), [{ story_id: open, reason: 'spam', times: 2 }]);
  for (const t of ['casual_stories', 'casual_story_views', 'casual_story_reports']) for (const r of ['anon', 'authenticated']) assert.equal(await one('select has_table_privilege($1,$2,$3) v', [r, 'public.' + t, 'select']), false);
  for (const f of ['casual_story_list(text)', 'casual_story_viewers(text,bigint)', 'casual_story_look(text,bigint,boolean)', 'casual_story_write(text,text,text,text,bigint)']) assert.equal(await one("select has_function_privilege('anon',$1,'execute') v", [f]), false);
  assert.equal(await one("select public v from storage.buckets where id='stories'"), false);
});
