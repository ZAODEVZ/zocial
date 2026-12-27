// Every song on SONGCHAINN, from its own public list. It is asked for once, the first time a song is needed.
let home = 'https://www.songchainn.com', list = null, at = 0;
export const use = (site) => { if (site) home = site; list = null; };
export const site = () => home;
const word = (v) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').replace(/(?:[a-z][a-z\d+.-]*:\/\/|www\.)\S*/gi, '').replace(/ +/g, ' ').trim().slice(0, 80) : '');
const safe = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || x.origin === globalThis.location?.origin ? x.href : ''; } catch { return ''; } };
const SLUG = /^[a-z0-9-]{1,120}$/, ID = /^[a-z0-9-]{1,64}$/i;
/** One song as Zocial uses it, or null when it cannot be played or linked. */
export function fromList(s) {
  const audio = safe(s?.audio_url), id = String(s?.id ?? '');
  if (!audio || !ID.test(id) || !SLUG.test(s.artist_slug ?? '') || !SLUG.test(s.song_slug ?? '') || !word(s.title)) return null;
  return { id, site: 'SONGCHAINN', title: word(s.title), artist: word(s.artist), url: `https://www.songchainn.com/${s.artist_slug}/${s.song_slug}`, cover: safe(s.artwork), long: 0, audio, plays: Number.isSafeInteger(s.plays) && s.plays > 0 ? s.plays : 0 };
}
/** All of them, the most played first. */
export function all() {
  if (!list || Date.now() - at > 9e5) {
    at = Date.now();
    const got = fetch(`${home}/feed.json`, { signal: AbortSignal.timeout(20_000) }).then((r) => { if (!r.ok) throw new Error(`songs answered ${r.status}`); return r.json(); }).then((j) => (j.songs ?? []).map(fromList).filter(Boolean).sort((a, b) => b.plays - a.plays));
    list = got; got.catch(() => { if (list === got) list = null; }); // a bad connection can be tried again
  }
  return list;
}
const LINK = /^https:\/\/(?:www\.)?songchainn\.(?:com|xyz)\/(?:song\/([a-z0-9-]{1,64})|([a-z0-9-]{1,80})\/([a-z0-9-]{1,120}))\/?(?:[?#].*)?$/i;
const NOT = ['artist', 'song', 'playlist', 'license', 'embed', 'feed'];
const keys = (url) => { const m = LINK.exec(url ?? ''); return !m || NOT.includes(m[2]) ? null : m[1] ? { id: m[1].toLowerCase() } : { path: `/${m[2]}/${m[3]}`.toLowerCase() }; };
export async function find(url) { const k = keys(url); return k ? (await all()).find((s) => (k.id ? s.id === k.id : s.url.toLowerCase().endsWith(`.com${k.path}`))) ?? null : null; }
/** The number SONGCHAINN knows a song by, for counting a play. */
export async function idOf(url) { const k = keys(url); return k ? k.id ?? (await find(url))?.id ?? '' : ''; }
const flat = (t) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Every word typed has to be in the title or the artist. */
export const match = (songs, q) => { const w = flat(q).split(' ').filter(Boolean); return w.length ? songs.filter((s) => { const t = flat(`${s.title} ${s.artist}`); return w.every((x) => t.includes(x)); }) : songs; };
/** Artists, the most played first. */
export const artists = (songs) => { const m = new Map(); for (const s of songs) m.set(s.artist, (m.get(s.artist) ?? 0) + s.plays); return [...m].sort((a, b) => b[1] - a[1]).map(([a]) => a); };

// A song that plays over a post is an ordinary SONGCHAINN link with the second it starts at.
export const startOf = (url) => { const m = /#t=(\d{1,4})$/.exec(url ?? ''); return m && keys(url) ? Number(m[1]) : null; };
export const bare = (url) => url.replace(/#.*$/, '');
export const lineFor = ({ title, artist, url, from }) => { const name = `${title} by ${artist}`; return `${artist && name.length <= 60 ? `${name} ` : ''}${bare(url)}#t=${Math.max(0, Math.min(9999, Math.floor(from || 0)))}`; };
