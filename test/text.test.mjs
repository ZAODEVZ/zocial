import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago, bytes, chars, clean, fitName, forPicture, outward, pieces, problem, route, songOf, MAX_BYTES } from '../src/text.js';

test('cleans hidden characters but keeps the words, emoji and line breaks', () => {
  assert.equal(clean('  hi\r\nthere \u202Eevil\u202C\u0000\u200B  '), 'hi\nthere evil');
  assert.equal(clean('a\n\n\n\nb'), 'a\n\nb');
  assert.equal(clean('👨‍👩‍👧 日本 Ñ'), '👨‍👩‍👧 日本 Ñ'); // joined emoji stay joined
});
test('counts an emoji as one character and stops at 280', () => {
  assert.equal(chars('😀😀'), 2);
  assert.equal(problem('😀'.repeat(280)), '');
  assert.ok(bytes('😀'.repeat(280)) <= MAX_BYTES);
  assert.match(problem('a'.repeat(281)), /too long/);
  assert.match(problem(' \n\u200B '), /Write something/);
});
test('only real post and person links open those pages', () => {
  assert.deepEqual(route('#/p/12'), { page: 'post', id: 12n });
  assert.deepEqual(route('#/u/0x' + 'Ab'.repeat(20)), { page: 'person', address: '0x' + 'ab'.repeat(20) });
  assert.deepEqual(route('#/casual/beats'), { page: 'casual', channel: 'beats' }); assert.equal(route('#/casual').page, 'casual'); assert.equal(route('#/casual/No Good').page, 'latest');
  for (const bad of ['', '#/', '#/p/0', '#/p/-1', '#/p/1<script>', '#/u/0x12', '#/constructor']) assert.equal(route(bad).page, 'latest');
});
test('says how long ago in plain words', () => {
  assert.equal(ago(1000, 1010), 'just now');
  assert.equal(ago(1000, 1000 + 7200), '2h ago');
  assert.equal(ago(2000, 1000), 'just now');
});

test('links are https only, and lose the full stop after them', () => {
  assert.deepEqual(pieces('see https://example.com/a. ok').map((p) => p.text), ['see ', 'https://example.com/a', '. ok']);
  for (const bad of ['javascript:alert(1)', 'http://example.com', 'https://user:pw@example.com', 'data:text/html,x']) assert.ok(pieces(bad).every((p) => !p.url), bad);
});
test('song cards only for music sites, with a title only when the link has one', () => {
  assert.deepEqual(songOf('new https://audius.co/someone/back-room-take-nine-123456'), { site: 'Audius', url: 'https://audius.co/someone/back-room-take-nine-123456', text: 'https://audius.co/someone/back-room-take-nine-123456', title: 'Back room take nine' });
  assert.equal(songOf('https://youtu.be/abc123').title, '');
  for (const no of ['https://audius.co', 'https://audius.co.evil.com/a/b', 'https://example.com/audius.co/x', 'no link']) assert.equal(songOf(no), null, no);
});
test('a photo can go without words', () => { assert.equal(problem('', true), ''); assert.match(problem('a'.repeat(281), true), /too long/); });

test('picture words: a song shows its title, other links show the site', () => {
  assert.equal(forPicture('Zm from Zocial https://audius.co/IManAfrikah/iman-afrikah-zao-freestyle'), 'Zm from Zocial\n🎶 Iman afrikah zao freestyle');
  assert.equal(forPicture('look https://www.example.com/a/b?c=1 now'), 'look example.com now');
  assert.equal(forPicture('https://youtu.be/abc123 this'), '🎶 YouTube\nthis'); assert.equal(forPicture('two\nlines'), 'two\nlines');
});
test('names: only plain ones are shown', () => {
  assert.equal(fitName('zaal.eth'), 'zaal.eth');
  for (const no of [null, 'zааl.eth', 'zaal', 'Zaal.eth', '0x7234.eth', 'a'.repeat(30) + '.eth', 'za al.eth', 'zaal.eth\u202e']) assert.equal(fitName(no), '', String(no));
});
test('posting out: the link back is always whole, and the words fit where they go', () => {
  const url = 'https://zaodevz.github.io/zocial/#/p/12', long = '🔥 é'.repeat(93), sent = (o, k = 'text') => new URL(o.href).searchParams.get(k);
  for (const words of ['Out & about? 100% #zao', long, '']) for (const o of outward(words, url)) {
    assert.ok(decodeURIComponent(o.href).includes(url), o.name); assert.equal(new URL(o.href).protocol, 'https:');
    if (words && words !== long) assert.ok(sent(o).startsWith(words), o.name);
  }
  const by = Object.fromEntries(outward(long, url).map((o) => [o.name, o]));
  assert.ok(chars(sent(by.X)) + 25 <= 280); assert.ok(bytes(sent(by.Farcaster)) <= 320); assert.ok(chars(sent(by.Bluesky)) <= 300); assert.match(sent(by.X), /\.\.\.$/);
  assert.equal(sent(by.Farcaster, 'embeds[]'), url); assert.equal(sent(by.Threads), `${long}\n\n${url}`);
});
