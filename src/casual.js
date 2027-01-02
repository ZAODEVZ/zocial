// Casual mode: posts that are not on Base. The rules are shared with the server: supabase/functions/zocial/casual.mjs
// This file has no screens in it. It only asks the server, with this device's own key, once the wallet has said yes.
import { cfg, signText } from './base.js';
import { note } from './device.js';
import { askText, DAYS, isChannel, MOST, openText, SEEN_BY } from '../supabase/functions/zocial/casual.mjs';
import { deviceOf, newKey, sign } from '../supabase/functions/zocial/likes.mjs';
export { isChannel, MOST, SEEN_BY };
const low = (a) => a.toLowerCase();

// This device's key, one per wallet. The browser keeps it and never gives it out, not even to this page.
const store = (how, f) => new Promise((done, fail) => {
  const open = indexedDB.open('zocial-casual', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('keys');
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    let t, r; try { t = open.result.transaction('keys', how); r = f(t.objectStore('keys')); } catch (e) { open.result.close(); return fail(e); }
    t.oncomplete = () => { open.result.close(); done(r.result); }; t.onerror = t.onabort = () => { open.result.close(); fail(t.error); };
  };
});
const keyOf = (who) => store('readonly', (s) => s.get(who));
const until = () => { try { return JSON.parse(note('casual')) || {}; } catch { return {}; } };
const remember = (who, t) => { const all = until(); if (t) all[who] = t; else delete all[who]; note('casual', JSON.stringify(all)); };

/** 'casual', 'snap', 'far', 'bsky' or 'base': which side of the app is showing. */
export const mode = () => (['casual', 'snap', 'far', 'bsky'].includes(note('mode')) ? note('mode') : 'base');
export const setMode = (m) => note('mode', m);
/** Has this wallet said yes on this device, and is that still good? */
export const ready = (address) => Boolean(address) && (until()[low(address)] ?? 0) > Date.now() + 60_000;

async function send(path, body) {
  const r = await fetch(`${cfg.api}/${path}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }), got = await r.json().catch(() => null);
  if (r.ok) return got;
  throw Object.assign(new Error(got?.error || 'That did not work right now. Try again in a moment.'), { status: r.status });
}
/** The one time the wallet is asked, for 90 days. */
export async function start(address) {
  const who = low(address);
  const make = async () => { const k = await newKey(); await store('readwrite', (s) => s.put(k, who)); return k; };
  let key = (await keyOf(who)) ?? (await make()), a;
  const open = async () => { a = { who, device: await deviceOf(key), until: Date.now() + DAYS * 864e5 }; await send('casual-open', { ...a, signature: await signText(openText({ ...a, contract: cfg.address })) }); };
  // The server never takes back a key that was turned off. If this one was, and the answer got lost, a new key asks once more.
  try { await open(); } catch (e) { if (e.status !== 410) throw e; key = await make(); await open(); }
  remember(who, a.until);
}
let last = 0;
async function ask(address, what, body = {}) {
  const who = low(address), key = await keyOf(who);
  if (!key) { remember(who, 0); throw new Error('This browser lost its approval. Turn casual mode on again.'); }
  const a = { who, what, at: (last = Math.max(Date.now(), last + 1)), body, device: await deviceOf(key) };
  try { return await send(what === 'story' ? 'casual-story' : 'casual', { ...a, signature: await sign(key, askText({ ...a, contract: cfg.address })) }); }
  catch (e) { if (e.status === 403) remember(who, 0); throw e; }
}
/** to: 'everyone', 'friends', 'me', or 'channel' with its name. Gives the new post's number. */
export const write = async (address, text, to, channel) => (await ask(address, 'write', { text, to, ...(to === 'channel' && { channel }) })).id;
export const remove = (address, id) => ask(address, 'remove', { id });
export const friend = (address, person, on) => ask(address, 'friend', { person: low(person), on });
export const friends = async (address) => (await ask(address, 'friends')).friends;
// ---------- stories, see stories-ui.js ----------
const coded = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32_768) s += String.fromCharCode(...b.subarray(i, i + 32_768)); return btoa(s); };
export const story = async (address, { text, to, blob }) => (await ask(address, 'story', { text, to, ...(blob && { photo: await coded(blob) }) })).id;
/** Everything this person may see now. With no approval: what is for everyone. */
export async function stories(address) {
  if (ready(address)) return (await ask(address, 'stories')).stories;
  const r = await fetch(`${cfg.api}/stories`, { signal: AbortSignal.timeout(12_000) }); if (!r.ok) throw new Error('Stories did not load.');
  return (await r.json()).stories;
}
/** Counts a look. heart: true or false changes the heart too. */
export const look = (address, id, heart) => ask(address, 'look', { id, ...(heart !== undefined && { heart }) });
export const viewers = async (address, id) => (await ask(address, 'viewers', { id })).viewers;
export const unstory = (address, id) => ask(address, 'unstory', { id });
export const reportStory = (address, id, reason) => (ready(address) ? ask(address, 'report', { id, reason, story: true }) : send('casual-report', { id, reason, story: true }));
/** Newest first, 20 at a time. Pass before: the last number you have, for the next ones. With no approval it gives what is open to everyone. */
export async function feed(address, { before, channel, author } = {}) {
  const want = { ...(before && { before }), ...(channel && { channel }), ...(author && { author: low(author) }) };
  if (ready(address)) return (await ask(address, 'feed', want)).posts;
  const r = await fetch(`${cfg.api}/casual?${new URLSearchParams(want)}`, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error('Casual posts did not load. Try again in a moment.');
  return (await r.json()).posts;
}
/** Tells The ZAO about a post. With casual on, this device signs it, so a friends post can be reported by a friend. Nothing keeps who sent it. */
export const report = (address, id, reason) => (ready(address) ? ask(address, 'report', { id, reason }) : send('casual-report', { id, reason }));
/** Turns it off here and on the server. Posts stay until they are deleted. */
export async function stop(address) {
  const who = low(address);
  if (await keyOf(who)) { try { await ask(address, 'off'); } catch (e) { if (e.status !== 403) throw e; } /* 403: it is off there already */ await store('readwrite', (s) => s.delete(who)); }
  remember(who, 0);
}
