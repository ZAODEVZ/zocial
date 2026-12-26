// Runs the tip splitter on a small in-memory chain. Nothing leaves this PC.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { VM } from '@ethereumjs/vm';
import { Address, bytesToHex, hexToBytes } from '@ethereumjs/util';
import { decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeDeployData, encodeFunctionData } from 'viem';
import { compile } from './build.mjs';

const TIPS = compile('TipSplit'), USD = compile('TestDollar');
const IMAN = '0x' + '11'.repeat(20), FAN = '0x' + '22'.repeat(20), OTHER = '0x' + '33'.repeat(20);
const ONE = 1_000_000n;

async function setup(hearths = 5) {
  const vm = await VM.create();
  const at = (h) => new Address(hexToBytes(h));
  const run = async (from, to, data) => (await vm.evm.runCall({ caller: at(from), to: to && at(to), data: hexToBytes(data), gasLimit: 30_000_000n }));
  const deploy = async (data) => {
    const r = await run('0x' + '99'.repeat(20), undefined, data);
    assert.ok(!r.execResult.exceptionError);
    return r.createdAddress.toString();
  };
  const caller = (address, abi) => async (from, functionName, args = []) => {
    const r = (await run(from, address, encodeFunctionData({ abi, functionName, args }))).execResult;
    const data = bytesToHex(r.returnValue);
    if (r.exceptionError) {
      let name = 'reverted'; try { name = decodeErrorResult({ abi, data }).errorName; } catch { /* not ours */ }
      throw new Error(name);
    }
    return { value: decodeFunctionResult({ abi, functionName, data }), gas: r.executionGasUsed, logs: (r.logs ?? []).map(([a, t, d]) => ({ address: bytesToHex(a), topics: t.map((x) => bytesToHex(x)), data: bytesToHex(d) })) };
  };
  const usdAt = await deploy(USD.bytecode);
  const tipsAt = await deploy(encodeDeployData({ ...TIPS, args: [usdAt] }));
  const usd = caller(usdAt, USD.abi), tips = caller(tipsAt, TIPS.abi);
  const vaults = [];
  for (let i = 0; i < hearths; i++) vaults.push(await deploy(USD.bytecode)); // any contract can stand in for a treasury
  await usd(FAN, 'mint', [FAN, 100n * ONE]);
  await usd(FAN, 'approve', [tipsAt, 100n * ONE]);
  const has = async (who) => (await usd(FAN, 'balanceOf', [who])).value;
  return { usd, tips, vaults, has, usdAt, tipsAt };
}
const even = (list) => list.map((to) => ({ to, share: 10_000 / list.length }));

test('the saved build matches the source', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(new URL('TipSplit.json', import.meta.url), 'utf8')), TIPS);
});

test("Zaal's example: 1 dollar and 5 Hearths is 20 cents each", async () => {
  const c = await setup(5);
  await c.tips(IMAN, 'setSplit', [even(c.vaults)]);
  const r = await c.tips(FAN, 'tip', [IMAN, 7n, ONE, 1n]);
  for (const v of c.vaults) assert.equal(await c.has(v), 200_000n);
  assert.equal(await c.has(FAN), 99n * ONE);
  assert.equal(await c.has(IMAN), 0n);
  assert.equal(await c.has(c.tipsAt), 0n);
  assert.equal((await c.tips(FAN, 'tipped', [7n, IMAN])).value, ONE);
  const ours = r.logs.filter((l) => l.address === c.tipsAt).map((l) => decodeEventLog({ abi: TIPS.abi, ...l }));
  assert.deepEqual(ours.map((e) => e.eventName), ['Tipped', 'Paid', 'Paid', 'Paid', 'Paid', 'Paid']);
  console.log('gas for a tip to 5 Hearths:', r.gas);
});

test('before anyone picks, a tip goes to their own wallet', async () => {
  const c = await setup(1);
  await c.tips(FAN, 'tip', [IMAN, 0n, ONE, 0n]);
  assert.equal(await c.has(IMAN), ONE);
});

test('picked percentages, with a part kept, and going back to none', async () => {
  const c = await setup(2);
  await c.tips(IMAN, 'setSplit', [[{ to: c.vaults[0], share: 7000 }, { to: c.vaults[1], share: 2500 }, { to: IMAN, share: 500 }]]);
  await c.tips(FAN, 'tip', [IMAN, 0n, 10n * ONE, 1n]);
  assert.deepEqual([await c.has(c.vaults[0]), await c.has(c.vaults[1]), await c.has(IMAN)], [7n * ONE, 2_500_000n, 500_000n]);
  await c.tips(IMAN, 'setSplit', [[]]);
  assert.equal((await c.tips(FAN, 'splitOf', [IMAN])).value.length, 0);
  await c.tips(FAN, 'tip', [IMAN, 0n, ONE, 2n]);
  assert.equal(await c.has(IMAN), 1_500_000n);
});

