// The pass: one device tips for a tipper without asking each time. What a thief, a stranger and a lying dollar can do with it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VM } from '@ethereumjs/vm';
import { Account, Address, bytesToHex, hexToBytes } from '@ethereumjs/util';
import { decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeDeployData, encodeFunctionData } from 'viem';
import { compile } from './build.mjs';
const TIPS = compile('TipSplit'), USD = compile('TestDollar'), CALLER = compile('CallsBack');
const who = (n) => '0x' + n.repeat(20), IMAN = who('11'), FAN = who('22'), OTHER = who('33'), DEVICE = who('44'), THIEF = who('55');
const ONE = 1_000_000n, DAY = 86_400n, NOW = 1_800_000_000n, ETH = 10n ** 18n;

async function world() {
  const vm = await VM.create(), at = (h) => new Address(hexToBytes(h)); let now = NOW;
  const block = () => ({ header: { number: 1n, cliqueSigner: () => Address.zero(), coinbase: Address.zero(), timestamp: now, difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 60_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 1n } });
  const run = (from, to, data, value = 0n) => vm.evm.runCall({ caller: at(from), to: to && at(to), data: hexToBytes(data), value, gasLimit: 30_000_000n, block: block() });
  const deploy = async (data) => { const r = await run(who('99'), undefined, data); assert.ok(!r.execResult.exceptionError); return r.createdAddress.toString(); };
  const speak = (address, abi) => async (from, functionName, args = [], value = 0n) => {
    const r = (await run(from, address, encodeFunctionData({ abi, functionName, args }), value)).execResult, data = bytesToHex(r.returnValue);
    if (r.exceptionError) { let name = 'reverted'; try { name = decodeErrorResult({ abi, data }).errorName; } catch { /* not ours */ } throw new Error(name); }
    return { value: decodeFunctionResult({ abi, functionName, data }), gas: r.executionGasUsed, logs: (r.logs ?? []).map(([a, t, d]) => ({ address: bytesToHex(a), topics: t.map((x) => bytesToHex(x)), data: bytesToHex(d) })) };
  };
  const eth = async (a) => (await vm.stateManager.getAccount(at(a)))?.balance ?? 0n;
  for (const a of [FAN, OTHER]) await vm.stateManager.putAccount(at(a), new Account(0n, ETH));
  const usdAt = await deploy(USD.bytecode), tipsAt = await deploy(encodeDeployData({ ...TIPS, args: [usdAt] }));
  const usd = speak(usdAt, USD.abi), tips = speak(tipsAt, TIPS.abi), has = async (a) => (await usd(FAN, 'balanceOf', [a])).value;
  await usd(FAN, 'mint', [FAN, 100n * ONE]); await usd(FAN, 'approve', [tipsAt, 100n * ONE]);
  const left = async (tipper = FAN, device = DEVICE) => (await tips(FAN, 'passOf', [tipper, device])).value.left;
  const open = (over = {}, value = 0n, from = FAN) => { const p = { device: DEVICE, limit: 10n * ONE, most: 5n * ONE, until: now + 30n * DAY, ...over }; return tips(from, 'openPass', [p.device, p.limit, p.most, p.until], value); };
  const pay = (amount, { person = IMAN, post = 0n, seen = 0n, device = DEVICE, tipper = FAN } = {}) => tips(device, 'tipWithPass', [tipper, person, post, amount, seen]);
  /** Nothing may ever stay in the contract. */
  const empty = async () => { assert.equal(await has(tipsAt), 0n, 'USDC stayed'); assert.equal(await eth(tipsAt), 0n, 'ETH stayed'); };
  const become = async (a, code) => vm.stateManager.putContractCode(at(a), await vm.stateManager.getContractCode(at(await deploy(code))));
  return { become, usd, tips, has, eth, left, open, pay, empty, deploy, speak, tipsAt, usdAt, later: (s) => { now += s; }, time: () => now };
}

test('a tip with a pass comes from the tipper, and is theirs', async () => {
  const c = await world(); await c.open({}, 5n);
  const a = await c.deploy(USD.bytecode), b = await c.deploy(USD.bytecode); await c.tips(IMAN, 'setSplit', [[{ to: a, share: 7000 }, { to: b, share: 3000 }]]);
  const r = await c.pay(2n * ONE, { post: 7n, seen: 1n });
  assert.deepEqual([await c.has(FAN), await c.has(a), await c.has(b), await c.has(DEVICE), await c.left()], [98n * ONE, 1_400_000n, 600_000n, 0n, 8n * ONE]);
  const said = r.logs.filter((l) => l.address === c.tipsAt).map((l) => decodeEventLog({ abi: TIPS.abi, ...l }));
  assert.deepEqual(said.map((e) => [e.eventName, e.args.from]), [['Tipped', FAN], ['Paid', FAN], ['Paid', FAN]]);
  assert.equal((await c.tips(FAN, 'tipped', [7n, IMAN])).value, 2n * ONE);
  console.log('gas: tip with a pass to 2', r.gas); await c.empty();
});

