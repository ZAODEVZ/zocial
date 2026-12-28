// A pretend Hypersnap node for the practice site. Nothing leaves this computer. It checks every message the way a real node
// does: the hash, the signature, and that the key was let in and may do this. So a mistake in the app shows here first.
import { blake3 } from '@noble/hashes/blake3.js';
const EPOCH = 1609459200, hex = (b) => Buffer.from(b).toString('hex'), str = (b) => Buffer.from(b).toString('utf8');
function fields(b) {
  const out = []; let i = 0; const int = () => { let n = 0n, s = 0n, x; do { x = b[i++]; if (x === undefined) throw new Error('cut short'); n |= BigInt(x & 127) << s; s += 7n; } while (x & 128); return Number(n); };
  while (i < b.length) { const t = int(); if ((t & 7) === 0) out.push([t >> 3, int()]); else if ((t & 7) === 2) { const l = int(); if (i + l > b.length) throw new Error('cut short'); out.push([t >> 3, b.slice(i, i += l)]); } else throw new Error('bad field'); } return out;
}
const first = (f, n) => f.find(([k]) => k === n)?.[1], ints = (b) => { const out = []; let n = 0, s = 1; for (const x of b ?? []) { n += (x & 127) * s; s *= 128; if (!(x & 128)) { out.push(n); n = 0; s = 1; } } return out; };
const place = (b) => { const f = fields(b); return { fid: first(f, 1), hash: '0x' + hex(first(f, 2)) }; };

