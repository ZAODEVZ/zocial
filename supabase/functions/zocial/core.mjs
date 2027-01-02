// What Zocial's server does, with no database code in it, so the tests and the practice site run the very same rules.
//   POST /photo?post=12   the photo file. Taken only if post 12 on Base carries this exact file's fingerprint.
//   GET  /photo?hash=...  is that photo up, taken down, or not here
//   POST /report          {"post": 12, "reason": "spam"}
//   GET  /hidden          what this app hides
//   POST /allow /like /off, GET /likes?ids=1,2&who=0x...   likes without asking each time, see likes.mjs
//   GET /casual, POST /casual-open /casual /casual-report   posts that are not on Base, see casual.mjs
//   GET /stories, POST /casual-story                        stories, gone after 24 hours, see stories.mjs
//   GET  /clip?url=...    a post from another app, to show inside one of ours, see clip.mjs
//   GET /profile /profiles, POST /profile /profile-report   what people put on their own page, see profile.mjs
//   GET  /find?in=songs&q=...    Sparkz songs, Hearths and tools to put in a post, see find.mjs
// There is no password or key to steal: the proof is the post itself, which its writer signed and paid for.
import * as casual from './casual.mjs';
import { REASONS } from './casual.mjs';
import { clip } from './clip.mjs';
import { feed, find } from './find.mjs';
import * as likes from './likes.mjs';
import * as profile from './profile.mjs';
import { openStories } from './stories.mjs';
export const MAX_PHOTO = 600_000;
export { REASONS };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Width and height of a JPEG, or null when the bytes are not one. */
export function jpegSize(b) {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: b[i + 5] * 256 + b[i + 6], width: b[i + 7] * 256 + b[i + 8] };
    if (m === 0xda || m === 0xd9) return null;
    i += 2 + b[i + 2] * 256 + b[i + 3];
  }
  return null;
}
export const fingerprint = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join('');

// Reads the body but stops as soon as it is too big, whatever the sender claimed.
async function read(request, max) {
  if (Number(request.headers.get('content-length')) > max || !request.body) return null;
  const parts = []; let size = 0;
  for await (const p of request.body) { size += p.length; if (size > max) return null; parts.push(p); }
  const all = new Uint8Array(size); let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}
const postNumber = (x) => (/^[1-9]\d{0,14}$/.test(String(x)) ? String(x) : null);

/**
 * deps: photoOf(post) gives the fingerprint on Base ('' for none, null when there is no such post),
 * find(hash) gives null or { down, loose } (loose: only a profile shows it so far, no post), save(hash, bytes, post), report(post, reason), hidden() gives { posts, people },
 * sweep() throws away the files of pictures that were taken down.
 */
