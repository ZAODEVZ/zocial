// Brings in the list of Farcaster and Hypersnap apps that Castcaster keeps, with each app's own small logo, for our Apps page.
// It reads the newest version in their repository, not castcaster.com, which can be behind. That needs the GitHub tool, signed in.
// Run it when their list changes: node scripts/apps.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { listOf } from '../src/apps.js';
const dir = new URL('../public/apps/', import.meta.url);
// Apps whose own icon castcaster.com does not show, and the feed that is ours.
const OWN = { homiehouse: 'https://homiehouse.app/homiehouse-icon-192.png', renegade: 'https://www.hyperenegade.xyz/brand/icon-180.png', tabbycats: 'https://tabbycats.party/icon-192.png', 'zao-reader': 'ours' };
const list = listOf(JSON.parse(execFileSync('gh', ['api', 'repos/bettercallzaal/castcaster/contents/dist/concepts/catalog.json', '-H', 'Accept: application/vnd.github.raw'], { encoding: 'utf8' })));
if (list.length < 15) throw new Error(`Only ${list.length} apps came. Nothing was changed.`);
fs.mkdirSync(dir, { recursive: true }); const kept = new Set();
for (const a of list) {
  const from = OWN[a.id] || a.logo; delete a.logo; if (!from) continue;
  if (from === 'ours') { a.pic = 'icon-192.png'; continue; }
  // The picture service makes most of them small. It does not take every site, so then the icon is kept as it is, if it is small already.
  let pic; for (const u of [`https://wsrv.nl/?url=${encodeURIComponent(from)}&w=144&h=144&fit=contain&output=webp&q=86`, from]) { const r = await fetch(u, { signal: AbortSignal.timeout(30_000) }); if (r.ok) { pic = Buffer.from(await r.arrayBuffer()); break; } }
  const end = pic?.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : pic?.toString('latin1', 1, 4) === 'PNG' && pic.length < 20_000 ? 'png' : ''; if (!end) throw new Error(`${a.name}: its logo did not come`);
  const name = `${a.id}.${end}`; fs.writeFileSync(new URL(name, dir), pic); a.pic = `apps/${name}`; kept.add(name);
}
for (const f of fs.readdirSync(dir)) if (!kept.has(f)) fs.rmSync(new URL(f, dir));
fs.writeFileSync(new URL('../public/apps.json', import.meta.url), JSON.stringify(list, null, 1) + '\n');
console.log(`${list.length} apps, ${kept.size} logos`);
