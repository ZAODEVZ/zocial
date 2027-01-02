// Rules for the words of a post, shared by the page and the tests.
import { isKey, isTopic, isWho } from './bsky-names.js';
export const MAX_CHARS = 280;
export const MAX_BYTES = 1120;

// Control characters, and the invisible marks that can flip or hide text, are taken out.
const HIDDEN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

export function clean(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(HIDDEN, '').replace(/\n{3,}/g, '\n\n').trim();
}
export const chars = (text) => [...text].length;
export const bytes = (text) => new TextEncoder().encode(text).length;

export function problem(text, hasPhoto = false) {
  const t = clean(text);
  if (!t && !hasPhoto) return 'Write something first.';
  if (chars(t) > MAX_CHARS || bytes(t) > MAX_BYTES) return `That is too long. Keep it to ${MAX_CHARS} characters.`;
  return '';
}
export const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function ago(seconds, now = Date.now() / 1000) {
  const s = Math.max(0, now - Number(seconds));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(Number(seconds) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Which page a link points at. Anything we do not know is the feed.
const PLAIN = ['following', 'music', 'people', 'battles', 'base', 'find', 'saved', 'answers', 'write', 'casual', 'small', 'story', 'friends', 'split', 'me', 'snap', 'snapwrite', 'snapon', 'far', 'farwrite', 'bsky', 'apps'];
export function route(hash) {
  const n = /^#\/(p|write|done|photo|tip)\/([1-9]\d{0,8})$/.exec(hash);
  if (n) return { page: n[1] === 'p' ? 'post' : n[1], id: BigInt(n[2]) };
  const u = /^#\/u\/(0x[0-9a-fA-F]{40})$/.exec(hash);
  if (u) return { page: 'person', address: u[1].toLowerCase() };
  const t = /^#\/tip\/(0x[0-9a-fA-F]{40})$/.exec(hash);
  if (t) return { page: 'tip', address: t[1].toLowerCase() };
  const c = /^#\/casual\/([a-z0-9]{2,24})$/.exec(hash);
  if (c) return { page: 'casual', channel: c[1] };
  const s = /^#\/snap\/([a-z0-9][a-z0-9-]{0,31})$/.exec(hash);
  if (s) return { page: 'snap', channel: s[1] };
  const f = /^#\/far\/([a-z0-9][a-z0-9-]{0,31})$/.exec(hash);
  if (f) return { page: 'far', channel: f[1] };
  const a = /^#\/apps\/(vs\/)?([a-z0-9-]{1,40}(?:\+[a-z0-9-]{1,40}){0,2})$/.exec(hash); // one app, or two or three side by side
  if (a && Boolean(a[1]) === a[2].includes('+')) return a[1] ? { page: 'appsvs', apps: [...new Set(a[2].split('+'))] } : { page: 'app', app: a[2] };
  const k = /^#\/(cast|fcast|snapwrite)\/([1-9]\d{0,9}:0x[0-9a-f]{40})$/.exec(hash); // one post on Hypersnap or Farcaster, or answering it
  if (k) return { page: k[1], cast: k[2] };
  const b = /^#\/bsky\/([tup])\/([A-Za-z0-9._~:\/-]{1,330})$/.exec(hash); // a topic, a person or one post on Bluesky
  if (b && b[1] === 't' && isTopic(b[2])) return { page: 'bsky', topic: b[2] };
  if (b && b[1] === 'u' && isWho(b[2])) return { page: 'bsky', who: b[2] };
  if (b && b[1] === 'p' && isKey(b[2])) return { page: 'bskypost', sky: b[2] };
  const p = hash.replace(/^#\//, '');
  return { page: PLAIN.includes(p) ? p : 'latest' };
}

// ---------- songs and links ----------
const SONGS = [
  [/^(www\.)?audius\.co$/, 'Audius', true], [/^(www\.)?soundcloud\.com$/, 'SoundCloud', true], [/^[a-z0-9-]+\.bandcamp\.com$/, 'Bandcamp', true],
  [/^((www|m|music)\.)?youtube\.com$|^youtu\.be$/, 'YouTube'], [/^open\.spotify\.com$/, 'Spotify'], [/^music\.apple\.com$/, 'Apple Music'], [/^(www\.)?songchainn\.(com|xyz)$/, 'SONGCHAINN'],
];
/** Splits words into plain text and https links, in order. */
export function pieces(text) {
  const out = []; let at = 0;
  for (const m of text.matchAll(/https:\/\/[^\s<>"']+/g)) {
    const raw = m[0].replace(/[.,!?;:)\]]+$/, '');
    let url; try { url = new URL(raw); } catch { continue; }
    if (url.username || url.password || !url.hostname.includes('.')) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: raw, url: url.href, host: url.hostname }); at = m.index + raw.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
/** The first link to a music site. The title is only filled in when the link itself spells it out. */
export function songOf(text) {
  for (const p of pieces(text)) {
    const s = p.url && SONGS.find(([host]) => host.test(p.host));
    if (!s) continue;
    const path = new URL(p.url).pathname.split('/').filter(Boolean);
    if (!path.length && !new URL(p.url).search) continue; // just the front page
    let title = '';
    if (s[2] && path.length >= 2) { try { title = clean(decodeURIComponent(path.at(-1))).replace(/-\d+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 60); } catch { /* no title */ } }
    return { site: s[1], url: p.url, text: p.text, title: title && title[0].toUpperCase() + title.slice(1) };
  }
  return null;
}
/** A name we are willing to show: plain letters only, so nobody can dress up as someone else, and not too long. */
export const fitName = (n) => (typeof n === 'string' && n.length <= 26 && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(n) && !/^0x/.test(n) ? n : '');
/** Words for a picture, where a link cannot be pressed: a song shows its title, any other link shows its site. */
export function forPicture(text) {
  const t = clean(text), song = songOf(t);
  return pieces(t).map((p) => {
    if (!p.url) return p.text;
    if (song?.text === p.text) return `\n🎶 ${song.title || song.site}\n`;
    return p.host.replace(/^www\./, '');
  }).join('').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- posting out ----------
// Each site's own "write a post" page, filled in. The person still presses post there. The link back to
// Zocial is never cut, only the words are. [name, most it takes, what a link counts as (0: its real length), counts bytes, address]
const OUT = [
  ['X', 280, 23, false, (w, u) => `https://x.com/intent/post?text=${w}&url=${u}`],
  ['Farcaster', 320, -1, true, (w, u) => `https://farcaster.xyz/~/compose?text=${w}&embeds[]=${u}`],
  ['Bluesky', 300, 0, false, (w, u) => `https://bsky.app/intent/compose?text=${w}${w && '%0A%0A'}${u}`],
  ['Threads', 500, 0, false, (w, u) => `https://www.threads.net/intent/post?text=${w}${w && '%0A%0A'}${u}`],
  ['Telegram', 1000, 0, false, (w, u) => `https://t.me/share/url?url=${u}&text=${w}`],
  ['WhatsApp', 1000, 0, false, (w, u) => `https://wa.me/?text=${w}${w && '%0A%0A'}${u}`],
];
/** Where a post can go next: [{ name, href }], with the words cut to fit and the link back to us always whole. */
export function outward(text, url) {
  return OUT.map(([name, most, counts, inBytes, to]) => {
    const size = inBytes ? bytes : chars, room = most - (counts < 0 ? 0 : 2 + (counts || size(url)));
    let w = clean(text);
    if (size(w) > room) { const all = [...w]; while (all.length && size(`${all.join('').trimEnd()}...`) > room) all.pop(); w = `${all.join('').trimEnd()}...`; }
    return { name, href: to(encodeURIComponent(w), encodeURIComponent(url)) };
  });
}
