// Zocial's server on Supabase. The rules are in core.mjs, this file only joins them to Base and the database.
// Supabase fills in the two settings it needs by itself.
import { createClient } from 'npm:@supabase/supabase-js@2.58.0';
import { createPublicClient, fallback, http, parseAbi } from 'npm:viem@2.47.2';
import { handle } from './core.mjs';
import { namesFrom } from './profile.mjs';

const RPC = ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'];
const address = '0x81db723b6769aaf2380c45062580fc73ad050d99'; // the same as in public/config.json
const need = (name: string) => { const v = Deno.env.get(name); if (!v) throw new Error('missing setting ' + name); return v; };
const db = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const base = createPublicClient({ transport: fallback(RPC.map((u) => http(u, { timeout: 8000 }))) });
const abi = parseAbi([
  'struct Post { uint256 id; address author; uint256 time; uint256 blockNumber; uint256 replyTo; uint256 replies; bytes32 photo; uint32[6] reactions; string text; }',
  'function count() view returns (uint256)', 'function get(uint256 id) view returns (Post)',
  'function countBy(address author) view returns (uint256)', 'function reactionOf(uint256 id, address who) view returns (uint256)',
]);
type Allow = { who: string; person: string; device: string; until: number; signature: string };
type Like = { who: string; post: number; kind: number; at: number; device: string; signature: string };
type Values = { name: string; bio: string; place: string; links: string[]; song: string; pin: number; face: string; cover: string };
type Profile = { who: string; n: number; at: number; signature: string; values: Values | null };
const ok = <T>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data; };

