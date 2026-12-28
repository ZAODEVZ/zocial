// A pass: this browser tips for a wallet without asking each time, up to a limit, until a time. The wallet turns it on and off.
// The browser makes a small key for it. The key stays here, is never sent anywhere, and can only spend what the pass allows
// (contract/tips/TipSplit.sol) and the few cents of ETH it holds for network fees. No screens in here.
import { decodeEventLog, decodeFunctionResult, encodeFunctionData, keccak256, parseAbi } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { TIPS } from './tips-abi.js';
import { nameOfError, USDC } from './tips.js';
export const LIMITS = [5n, 10n, 20n], DAYS = [1, 7, 30], MOST_AT_ONCE = 5_000_000n; // dollars, days, and 5 dollars for one tip
const ERC = parseAbi(['function approve(address spender, uint256 amount) returns (bool)', 'function balanceOf(address who) view returns (uint256)', 'function allowance(address who, address spender) view returns (uint256)']);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase(), named = (name, text, more = {}) => Object.assign(new Error(text), { name, ...more });
const TIP_GAS = 260_000n, LEAST_GAS = 20_000_000_000_000n, MOST_GAS = 500_000_000_000_000n; // gas money for the device: 0.00002 to 0.0005 ETH

/**
 * Why a pass, as now() read it, cannot send this much: 'time', 'left', 'most', 'short' or 'allow', or '' when it can. Fees are not in here.
 * 'allow': a pass that was turned on or off on another device changed what the contract may move. A signed tip puts it right again.
 */
export const reason = (p, amount, at = BigInt(Math.floor(Date.now() / 1000))) => (p.until <= at + 20n ? 'time' : amount > p.left ? 'left' : amount > p.most ? 'most' : amount > p.has ? 'short' : amount > p.may ? 'allow' : '');

/**
 * at: the tip contract. home: the only address of this site where a pass may be turned on, here: the address it is open on.
 * rpc(method, params) asks a node. send(to, data, sent, value) asks the wallet and waits. me(): the wallet.
 * keep: { get(k), set(k, v), drop(k) } on this device.
 */
