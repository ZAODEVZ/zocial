import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeEventLog } from 'viem';
import { art, makeChain } from '../scripts/chain.mjs';

const A = '0x' + '11'.repeat(20), B = '0x' + '22'.repeat(20);

test('a post keeps the exact words, the author and the time', async () => {
  const c = await makeChain();
  const words = 'Words that stay on Base 🎵\nNew line, "quotes", <b>tags</b>, Ñandú, 日本';
  const r = await c.call(A, 'post', [words, 0n], 1_800_000_000);
  assert.equal(r.value, 1n);
  const e = decodeEventLog({ abi: art.abi, ...r.logs[0] });
  assert.equal(e.eventName, 'Posted');
  assert.deepEqual([e.args.id, e.args.author, e.args.replyTo, e.args.text], [1n, A, 0n, words]);
  const p = (await c.call(B, 'get', [1n])).value;
  assert.deepEqual({ ...p }, { id: 1n, author: A, time: 1_800_000_000n, replyTo: 0n, replies: 0n, text: words });
});

test('refuses empty, too long, and replies to posts that do not exist', async () => {
  const c = await makeChain();
  await assert.rejects(c.call(A, 'post', ['', 0n]), /Empty/);
  await assert.rejects(c.call(A, 'post', ['a'.repeat(1121), 0n]), /TooLong/);
  await assert.rejects(c.call(A, 'post', ['hi', 1n]), /NoSuchPost/);
  await assert.rejects(c.call(A, 'get', [0n]), /NoSuchPost/);
  await assert.rejects(c.call(A, 'get', [1n]), /NoSuchPost/);
  assert.equal((await c.call(A, 'count')).value, 0n);
  await c.call(A, 'post', ['😀'.repeat(280), 0n]); // the longest post the app allows
  assert.equal((await c.call(A, 'count')).value, 1n);
});

test('feed, author pages and replies page correctly, with none missed or repeated', async () => {
  const c = await makeChain();
  for (let i = 1; i <= 63; i++) await c.call(i % 3 ? A : B, 'post', [`post ${i}`, i > 60 ? 5n : 0n]);
  const ids = (r) => r.value.map((p) => Number(p.id));
  const down = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => from - i);
  assert.deepEqual(ids(await c.call(A, 'latest', [0n, 20n])), down(63, 44));
  assert.deepEqual(ids(await c.call(A, 'latest', [44n, 20n])), down(43, 24));
  assert.deepEqual(ids(await c.call(A, 'latest', [3n, 20n])), [2, 1]);
  assert.deepEqual(ids(await c.call(A, 'latest', [1n, 20n])), []);
  assert.equal((await c.call(A, 'latest', [0n, 1000n])).value.length, 50);
  assert.equal((await c.call(A, 'countBy', [B])).value, 21n);
  assert.deepEqual(ids(await c.call(A, 'byAuthor', [B, 0n, 3n])), [63, 60, 57]);
  assert.deepEqual(ids(await c.call(A, 'byAuthor', [B, 19n, 10n])), [6, 3]);
  assert.deepEqual(ids(await c.call(A, 'byAuthor', [B, 21n, 10n])), []);
  assert.deepEqual(ids(await c.call(A, 'repliesTo', [5n, 0n, 2n])), [61, 62]);
  assert.deepEqual(ids(await c.call(A, 'repliesTo', [5n, 2n, 2n])), [63]);
  assert.deepEqual(ids(await c.call(A, 'repliesTo', [5n, 9n, 2n])), []);
  assert.equal((await c.call(A, 'get', [5n])).value.replies, 3n);
});

test('has no way to edit, delete, pause, own or take money', () => {
  const writes = art.abi.filter((x) => x.type === 'function' && !['view', 'pure'].includes(x.stateMutability));
  assert.deepEqual(writes.map((x) => x.name), ['post']);
  assert.ok(art.abi.every((x) => x.stateMutability !== 'payable'));
});
