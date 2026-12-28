// The page that puts a contract on Base from a person's own wallet. Runs on this PC only. No key is ever seen here.
// It reads the result off Base itself, checks the code there is ours, and writes the address in public/config.json.
// node scripts/launch.mjs is for the posts contract, node scripts/launch.mjs tips for the tip splitter. The tip splitter moves
// other people's money, so its page stays shut until contract/tips/REVIEWED.md names this exact build.
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import http from 'node:http';
import { createPublicClient, encodeDeployData, fallback, formatEther, http as rpc } from 'viem';
import { USDC } from '../src/tips.js';
const PORT = 3430, SITE = `http://127.0.0.1:${PORT}`, at = (f) => new URL('../' + f, import.meta.url), CONFIG = at('public/config.json');
const base = createPublicClient({ transport: fallback(['https://mainnet.base.org', 'https://base-rpc.publicnode.com'].map((u) => rpc(u, { timeout: 12_000 }))) });
const read = (f) => JSON.parse(fs.readFileSync(at(f))), config = () => JSON.parse(fs.readFileSync(CONFIG));
const posts = read('contract/Zocial.json'), split = read('contract/tips/TipSplit.json');
export const KINDS = {
  posts: { name: 'Zocial', key: 'address', bytecode: posts.bytecode },
  tips: { name: 'Zocial tips', key: 'tips', bytecode: encodeDeployData({ abi: split.abi, bytecode: split.bytecode, args: [USDC] }) },
};
/** The fingerprint a review is about. One changed letter in the contract gives another one. */
export const print = (code) => createHash('sha256').update(code.toLowerCase()).digest('hex');
/** Why it may not be launched yet, or ''. */
export function shut(kind, review = at('contract/tips/REVIEWED.md')) {
  if (kind !== 'tips') return '';
  const said = fs.existsSync(review) ? fs.readFileSync(review, 'utf8') : '';
  if (!said) return 'Not open yet. Someone outside the team has to review this contract first.';
  return said.includes(print(KINDS.tips.bytecode)) ? '' : 'Not open. The review is about another version of this contract.';
}
/** What Base will hold after the launch. Base works it out from what we send, with nothing sent. */
const built = async (bytecode) => (await base.call({ data: bytecode })).data;
export async function info(kind = 'posts') {
  const { name, key, bytecode } = KINDS[kind], c = config(); if (c[key]) return { name, address: c[key] };
  const no = shut(kind); if (no) return { name, error: no };
  const [gas, price] = await Promise.all([base.estimateGas({ account: '0x000000000000000000000000000000000000dEaD', data: bytecode }), base.getGasPrice()]);
  const wei = gas * price * 2n; // twice today's price, to leave room
  return { name, bytecode, feeWei: String(wei), fee: `${Number(formatEther(gas * price)).toFixed(7)} ETH` };
}
export async function check(tx, kind = 'posts') {
  const { name, key, bytecode } = KINDS[kind], no = shut(kind); if (no) return { failed: no };
  if (!/^0x[0-9a-f]{64}$/i.test(tx)) return { failed: 'That is not a transaction.' };
  const r = await base.getTransactionReceipt({ hash: tx }).catch(() => null); if (!r) return {};
  if (r.status !== 'success' || !r.contractAddress) return { failed: 'It did not go through. Nothing was launched.' };
  const code = await base.getCode({ address: r.contractAddress }); if (!code) return {};
  if (code !== await built(bytecode)) return { failed: `The code on Base is not the ${name} contract.` };
  fs.writeFileSync(CONFIG, JSON.stringify({ ...config(), chainId: 8453, [key]: r.contractAddress }) + '\n');
  console.log('LAUNCHED', name, r.contractAddress, tx); return { address: r.contractAddress };
}
const KIND = process.argv[2] ?? 'posts';
if (process.argv[1]?.endsWith('launch.mjs') && !KINDS[KIND]) throw new Error(`Launch what? ${Object.keys(KINDS).join(' or ')}`);
if (process.argv[1]?.endsWith('launch.mjs')) http.createServer(async (q, s) => {
  const send = (code, type, body) => s.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-frame-options': 'DENY' }).end(body), json = (o) => send(200, 'application/json', JSON.stringify(o));
  try {
    if (q.headers.host !== `127.0.0.1:${PORT}`) return send(403, 'text/plain', 'no');
    if (q.url === '/') return send(200, 'text/html; charset=utf-8', fs.readFileSync(at('launch/index.html')));
    if (q.url === '/launch.js') return send(200, 'text/javascript; charset=utf-8', fs.readFileSync(at('launch/launch.js')));
    if (q.url === '/info') return json(await info(KIND));
    if (q.url === '/check' && q.method === 'POST' && q.headers.origin === SITE) { let b = ''; for await (const c of q) if ((b += c).length > 500) return send(413, 'text/plain', 'no'); return json(await check(JSON.parse(b).tx, KIND)); }
    send(404, 'text/plain', 'no');
  } catch (e) { console.log(e.shortMessage || e.message); json({ error: 'Base did not answer. Reload the page in a moment.' }); }
}).listen(PORT, '127.0.0.1', () => console.log('Launch page: ' + SITE));
