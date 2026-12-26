// Reading Farcaster and Hypersnap straight from their public nodes, no key and no account needed (Zaal, 24 Dec 2026: the off-chain
// mode goes to Hypersnap). Only reading is here. Nothing is asked until someone opens this feed.
import { clean } from './text.js';
export const NODES = { Hypersnap: 'https://haatz.quilibrium.com', Farcaster: 'https://snap.farcaster.xyz:3381' };
const EPOCH = 1609459200, HASH = /^0x[0-9a-f]{40}$/;
// A channel has had two addresses over time, and posts still sit under both.
const homes = (channel) => [`https://farcaster.xyz/~/channel/${channel}`, `https://warpcast.com/~/channel/${channel}`];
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
          if (handle || name) return { fid, handle: clean(handle ?? '').slice(0, 40), name: clean(name ?? '').replace(/\s+/g, ' ').slice(0, 40) || handle };
        } catch (e) { down = e; }
      }
      if (down) throw down; return { fid, handle: '', name: `No. ${fid}` };
    };
    const p = get(); people.set(fid, p); p.catch(() => people.delete(fid));
  }
  return people.get(fid);
}
/** A channel's newest posts from both networks, each once, newest first. where says which networks have it. missing: who did not answer. */
export async function channel(name, { size = 25 } = {}) {
  if (!isChannel(name)) throw new Error('That is not a channel name.');
  const jobs = Object.entries(NODES).flatMap(([net, node]) => homes(name).map((url) => ({ net, go: ask(node, `/v1/castsByParent?url=${encodeURIComponent(url)}&reverse=true&pageSize=${size}`) })));
  const got = await Promise.allSettled(jobs.map((j) => j.go)), all = new Map(), up = new Set();
  got.forEach((g, i) => {
    if (g.status === 'rejected') return; up.add(jobs[i].net);
    for (const m of g.value?.messages ?? []) { const c = castOf(m); if (!c) continue; const had = all.get(c.key) ?? { ...c, where: [] }; if (!had.where.includes(jobs[i].net)) had.where.push(jobs[i].net); all.set(c.key, had); }
  });
  if (!up.size) throw new Error('Hypersnap and Farcaster did not answer. Try again in a moment.');
  return { posts: [...all.values()].sort((a, b) => b.at - a.at).slice(0, size), missing: Object.keys(NODES).filter((n) => !up.has(n)) };
}
/** Puts the names back into the words. */
export async function withNames(c) {
  const who = new Map(await Promise.all([...new Set(c.names)].map(async (f) => [f, await person(f).catch(() => null)])));
  return c.text.replace(/@\{(\d+)\}/g, (all, f) => (who.has(Number(f)) ? `@${who.get(Number(f))?.handle || f}` : all));
}
