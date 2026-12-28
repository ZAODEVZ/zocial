// Reading Farcaster and Hypersnap straight from their public nodes, no key and no account needed (Zaal, 24 Dec 2026: the off-chain
// mode goes to Hypersnap). Only reading is here. Nothing is asked until someone opens this feed.
import { clean } from './text.js';
export const NODES = { Hypersnap: 'https://haatz.quilibrium.com', Farcaster: 'https://snap.farcaster.xyz:3381' };
const EPOCH = 1609459200, HASH = /^0x[0-9a-f]{40}$/;
// A channel has had two addresses over time, and posts still sit under both.
const homes = (channel) => [`https://farcaster.xyz/~/channel/${channel}`, `https://warpcast.com/~/channel/${channel}`];
// Farcaster's oldest channels sit under an address of their own. These are the ones people here ask for (api.farcaster.xyz/v1/channel).
const OLD = { music: 'chain://eip155:7777777/erc721:0xe96c21b136a477a6a97332694f0caae9fbb05634', farcaster: 'chain://eip155:7777777/erc721:0x4f86113fc3e9783cf3ec9a552cbb566716a57628', art: 'chain://eip155:1/erc721:0x1538c5ddbb073638b7cd1ae41ec2d9f9a4c24a7e', base: 'https://onchainsummer.xyz', founders: 'https://farcaster.group/founders' };
export const isChannel = (c) => typeof c === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(c);

