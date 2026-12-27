// Reading Bluesky from its own public address, no key and no account needed. Only reading is here: to like or answer, the post
// opens on Bluesky. Nothing is asked until someone opens this feed.
import { DID, isTopic, isWho, KEY, NAME } from './bsky-names.js';
import { small } from './snap.js';
import { clean } from './text.js';
/** open: everything but search. find: search, which the first one refuses. */
export const HOSTS = { open: 'https://public.api.bsky.app', find: 'https://api.bsky.app' };
const POPULAR = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot';
const URI = new RegExp(`^at://(${DID})/app\\.bsky\\.feed\\.post/([A-Za-z0-9._~-]{1,64})$`);
// Zocial has no age check and nobody is signed in to Bluesky here, so a post or person with one of these labels is left out.
const NOT_HERE = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore', '!hide', '!warn']), SIGNED_IN = '!no-unauthenticated';

async function ask(host, what, params) {
  const r = await fetch(`${host}/xrpc/${what}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''))}`, { signal: AbortSignal.timeout(12_000) });
  if (r.ok) return r.json();
  // 400 is how Bluesky says there is nobody, or no post, by that name.
  throw Object.assign(new Error(`Bluesky answered ${r.status}`), { gone: r.status === 400 || r.status === 404 });
}
const web = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username ? x.href : ''; } catch { return ''; } };
const marks = (x) => (Array.isArray(x?.labels) ? x.labels : []).filter((l) => !l?.neg).map((l) => l?.val);
const line = (v, most) => [...clean(v ?? '').replace(/\s+/g, ' ')].slice(0, most).join('');
const count = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
/** Does this person ask apps not to show them to someone who is not signed in to Bluesky? */
export const isShy = (p) => marks(p?.author).includes(SIGNED_IN);

/** One post: { key, did, handle, name, face, at, text, pictures: [{ src, alt }], video, link, quotes, likes, answers, page }.
 * Null for one we should not or cannot show. */
export function postOf(p) {
  const m = URI.exec(p?.uri ?? ''), a = p?.author, r = p?.record;
  if (!m || a?.did !== m[1] || typeof r?.text !== 'string' || isShy(p) || [...marks(p), ...marks(a)].some((v) => NOT_HERE.has(v))) return null;
  // The writer sets the first time and Bluesky the second, so a post can not be from the future.
  const times = [r.createdAt, p.indexedAt].map((t) => Date.parse(t)).filter(Number.isFinite), at = times.length ? Math.floor(Math.min(...times) / 1000) : 0; if (!at) return null;
  const e = p.embed ?? {}, media = e.media ?? e, kind = String(media.$type ?? '');
  const pictures = (Array.isArray(media.images) ? media.images : []).map((i) => ({ src: web(i?.thumb), alt: line(i?.alt, 300) })).filter((i) => i.src).slice(0, 4), video = kind.startsWith('app.bsky.embed.video');
  if (video && web(media.thumbnail)) pictures.push({ src: web(media.thumbnail), alt: line(media.alt, 300) });
  // Bluesky shortens links in the words and keeps the whole one beside them.
  const beside = (Array.isArray(r.facets) ? r.facets : []).flatMap((f) => (Array.isArray(f?.features) ? f.features : [])).map((f) => web(f?.uri)).find(Boolean);
  const text = clean(r.text), link = web(media.external?.uri) || beside || '', quotes = /^app\.bsky\.embed\.record/.test(String(e.$type ?? ''));
  if (!text && !pictures.length && !link && !quotes && !video) return null;
  const handle = NAME.test(a.handle ?? '') && a.handle !== 'handle.invalid' ? a.handle : '';
  return { key: `${m[1]}/${m[2]}`, did: m[1], handle, name: line(a.displayName, 40) || handle || 'No name', face: small(a.avatar), at, text, pictures, video, link, quotes, likes: count(p.likeCount), answers: count(p.replyCount), page: `https://bsky.app/profile/${m[1]}/post/${m[2]}` };
}
const some = (l) => [...new Map(l.map(postOf).filter(Boolean).map((c) => [c.key, c])).values()];
// Each of these gives { posts, next }. Give next back as before to get older posts. It is empty at the end.
export async function popular(before) { const r = await ask(HOSTS.open, 'app.bsky.feed.getFeed', { feed: POPULAR, limit: 30, cursor: before }); return { posts: some((r.feed ?? []).filter((x) => !x.reason).map((x) => x.post)), next: r.cursor || '' }; }
/** The newest 50 about a topic. Bluesky gives older ones only to people signed in there, so there is no next: topicPage has the rest. */
export async function topic(tag) {
  if (!isTopic(tag)) throw new Error('That is not a topic.');
  const r = await ask(HOSTS.find, 'app.bsky.feed.searchPosts', { q: `#${tag}`, sort: 'latest', limit: 50 }); return { posts: some(r.posts ?? []), next: '' };
}
export const topicPage = (tag) => `https://bsky.app/hashtag/${tag}`;
/** One person's own posts. shy: they only show them to people signed in to Bluesky. Throws with gone when nobody has that name. */
export async function by(who, before) {
  if (!isWho(who)) throw new Error('That is not a name on Bluesky.');
  const r = await ask(HOSTS.open, 'app.bsky.feed.getAuthorFeed', { actor: who, filter: 'posts_no_replies', limit: 30, cursor: before }), own = (r.feed ?? []).filter((x) => !x.reason).map((x) => x.post);
  return { posts: some(own), next: r.cursor || '', did: own[0]?.author?.did ?? '', shy: own.length > 0 && own.every(isShy) };
}
/** One post with its answers, oldest first: { post, answers }. post is null when it is gone, or not one we show. */
export async function thread(key) {
  const m = KEY.exec(key); if (!m) return { post: null, answers: [] };
  let t; try { t = (await ask(HOSTS.open, 'app.bsky.feed.getPostThread', { uri: `at://${m[1]}/app.bsky.feed.post/${m[2]}`, depth: 1, parentHeight: 0 })).thread; } catch (e) { if (e.gone) return { post: null, answers: [] }; throw e; }
  const post = postOf(t?.post); return { post, answers: post ? some((t.replies ?? []).map((x) => x?.post)).sort((a, b) => a.at - b.at).slice(0, 60) : [] };
}
