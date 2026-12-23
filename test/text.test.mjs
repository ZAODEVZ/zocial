import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago, bytes, chars, clean, problem, route, MAX_BYTES } from '../src/text.js';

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
  for (const bad of ['', '#/', '#/p/0', '#/p/-1', '#/p/1<script>', '#/u/0x12']) assert.equal(route(bad).page, 'feed');
});
test('says how long ago in plain words', () => {
  assert.equal(ago(1000, 1010), 'just now');
  assert.equal(ago(1000, 1000 + 7200), '2h ago');
  assert.equal(ago(2000, 1000), 'just now');
});
