// The pass in the app: what the wallet is asked, what the browser sends by itself, and what happens when it runs out or gets lost.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { decodeFunctionData, encodeDeployData, encodeFunctionData, parseAbi, parseTransaction } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { compile } from '../contract/tips/build.mjs';
import { makeChain } from '../scripts/chain.mjs';
import { makeNode } from '../scripts/node.mjs';
import { make } from '../src/pass.js';
import { make as makeTips } from '../src/tips.js';
const ART = JSON.parse(fs.readFileSync(new URL('../contract/tips/TipSplit.json', import.meta.url), 'utf8')), USD = compile('TestDollar'), D = 1_000_000n, HOME = 'https://zocial.example';
const PERSON = '0x' + '11'.repeat(20), FAN = '0x' + '22'.repeat(20), ERC = parseAbi(['function approve(address,uint256)', 'function allowance(address,address) view returns (uint256)', 'function balanceOf(address) view returns (uint256)']);

async function world() {
  const chain = await makeChain(), node = makeNode(chain), usdc = await chain.place(null, USD.bytecode), at = await chain.place(null, encodeDeployData({ ...ART, args: [usdc] })); let who = FAN, asked = [], no = '', sent = []; const past = []; // what is on the chain, one block for each
  const go = async (from, to, data, value = 0n) => { const r = await chain.raw(from, data, undefined, false, to, value); return { status: r.ok ? 'success' : 'reverted', logs: r.logs, hash: '0xabc' }; };
  await go(FAN, usdc, encodeFunctionData({ abi: USD.abi, functionName: 'mint', args: [FAN, 100n * D] })); await node.give(FAN, 10n ** 18n);
  const name = (to, data) => { try { return decodeFunctionData({ abi: to === usdc ? ERC : ART.abi, data }); } catch { return { functionName: '?' }; } };
  const send = async (to, data, told = () => {}, value = 0n) => { const c = name(to, data); asked.push(c.functionName === 'approve' ? `approve ${Number(c.args[1]) / 1e6}` : c.functionName); if (no && c.functionName === no) throw Object.assign(new Error('no'), { code: 4001 }); const hash = '0xw' + (past.length + 1); told(hash); const r = await go(who, to, data, value); past.push({ hash, input: data, logs: r.logs }); return { ...r, hash }; };
  const store = new Map(), keep = { get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v), drop: (k) => store.delete(k) }, fail = new Set();
  const rpc = async (m, p) => { if (fail.has(m)) throw new Error('offline'); if (m === 'eth_blockNumber') return '0x' + past.length.toString(16); if (m === 'eth_getLogs') return past.flatMap((t, i) => (i + 1 >= Number(p[0].fromBlock) && i + 1 <= Number(p[0].toBlock) ? t.logs.filter((l) => l.address === p[0].address && p[0].topics.every((x, k) => !x || x === l.topics[k])).map((l) => ({ ...l, transactionHash: t.hash })) : []));
    const mine = m === 'eth_getTransactionByHash' && past.find((t) => t.hash === p[0]); if (mine) return mine; const r = await node.rpc(m, p); if (m === 'eth_sendRawTransaction') { sent.push(p[0]); past.push({ hash: r, input: parseTransaction(p[0]).data, logs: node.receipts.get(r).logs }); } return r; };
  const deps = { at, usdc, home: HOME, here: HOME, chainId: 31337, rpc, send, me: () => who, keep, pause: async () => {} }, pass = make(deps), call = async ({ from, to, data }) => node.rpc('eth_call', [{ from, to, data }]);
  const tips = makeTips({ at, usdc, call, send, me: () => who, rpc, aside: pass.aside }), read = async (functionName, args) => BigInt(await call({ to: usdc, data: encodeFunctionData({ abi: ERC, functionName, args }) }));
  return { pass, tips, node, store, asked, sent, fail, at, deps, chain, usdc, go, be: (a) => { who = a; }, refuse: (f) => { no = f; }, has: (a) => read('balanceOf', [a]), may: () => read('allowance', [FAN, at]) };
}
const quick = async (w, n = D) => w.pass.tip(await w.tips.quote(PERSON, n), 7n);