test('gas money goes straight on to the device', async () => {
  const c = await world(), r = await c.open({}, 12345n); console.log('gas: open a pass', r.gas);
  assert.deepEqual([await c.eth(DEVICE), await c.eth(FAN)], [12345n, ETH - 12345n]); await c.empty();
  await assert.rejects(c.tips(FAN, 'tip', [IMAN, 0n, ONE, 0n], 1n)); // nothing else takes ETH
  await assert.rejects(c.tips(FAN, 'closePass', [DEVICE], 1n)); await c.empty();
});

test('a stolen device never gets past the limit, the most for one tip, or the time', async () => {
  const c = await world(); await c.open(); const steal = (n) => c.pay(n, { person: THIEF });
  await assert.rejects(steal(5n * ONE + 1n), /OverPerTip/); await assert.rejects(steal(2n ** 256n - 1n), /OverPerTip/); await assert.rejects(steal(2n ** 96n + 1n), /OverPerTip/);
  await steal(5n * ONE); await steal(4n * ONE); await assert.rejects(steal(ONE + 1n), /OverLimit/); await steal(ONE);
  await assert.rejects(steal(1n), /OverLimit/); await assert.rejects(steal(0n), /NoAmount/);
  assert.deepEqual([await c.has(THIEF), await c.has(FAN)], [10n * ONE, 90n * ONE]);
  await assert.rejects(c.open({}, 0n, DEVICE), /BadDevice/); // it cannot open one for itself
  await assert.rejects(c.usd(DEVICE, 'transferFrom', [FAN, THIEF, 1n])); // and the dollar does not know it
  const d = await world(); await d.open({ until: d.time() + 100n }); d.later(100n); await d.pay(ONE); d.later(1n); await assert.rejects(d.pay(ONE), /PassOver/); assert.equal(await d.has(FAN), 99n * ONE);
});

test('a refused tip gives its part of the limit back', async () => {
  const c = await world(); await c.open(); await c.tips(IMAN, 'setSplit', [[{ to: IMAN, share: 10_000 }]]);
  await assert.rejects(c.pay(ONE, { seen: 0n }), /SplitHasChanged/); await assert.rejects(c.pay(ONE, { person: c.tipsAt }), /NoPerson/);
  await c.usd(FAN, 'sayNo'); await assert.rejects(c.pay(ONE, { seen: 1n }), /NotPaid/); assert.equal(await c.left(), 10n * ONE);
});

test('nobody else can use, block, close or take over a device', async () => {
  const c = await world();
  await c.open({ limit: ONE, most: ONE }, 0n, OTHER); // a stranger saw the device and was first. It is only a pass on the stranger's own money
  await c.open(); await c.pay(5n * ONE); assert.deepEqual([await c.left(), await c.left(OTHER)], [5n * ONE, ONE]);
  await c.tips(OTHER, 'closePass', [DEVICE]); assert.equal(await c.left(), 5n * ONE);
  await assert.rejects(c.tips(OTHER, 'closePass', [DEVICE]), /NoPass/); await assert.rejects(c.pay(ONE, { device: OTHER }), /NoPass/); await assert.rejects(c.pay(ONE, { tipper: OTHER }), /NoPass/);
  await assert.rejects(c.tips(DEVICE, 'closePass', [DEVICE]), /NoPass/); await c.pay(ONE); assert.equal(await c.left(), 4n * ONE);
});

test('closing works at once, and a live pass cannot be opened on top', async () => {
  const c = await world(); await c.open(); await c.pay(3n * ONE);
  await assert.rejects(c.open({ limit: 100n * ONE }), /PassStillOpen/); assert.equal(await c.left(), 7n * ONE);
  await c.tips(FAN, 'closePass', [DEVICE]); await assert.rejects(c.pay(1n), /NoPass/); await assert.rejects(c.tips(FAN, 'closePass', [DEVICE]), /NoPass/);
  assert.deepEqual((await c.tips(FAN, 'passOf', [FAN, DEVICE])).value, { left: 0n, mostPerTip: 0n, until: 0n });
  await c.open({ limit: ONE, most: ONE }); await c.pay(ONE); assert.equal(await c.has(FAN), 96n * ONE);
  c.later(31n * DAY); await c.open({ limit: 2n * ONE, most: ONE }); assert.equal(await c.left(), 2n * ONE); // a pass that is over can be opened again
});

