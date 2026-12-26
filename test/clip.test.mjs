import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clip, clipOf, plainOf } from '../supabase/functions/zocial/clip.mjs';
import { handle } from '../supabase/functions/zocial/core.mjs';
const X = 'https://x.com/jack/status/20', asked = [], say = (f) => ({ look: async (u) => { asked.push(u); return f(u); } });
test('knows a post on each app, and tidies the link', () => {
  assert.equal(clipOf('https://twitter.com/jack/status/20?s=46&t=abc').url, X);
  assert.equal(clipOf('https://bsky.app/profile/bsky.app/post/3l6oveex3ii2l').app, 'Bluesky');
  for (const u of ['https://youtu.be/dQw4w9WgXcQ?si=x', 'https://www.youtube.com/watch?list=1&v=dQw4w9WgXcQ&t=3', 'https://youtube.com/shorts/dQw4w9WgXcQ']) assert.equal(clipOf(u).url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(clipOf('https://www.tiktok.com/@scout2015/video/6718335390845095173').a, 'scout2015');
});
test('never asks an address it does not know', async () => {
  asked.length = 0;
  for (const no of [null, '', 'http://x.com/a/status/1', 'https://x.com/a', 'https://x.com.evil.com/a/status/1', 'https://evil.com/?u=https://x.com/a/status/1', 'https://x.com@evil.com/a/status/1', 'http://169.254.169.254/', 'file:///etc/passwd', 'https://bsky.app/profile/a/../post/abcde']) assert.equal((await clip(no, say(() => ({})))).status, 400, String(no));
  assert.equal(asked.length, 0);
});
test('gives plain words, whatever the app sends back', async () => {
  const r = await clip(X, say(() => ({ author_name: 'Jack\u202E', html: '<blockquote><p lang="en">just &amp; <a href="https://t.co/x">setting</a> up<br>&#x1F525; &lt;b&gt;<script>x</script></p>&mdash; Jack</blockquote>' })));
  assert.equal(r.body.text, 'just & setting up\n🔥 <b>x'); assert.equal(r.body.name, 'Jack'); assert.equal(r.body.url, X);
  assert.equal(plainOf('&#99999999;&bogus;'), '&#99999999;&bogus;'); assert.equal(plainOf('&#9999999;'), '');
  const long = await clip('https://youtu.be/dQw4w9WgXcQ', say(() => ({ author_name: 'R', title: '😀'.repeat(900) }))); assert.equal([...long.body.text].length, 600);
});
test('Bluesky: finds the person, then the post, and respects who asked not to be shown', async () => {
  const link = 'https://bsky.app/profile/zaal.bsky.social/post/3l6oveex3ii2l', post = (labels = []) => say((u) => (u.includes('resolveHandle') ? { did: 'did:plc:abc' } : { posts: [{ author: { handle: 'zaal.bsky.social', displayName: 'Zaal', labels }, record: { text: 'hi' } }] }));
  asked.length = 0; assert.deepEqual((await clip(link, post())).body, { app: 'Bluesky', url: link, name: 'Zaal', handle: 'zaal.bsky.social', text: 'hi' });
  assert.ok(asked[1].endsWith(encodeURIComponent('at://did:plc:abc/app.bsky.feed.post/3l6oveex3ii2l')));
  assert.equal((await clip(link, post([{ val: '!no-unauthenticated' }]))).status, 403);
});
test('gone, down, and through the front door', async () => {
  assert.equal((await clip(X, say(() => null))).status, 404); assert.equal((await clip(X, say(() => { throw new Error('down'); }))).status, 502);
  const r = await handle(new Request('http://x/zocial/clip?url=' + encodeURIComponent(X)), say(() => ({ author_name: 'Jack', html: '<p>hi</p>' }))); assert.equal(r.status, 200); assert.equal((await r.json()).text, 'hi');
});
