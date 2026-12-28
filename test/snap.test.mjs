import assert from 'node:assert/strict';
import { test } from 'node:test';
import { castOf, channel, NODES, penOf, person, withNames } from '../src/snap.js';
const H = (n) => '0x' + String(n).padStart(40, '0'), cast = (n, text, more = {}) => ({ hash: H(n), data: { fid: 7, timestamp: 1000 + n, castAddBody: { text, embeds: [], mentions: [], mentionsPositions: [], ...more } } });
const net = (f) => { globalThis.fetch = async (u) => { const r = f(String(u)); if (r instanceof Error) throw r; return { ok: true, status: 200, json: async () => r }; }; };
test('reads a post, with names put back where they belong, even after emoji', async () => {
  net(() => ({ messages: [{ data: { userDataBody: { type: 'USER_DATA_TYPE_USERNAME', value: 'zaal' } } }] }));
  const c = castOf(cast(1, '🔥  made this', { mentions: [19640], mentionsPositions: [5], embeds: [{ url: 'https://a.example/x' }, { url: 'javascript:alert(1)' }, { castId: {} }] }));
  assert.equal(await withNames(c), '🔥 @zaal made this'); assert.deepEqual(c.links, ['https://a.example/x']); assert.equal(c.at, 1609459200 + 1001);
});
test('skips what is not a post', () => { for (const no of [null, {}, { hash: 'x' }, cast(1, ''), { ...cast(1, 'a'), hash: '0xzz' }, { hash: H(1), data: { fid: 1, timestamp: 1, castRemoveBody: {} } }]) assert.equal(castOf(no), null); });
test('each network is read by itself, each post once, and one address may fail', async () => {
  net((u) => ({ messages: u.startsWith(NODES.Hypersnap) ? [cast(1, 'both'), cast(3, 'only here')] : [cast(1, 'both')] }));
  assert.deepEqual((await channel('zao', 'Hypersnap')).map((p) => [p.text, p.net]), [['only here', 'Hypersnap'], ['both', 'Hypersnap']]); assert.deepEqual((await channel('zao', 'Farcaster')).map((p) => [p.text, p.net]), [['both', 'Farcaster']]);
  net((u) => (u.includes('warpcast') ? new Error('down') : { messages: [cast(1, 'both')] })); assert.equal((await channel('zao', 'Farcaster')).length, 1);
  const asked = []; net((u) => { asked.push(decodeURIComponent(u)); return { messages: [] }; }); await channel('music', 'Farcaster'); assert.ok(asked.some((u) => u.includes('erc721:0xe96c')) && asked.every((u) => u.startsWith(NODES.Farcaster)));
  net(() => new Error('down')); await assert.rejects(channel('zao', 'Farcaster'), /Farcaster did not answer/); await assert.rejects(channel('../x', 'Farcaster'), /not a channel/);
});
test('the words go to Farcaster whole', () => {
  const u = new URL(penOf('Hi & bye #1\nTwo', ['https://a.example/?x=1&y=2'], 'zao')); assert.equal(u.searchParams.get('text'), 'Hi & bye #1\nTwo'); assert.deepEqual(u.searchParams.getAll('embeds[]'), ['https://a.example/?x=1&y=2']); assert.equal(u.searchParams.get('channelKey'), 'zao');
});
test('an account with no name shows its number, and a failed look is tried again', async () => {
  net(() => new Error('down')); await assert.rejects(person(55)); net(() => ({ messages: [] })); assert.equal((await person(55)).name, 'No. 55');
});
