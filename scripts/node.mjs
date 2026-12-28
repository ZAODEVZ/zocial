// The part of a node that takes transactions signed by somebody's own key, for the tests and the practice site. It checks the
// signature and the count, charges the fee and moves ETH, like Base does. Nothing leaves this PC.
import { Account, Address, hexToBytes } from '@ethereumjs/util';
import { keccak256, parseTransaction, recoverTransactionAddress } from 'viem';
export const BASE_FEE = 5_000_000n; // 0.005 gwei, about what Base asks

/** chain: from chain.mjs. put(hash, receipt) keeps the receipt. */
export function makeNode(chain, { chainId = 31337, put = () => {} } = {}) {
  const vm = chain.vm, at = (a) => new Address(hexToBytes(a)), counts = new Map(), seen = new Map(), receipts = new Map();
  const balance = async (a) => (await vm.stateManager.getAccount(at(a)))?.balance ?? 0n;
  const give = async (a, n) => { const x = (await vm.stateManager.getAccount(at(a))) ?? new Account(); x.balance += n; if (x.balance < 0n) throw new Error('insufficient funds for gas * price + value'); await vm.stateManager.putAccount(at(a), x); };
  const done = (hash, from, to, r) => { const x = { transactionHash: hash, transactionIndex: '0x0', blockHash: '0x' + '1'.repeat(64), blockNumber: '0x1', from, to, contractAddress: null, cumulativeGasUsed: '0x1', gasUsed: '0x' + r.gas.toString(16), effectiveGasPrice: '0x1', logsBloom: '0x' + '0'.repeat(512), type: '0x2', status: r.ok ? '0x1' : '0x0', logs: r.logs.map((l, i) => ({ ...l, transactionHash: hash, logIndex: '0x' + i.toString(16), blockNumber: '0x1', blockHash: '0x' + '1'.repeat(64), transactionIndex: '0x0', removed: false })) }; receipts.set(hash, x); put(hash, x); return x; };
  const say = (code, message, data) => { throw Object.assign(new Error(message), { code, data }); };
  const methods = {
    eth_getBalance: async ([a]) => '0x' + (await balance(a)).toString(16),
    eth_getTransactionCount: ([a]) => '0x' + (counts.get(a.toLowerCase()) ?? 0).toString(16),
    eth_maxPriorityFeePerGas: () => '0xf4240', eth_getBlockByNumber: () => ({ number: '0x1', baseFeePerGas: '0x' + BASE_FEE.toString(16), timestamp: '0x' + Math.floor(Date.now() / 1000).toString(16) }),
    eth_call: async ([tx]) => { const r = await chain.raw(tx.from ?? '0x' + '0'.repeat(40), tx.data, undefined, true, tx.to, BigInt(tx.value ?? 0)); return r.ok ? r.data : say(3, 'execution reverted', r.data); },
    eth_estimateGas: async ([tx]) => { if (!tx.data || tx.data === '0x') return '0x5208'; const r = await chain.raw(tx.from, tx.data, undefined, true, tx.to, BigInt(tx.value ?? 0)); return r.ok ? '0x' + (r.gas + 30_000n).toString(16) : say(3, 'execution reverted', r.data); },
    eth_getTransactionByHash: ([h]) => seen.get(h) ?? null, eth_getTransactionReceipt: ([h]) => receipts.get(h) ?? null,
    eth_sendRawTransaction: async ([raw]) => {
      const tx = parseTransaction(raw), from = (await recoverTransactionAddress({ serializedTransaction: raw })).toLowerCase(), hash = keccak256(raw), value = tx.value ?? 0n;
      if (tx.chainId !== chainId) say(-32000, 'wrong chain'); if ((tx.nonce ?? 0) !== (counts.get(from) ?? 0)) say(-32000, 'nonce too low'); if (tx.maxFeePerGas < BASE_FEE) say(-32000, 'max fee per gas less than block base fee');
      if ((await balance(from)) < tx.gas * tx.maxFeePerGas + value) say(-32000, 'insufficient funds for gas * price + value');
      counts.set(from, (counts.get(from) ?? 0) + 1); seen.set(hash, { hash });
      const r = await chain.raw(from, tx.data ?? '0x', undefined, false, tx.to, value), used = tx.data && tx.data !== '0x' ? r.gas + 30_000n : 21_000n;
      await give(from, -(used * (BASE_FEE + tx.maxPriorityFeePerGas))); done(hash, from, tx.to, { ...r, ok: r.ok && used <= tx.gas, gas: used }); return hash;
    },
  };
  return { methods, balance, give, receipts, rpc: async (m, p = []) => { if (!methods[m]) throw new Error('no ' + m); return methods[m](p); } };
}
