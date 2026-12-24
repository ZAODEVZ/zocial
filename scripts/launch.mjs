// The page that puts the contract on Base from a person's own wallet. Runs on this PC only. No key is ever seen here.
// It reads the result off Base itself, checks the code there is ours, and writes the address in public/config.json.
import fs from 'node:fs'; import http from 'node:http';
import { createPublicClient, fallback, formatEther, http as rpc } from 'viem';
const PORT = 3430, SITE = `http://127.0.0.1:${PORT}`, at = (f) => new URL('../' + f, import.meta.url), CONFIG = at('public/config.json');
const base = createPublicClient({ transport: fallback(['https://mainnet.base.org', 'https://base-rpc.publicnode.com'].map((u) => rpc(u, { timeout: 12_000 }))) });
const { bytecode } = JSON.parse(fs.readFileSync(at('contract/Zocial.json'))), runtime = '0x' + bytecode.slice(bytecode.indexOf('f3fe') + 4);
const config = () => JSON.parse(fs.readFileSync(CONFIG));
export async function info() {
  const c = config(); if (c.address) return { address: c.address };
  const [gas, price] = await Promise.all([base.estimateGas({ account: '0x000000000000000000000000000000000000dEaD', data: bytecode }), base.getGasPrice()]);
  const wei = gas * price * 2n; // twice today's price, to leave room
  return { bytecode, feeWei: String(wei), fee: `${Number(formatEther(gas * price)).toFixed(7)} ETH` };
}
export async function check(tx) {
  if (!/^0x[0-9a-f]{64}$/i.test(tx)) return { failed: 'That is not a transaction.' };
  const r = await base.getTransactionReceipt({ hash: tx }).catch(() => null); if (!r) return {};
  if (r.status !== 'success' || !r.contractAddress) return { failed: 'It did not go through. Nothing was launched.' };
  const code = await base.getCode({ address: r.contractAddress }); if (!code) return {};
  if (code !== runtime) return { failed: 'The code on Base is not the Zocial contract.' };
  fs.writeFileSync(CONFIG, JSON.stringify({ ...config(), chainId: 8453, address: r.contractAddress }) + '\n');
  console.log('LAUNCHED', r.contractAddress, tx); return { address: r.contractAddress };
}
if (process.argv[1]?.endsWith('launch.mjs')) http.createServer(async (q, s) => {
  const send = (code, type, body) => s.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-frame-options': 'DENY' }).end(body), json = (o) => send(200, 'application/json', JSON.stringify(o));
  try {
    if (q.headers.host !== `127.0.0.1:${PORT}`) return send(403, 'text/plain', 'no');
    if (q.url === '/') return send(200, 'text/html; charset=utf-8', fs.readFileSync(at('launch/index.html')));
    if (q.url === '/launch.js') return send(200, 'text/javascript; charset=utf-8', fs.readFileSync(at('launch/launch.js')));
    if (q.url === '/info') return json(await info());
    if (q.url === '/check' && q.method === 'POST' && q.headers.origin === SITE) { let b = ''; for await (const c of q) if ((b += c).length > 500) return send(413, 'text/plain', 'no'); return json(await check(JSON.parse(b).tx)); }
    send(404, 'text/plain', 'no');
  } catch (e) { console.log(e.shortMessage || e.message); json({ error: 'Base did not answer. Reload the page in a moment.' }); }
}).listen(PORT, '127.0.0.1', () => console.log('Launch page: ' + SITE));
