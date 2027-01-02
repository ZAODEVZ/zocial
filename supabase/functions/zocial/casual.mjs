// Casual mode (Zaal, 24 Dec 2026): free posts that are not on Base, can be deleted, and go only to the people you pick.
// The wallet signs one plain message per device. After that the device signs each thing it asks for with its own key, the same
// kind of key as in likes.mjs. The ZAO keeps these posts, so the ZAO could read them. The app says so where people write.
// Who may see a post is decided in the database (casual_feed), never in the app.
import { signedBy } from './likes.mjs';
import { storyAsks } from './stories.mjs';
export const DAYS = 90, FRESH = 5 * 60_000, MOST = 1000, PAGE = 20;
export const REASONS = ['illegal', 'private', 'hate', 'spam', 'stolen'];
export const SEEN_BY = ['everyone', 'friends', 'me', 'channel'];
const WALLET = /^0x[0-9a-f]{40}$/, DEVICE = /^[A-Za-z0-9_-]{87}$/, CHANNEL = /^[a-z0-9]{2,24}$/;
const isTime = (n) => Number.isSafeInteger(n) && n > 0, isId = (n) => Number.isSafeInteger(n) && n > 0;
export const isChannel = (c) => typeof c === 'string' && CHANNEL.test(c);

export const openText = ({ contract, who, device, until }) => `Zocial: casual mode on this device

This device may write and delete casual posts for my wallet, keep my friends list, and show me posts meant for me.
My wallet: ${who}
Until: ${new Date(until).toISOString().slice(0, 16).replace('T', ' ')} UTC

It cannot write on Base, pay or move anything. I can turn it off in Zocial.

Contract: ${contract.toLowerCase()}
Device: ${device}
Ends at: ${until}`;
/** What the device signs. The whole request is in it, in one fixed order, so no part can be changed on the way. */
export const askText = ({ contract, who, what, at, body }) => ['zocial-casual', contract.toLowerCase(), who, what, at, JSON.stringify(Object.keys(body).sort().map((k) => [k, body[k]]))].join('|');

const no = (status, error) => ({ status, body: { error } }), yes = (body = { ok: true }, status = 200) => ({ status, body });
const clean = (s) => s.replace(/\r\n?/g, '\n').replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069\u200B]/gu, (c) => (c === '\n' ? c : '')).replace(/\n{3,}/g, '\n\n').trim();

const asks = {
  ...storyAsks(clean),
  async write({ who, at, body }, deps) {
    if (typeof body.text !== 'string' || !SEEN_BY.includes(body.to)) return no(400, 'That post is not complete.');
    const text = clean(body.text), channel = body.to === 'channel' ? body.channel : null;
    if (!text) return no(400, 'Write something first.');
    if ([...text].length > MOST) return no(400, `That is too long. The most is ${MOST} characters.`);
    if (body.to === 'channel' && !isChannel(channel)) return no(400, 'A channel is 2 to 24 small letters or numbers.');
    const id = await deps.casualWrite({ who, text, to: body.to, channel, at });
    if (id === 'slow') return no(429, 'That is a lot of posts. Try again in a while.');
    return id ? yes({ id }, 201) : no(409, 'That one is already posted.');
  },
  async remove({ who, body }, deps) { return isId(body.id) ? ((await deps.casualRemove(who, body.id)) ? yes() : no(404, 'That post is not yours, or it is already gone.')) : no(400, 'Which post?'); },
  async friend({ who, at, body }, deps) {
    if (!WALLET.test(body.person) || body.person === who || typeof body.on !== 'boolean') return no(400, 'Who?');
    return (await deps.casualFriend(who, body.person, body.on, at)) === 'full' ? no(400, 'Your friends list is full.') : yes();
  },
  async friends({ who }, deps) { return yes({ friends: await deps.casualFriends(who) }); },
  async feed({ who, body }, deps) { return feed(body, who, deps); },
  async report({ who, body }, deps) { return told(body, who, deps); },
  async off({ who, device }, deps) { await deps.casualOff(who, device); return yes(); },
};
async function feed({ before = null, channel = null, author = null }, who, deps) {
  if ((before !== null && !isId(before)) || (channel !== null && !isChannel(channel)) || (author !== null && !WALLET.test(author))) return no(400, 'Which posts?');
  return yes({ posts: await deps.casualFeed({ who, before, channel, author, limit: PAGE }) });
}
async function told({ id, reason, story }, who, deps) {
  if (!isId(id) || !REASONS.includes(reason)) return no(400, 'Pick a reason.');
  if (story === true) return (await deps.storyReport(who, id, reason)) ? yes({ ok: true }, 201) : no(404, 'That story is gone.');
  return (await deps.casualReport(who, id, reason)) ? yes({ ok: true }, 201) : no(404, 'There is no such post.');
}
/** Anyone, with no wallet, about a post that is open to everyone. */
export const report = (a, deps) => told(a ?? {}, null, deps);
/** Anyone, with no wallet: only what is for everyone or in a channel. */
export const open = (q, deps) => feed({ before: q.get('before') ? Number(q.get('before')) : null, channel: q.get('channel'), author: q.get('author') }, null, deps);

/** The one time the wallet is asked. */
export async function start(a, deps) {
  const now = deps.now();
  if (!a || !WALLET.test(a.who) || !DEVICE.test(a.device) || !isTime(a.until) || !/^0x([0-9a-f]{2}){1,5000}$/i.test(a.signature)) return no(400, 'That approval is not complete.');
  if (a.until <= now || a.until > now + (DAYS + 1) * 864e5) return no(400, 'That approval has a wrong end date.');
  if (!(await deps.signed(a.who, openText({ ...a, contract: deps.contract }), a.signature))) return no(403, 'Your wallet did not sign that.');
  if (!(await deps.canLike(a.who))) return no(403, 'This wallet has not been used on Base yet.');
  return (await deps.casualOpen({ who: a.who, device: a.device, until: a.until, signature: a.signature })) ? yes({ ok: true }, 201) : no(410, 'Casual mode was turned off for this device.');
}
export async function ask(a, deps, tools) {
  const now = deps.now();
  if (!a || !WALLET.test(a.who) || !Object.hasOwn(asks, a.what) || !isTime(a.at) || !a.body || typeof a.body !== 'object' || Array.isArray(a.body)) return no(400, 'That is not complete.');
  if (Math.abs(now - a.at) > FRESH) return no(400, 'The clock on this device looks wrong.');
  if (!(await signedBy(a.device, askText({ ...a, contract: deps.contract }), a.signature))) return no(403, 'This device did not sign that.');
  if (!(await deps.casualMay(a.who, a.device, now))) return no(403, 'Approve casual mode in your wallet first.');
  return asks[a.what](a, deps, tools);
}
