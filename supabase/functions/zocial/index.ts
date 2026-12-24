// Zocial's server on Supabase. The rules are in core.mjs, this file only joins them to Base and the database.
// Settings it needs: ZOCIAL_CONTRACT and ZOCIAL_CHAIN (8453 or 84532). Supabase fills in the other two by itself.
import { createClient } from 'npm:@supabase/supabase-js@2.58.0';
import { createPublicClient, fallback, http, parseAbi } from 'npm:viem@2.47.2';
import { handle } from './core.mjs';

const RPC: Record<string, string[]> = {
  '8453': ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'],
  '84532': ['https://sepolia.base.org', 'https://base-sepolia-rpc.publicnode.com'],
};
const need = (name: string) => { const v = Deno.env.get(name); if (!v) throw new Error('missing setting ' + name); return v; };
const db = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const base = createPublicClient({ transport: fallback(RPC[need('ZOCIAL_CHAIN')].map((u) => http(u, { timeout: 8000 }))) });
const address = need('ZOCIAL_CONTRACT') as `0x${string}`;
const abi = parseAbi([
  'struct Post { uint256 id; address author; uint256 time; uint256 blockNumber; uint256 replyTo; uint256 replies; bytes32 photo; uint32[6] reactions; string text; }',
  'function count() view returns (uint256)', 'function get(uint256 id) view returns (Post)',
]);
const ok = <T>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data; };

const deps = {
  async photoOf(post: string) {
    if (BigInt(post) > await base.readContract({ address, abi, functionName: 'count' })) return null;
    const { photo } = await base.readContract({ address, abi, functionName: 'get', args: [BigInt(post)] });
    return /^0x0+$/.test(photo) ? '' : photo;
  },
  async find(hash: string) {
    const row = ok(await db.from('photos').select('taken_down_at').eq('hash', hash).maybeSingle()) as { taken_down_at: string | null } | null;
    return row && { down: row.taken_down_at !== null };
  },
  async save(hash: string, bytes: Uint8Array, post: string) {
    // The file goes first, so a row never points at a file that is not there. Sending the same file twice does no harm.
    ok(await db.storage.from('photos').upload(`${hash}.jpg`, bytes, { contentType: 'image/jpeg', cacheControl: '86400', upsert: true }));
    ok(await db.from('photos').upsert({ hash, post_id: Number(post), bytes: bytes.length }, { onConflict: 'hash', ignoreDuplicates: true }));
  },
  async report(post: string, reason: string) { ok(await db.rpc('report_post', { p_post: Number(post), p_reason: reason })); },
  async hidden() {
    const rows = ok(await db.from('hidden').select('kind, value').limit(1000)) as { kind: string; value: string }[];
    return { posts: rows.filter((r) => r.kind === 'post').map((r) => r.value), people: rows.filter((r) => r.kind === 'person').map((r) => r.value) };
  },
};
Deno.serve((request) => handle(request, deps));
