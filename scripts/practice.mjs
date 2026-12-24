// Practice site: Zsocial on this PC with a pretend chain and a pretend wallet. No money, no internet, wiped on close.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { keccak256, toHex } from 'viem';
import { makeChain } from './chain.mjs';

const PORT = Number(process.env.PORT || 3420), ROOT = path.resolve(import.meta.dirname, '../public');
const YOU = '0x' + 'a1'.repeat(20), pal = (n) => '0x' + n.repeat(20);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const chain = await makeChain();
const receipts = new Map();
let height = 100;

const now = Math.floor(Date.now() / 1000);
const samples = [
  ['b2', 'This is a practice feed. Write anything, nothing here goes on Base.', 0n, 7500],
  ['c3', 'Short words come out big.', 0n, 5400],
  ['d4', 'Longer words are set calmer, so they stay easy to read. You get 280 characters, and every wallet gets its own face and its own colour, worked out from its address.', 0n, 3900],
  ['e5', 'Tap a face to see all the posts from that wallet.', 0n, 2100],
  ['17', 'Two lines work too.\nSo do emoji 🎵', 0n, 900],
  ['28', 'And you can answer someone.', 1n, 120],
];
for (const [who, words, to, age] of samples) await chain.call(pal(who), 'post', [words, to], now - age);

const methods = {
  eth_chainId: () => '0x7a69',
  eth_blockNumber: () => toHex(height),
  eth_accounts: () => [YOU],
  eth_requestAccounts: () => [YOU],
  eth_getBalance: () => '0xde0b6b3a7640000',
  eth_getTransactionByHash: () => null,
  eth_getTransactionReceipt: ([hash]) => receipts.get(hash) ?? null,
  eth_call: async ([tx]) => { const r = await chain.raw(YOU, tx.data, undefined, true); if (!r.ok) throw Object.assign(new Error('execution reverted'), { code: 3, data: r.data }); return r.data; },
  eth_sendTransaction: async ([tx]) => {
    if (tx.from.toLowerCase() !== YOU || tx.to.toLowerCase() !== chain.address) throw new Error('practice only posts to Zsocial');
    const r = await chain.raw(YOU, tx.data);
    const hash = keccak256(toHex(`practice ${++height}`)), n = toHex(height);
    receipts.set(hash, { transactionHash: hash, blockHash: hash, blockNumber: n, transactionIndex: '0x0', from: YOU, to: chain.address, contractAddress: null, cumulativeGasUsed: toHex(r.gas), gasUsed: toHex(r.gas), effectiveGasPrice: '0x0', logsBloom: '0x', type: '0x2', status: r.ok ? '0x1' : '0x0', logs: r.logs.map((l, i) => ({ ...l, blockHash: hash, blockNumber: n, transactionHash: hash, transactionIndex: '0x0', logIndex: toHex(i), removed: false })) });
    return hash;
  },
};
const answer = async ({ id = null, method, params = [] }) => {
  try { if (!Object.hasOwn(methods, method)) throw Object.assign(new Error('not available in practice: ' + method), { code: -32601 }); return { jsonrpc: '2.0', id, result: await methods[method](params) }; }
  catch (e) { return { jsonrpc: '2.0', id, error: { code: e.code ?? -32000, message: e.message, data: e.data } }; }
};
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const reply = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(body); };
  if (url.pathname === '/rpc' && req.method === 'POST') {
    let body = ''; for await (const c of req) { body += c; if (body.length > 1e6) return reply(413, 'text/plain', 'too big'); }
    try { const q = JSON.parse(body); return reply(200, TYPES['.json'], JSON.stringify(Array.isArray(q) ? await Promise.all(q.map(answer)) : await answer(q))); } catch { return reply(400, 'text/plain', 'bad request'); }
  }
  if (url.pathname === '/config.json') return reply(200, TYPES['.json'], JSON.stringify({ chainId: 31337, address: chain.address }));
  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!/^(fonts\/)?[a-z0-9-]+(\.[a-z0-9]+)+$/i.test(name) || !fs.existsSync(path.join(ROOT, name))) return reply(404, 'text/plain', 'not found');
  reply(200, TYPES[path.extname(name)] ?? 'text/plain', fs.readFileSync(path.join(ROOT, name)));
}).listen(PORT, '127.0.0.1', () => console.log(`Practice Zsocial: http://127.0.0.1:${PORT}`));
