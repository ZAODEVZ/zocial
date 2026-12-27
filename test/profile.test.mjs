import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { verifyMessage } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { fingerprint, handle, jpegSize } from '../supabase/functions/zocial/core.mjs';
import { badName, EMPTY, namesFrom, notYours, fit, fitLink, fitSong, removeText, saveText, SITE } from '../supabase/functions/zocial/profile.mjs';

let db; const q = async (sql, args) => (await db.query(sql, args)).rows;
before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  for (const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
});
const jpeg = (width, height, fill = 1, length = 200) => { const b = new Uint8Array(length).fill(fill); b.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]); return b; };
const b64 = (b) => Buffer.from(b).toString('base64');
const contract = '0x81db723b6769aaf2380c45062580fc73ad050d99', authors = new Map(), empty = new Set(), files = new Map(), onBase = new Map(), smart = new Set();
let clock = Date.UTC(2026, 11, 27);
const v = async (sql, args) => (await q(`select ${sql} as v`, args))[0].v;
let list = namesFrom('');
const deps = {
  namesOf: (who) => list(who), hidden: async () => ({ posts: [], people: [] }),
  sweep: async () => { for (const { hash } of await q('select hash from photos where taken_down_at is not null and file_gone_at is null')) { files.delete(hash); await q('update photos set file_gone_at = now() where hash=$1', [hash]); } },
  contract, now: () => clock, canLike: async (who) => !empty.has(who), authorOf: async (p) => authors.get(p) ?? null, photoOf: async (p) => onBase.get(p) ?? null,
  signed: async (address, message, signature) => smart.has(address + message + signature) || verifyMessage({ address, message, signature }).catch(() => false),
  find: async (hash) => { const [r] = await q('select taken_down_at, post_id from photos where hash=$1', [hash]); return r ? { down: r.taken_down_at !== null, loose: r.post_id === null } : null; },
  save: async (hash, bytes, post) => { files.set(hash, bytes); await q('insert into photos (hash, post_id, bytes) values ($1,$2,$3) on conflict (hash) do update set post_id = excluded.post_id', [hash, post, bytes.length]); },
  profileOf: (who) => v('profile_of($1)', [who]), profiles: (who) => v('profiles_of($1)', [who]), profileFind: (w) => v('profile_find($1)', [w]),
  profileSave: (p) => v('profile_save($1,$2,$3,$4,$5)', [p.who, p.n, p.at, p.signature, p.values]), profileReport: (who, r) => v('profile_report($1,$2)', [who, r]),
  profilePicture: async (hash, bytes) => { files.set(hash, bytes); await q('insert into photos (hash, bytes) values ($1,$2) on conflict do nothing', [hash, bytes.length]); },
  profileTidy: async (l) => { for (const h of await v('profile_loose($1)', [l])) { files.delete(h); await q('delete from photos where hash=$1', [h]); } },
};
const call = async (method, path, body) => { const r = await handle(new Request('http://x/functions/v1/zocial' + path, { method, body: body && JSON.stringify(body) }), deps); return [r.status, await r.json()]; };
function person() {
  const wallet = privateKeyToAccount(generatePrivateKey()), who = wallet.address.toLowerCase(); let n = 0;
  const p = { who, wallet, async make(values, over = {}) { const a = { who, n: n + 1, at: clock, values: values && { ...EMPTY, ...values }, ...over }; return { ...a, signature: await (over.by ?? wallet).signMessage({ message: (values ? saveText : removeText)({ ...a, contract }) }), by: undefined }; },
    async save(values, over = {}) { const r = await call('POST', '/profile', { ...(await p.make(values, over)), ...over.after }); if (r[0] === 201) n = r[1].n; return r; }, get: async () => { const { may, ...r } = (await call('GET', '/profile?who=' + who))[1]; p.may = may; return r; } };
  return p;
}

