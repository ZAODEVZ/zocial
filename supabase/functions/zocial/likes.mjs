// Likes that do not open the wallet each time (Zaal, 24 Dec 2026: "an auto approval for likes ... per person").
// The wallet signs one plain message per person: this device may like that person's posts, until a date. From then on the
// device signs each like with its own key. That key is made in the browser, cannot be copied out of it, and can only like.
// The app and the server both use this file, so they can never disagree about what was signed.
export const DAYS = 90, FRESH = 5 * 60_000, EVERYONE = 'everyone';
const WALLET = /^0x[0-9a-f]{40}$/, DEVICE = /^[A-Za-z0-9_-]{87}$/, SIGNED = /^[A-Za-z0-9_-]{86}$/;
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, HOW = { name: 'ECDSA', hash: 'SHA-256' }, utf8 = (s) => new TextEncoder().encode(s);
export const to64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const from64 = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export const newKey = () => crypto.subtle.generateKey(EC, false, ['sign', 'verify']);
export const deviceOf = async (key) => to64(await crypto.subtle.exportKey('raw', key.publicKey));
export const sign = async (key, text) => to64(await crypto.subtle.sign(HOW, key.privateKey, utf8(text)));
export async function signedBy(device, text, signature) {
  if (!DEVICE.test(device) || !SIGNED.test(signature)) return false;
  try { return await crypto.subtle.verify(HOW, await crypto.subtle.importKey('raw', from64(device), EC, false, ['verify']), from64(signature), utf8(text)); } catch { return false; }
}

export const allowText = ({ contract, who, person, until, device }) => `Zocial: like without asking each time

This device may like posts for my wallet.
Posts by: ${person}
My wallet: ${who}
Until: ${new Date(until).toISOString().slice(0, 16).replace('T', ' ')} UTC

It can only like. It cannot post, pay or move anything. I can turn it off in Zocial.

Contract: ${contract.toLowerCase()}
Device: ${device}
Ends at: ${until}`;
export const likeText = ({ contract, who, post, kind, at }) => ['zocial-like', contract.toLowerCase(), who, post, kind, at].join('|');
export const offText = ({ contract, who, device, at }) => ['zocial-off', contract.toLowerCase(), who, device, at].join('|');

const isTime = (n) => Number.isSafeInteger(n) && n > 0;
const isPost = (n) => Number.isSafeInteger(n) && n > 0 && n < 1e15;
const no = (status, error) => ({ status, body: { error } });

/**
 * deps: contract, now(), signed(who, text, signature) checks the wallet's own signature, canLike(who) is it a wallet in use,
 * authorOf(post) gives the writer or null, onBase(post, who) their reaction kept on Base (0 for none),
 * allow(row) gives false when that device was turned off, allowed(who, device) gives [{ person, until }],
 * like(row) gives 'ok', 'old' or 'slow', off(who, device), counts(posts, who) gives { post: { n: [6 numbers], mine } }.
 */
export async function allow(a, deps) {
  const now = deps.now();
  if (!a || !WALLET.test(a.who) || !(a.person === EVERYONE || WALLET.test(a.person)) || !DEVICE.test(a.device) || !isTime(a.until) || !/^0x([0-9a-f]{2}){1,5000}$/i.test(a.signature)) return no(400, 'That approval is not complete.');
  if (a.until <= now || a.until > now + (DAYS + 1) * 864e5) return no(400, 'That approval has a wrong end date.');
  if (!(await deps.signed(a.who, allowText({ ...a, contract: deps.contract }), a.signature))) return no(403, 'Your wallet did not sign that.');
  if (!(await deps.canLike(a.who))) return no(403, 'This wallet has not been used on Base yet.');
  if (!(await deps.allow({ who: a.who, person: a.person, device: a.device, until: a.until, signature: a.signature }))) return no(410, 'Likes were turned off for this device.');
  return { status: 201, body: { ok: true } };
}
export async function like(l, deps) {
  const now = deps.now();
  if (!l || !WALLET.test(l.who) || !isPost(l.post) || !Number.isInteger(l.kind) || l.kind < 0 || l.kind > 6 || !isTime(l.at)) return no(400, 'That like is not complete.');
  if (Math.abs(now - l.at) > FRESH) return no(400, 'The clock on this device looks wrong.');
  if (!(await signedBy(l.device, likeText({ ...l, contract: deps.contract }), l.signature))) return no(403, 'This device did not sign that.');
  const may = (await deps.allowed(l.who, l.device)).filter((x) => x.until > now).map((x) => x.person);
  if (!may.length) return no(403, 'Approve it in your wallet first.');
  const author = await deps.authorOf(l.post);
  if (!author) return no(404, 'There is no such post.');
  if (!may.includes(EVERYONE) && !may.includes(author.toLowerCase())) return no(403, 'Approve it in your wallet first.');
  if (l.kind && (await deps.onBase(l.post, l.who))) return no(409, 'Your like on this post is already on Base.'); // or it would count twice
  const done = await deps.like({ who: l.who, post: l.post, kind: l.kind, at: l.at, device: l.device, signature: l.signature });
  if (done === 'slow') return no(429, 'That is a lot of likes. Try again in a while.');
  if (done === 'old') return no(409, 'You already changed this one.');
  return { status: 201, body: { ok: true } };
}
export async function off(o, deps) {
  if (!o || !WALLET.test(o.who) || !DEVICE.test(o.device) || !isTime(o.at) || Math.abs(deps.now() - o.at) > FRESH) return no(400, 'That did not work.');
  if (!(await signedBy(o.device, offText({ ...o, contract: deps.contract }), o.signature))) return no(403, 'This device did not sign that.');
  await deps.off(o.who, o.device);
  return { status: 200, body: { ok: true } };
}
export async function counts(ids, who, deps) {
  const posts = [...new Set(String(ids ?? '').split(','))].map(Number);
  if (!posts.length || posts.length > 300 || !posts.every(isPost) || (who && !WALLET.test(who))) return no(400, 'Which posts?');
  return { status: 200, body: await deps.counts(posts, who || null) };
}
