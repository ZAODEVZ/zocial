// Writing on Hypersnap as your own Farcaster account: post, answer, delete, like, repost, follow. Free, and public.
// The account's wallet signs twice, once per browser, to let this browser's key in for 90 days. That key is made here, cannot be
// copied out, and may only do the things above. It goes from this page to a public node, never through a server of ours.
import { NODES } from '../snap.js';
import { bytes, clean } from '../text.js';
import { envelope, hex, keyAdd, keyRemoveSelf, MT, pb, unhex } from './proto.js';
import * as vault from './vault.js';
const HASH = /^0x[0-9a-f]{40}$/, isFid = (n) => Number.isSafeInteger(n) && n > 0;
export const SHORT = 320, LONG = 1024; // the most a post takes, in bytes. Over the first it goes out as a long post.

// ---------- what each thing looks like on the network ----------
const castId = ({ fid, hash }) => { if (!isFid(fid) || !HASH.test(hash)) throw new Error('Which post?'); return pb([1, fid], [2, unhex(hash)]); };
/** names: [{ fid, at }] for people mentioned, at being their place in the words, in bytes. The words do not hold the name itself, and are
 * cleaned before the names come out: tidying them after would move every place. */
export function castBody({ text = '', links = [], names = [], answers, channel }) {
  const words = names.length ? text : clean(text), size = bytes(words);
  if (!words && !links.length && !names.length) throw new Error('Write something first.');
  if (size > LONG) throw new Error('That is too long for Hypersnap.');
  if (links.length > 2) throw new Error('Two links at most.');
  return pb([2, names.map((n) => n.fid)], [3, answers && castId(answers)], [4, words], [5, names.map((n) => n.at)], ...links.map((u) => [6, pb([1, u])]),
    [7, !answers && channel ? `https://farcaster.xyz/~/channel/${channel}` : undefined], [8, size > SHORT ? 1 : undefined]);
}
export const removeBody = (hash) => { if (!HASH.test(hash)) throw new Error('Which post?'); return pb([1, unhex(hash)]); };
export const reactBody = (kind, target) => pb([1, { like: 1, repost: 2 }[kind]], [2, castId(target)]);
export const followBody = (fid) => { if (!isFid(fid)) throw new Error('Who?'); return pb([1, 'follow'], [3, fid]); };

// ---------- the node ----------
const put = (msg) => fetch(`${NODES.Hypersnap}/v1/submitMessage`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: msg, signal: AbortSignal.timeout(15_000) });
/** The same message can go twice: it has one hash, so the network keeps one. No answer at all is marked unsure, as it may have arrived. */
async function send(msg, again = true) {
  let r; try { r = await put(msg); } catch { if (again) return send(msg, false); throw Object.assign(new Error('Hypersnap did not answer.'), { unsure: true }); }
  if (r.ok) return;
  const said = await r.json().catch(() => null), why = String(said?.details || said?.message || `Hypersnap answered ${r.status}`).slice(0, 160);
  if (r.status >= 500 || !again) { if (!again && /duplicate|already/i.test(why)) return; throw Object.assign(new Error(why), { unsure: true }); }
  throw new Error(why);
}
async function look(path) { const r = await fetch(NODES.Hypersnap + path, { cache: 'no-store', signal: AbortSignal.timeout(12_000) }); return r.ok ? r.json() : null; }
/** The Farcaster account this wallet holds, or 0. An account made in the Farcaster app is held by a wallet inside that app.
 * The first address says no at once. The second takes twenty seconds to say no, so it is only asked when the first is down. */
export async function accountOf(address) {
  const a = address.toLowerCase(), one = await fetch(`${NODES.Hypersnap}/v2/farcaster/user/custody-address?custody_address=${a}`, { cache: 'no-store', signal: AbortSignal.timeout(12_000) }).catch(() => null);
  if (one?.status === 404) return 0;
  const u = one?.ok ? (await one.json().catch(() => null))?.user : null; if (isFid(u?.fid) && String(u.custody_address).toLowerCase() === a) return u.fid;
  const r = await fetch(`${NODES.Hypersnap}/v1/onChainIdRegistryEventByAddress?address=${a}`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!r || r.status >= 500) throw new Error('Hypersnap did not answer. Try again in a moment.');
  const fid = r.ok ? Number((await r.json()).fid) : 0; return isFid(fid) ? fid : 0;
}
async function listed(fid, pub) { const s = (await look(`/v1/signer?fid=${fid}&signer=0x${pub}`).catch(() => null))?.signer; return Boolean(s?.key?.toLowerCase() === '0x' + pub && Number(s.fid) === fid && !s.removedAt); }

/** 'on', 'waiting' (the node has not listed the key yet) or 'off'. */
export async function state(fid) { const key = await vault.signerFor(fid); return key ? ((await listed(fid, hex(key.pub))) ? 'on' : 'waiting') : 'off'; }
/** signTyped(data) asks the wallet. tell(step) says how far it is: 'wallet', then 'node'. */
export async function turnOn(fid, address, signTyped, tell = () => {}) {
  if ((await accountOf(address)) !== fid) throw new Error('This wallet does not hold that Farcaster account.');
  const key = await vault.newSigner(fid);
  try {
    tell('wallet'); const { msg } = await keyAdd(fid, { address, signTyped }, key, Math.floor(Date.now() / 1000));
    tell('node'); await send(msg);
  } catch (e) { if (e?.unsure) return 'waiting'; await vault.dropSigner(fid); throw e; }
  for (let i = 0; i < 10; i++) { if (await listed(fid, hex(key.pub))) return 'on'; await new Promise((r) => setTimeout(r, 2000)); }
  return 'waiting';
}
/** Takes the key back on the network first. If that fails the key is kept, so it can be tried again. */
export async function turnOff(fid) {
  const key = await vault.signerFor(fid); if (!key) return;
  if (await listed(fid, hex(key.pub))) await send((await keyRemoveSelf(fid, key, Math.floor(Date.now() / 1000))).msg);
  await vault.dropSigner(fid);
}
async function act(fid, type, body) {
  const key = await vault.signerFor(fid); if (!key) throw new Error('Turn on Hypersnap for this browser first.');
  const { msg, hash } = await envelope(type, fid, body, key); await send(msg); return { fid, hash };
}
export const post = (fid, what) => act(fid, MT.CAST_ADD, castBody(what));
export const remove = (fid, hash) => act(fid, MT.CAST_REMOVE, removeBody(hash));
export const react = (fid, kind, target, on = true) => act(fid, on ? MT.REACTION_ADD : MT.REACTION_REMOVE, reactBody(kind, target));
export const follow = (fid, who, on = true) => act(fid, on ? MT.LINK_ADD : MT.LINK_REMOVE, followBody(who));
/** What a wallet needs for eth_signTypedData_v4, from the shape keyAdd gives. */
export const typedJson = (t) => JSON.stringify({ ...t, types: { EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }], ...t.types } }, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