test('a profile is saved, read alone, in a list and by name, changed and removed', async () => {
  const p = person(), all = { name: 'Low End', bio: 'I mix at night.', place: 'Lusaka', links: ['https://thezao.com/', 'https://a.example/me'], song: 'https://audius.co/practice/back-room', pin: 7, face: '', cover: '' };
  authors.set(7, p.wallet.address);
  assert.deepEqual(await p.get(), { n: 0, hidden: false, profile: null });
  assert.deepEqual(await p.save(all), [201, { ok: true, n: 1 }]);
  assert.deepEqual(await p.get(), { n: 1, hidden: false, profile: all });
  assert.deepEqual((await call('GET', `/profiles?who=${p.who},0x${'11'.repeat(20)}`))[1].profiles, { [p.who]: all });
  assert.deepEqual(Object.keys((await call('GET', '/profiles?q=low'))[1].profiles), [p.who]); assert.deepEqual((await call('GET', '/profiles?q=%25%25'))[1].profiles, {});
  assert.equal((await p.save({ name: 'High End' }))[0], 201); assert.equal((await p.get()).profile.bio, '');
  assert.equal((await p.save(null))[0], 201); assert.deepEqual(await p.get(), { n: 3, hidden: false, profile: null });
  assert.deepEqual((await call('GET', '/profiles?q=high'))[1].profiles, {});
});
test('the wallet reads every value before it signs', () => {
  const t = saveText({ contract, who: '0x' + 'ab'.repeat(20), at: clock, n: 4, values: { ...EMPTY, name: 'Ada', links: ['https://a.example/'], pin: 3 } });
  for (const x of ['Name: Ada', 'Links: https://a.example/', 'Post on top: No. 3', 'Picture: none', 'moves no money', `Site: ${SITE}`, 'Change number: 4', 'Time: 2026-12-27T00:00:00.000Z']) assert.ok(t.includes(x), x);
  assert.ok(!/\u2014/.test(t));
});
test('an old or repeated change does nothing, even after removing', async () => {
  const p = person(), first = await p.make({ name: 'First' });
  assert.equal((await call('POST', '/profile', first))[0], 201);
  assert.equal((await call('POST', '/profile', first))[0], 201); assert.equal((await p.get()).n, 1); // the very same one again, when the answer got lost
  const second = await p.make({ name: 'Second' }, { n: 2 }); assert.equal((await call('POST', '/profile', second))[0], 201);
  assert.equal((await call('POST', '/profile', first))[0], 409); assert.equal((await p.get()).profile.name, 'Second');
  assert.equal((await call('POST', '/profile', await p.make({ name: 'Other' }, { n: 2 })))[0], 409); // the same number, another change
  assert.equal((await call('POST', '/profile', await p.make({ name: 'Far' }, { n: 9 })))[0], 409);
  assert.equal((await call('POST', '/profile', await p.make(null, { n: 3 })))[0], 201);
  assert.equal((await call('POST', '/profile', second))[0], 409); assert.equal((await p.get()).profile, null);
});
test('nobody can save for another wallet, change what was signed, or use another site or time', async () => {
  const p = person(), thief = person();
  assert.equal((await p.save({ name: 'Ada' }, { by: thief.wallet }))[0], 403);
  assert.equal((await p.save({ name: 'Ada' }, { after: { who: thief.who } }))[0], 403);
  assert.equal((await p.save({ name: 'Ada' }, { after: { values: { ...EMPTY, name: 'Not Ada' } } }))[0], 403);
  assert.equal((await p.save({ name: 'Ada' }, { after: { n: 2 } }))[0], 403);
  assert.equal((await p.save({ name: 'Ada' }, { after: { values: null } }))[0], 403); // saving can never be turned into removing
  const a = await p.make({ name: 'Ada' }); a.signature = await p.wallet.signMessage({ message: saveText({ ...a, contract }).replace(SITE, 'https://evil.example') }); assert.equal((await call('POST', '/profile', a))[0], 403);
  assert.equal((await p.save({ name: 'Ada' }, { at: clock - 16 * 60_000 }))[0], 400); assert.equal((await p.save({ name: 'Ada' }, { at: clock + 16 * 60_000 }))[0], 400);
  empty.add(p.who); assert.equal((await p.save({ name: 'Ada' }))[0], 403); empty.delete(p.who);
  for (const bad of [null, {}, { who: p.who }, 'x', { ...a, signature: '0x' }, { ...a, values: { name: 'x' } }, { ...a, values: { ...EMPTY, links: 'x' } }]) assert.equal((await call('POST', '/profile', bad))[0], 400);
  assert.equal((await p.save({}))[0], 400); assert.equal((await p.get()).profile, null);
});
test('a smart wallet, whose signature is long and checked on Base, works too', async () => {
  const who = '0x' + 'cd'.repeat(20), a = { who, n: 1, at: clock, values: { ...EMPTY, name: 'Passkey' }, signature: '0x' + 'ab'.repeat(900) };
  assert.equal((await call('POST', '/profile', a))[0], 403); smart.add(who + saveText({ ...a, contract }) + a.signature); assert.equal((await call('POST', '/profile', a))[0], 201);
});
test('names: plain ones pass, and ones made to look like somebody else do not', () => {
  for (const good of ['Zaal', 'IMan Afrikah', 'José', 'Ngũgĩ', "O'Brien", 'DJ 2-Tone', '李小龙', 'Иван', 'محمد', 'राम', 'さくら Rock', 'Low End 🎧', 'A. B. Ade', 'Foxface 9', 'Oxbow', 'Beth', 'Cafe Noir']) assert.equal(badName(good), '', good);
  for (const bad of ['Zааl', 'ZaaI\u200b'.replace('\u200b', '✅'), 'аса', 'zaal.eth', 'thezao.com', '0x1234…abcd', 'Ada 0x1234', 'Ada 0X12', 'ada Ox12ab', 'ada eth', 'ada_eth', 'a1b2..c3d4', 'f734 0000 1111 2222 a8ea', 'No. 1', 'Ｚaal', '𝐙aal', 'ᴢaal', 'Ｚ', '...', 'Z\u0337aal', 'x'.repeat(31), 'Zaal ✓', 'Zaal ☑', '<b>x</b>', 'zɑal']) assert.ok(badName(bad.normalize('NFC')), bad);
});
test('hidden characters never get through, in any field', async () => {
  const p = person();
  for (const [k, x] of [['name', 'Ad\u200ba'], ['name', '\u202Elaaz'], ['bio', 'hi\u2066there'], ['bio', 'two\nlines'], ['place', 'Lus\u00ADaka'], ['bio', 'x\u{E0041}'], ['name', ' Ada']]) { assert.equal((await p.save({ [k]: x }))[0], 400, k + JSON.stringify(x)); assert.ok(fit({ ...EMPTY, [k]: x }).values, 'the app mends it before signing'); }
  assert.equal(fit({ ...EMPTY, bio: ' a\u200b  b\nc ' }).values.bio, 'a b c'); assert.equal(fit({ ...EMPTY, bio: 'I ❤️ music' }).values.bio, 'I ❤️ music'); assert.equal(fit({ ...EMPTY, bio: 'pаypal' }).at, 'bio'); assert.equal(fit({ ...EMPTY, bio: 'Привет from Lusaka' }).at, undefined);
  assert.equal(fit({ ...EMPTY, bio: 'x'.repeat(161) }).at, 'bio'); assert.equal(fit({ ...EMPTY, place: 'x'.repeat(41) }).at, 'place');
});
test('links: only plain https, songs only from where we can play them', () => {
  assert.equal(fitLink('thezao.com'), 'https://thezao.com/'); assert.equal(fitLink('https://A.example/Me?x=1'), 'https://a.example/Me?x=1');
  for (const bad of ['http://a.example', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pw@a.example', 'https://a.example:8443', 'https://127.0.0.1', 'https://[::1]/', 'https://localhost', 'https://xn--80ak6aa92e.com', 'https://аpple.com', 'https://a.example/ b', 'https://a.example/' + 'x'.repeat(200), 'mailto:a@b.example']) assert.equal(fitLink(bad), '', bad);
  assert.equal(fit({ ...EMPTY, links: ['a.example', 'nope'] }).at, 'links'); assert.equal(fit({ ...EMPTY, links: ['a.example', 'b.example', 'c.example', 'd.example', 'e.example'] }).at, 'links');
  assert.equal(fitSong('https://audius.co/a/b'), 'https://audius.co/a/b'); assert.ok(fitSong('https://www.songchainn.com/song/0b7c0b7c-0000-4000-8000-000000000000'));
  for (const bad of ['https://audius.co/a', 'https://audius.co/a/playlist', 'https://evil.example/audius.co/a', 'https://open.spotify.com/track/x']) assert.equal(fitSong(bad), '', bad);
});
test('pictures: kept only when they are the ones that were signed, clean and small, and let go when nothing shows them', async () => {
  const p = person(), face = jpeg(480, 480, 3), cover = jpeg(1500, 500, 4), fh = await fingerprint(face), ch = await fingerprint(cover), pictures = { face: b64(face), cover: b64(cover) };
  assert.equal((await p.save({ face: fh }))[0], 400); // never sent
  assert.equal((await p.save({ face: fh }, { after: { pictures: { face: b64(cover) } } }))[0], 415); assert.equal((await p.save({ face: fh }, { after: { pictures: { face: b64(jpeg(480, 480, 9)) } } }))[0], 403);
  assert.equal((await p.save({ face: fh }, { after: { pictures: { face: b64(new TextEncoder().encode('<svg onload=alert(1)>')) } } }))[0], 415); assert.equal((await p.save({ face: fh }, { after: { pictures: { face: '***' } } }))[0], 413);
  const big = jpeg(480, 480, 3, 200_001); assert.equal((await p.save({ face: await fingerprint(big) }, { after: { pictures: { face: b64(big) } } }))[0], 413);
  const noted = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 6, 71, 80, 83, 0, ...face.slice(2)]); assert.ok(jpegSize(noted)); assert.equal((await p.save({ face: await fingerprint(noted) }, { after: { pictures: { face: b64(noted) } } }))[0], 415); // still says where it was taken
  assert.equal(files.size, 0);
  assert.equal((await p.save({ face: fh, cover: ch }, { after: { pictures } }))[0], 201); assert.deepEqual([...files.keys()].sort(), [fh, ch].sort());
  assert.equal((await p.save({ name: 'Same face', face: fh }))[0], 201); assert.deepEqual([...files.keys()], [fh]); // no need to send it again, and the cover is let go
  onBase.set('5', '0x' + fh); const r = await handle(new Request('http://x/photo?post=5', { method: 'POST', body: face }), deps); assert.equal(r.status, 201); // the same picture in a post
  assert.equal((await p.save(null))[0], 201); assert.ok(files.has(fh)); // the post still shows it
  const other = person(), g = jpeg(480, 480, 7), gh = await fingerprint(g); await other.save({ face: gh }, { after: { pictures: { face: b64(g) } } });
  await q('update photos set taken_down_at = now() where hash=$1', [gh]); assert.equal((await other.get()).profile.face, ''); assert.equal((await other.save({ face: gh }, { after: { pictures: { face: b64(g) } } }))[0], 410);
  await other.save(null); assert.equal((await q('select 1 from photos where hash=$1', [gh])).length, 1);
});
test('taking a picture down also throws the file away, on the next visit by anyone', async () => {
  const p = person(), g = jpeg(480, 480, 8), h = await fingerprint(g); await p.save({ face: h }, { after: { pictures: { face: b64(g) } } }); assert.ok(files.has(h));
  await q('update photos set taken_down_at = now() where hash=$1', [h]); assert.equal((await call('GET', '/hidden'))[0], 200); assert.ok(!files.has(h));
  const [row] = await q('select file_gone_at from photos where hash=$1', [h]); assert.ok(row.file_gone_at); assert.equal((await p.save({ name: 'Ada', face: h }, { after: { pictures: { face: b64(g) } } }))[0], 410); assert.ok(!files.has(h));
  const was = deps.sweep; deps.sweep = async () => { throw new Error('storage is down'); }; assert.equal((await call('GET', '/hidden'))[0], 200); deps.sweep = was; // the list still comes
});
test('names that are kept: every look-alike is refused, and ordinary names are not', () => {
  for (const n of ['Zaal', 'zaal', 'ZAAL', 'ZaaI', 'Zaa1', 'Z4al', 'Žaal', 'Zaał', 'Zaaal', 'Zzaall', 'Z a a l', 'Z.a.a.l', 'Z-aal', 'Zaal Official', 'The Real Zaal', 'ZaalOfficial', 'realzaal', 'Zaal99', '🔥Zaal🔥', 'Заал', 'BetterCallZaal', 'Better Call Zaal', 'better.call.zaaI', 'bettercallzaal2', 'IMan Afrikah', 'iman afrikah', 'lman Afr1kah', 'ImanAfrikah', 'Iman.Afrikah', 'IMan Afrikaah', 'The IMan Afrikah']) assert.match(notYours(n), /kept for (Zaal|IMan Afrikah)/, n);
  for (const n of ['ZAO', 'The ZAO', 'TheZAO', 'the zao', 'Z.A.O', 'ZA0', 'ZAO CreatorZ', 'ZAO Support', 'ZAOSupport', 'zaosupport', 'Zocial', 'Z0cial', 'Zociai', 'Zocial Team', 'zocialhelp', 'Zaal from the ZAO']) assert.match(notYours(n, ['Zaal']), /kept for The ZAO/, n);
  for (const n of ['You', 'YOU', 'y0u', 'Me', 'm e', 'None']) assert.match(notYours(n), /confuse/, n);
  for (const n of ['', 'Zaalberg', 'Zall', 'Zara O', 'Zaoui', 'Iman', 'IMan', 'Afrika', 'Imani Africa', 'Mee', 'Youssef', 'Low End', 'Amelia', 'Social Club', 'Studio Late', 'Night Desk', 'Ciao', '李小龙', 'Иван', 'You and Me']) assert.equal(notYours(n), '', n);
});
test('a kept name is saved only by an exact wallet on the list, and the list is empty until someone fills it in', async () => {
  const p = person(), other = person(); assert.equal((await p.save({ name: 'IMan Afrikah' }))[0], 403); assert.equal((await p.get()).profile, null); assert.deepEqual(p.may, []);
  list = namesFrom(JSON.stringify({ 'IMan Afrikah': [p.wallet.address], ZAO: [p.who], Zaal: ['0x12…ab', 'zaal.eth'] })); // capitals in the address make no difference
  await p.get(); assert.deepEqual(p.may, ['IMan Afrikah']); assert.equal((await p.save({ name: 'IMan Afrikah' }))[0], 201);
  assert.equal((await p.save({ name: 'Zaal' }))[0], 403); assert.equal((await p.save({ name: 'ZAO' }))[0], 403); // one name does not open another, and ours open for nobody
  assert.equal((await other.save({ name: 'IMan Afrikah' }))[0], 403); assert.equal((await other.save({ name: 'lman Afrikah' }))[0], 403);
  assert.equal((await other.save({ name: 'IMan Afrikah' }, { after: { who: p.who } }))[0], 403); // naming the right wallet without its signature
  for (const bad of ['{', 'null', '[]', '"x"', '{"Zaal":"0x' + 'aa'.repeat(20) + '"}', undefined]) assert.deepEqual(namesFrom(bad)('0x' + 'aa'.repeat(20)), []);
  list = namesFrom(''); assert.equal((await p.save({ name: 'IMan Afrikah', bio: 'x' }))[0], 403); assert.equal((await p.save(null))[0], 201);
});
test('only your own post can be on top', async () => {
  const p = person(); authors.set(20, '0x' + 'aa'.repeat(20)); assert.equal((await p.save({ name: 'x1', pin: 20 }))[0], 403); assert.equal((await p.save({ name: 'x1', pin: 999 }))[0], 403);
});
test('report and the hidden list cover profiles', async () => {
  const p = person(); assert.equal((await call('POST', '/profile-report', { who: p.who, reason: 'spam' }))[0], 404); await p.save({ name: 'Findable' });
  for (let i = 0; i < 2; i++) assert.equal((await call('POST', '/profile-report', { who: p.who, reason: 'spam' }))[0], 201);
  assert.deepEqual(await q('select reason, times from profile_reports where who=$1', [p.who]), [{ reason: 'spam', times: 2 }]); assert.equal((await call('POST', '/profile-report', { who: p.who, reason: 'x' }))[0], 400);
  for (const kind of ['profile', 'person']) {
    await q('insert into hidden (kind, value) values ($1,$2)', [kind, p.who]);
    assert.deepEqual(await p.get(), { n: 1, hidden: true, profile: null }); assert.deepEqual((await call('GET', '/profiles?who=' + p.who))[1].profiles, {}); assert.deepEqual((await call('GET', '/profiles?q=findable'))[1].profiles, {});
    assert.equal((await p.save({ name: 'Again' }))[0], 403); await q('delete from hidden where value=$1', [p.who]);
  }
  await q('insert into hidden (kind, value) values ($1,$2)', ['profile', p.who]); assert.equal((await p.save(null))[0], 201); // removing it always works
  await assert.rejects(q(`insert into hidden (kind, value) values ('profile','someone')`));
});
test('twenty changes an hour, and removing still works after that', async () => {
  const p = person(); for (let i = 0; i < 20; i++) assert.equal((await p.save({ name: 'N' + i }))[0], 201); assert.equal((await p.save({ name: 'Too many' }))[0], 429); assert.equal((await p.save(null))[0], 201);
});
test('a browser cannot touch the tables or the functions directly', async () => {
  for (const role of ['anon', 'authenticated']) for (const sql of ['select * from profiles', 'select * from profile_reports', `select profile_save('0x${'aa'.repeat(20)}',1,1,'0x','{"name":"x"}')`, `select profiles_of('{}')`, `select profile_find('a')`, `select profile_loose('{}')`]) {
    await db.exec('set role ' + role); try { await assert.rejects(db.query(sql), /permission denied/, `${role}: ${sql}`); } finally { await db.exec('reset role'); }
  }
  assert.deepEqual(await q(`select relname from pg_class where relname in ('profiles','profile_reports') and not relrowsecurity`), []);
});