/** far: the public Farcaster node in place of Hypersnap. It has other posts, and it takes nothing from a page. */
export function makeNode({ you, now, far = false }) {
  const users = { 777: ['you.eth', 'You'], 901: ['nightshift', 'Night Shift'], 902: ['lowend', 'Low End Theory Fan'], 903: ['', ''] }, keys = new Map(), casts = [], likes = [], links = new Set(); let slow = false, down = false;
  const url = (c) => `https://farcaster.xyz/~/channel/${c}`, H = (n) => '0x' + n.toString(16).padStart(40, '0');
  const seed = (n, fid, text, ago, more = {}) => casts.push({ fid, hash: H(n), text, at: now - ago * 60 - EPOCH, embeds: [], mentions: [], spots: [], parent: null, url: null, ...more });
  if (far) { seed(11, 902, 'Practice post on Farcaster. Side B starts too fast.', 15, { url: `https://warpcast.com/~/channel/zao` }); seed(12, 901, 'Three rooms tonight and one pair of ears.', 70, { url: url('zao') }); seed(13, 901, 'Then slow it down.', 10, { parent: { fid: 902, hash: H(11) } }); likes.push({ fid: 901, kind: 1, key: `902:${H(11)}` }); }
  else { seed(1, 901, 'Practice post on Hypersnap. The tape hiss stays.', 40, { url: url('zao') }); seed(2, 902, 'Who else mixes with the lights off? It changes what you listen for, and I keep finding hum I never heard in daylight.', 90, { url: url('zao') });
  seed(3, 902, 'Leave it in.', 30, { parent: { fid: 901, hash: H(1) } }); seed(4, 901, ' said it first', 200, { url: url('zao'), mentions: [902], spots: [0] }); seed(5, 903, 'New here.', 20, { url: url('wavewarz') });
  likes.push({ fid: 902, kind: 1, key: `901:${H(1)}` }); }
  const castJson = (c) => ({ data: { type: 'MESSAGE_TYPE_CAST_ADD', fid: c.fid, timestamp: c.at, castAddBody: { text: c.text, embeds: c.embeds.map((u) => ({ url: u })), mentions: c.mentions, mentionsPositions: c.spots, parentCastId: c.parent, parentUrl: c.url } }, hash: c.hash });
  const page = (l) => [200, { messages: l }];
  async function take(bytes) {
    const m = fields(new Uint8Array(bytes)), data = first(m, 7), hash = first(m, 2), pub = first(m, 6);
    if (hex(blake3(data, { dkLen: 20 })) !== hex(hash)) return [400, { details: 'invalid hash' }];
    const key = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']); if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, first(m, 4), hash))) return [400, { details: 'invalid signature' }];
    const d = fields(data), type = first(d, 1), fid = first(d, 2), at = first(d, 3), body = fields(first(d, { 1: 5, 2: 6, 3: 7, 4: 7, 5: 14, 6: 14, 16: 19, 17: 20 }[type]));
    if (Math.abs(at + EPOCH - Date.now() / 1000) > 600) return [400, { details: 'timestamp too far away' }];
    if (type === 16) { if (hex(first(body, 1)) !== hex(pub) || first(body, 3).length !== 65 || fid !== 777) return [400, { details: 'invalid key add' }]; keys.set(`${fid}${hex(pub)}`, { scopes: ints(first(body, 9)), shows: slow ? Infinity : 0 }); return [200, {}]; }
    const may = keys.get(`${fid}${hex(pub)}`); if (!may) return [400, { details: 'unknown signer' }];
    if (type === 17) { keys.delete(`${fid}${hex(pub)}`); return [200, {}]; } if (!may.scopes.includes(type)) return [400, { details: 'signer may not do this' }];
    if (type === 1) { const parent = first(body, 3), size = first(body, 4)?.length ?? 0; if (size > (first(body, 8) ? 1024 : 320)) return [400, { details: 'text too long' }];
      casts.unshift({ fid, hash: '0x' + hex(hash), text: str(first(body, 4) ?? []), at, embeds: body.filter(([n]) => n === 6).map(([, e]) => str(first(fields(e), 1))), mentions: ints(first(body, 2)), spots: ints(first(body, 5)), parent: parent ? place(parent) : null, url: first(body, 7) ? str(first(body, 7)) : null }); }
    if (type === 2) { const h = '0x' + hex(first(body, 1)), i = casts.findIndex((c) => c.fid === fid && c.hash === h); if (i >= 0) casts.splice(i, 1); }
    if (type === 3 || type === 4) { const p = place(first(body, 2)), k = { fid, kind: first(body, 1), key: `${p.fid}:${p.hash}` }, i = likes.findIndex((l) => l.fid === k.fid && l.kind === k.kind && l.key === k.key); if (i >= 0) likes.splice(i, 1); if (type === 3) likes.push(k); }
    if (type === 5 || type === 6) links[type === 5 ? 'add' : 'delete'](`${fid}>${first(body, 3)}`);
    return [200, { hash: '0x' + hex(hash) }];
  }
  const react = (l) => ({ data: { fid: l.fid, reactionBody: { targetCastId: { fid: Number(l.key.split(':')[0]), hash: l.key.split(':')[1] } } } });
  return { set: (how) => { slow = how === 'slow'; down = how === 'down'; if (how === 'ok') for (const k of keys.values()) k.shows = 0; if (how === 'forget') keys.clear(); }, seen: () => ({ casts: casts.filter((c) => c.fid === 777), likes: likes.filter((l) => l.fid === 777), links: [...links], keys: keys.size }),
    async handle(method, path, q, body) {
      if (down) return [503, {}]; const fid = Number(q.get('fid')), kind = /recast/i.test(q.get('reaction_type') ?? '') ? 2 : 1;
      if (far && method !== 'GET') return [404, {}];
      if (method === 'POST') { try { return path === '/v1/submitMessage' ? await take(body) : [404, {}]; } catch (e) { return [400, { details: e.message }]; } }
      switch (path) {
        case '/v2/farcaster/user/custody-address': return q.get('custody_address') === you ? [200, { user: { fid: 777, custody_address: you } }] : [404, {}];
        case '/v2/farcaster/user/bulk-by-address': return q.get('addresses') === you ? [200, { [you]: [{ username: 'tester', display_name: 'Test Person', profile: { bio: { text: 'I test things.\nAll day.' }, location: { address: { city: 'Kitwe' } } }, url: 'https://tester.example/', verified_addresses: { eth_addresses: [you] } }] }] : [404, {}];
        case '/v1/signer': { const k = keys.get(`${fid}${q.get('signer').slice(2)}`); return k && k.shows < 1 ? [200, { signer: { key: q.get('signer'), fid } }] : [404, {}]; }
        case '/v1/userDataByFid': { const u = users[fid]; return page(u?.[0] ? [['USERNAME', u[0]], ['DISPLAY', u[1]]].map(([t, value]) => ({ data: { userDataBody: { type: `USER_DATA_TYPE_${t}`, value } } })) : []); }
        case '/v1/userNameProofByName': { const u = Object.entries(users).find(([, [h]]) => h && h === q.get('name')); return u ? [200, { fid: Number(u[0]) }] : [404, {}]; }
        case '/v1/castById': { const c = casts.find((x) => x.fid === fid && x.hash === q.get('hash')); return c ? [200, castJson(c)] : [404, {}]; }
        case '/v1/castsByParent': return page(casts.filter((c) => (q.get('url') ? c.url === q.get('url') : c.parent?.fid === fid && c.parent.hash === q.get('hash'))).map(castJson));
        case '/v1/reactionsByCast': return page(likes.filter((l) => l.kind === kind && l.key === `${q.get('target_fid')}:${q.get('target_hash')}`).map(react));
        case '/v1/reactionsByFid': return page(likes.filter((l) => l.kind === kind && l.fid === fid).map(react));
        case '/v1/linkById': return links.has(`${fid}>${q.get('target_fid')}`) ? [200, { data: { linkBody: { targetFid: Number(q.get('target_fid')) } } }] : [404, {}];
        default: return [404, {}];
      }
    } };
}
