import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { cut, feed, find, forget, hearths, library, songs, tools } from '../supabase/functions/zocial/find.mjs';
const S = { title: 'SPARK', artist: 'IMan Afrikah', embedUrl: 'https://www.songchainn.com/embed/iman-afrikah/spark', audioUrl: 'https://x.r2.dev/IMAN%20-%20SPARK.mp3' };
let asked, at; const deps = (f) => ({ now: () => at, look: async (u) => { asked.push(u); return f(u); } }), get = (q, d) => find(new URLSearchParams(q), d);
const sparkz = deps((u) => ({ ok: true, data: u.includes('listen') ? [{ name: 'IMan', songs: [S] }] : [{ slug: 'dj-zao', name: 'DJ ZAO', bio: 'Two decks.' }, { slug: '../x', name: 'Bad' }] }));
beforeEach(() => { forget(); asked = []; at = 1e12; });
test('finds songs and Hearths, asks Sparkz once in five minutes', async () => {
  assert.equal((await get('in=songs&q=iman spark', sparkz)).body.found[0].url, 'https://www.songchainn.com/iman-afrikah/spark'); assert.equal((await get('song=iman-afrikah/spark', sparkz)).body.found[0].title, 'SPARK');
  assert.equal((await get('song=nope/nope', sparkz)).status, 404); assert.deepEqual((await get('in=songs&q=zzz', sparkz)).body.found, []); assert.equal(asked.length, 1);
  assert.deepEqual((await get('in=hearths&q=decks', sparkz)).body.found, [{ title: 'DJ ZAO', about: 'Two decks.', url: 'https://trysparkz.com/c/dj-zao' }]);
  at += 6 * 60_000; await get('in=songs&q=spark', sparkz); assert.equal(asked.length, 3);
  at += 6 * 60_000; assert.equal((await get('in=songs&q=spark', deps(() => { throw new Error('down'); }))).body.found.length, 1); // the older list still works
});
test('tools: only ones with a page to open, and what is typed cannot change the question', async () => {
  const d = deps(() => ({ servers: [{ server: { name: 'a/b', title: 'Music', description: 'x', websiteUrl: 'https://a.example/' } }, { server: { name: 'c/d', repository: { url: 'https://github.com/c/d' } } }, { server: { name: 'e' } }, { server: { name: 'f', websiteUrl: 'javascript:alert(1)' } }, {}] }));
  assert.deepEqual((await get({ in: 'tools', q: 'mu&limit=9 #x' }, d)).body.found.map((t) => t.url), ['https://a.example/', 'https://github.com/c/d']); assert.ok(asked[0].includes('search=mu%20limit%209%20x&limit=30'));
});
test('a name from somewhere else never brings its own link', () => {
  const [t] = tools({ servers: [{ server: { name: 'a/b', title: 'Free ETH https://evil.example/claim now WWW.evil.example/x', websiteUrl: 'https://a.example/' } }] }); assert.equal(t.title, 'Free ETH now');
  assert.deepEqual(tools({ servers: [{ server: { name: 'https://evil.example/', websiteUrl: 'https://a.example/' } }] }), []);
});
test('refuses nonsense and says when it is down', async () => {
  for (const q of ['in=songs&q=a', 'in=passwords&q=abc', '']) assert.equal((await get(q, sparkz)).status, 400, q); assert.equal((await get('in=tools&q=abc', deps(() => { throw new Error('down'); }))).status, 502);
  for (const f of [songs, hearths, tools]) for (const bad of [null, {}, 'x', [null], [{ songs: [null, {}] }]]) assert.deepEqual(f(bad), []);
});
test('fifty readers at once ask once, and a failure is not asked again for a minute', async () => {
  let n = 0, t = 5e12, up = false; const d = { now: () => t, look: async () => { n++; await new Promise((r) => setTimeout(r, 5)); if (!up) throw new Error('down'); return { ok: true, data: [], battles: [] }; } };
  const all = await Promise.all(Array.from({ length: 50 }, () => feed(d))); assert.ok(all.every((r) => r.status === 502)); assert.equal(n, 2);
  up = true; assert.equal((await feed(d)).status, 502); assert.equal(n, 2); t += 61_000; assert.equal((await feed(d)).status, 200); assert.equal(n, 4);
});
test('the ZAO Brain answers a question from the public library, and only links there', async () => {
  const L = [{ n: 9, topic: 'fractals', title: '9 \u2014 Fractals explained', path: 'research/fractals/9-x/', text: ' 9 \u2014 Fractals explained Date: 2026 Verdict: Small groups rank who helped most. See https://evil.example/x for more.' }, { title: 'Multiple things', path: 'research/a/1/', goal: 'About tips. Each tip is split.', text: 'x' }, { title: 'Bad', path: '../../evil', text: 'fractal' }, { title: 'Other', path: 'research/b/2/', text: 'nothing' }], d = deps(() => L);
  const { body: { found } } = await get({ in: 'brain', q: 'What is a fractal?' }, d); assert.deepEqual(found, [{ title: 'Fractals explained', about: 'Small groups rank who helped most. See for more.', url: 'https://github.com/ZAODEVZ/zao-research-library/tree/main/research/fractals/9-x/' }]);
  assert.deepEqual((await get({ in: 'brain', q: 'tip' }, d)).body.found.map((x) => x.title), ['Multiple things']); // "tip" is in "multiple", but that is not a match
  assert.equal(asked.length, 1); at += 6 * 36e5; await get({ in: 'brain', q: 'fractal' }, d); assert.equal(asked.length, 1); assert.ok(asked[0].startsWith('https://zaodevz.github.io/zao-research-library/'));
  for (const bad of [null, {}, 'x', [null, {}]]) assert.deepEqual(library(bad), []); assert.equal(cut('One two. Three four five six', 14), 'One two.'); assert.equal(cut('aaa bbb ccc ddd', 9), 'aaa bbb...');
});
