// Finding songs by name, and playing them inside a post. Nothing is asked until someone searches, plays,
// or has a SONGCHAINN song on screen (its link is only a number, so the title has to be looked up).
const AUDIUS = 'https://api.audius.co/v1';
const SC = 'https://wsjhbfmzbonxmxaaassu.supabase.co/rest/v1/songchainn_public_songs';
// SONGCHAINN's public read-only key, the same one its own site gives every visitor.
const SC_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndzamhiZm16Ym9ueG14YWFhc3N1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjcyMTAyNDgsImV4cCI6MjA4Mjc4NjI0OH0.AlniOnpK7BGYaYBIJvuGj4FrDdX-0OZfV8LYUNzq-fs';
const SC_SONG = /^https:\/\/(www\.)?songchainn\.(com|xyz)\/song\/([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?([?#].*)?$/i;
const AU_SONG = /^https:\/\/(www\.)?audius\.co\/([^/?#]+)\/([^/?#]+)\/?([?#].*)?$/i;
const SC_NAMED = /^https:\/\/(www\.)?songchainn\.com\/([a-z0-9-]{1,80})\/([a-z0-9-]{1,120})\/?([?#].*)?$/; // its other kind of link, as Sparkz gives them
const SC_PAGES = ['artist', 'song', 'playlist', 'license', 'embed'];
const NOT_SONGS = ['playlist', 'album', 'playlists', 'albums'];

/** Which songs we can play ourselves: { kind, key }, or null for a link that can only be opened. */
export function playable(url) {
  const s = SC_SONG.exec(url); if (s) return { kind: 'SONGCHAINN', key: s[3].toLowerCase() };
  const n = SC_NAMED.exec(url); if (n && !SC_PAGES.includes(n[2])) return { kind: 'SONGCHAINN', key: `${n[2]}/${n[3]}` };
  const a = AU_SONG.exec(url); if (a && !NOT_SONGS.includes(a[3].toLowerCase())) return { kind: 'Audius', key: `${a[2]}/${a[3]}` };
  return null;
}
/** Letters and numbers only, so nothing typed can change the question we send. */
export const plain = (q) => String(q).normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().slice(0, 60);
export const clock = (s) => (Number.isFinite(s) && s >= 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
const word = (v) => (typeof v === 'string' ? v.replace(/[\p{C}\s]+/gu, ' ').replace(/(?:[a-z][a-z\d+.-]*:\/\/|www\.)\S*/gi, '').replace(/ +/g, ' ').trim().slice(0, 80) : '');
const safe = (u) => { try { return new URL(u).protocol === 'https:' ? u : ''; } catch { return ''; } };

export function fromAudius(t) {
  if (!t?.id || !/^\/[^/?#]+\/[^/?#]+$/.test(t.permalink ?? '') || t.is_streamable === false || t.access?.stream === false) return null;
  return { site: 'Audius', title: word(t.title), artist: word(t.user?.name), url: `https://audius.co${t.permalink}`, cover: safe(t.artwork?.['480x480'] ?? t.artwork?.['150x150']), long: Number(t.duration) || 0, audio: `${AUDIUS}/tracks/${encodeURIComponent(t.id)}/stream?app_name=zocial` };
}
export function fromSongchainn(r) {
  const audio = safe(r?.audio_url), url = `https://www.songchainn.com/song/${r?.id}`;
  return audio && playable(url) ? { site: 'SONGCHAINN', title: word(r.title), artist: word(r.artist_name), url, cover: safe(r.cover_art_url), long: 0, audio } : null;
}
async function ask(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return {}; // gone is an answer, and not worth asking again
  if (!r.ok) throw new Error(`songs answered ${r.status}`);
  return r.json();
}
const sc = (q) => ask(`${SC}?select=id,title,artist_name,audio_url,cover_art_url&${q}&apikey=${SC_KEY}`);
let server = ''; // our own server, which reads Sparkz for us
export const use = (api) => { server = api; };
const fromSparkz = (s) => (s && playable(s.url) && safe(s.audio) ? { site: 'Sparkz', title: word(s.title), artist: word(s.artist), url: s.url, cover: safe(s.cover), long: 0, audio: s.audio } : null);
const found = {
  Sparkz: async (q) => (server ? (await ask(`${server}/find?in=songs&q=${encodeURIComponent(q)}`)).found.map(fromSparkz) : []),
  SONGCHAINN: async (q) => (await sc(`or=(title.ilike.*${encodeURIComponent(q)}*,artist_name.ilike.*${encodeURIComponent(q)}*)&order=created_at.desc&limit=12`)).map(fromSongchainn),
  Audius: async (q) => ((await ask(`${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&limit=12&app_name=zocial`)).data ?? []).map(fromAudius),
};
/** Songs by name. site is 'All' or one of them. If one site is down the other still answers; missing says which. */
export async function search(words, site = 'All') {
  const q = plain(words); if (!q) return { songs: [], missing: [] };
  const from = site === 'All' ? Object.keys(found) : [site], got = await Promise.allSettled(from.map((s) => found[s](q)));
  const seen = new Set(), songs = got.flatMap((g) => (g.status === 'fulfilled' ? g.value.filter(Boolean) : []))
    .filter((s) => { const k = `${s.title}|${s.artist}`.toLowerCase(), again = seen.has(k); seen.add(k); return !again; }); // the same song can be on Sparkz and SONGCHAINN
  for (const s of songs) known.set(keyOf(s.url), Promise.resolve(s));
  return { songs, missing: from.filter((_, i) => got[i].status === 'rejected') };
}
const known = new Map(), keyOf = (url) => { const p = playable(url); return p && `${p.kind}:${p.key.toLowerCase()}`; };
/** The song behind a link: title, artist and where its sound is. Null when it is gone or cannot be played. */
export function lookup(url) {
  const p = playable(url), key = keyOf(url); if (!p) return Promise.resolve(null);
  if (!known.has(key)) {
    const got = p.key.includes('/') && p.kind === 'SONGCHAINN' ? ask(`${server}/find?song=${encodeURIComponent(p.key)}`).then((r) => fromSparkz(r.found?.[0]))
      : p.kind === 'SONGCHAINN' ? sc(`id=eq.${p.key}`).then((r) => fromSongchainn(r[0]))
      : ask(`${AUDIUS}/resolve?url=${encodeURIComponent(`https://audius.co/${p.key}`)}&app_name=zocial`).then((r) => fromAudius(r.data));
    known.set(key, got); got.catch(() => known.delete(key)); // a bad connection can be tried again
  }
  return known.get(key);
}
