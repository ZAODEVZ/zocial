// Likes that do not open the wallet each time. The rules are shared with the server: supabase/functions/zocial/likes.mjs
import { cfg, signText } from './base.js';
import { note } from './device.js';
import { allowText, DAYS, deviceOf, EVERYONE, likeText, newKey, offText, sign } from '../supabase/functions/zocial/likes.mjs';
export { EVERYONE };

const low = (a) => a.toLowerCase(), found = new Map(); // post number -> { n: [6 numbers], mine }
let up = false, last = 0;
/** 'ask' once for each new person, 'all' for never ask, 'base' for every like written on Base. */
export const mode = () => note('likes') || 'ask';
export const works = () => up;
export const mine = (id) => found.get(String(id))?.mine ?? 0;
export const extra = (id, i) => found.get(String(id))?.n[i] ?? 0;
export const forget = () => found.clear();

/** Reads the likes kept by our server. When it does not answer, the app works as before, with likes on Base. */
export async function load(ids, who) {
  if (!cfg.api || !ids.length) return;
  try {
    const r = await fetch(`${cfg.api}/likes?ids=${ids.join()}${who ? `&who=${low(who)}` : ''}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`likes ${r.status}`);
    const got = await r.json();
    for (const id of ids) got[id] ? found.set(String(id), got[id]) : found.delete(String(id));
    up = true;
  } catch (e) { console.warn(e); }
}
/** Shows a like at once. Gives back a way to undo that, for when the server says no. */
export function show(id, kind) {
  const k = String(id), was = found.get(k), n = [...(was?.n ?? [0, 0, 0, 0, 0, 0])];
  if (was?.mine) n[was.mine - 1]--;
  if (kind) n[kind - 1]++;
  found.set(k, { n, mine: kind });
  return () => { was ? found.set(k, was) : found.delete(k); };
}

// ---------- this device's own key, one per wallet. The browser keeps it and never gives it out, not even to this page. ----------
const store = (how, f) => new Promise((done, fail) => {
  const open = indexedDB.open('zocial-likes', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('keys');
  open.onerror = () => fail(open.error);
  open.onsuccess = () => { let t, r; try { t = open.result.transaction('keys', how); r = f(t.objectStore('keys')); } catch (e) { open.result.close(); return fail(e); } t.oncomplete = () => { open.result.close(); done(r.result); }; t.onerror = t.onabort = () => { open.result.close(); fail(t.error); }; };
});
const keyOf = (who) => store('readonly', (s) => s.get(who));
const list = () => { try { return JSON.parse(note('allowed')) || {}; } catch { return {}; } };
const remember = (who, l) => note('allowed', JSON.stringify({ ...list(), [who]: l }));

export function may(who, author) {
  const l = list()[low(who)] ?? [];
  return l.some((x) => x.until > Date.now() + 60_000 && (x.person === EVERYONE || x.person === low(author)));
}
async function send(what, body) {
  const r = await fetch(`${cfg.api}/${what}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  if (r.ok) return;
  throw Object.assign(new Error((await r.json().catch(() => null))?.error || 'That did not work right now. Try again in a moment.'), { status: r.status });
}
/** The one time the wallet is asked. person is an address, or EVERYONE. */
export async function approve(address, person) {
  const who = low(address);
  let key = await keyOf(who);
  if (!key) { key = await newKey(); await store('readwrite', (s) => s.put(key, who)); }
  const a = { who, person: person === EVERYONE ? person : low(person), until: Date.now() + DAYS * 864e5, device: await deviceOf(key) };
  await send('allow', { ...a, signature: await signText(allowText({ ...a, contract: cfg.address })) });
  remember(who, [...(list()[who] ?? []).filter((x) => x.person !== a.person && x.until > Date.now()), { person: a.person, until: a.until }]);
}
export async function like(address, id, kind) {
  const who = low(address), key = await keyOf(who);
  if (!key) { remember(who, []); throw new Error('This browser lost its approval. Tap the like again.'); }
  const l = { who, post: Number(id), kind, at: (last = Math.max(Date.now(), last + 1)) };
  try { await send('like', { ...l, device: await deviceOf(key), signature: await sign(key, likeText({ ...l, contract: cfg.address })) }); }
  catch (e) { if (e.status === 403) remember(who, []); throw e; } // ask again next time
}
/** Turns it off here and on the server. The key goes too, so an old approval can never be used again. */
export async function stop(address) {
  const who = low(address), key = await keyOf(who);
  if (key) {
    const o = { who, device: await deviceOf(key), at: Date.now() };
    await send('off', { ...o, signature: await sign(key, offText({ ...o, contract: cfg.address })) });
    await store('readwrite', (s) => s.delete(who));
  }
  remember(who, []);
}
