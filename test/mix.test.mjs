import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { forToday, mix, takeTurns } from '../src/mix.js';
import { battles, feed, forFeed, forget } from '../supabase/functions/zocial/find.mjs';
import { pictureOf, small } from '../src/snap.js';
beforeEach(forget);
test('nobody gets more than two in a row while someone else has something to say, and nothing is lost', () => {
  assert.equal(takeTurns([...'aaaabac'], (x) => x).join(''), 'aabaaca'); assert.equal(takeTurns([...'aaa'], (x) => x).join(''), 'aaa'); assert.deepEqual(takeTurns([], (x) => x), []);
});
test('songs: every one once, artists take turns, another order tomorrow', () => {
  const s = [...'aaabbc'].map((artist, i) => ({ artist, i }));
  for (let d = 0; d < 9; d++) { const t = forToday(s, d); assert.equal(new Set(t.map((x) => x.i)).size, 6); assert.equal(new Set(t.slice(0, 3).map((x) => x.artist)).size, 3); }
  assert.notDeepEqual(forToday(s, 1), forToday(s, 2)); assert.deepEqual(forToday([], 3), []);
});
test('songs and battles go between posts, and everything is there', () => {
  assert.deepEqual(mix([1, 2, 3, 4, 5], ['s', 't'], ['b']), [1, 2, 's', 3, 4, 'b', 5, 't']); assert.equal(mix([1], ['s'], [], { song: true })[0], 's'); assert.deepEqual(mix([], ['s', 't', 'u'], ['b']), ['s', 't', 'b', 'u']);
});
const B = (o = {}) => ({ url: 'https://wavewarz.info/battles/1', live: false, winnerSide: 'artist2', createdAt: '2026-12-26T05:00:00Z', factors: { pollVotesArtist1: 1, pollVotesArtist2: 2 }, artist1: { name: 'One', artistName: 'A', albumArtUrl: 'https://x.y/a.jpg', volumeSol: 9 }, artist2: { name: 'Two', artistName: 'B', albumArtUrl: 'https://x.y/b.jpg', volumeSol: 1 }, ...o });
test('battles: the winner is who WaveWarZ says, not who traded more', () => {
  const [b] = battles([B()]); assert.equal(b.won, 2); assert.deepEqual(b.votes, [1, 2]); assert.equal(b.sides[0].sol, 9);
  assert.equal(battles([B({ winnerSide: null })]).length, 0); assert.equal(battles([B({ winnerSide: null, live: true })])[0].won, 0); assert.equal(battles([B({ factors: null })])[0].votes, null);
  assert.equal(battles([B({ url: 'https://evil.example/' }), B({ artist2: B().artist1 }), B({ createdAt: 'x' }), B({ artist1: { ...B().artist1, albumArtUrl: 'http://x' } }), null, {}]).length, 0);
});
test('feed: at most four songs from one artist, and one list may be down', async () => {
  const song = (artist, plays) => ({ artist, plays, cover: 'c' }); assert.equal(forFeed([...Array(9)].map((_, i) => song('a', i))).length, 4); assert.equal(forFeed([{ artist: 'a', plays: 1, cover: '' }]).length, 0);
  const deps = (bad) => ({ now: () => 1, look: async (u) => { if (bad.some((x) => u.includes(x))) throw new Error('down'); return u.includes('wavewarz') ? { battles: [B()] } : { ok: true, data: [] }; } });
  assert.equal((await feed(deps(['sparkz']))).body.battles.length, 1); forget(); assert.equal((await feed(deps(['sparkz', 'wavewarz']))).status, 502);
});
test('pictures: only safe addresses, small ones where the host has them', () => {
  assert.equal(small('https://imagedelivery.net/abc/def/original'), 'https://imagedelivery.net/abc/def/w=168'); assert.equal(small('https://x.y/a b.png?q=1&w=9', 24), 'https://wsrv.nl/?url=https%3A%2F%2Fx.y%2Fa%2520b.png%3Fq%3D1%26w%3D9&w=24&we&output=webp&q=80'); assert.equal(small('http://x.y/a.png'), ''); assert.equal(small('javascript:alert(1)'), ''); assert.equal(small(undefined), '');
  assert.equal(pictureOf({ links: ['https://github.com/a', 'https://m.example/a.PNG'] }), 'https://m.example/a.PNG'); assert.equal(pictureOf({ links: ['https://github.com/a'] }), '');
});