export async function handle(request, deps) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url), what = url.pathname.split('/').filter(Boolean).at(-1);
  try {
    if (what === 'hidden' && request.method === 'GET') {
      // Every visit asks for this list, so this is also where files of pictures that were taken down are thrown away.
      const [list] = await Promise.all([deps.hidden(), deps.sweep?.().catch((e) => console.error('files not thrown away yet', e))]); return reply(200, list);
    }
    if (what === 'photo' && request.method === 'GET') {
      const hash = url.searchParams.get('hash') ?? '';
      if (!/^[0-9a-f]{64}$/.test(hash)) return reply(400, { error: 'Which photo?' });
      const had = await deps.find(hash);
      return reply(200, { state: had ? (had.down ? 'down' : 'up') : 'none' });
    }
    if (what === 'photo' && request.method === 'POST') {
      const post = postNumber(url.searchParams.get('post'));
      if (!post) return reply(400, { error: 'Which post is it for?' });
      const bytes = await read(request, MAX_PHOTO);
      if (!bytes) return reply(413, { error: 'That photo is too big.' });
      const size = jpegSize(bytes);
      if (!size || !size.width || !size.height || size.width > 4096 || size.height > 4096) return reply(415, { error: 'That is not a photo we can take.' });
      const hash = await fingerprint(bytes), had = await deps.find(hash);
      if (had?.down) return reply(410, { error: 'This photo was taken down.' });
      if (had && !had.loose) return reply(200, { hash });
      const onBase = await deps.photoOf(post);
      if (onBase === null) return reply(404, { error: 'That post is not on Base yet.' });
      if (onBase.replace(/^0x/, '').toLowerCase() !== hash) return reply(403, { error: 'This is not the photo of that post.' });
      await deps.save(hash, bytes, post);
      return reply(201, { hash });
    }
    if (what === 'report' && request.method === 'POST') {
      const raw = await read(request, 500);
      let ask = null; try { ask = JSON.parse(new TextDecoder().decode(raw)); } catch { /* handled below */ }
      const post = postNumber(ask?.post);
      if (!post || !REASONS.includes(ask.reason)) return reply(400, { error: 'Pick a reason.' });
      if ((await deps.photoOf(post)) === null) return reply(404, { error: 'There is no such post.' });
      await deps.report(post, ask.reason);
      return reply(201, { ok: true });
    }
    if (what === 'likes' && request.method === 'GET') { const r = await likes.counts(url.searchParams.get('ids'), url.searchParams.get('who'), deps); return reply(r.status, r.body); }
    if (['allow', 'like', 'off'].includes(what) && request.method === 'POST') {
      const raw = await read(request, 12_000);
      let ask = null; try { ask = JSON.parse(new TextDecoder().decode(raw)); } catch { /* the rules refuse it */ }
      const r = await likes[what](ask, deps); return reply(r.status, r.body);
    }
    if (what === 'find' && request.method === 'GET') { const r = await find(url.searchParams, deps); return reply(r.status, r.body); }
    if (what === 'feed' && request.method === 'GET') { const r = await feed(deps); return reply(r.status, r.body); }
    if (what === 'clip' && request.method === 'GET') { const r = await clip(url.searchParams.get('url'), deps); return reply(r.status, r.body); }
    if (what === 'casual' && request.method === 'GET') { const r = await casual.open(url.searchParams, deps); return reply(r.status, r.body); }
    if (what === 'stories' && request.method === 'GET') { const r = await openStories(deps); return reply(r.status, r.body); }
    if (['casual', 'casual-story', 'casual-open', 'casual-report'].includes(what) && request.method === 'POST') {
      const raw = await read(request, what === 'casual-story' ? 720_000 : 16_000); if (!raw && what === 'casual-story') return reply(413, { error: 'That photo is too big.' });
      let ask = null; try { ask = JSON.parse(new TextDecoder().decode(raw)); } catch { /* the rules refuse it */ }
      const r = await ({ casual: casual.ask, 'casual-story': casual.ask, 'casual-open': casual.start, 'casual-report': casual.report })[what](ask, deps, { jpegSize }); return reply(r.status, r.body);
    }
    if (what === 'profiles' && request.method === 'GET') { const r = await profile.many(url.searchParams, deps); return reply(r.status, r.body); }
    if (what === 'profile' && request.method === 'GET') { const r = await profile.one(url.searchParams.get('who'), deps); return reply(r.status, r.body); }
    if (['profile', 'profile-report'].includes(what) && request.method === 'POST') {
      const raw = await read(request, what === 'profile' ? 900_000 : 500); if (!raw) return request.body ? reply(413, { error: 'That is too big.' }) : reply(400, { error: 'That is not complete.' });
      let ask = null; try { ask = JSON.parse(new TextDecoder().decode(raw)); } catch { /* the rules refuse it */ }
      const r = what === 'profile' ? await profile.save(ask, deps, { jpegSize, fingerprint }) : await profile.report(ask, deps); return reply(r.status, r.body);
    }
    return reply(404, { error: 'Nothing here.' });
  } catch (e) {
    console.error(e);
    return reply(502, { error: 'That did not work right now. Try again in a moment.' });
  }
}
