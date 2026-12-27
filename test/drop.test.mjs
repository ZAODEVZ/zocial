import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BANDS, bandsOf } from '../src/decks.js';
import * as songs from '../src/songs.js';
import { count, meter, report } from '../src/streams.js';
import { chars, MAX_CHARS, songOf } from '../src/text.js';
const row = { id: '10', title: 'ME', artist: '7ROO7H', artist_slug: '7roo7h', song_slug: 'me', audio_url: 'https://x.r2.dev/a.wav', artwork: 'https://x.r2.dev/a.jpg', plays: 5 };
const uuid = '94e4377c-bb84-4bea-8b3f-324e1aded3e5';
const feed = (list) => { globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ songs: list }) }); songs.use('https://test.example'); };

test('the list: only songs that can be played and linked, the most played first', async () => {
  feed([row, { ...row, id: uuid, song_slug: 'two', title: 'Two', plays: 50 }, { ...row, song_slug: 'bad', audio_url: 'http://x/a.mp3' }, { ...row, song_slug: '../x' }, { ...row, id: 'a b' }]);
  assert.deepEqual((await songs.all()).map((s) => s.title), ['Two', 'ME']);
});
test('a song is found by both kinds of link, and counted under its own number', async () => {
  feed([row, { ...row, id: uuid, song_slug: 'two' }]);
  assert.equal((await songs.find('https://songchainn.com/7roo7h/me#t=12')).id, '10'); assert.equal((await songs.find(`https://www.songchainn.com/song/${uuid}`)).id, uuid);
  assert.equal(await songs.idOf('https://www.songchainn.com/7roo7h/me'), '10'); assert.equal(await songs.idOf('https://www.songchainn.com/7roo7h/gone'), '');
  for (const no of ['https://audius.co/a/b', 'https://songchainn.com.evil.com/a/b', 'https://www.songchainn.com/artist/3', undefined]) assert.equal(await songs.find(no), null);
});
test('a bad connection can be tried again', async () => {
  globalThis.fetch = async () => { throw new Error('offline'); }; songs.use('https://test.example'); await assert.rejects(songs.all()); await new Promise((r) => setTimeout(r));
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ songs: [row] }) }); assert.equal((await songs.all()).length, 1);
});
test('the start goes into the link and comes back out, and only for these songs', () => {
  const line = songs.lineFor({ title: 'ME', artist: '7ROO7H', url: 'https://www.songchainn.com/7roo7h/me', from: 72.8 });
  assert.equal(line, 'ME by 7ROO7H https://www.songchainn.com/7roo7h/me#t=72'); const s = songOf(line); assert.equal(s.site, 'SONGCHAINN'); assert.equal(songs.startOf(s.url), 72); assert.equal(songs.bare(s.url), 'https://www.songchainn.com/7roo7h/me');
  for (const no of ['https://www.songchainn.com/7roo7h/me', 'https://audius.co/a/b#t=5', 'https://www.songchainn.com/7roo7h/me#t=99999', 'https://www.songchainn.com/7roo7h/me#t=-1']) assert.equal(songs.startOf(no), null, no);
  assert.ok(!songs.lineFor({ title: 'x'.repeat(70), artist: 'y', url: 'https://www.songchainn.com/y/x', from: 0 }).includes(' ')); assert.ok(chars(line) < MAX_CHARS / 3);
});
test('search takes any order and no accents', () => {
  const l = [{ title: 'Beyoncé Night', artist: 'IMan Afrikah' }, { title: 'Spark', artist: 'N6A' }];
  assert.equal(songs.match(l, 'afrikah beyonce').length, 1); assert.equal(songs.match(l, '').length, 2); assert.equal(songs.match(l, 'zzz').length, 0);
});
test('a play counts once after 30 seconds heard. Skipping and waiting add nothing', () => {
  let n = 0, t = 100, at = 0; const m = meter(() => n++), hear = (s) => { for (let i = 0; i < s * 4; i++) { t += .25; at += .25; m.at(at, t); } };
  m.reset(); hear(20); at = 150; t += .25; m.at(at, t); t += 900; hear(8); assert.equal(n, 0); hear(300); assert.equal(n, 1); m.reset(); at = 0; hear(29); assert.equal(n, 1); hear(3); assert.equal(n, 2);
});
test('a song that goes round by itself is one stream. Started again by a person it is another', async () => {
  const run = async (again) => {
    const sent = []; songs.use('https://test.example'); globalThis.fetch = async (u) => { sent.push(u); return { ok: true, status: 200 }; };
    const a = new EventTarget(); a.currentTime = 0; let t = 1000; const real = performance.now; performance.now = () => t;
    const hear = async (s) => { for (let i = 0; i < s * 4; i++) { t += 250; a.currentTime += .25; a.dispatchEvent(new Event('timeupdate')); } await new Promise((r) => setTimeout(r, 5)); };
    try { count(a, () => `https://www.songchainn.com/song/${uuid}`, { again }); a.dispatchEvent(new Event('loadstart')); for (let i = 0; i < 20; i++) { await hear(40); a.dispatchEvent(new Event('ended')); a.currentTime = 120; } } finally { performance.now = real; }
    return sent.length;
  };
  assert.equal(await run(false), 1); assert.equal(await run(true), 20);
});
test('the report names the song and Zocial, tries again when the server fails, and stops when refused', async () => {
  const sent = []; let codes = [503, 200]; songs.use('https://test.example'); globalThis.fetch = async (u, o) => { sent.push([u, JSON.parse(o.body)]); const status = codes.shift(); return { ok: status === 200, status }; };
  assert.equal(await report('10', { wait: 0 }), true); assert.equal(sent.length, 2); assert.equal(sent[0][0], 'https://test.example/feed/play'); assert.equal(sent[1][1].song, '10'); assert.equal(sent[1][1].player, 'zocial'); assert.equal(sent[0][1].at, sent[1][1].at);
  codes = [400, 200]; assert.equal(await report('10', { wait: 0 }), false); assert.equal(sent.length, 3);
});
test('the bands move on a hit, rest on a steady sound, and stay between 0 and 1', () => {
  const bins = new Uint8Array(512).fill(90), avg = new Float32Array(BANDS).fill(.3), out = new Float32Array(BANDS); for (let i = 0; i < 400; i++) bandsOf(bins, avg, out); assert.ok(Math.max(...out) < .05);
  bins.fill(255, 0, 4); bandsOf(bins, avg, out); assert.ok(out[0] > .4); assert.ok(out[13] < .05); bins.fill(255); for (let i = 0; i < 9; i++) bandsOf(bins, avg, out); assert.ok(out.every((v) => v >= 0 && v <= 1));
});
