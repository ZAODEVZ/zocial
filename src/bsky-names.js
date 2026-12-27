// What a topic, a person and a post on Bluesky are called. No other file is needed here, so the page addresses in text.js can use it.
export const DID = 'did:(?:plc:[a-z0-9]{24}|web:[a-z0-9.-]{3,100})', KEY = new RegExp(`^(${DID})/([A-Za-z0-9._~-]{1,64})$`);
export const NAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const PERSON = new RegExp(`^${DID}$`);
export const isTopic = (t) => typeof t === 'string' && /^[a-z0-9_]{1,40}$/.test(t);
export const isWho = (w) => typeof w === 'string' && (NAME.test(w) || PERSON.test(w));
export const isKey = (k) => typeof k === 'string' && KEY.test(k);
/** What somebody typed, as a topic or a person: { topic }, { who } or null. A name with no dot is one of Bluesky's own. */
export function typed(v) {
  const s = String(v).trim().toLowerCase();
  if (s.startsWith('@') || s.includes('.')) { const n = s.replace(/^@/, ''), who = n.includes('.') ? n : `${n}.bsky.social`; return isWho(who) ? { who } : null; }
  const topic = s.replace(/^#/, ''); return isTopic(topic) ? { topic } : null;
}