test('the parts always add up to the tip, whatever the size, and match the preview', async () => {
  const c = await setup(3);
  await c.tips(IMAN, 'setSplit', [[{ to: c.vaults[0], share: 3334 }, { to: c.vaults[1], share: 3333 }, { to: c.vaults[2], share: 3333 }]]);
  for (const amount of [1n, 2n, 3n, 7n, 99n, 10_001n, 1_234_567n]) {
    const before = await Promise.all(c.vaults.map(c.has));
    const [to, amounts] = (await c.tips(FAN, 'preview', [IMAN, amount])).value;
    assert.equal(amounts.reduce((a, b) => a + b, 0n), amount);
    await c.tips(FAN, 'tip', [IMAN, 0n, amount, 1n]);
    assert.deepEqual(to.map((x) => x.toLowerCase()), c.vaults);
    for (let i = 0; i < 3; i++) assert.equal(await c.has(c.vaults[i]) - before[i], amounts[i]);
  }
  assert.equal(await c.has(c.tipsAt), 0n);
});

test('refuses a bad split and keeps the old one', async () => {
  const c = await setup(2);
  const [a, b] = c.vaults;
  await c.tips(IMAN, 'setSplit', [even([a])]);
  const bad = (parts, why) => assert.rejects(c.tips(IMAN, 'setSplit', [parts]), why);
  await bad([{ to: a, share: 9999 }], /NotWhole/);
  await bad([{ to: a, share: 6000 }, { to: b, share: 6000 }], /NotWhole/);
  await bad([{ to: a, share: 5000 }, { to: a, share: 5000 }], /SameTwice/);
  await bad([{ to: a, share: 10_000 }, { to: b, share: 0 }], /EmptyShare/);
  await bad([{ to: OTHER, share: 10_000 }], /NotATreasury/); // nothing is at that address yet
  await bad([{ to: '0x' + '00'.repeat(20), share: 10_000 }], /NotATreasury/);
  await bad([{ to: c.tipsAt, share: 10_000 }], /NotATreasury/);
  await bad([{ to: c.usdAt, share: 10_000 }], /NotATreasury/);
  await bad(Array.from({ length: 21 }, () => ({ to: a, share: 1 })), /TooManyParts/);
  const kept = (await c.tips(FAN, 'splitOf', [IMAN])).value;
  assert.deepEqual([kept.length, kept[0].to.toLowerCase(), kept[0].share], [1, a, 10_000]);
  assert.equal((await c.tips(FAN, 'version', [IMAN])).value, 1n);
});

test('nothing moves if the person changed the split after the tipper saw it', async () => {
  const c = await setup(2);
  await c.tips(IMAN, 'setSplit', [even([c.vaults[0]])]);
  await c.tips(IMAN, 'setSplit', [even([c.vaults[1]])]);
  await assert.rejects(c.tips(FAN, 'tip', [IMAN, 0n, ONE, 1n]), /SplitHasChanged/);
  assert.equal(await c.has(FAN), 100n * ONE);
});

test('every part is paid or none is', async () => {
  const c = await setup(3);
  await c.tips(IMAN, 'setSplit', [[{ to: c.vaults[0], share: 5000 }, { to: c.vaults[1], share: 3000 }, { to: c.vaults[2], share: 2000 }]]);
  await c.usd(FAN, 'block_', [c.vaults[2]]);
  await assert.rejects(c.tips(FAN, 'tip', [IMAN, 3n, ONE, 1n]));
  assert.deepEqual([await c.has(FAN), await c.has(c.vaults[0]), (await c.tips(FAN, 'tipped', [3n, IMAN])).value], [100n * ONE, 0n, 0n]);
  const d = await setup(1);
  await d.usd(FAN, 'sayNo');
  await assert.rejects(d.tips(FAN, 'tip', [IMAN, 0n, ONE, 0n]), /NotPaid/);
});

test('nobody can spend for someone else, or over what they allowed', async () => {
  const c = await setup(1);
  await assert.rejects(c.tips(OTHER, 'tip', [IMAN, 0n, ONE, 0n])); // OTHER allowed nothing, FAN's allowance is not used
  assert.equal(await c.has(FAN), 100n * ONE);
  await assert.rejects(c.tips(FAN, 'tip', [IMAN, 0n, 101n * ONE, 0n]));
  await assert.rejects(c.tips(FAN, 'tip', [IMAN, 0n, 0n, 0n]), /NoAmount/);
  await assert.rejects(c.tips(FAN, 'tip', ['0x' + '00'.repeat(20), 0n, ONE, 0n]), /NoPerson/);
});

test('naming the wrong person for a post does not change the real author\'s total', async () => {
  const c = await setup(1);
  await c.tips(FAN, 'tip', [OTHER, 9n, ONE, 0n]);
  assert.equal((await c.tips(FAN, 'tipped', [9n, IMAN])).value, 0n);
});

test('a tip to the contract itself is refused, so nothing can get stuck in it', async () => {
  const { tips, has, tipsAt } = await setup(1);
  await assert.rejects(tips(FAN, 'tip', [tipsAt, 0n, ONE, 0n]), /NoPerson/);
  assert.equal(await has(tipsAt), 0n); assert.equal(await has(FAN), 100n * ONE);
});

test('the largest split, 20 Hearths, still fits easily in one transaction', async () => {
  const c = await setup(20);
  const s = await c.tips(IMAN, 'setSplit', [even(c.vaults)]);
  const r = await c.tips(FAN, 'tip', [IMAN, 1n, ONE, 1n]);
  assert.equal(await c.has(c.vaults[19]), 50_000n);
  console.log('gas: set 20', s.gas, 'tip 20', r.gas);
  assert.ok(r.gas < 3_000_000n);
});