test('turned on once, then tips ask nothing', async () => {
  const w = await world(), steps = []; const p = await w.pass.on(10n, 7, (s) => steps.push(s)); assert.deepEqual(w.asked, ['approve 10', 'openPass']); assert.deepEqual(steps, ['allow', 'open', 'sending']);
  assert.deepEqual([p.left, p.most, await w.may()], [10n * D, 5n * D, 10n * D]); assert.ok(p.gas > 0n && p.gas <= 500_000_000_000_000n); w.asked.length = 0;
  for (let i = 0; i < 3; i++) await quick(w); assert.deepEqual(w.asked, []); assert.deepEqual([await w.has(PERSON), await w.has(FAN), (await w.pass.now()).left, await w.may()], [3n * D, 97n * D, 7n * D, 7n * D]);
  assert.equal(await w.tips.tipped(7n, PERSON), 3n * D);
});
test('the gas money lasts for the whole limit, one dollar at a time', async () => { const w = await world(); await w.pass.on(20n, 30); for (let i = 0; i < 20; i++) await quick(w); assert.equal(await w.has(PERSON), 20n * D); await assert.rejects(quick(w), (e) => e.name === 'Pass' && e.why === 'left'); });
test('a signed tip leaves the pass its full rest', async () => {
  const w = await world(); await w.pass.on(10n, 7); w.asked.length = 0;
  for (const n of [10n * D, 3n * D]) { await w.tips.tip(await w.tips.quote(PERSON, n)); assert.deepEqual([(await w.pass.now()).left, await w.may()], [10n * D, 10n * D]); }
  assert.deepEqual(w.asked, ['approve 20', 'tip', 'approve 13', 'tip']); await quick(w, 5n * D); await quick(w, 5n * D); assert.equal(await w.has(PERSON), 23n * D);
});
test('it says why it cannot: too much at once, nothing left, no gas, no time, not on', async () => {
  const w = await world(), why = async (n) => w.pass.tip(await w.tips.quote(PERSON, n)).then(() => '', (e) => e.why); assert.equal(await why(D), 'none');
  const p = await w.pass.on(10n, 1); assert.equal(await why(6n * D), 'most'); assert.equal(await why(11n * D), 'left');
  assert.equal(await w.pass.wrong({ ...p, until: BigInt(Math.floor(Date.now() / 1000)) }, D), 'time'); await w.node.give(p.device, 1n - p.gas); assert.equal(await why(D), 'gas'); assert.equal(w.sent.length, 0); assert.equal(await w.has(PERSON), 0n);
});
test('turned off: closed, nothing allowed, the gas money is back and the key is gone', async () => {
  const w = await world(); const p = await w.pass.on(5n, 7); await quick(w); w.asked.length = 0; const before = await w.node.balance(FAN); assert.deepEqual(await w.pass.off(), { rest: [] });
  assert.deepEqual(w.asked, ['closePass', 'approve 0']); assert.equal(await w.may(), 0n); assert.equal(w.store.size, 0); assert.equal(await w.pass.now(), null);
  assert.ok((await w.node.balance(FAN)) > before + p.gas / 2n); assert.ok((await w.node.balance(p.device)) < 20_000_000_000_000n);
});
test('closing never waits for the device, and works when this browser forgot it', async () => {
  const w = await world(); const p = await w.pass.on(5n, 7); for (const m of ['eth_getBalance', 'eth_sendRawTransaction', 'eth_estimateGas']) w.fail.add(m); // nothing about the device works
  assert.deepEqual(await w.pass.off(), { rest: ['gas'] }); w.fail.clear(); assert.equal(w.store.size, 1); assert.equal(await w.pass.now(), null);
  const again = await w.pass.on(5n, 7); assert.equal(again.device, p.device); assert.ok(again.gas > p.gas); // the same key, with what was left on it
  const key = [...w.store.values()][0]; w.store.clear(); w.asked.length = 0; await w.pass.off(() => {}, true); assert.deepEqual(w.asked, ['closeAllPasses', 'approve 0']);
  w.store.set('pass.' + FAN, key); assert.equal(await w.pass.now(), null); await assert.rejects(quick(w), (e) => e.why === 'none');
});
test('a no from the wallet, or a wallet that changed, turns nothing on', async () => {
  const w = await world(); w.refuse('openPass'); await assert.rejects(w.pass.on(5n, 7), (e) => e.code === 4001); assert.equal(await w.pass.now(), null); assert.equal(await w.node.balance(privateKeyToAccount(JSON.parse([...w.store.values()][0]).key).address), 0n);
  w.refuse(''); await w.pass.on(5n, 7); await assert.rejects(w.pass.on(5n, 7), /on already/); w.be(PERSON); assert.equal(await w.pass.now(), null); w.be(FAN); w.refuse('closePass'); await assert.rejects(w.pass.off(), (e) => e.code === 4001); await quick(w);
});
test('only on the main address, and only limits we offer', async () => {
  const w = await world(); for (const here of ['https://zaodevz.github.io', 'https://thezocial.vercel.app', HOME + '.evil.com']) { const p = make({ ...w.deps, here }); assert.equal(p.offered(), false); await assert.rejects(p.on(5n, 7), /main address/); assert.equal(await p.now(), null); }
  assert.equal(make({ ...w.deps, home: '' , here: '' }).offered(), false); await assert.rejects(w.pass.on(50n, 7), /Pick/); await assert.rejects(w.pass.on(5n, 365), /Pick/); assert.deepEqual(w.asked, []); assert.equal(w.store.size, 0);
});
test('they changed the split: refused, and the pass keeps its rest', async () => {
  const w = await world(); await w.pass.on(5n, 7); const q = await w.tips.quote(PERSON, D); await w.go(PERSON, w.at, encodeFunctionData({ abi: ART.abi, functionName: 'setSplit', args: [[{ to: PERSON, share: 10_000 }]] }));
  await assert.rejects(w.pass.tip(q), (e) => e.name === 'SplitHasChanged'); assert.equal((await w.pass.now()).left, 5n * D); assert.equal(w.sent.length, 0);
});
test('when nobody answers after it was sent, it is not called a failure, and the hash is known', async () => { const w = await world(); await w.pass.on(5n, 7); w.fail.add('eth_getTransactionReceipt'); let hash; await assert.rejects(w.pass.tip(await w.tips.quote(PERSON, D), 0n, (s, h) => { hash = h; }), (e) => e.sent === true && e.hash === hash && /^0x[0-9a-f]{64}$/.test(hash)); assert.ok(w.node.receipts.get(hash)); });
test('the key is never in anything that leaves the browser', async () => {
  const w = await world(), out = [], say = console.log; const p = make({ ...w.deps, rpc: (m, a) => { out.push(JSON.stringify(a)); return w.deps.rpc(m, a); }, send: (...a) => { out.push(String(a[1])); return w.deps.send(...a); } }); console.log = (...a) => out.push(a.join()); try { await p.on(5n, 7); await p.tip(await w.tips.quote(PERSON, D)); const { key } = JSON.parse([...w.store.values()][0]); await p.off(); assert.equal(out.join().toLowerCase().includes(key.slice(2).toLowerCase()), false); } finally { console.log = say; }
});

