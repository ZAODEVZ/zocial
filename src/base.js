// Everything that talks to Base: reading posts, and asking the writer's own wallet to sign. No key is ever seen here.
import { createPublicClient, decodeEventLog, decodeFunctionResult, encodeEventTopics, encodeFunctionData, fallback, getAddress, http, parseAbi, stringToHex } from 'viem';
export const ABI = parseAbi([
  'struct Post { uint256 id; address author; uint256 time; uint256 blockNumber; uint256 replyTo; uint256 replies; bytes32 photo; uint32[6] reactions; string text; }',
  'event Posted(uint256 indexed id, address indexed author, uint256 indexed replyTo, bytes32 photo, string text)',
  'event Reacted(uint256 indexed id, address indexed who, uint256 kind)',
  'error Empty()', 'error TooLong()', 'error NoSuchPost()', 'error NoSuchReaction()',
  'function post(string text, uint256 replyTo, bytes32 photo) returns (uint256)',
  'function react(uint256 id, uint256 kind)',
  'function count() view returns (uint256)',
  'function countBy(address author) view returns (uint256)',
  'function get(uint256 id) view returns (Post)',
  'function getMany(uint256[] ids) view returns (Post[])',
  'function latest(uint256 before, uint256 limit) view returns (Post[])',
  'function byAuthor(address author, uint256 skip, uint256 limit) view returns (Post[])',
  'function repliesTo(uint256 id, uint256 skip, uint256 limit) view returns (Post[])',
  'function reactionsOf(address who, uint256[] ids) view returns (uint256[])',
]);
export const NONE = '0x' + '0'.repeat(64);
const CHAINS = {
  8453: { name: 'Base', scan: 'https://basescan.org', rpc: ['https://base-rpc.publicnode.com', 'https://mainnet.base.org'] },
  84532: { name: 'Base Sepolia', scan: 'https://sepolia.basescan.org', rpc: ['https://sepolia.base.org', 'https://base-sepolia-rpc.publicnode.com'], test: true },
  31337: { name: 'Practice', scan: '', rpc: [location.origin + '/rpc'], practice: true },
};
export let cfg, chain, client;
export function open(config) {
  cfg = config; chain = CHAINS[cfg.chainId];
  if (!chain || [cfg.address, cfg.tips].some((a) => a && !/^0x[0-9a-fA-F]{40}$/.test(a))) throw new Error('bad config');
  client = createPublicClient({ transport: fallback(chain.rpc.map((u) => http(u, { timeout: 12_000, batch: { wait: 10 } }))) });
}
/** Posts read so far, by number, so a quote or a done card does not have to be read again. */
export const known = new Map();
export async function read(functionName, args = []) {
  const data = encodeFunctionData({ abi: ABI, functionName, args });
  const value = decodeFunctionResult({ abi: ABI, functionName, data: (await client.call({ to: cfg.address, data })).data });
  if (functionName === 'get') known.set(value.id, value);
  if (['getMany', 'latest', 'byAuthor', 'repliesTo'].includes(functionName)) for (const p of value) known.set(p.id, p);
  return value;
}
/** The page of the transaction that wrote a post, or of its block when the node will not say. */
export async function recordOf(p) {
  const block = '0x' + p.blockNumber.toString(16);
  try {
    const [log] = await client.request({ method: 'eth_getLogs', params: [{ address: cfg.address, fromBlock: block, toBlock: block, topics: encodeEventTopics({ abi: ABI, eventName: 'Posted', args: { id: p.id } }) }] });
    if (log) return `${chain.scan}/tx/${log.transactionHash}`;
  } catch { /* the block page still proves it */ }
  return `${chain.scan}/block/${p.blockNumber}`;
}

