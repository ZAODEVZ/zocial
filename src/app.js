import { createPublicClient, decodeEventLog, decodeFunctionResult, encodeFunctionData, fallback, getAddress, http, parseAbi } from 'viem';
import { ago, bytes, chars, clean, MAX_BYTES, MAX_CHARS, problem, route, short } from './text.js';
import { colourOf, faceOf, sizeOf } from './faces.js';

const ABI = parseAbi([
  'struct Post { uint256 id; address author; uint256 time; uint256 replyTo; uint256 replies; string text; }',
  'event Posted(uint256 indexed id, address indexed author, uint256 indexed replyTo, string text)',
  'error Empty()', 'error TooLong()', 'error NoSuchPost()',
  'function post(string text, uint256 replyTo) returns (uint256)',
  'function count() view returns (uint256)',
  'function countBy(address author) view returns (uint256)',
  'function get(uint256 id) view returns (Post)',
  'function latest(uint256 before, uint256 limit) view returns (Post[])',
  'function byAuthor(address author, uint256 skip, uint256 limit) view returns (Post[])',
  'function repliesTo(uint256 id, uint256 skip, uint256 limit) view returns (Post[])',
]);
const CHAINS = {
  8453: { name: 'Base', scan: 'https://basescan.org', rpc: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'] },
  84532: { name: 'Base Sepolia', scan: 'https://sepolia.basescan.org', rpc: ['https://sepolia.base.org', 'https://base-sepolia-rpc.publicnode.com'], test: true },
  31337: { name: 'Practice', scan: '', rpc: [location.origin + '/rpc'], practice: true },
};
const PAGE = 20n;
const $ = (id) => document.getElementById(id);
// Text always goes in as text, never as HTML, so a post cannot run code on this page.
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'class' ? (n.className = v) : k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.filter((x) => x !== null && x !== undefined && x !== ''));
  return n;
}

// The one place HTML is used: faceOf only joins fixed shapes from faces.js, never anything a person wrote.
function face(address, tag = 'span', props = {}) { const n = el(tag, { class: 'face', ...props }); n.innerHTML = faceOf(address); return n; }

let cfg, chain, client, hidden = { posts: new Set(), people: new Set() };
let wallet = null; // { provider, address, name }
let replyTo = null; // the post being answered
let view = 0; // goes up on every page change, so a slow answer for an old page is dropped
let busy = false;

const read = async (functionName, args = []) => decodeFunctionResult({
  abi: ABI, functionName,
  data: (await client.call({ to: cfg.address, data: encodeFunctionData({ abi: ABI, functionName, args }) })).data,
});
const isHidden = (p) => hidden.posts.has(String(p.id)) || hidden.people.has(p.author.toLowerCase());
const mine = (a) => wallet && a.toLowerCase() === wallet.address.toLowerCase();

function say(text, link) {
  $('status').replaceChildren(text, ...(link ? [' ', el('a', { href: link.href, target: '_blank', rel: 'noopener', textContent: link.text })] : []));
}

// ---------- reading ----------
function card(p, { big = false } = {}) {
  if (isHidden(p)) return el('article', { class: 'post gone' }, el('p', { textContent: 'This post is hidden in this app. It is still on Base.' }));
  const words = clean(p.text) || '(no readable words)', person = `#/u/${p.author}`;
  return el('article', { class: `post c${colourOf(p.author)} ${sizeOf(words)}${big ? ' big' : ''}` },
    el('div', { class: 'tags' },
      el('a', { class: 'no', href: `#/p/${p.id}` }, el('span', { textContent: `No. ${p.id}` })),
      p.replyTo > 0n ? el('a', { class: 'to', href: `#/p/${p.replyTo}`, textContent: `answering No. ${p.replyTo}` }) : ''),
    el('p', { class: 'words', dir: 'auto', textContent: words }),
    face(p.author, 'a', { href: person, tabIndex: -1, 'aria-hidden': 'true' }),
    el('div', { class: 'who' },
      el('a', { href: person, textContent: mine(p.author) ? `${short(p.author)} (you)` : short(p.author), title: p.author }),
      el('time', { textContent: ago(p.time), title: new Date(Number(p.time) * 1000).toLocaleString() })),
    el('button', { type: 'button', class: 'reply', textContent: p.replies > 0n ? `Reply (${p.replies})` : 'Reply', onclick: () => startReply(p) }));
}
// The number the next post would take right now. Someone else can take it first, so only a finished post is told its number.
async function paintNext() {
  try { $('next').querySelector('b').textContent = `No. ${(await read('count')) + 1n}`; $('next').hidden = false; }
  catch { $('next').hidden = true; }
}

