// A dry run on the live state of Base: real USDC, real Hearth treasuries, a real holder's balance.
// It asks a node "what would happen", signs nothing and sends nothing.
import { decodeFunctionResult, encodeDeployData, encodeFunctionData, getContractAddress, parseAbi } from 'viem';
import fs from 'node:fs';
const T = JSON.parse(fs.readFileSync(new URL('TipSplit.json', import.meta.url), 'utf8'));
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const ERC = parseAbi(['function approve(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)']);
const TREASURIES = { 'WaveWarZ Africa': '0xf6a3b4db5b0a637c8bbd2267a2ba18c09714530a', 'IMan Afrikah': '0xdaf568fc363154b1f1a2b514af3334c6eb94053a', Zoostr: '0x74dc182017d698e5d262b6a87a3e35ac9125bbed', ZABAL: '0xe0faa499d6711870211505bd9ae2105206af1462', 'ZABAL GAMEZ': '0x96a33d5a348f5f46a7a807b04ac7f0cacd23269b' };
const NOT_MADE = '0x946b564be33cc56e2983d1d1a18e5719525a10d4'; // DJ ZAO's promised address, empty on 26 Dec 2026
const person = '0x1111111111111111111111111111111111111111', maker = '0x9999999999999999999999999999999999999999';
const payer = '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb'; // Morpho's contract, only because it always holds USDC
const RPC = process.env.BASE_RPC ?? 'https://base-rpc.publicnode.com';
const tips = getContractAddress({ from: maker, nonce: 0n });
const t = (functionName, args) => encodeFunctionData({ abi: T.abi, functionName, args });
const e = (functionName, args) => encodeFunctionData({ abi: ERC, functionName, args });
const addrs = Object.values(TREASURIES), bal = () => addrs.map((a) => ({ from: payer, to: USDC, data: e('balanceOf', [a]) }));
const device = '0x7777777777777777777777777777777777777777', until = BigInt(Math.floor(Date.now() / 1000) + 86_400);
const calls = [
  { from: maker, data: encodeDeployData({ abi: T.abi, bytecode: T.bytecode, args: [USDC] }) },
  { from: person, to: tips, data: t('setSplit', [[{ to: NOT_MADE, share: 10_000 }]]) },
  { from: person, to: tips, data: t('setSplit', [addrs.map((to) => ({ to, share: 2000 }))]) },
  { from: payer, to: USDC, data: e('approve', [tips, 1_000_000n]) },
  ...bal(),
  { from: payer, to: tips, data: t('tip', [person, 1n, 1_000_000n, 1n]) },
  ...bal(),
  // Then the same payer opens a pass, and the device tips twice. The second one is over the limit.
  { from: payer, to: USDC, data: e('approve', [tips, 5_000_000n]) },
  { from: payer, to: tips, data: t('openPass', [device, 1_500_000n, 1_000_000n, until]) },
  { from: device, to: tips, data: t('tipWithPass', [payer, person, 1n, 1_000_000n, 1n]) },
  { from: device, to: tips, data: t('tipWithPass', [payer, person, 1n, 1_000_000n, 1n]) },
  { from: payer, to: tips, data: t('closeAllPasses', []) },
  { from: device, to: tips, data: t('tipWithPass', [payer, person, 1n, 1n, 1n]) },
  ...bal(),
];
const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_simulateV1', params: [{ blockStateCalls: [{ calls }], validation: false }, 'latest'] }) })).json();
if (r.error) throw new Error(r.error.message);
const out = r.result[0].calls, n = addrs.length, ok = (c) => c.status === '0x1';
const num = (c) => decodeFunctionResult({ abi: ERC, functionName: 'balanceOf', data: c.returnData });
console.log('launch', ok(out[0]), 'gas', Number(out[0].gasUsed));
console.log('empty treasury refused', !ok(out[1]));
console.log('set 5 treasuries', ok(out[2]), 'gas', Number(out[2].gasUsed));
console.log('tip of 1 USDC', ok(out[4 + n]), 'gas', Number(out[4 + n].gasUsed));
let all = ok(out[0]) && !ok(out[1]) && ok(out[2]) && ok(out[4 + n]);
Object.keys(TREASURIES).forEach((name, i) => { const got = num(out[5 + n + i]) - num(out[4 + i]); all &&= got === 200_000n; console.log(' ', name, 'gets', Number(got) / 1e6, 'USDC'); });
const p = 5 + 2 * n, [open, first, over, shut, after] = [1, 2, 3, 4, 5].map((i) => out[p + i]);
console.log('open a pass', ok(open), 'gas', Number(open.gasUsed)); console.log('tip with the pass', ok(first), 'gas', Number(first.gasUsed)); console.log('over the limit refused', !ok(over)); console.log('refused after closing', ok(shut) && !ok(after));
all &&= ok(open) && ok(first) && !ok(over) && ok(shut) && !ok(after) && addrs.every((_, i) => num(out[p + 6 + i]) - num(out[5 + n + i]) === 200_000n);
console.log(all ? 'ALL GOOD' : 'SOMETHING IS WRONG'); process.exitCode = all ? 0 : 1;
