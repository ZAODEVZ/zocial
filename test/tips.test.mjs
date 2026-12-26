import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { VM } from '@ethereumjs/vm';
import { Address, bytesToHex, hexToBytes } from '@ethereumjs/util';
import { encodeDeployData, encodeFunctionData } from 'viem';
import { compile } from '../contract/tips/build.mjs';
import { amountOf, dollars, evenly, make, sharesOf, wrongWith } from '../src/tips.js';
const TIPS = JSON.parse(fs.readFileSync(new URL('../contract/tips/TipSplit.json', import.meta.url), 'utf8')), USD = compile('TestDollar');
const PERSON = '0x' + '11'.repeat(20), FAN = '0x' + '22'.repeat(20), D = 1_000_000n;
async function world() { // the real contract on a small chain in memory, and a pretend wallet in front of it
  const vm = await VM.create(), at = (h) => new Address(hexToBytes(h)); let who = FAN, asked = [], before = null;
  const run = (from, to, data, isStatic) => vm.evm.runCall({ caller: at(from), to: to && at(to), data: hexToBytes(data), gasLimit: 30_000_000n, isStatic });
  const deploy = async (data) => (await run('0x' + '99'.repeat(20), undefined, data)).createdAddress.toString();
  const go = async (from, to, data) => { const r = (await run(from, to, data)).execResult; return { status: r.exceptionError ? 'reverted' : 'success', data: bytesToHex(r.returnValue), logs: (r.logs ?? []).map(([a, t, d]) => ({ address: bytesToHex(a), topics: t.map((x) => bytesToHex(x)), data: bytesToHex(d) })) }; };
  const usdc = await deploy(USD.bytecode), tipsAt = await deploy(encodeDeployData({ ...TIPS, args: [usdc] })), usd = (from, functionName, args) => go(from, usdc, encodeFunctionData({ abi: USD.abi, functionName, args }));
  const homes = []; for (let i = 0; i < 5; i++) homes.push(await deploy(USD.bytecode));
  await usd(FAN, 'mint', [FAN, 10n * D]);
  const call = async ({ from = FAN, to, data }) => { await vm.stateManager.checkpoint(); try { const r = await go(from, to, data); if (r.status !== 'success') throw Object.assign(new Error('reverted'), { data: r.data }); return r.data; } finally { await vm.stateManager.revert(); } };
  const send = async (to, data, sent = () => {}) => { asked.push(to === usdc ? 'allow' : 'tips'); await before?.(); sent('0xabc'); return { ...(await go(who, to, data)), hash: '0xabc' }; };
  const t = make({ at: tipsAt, usdc, call, send, me: () => who });
  return { t, usdc, tipsAt, homes, asked, usd, make: (more) => make({ at: tipsAt, usdc, call, send, me: () => who, ...more }), as: async (a, f) => { const was = who; who = a; try { return await f(); } finally { who = was; } }, between: (f) => { before = f; }, has: async (a) => BigInt(await call({ to: usdc, data: encodeFunctionData({ abi: USD.abi, functionName: 'balanceOf', args: [a] }) })) };
}
test('amounts: only real ones, and no cent goes missing', () => {
  assert.equal(amountOf('1'), D); assert.equal(amountOf(' $2.50 '), 2_500_000n); assert.equal(amountOf('0,05'), 50_000n); assert.equal(amountOf('500'), 500n * D);
  for (const no of ['', '0', '0.001', '500.01', '-1', '1e3', '1.234', 'one', '1 2', '99999999', null]) assert.equal(amountOf(no), null, String(no));
  assert.equal(dollars(D), '$1.00'); assert.equal(dollars(202_000n), '$0.202'); assert.equal(dollars(1n), '$0.000001'); assert.equal(dollars(12_340_000n), '$12.34');
  for (let n = 1; n <= 20; n++) assert.equal(evenly(n).reduce((a, b) => a + b, 0), 10_000);
});
test('a split is only saved when it is exactly whole', () => {
  const p = (...s) => s.map((share, i) => ({ to: '0x' + String(i + 1).padStart(40, '0'), share }));
  assert.equal(wrongWith([]), ''); assert.equal(wrongWith(p(5000, 5000)), ''); assert.equal(wrongWith(p(5000, 2500)), '25% left to share out.'); assert.equal(wrongWith(p(9000, 2000)), '10% too much.');
  assert.ok(wrongWith(p(10_000, 0))); assert.ok(wrongWith([{ to: 'dj-zao', share: 10_000 }])); assert.ok(wrongWith([...p(5000), ...p(5000)])); assert.ok(wrongWith(p(...evenly(21))));
});
test('one dollar to five Hearths is 20 cents each, and the wallet allows only that dollar', async () => {
  const w = await world(); await w.as(PERSON, () => w.t.saveSplit(w.homes.map((to, i) => ({ to, share: evenly(5)[i] }))));
  const q = await w.t.quote(PERSON, D); assert.deepEqual(q.parts.map((p) => [p.amount, p.share]), Array(5).fill([200_000n, 2000])); assert.equal(q.own, false);
  w.asked.length = 0; const steps = []; await w.t.tip(q, 7n, (s) => steps.push(s)); assert.deepEqual(steps, ['allow', 'tip', 'sending']); assert.deepEqual(w.asked, ['allow', 'tips']);
  for (const h of w.homes) assert.equal(await w.has(h), 200_000n); assert.equal(await w.has(w.tipsAt), 0n); assert.equal(await w.has(FAN), 9n * D); assert.equal(await w.t.tipped(7n, PERSON), D);
  assert.equal((await w.t.purse(1n)).allow, true); // nothing is left allowed
});
test('no split picked: it goes to their own wallet, and the app can say so', async () => { const w = await world(), q = await w.t.quote(PERSON, 2n * D); assert.equal(q.own, true); await w.t.tip(q); assert.equal(await w.has(PERSON), 2n * D); });
test('they changed the split after you looked: the wallet is never asked', async () => {
  const w = await world(), q = await w.t.quote(PERSON, D); await w.as(PERSON, () => w.t.saveSplit([{ to: w.homes[0], share: 10_000 }])); await w.usd(FAN, 'approve', [w.tipsAt, D]); w.asked.length = 0;
  await assert.rejects(w.t.tip(q), (e) => e.name === 'SplitHasChanged' && /Look again/.test(e.message)); assert.deepEqual(w.asked, []); assert.equal(await w.has(FAN), 10n * D);
});
test('and if they change it while the wallet is open, nothing moves', async () => {
  const w = await world(), q = await w.t.quote(PERSON, D); await w.usd(FAN, 'approve', [w.tipsAt, D]); let once = true; const other = w.make({ me: () => PERSON });
  w.between(async () => { if (once) { once = false; await w.as(PERSON, () => other.saveSplit([{ to: w.homes[0], share: 10_000 }])); } }); await assert.rejects(w.t.tip(q), /Nothing was sent/); assert.equal(await w.has(FAN), 10n * D);
});
test('not enough USDC, yourself, a treasury that is not there, a wrong contract, and a no from the wallet', async () => {
  const w = await world(); w.asked.length = 0;
  await assert.rejects(w.t.tip(await w.t.quote(PERSON, 12n * D)), (e) => e.name === 'Short' && /\$2\.00 more/.test(e.message)); await assert.rejects(w.t.tip(await w.t.quote(FAN, D)), /That is you/);
  await assert.rejects(w.t.saveSplit([{ to: '0x' + '77'.repeat(20), share: 10_000 }]), /does not exist on Base yet/); assert.deepEqual(w.asked, []);
  await assert.rejects(w.make({ usdc: w.homes[0] }).quote(PERSON, D), /not set up right/);
  await assert.rejects(w.make({ send: async () => { throw Object.assign(new Error('no'), { code: 4001 }); } }).tip(await w.t.quote(PERSON, D)), (e) => e.code === 4001); assert.equal(await w.has(FAN), 10n * D);
});
test('a receipt that does not show the tip is not called done', async () => { const w = await world(), q = await w.t.quote(PERSON, D); await w.usd(FAN, 'approve', [w.tipsAt, D]); await assert.rejects(w.make({ send: async () => ({ status: 'success', logs: [], hash: '0x1' }) }).tip(q), (e) => e.sent === true && e.hash === '0x1'); });
test('what the page shows is what the contract does, to the last millionth', async () => {
  const w = await world();
  for (const n of [1, 3, 5]) { await w.as(PERSON, () => w.t.saveSplit(w.homes.slice(0, n).map((to, i) => ({ to, share: evenly(n)[i] })))); for (const a of [10_000n, 12_340_000n, 1_010_000n, 70_000n]) { const q = await w.t.quote(PERSON, a); assert.deepEqual(sharesOf(q.parts, a), q.parts.map((p) => p.amount)); } }
});
test('a wallet that goes quiet after it was asked is never called a failure, a clear no is', async () => {
  const w = await world(), q = await w.t.quote(PERSON, D), quiet = (on, more) => w.make({ send: async (to, data) => { if ((to === w.usdc) !== on) return { status: 'success', logs: (await w.usd(FAN, 'approve', [w.tipsAt, D])).logs, hash: '0x1' }; throw Object.assign(new Error('Connection lost'), { asked: true, ...more }); } });
  await assert.rejects(quiet(true).tip(q), (e) => !e.sent && /tip was not sent/.test(e.message)); // only the first step
  await assert.rejects(quiet(false).tip(q), (e) => e.sent === true); await assert.rejects(quiet(false, { code: 4001 }).tip(q), (e) => !e.sent && e.code === 4001);
  await w.usd(FAN, 'approve', [w.tipsAt, D]); assert.equal(await w.t.used(FAN, D), false); await w.t.tip(q); assert.equal(await w.t.used(FAN, D), true);
});