test('two passes and an approval that covers one: the approval is the real ceiling', async () => {
  const c = await world(), two = who('66'); await c.usd(FAN, 'approve', [c.tipsAt, 10n * ONE]); await c.open(); await c.open({ device: two });
  await c.pay(5n * ONE); await c.pay(4n * ONE, { device: two }); await assert.rejects(c.pay(2n * ONE)); await c.pay(ONE, { device: two }); await assert.rejects(c.pay(1n)); await assert.rejects(c.pay(1n, { device: two }));
  assert.deepEqual([await c.has(FAN), await c.left(), await c.left(FAN, two)], [90n * ONE, 5n * ONE, 5n * ONE]); await c.empty();
});

test('refuses a pass that makes no sense', async () => {
  const c = await world(), code = await c.deploy(USD.bytecode), bad = (over, why) => assert.rejects(c.open(over), why);
  await bad({ limit: 0n }, /BadPass/); await bad({ most: 0n }, /BadPass/); await bad({ limit: ONE, most: ONE + 1n }, /BadPass/); await bad({ limit: 100n * ONE + 1n }, /BadPass/); await bad({ limit: 2n ** 96n + ONE }, /BadPass/);
  await bad({ until: c.time() }, /BadPass/); await bad({ until: c.time() + 90n * DAY + 1n }, /BadPass/); await bad({ until: 2n ** 64n + c.time() + 9n }, /BadPass/);
  await bad({ device: who('00') }, /BadDevice/); await bad({ device: FAN }, /BadDevice/); await bad({ device: code }, /BadDevice/); await bad({ device: c.tipsAt }, /BadDevice/);
  await c.open({ limit: 100n * ONE, most: 100n * ONE, until: c.time() + 90n * DAY }); assert.equal(await c.left(), 100n * ONE);
});

test('the signed tip works as before, with or without a pass', async () => {
  const c = await world(); await c.open(); await c.tips(FAN, 'tip', [IMAN, 1n, 20n * ONE, 0n]); assert.deepEqual([await c.left(), await c.has(IMAN)], [10n * ONE, 20n * ONE]);
  await c.pay(ONE, { post: 1n }); assert.equal((await c.tips(FAN, 'tipped', [1n, IMAN])).value, 21n * ONE); await c.empty();
  await c.usd(FAN, 'approve', [c.tipsAt, 0n]); await assert.rejects(c.pay(ONE)); assert.equal(await c.left(), 9n * ONE); // no approval, no tip
});

test('all of them close at once, with no device and no list needed', async () => {
  const c = await world(), two = who('66'); await c.open(); await c.open({ device: two }); await c.open({ limit: ONE, most: ONE }, 0n, OTHER);
  await c.tips(FAN, 'closeAllPasses'); for (const device of [DEVICE, two]) { await assert.rejects(c.pay(1n, { device }), /NoPass/); assert.equal(await c.left(FAN, device), 0n); }
  assert.equal(await c.left(OTHER), ONE); // only your own
  await c.tips(FAN, 'closeAllPasses'); await c.open({ limit: 2n * ONE, most: ONE }); await c.pay(ONE); assert.equal(await c.left(), ONE);
});

test('a dollar that is also the device, and tips again inside its own transfer, stops at the limit', async () => {
  const c = await world(), evil = who('77'), at = await c.deploy(encodeDeployData({ ...TIPS, args: [evil] })), t = c.speak(at, TIPS.abi), e = c.speak(evil, CALLER.abi);
  await t(FAN, 'openPass', [evil, 10n, 3n, c.time() + 9n]); await c.become(evil, CALLER.bytecode); // it had no code when the pass was opened
  await assert.rejects(t(FAN, 'openPass', [await c.deploy(CALLER.bytecode), 10n, 3n, c.time() + 9n]), /BadDevice/);
  await e(FAN, 'aim', [at, FAN, evil, 3n]); await t(evil, 'tipWithPass', [FAN, IMAN, 5n, 3n, 0n]);
  assert.equal((await e(FAN, 'moved')).value, 9n); assert.equal((await t(FAN, 'tipped', [5n, IMAN])).value, 9n); // three times 3, and the fourth is refused
  assert.equal((await t(FAN, 'passOf', [FAN, evil])).value.left, 1n); await assert.rejects(t(evil, 'tipWithPass', [FAN, IMAN, 5n, 3n, 0n]), /OverLimit/);
});
