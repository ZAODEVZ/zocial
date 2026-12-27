import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as bsky from '../src/bsky.js';
import { typed } from '../src/bsky-names.js';
import { route } from '../src/text.js';
const D = `did:plc:${'a'.repeat(24)}`, E = `did:plc:${'b'.repeat(24)}`, T = '2026-12-27T10:00:00.000Z', at = Date.parse(T) / 1000;
const post = (n, more = {}) => ({ uri: `at://${D}/app.bsky.feed.post/p${n}`, author: { did: D, handle: 'mara.example.com', displayName: 'Mara', labels: [], ...more.author }, record: { text: 'hello', createdAt: T, ...more.record }, indexedAt: T, likeCount: 3, replyCount: 1, labels: [], ...more.top });
let asked = []; const net = (f) => { asked = []; globalThis.fetch = async (u) => { asked.push(String(u)); const r = f(String(u)); if (r instanceof Error) throw r; return { ok: !r.status, status: r.status ?? 200, json: async () => r }; }; };
test('reads a post', () => {
  const c = bsky.postOf(post(1, { record: { text: ' hi \u202E there', facets: [{ features: [{ uri: 'https://a.example/whole' }] }] }, top: { embed: { $type: 'app.bsky.embed.images#view', images: [{ thumb: 'https://cdn.example/1.jpg', alt: 'A desk' }, { thumb: 'javascript:alert(1)' }] } } }));
  assert.equal(c.key, `${D}/p1`); assert.equal(c.text, 'hi  there'); assert.equal(c.at, at); assert.deepEqual(c.pictures, [{ src: 'https://cdn.example/1.jpg', alt: 'A desk' }]); assert.equal(c.link, 'https://a.example/whole'); assert.equal(c.likes, 3); assert.equal(c.page, `https://bsky.app/profile/${D}/post/p1`);
});
test('a post is never from the future, and a bad name is not shown', () => {
  assert.equal(bsky.postOf(post(1, { record: { createdAt: '2031-01-01T00:00:00Z' } })).at, at); assert.equal(bsky.postOf(post(1, { record: { createdAt: 'soon' } })).at, at);
  const c = bsky.postOf(post(1, { author: { handle: 'handle.invalid', displayName: '' } })); assert.equal(c.handle, ''); assert.equal(c.name, 'No name');
});
test('a video, a picture beside a quote, and only a quote', () => {
  const v = bsky.postOf(post(1, { record: { text: '' }, top: { embed: { $type: 'app.bsky.embed.video#view', thumbnail: 'https://v.example/t.jpg' } } })); assert.ok(v.video); assert.equal(v.pictures.length, 1);
  const q = bsky.postOf(post(1, { top: { embed: { $type: 'app.bsky.embed.recordWithMedia#view', media: { $type: 'app.bsky.embed.images#view', images: [{ thumb: 'https://a.example/1' }] } } } })); assert.ok(q.quotes); assert.equal(q.pictures.length, 1);
  assert.ok(bsky.postOf(post(1, { record: { text: '' }, top: { embed: { $type: 'app.bsky.embed.record#view' } } })).quotes); assert.equal(bsky.postOf(post(1, { record: { text: '' } })), null);
});
test('leaves out people who asked, adult posts, and what is not a post', () => {
  for (const val of ['porn', 'sexual', 'nudity', 'graphic-media', '!hide', '!warn']) { assert.equal(bsky.postOf(post(1, { top: { labels: [{ val }] } })), null, val); assert.equal(bsky.postOf(post(1, { author: { labels: [{ val }] } })), null, val); }
  assert.equal(bsky.postOf(post(1, { author: { labels: [{ val: '!no-unauthenticated' }] } })), null); assert.ok(bsky.postOf(post(1, { top: { labels: [{ val: 'porn', neg: true }] } })), 'a label taken back');
  for (const no of [null, {}, { uri: 'x' }, { ...post(1), author: { did: E } }, { ...post(1), record: {} }]) assert.equal(bsky.postOf(no), null);
});
test('popular, a topic and a person: the right address, each post once, no reposts', async () => {
  net(() => ({ feed: [{ post: post(1) }, { post: post(1) }, { post: post(2), reason: {} }], cursor: 'c' })); let r = await bsky.popular(); assert.deepEqual([r.posts.length, r.next], [1, 'c']); assert.match(asked[0], /^https:\/\/public\.api\.bsky\.app\/xrpc\/app\.bsky\.feed\.getFeed\?/); assert.doesNotMatch(asked[0], /cursor/);
  r = await bsky.by('mara.example.com', 'c'); assert.equal(r.posts.length, 1); assert.equal(r.did, D); assert.equal(r.shy, false); assert.match(asked[1], /actor=mara\.example\.com.*cursor=c/);
  net(() => ({ posts: [post(1)], cursor: 'only for people signed in' })); r = await bsky.topic('music'); assert.deepEqual([r.posts.length, r.next], [1, '']); assert.match(asked[0], /^https:\/\/api\.bsky\.app\/.*q=%23music/); await assert.rejects(bsky.topic('no good')); await assert.rejects(bsky.by('../x'));
  net(() => ({ feed: [{ post: post(1, { author: { labels: [{ val: '!no-unauthenticated' }] } }) }] })); r = await bsky.by(D); assert.ok(r.shy); assert.equal(r.posts.length, 0);
});
test('nobody by that name is not the same as no answer', async () => { net(() => ({ status: 400 })); await assert.rejects(bsky.by('nobody.example.com'), (e) => e.gone); net(() => ({ status: 502 })); await assert.rejects(bsky.by('nobody.example.com'), (e) => !e.gone); });
test('one post with its answers, and one that is gone', async () => {
  net(() => ({ thread: { post: post(1), replies: [{ post: post(3, { record: { createdAt: '2026-12-27T09:00:00Z' } }) }, { post: post(2) }, { $type: 'app.bsky.feed.defs#blockedPost' }].reverse() } })); const r = await bsky.thread(`${D}/p1`); assert.equal(r.post.key, `${D}/p1`); assert.deepEqual(r.answers.map((a) => a.key.slice(-2)), ['p3', 'p2']);
  net(() => ({ status: 400 })); assert.equal((await bsky.thread(`${D}/p1`)).post, null); net(() => ({ status: 500 })); await assert.rejects(bsky.thread(`${D}/p1`)); assert.equal((await bsky.thread('x')).post, null);
});
test('what people type, and page addresses', () => {
  assert.deepEqual(typed(' #Music '), { topic: 'music' }); assert.deepEqual(typed('@zaal'), { who: 'zaal.bsky.social' }); assert.deepEqual(typed('Mara.example.com'), { who: 'mara.example.com' }); for (const no of ['', '@', 'two words', '<b>', '@a/b']) assert.equal(typed(no), null, no);
  assert.deepEqual(route('#/bsky'), { page: 'bsky' }); assert.deepEqual(route('#/bsky/t/music'), { page: 'bsky', topic: 'music' }); assert.deepEqual(route(`#/bsky/u/${D}`), { page: 'bsky', who: D }); assert.deepEqual(route(`#/bsky/p/${D}/p1`), { page: 'bskypost', sky: `${D}/p1` }); for (const bad of ['#/bsky/t/No', '#/bsky/u/x', `#/bsky/p/${D}`, '#/bsky/p/<b>/x']) assert.equal(route(bad).page, 'latest', bad);
});
