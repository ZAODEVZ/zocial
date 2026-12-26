// One search for things to put in a post (Zaal, 24 Dec 2026): Sparkz songs, Hearths, and MCP tools.
//   GET /find?in=songs|hearths|tools&q=words      GET /find?song=artist/song   one Sparkz song, for its player
//   GET /feed   songs and finished or live battles, for the home feed
// It asks four fixed public addresses and nothing else. Lists from Sparkz are kept for five minutes.
const SPARKZ = 'https://trysparkz.com', TOOLS = 'https://registry.modelcontextprotocol.io/v0/servers', KEEP = 5 * 60_000, MOST = 12;
const BATTLES = 'https://wavewarz.info/api/public/battles?limit=40', EACH = 4, SONGS = 40, FIGHTS = 10; // songs from one artist, songs in all, battles in all
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/, SONG = /^https:\/\/(?:www\.)?songchainn\.com\/embed\/([a-z0-9-]{1,80})\/([a-z0-9-]{1,120})$/;
// A name from somewhere else never brings a link of its own: it goes into posts that cannot be deleted.
const line = (v, most = 80) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').replace(/(?:[a-z][a-z\d+.-]*:\/\/|www\.)\S*/gi, '').replace(/ +/g, ' ').trim().slice(0, most) : '');
const https = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
export const plain = (q) => String(q ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().toLowerCase().slice(0, 60);

export const songs = (list) => (Array.isArray(list) ? list : []).flatMap((a) => a?.songs ?? []).flatMap((s) => {
  const m = SONG.exec(s?.embedUrl ?? ''), audio = https(s?.audioUrl);
  return m && audio && line(s.title) ? [{ site: 'Sparkz', title: line(s.title), artist: line(s.artist), url: `https://www.songchainn.com/${m[1]}/${m[2]}`, cover: https(s.artwork), audio, plays: Number.isSafeInteger(s.plays) && s.plays > 0 ? s.plays : 0 }] : [];
});
/** The most played, but never more than a few from one artist, and only ones with a cover. */
export function forFeed(all) {
  const had = new Map();
  return [...all].filter((s) => s.cover).sort((a, b) => b.plays - a.plays).filter((s) => { const n = had.get(s.artist) ?? 0; had.set(s.artist, n + 1); return n < EACH; }).slice(0, SONGS);
}
/** Battles between two different people that are live, or that WaveWarZ itself says somebody won. winnerSide is its final word: trading alone does not decide it. */
export const battles = (list) => (Array.isArray(list) ? list : []).flatMap((b) => {
  const url = https(b?.url), won = { artist1: 1, artist2: 2 }[b?.winnerSide] ?? 0, at = Math.floor(Date.parse(b?.createdAt) / 1000), f = b?.factors, votes = [f?.pollVotesArtist1, f?.pollVotesArtist2];
  const sides = [b?.artist1, b?.artist2].map((a) => ({ song: line(a?.name), artist: line(a?.artistName, 40), cover: https(a?.albumArtUrl), link: https(a?.musicLink), face: https(a?.profilePictureUrl), sol: Number(a?.volumeSol) > 0 ? Number(a.volumeSol) : 0 }));
  if (!url.startsWith('https://wavewarz.info/') || !at || !(won || b.live === true) || sides.some((s) => !s.song || !s.artist || !s.cover) || sides[0].artist === sides[1].artist) return [];
  return [{ url, at, live: b.live === true, won, votes: votes.every((n) => Number.isSafeInteger(n) && n >= 0) ? votes : null, sides }];
}).slice(0, FIGHTS);
export const hearths = (list) => (Array.isArray(list) ? list : []).flatMap((h) => (SLUG.test(h?.slug ?? '') && line(h.name) ? [{ title: line(h.name), about: line(h.bio, 140), url: `${SPARKZ}/c/${h.slug}` }] : []));
export const tools = (r) => (Array.isArray(r?.servers) ? r.servers : []).flatMap(({ server: s } = {}) => {
  const url = https(s?.websiteUrl) || https(s?.repository?.url); // only tools with a page people can open
  return url && line(s.name) ? [{ title: line(s.title) || line(s.name), about: line(s.description, 140), url }] : [];
});
const kept = new Map(), asking = new Map(), REST = 60_000;
/** One question at a time for each list, however many readers wait for it. When it fails nobody asks again for a minute. */
function list(path, shape, deps) {
  const whole = path.startsWith('https:'), had = kept.get(path), age = had && deps.now() - had.at;
  if (had && age < (had.bad ? REST : KEEP)) return had.all ? Promise.resolve(had.all) : Promise.reject(had.bad);
  if (asking.has(path)) return asking.get(path);
  const p = (async () => {
    try { const r = await deps.look(whole ? path : SPARKZ + path); if (!(whole ? r : r?.ok)) throw new Error('that list is empty'); const all = shape(whole ? r.battles : r.data); kept.set(path, { at: deps.now(), all }); return all; }
    catch (e) { kept.set(path, { at: deps.now(), all: had?.all, bad: e }); if (had?.all) return had.all; throw e; } // an older list is better than none
    finally { asking.delete(path); }
  })();
  asking.set(path, p); return p;
}
export const forget = () => { kept.clear(); asking.clear(); };
const allSongs = (deps) => list('/api/listen?all=1', songs, deps);
const has = (q, ...where) => { const t = plain(where.join(' ')); return q.split(' ').every((w) => t.includes(w)); };

/** If one of the two is down the other still comes. */
export async function feed(deps) {
  const [s, b] = await Promise.allSettled([allSongs(deps), list(BATTLES, battles, deps)]);
  if (s.status === 'rejected' && b.status === 'rejected') return { status: 502, body: { error: 'That did not answer. Try again in a moment.' } };
  return { status: 200, body: { songs: forFeed(s.value ?? []), battles: b.value ?? [] } };
}
export async function find(query, deps) {
  const one = query.get('song'), q = plain(query.get('q')), where = query.get('in');
  try {
    if (one !== null) { const s = (await allSongs(deps)).find((x) => x.url.endsWith('.com/' + one)); return s ? { status: 200, body: { found: [s] } } : { status: 404, body: { error: 'That song is not here.' } }; }
    if (!['songs', 'hearths', 'tools'].includes(where) || q.length < 2) return { status: 400, body: { error: 'Type at least two letters.' } };
    const all = where === 'songs' ? (await allSongs(deps)).filter((s) => has(q, s.title, s.artist)) : where === 'hearths' ? (await list('/api/directory', hearths, deps)).filter((h) => has(q, h.title, h.about))
      : tools(await deps.look(`${TOOLS}?search=${encodeURIComponent(q)}&limit=30&version=latest`));
    return { status: 200, body: { found: all.slice(0, MOST) } };
  } catch { return { status: 502, body: { error: 'That did not answer. Try again in a moment.' } }; }
}
