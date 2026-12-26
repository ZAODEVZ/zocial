// Bringing in a post from another app (Zaal, 24 Dec 2026: a place to paste other people's posts and curate them).
// Somebody pastes a link. We ask that app who wrote it and what it says, and show that with the link to the real one. The words
// stay theirs: they are never written on Base or kept by us, so when they delete the post, it is gone here too.
// Only the fixed addresses below are ever asked. A pasted link is never opened itself.
const X = /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{1,20})(?:[/?#].*)?$/;
const BSKY = /^https:\/\/bsky\.app\/profile\/([a-zA-Z0-9.:-]{3,253})\/post\/([a-z0-9]{5,20})(?:[/?#].*)?$/;
const YT = /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[&?#].*)?$/;
const TIKTOK = /^https:\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9_.]{1,40})\/video\/(\d{5,25})(?:[/?#].*)?$/;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026' };
const words = (v, most) => { const t = typeof v === 'string' ? v.replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069\u200B]/gu, (c) => (c === '\n' ? c : ' ')).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim() : ''; const l = [...t]; return l.length > most ? l.slice(0, most - 3).join('').trimEnd() + '...' : t; };
/** The words out of a small piece of HTML. The result is only ever shown as text. */
export const plainOf = (html) => String(html).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (all, d, x, name) => { const n = d ? Number(d) : x ? parseInt(x, 16) : 0; return n ? (n <= 0x10ffff ? String.fromCodePoint(n) : '') : NAMED[name?.toLowerCase()] ?? all; });

/** Which app a link is from, with the link tidied of trackers: { app, url, a, b }, or null when it is not a post we can bring in. */
export function clipOf(link) {
  const s = String(link ?? '').trim(); let m;
  if ((m = X.exec(s))) return { app: 'X', url: `https://x.com/${m[1]}/status/${m[2]}`, a: m[1], b: m[2] };
  if ((m = BSKY.exec(s))) return { app: 'Bluesky', url: `https://bsky.app/profile/${m[1]}/post/${m[2]}`, a: m[1], b: m[2] };
  if ((m = YT.exec(s))) return { app: 'YouTube', url: `https://www.youtube.com/watch?v=${m[1]}`, a: m[1] };
  if ((m = TIKTOK.exec(s))) return { app: 'TikTok', url: `https://www.tiktok.com/@${m[1]}/video/${m[2]}`, a: m[1], b: m[2] };
  return null;
}
const q = encodeURIComponent, bsky = 'https://public.api.bsky.app/xrpc/';
const readers = {
  async X(c, get) {
    const r = await get(`https://publish.twitter.com/oembed?url=${q(c.url)}&omit_script=1&dnt=1`); if (!r) return null;
    return { name: r.author_name, handle: c.a, text: plainOf(/<p[^>]*>([\s\S]*?)<\/p>/i.exec(r.html ?? '')?.[1] ?? '') };
  },
  async Bluesky(c, get) {
    const did = c.a.startsWith('did:') ? c.a : (await get(`${bsky}com.atproto.identity.resolveHandle?handle=${q(c.a)}`))?.did; if (!did) return null;
    const p = (await get(`${bsky}app.bsky.feed.getPosts?uris=${q(`at://${did}/app.bsky.feed.post/${c.b}`)}`))?.posts?.[0]; if (!p) return null;
    // People on Bluesky can ask apps not to show them to someone who is not signed in there. We are not, so we do not.
    if (p.author?.labels?.some((l) => l.val === '!no-unauthenticated')) return { shy: true };
    return { name: p.author?.displayName || p.author?.handle, handle: p.author?.handle, text: p.record?.text };
  },
  async YouTube(c, get) { const r = await get(`https://www.youtube.com/oembed?format=json&url=${q(c.url)}`); return r && { name: r.author_name, handle: '', text: r.title }; },
  async TikTok(c, get) { const r = await get(`https://www.tiktok.com/oembed?url=${q(c.url)}`); return r && { name: r.author_name, handle: c.a, text: r.title }; },
};
/** deps.look(url) gives the JSON, null when the post is gone or private, and throws when the app does not answer. */
export async function clip(link, deps) {
  const c = clipOf(link);
  if (!c) return { status: 400, body: { error: 'Paste a link to one post on X, Bluesky, YouTube or TikTok.' } };
  let got; try { got = await readers[c.app](c, deps.look); } catch { return { status: 502, body: { error: `${c.app} did not answer. Try again in a moment.` } }; }
  if (!got) return { status: 404, body: { error: 'That post is gone, or it is private.' } };
  if (got.shy) return { status: 403, body: { error: 'That person only shows their posts to people signed in there.' } };
  return { status: 200, body: { app: c.app, url: c.url, name: words(got.name, 60) || c.a, handle: words(got.handle, 60), text: words(got.text, 600) } };
}
