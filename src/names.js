// The name a wallet has chosen for itself (ENS), like zaal.eth. Shown in place of the short address.
// Only a wallet's own checked name counts: the name must point back at the same wallet. Look-alike letters are never shown.
import { createPublicClient, fallback, http } from 'viem';
import { mainnet } from 'viem/chains';
import { fitName, short } from './text.js';
import { note } from './device.js';
const DAY = 86_400_000, waiting = [], asked = new Set();
let on = false, client, running = 0, kept = {}, told = () => {};
export function start(practice, changed) {
  if (practice) return;
  on = true; told = changed; try { kept = JSON.parse(note('names') || '{}'); } catch { kept = {}; }
  client = createPublicClient({ chain: mainnet, transport: fallback(['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'].map((u) => http(u, { timeout: 8000 }))) });
}
export function named(a) {
  const k = String(a).toLowerCase(), had = kept[k];
  if (on && /^0x[0-9a-f]{40}$/.test(k) && !asked.has(k) && !(had && Date.now() - had[1] < DAY)) { asked.add(k); waiting.push(k); next(); }
  return had?.[0] || short(a);
}
function next() {
  while (running < 3 && waiting.length) {
    const k = waiting.shift(); running++;
    client.getEnsName({ address: k }).then((n) => {
      const name = fitName(n), before = kept[k]?.[0]; kept[k] = [name, Date.now()];
      note('names', JSON.stringify(Object.fromEntries(Object.entries(kept).sort((x, y) => y[1][1] - x[1][1]).slice(0, 400))));
      if (name && name !== before) told(k, name);
    }).catch(() => {}).finally(() => { running--; next(); });
  }
}
/** The wallet behind a name someone typed, in small letters, or '' when nobody has it. */
export async function addressOf(name) {
  if (!on) throw new Error('Names do not work in practice. Use a wallet address.');
  return (await client.getEnsAddress({ name: name.toLowerCase() }))?.toLowerCase() ?? '';
}
/** What the owner of an ENS name wrote about themselves: { name, bio, link, pic }, or null. */
export async function records(a) {
  if (!on) return null; const name = fitName(await client.getEnsName({ address: a })); if (!name) return null;
  const [bio, link, pic] = await Promise.all(['description', 'url', 'avatar'].map((key) => client.getEnsText({ name, key }).catch(() => ''))), web = (u) => (/^https:\/\//.test(u ?? '') ? u : '');
  return { name: name.replace(/\.eth$/, ''), bio: bio ?? '', link: web(link), pic: web(pic) };
}