async function show() {
  const me = ++view, r = route(location.hash), feed = $('feed'), more = $('more');
  const stale = () => me !== view;
  more.hidden = true;
  $('back').hidden = r.page === 'feed';
  $('title').textContent = r.page === 'post' ? `Post No. ${r.id}` : r.page === 'person' ? `Posts by ${short(r.address)}` : 'Latest';
  document.title = r.page === 'feed' ? 'Zsocial: words on Base' : `${$('title').textContent} | Zsocial`;
  if (!cfg.address) { feed.replaceChildren(el('p', { class: 'note', textContent: 'Zsocial is not on Base yet. The feed opens as soon as it is.' })); return; }
  paintNext();
  feed.replaceChildren(el('p', { class: 'note', textContent: 'Reading from the chain…' }));
  let next = 0n;
  const load = async () => {
    if (r.page === 'person') { const a = await read('byAuthor', [r.address, next, PAGE]); next += BigInt(a.length); return a; }
    if (r.page === 'post') { const a = await read('repliesTo', [r.id, next, PAGE]); next += BigInt(a.length); return a; }
    if (next === 1n) return [];
    const a = await read('latest', [next, PAGE]); if (a.length) next = a.at(-1).id; return a;
  };
  try {
    const top = [];
    if (r.page === 'post') {
      if (r.id > (await read('count'))) { if (!stale()) feed.replaceChildren(el('p', { class: 'note', textContent: `There is no post No. ${r.id} yet.` })); return; }
      top.push(card(await read('get', [r.id]), { big: true }));
    }
    const posts = await load();
    if (stale()) return;
    feed.replaceChildren(...top, ...posts.map((p) => card(p)));
    if (!top.length && !posts.length) feed.append(el('p', { class: 'note', textContent: r.page === 'person' ? 'No posts from this wallet yet.' : 'Nothing here yet. Yours can be No. 1.' }));
    more.hidden = posts.length < Number(PAGE);
    more.textContent = r.page === 'post' ? 'More replies' : 'Older posts';
    more.onclick = async () => {
      more.disabled = true;
      try { const a = await load(); if (stale()) return; feed.append(...a.map((p) => card(p))); more.hidden = a.length < Number(PAGE); }
      catch { say(`Could not read more from ${chain.name}. Try again in a moment.`); }
      finally { more.disabled = false; }
    };
  } catch (e) {
    console.error(e);
    if (!stale()) feed.replaceChildren(el('p', { class: 'note', textContent: `Could not read from ${chain.name} right now.` }), el('button', { type: 'button', class: 'pill', textContent: 'Try again', onclick: show }));
  }
}

// ---------- wallet ----------
// Wallets announce themselves to the page (EIP-6963). This page only asks them to sign. It never sees a key.
const wallets = new Map();
addEventListener('eip6963:announceProvider', (e) => { const d = e.detail; if (d?.info?.uuid && d.provider) wallets.set(d.info.uuid, { name: String(d.info.name).slice(0, 40), provider: d.provider }); });
dispatchEvent(new Event('eip6963:requestProvider'));

function pickWallet() {
  const list = [...wallets.values()];
  if (!list.length && window.ethereum) list.push({ name: 'Browser wallet', provider: window.ethereum });
  if (list.length === 1) return Promise.resolve(list[0]);
  return new Promise((done) => {
    const box = $('wallets'), here = location.href;
    const finish = (w) => { box.close(); done(w); };
    box.replaceChildren(
      el('h2', { textContent: list.length ? 'Choose your wallet' : 'Open Zsocial in your wallet' }),
      ...(list.length ? list.map((w) => el('button', { type: 'button', class: 'pill', textContent: w.name, onclick: () => finish(w) })) : [
        el('p', { textContent: 'No wallet was found in this browser. On a phone, open this page inside your wallet app. On a computer, add a wallet to your browser first.' }),
        el('a', { class: 'pill', href: `https://metamask.app.link/dapp/${here.replace(/^https?:\/\//, '')}`, textContent: 'Open in MetaMask' }),
        el('a', { class: 'pill', href: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(here)}`, textContent: 'Open in Base App' }),
      ]),
      el('button', { type: 'button', class: 'link', textContent: 'Close', onclick: () => finish(null) }));
    box.oncancel = () => done(null);
    box.showModal();
  });
}
async function connect() {
  const w = await pickWallet();
  if (!w) return null;
  const [address] = await w.provider.request({ method: 'eth_requestAccounts' });
  if (!address) return null;
  wallet = { ...w, address: getAddress(address) };
  w.provider.on?.('accountsChanged', (a) => { wallet = a[0] ? { ...w, address: getAddress(a[0]) } : null; paintWallet(); show(); });
  paintWallet(); show();
  return wallet;
}
function paintWallet() {
  const me = $('me'), colour = wallet ? ` c${colourOf(wallet.address)}` : '';
  $('connect').hidden = !!wallet;
  $('composer').className = 'composer' + colour;
  me.className = 'me' + colour;
  me.hidden = !wallet;
  if (wallet) { me.href = `#/u/${wallet.address}`; me.title = wallet.address; me.replaceChildren(face(wallet.address), 'My posts'); }
}
async function rightChain() {
  const id = '0x' + cfg.chainId.toString(16), p = wallet.provider;
  if (Number(await p.request({ method: 'eth_chainId' })) === cfg.chainId) return;
  try { await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] }); }
  catch (e) {
    if (e.code !== 4902 && e.data?.originalError?.code !== 4902) throw e;
    await p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: chain.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [chain.rpc[0]], blockExplorerUrls: [chain.scan] }] });
  }
  if (Number(await p.request({ method: 'eth_chainId' })) !== cfg.chainId) throw new Error(`Please switch your wallet to ${chain.name}.`);
}

