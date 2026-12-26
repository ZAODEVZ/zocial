// One search for things to put in a post (Zaal, 24 Dec 2026): Sparkz songs, Hearths, and MCP tools.
//   GET /find?in=songs|hearths|tools&q=words      GET /find?song=artist/song   one Sparkz song, for its player
// It asks three fixed public addresses and nothing else. Lists from Sparkz are kept for five minutes.
const SPARKZ = 'https://trysparkz.com', TOOLS = 'https://registry.modelcontextprotocol.io/v0/servers', KEEP = 5 * 60_000, MOST = 12;
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/, SONG = /^https:\/\/(?:www\.)?songchainn\.com\/embed\/([a-z0-9-]{1,80})\/([a-z0-9-]{1,120})$/;
const line = (v, most = 80) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, most) : '');
const https = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
export const plain = (q) => String(q ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().toLowerCase().slice(0, 60);

export const songs = (list) => (Array.isArray(list) ? list : []).flatMap((a) => a?.songs ?? []).flatMap((s) => {
  const m = SONG.exec(s?.embedUrl ?? ''), audio = https(s?.audioUrl);
  return m && audio && line(s.title) ? [{ site: 'Sparkz', title: line(s.title), artist: line(s.artist), url: `https://www.songchainn.com/${m[1]}/${m[2]}`, cover: https(s.artwork), audio }] : [];
});
export const hearths = (list) => (Array.isArray(list) ? list : []).flatMap((h) => (SLUG.test(h?.slug ?? '') && line(h.name) ? [{ title: line(h.name), about: line(h.bio, 140), url: `${SPARKZ}/c/${h.slug}` }] : []));
export const tools = (r) => (Array.isArray(r?.servers) ? r.servers : []).flatMap(({ server: s } = {}) => {
  const url = https(s?.websiteUrl) || https(s?.repository?.url); // only tools with a page people can open
  return url && line(s.name) ? [{ title: line(s.title) || line(s.name), about: line(s.description, 140), url }] : [];
});
const kept = new Map();
async function list(path, shape, deps) {
  const had = kept.get(path); if (had && deps.now() - had.at < KEEP) return had.all;
  try { const r = await deps.look(SPARKZ + path); if (!r?.ok) throw new Error('Sparkz gave nothing'); const all = shape(r.data); kept.set(path, { at: deps.now(), all }); return all; }
  catch (e) { if (had) return had.all; throw e; } // an older list is better than none
}
export const forget = () => kept.clear();
const allSongs = (deps) => list('/api/listen?all=1', songs, deps);
const has = (q, ...where) => { const t = plain(where.join(' ')); return q.split(' ').every((w) => t.includes(w)); };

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
