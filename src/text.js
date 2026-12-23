// Rules for the words of a post, shared by the page and the tests.
export const MAX_CHARS = 280;
export const MAX_BYTES = 1120;

// Control characters, and the invisible marks that can flip or hide text, are taken out.
const HIDDEN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

export function clean(text) {
  return String(text).replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(HIDDEN, '').replace(/\n{3,}/g, '\n\n').trim();
}
export const chars = (text) => [...text].length;
export const bytes = (text) => new TextEncoder().encode(text).length;

export function problem(text) {
  const t = clean(text);
  if (!t) return 'Write something first.';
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

// Which page a link points at: #/p/12 is a post, #/u/0x... is a person, anything else is the feed.
export function route(hash) {
  const p = /^#\/p\/([1-9]\d{0,14})$/.exec(hash);
  if (p) return { page: 'post', id: BigInt(p[1]) };
  const u = /^#\/u\/(0x[0-9a-fA-F]{40})$/.exec(hash);
  if (u) return { page: 'person', address: u[1].toLowerCase() };
  return { page: 'feed' };
}