export function make({ at, usdc = USDC, home, here, chainId, rpc, send, me, keep, pause = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const slot = (who) => `pass.${who.toLowerCase()}`;
  const device = (who) => { try { const v = JSON.parse(keep.get(slot(who))); return same(v.at, at) && v.chainId === chainId ? privateKeyToAccount(v.key) : null; } catch { return null; } };
  /** Other sites on a shared address could read the key, and it does not follow people to a new address. So only at home. */
  const offered = () => Boolean(at && home && home === here);
  const ask = async (f, args) => decodeFunctionResult({ abi: TIPS, functionName: f, data: await rpc('eth_call', [{ to: at, data: encodeFunctionData({ abi: TIPS, functionName: f, args }) }, 'latest']) });
  const usd = async (f, args) => decodeFunctionResult({ abi: ERC, functionName: f, data: await rpc('eth_call', [{ to: usdc, data: encodeFunctionData({ abi: ERC, functionName: f, args }) }, 'latest']) });
  const price = async () => { const [tip, b] = await Promise.all([rpc('eth_maxPriorityFeePerGas', []).then(BigInt).catch(() => 1_000_000n), rpc('eth_getBlockByNumber', ['latest', false])]); return { tip, most: BigInt(b.baseFeePerGas ?? 0) * 2n + tip }; };
  const time = () => BigInt(Math.floor(Date.now() / 1000));

  /** The pass this browser has for the wallet, or null. left and most are USDC, until is in seconds, gas is ETH for fees. has and may: the USDC in the wallet, and how much of it the contract may move. */
  async function now(who = me()) {
    const d = offered() && who && device(who); if (!d) return null;
    const [p, gas, has, may] = await Promise.all([ask('passOf', [who, d.address]), rpc('eth_getBalance', [d.address, 'latest']).then(BigInt), usd('balanceOf', [who]), usd('allowance', [who, at])]);
    return p.until ? { who, device: d.address, left: p.left, most: p.mostPerTip, until: p.until, gas, has, may } : null;
  }
  /** Why this pass cannot send this tip: what reason() says, 'gas', or '' when it can. */
  async function wrong(p, amount) {
    const why = reason(p, amount); if (why) return why;
    return p.gas < TIP_GAS * (await price()).most ? 'gas' : '';
  }
  /** What a signed tip has to leave alone in the approval, because the pass still needs it. */
  const aside = async (who = me()) => { const p = await now(who); return p && p.until > time() ? p.left : 0n; };

  /** Sends from the device, and waits. The hash is known before it goes out, so we can always look it up. */
  async function out(d, to, data, value, gas, tell) {
    const [nonce, fee] = await Promise.all([rpc('eth_getTransactionCount', [d.address, 'pending']).then(Number), price()]);
    const raw = await d.signTransaction({ type: 'eip1559', chainId, nonce, to, data, value, gas, maxFeePerGas: fee.most, maxPriorityFeePerGas: fee.tip }), hash = keccak256(raw); tell(hash);
    try { await rpc('eth_sendRawTransaction', [raw]); } catch (e) { if (/insufficient funds/i.test(`${e.message} ${e.details}`)) throw named('NoGas', 'Your pass has no money left for network fees.'); if (!(await rpc('eth_getTransactionByHash', [hash]).catch(() => null))) throw Object.assign(new Error('We cannot tell yet if it went.'), { sent: true, hash, cause: e }); }
    for (let i = 0; i < 60; i++) { const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null); if (r) return { hash, ok: BigInt(r.status) === 1n, logs: r.logs }; await pause(1000); }
    throw Object.assign(new Error('Sent, but Base has not confirmed it yet.'), { sent: true, hash });
  }
  /** Tips without asking. q is the quote people saw. */
  async function tip(q, post = 0n, tell = () => {}) {
    const who = me(), p = await now(who), why = p ? await wrong(p, q.amount) : 'none'; if (why) throw named('Pass', 'Your pass cannot send this one.', { why });
    const d = device(who), data = encodeFunctionData({ abi: TIPS, functionName: 'tipWithPass', args: [who, q.person, post, q.amount, q.version] });
    let gas; try { gas = BigInt(await rpc('eth_estimateGas', [{ from: d.address, to: at, data }])) * 13n / 10n; } catch (e) { const changed = nameOfError(e) === 'SplitHasChanged'; throw named(changed ? 'SplitHasChanged' : 'Refused', changed ? 'They changed where their tips go since you looked.' : 'That would not go through, so nothing was sent.', { cause: e }); }
    if (!same(who, me() ?? '')) throw new Error('You switched wallets, so nothing was sent.');
    const r = await out(d, at, data, 0n, gas, (hash) => tell('sending', hash)); if (!r.ok) throw new Error('That did not go through. Nothing was sent.');
    const fits = r.logs.some((l) => { if (!same(l.address, at)) return false; try { const e = decodeEventLog({ abi: TIPS, ...l }); return e.eventName === 'Tipped' && same(e.args.person, q.person) && same(e.args.from, who) && e.args.amount === q.amount && e.args.postId === post; } catch { return false; } });
    if (!fits) throw Object.assign(new Error('Look at the receipt before you try again.'), { sent: true, hash: r.hash });
    return { hash: r.hash };
  }

  /** Turns it on: the wallet is asked twice. dollars: 5n, 10n or 20n. tell: 'allow', then 'open', then 'sending'. An error with `allowed` came after the first yes: that USDC stays allowed. */
  async function on(dollars, days, tell = () => {}) {
    if (!offered()) throw new Error('A pass only works on the main address of Zocial.'); if (!LIMITS.includes(dollars) || !DAYS.includes(days)) throw new Error('Pick a limit and a time.');
    const who = me(), limit = dollars * 1_000_000n, had = await now(who); if (had && had.until >= time()) throw new Error('It is on already. Turn it off first.');
    // The key is kept before any money goes to it. One that is left from an earlier pass is used again, with what is still on it.
    let d = device(who); if (!d) { const key = generatePrivateKey(); keep.set(slot(who), JSON.stringify({ key, at, chainId })); d = device(who); if (!d) throw new Error('This browser does not keep things for us, so a pass cannot work here.'); }
    const fee = (await price()).most, want = TIP_GAS * fee * dollars, money = want < LEAST_GAS ? LEAST_GAS : want > MOST_GAS ? MOST_GAS : want, still = () => { if (!same(who, me() ?? '')) throw new Error('You switched wallets, so it was not turned on.'); };
    tell('allow'); const a = await send(usdc, encodeFunctionData({ abi: ERC, functionName: 'approve', args: [at, limit] })); if (a.status !== 'success') throw new Error('That did not go through. Nothing was turned on.'); // the limit, never more
    let r; try { still(); tell('open'); r = await send(at, encodeFunctionData({ abi: TIPS, functionName: 'openPass', args: [d.address, limit, limit < MOST_AT_ONCE ? limit : MOST_AT_ONCE, time() + BigInt(days) * 86_400n] }), (hash) => tell('sending', hash), money);
      if (r.status !== 'success') throw new Error('That did not go through. Nothing was turned on.'); } catch (e) { throw Object.assign(e, { allowed: true }); }
    for (let i = 0; i < 10; i++) { const p = await now(who).catch(() => null); if (p) return p; await pause(700); } // one server can be a moment behind another
    throw new Error('It is on, but we cannot read it yet. Reload the page in a moment.');
  }
  /** Turns it off. Only the wallet is needed: closing never waits for the device. all: every pass this wallet ever opened. Gives { rest }: what did not work after it was closed. */
  async function off(tell = () => {}, all = false) {
    const who = me(), d = device(who), p = all ? null : await now(who).catch(() => null), rest = [];
    tell('close'); const r = await send(at, encodeFunctionData(p ? { abi: TIPS, functionName: 'closePass', args: [p.device] } : { abi: TIPS, functionName: 'closeAllPasses' })); if (r.status !== 'success') throw new Error('That did not go through. It is still on.');
    tell('unallow'); try { if (!same(who, me() ?? '')) throw new Error('You switched wallets.'); const a = await send(usdc, encodeFunctionData({ abi: ERC, functionName: 'approve', args: [at, 0n] })); if (a.status !== 'success') rest.push('allow'); } catch { rest.push('allow'); }
    if (d) { tell('gas'); try { await sweep(d, who); keep.drop(slot(who)); } catch { rest.push('gas'); } } // the key stays when its few cents could not move, and the next pass uses them
    return { rest };
  }
  /** What is left for fees goes back to the wallet. The last fee is paid from it, so a tiny bit stays behind. */
  async function sweep(d, who) {
    const [has, fee] = await Promise.all([rpc('eth_getBalance', [d.address, 'latest']).then(BigInt), price()]), cost = 21_000n * fee.most, room = cost * 2n; // Base also charges for writing it down on Ethereum
    let gas = 21_000n; try { gas = BigInt(await rpc('eth_estimateGas', [{ from: d.address, to: who, value: '0x1' }])) * 12n / 10n; } catch { /* a plain wallet takes 21,000 */ }
    const value = has - gas * fee.most - room - 2_000_000_000_000n; if (value <= 0n) return; // not worth a transaction
    const r = await out(d, who, '0x', value, gas, () => {}); if (!r.ok) throw new Error('The last fees did not come back.');
  }
  return { offered, now, wrong, aside, on, off, tip };
}
