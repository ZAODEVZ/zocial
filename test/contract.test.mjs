import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeEventLog } from 'viem';
import { art, makeChain } from '../scripts/chain.mjs';

const A = '0x' + '11'.repeat(20), B = '0x' + '22'.repeat(20);
const NONE = '0x' + '00'.repeat(32), PHOTO = '0x' + 'ab'.repeat(32), NOBODY = [0, 0, 0, 0, 0, 0];

test('a post keeps the exact words, the author and the time', async () => {
  const c = await makeChain();
  const words = 'Words that stay on Base 🎵\nNew line, "quotes", <b>tags</b>, Ñandú, 日本';
  const r = await c.call(A, 'post', [words, 0n, NONE], 1_800_000_000);
  assert.equal(r.value, 1n);
  const e = decodeEventLog({ abi: art.abi, ...r.logs[0] });
  assert.equal(e.eventName, 'Posted');
  assert.deepEqual([e.args.id, e.args.author, e.args.replyTo, e.args.photo, e.args.text], [1n, A, 0n, NONE, words]);
  const p = (await c.call(B, 'get', [1n])).value;
  assert.deepEqual({ ...p }, { id: 1n, author: A, time: 1_800_000_000n, blockNumber: 1n, replyTo: 0n, replies: 0n, photo: NONE, reactions: NOBODY, text: words });
});

test('refuses empty, too long, and replies to posts that do not exist', async () => {
  const c = await makeChain();
  await assert.rejects(c.call(A, 'post', ['', 0n, NONE]), /Empty/);
  await assert.rejects(c.call(A, 'post', ['a'.repeat(1121), 0n, NONE]), /TooLong/);
  await assert.rejects(c.call(A, 'post', ['hi', 1n, NONE]), /NoSuchPost/);
  await assert.rejects(c.call(A, 'get', [0n]), /NoSuchPost/);
  await assert.rejects(c.call(A, 'get', [1n]), /NoSuchPost/);
  assert.equal((await c.call(A, 'count')).value, 0n);
  await c.call(A, 'post', ['😀'.repeat(280), 0n, NONE]); // the longest post the app allows
  assert.equal((await c.call(A, 'count')).value, 1n);
});

test('feed, author pages and replies page correctly, with none missed or repeated', async () => {
  const c = await makeChain();
  for (let i = 1; i <= 63; i++) await c.call(i % 3 ? A : B, 'post', [`post ${i}`, i > 60 ? 5n : 0n, NONE]);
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
  assert.deepEqual(ids(await c.call(A, 'getMany', [[9n, 63n, 9n]])), [9, 63, 9]);
  await assert.rejects(c.call(A, 'getMany', [[9n, 64n]]), /NoSuchPost/);
});

test('has no way to edit, delete, pause, own or take money', () => {
  const writes = art.abi.filter((x) => x.type === 'function' && !['view', 'pure'].includes(x.stateMutability));
  assert.deepEqual(writes.map((x) => x.name).sort(), ['post', 'react']);
  assert.ok(art.abi.every((x) => x.stateMutability !== 'payable'));
});

test('keeps the fingerprint of a photo, with or without words', async () => {
  const c = await makeChain();
  await c.call(A, 'post', ['look', 0n, PHOTO]);
  const r = await c.call(A, 'post', ['', 1n, PHOTO]);
  assert.equal(decodeEventLog({ abi: art.abi, ...r.logs[0] }).args.photo, PHOTO);
  const p = (await c.call(B, 'get', [2n])).value;
  assert.deepEqual([p.photo, p.text, p.replyTo], [PHOTO, '', 1n]);
});

test('one reaction per wallet: add, change, take back, and never below zero', async () => {
  const c = await makeChain();
  await c.call(A, 'post', ['one', 0n, NONE]); await c.call(A, 'post', ['two', 0n, NONE]);
  const on = async (id) => (await c.call(A, 'get', [id])).value.reactions;
  await c.call(A, 'react', [1n, 1n]); await c.call(B, 'react', [1n, 1n]);
  assert.deepEqual(await on(1n), [2, 0, 0, 0, 0, 0]);
  const again = await c.call(B, 'react', [1n, 1n]); // the same one twice counts once
  assert.equal(again.logs.length, 0); assert.deepEqual(await on(1n), [2, 0, 0, 0, 0, 0]);
  const e = decodeEventLog({ abi: art.abi, ...(await c.call(B, 'react', [1n, 6n])).logs[0] });
  assert.deepEqual([e.eventName, e.args.id, e.args.who, e.args.kind], ['Reacted', 1n, B, 6n]);
  assert.deepEqual(await on(1n), [1, 0, 0, 0, 0, 1]);
  assert.deepEqual((await c.call(A, 'reactionsOf', [B, [2n, 1n]])).value, [0n, 6n]);
  await c.call(B, 'react', [1n, 0n]); await c.call(B, 'react', [1n, 0n]);
  assert.deepEqual(await on(1n), [1, 0, 0, 0, 0, 0]);
  assert.deepEqual(await on(2n), NOBODY);
  assert.equal((await c.call(A, 'count')).value, 2n); // reactions do not take post numbers
  await assert.rejects(c.call(B, 'react', [1n, 7n]), /NoSuchReaction/);
  await assert.rejects(c.call(B, 'react', [3n, 1n]), /NoSuchPost/);
  await assert.rejects(c.call(B, 'react', [0n, 1n]), /NoSuchPost/);
});
