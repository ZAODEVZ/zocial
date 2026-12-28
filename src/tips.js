// Tips in USDC that go to the treasuries of the Hearths a person is part of (Zaal, 24 Dec 2026). The money goes straight from the
// tipper's wallet to each treasury in one transaction, by contract/tips/TipSplit.sol. We never hold it and take nothing.
// No screens in here. Amounts are whole numbers of millionths of a dollar (bigint), never fractions, so no cent goes missing.
import { decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeEventTopics, encodeFunctionData, parseAbi, toFunctionSelector } from 'viem';
import { TIPS } from './tips-abi.js';
export const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', WHOLE = 10_000, MOST = 20;
export const LEAST_TIP = 10_000n, MOST_TIP = 500_000_000n; // 1 cent, and 500 dollars in one go so a slip of the finger has a ceiling
const ERC = parseAbi(['function approve(address spender, uint256 amount) returns (bool)', 'function balanceOf(address who) view returns (uint256)', 'function allowance(address who, address spender) view returns (uint256)']);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase(), isWallet = (a) => /^0x[0-9a-fA-F]{40}$/.test(a);

/** What someone typed, as millionths of a dollar. Null when it is not an amount we take. */
export function amountOf(text) {
  const m = /^\s*\$?\s*(\d{1,6})(?:[.,](\d{1,2}))?\s*$/.exec(String(text)); if (!m) return null;
  const n = BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? '').padEnd(2, '0') || 0) * 10_000n;
  return n >= LEAST_TIP && n <= MOST_TIP ? n : null;
}
/** Two places, or as many as it takes to be exact. */
export function dollars(n) { const s = (n % 1_000_000n).toString().padStart(6, '0').replace(/0{1,4}$/, ''); return `$${n / 1_000_000n}.${s}`; }
/** Shares out of 10,000 for this many Hearths. What does not divide goes to the first ones, so it is always whole. */
export const evenly = (n) => Array.from({ length: n }, (_, i) => Math.floor(WHOLE / n) + (i < WHOLE % n ? 1 : 0));
/** Who gets how much of a tip, the way the contract works it out: what does not divide goes to the first one. */
export function sharesOf(parts, amount) { const a = parts.map((p) => amount * BigInt(p.share) / BigInt(WHOLE)); a[0] += amount - a.reduce((x, y) => x + y, 0n); return a; }
/** What is wrong with a split, in words, or '' when it can be saved. parts: [{ to, share }] */
export function wrongWith(parts) {
  if (parts.length > MOST) return `${MOST} at most.`;
  if (parts.some((p) => !isWallet(p.to))) return 'One of them has no wallet address.';
  if (parts.some((p) => !Number.isInteger(p.share) || p.share < 1)) return 'Each one needs a share.';
  if (new Set(parts.map((p) => p.to.toLowerCase())).size !== parts.length) return 'One is in the list twice.';
  const sum = parts.reduce((n, p) => n + p.share, 0); if (parts.length && sum !== WHOLE) return sum < WHOLE ? `${(WHOLE - sum) / 100}% left to share out.` : `${(sum - WHOLE) / 100}% too much.`;
  return '';
}
const BY_PASS = toFunctionSelector(TIPS.find((x) => x.name === 'tipWithPass'));
const SAID = { SplitHasChanged: 'They changed where their tips go since you looked. Look again before you send.', NotATreasury: 'One of those treasuries does not exist on Base yet.', NotWhole: 'The shares have to add up to 100%.', SameTwice: 'One is in the list twice.', EmptyShare: 'Each one needs a share.', TooManyParts: `${MOST} at most.`, NotPaid: 'The USDC did not move. Nothing was sent.', NoAmount: 'Pick an amount.', NoPerson: 'Who is it for?' };
/** The name of what our contract said no with, or ''. */
export const nameOfError = (e) => { for (let x = e; x; x = x.cause) { const d = typeof x.data === 'string' ? x.data : x.data?.data; if (/^0x[0-9a-f]{8}/i.test(d ?? '')) try { return decodeErrorResult({ abi: TIPS, data: d }).errorName; } catch { /* another contract's */ } } return ''; };

/**
 * at: the tip contract. usdc: the dollar it must use. call({ from, to, data }) reads the chain and gives the bytes back, or throws.
 * send(to, data, sent) asks the wallet and waits: { status, logs, hash }. me(): the wallet.
 * rpc(method, params) asks a node, only to look a tip up afterwards.
 * aside(): the part of what the contract may move that is kept for the pass (pass.js). A signed tip never uses it up.
 */
