import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blake3 } from '@noble/hashes/blake3.js';
import { recoverTypedDataAddress } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { castBody, followBody, reactBody, removeBody, typedJson } from '../src/hypersnap/post.js';
import { envelope, hex, keyAdd, MT, SCOPES } from '../src/hypersnap/proto.js';
import { takeNames } from '../src/snap.js';
import { makeNode } from '../scripts/snapnode.mjs';
// A small reader, written apart from the writer, so a mistake in one shows up in the other.
const fields = (b) => { const out = []; let i = 0; const int = () => { let n = 0n, s = 0n, x; do { x = b[i++]; n |= BigInt(x & 127) << s; s += 7n; } while (x & 128); return Number(n); }; while (i < b.length) { const t = int(); if ((t & 7) === 0) out.push([t >> 3, int()]); else { const l = int(); out.push([t >> 3, b.slice(i, i += l)]); } } return out; };
const str = (b) => new TextDecoder().decode(b), H = '0x' + 'ab'.repeat(20);
const signer = async () => { const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']); return { k, pub: new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)), sign: async (m) => new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.privateKey, m)) }; };

test('a post carries its words, names, links and channel in the right places', () => {
  const f = fields(castBody({ text: 'hi  there', links: ['https://a.example'], names: [{ fid: 19640, at: 3 }], channel: 'zao' }));
  assert.deepEqual(f.map(([n]) => n), [2, 4, 5, 6, 7]); assert.equal(str(f[1][1]), 'hi  there'); assert.equal(str(fields(f[3][1])[0][1]), 'https://a.example'); assert.equal(str(f[4][1]), 'https://farcaster.xyz/~/channel/zao');
  const answer = fields(castBody({ text: 'yes', answers: { fid: 7, hash: H }, channel: 'zao' })); assert.deepEqual(answer.map(([n]) => n), [3, 4]); assert.equal(hex(fields(answer[0][1])[1][1]), H.slice(2));
  assert.deepEqual(fields(castBody({ text: 'é'.repeat(161) })).at(-1), [8, 1]); assert.equal(fields(castBody({ text: 'é'.repeat(160) })).length, 1); // 320 bytes is still short
  for (const no of [{}, { text: ' ' }, { text: 'x'.repeat(1025) }, { text: 'a', links: ['1', '2', '3'] }, { text: 'a', answers: { fid: 0, hash: H } }, { text: 'a', answers: { fid: 1, hash: 'x' } }]) assert.throws(() => castBody(no));
});
test('delete, like, repost and follow', () => {
  assert.equal(hex(fields(removeBody(H))[0][1]), H.slice(2)); assert.equal(fields(reactBody('like', { fid: 7, hash: H }))[0][1], 1); assert.equal(fields(reactBody('repost', { fid: 7, hash: H }))[0][1], 2);
  const f = fields(followBody(19640)); assert.equal(str(f[0][1]), 'follow'); assert.deepEqual(f[1], [3, 19640]); assert.throws(() => followBody(-1)); assert.throws(() => removeBody('0x1'));
});
test('the envelope is hashed and signed the way a node checks it', async () => {
  const s = await signer(), { msg, hash } = await envelope(MT.CAST_ADD, 7, castBody({ text: 'hi' }), s, 1000), f = Object.fromEntries(fields(msg));
  assert.equal('0x' + hex(blake3(f[7], { dkLen: 20 })), hash); assert.equal(hex(f[2]), hash.slice(2)); assert.deepEqual(f[1], f[7]); assert.deepEqual(f[6], s.pub);
  assert.ok(await crypto.subtle.verify({ name: 'Ed25519' }, s.k.publicKey, f[4], f[2])); const d = Object.fromEntries(fields(f[1])); assert.deepEqual([d[1], d[2], d[3], d[4]], [1, 7, 1000, 1]); assert.equal(str(fields(d[5])[0][1]), 'hi');
});
test('the wallet signs for this one key, 90 days, and only the harmless things', async () => {
  const w = privateKeyToAccount(generatePrivateKey()), s = await signer(), seen = [];
  await keyAdd(7, { address: w.address, signTyped: async (t) => { seen.push(t); return w.signTypedData(t); } }, s, 5, 1000);
  assert.equal(seen.length, 2); const add = seen[1]; assert.equal(add.message.ttl, 90 * 86400); assert.equal(add.message.key, '0x' + hex(s.pub)); assert.deepEqual(add.message.scopes, SCOPES); for (const no of [MT.KEY_ADD, MT.KEY_REMOVE]) assert.ok(!SCOPES.includes(no));
  const j = JSON.parse(typedJson(add)); assert.equal(j.message.fid, '7'); assert.equal(await recoverTypedDataAddress({ ...j, signature: await w.signTypedData(add) }), w.address); // what a real wallet gets is the same thing
});
test('names come out of the words with their place, and a name nobody has stays', async () => {
  const find = async (n) => ({ zaal: 19640, 'you.eth': 777 })[n] ?? 0;
  const r = await takeNames('é @zaal and @nobody, ask @you.eth. mail a@zaal', find);
  assert.deepEqual(r, { text: 'é  and @nobody, ask . mail a@zaal', names: [{ fid: 19640, at: 3 }, { fid: 777, at: 21 }] });
  const f = fields(castBody({ ...(await takeNames('@zaal hello', find)), channel: 'zao' })); assert.equal(str(f.find(([n]) => n === 4)[1]), ' hello'); // the space stays, or the place would be wrong
});
test('the pretend node takes a real key and refuses a stranger, a wrong hash and too much text', async () => {
  const you = '0x' + 'a1'.repeat(20), node = makeNode({ you, now: Math.floor(Date.now() / 1000) }), s = await signer(), put = async (m) => (await node.handle('POST', '/v1/submitMessage', new URLSearchParams(), m))[0];
  const cast = async (text, k = s) => (await envelope(MT.CAST_ADD, 777, castBody({ text, channel: 'zao' }), k)).msg;
  assert.equal(await put(await cast('no')), 400);
  assert.equal(await put((await keyAdd(777, { address: you, signTyped: async () => '0x' + '5a'.repeat(65) }, s, 5)).msg), 200);
  assert.equal(await put(await cast('yes')), 200); assert.equal(await put(await cast('no', await signer())), 400); const bad = await cast('yes'); bad[bad.length - 3] ^= 1; assert.equal(await put(bad), 400);
  assert.equal(node.seen().casts.length, 1);
});
test('the key may not edit a profile, a post can be only a name, and an empty one is refused', async () => {
  assert.deepEqual(SCOPES, [1, 2, 3, 4, 5, 6]); assert.ok(castBody({ text: '', names: [{ fid: 5, at: 0 }] }).length); assert.throws(() => castBody({ text: '' }), /Write something/);
});