// ---------- wallet ----------
// Wallets announce themselves to the page (EIP-6963).
export let wallet = null; // { provider, address, name, key }
let changed = () => {};
export const onWallet = (f) => { changed = f; };
const wallets = new Map(), KEY = 'zocial.wallet';
addEventListener('eip6963:announceProvider', (e) => { const d = e.detail; if (d?.info?.uuid && d.provider) add(d.info.rdns || d.info.uuid, String(d.info.name).slice(0, 40), d.provider); });
export function add(key, name, provider) { wallets.set(key, { key, name, provider }); if (!wallet && localStorage.getItem(KEY) === key) use(wallets.get(key), 'eth_accounts').catch(() => {}); }
// Two wallets that need nothing in the browser. Their code is big, so it is only loaded when it is needed.
// tap: they open a window or an app, which a browser only allows right after a tap.
const KITS = { 'base-account': { name: 'Base Account', file: 'wallet-base.js' }, 'metamask-app': { name: 'MetaMask', file: 'wallet-metamask.js' } };
export async function kit(key) {
  if (wallets.has(key)) return wallets.get(key);
  const { name, file } = KITS[key], at = (f) => new URL(f, document.baseURI).href;
  const provider = await (await import(at(file))).make({ chainId: cfg.chainId, rpc: chain.rpc[0], logo: at('zao-logo.png') });
  add(key, name, provider); wallets.get(key).tap = true; return wallets.get(key);
}
/** Brings back the wallet of last time, when it is one of those two. */
export const again = () => { const k = localStorage.getItem(KEY); if (KITS[k] && !chain.practice) kit(k).catch(() => {}); };
let askTap = async () => true;
export const onTap = (f) => { askTap = f; };
export const askWallets = () => dispatchEvent(new Event('eip6963:requestProvider'));
export function choices() { const l = [...wallets.values()].filter((w) => !KITS[w.key]); if (!l.length && window.ethereum) l.push({ key: 'browser', name: 'Browser wallet', provider: window.ethereum }); return l; }
export async function use(w, method = 'eth_requestAccounts') {
  const [a] = await w.provider.request({ method });
  if (!a) return null;
  wallet = { ...w, address: getAddress(a), tap: Boolean(KITS[w.key]) };
  localStorage.setItem(KEY, w.key);
  if (!w.heard) { w.heard = true; w.provider.on?.('accountsChanged', ([b]) => { if (wallet?.key !== w.key) return; wallet = b ? { ...w, address: getAddress(b) } : null; changed(); }); }
  changed();
  return wallet;
}
export function leave() { if (wallet?.tap) Promise.resolve(wallet.provider.disconnect?.()).catch(() => {}); wallet = null; localStorage.removeItem(KEY); changed(); }
async function rightChain() {
  const id = '0x' + cfg.chainId.toString(16), p = wallet.provider, now = async () => Number(await p.request({ method: 'eth_chainId' }));
  if ((await now()) === cfg.chainId) return;
  try { await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] }); }
  catch (e) {
    if (e.code !== 4902 && e.data?.originalError?.code !== 4902) throw e;
    await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: chain.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [chain.rpc[0]], blockExplorerUrls: [chain.scan] }] });
  }
  if ((await now()) !== cfg.chainId) throw new Error(`Please switch your wallet to ${chain.name}.`);
}
/** Asks the wallet to sign plain words. Costs nothing and sends nothing. */
export const signText = (text) => wallet.provider.request({ method: 'personal_sign', params: [stringToHex(text), wallet.address] });
/** Asks the wallet to sign a form that says what each part is. json is the whole form. */
// Wallets refuse a form made for another chain than the one they are on, so they switch first. Writing on Base switches back.
export async function signForm(json, chainId) {
  const p = wallet.provider, id = '0x' + chainId.toString(16);
  if (!chain.practice && Number(await p.request({ method: 'eth_chainId' })) !== chainId) await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] });
  if (wallet.tap && !(await askTap(wallet.name, 'It is free. No money moves.'))) throw Object.assign(new Error('Cancelled'), { code: 4001 });
  return p.request({ method: 'eth_signTypedData_v4', params: [wallet.address, json] });
}
/** Signs and sends one call to any contract, and waits until it is in a block. Gives the receipt. */
export async function send(to, data, sent = () => {}, value = 0n) {
  await rightChain();
  if (!chain.practice && (await client.getBalance({ address: wallet.address })) === 0n) throw new Error(`This wallet has no ETH on ${chain.name}. You need a little for the network fee.`);
  const from = wallet.address;
  if (wallet.tap && !(await askTap(wallet.name))) throw Object.assign(new Error('Cancelled'), { code: 4001 });
  // asked: the wallet had the question when this went wrong. Unless it said a clear no, the transaction may be out there.
  const hash = await wallet.provider.request({ method: 'eth_sendTransaction', params: [{ from, to, value: '0x' + value.toString(16), data }] }).catch((e) => { throw Object.assign(new Error(e?.shortMessage || e?.message || 'The wallet did not answer.'), { code: e?.code, cause: e, asked: true }); });
  sent(hash);
  try { return { ...(await client.waitForTransactionReceipt({ hash, timeout: 90_000 })), hash, sender: from }; }
  catch { throw Object.assign(new Error(`Sent, but ${chain.name} has not confirmed it yet. Check your wallet before you try again.`), { sent: true, hash }); }
}
/** One call to the Zocial contract. Gives the matching event back, so the caller knows it really happened. */
export async function write(functionName, args, eventName, sent = () => {}) {
  const r = await send(cfg.address, encodeFunctionData({ abi: ABI, functionName, args }), sent), from = r.sender;
  const event = r.logs.filter((l) => l.address.toLowerCase() === cfg.address.toLowerCase()).map((l) => { try { return decodeEventLog({ abi: ABI, ...l }); } catch { return null; } }).find((l) => l?.eventName === eventName && (l.args.author ?? l.args.who).toLowerCase() === from.toLowerCase()); // one transaction can carry other people's posts too
  if (r.status !== 'success' || !event) throw new Error('That did not go through. Nothing was written.');
  return event.args;
}
export function why(e) {
  if (e?.code === 4001) return 'Cancelled. Nothing was written.';
  if (e?.code === -32002) return 'Your wallet is already asking you something. Open it and finish that first.';
  return String(e?.shortMessage || e?.message || 'That did not work. Try again in a moment.').slice(0, 160);
}