async function ask(node, path) {
  const r = await fetch(node + path, { signal: AbortSignal.timeout(12_000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`the node answered ${r.status}`);
  return r.json();
}
/** One post from a node: { key, fid, hash, at, text, links, answers }. Null for anything that is not a post with words or links. */
export function castOf(m) {
  const d = m?.data, b = d?.castAddBody;
  if (!b || !HASH.test(m.hash ?? '') || !Number.isSafeInteger(d.fid) || !Number.isSafeInteger(d.timestamp)) return null;
  // Names mentioned are kept apart from the words, each with its place in them, counted in bytes.
  const raw = new TextEncoder().encode(b.text ?? ''), read = new TextDecoder(), who = b.mentions ?? [], spots = b.mentionsPositions ?? [];
  let text = '', at = 0; const names = [];
  spots.forEach((s, i) => { if (Number.isSafeInteger(s) && s >= at && s <= raw.length && Number.isSafeInteger(who[i])) { text += read.decode(raw.slice(at, s)) + `@{${who[i]}}`; names.push(who[i]); at = s; } });
  text = clean(text + read.decode(raw.slice(at)));
  const links = (b.embeds ?? []).map((e) => e?.url).filter((u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } });
  return text || links.length ? { key: `${d.fid}:${m.hash}`, fid: d.fid, hash: m.hash, at: d.timestamp + EPOCH, text, links, names } : null;
}
/** A picture address we are willing to load, as a small copy. Farcaster's own host can send one. For the rest images.weserv.nl makes it:
 * 40 KB in place of 2 MB for most covers. It only ever gets the address of a picture that is already public. */
export function small(url, wide = 168) {
  try { const u = new URL(url); if (u.protocol !== 'https:' || u.username) return ''; if (u.hostname === 'imagedelivery.net') { const p = u.pathname.split('/'); if (p.length > 3) return `${u.origin}/${p[1]}/${p[2]}/w=${wide}`; } return `https://wsrv.nl/?url=${encodeURIComponent(u.href)}&w=${wide}&we&output=webp&q=80`; } catch { return ''; }
}
const PICTURE = /\.(png|jpe?g|webp|gif|avif)$/i;
/** The first picture among the links of a post, or ''. */
export const pictureOf = (c) => c.links.find(isPicture) ?? '';
export const isPicture = (l) => { const x = new URL(l); return x.hostname === 'imagedelivery.net' || PICTURE.test(x.pathname); };
// Names and faces are kept on this device for a day, so the feed does not ask for the same people every time.
const BOOK = 'zocial.people', book = (() => { try { return new Map(JSON.parse(localStorage.getItem(BOOK)).filter(([, , at]) => Date.now() - at < 864e5).map(([f, p, at]) => [f, [p, at]])); } catch { return new Map(); } })();
let later; const write = () => { clearTimeout(later); later = setTimeout(() => { try { localStorage.setItem(BOOK, JSON.stringify([...book].slice(-300).map(([f, [p, at]]) => [f, p, at]))); } catch { /* full, or not in a browser */ } }, 1500); later.unref?.(); };
const people = new Map();
/** The name and picture of an account. An account with no name shows its number. */
export function person(fid) {
  if (!people.has(fid)) {
    const get = async () => {
      let down;
      for (const node of Object.values(NODES)) {
        try {
          const got = await ask(node, `/v1/userDataByFid?fid=${fid}`), of = (t) => got?.messages?.find((m) => m.data?.userDataBody?.type === t)?.data.userDataBody.value;
          const handle = of('USER_DATA_TYPE_USERNAME'), name = of('USER_DATA_TYPE_DISPLAY');
          if (handle || name) return { fid, handle: clean(handle ?? '').slice(0, 40), name: clean(name ?? '').replace(/\s+/g, ' ').slice(0, 40) || handle, face: small(of('USER_DATA_TYPE_PFP')) };
        } catch (e) { down = e; }
      }
      if (down) throw down; return { fid, handle: '', name: `No. ${fid}`, face: '' };
    };
    const had = book.get(fid), p = had ? Promise.resolve(had[0]) : get().then((x) => { book.set(fid, [x, Date.now()]); write(); return x; }); people.set(fid, p); p.catch(() => people.delete(fid));
  }
  return people.get(fid);
}
/** The Farcaster account that proved this wallet is its own: { handle, face, and what they wrote about themselves }, or null. Only for showing: money never goes by this. */
const wallets = new Map();
export function ofWallet(a) {
  const k = String(a).toLowerCase();
  if (!wallets.has(k)) {
    const p = ask(NODES.Hypersnap, `/v2/farcaster/user/bulk-by-address?addresses=${k}`).then((r) => {
      const l = Array.isArray(r?.users) ? r.users : Object.values(r ?? {}).flat(), u = l.find((x) => x?.verified_addresses?.eth_addresses?.some((e) => String(e).toLowerCase() === k)), handle = clean(u?.username ?? '');
      return /^[a-z0-9][a-z0-9.-]{0,39}$/.test(handle) ? { handle, face: small(u.pfp_url, 900), pic: small(u.pfp_url, 900) && u.pfp_url, cover: small(u.profile?.banner?.url, 1500) && u.profile.banner.url, name: clean(u.display_name ?? ''), bio: clean(u.profile?.bio?.text ?? ''), place: clean(u.profile?.location?.address?.city ?? ''), link: String(u.url ?? '') } : null;
    }); wallets.set(k, p); p.catch(() => wallets.delete(k));
  }
  return wallets.get(k);
}
/** A channel's newest posts on one network, each once, newest first. The two are not the same: a post can be on one and not the other. */
export async function channel(name, net, { size = 25 } = {}) {
  if (!isChannel(name)) throw new Error('That is not a channel name.');
  const at = [...homes(name), ...(net === 'Farcaster' && Object.hasOwn(OLD, name) ? [OLD[name]] : [])];
  const got = await Promise.allSettled(at.map((url) => ask(NODES[net], `/v1/castsByParent?url=${encodeURIComponent(url)}&reverse=true&pageSize=${size}`))), all = new Map();
  if (got.every((g) => g.status === 'rejected')) throw new Error(`${net} did not answer. Try again in a moment.`);
  for (const g of got) for (const m of g.value?.messages ?? []) { const c = castOf(m); if (c) all.set(c.key, { ...c, net }); }
  return [...all.values()].sort((a, b) => b.at - a.at).slice(0, size);
}
/** Puts the names back into the words. */
export async function withNames(c) {
  const who = new Map(await Promise.all([...new Set(c.names)].map(async (f) => [f, await person(f).catch(() => null)])));
  return c.text.replace(/@\{(\d+)\}/g, (all, f) => (who.has(Number(f)) ? `@${who.get(Number(f))?.handle || f}` : all));
}

// ---------- for the home feed ----------
/** Asks Hypersnap, and the other node only when it does not answer, so the feed does not wait for both. With net it asks only that one. */
async function either(path, net) { let down; for (const node of net ? [NODES[net]] : Object.values(NODES)) { try { return await ask(node, path); } catch (e) { down = e; } } throw down; }
/** The newest posts of a few channels together, each once, newest first. Throws only when every one failed. */
export async function newest(channels, size = 40) {
  const got = await Promise.allSettled(channels.filter(isChannel).flatMap(homes).map((url) => either(`/v1/castsByParent?url=${encodeURIComponent(url)}&reverse=true&pageSize=${size}`))), all = new Map();
  if (got.length && got.every((g) => g.status === 'rejected')) throw got[0].reason;
  for (const g of got) for (const m of g.value?.messages ?? []) { const c = castOf(m); if (c) all.set(c.key, c); }
  return [...all.values()].sort((a, b) => b.at - a.at);
}
/** One post by its key, or null when it is gone. */
export async function one(key, net) { const m = /^([1-9]\d{0,9}):(0x[0-9a-f]{40})$/.exec(key), c = m && castOf(await either(`/v1/castById?fid=${m[1]}&hash=${m[2]}`, net)); return c ? { ...c, ...(net && { net }) } : null; }
/** Who liked it and how many answered: { likes: [fid], answers }. The nodes give at most a hundred of each. */
export async function talk({ fid, hash, net }) {
  const [l, a] = await Promise.all([either(`/v1/reactionsByCast?target_fid=${fid}&target_hash=${hash}&reaction_type=Like&pageSize=100`, net), either(`/v1/castsByParent?fid=${fid}&hash=${hash}&pageSize=100`, net)]);
  return { likes: [...new Set((l?.messages ?? []).map((m) => m?.data?.fid).filter(Number.isSafeInteger))], answers: (a?.messages ?? []).length };
}
/** What people answered to one post, oldest first. */
export async function answersTo({ fid, hash, net }) { const a = await either(`/v1/castsByParent?fid=${fid}&hash=${hash}&pageSize=100`, net); return (a?.messages ?? []).map(castOf).filter(Boolean).map((c) => (net ? { ...c, net } : c)).sort((x, y) => x.at - y.at); }
/** The account behind a name people type, like zaal or zaal.eth, or 0 when nobody has it. */
export async function fidOf(name) { const r = await fetch(`${NODES.Hypersnap}/v1/userNameProofByName?name=${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(12_000) }).catch(() => null), fid = r?.ok ? Number((await r.json().catch(() => null))?.fid) : 0; return Number.isSafeInteger(fid) && fid > 0 ? fid : 0; }
/** The posts an account liked and reposted lately, by key, so its own hearts show filled. */
export async function reactionsBy(fid) {
  const get = async (t) => new Set(((await ask(NODES.Hypersnap, `/v1/reactionsByFid?fid=${fid}&reaction_type=${t}&pageSize=100&reverse=true`))?.messages ?? []).map((m) => m?.data?.reactionBody?.targetCastId).filter(Boolean).map((c) => `${c.fid}:${c.hash}`));
  const [like, repost] = await Promise.all([get('Like'), get('Recast')]); return { like, repost };
}
export async function follows(fid, who) { const r = await fetch(`${NODES.Hypersnap}/v1/linkById?fid=${fid}&target_fid=${who}&link_type=follow`, { cache: 'no-store', signal: AbortSignal.timeout(12_000) }); if (r.ok) return Boolean((await r.json())?.data?.linkBody); if ([400, 404].includes(r.status)) return false; throw new Error('Hypersnap did not answer.'); }
/** Takes @names out of the words the way the network keeps them: the account, and its place in bytes. A name nobody has stays as words. */
export async function takeNames(words, find = fidOf) {
  const text = clean(words), size = (s) => new TextEncoder().encode(s).length, names = []; let out = '', at = 0;
  const all = [...text.matchAll(/(?<=^|[\s(])@([a-z0-9][a-z0-9-]{0,15}(?:\.[a-z0-9-]+)*)/gi)].slice(0, 10), fids = await Promise.all(all.map((m) => find(m[1].toLowerCase()).catch(() => 0)));
  all.forEach((m, i) => { if (!fids[i]) return; out += text.slice(at, m.index); names.push({ fid: fids[i], at: size(out) }); at = m.index + m[0].length; });
  return { text: out + text.slice(at), names };
}
export const keyParts = (key) => { const [fid, hash] = key.split(':'); return { fid: Number(fid), hash }; };
export const pageOf = (c) => `https://farcaster.xyz/~/conversations/${c.hash}`;
/** Farcaster's own writing page with everything filled in. The person presses post there. */
export const penOf = (words, links = [], ch = '') => `https://farcaster.xyz/~/compose?text=${encodeURIComponent(words)}${links.slice(0, 2).map((l) => `&embeds[]=${encodeURIComponent(l)}`).join('')}${ch ? `&channelKey=${ch}` : ''}`;
