// Practice site: Zocial on this PC with a pretend chain and a pretend wallet. No money, no internet, wiped on close.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { keccak256, toHex } from 'viem';
import { fingerprint, handle } from '../supabase/functions/zocial/core.mjs';
import { namesFrom } from '../supabase/functions/zocial/profile.mjs';
import { makeChain } from './chain.mjs';
import { makeNode } from './snapnode.mjs';
import { makeBsky } from './bskynode.mjs';
import { encodeDeployData, encodeFunctionData } from 'viem';
import { compile } from '../contract/tips/build.mjs';
import { HEARTHS } from '../src/hearths.js';
import { evenly, USDC } from '../src/tips.js';

const PORT = Number(process.env.PORT || 3420), ROOT = path.resolve(import.meta.dirname, '../public');
const YOU = '0x' + 'a1'.repeat(20), pal = (n) => '0x' + keccak256(toHex('practice person ' + n)).slice(2, 42);
// Three practice songs, made here: a kick, a bass line and a hat, so there is something to dance to with no internet.
const played = [], tones = new Map();
const beatOf = (n) => { if (!tones.has(n)) { const R = 11025, S = 75, b = Buffer.alloc(44 + R * S, 128), bpm = 96 + n * 12, bass = [55, 65.4, 49, 73.4]; b.write('RIFF', 0); b.writeUInt32LE(36 + R * S, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(R, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(R * S, 40);
  for (let i = 0; i < R * S; i++) { const t = i / R, q = (t * bpm / 60) % 1, h = (t * bpm / 30 + .5) % 1, f = bass[(Math.floor(t * bpm / 120) + n) % 4]; b[44 + i] = 128 + 100 * Math.max(-1, Math.min(1, Math.sin(2 * Math.PI * 50 * q ** .6) * Math.exp(-q * 7) * .7 + Math.sin(2 * Math.PI * f * 2 * t) * .25 + (Math.sin(i * 12.9898 * i) * Math.exp(-h * 22)) * .2 + Math.sin(2 * Math.PI * f * 8 * t) * .1 * (1 - q))); } tones.set(n, b); } return tones.get(n); };
const practiceSongs = (host) => [['Back Room', 'Practice One', 900], ['Rain On The Desk', 'Practice Two', 400], ['A Rather Long Name For A Song', 'Practice Two', 120]].map(([title, artist, plays], i) => ({ id: String(i + 1), title, artist, plays, artist_slug: artist.toLowerCase().replace(' ', '-'), song_slug: title.toLowerCase().replaceAll(' ', '-'), audio_url: `http://${host}/songs/${i + 1}.wav`, artwork: `http://${host}/icon-192.png` }));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const chain = await makeChain();
const receipts = new Map();
// Tips: the real contract, pretend dollars at the real address, and something at each treasury so the contract takes it.
const tipArt = JSON.parse(fs.readFileSync(new URL('../contract/tips/TipSplit.json', import.meta.url), 'utf8')), usd = compile('TestDollar');
await chain.place(USDC, usd.bytecode); for (const h of HEARTHS) await chain.place(h.to, usd.bytecode);
const tipsAt = await chain.place(null, encodeDeployData({ ...tipArt, args: [USDC] })), onChain = async (from, to, abi, functionName, args) => { const r = await chain.raw(from, encodeFunctionData({ abi, functionName, args }), undefined, false, to); if (!r.ok) throw new Error(functionName + ' failed'); };
await onChain(YOU, USDC, usd.abi, 'mint', [YOU, 25_000_000n]);
const splitFor = (who, l) => onChain(who, tipsAt, tipArt.abi, 'setSplit', [l.map((h, i) => ({ to: h.to, share: evenly(l.length)[i] }))]);
await splitFor(pal(9), HEARTHS); await splitFor(pal(6), HEARTHS.slice(0, 3)); await splitFor('0x7234c36a71ec237c2ae7698e8916e0735001e9af', HEARTHS); // Zaal's own wallet, to see a real face in practice
const node = makeNode({ you: YOU, now: Math.floor(Date.now() / 1000) }), farNode = makeNode({ you: YOU, now: Math.floor(Date.now() / 1000), far: true }), sky = makeBsky({ now: Math.floor(Date.now() / 1000) });
let height = 100, sayNo = false, odd = ''; // odd: a wallet whose answer gets lost, after sending ('sent') or before ('lost')

const now = Math.floor(Date.now() / 1000);
// The same rules as the real server, with the photos kept in memory.
const NONE = '0x' + '0'.repeat(64), photos = new Map(), reports = [], signedWords = new Set(), allowed = [], likes = new Map();
const casualDevices = new Map(), casualFriends = new Set([pal(2) + YOU]), minutes = (n) => now - n * 60;
let casualLast = 5, storyLast = 5;
const fresh = (s) => s.at > Date.now() / 1000 - 86_400, mayStory = (s, who) => fresh(s) && (s.to === 'everyone' || s.who === who || casualFriends.has(s.who + who)), pic = (f) => fs.readFileSync(new URL('../practice/' + f, import.meta.url));
const stories = [[1, 3, 'Load in. Nobody here yet.', 'everyone', 'tall.jpg', 300], [2, 3, 'Doors at eight.', 'everyone', null, 240], [3, 7, '', 'everyone', 'wide.jpg', 130], [4, 2, 'Friends only. Testing the new chorus tonight.', 'friends', 'square.jpg', 45], [5, 8, 'Forty people sang the hook back to me before I got to it. I had to stop playing for a second.', 'everyone', null, 15]]
  .map(([id, n, text, to, f, ago]) => ({ id, who: pal(n), text, to, at: minutes(ago), bytes: f && pic(f), looks: new Map() }));
const casual = [[5, 3, 'Anyone else still up?', 'everyone', null, 4], [4, 2, 'Rough mix, friends only. Tell me the truth.', 'friends', null, 22], [3, 7, 'New drum pack goes up tonight.', 'channel', 'beats', 50], [2, 8, 'Only I should see this one.', 'me', null, 70], [1, 5, 'Trying casual mode. I can delete this later.', 'everyone', null, 95]]
  .map(([id, who, text, to, channel, ago]) => ({ id, who: pal(who), text, to, channel, at: minutes(ago), sent: id }));
const cover = 'https://practice.invalid/cover.jpg', songs = [{ songs: [['Back Room', 'Practice One', 40], ['A Rather Long Name For A Song', 'Practice Two', 1200]].map(([title, artist, plays], i) => ({ title, artist, plays, artwork: cover, embedUrl: `https://www.songchainn.com/embed/practice/song-${i}`, audioUrl: 'https://practice.invalid/song.mp3' })) }];
const library = [{ n: 1, topic: 'fractals', title: '1 - What a practice fractal is', goal: 'A practice answer: small groups talk, then rank who helped most.', path: 'research/fractals/1-practice/', text: '' }];
const battles = [{ url: 'https://wavewarz.info/battles/1', live: false, winnerSide: 'artist2', createdAt: new Date(Date.now() - 36e5).toISOString(), factors: { pollVotesArtist1: 1, pollVotesArtist2: 4 }, artist1: { name: 'Back Room', artistName: 'Practice One', albumArtUrl: cover, volumeSol: 0.5 }, artist2: { name: 'Front Room', artistName: 'Practice Two', albumArtUrl: cover, volumeSol: 0.4 } }];
const profiles = new Map(), loose = new Set(), seenAs = (who) => { const v = profiles.get(who)?.values; return v ? { ...v, face: photos.get(v.face) ? v.face : '', cover: photos.get(v.cover) ? v.cover : '' } : null; };
profiles.set(pal(8), { n: 1, values: { name: 'Night Desk', bio: 'Sound for small rooms. Doors at eight, home by two.', place: 'Livingstone', links: ['https://thezao.com/'], song: 'https://audius.co/practice/back-room-take-nine', pin: 10, face: '', cover: '' } });
let profilesDown = false;
const deps = {
  photoOf: async (post) => { if (BigInt(post) > (await chain.call(YOU, 'count')).value) return null; const { photo } = (await chain.call(YOU, 'get', [BigInt(post)])).value; return photo === NONE ? '' : photo; },
  find: async (hash) => (photos.has(hash) ? { down: photos.get(hash) === null, loose: loose.has(hash) } : null),
  save: async (hash, bytes) => { photos.set(hash, bytes); loose.delete(hash); },
  // Profiles, with the same rules as profile_save and profiles_of in the database.
  namesOf: namesFrom(process.env.PROTECTED_NAMES),
  profileOf: async (who) => ({ n: profiles.get(who)?.n ?? 0, hidden: false, profile: seenAs(who) }), profiles: async (l) => Object.fromEntries(l.map((w) => [w, seenAs(w)]).filter(([, p]) => p)),
  profileFind: async (w) => Object.fromEntries([...profiles].filter(([, p]) => p.values?.name.toLowerCase().includes(w.toLowerCase())).map(([k]) => [k, seenAs(k)])),
  profileSave: async (p) => { const had = profiles.get(p.who); if (had?.n === p.n && had.signature === p.signature) return 'ok'; if (p.n !== (had?.n ?? 0) + 1) return 'old'; profiles.set(p.who, p); return 'ok'; },
  profileReport: async (who, reason) => { if (!seenAs(who)) return false; reports.push({ profile: who, reason }); return true; },
  profilePicture: async (hash, bytes) => { if (!photos.has(hash)) loose.add(hash); photos.set(hash, bytes); },
  profileTidy: async (l) => { for (const h of l) if (loose.has(h) && photos.get(h) && ![...profiles.values()].some((p) => p.values?.face === h || p.values?.cover === h)) { photos.delete(h); loose.delete(h); } },
  report: async (post, reason) => { reports.push({ post, reason }); },
  hidden: async () => ({ posts: [], people: [] }),
  contract: chain.address, now: () => Date.now(), canLike: async () => true,
  signed: async (who, words, signature) => who === YOU && signedWords.has(words) && signature === keccak256(toHex(words)),
  authorOf: async (post) => (BigInt(post) > (await chain.call(YOU, 'count')).value ? null : (await chain.call(YOU, 'get', [BigInt(post)])).value.author),
  onBase: async (post, who) => Number((await chain.call(YOU, 'reactionOf', [BigInt(post), who])).value),
  allow: async (a) => { if (allowed.some((x) => x.device === a.device && x.off)) return false; allowed.push(a); return true; },
  allowed: async (who, device) => allowed.filter((x) => x.who === who && x.device === device && !x.off),
  off: async (who, device) => { for (const x of allowed) if (x.who === who && x.device === device) x.off = true; },
  like: async (l) => { const k = l.post + l.who; if (likes.get(k)?.at >= l.at) return 'old'; likes.set(k, l); return 'ok'; },
  // Practice has no internet, so every brought-in post says the same thing. ZOCIAL_REAL=1 asks the real apps.
  look: async (url) => (process.env.ZOCIAL_REAL ? fetch(url, { signal: AbortSignal.timeout(20_000) }).then((r) => (r.status === 404 ? null : r.json())) : url.includes('/zao-research-library/') ? library : url.includes('/api/listen') ? { ok: true, data: songs } : url.includes('wavewarz.info') ? { battles } : url.includes('resolveHandle') ? { did: 'did:plc:practice' } : url.includes('getPosts') ? { posts: [{ author: { handle: 'someone.bsky.social', displayName: 'Someone' }, record: { text: 'A practice post from another app.' } }] } : { author_name: 'Someone', title: 'A practice post from another app.', html: '<blockquote><p>A practice post from another app.</p></blockquote>' }),
  // Casual mode, with the same rules about who sees what as casual_feed in the database.
  casualOpen: async (a) => { casualDevices.set(a.who + a.device, a.until); return true; }, casualMay: async (who, d, at) => (casualDevices.get(who + d) ?? 0) > at, casualOff: async (who, d) => { casualDevices.delete(who + d); },
  casualWrite: async (p) => { if (casual.some((x) => x.who === p.who && x.sent === p.at)) return 0; casual.unshift({ id: ++casualLast, who: p.who, text: p.text, to: p.to, channel: p.channel, at: Math.floor(Date.now() / 1000), sent: p.at }); return casualLast; },
  casualRemove: async (who, id) => { const i = casual.findIndex((x) => x.id === id && x.who === who); if (i >= 0) casual.splice(i, 1); return i >= 0; },
  casualReport: async (who, id, reason) => { const p = casual.find((x) => x.id === id && (['everyone', 'channel'].includes(x.to) || (x.to === 'friends' && casualFriends.has(x.who + who)))); if (p) reports.push({ casual: id, reason }); return Boolean(p); },
  // Stories, with the same rules as casual_story_open. The pictures are kept in memory.
  storyWrite: async ({ who, text, to, at, bytes }) => { if (stories.some((s) => s.who === who && s.sent === at)) return 0; if (stories.filter((s) => s.who === who && fresh(s)).length >= 20) return 'full'; stories.push({ id: ++storyLast, who, text, to, sent: at, at: Math.floor(Date.now() / 1000), bytes, looks: new Map() }); return storyLast; },
  storyList: async (who) => stories.filter((s) => mayStory(s, who)).map((s) => ({ id: s.id, who: s.who, text: s.text, to: s.to, at: s.at, seen: s.looks.has(who), heart: s.looks.get(who) ?? false, pictured: Boolean(s.bytes), photo: s.bytes ? `/story/${s.id}.jpg` : null, ...(s.who === who && { views: s.looks.size, hearts: [...s.looks.values()].filter(Boolean).length }) })),
  storyLook: async (who, id, heart) => { const s = stories.find((x) => x.id === id && x.who !== who && mayStory(x, who)); if (s) s.looks.set(who, heart ?? s.looks.get(who) ?? false); return Boolean(s); },
  storyViewers: async (who, id) => [...(stories.find((s) => s.id === id && s.who === who)?.looks ?? [])].map(([w, heart]) => ({ who: w, heart })),
  storyRemove: async (who, id) => { const i = stories.findIndex((s) => s.id === id && s.who === who); if (i >= 0) stories.splice(i, 1); return i >= 0; },
  storyReport: async (who, id, reason) => { const s = stories.find((x) => x.id === id && mayStory(x, who)); if (s) reports.push({ story: id, reason }); return Boolean(s); },
  casualFriend: async (who, f, on) => { on ? casualFriends.add(who + f) : casualFriends.delete(who + f); return 'ok'; }, casualFriends: async (who) => [...casualFriends].filter((x) => x.startsWith(who)).map((x) => x.slice(42)),
  casualFeed: async ({ who, before, channel, author, limit }) => casual.filter((p) => (!before || p.id < before) && (!author || p.who === author) && (p.channel === channel || (!channel && (!p.channel || author || p.who === who)))
    && (['everyone', 'channel'].includes(p.to) || p.who === who || (p.to === 'friends' && casualFriends.has(p.who + who)))).slice(0, limit).map(({ sent, ...p }) => p),
  counts: async (posts, who) => { const all = {}; for (const l of likes.values()) if (l.kind && posts.includes(l.post)) { const c = (all[l.post] ??= { n: [0, 0, 0, 0, 0, 0], mine: 0 }); c.n[l.kind - 1]++; if (l.who === who) c.mine = l.kind; } return all; },
};
// ZOCIAL_SONGS=https://www.songchainn.com uses the real songs, and what is heard there counts. HOST=0.0.0.0 lets a phone on the same Wi-Fi in.
const realDrops = [
  [4, 'Windows down, no phone, nobody to call. This one drives itself. https://www.songchainn.com/santana/nyash#t=30', 0n, 4, 'wide.jpg'], [7, 'Dance first. Think later. https://www.songchainn.com/denajah/dance#t=40', 0n, 3],
  [5, 'Some songs find you at the right time. https://www.songchainn.com/sanchy/midnight#t=45', 0n, 2, 'square.jpg'], [2, 'I wrote this at four in the morning and it still wakes me up. https://www.songchainn.com/7roo7h/the-wirecable#t=35', 0n, 1]];
const picture = async (name) => { const bytes = fs.readFileSync(new URL('../practice/' + name, import.meta.url)); const hash = await fingerprint(bytes); photos.set(hash, bytes); return '0x' + hash; };
// [person, words, answers, minutes ago, photo]
const samples = [
  [1, 'This is practice. Write anything, nothing here goes on Base.', 0n, 3000],
  [2, 'First song I finished this year. I nearly deleted it.', 0n, 1500],
  [3, 'Who is awake?', 0n, 900],
  [4, 'Always.', 3n, 890],
  [5, 'Two mixes of the same song. One is loud, one breathes. Which would you keep?', 0n, 300],
  [6, 'Play them both in the car first. If the words get lost, that mix is not finished.', 5n, 240],
  [2, 'Loud one for the club, the other for the album. Do both.', 5n, 200],
  [7, 'Borrowed desk, one night only.', 0n, 95, 'square.jpg'],
  [3, 'On repeat since Sunday. https://audius.co/practice/back-room-take-nine', 0n, 60],
  [8, 'Found the hum. It was the third fader the whole time.', 0n, 24, 'wide.jpg'],
  [6, 'The quiet one. It has room in it.', 5n, 12],
  [9, 'Soundcheck done.\nDoors at eight.', 0n, 3],
  ...(process.env.ZOCIAL_SONGS ? realDrops : process.env.ZOCIAL_DROPS ? [[4, 'Windows down, no phone, nobody to call. This one drives itself. Back Room by Practice One https://www.songchainn.com/practice-one/back-room#t=8', 0n, 2, 'wide.jpg'], [7, 'I wrote this at four in the morning and it still wakes me up. Rain On The Desk by Practice Two https://www.songchainn.com/practice-two/rain-on-the-desk#t=5', 0n, 1]] : []),
];
// ZOCIAL_REAL=feed starts with no practice posts, so only the real public feed shows.
const bare = process.env.ZOCIAL_REAL === 'feed';
for (const [who, words, to, age, file] of bare ? [] : samples) await chain.call(pal(who), 'post', [words, to, file ? await picture(file) : NONE], now - age * 60);
for (const [who, id, kind] of bare ? [] : [[1, 12, 1], [2, 12, 1], [3, 12, 1], [4, 12, 2], [5, 10, 4], [6, 10, 4], [7, 10, 6], [1, 9, 6], [2, 8, 1], [3, 5, 1], [4, 5, 2], [8, 5, 1], [9, 3, 4]]) await chain.call(pal(who), 'react', [BigInt(id), BigInt(kind)]);

const methods = {
  eth_chainId: () => '0x7a69',
  eth_blockNumber: () => toHex(height),
  eth_accounts: () => [YOU],
  eth_requestAccounts: () => [YOU],
  personal_sign: ([words]) => { const w = Buffer.from(words.slice(2), 'hex').toString('utf8'); signedWords.add(w); return keccak256(toHex(w)); },
  eth_signTypedData_v4: ([who, form]) => { const f = JSON.parse(form); if (who.toLowerCase() !== YOU || !['SignedKeyRequest', 'KeyAdd'].includes(f.primaryType)) throw new Error('not for signing in practice'); if (sayNo) { sayNo = false; throw Object.assign(new Error('User rejected'), { code: 4001 }); } return '0x' + '5a'.repeat(65); },
  eth_getBalance: () => '0xde0b6b3a7640000',
  eth_getTransactionByHash: () => null,
  eth_getTransactionReceipt: ([hash]) => receipts.get(hash) ?? null,
  eth_call: async ([tx]) => { const r = await chain.raw(YOU, tx.data, undefined, true, tx.to); if (!r.ok) throw Object.assign(new Error('execution reverted'), { code: 3, data: r.data }); return r.data; },
  eth_sendTransaction: async ([tx]) => {
    if (tx.from.toLowerCase() !== YOU || ![chain.address, tipsAt, USDC.toLowerCase()].includes(tx.to.toLowerCase())) throw new Error('practice only talks to Zocial and its tips');
    if (sayNo) { sayNo = false; throw Object.assign(new Error('User rejected'), { code: 4001 }); }
    const drop = tx.to.toLowerCase() === tipsAt && odd; if (drop) odd = ''; if (drop === 'lost') throw new Error('Connection lost');
    const r = await chain.raw(YOU, tx.data, undefined, false, tx.to); if (drop) throw new Error('Connection lost');
    const hash = keccak256(toHex(`practice ${++height}`)), n = toHex(height);
    receipts.set(hash, { transactionHash: hash, blockHash: hash, blockNumber: n, transactionIndex: '0x0', from: YOU, to: tx.to, contractAddress: null, cumulativeGasUsed: toHex(r.gas), gasUsed: toHex(r.gas), effectiveGasPrice: '0x0', logsBloom: '0x', type: '0x2', status: r.ok ? '0x1' : '0x0', logs: r.logs.map((l, i) => ({ ...l, blockHash: hash, blockNumber: n, transactionHash: hash, transactionIndex: '0x0', logIndex: toHex(i), removed: false })) });
    return hash;
  },
};
const answer = async ({ id = null, method, params = [] }) => {
  try { if (!Object.hasOwn(methods, method)) throw Object.assign(new Error('not available in practice: ' + method), { code: -32601 }); return { jsonrpc: '2.0', id, result: await methods[method](params) }; }
  catch (e) { return { jsonrpc: '2.0', id, error: { code: e.code ?? -32000, message: e.message, data: e.data } }; }
};
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const reply = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(body); };
  if (url.pathname === '/rpc' && req.method === 'POST') {
    let body = ''; for await (const c of req) { body += c; if (body.length > 1e6) return reply(413, 'text/plain', 'too big'); }
    try { const q = JSON.parse(body); return reply(200, TYPES['.json'], JSON.stringify(Array.isArray(q) ? await Promise.all(q.map(answer)) : await answer(q))); } catch { return reply(400, 'text/plain', 'bad request'); }
  }
  if (url.pathname === '/config.json') return reply(200, TYPES['.json'], JSON.stringify({ chainId: 31337, address: chain.address, tips: tipsAt, api: `http://${req.headers.host}/api`, photos: `http://${req.headers.host}/photos`, songs: process.env.ZOCIAL_SONGS || `http://${req.headers.host}/songs`, real: Boolean(process.env.ZOCIAL_REAL), ...(!process.env.ZOCIAL_REAL && { snap: `http://${req.headers.host}/snapnode`, far: `http://${req.headers.host}/farnode`, bsky: `http://${req.headers.host}/bskynode` }) }));
  if (url.pathname === '/songs/feed.json') return reply(200, TYPES['.json'], JSON.stringify({ songs: practiceSongs(req.headers.host) }));
  if (url.pathname === '/songs/feed/play' && req.method === 'POST') { let b = ''; for await (const c of req) b += c; played.push(JSON.parse(b)); return reply(200, TYPES['.json'], '{"ok":true}'); }
  if (url.pathname === '/practice/played') return reply(200, TYPES['.json'], JSON.stringify(played));
  const tone = /^\/songs\/(\d)\.wav$/.exec(url.pathname);
  if (tone) { const all = beatOf(Number(tone[1])), m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), a = m ? Number(m[1]) : 0, b = m?.[2] ? Math.min(Number(m[2]), all.length - 1) : all.length - 1; res.writeHead(m ? 206 : 200, { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(m && { 'content-range': `bytes ${a}-${b}/${all.length}` }) }); return res.end(all.subarray(a, b + 1)); }
  if (url.pathname === '/practice/bsky') { sky.set(url.searchParams.get('how')); return reply(200, TYPES['.json'], '{}'); }
  if (url.pathname.startsWith('/bskynode/')) { const [code, body] = sky.handle(url.pathname, url.searchParams); return reply(code, TYPES['.json'], JSON.stringify(body)); }
  if (url.pathname.startsWith('/snapnode/')) { const parts = []; for await (const c of req) parts.push(c); const [code, body] = await node.handle(req.method, url.pathname.slice(9), url.searchParams, Buffer.concat(parts)); return reply(code, TYPES['.json'], JSON.stringify(body)); }
  if (url.pathname.startsWith('/farnode/')) { const [code, body] = await farNode.handle(req.method, url.pathname.slice(8), url.searchParams, Buffer.alloc(0)); return reply(code, TYPES['.json'], JSON.stringify(body)); }
  if (url.pathname === '/practice/profiles') { profilesDown = url.searchParams.get('how') === 'down'; return reply(200, TYPES['.json'], '{}'); }
  if (profilesDown && url.pathname.startsWith('/api/profile')) return reply(503, TYPES['.json'], '{"error":"Practice: the server is down."}');
  if (url.pathname.startsWith('/api/')) {
    const r = await handle(new Request(url.href, { method: req.method, headers: { 'content-type': 'application/octet-stream' }, body: req.method === 'POST' ? req : undefined, duplex: 'half' }), deps);
    res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(await r.text());
  }
  const sp = /^\/story\/(\d+)\.jpg$/.exec(url.pathname), st = sp && stories.find((s) => s.id === Number(sp[1]) && s.bytes); if (sp) return st ? reply(200, 'image/jpeg', st.bytes) : reply(404, 'text/plain', 'not found');
  const p = /^\/photos\/([0-9a-f]{64})\.jpg$/.exec(url.pathname);
  if (p) return photos.get(p[1]) ? reply(200, 'image/jpeg', photos.get(p[1])) : reply(404, 'text/plain', 'not found');
  if (url.pathname === '/practice/takedown' && process.env.ZOCIAL_TEST) { photos.set(url.searchParams.get('hash'), null); return reply(200, 'text/plain', 'ok'); }
  if (url.pathname === '/practice/answer' && process.env.ZOCIAL_TEST) { await chain.call(pal(5), 'post', ['Heard you', BigInt(url.searchParams.get('to')), NONE], now); return reply(200, 'text/plain', 'ok'); }
  if (url.pathname === '/practice/reports' && process.env.ZOCIAL_TEST) return reply(200, TYPES['.json'], JSON.stringify(reports));
  if (url.pathname === '/practice/snap' && process.env.ZOCIAL_TEST) { if (url.searchParams.get('how')) node.set(url.searchParams.get('how')); return reply(200, TYPES['.json'], JSON.stringify(node.seen())); }
  if (url.pathname === '/practice/far' && process.env.ZOCIAL_TEST) { farNode.set(url.searchParams.get('how')); return reply(200, 'text/plain', 'ok'); }
  if (url.pathname === '/practice/no' && process.env.ZOCIAL_TEST) { sayNo = true; return reply(200, 'text/plain', 'ok'); }
  if (url.pathname === '/practice/odd' && process.env.ZOCIAL_TEST) { odd = url.searchParams.get('how'); return reply(200, 'text/plain', 'ok'); }
  if (url.pathname === '/practice/split' && process.env.ZOCIAL_TEST) { await splitFor(pal(Number(url.searchParams.get('who') ?? 9)), HEARTHS.slice(0, 2)); return reply(200, 'text/plain', 'ok'); }
  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!/^(fonts\/|hearths\/|apps\/)?[a-z0-9-]+(\.[a-z0-9]+)+$/i.test(name) || !fs.existsSync(path.join(ROOT, name))) return reply(404, 'text/plain', 'not found');
  reply(200, TYPES[path.extname(name)] ?? 'text/plain', fs.readFileSync(path.join(ROOT, name)));
}).listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Practice Zocial: http://127.0.0.1:${PORT}`));