const deps = {
  contract: address,
  now: () => Date.now(),
  // Also takes the signatures of smart wallets, such as Base Account.
  signed: (who: `0x${string}`, message: string, signature: `0x${string}`) => base.verifyMessage({ address: who, message, signature }),
  // The same bar as a like on Base: a wallet with a little ETH, or one that has posted.
  async canLike(who: `0x${string}`) { return (await base.getBalance({ address: who })) > 0n || (await base.readContract({ address, abi, functionName: 'countBy', args: [who] })) > 0n; },
  async authorOf(post: number) {
    if (BigInt(post) > await base.readContract({ address, abi, functionName: 'count' })) return null;
    return (await base.readContract({ address, abi, functionName: 'get', args: [BigInt(post)] })).author;
  },
  async onBase(post: number, who: `0x${string}`) { return Number(await base.readContract({ address, abi, functionName: 'reactionOf', args: [BigInt(post), who] })); },
  async allow(a: Allow) { return ok(await db.rpc('allow_likes', { p_who: a.who, p_person: a.person, p_device: a.device, p_until: a.until, p_signature: a.signature })) as boolean; },
  async allowed(who: string, device: string) { return (ok(await db.from('allowed').select('person, until_ms').eq('who', who).eq('device', device).is('off_at', null)) as { person: string; until_ms: number }[]).map((r) => ({ person: r.person, until: r.until_ms })); },
  async like(l: Like) { return ok(await db.rpc('like_post', { p_post: l.post, p_who: l.who, p_kind: l.kind, p_at: l.at, p_device: l.device, p_signature: l.signature })) as string; },
  async off(who: string, device: string) { ok(await db.rpc('stop_likes', { p_who: who, p_device: device })); },
  async counts(posts: number[], who: string | null) { return ok(await db.rpc('like_counts', { p_posts: posts, p_who: who })); },
  async casualOpen(a: { who: string; device: string; until: number; signature: string }) { return ok(await db.rpc('casual_open', { p_who: a.who, p_device: a.device, p_until: a.until, p_signature: a.signature })) as boolean; },
  async casualMay(who: string, device: string, now: number) { return Boolean(ok(await db.from('casual_devices').select('who').eq('who', who).eq('device', device).is('off_at', null).gt('until_ms', now).maybeSingle())); },
  async casualOff(who: string, device: string) { ok(await db.from('casual_devices').update({ off_at: new Date().toISOString() }).eq('who', who).eq('device', device).is('off_at', null)); },
  async casualWrite(p: { who: string; text: string; to: string; channel: string | null; at: number }) { const id = ok(await db.rpc('casual_write', { p_who: p.who, p_body: p.text, p_seen_by: p.to, p_channel: p.channel, p_at: p.at })) as number; return id === -1 ? 'slow' : id; },
  async casualRemove(who: string, id: number) { return (ok(await db.from('casual_posts').delete().eq('id', id).eq('who', who).select('id')) as unknown[]).length > 0; },
  async casualReport(who: string | null, id: number, reason: string) { return ok(await db.rpc('casual_report', { p_who: who, p_id: id, p_reason: reason })) as boolean; },
  async casualFriend(who: string, person: string, on: boolean, at: number) { return ok(await db.rpc('casual_friend', { p_who: who, p_friend: person, p_on: on, p_at: at })) as string; },
  async casualFriends(who: string) { return (ok(await db.from('casual_friends').select('friend').eq('who', who).eq('on_list', true).order('at_ms')) as { friend: string }[]).map((r) => r.friend); },
  async casualFeed(f: { who: string | null; before: number | null; channel: string | null; author: string | null; limit: number }) { return ok(await db.rpc('casual_feed', { p_who: f.who, p_before: f.before, p_channel: f.channel, p_author: f.author, p_limit: f.limit })); },
  // Stories. The file goes first, so a story never points at a photo that is not there, and it goes again when the story was refused.
  async storyWrite(s: { who: string; text: string; to: string; at: number; bytes: Uint8Array | null }) {
    const file = s.bytes && `${crypto.randomUUID()}.jpg`;
    if (file) ok(await db.storage.from('stories').upload(file, s.bytes!, { contentType: 'image/jpeg', cacheControl: '3600' }));
    const undo = async () => { if (file) await db.storage.from('stories').remove([file]); };
    try {
      const id = ok(await db.rpc('casual_story_write', { p_who: s.who, p_body: s.text, p_file: file, p_seen_by: s.to, p_at: s.at })) as number;
      if (id < 1) await undo();
      return id === -1 ? 'slow' : id === -2 ? 'full' : id;
    } catch (e) { await undo(); throw e; }
  },
  async storyList(who: string | null) {
    const list = ok(await db.rpc('casual_story_list', { p_who: who })) as ({ file: string | null } & Record<string, unknown>)[], files = list.flatMap((s) => s.file ?? []);
    const signed = files.length ? ok(await db.storage.from('stories').createSignedUrls(files, 3600)) as { path: string | null; signedUrl: string }[] : [], at = new Map(signed.map((x) => [x.path, x.signedUrl]));
    return list.map(({ file, ...s }) => ({ ...s, photo: file ? at.get(file) ?? null : null, pictured: Boolean(file) }));
  },
  async storyLook(who: string, id: number, heart: boolean | null) { return ok(await db.rpc('casual_story_look', { p_who: who, p_id: id, p_heart: heart })) as boolean; },
  async storyViewers(who: string, id: number) { return ok(await db.rpc('casual_story_viewers', { p_who: who, p_id: id })); },
  async storyReport(who: string | null, id: number, reason: string) { return ok(await db.rpc('casual_story_report', { p_who: who, p_id: id, p_reason: reason })) as boolean; },
  async storyRemove(who: string, id: number) {
    const row = ok(await db.from('casual_stories').select('file').eq('id', id).eq('who', who).maybeSingle()) as { file: string | null } | null; if (!row) return false;
    if (row.file) ok(await db.storage.from('stories').remove([row.file]));
    ok(await db.from('casual_stories').delete().eq('id', id).eq('who', who)); return true;
  },
  // Reads one of the fixed addresses in clip.mjs. Never follows it somewhere else, and stops reading at 2 MB, or 8 MB for the list of our own research.
  async look(url: string) {
    const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
    if ([400, 401, 403, 404, 410].includes(r.status)) { await r.body?.cancel(); return null; }
    if (!r.ok) throw new Error('that app answered ' + r.status);
    const parts: Uint8Array[] = []; let size = 0;
    for await (const part of r.body!) { size += part.length; if (size > (url.includes('/zao-research-library/') ? 8_000_000 : 2_000_000)) throw new Error('too long'); parts.push(part); } // leaving the loop also ends the download
    return JSON.parse(await new Blob(parts).text());
  },
  async photoOf(post: string) {
    if (BigInt(post) > await base.readContract({ address, abi, functionName: 'count' })) return null;
    const { photo } = await base.readContract({ address, abi, functionName: 'get', args: [BigInt(post)] });
    return /^0x0+$/.test(photo) ? '' : photo;
  },
  async find(hash: string) {
    const row = ok(await db.from('photos').select('taken_down_at, post_id').eq('hash', hash).maybeSingle()) as { taken_down_at: string | null; post_id: number | null } | null;
    return row && { down: row.taken_down_at !== null, loose: row.post_id === null };
  },
  async save(hash: string, bytes: Uint8Array, post: string) {
    // The file goes first, so a row never points at a file that is not there. Sending the same file twice does no harm.
    ok(await db.storage.from('photos').upload(`${hash}.jpg`, bytes, { contentType: 'image/jpeg', cacheControl: '86400', upsert: true }));
    ok(await db.from('photos').upsert({ hash, post_id: Number(post), bytes: bytes.length }, { onConflict: 'hash' }));
  },
  async report(post: string, reason: string) { ok(await db.rpc('report_post', { p_post: Number(post), p_reason: reason })); },
  // What people put on their own page. The database decides what is shown: never a hidden profile or a picture that was taken down.
  namesOf: namesFrom(Deno.env.get('PROTECTED_NAMES')), // {"IMan Afrikah": ["0x..."]}, a setting of this function, see README
  async profileOf(who: string) { return ok(await db.rpc('profile_of', { p_who: who })); },
  async profiles(who: string[]) { return ok(await db.rpc('profiles_of', { p_who: who })); },
  async profileFind(words: string) { return ok(await db.rpc('profile_find', { p_words: words })); },
  async profileSave(p: Profile) { return ok(await db.rpc('profile_save', { p_who: p.who, p_n: p.n, p_at: p.at, p_signature: p.signature, p_values: p.values })) as string; },
  async profileReport(who: string, reason: string) { return ok(await db.rpc('profile_report', { p_who: who, p_reason: reason })) as boolean; },
  async profilePicture(hash: string, bytes: Uint8Array) {
    ok(await db.storage.from('photos').upload(`${hash}.jpg`, bytes, { contentType: 'image/jpeg', cacheControl: '86400', upsert: true }));
    ok(await db.from('photos').upsert({ hash, post_id: null, bytes: bytes.length }, { onConflict: 'hash', ignoreDuplicates: true }));
  },
  async profileTidy(hashes: string[]) {
    const loose = ok(await db.rpc('profile_loose', { p_hashes: hashes })) as string[]; if (!loose.length) return;
    ok(await db.storage.from('photos').remove(loose.map((h) => `${h}.jpg`)));
    ok(await db.from('photos').delete().in('hash', loose).is('post_id', null).is('taken_down_at', null));
  },
  // Taking a picture down is one line in the database. The file itself goes here, on the next visit by anyone. When that fails it is tried again.
  async sweep() { const both = await Promise.allSettled([deps.sweepPhotos(), deps.sweepStories()]); for (const r of both) if (r.status === 'rejected') throw r.reason; },
  // Stories older than a day: nobody can see them any more, and here the file and the row go.
  async sweepStories() {
    const rows = ok(await db.from('casual_stories').select('id, file').lt('created_at', new Date(Date.now() - 864e5).toISOString()).limit(100)) as { id: number; file: string | null }[]; if (!rows.length) return;
    const files = rows.flatMap((r) => r.file ?? []); if (files.length) ok(await db.storage.from('stories').remove(files));
    ok(await db.from('casual_stories').delete().in('id', rows.map((r) => r.id)));
  },
  async sweepPhotos() {
    const rows = ok(await db.from('photos').select('hash').not('taken_down_at', 'is', null).is('file_gone_at', null).limit(50)) as { hash: string }[]; if (!rows.length) return;
    const hashes = rows.map((r) => r.hash); ok(await db.storage.from('photos').remove(hashes.map((h) => `${h}.jpg`)));
    ok(await db.from('photos').update({ file_gone_at: new Date().toISOString() }).in('hash', hashes).not('taken_down_at', 'is', null));
  },
  async hidden() {
    const rows = ok(await db.from('hidden').select('kind, value').in('kind', ['post', 'person']).limit(1000)) as { kind: string; value: string }[];
    return { posts: rows.filter((r) => r.kind === 'post').map((r) => r.value), people: rows.filter((r) => r.kind === 'person').map((r) => r.value) };
  },
};
Deno.serve((request) => handle(request, deps));