// ---------- writing ----------
function startReply(p) {
  replyTo = p;
  $('replying').hidden = false;
  $('replyText').textContent = `Answering No. ${p.id}: ${clean(p.text).slice(0, 80)}`;
  $('text').focus();
}
function endReply() { replyTo = null; $('replying').hidden = true; }
// Browsers that cannot grow the box by themselves get it done here.
function grow() { const t = $('text'); if (CSS.supports('field-sizing', 'content')) return; t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }
function count() {
  grow();
  const t = clean($('text').value), left = MAX_CHARS - chars(t);
  $('count').textContent = bytes(t) > MAX_BYTES && left >= 0 ? 'too long' : String(left);
  $('count').classList.toggle('over', left < 0 || bytes(t) > MAX_BYTES);
  $('send').disabled = busy || !cfg.address || !!problem(t) || !$('forever').checked;
}
async function send(e) {
  e.preventDefault();
  const text = clean($('text').value), bad = problem(text);
  if (busy) return;
  if (bad) return say(bad);
  busy = true; count();
  const answering = replyTo?.id ?? 0n;
  try {
    if (!wallet && !(await connect())) return say('Connect a wallet to post.');
    await rightChain();
    const data = encodeFunctionData({ abi: ABI, functionName: 'post', args: [text, answering] });
    if (!chain.practice && (await client.getBalance({ address: wallet.address })) === 0n) return say(`This wallet has no ETH on ${chain.name}. You need a little for the network fee.`);
    say('Check your wallet and confirm. It should show 0 ETH plus the network fee.');
    const hash = await wallet.provider.request({ method: 'eth_sendTransaction', params: [{ from: wallet.address, to: cfg.address, value: '0x0', data }] });
    const link = chain.scan ? { href: `${chain.scan}/tx/${hash}`, text: 'See it on Basescan' } : null;
    say(chain.practice ? 'Writing it…' : `Writing it on ${chain.name}…`, link);
    let r;
    try { r = await client.waitForTransactionReceipt({ hash, timeout: 90_000 }); }
    catch { return say('Sent, but Base has not confirmed it yet. Check it before you post again.', link); }
    const mineLog = r.logs.filter((l) => l.address.toLowerCase() === cfg.address.toLowerCase()).map((l) => { try { return decodeEventLog({ abi: ABI, ...l }); } catch { return null; } }).find((l) => l?.eventName === 'Posted');
    if (r.status !== 'success' || !mineLog) return say('That did not go through, so nothing was posted. Your words are still in the box.', link);
    $('text').value = ''; endReply();
    say(chain.practice ? `Done. That is practice post No. ${mineLog.args.id}.` : `Done. Your words are on ${chain.name} as No. ${mineLog.args.id}.`, link);
    const to = `#/p/${answering || mineLog.args.id}`;
    if (location.hash === to) await show(); else location.hash = to;
  } catch (err) {
    console.error(err);
    say(err?.code === 4001 ? 'Cancelled. Nothing was posted.' : err?.code === -32002 ? 'Your wallet is already asking you something. Open it and finish that first.' : `Could not post: ${String(err?.shortMessage || err?.message || 'unknown problem').slice(0, 140)}`);
  } finally { busy = false; count(); }
}

// ---------- start ----------
async function start() {
  const json = async (f) => { const r = await fetch(f, { cache: 'no-store' }); if (!r.ok) throw new Error(f); return r.json(); };
  cfg = await json('config.json');
  chain = CHAINS[cfg.chainId];
  if (!chain || (cfg.address && !/^0x[0-9a-fA-F]{40}$/.test(cfg.address))) throw new Error('bad config');
  try { const h = await json('hidden.json'); hidden = { posts: new Set(h.posts.map(String)), people: new Set(h.people.map((a) => a.toLowerCase())) }; } catch { /* nothing hidden */ }
  client = createPublicClient({ transport: fallback(chain.rpc.map((u) => http(u, { timeout: 12_000 }))) });
  if (chain.practice || chain.test) { $('mode').hidden = false; $('mode').textContent = chain.practice ? 'Practice mode. Nothing here goes on Base, and it is wiped when practice closes.' : 'Test version, on Base Sepolia. Posts here use free test ETH.'; }
  if (chain.practice) wallets.set('practice', { name: 'Practice wallet', provider: { request: ({ method, params }) => client.request({ method, params }) } });
  if (cfg.address) $('contract').replaceChildren(chain.scan ? el('a', { href: `${chain.scan}/address/${cfg.address}`, target: '_blank', rel: 'noopener', textContent: 'See the contract' }) : '');
  $('connect').onclick = () => connect().catch((e) => say(e?.code === 4001 ? 'Not connected.' : 'Could not connect to that wallet.'));
  $('composer').onsubmit = send;
  $('text').oninput = count; $('forever').onchange = count;
  $('stopReply').onclick = endReply;
  addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
  count(); paintWallet(); await show();
}
start().catch((e) => { console.error(e); $('feed').textContent = 'Zsocial could not start. Reload the page.'; });
