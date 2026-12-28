// A tiny in-memory chain with Zocial on it, for the tests and the practice site. Nothing leaves this PC.
import fs from 'node:fs';
import { VM } from '@ethereumjs/vm';
import { Address, hexToBytes, bytesToHex } from '@ethereumjs/util';
import { decodeErrorResult, decodeFunctionResult, encodeFunctionData } from 'viem';

export const art = JSON.parse(fs.readFileSync(new URL('../contract/Zocial.json', import.meta.url), 'utf8'));

export async function makeChain() {
  const vm = await VM.create();
  const block = (time) => ({ header: { number: 1n, cliqueSigner: () => Address.zero(), coinbase: Address.zero(), timestamp: BigInt(time), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 60_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 1n } });
  const at = (hex) => new Address(hexToBytes(hex));
  const made = await vm.evm.runCall({ caller: at('0x' + '99'.repeat(20)), data: hexToBytes(art.bytecode), gasLimit: 10_000_000n });
  if (made.execResult.exceptionError) throw new Error('deploy failed: ' + made.execResult.exceptionError.error);
  const address = made.createdAddress.toString();
  /** Puts the code of a contract at an address of our choosing. */
  const place = async (to, bytecode) => { const m = await vm.evm.runCall({ caller: at('0x' + '98'.repeat(20)), data: hexToBytes(bytecode), gasLimit: 20_000_000n }); if (m.execResult.exceptionError) throw new Error('deploy failed'); if (!to) return m.createdAddress.toString(); await vm.stateManager.putContractCode(at(to), await vm.stateManager.getContractCode(m.createdAddress)); return to; };
  // One at a time: a question is rolled back when it is done, and must not take a payment that came in meanwhile with it.
  let line = Promise.resolve(); const raw = (...a) => { const r = line.then(() => run(...a)); line = r.catch(() => {}); return r; };
  const run = async (from, data, time, isStatic, to = address, value = 0n) => {
    if (isStatic) await vm.stateManager.checkpoint();
    const r = await vm.evm.runCall({ caller: at(from), to: at(to), data: hexToBytes(data), value, gasLimit: 60_000_000n, block: block(time ?? Math.floor(Date.now() / 1000)) });
    if (isStatic) await vm.stateManager.revert(); // only asked what would happen
    const e = r.execResult;
    return { ok: !e.exceptionError, data: bytesToHex(e.returnValue), gas: e.executionGasUsed, logs: (e.logs ?? []).map(([a, topics, d]) => ({ address: bytesToHex(a), topics: topics.map((t) => bytesToHex(t)), data: bytesToHex(d) })) };
  };
  const call = async (from, functionName, args = [], time) => {
    const r = await raw(from, encodeFunctionData({ abi: art.abi, functionName, args }), time);
    if (!r.ok) throw new Error(r.data === '0x' ? 'reverted' : decodeErrorResult({ abi: art.abi, data: r.data }).errorName);
    return { value: decodeFunctionResult({ abi: art.abi, functionName, data: r.data }), gas: r.gas, logs: r.logs };
  };
  return { vm, address, raw, call, place, deployGas: made.execResult.executionGasUsed };
}