const second = (w) => { const m = new Map(); return make({ ...w.deps, keep: { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), drop: (k) => m.delete(k) } }); };
test('a second device changes the approval: the first one says so, and a signed tip puts it right', async () => {
  const w = await world(), laptop = second(w); await w.pass.on(20n, 7); await laptop.on(5n, 7); await quick(w, 5n * D); assert.equal(await w.may(), 0n);
  const p = await w.pass.now(); assert.deepEqual([p.left, p.may, await w.pass.wrong(p, D)], [15n * D, 0n, 'allow']); await assert.rejects(quick(w), (e) => e.name === 'Pass' && e.why === 'allow'); assert.equal(await laptop.wrong(await laptop.now(), D), 'allow');
  await w.tips.tip(await w.tips.quote(PERSON, D)); assert.equal(await w.may(), 15n * D); await quick(w); assert.equal(await w.has(PERSON), 7n * D);
  await laptop.off(); assert.equal(await w.pass.wrong(await w.pass.now(), D), 'allow'); // off there takes it away here too
});
test('too little USDC is said, before anything is sent', async () => {
  const w = await world(); await w.pass.on(20n, 7); await w.tips.tip(await w.tips.quote(PERSON, 98n * D));
  const p = await w.pass.now(); assert.deepEqual([p.has, await w.pass.wrong(p, 2n * D), await w.pass.wrong(p, 3n * D)], [2n * D, '', 'short']); await assert.rejects(quick(w, 3n * D), (e) => e.why === 'short'); assert.equal(w.sent.length, 0);
});
test('a lost tip is only called sent when the tip itself is on Base', async () => {
  const w = await world(); await w.pass.on(5n, 7); const since = await w.tips.height(), rec = { from: FAN, person: PERSON, post: 7n, amount: D, since }, find = (more) => w.tips.found({ ...rec, ...more });
  w.refuse('tip'); await assert.rejects(w.tips.tip(await w.tips.quote(PERSON, D), 7n)); assert.equal(await find(), ''); // allowed, never sent
  await w.pass.off(); assert.deepEqual([await w.may(), await w.has(PERSON), await find()], [0n, 0n, '']); // nothing allowed any more, still never sent
  await w.pass.on(5n, 7); await quick(w); assert.equal(await find(), ''); // the same tip, from a pass
  w.refuse(''); await w.tips.tip(await w.tips.quote(PERSON, 2n * D), 7n); await w.tips.tip(await w.tips.quote(PERSON, D), 8n); assert.equal(await find(), ''); // another amount, another post
  const { hash } = await w.tips.tip(await w.tips.quote(PERSON, D), 7n); assert.equal(await find(), hash); assert.equal(await find({ skip: [hash] }), ''); assert.equal(await find({ since: await w.tips.height() }), ''); assert.equal(await find({ since: null }), '');
});
test('a no to the second step says that the first one stays, and off leaves another wallet alone', async () => {
  const w = await world(); w.refuse('openPass'); await assert.rejects(w.pass.on(5n, 7), (e) => e.code === 4001 && e.allowed === true); assert.equal(await w.may(), 5n * D); w.refuse('approve'); await assert.rejects(w.pass.on(5n, 7), (e) => !e.allowed);
  w.refuse(''); await w.pass.on(5n, 7); w.asked.length = 0; const r = await w.pass.off((s) => { if (s === 'unallow') w.be(PERSON); }); assert.deepEqual(w.asked, ['closePass']); assert.ok(r.rest.includes('allow'));
});
