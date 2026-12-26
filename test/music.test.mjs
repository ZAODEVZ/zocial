import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as music from '../src/music.js';
import { clock, fromAudius, fromSongchainn, lookup, plain, playable, search } from '../src/music.js';
import { songOf } from '../src/text.js';
const ID = '94e4377c-bb84-4bea-8b3f-324e1aded3e5';
const row = { id: ID, title: 'Jewellry', artist_name: 'C3DDC3SSION', audio_url: 'https://x.r2.dev/a.mp3' };
const track = { id: 'BRk4obp', title: 'Designer', permalink: '/lui/designer', user: { name: 'LUI' }, is_streamable: true, access: { stream: true } };
const answer = (f) => { globalThis.fetch = async (u) => { const r = f(String(u)); if (r instanceof Error) throw r; return { ok: true, json: async () => r }; }; };

test('knows songs on songchainn.com, the old address, and Audius', () => {
  for (const h of ['www.songchainn.com', 'songchainn.com', 'songchainn.xyz']) { assert.equal(playable(`https://${h}/song/${ID}`).key, ID); assert.equal(songOf(`https://${h}/song/${ID}`).site, 'SONGCHAINN'); }
  assert.deepEqual(playable('https://audius.co/lui/designer'), { kind: 'Audius', key: 'lui/designer' });
  for (const no of ['https://audius.co/lui', 'https://audius.co/lui/playlist/x', 'https://audius.co.evil.com/a/b', 'https://songchainn.com/artist/1', 'https://youtu.be/abc', 'http://audius.co/a/b']) assert.equal(playable(no), null, no);
});
test('what is typed cannot change the question', () => {
  assert.equal(plain('  a),id.eq.1&select=*  '), 'a id eq 1 select'); assert.equal(plain('Beyoncé 日本'), 'Beyoncé 日本'); assert.equal(plain('***'), '');
});
test('leaves out songs that cannot be played', () => {
  assert.equal(fromAudius(track).url, 'https://audius.co/lui/designer');
  assert.equal(fromAudius({ ...track, access: { stream: false } }), null); assert.equal(fromAudius({ ...track, permalink: '//evil.com/x' }), null); assert.equal(fromAudius(undefined), null);
  assert.equal(fromSongchainn({ ...row, audio_url: 'http://x/a.mp3' }), null); assert.equal(fromSongchainn(undefined), null);
});
test('looks in both, or one, and one being down does not stop the other', async () => {
  const asked = []; answer((u) => { asked.push(u); return u.includes('audius') ? { data: [track] } : [row]; });
  assert.deepEqual((await search('je')).songs.map((s) => s.site), ['SONGCHAINN', 'Audius']);
  asked.length = 0; await search('je', 'Audius'); assert.equal(asked.length, 1);
  answer((u) => (u.includes('audius') ? new Error('down') : [row]));
  const r = await search('je'); assert.equal(r.songs.length, 1); assert.deepEqual(r.missing, ['Audius']);
});
test('a failed lookup can be tried again, a good one is kept', async () => {
  let n = 0; const url = 'https://audius.co/someone/again';
  answer(() => { n++; return new Error('down'); }); await assert.rejects(lookup(url));
  answer(() => { n++; return { data: { ...track, permalink: '/someone/again' } }; });
  assert.equal((await lookup(url)).title, 'Designer'); await lookup(url); assert.equal(n, 2);
});
test('time reads as minutes and seconds', () => { assert.equal(clock(79), '1:19'); assert.equal(clock(5), '0:05'); assert.equal(clock(NaN), '0:00'); });
test('Sparkz songs come through our server, play by their named link, and show once', async () => {
  const s = { site: 'Sparkz', title: 'SPARK', artist: 'IMan Afrikah', url: 'https://www.songchainn.com/iman-afrikah/spark', cover: 'https://x.r2.dev/c.png', long: 0, audio: 'https://x.r2.dev/s.mp3' }, asked = [];
  music.use('https://api.test'); answer((u) => { asked.push(u); return u.startsWith('https://api.test') ? { found: [s] } : u.includes('audius') ? { data: [] } : [{ ...row, title: 'Spark', artist_name: 'IMAN AFRIKAH' }]; });
  assert.deepEqual((await search('spark')).songs, [s]); assert.equal(playable(s.url).key, 'iman-afrikah/spark'); assert.equal(playable('https://songchainn.com/artist/1'), null);
  assert.equal((await lookup('https://songchainn.com/iman-afrikah/big-moves')).title, 'SPARK'); assert.ok(asked.at(-1).endsWith('/find?song=iman-afrikah%2Fbig-moves')); music.use('');
});