export function make({ at, usdc = USDC, call, send, me, rpc, aside = async () => 0n }) {
  const read = async (to, abi, functionName, args = [], from) => decodeFunctionResult({ abi, functionName, data: await call({ from, to, data: encodeFunctionData({ abi, functionName, args }) }) });
  const tips = (f, args, from) => read(at, TIPS, f, args, from), usd = (f, args) => read(usdc, ERC, f, args);
  let checked; // the contract at that address must move the dollar we say it moves
  const right = () => (checked ??= tips('usdc').then((a) => { if (!same(a, usdc)) throw new Error('Tips are not set up right. Nothing was sent.'); }).catch((e) => { checked = null; throw e; }));

  /** Exactly who gets what. own: they picked no split, so it all goes to their own wallet. Pass this same thing to tip(). */
  async function quote(person, amount) {
    await right();
    const [version, [to, amounts], split] = await Promise.all([tips('version', [person]), tips('preview', [person, amount]), tips('splitOf', [person])]);
    const parts = to.map((a, i) => ({ to: a, amount: amounts[i], share: split[i]?.share ?? WHOLE }));
    if (parts.reduce((n, p) => n + p.amount, 0n) !== amount || (split.length && split.some((s, i) => !same(s.to, parts[i].to)))) throw new Error('Their split changed while we were reading it. Try again.');
    return { person, amount, version, parts, own: split.length === 0 };
  }
  /** Can this wallet pay it? short: how much USDC is missing. allow: it has to let the contract move this much first. kept: what stays for the pass. */
  async function purse(amount) { const [has, may, kept] = await Promise.all([usd('balanceOf', [me()]), usd('allowance', [me(), at]), aside(me())]); return { has, kept, short: has < amount ? amount - has : 0n, allow: may < amount + kept }; }
  // Asks the chain what would happen before the wallet is asked, so nobody signs something that cannot work.
  // After the wallet has the question only a clear no, or a receipt that says refused, means nothing happened. All else is `sent`: we cannot tell.
  async function ask(who, to, abi, functionName, args, sent) {
    const data = encodeFunctionData({ abi, functionName, args }), still = () => { if (!same(who, me() ?? '')) throw new Error('You switched wallets, so nothing was sent.'); }; still();
    try { await call({ from: who, to, data }); } catch (e) { const name = nameOfError(e); throw Object.assign(new Error(SAID[name] || 'That would not go through, so nothing was sent.'), { name: name || 'Refused', cause: e }); }
    still(); const r = await send(to, data, sent).catch((e) => { throw e.asked && e.code !== 4001 ? Object.assign(new Error('Your wallet did not say if it went.'), { sent: true, cause: e }) : e; }); if (r.status !== 'success') throw new Error('That did not go through. Nothing was sent.');
    return r;
  }
  const event = (r, name, fits) => r.logs.filter((l) => same(l.address, at)).map((l) => { try { return decodeEventLog({ abi: TIPS, ...l }); } catch { return null; } }).find((l) => l?.eventName === name && fits(l.args));
  /** tell(step): 'allow' while the wallet is asked to let the contract move this much, 'tip' for the tip itself, 'sending' once it is on its way. */
  async function tip(q, post = 0n, tell = () => {}) {
    if (q.amount < LEAST_TIP || q.amount > MOST_TIP) throw new Error('Pick another amount.');
    const who = me(); if (same(q.person, who)) throw new Error('That is you.');
    await right();
    const p = await purse(q.amount); if (p.short) throw Object.assign(new Error(`You need ${dollars(p.short)} more USDC on Base.`), { name: 'Short', has: p.has });
    if (p.allow) { // only this tip, never everything
      tell('allow', '', p.kept); await ask(who, usdc, ERC, 'approve', [at, q.amount + p.kept]).catch((e) => { throw e.sent ? new Error('The first step was not confirmed, so the tip was not sent. Try again in a moment.') : e; });
      for (let i = 0; i < 10 && (await purse(q.amount)).allow; i++) await new Promise((r) => setTimeout(r, 700)); // one server can be a moment behind another
    }
    tell('tip');
    const r = await ask(who, at, TIPS, 'tip', [q.person, post, q.amount, q.version], (hash) => tell('sending', hash));
    if (!event(r, 'Tipped', (a) => same(a.person, q.person) && same(a.from, who) && a.amount === q.amount && a.postId === post)) throw Object.assign(new Error('Look at the receipt before you try again.'), { sent: true, hash: r.hash });
    return { hash: r.hash };
  }
  /** The newest block, asked for just before a tip, so that found() only looks at what came after it. */
  const height = async () => BigInt(await rpc('eth_blockNumber', []));
  /**
   * A signed tip nobody told us about: the hash of it on Base, or '' while there is none to see. Only the event of the tip itself counts.
   * What the contract may still move says nothing: a pass turned off, or another device, changes that too. since: from height().
   * skip: tips that are known already. A tip from a pass, on this or another device, is not this one.
   */
  async function found({ from, person, post = 0n, amount, since, skip = [] }) {
    if (since == null) return ''; const first = BigInt(since) + 1n, last = await height(); if (last < first) return ''; const hex = (n) => '0x' + n.toString(16), end = first + 1000n < last ? first + 1000n : last; // about half an hour of Base
    const logs = await rpc('eth_getLogs', [{ address: at, fromBlock: hex(first), toBlock: hex(end), topics: encodeEventTopics({ abi: TIPS, eventName: 'Tipped', args: { person, from, postId: post } }) }]);
    for (const l of logs) {
      if (skip.includes(l.transactionHash) || decodeEventLog({ abi: TIPS, ...l }).args.amount !== amount) continue;
      const t = await rpc('eth_getTransactionByHash', [l.transactionHash]); if (t && !(t.input ?? t.data ?? '').startsWith(BY_PASS)) return l.transactionHash;
    }
    return '';
  }
  /** [{ to, share }]. An empty list sends tips to your own wallet again. */
  async function saveSplit(parts, tell = () => {}) {
    const bad = wrongWith(parts); if (bad) throw new Error(bad); const who = me(); await right(); tell('tip');
    const r = await ask(who, at, TIPS, 'setSplit', [parts.map(({ to, share }) => ({ to, share }))], (hash) => tell('sending', hash));
    const e = event(r, 'SplitChanged', (a) => same(a.person, who)); if (!e) throw Object.assign(new Error('Look at the receipt before you try again.'), { sent: true, hash: r.hash });
    return { hash: r.hash, version: e.args.version };
  }
  return { quote, purse, height, found, tip, saveSplit, splitOf: (person) => tips('splitOf', [person]), tipped: (post, author) => tips('tipped', [post, author]) };
}
