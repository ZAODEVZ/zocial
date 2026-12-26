// Measures how loud each song of the home feed is, ten times a second, and keeps it in public/shapes.json so the player can draw the real song.
// Run: node scripts/shapes.mjs [seconds to work] [biggest file in MB]. It goes on where it stopped. One song at a time, one thread. Needs ffmpeg.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { forFeed, songs } from '../supabase/functions/zocial/find.mjs';
const FILE = new URL('../public/shapes.json', import.meta.url), DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', end = Date.now() + 1000 * Number(process.argv[2] || 55), biggest = Number(process.argv[3] || 1e6);
const had = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE)) : {}, r = await fetch('https://trysparkz.com/api/listen?all=1').then((x) => x.json()), want = forFeed(songs(r.data)), out = {};
const key = (s) => s.url.replace('https://www.songchainn.com/', '');
for (const s of want) if (had[key(s)]) out[key(s)] = had[key(s)];
const save = () => fs.writeFileSync(FILE, JSON.stringify(out));
for (const s of want) {
  if (out[key(s)]) continue; if (Date.now() > end) break;
  const size = Number((await fetch(s.audio, { method: 'HEAD' }).catch(() => null))?.headers.get('content-length')) / 1e6; if (size > biggest) { console.log('too big', s.title, Math.round(size)); continue; }
  const p = spawnSync('ffmpeg', ['-v', 'error', '-threads', '1', '-i', s.audio, '-af', 'pan=mono|c0=c0', '-ar', '4000', '-f', 's16le', '-'], { maxBuffer: 1e8, timeout: 200_000 }), b = p.stdout;
  if (p.status !== 0 || !b?.length) { console.log('MISSED', s.title, String(p.stderr).slice(0, 100)); continue; }
  const n = Math.floor(b.length / 2), loud = []; for (let i = 0; i + 400 <= n; i += 400) { let q = 0; for (let k = i; k < i + 400; k += 2) q += (b.readInt16LE(k * 2) / 32768) ** 2; loud.push(Math.sqrt(q / 200)); }
  const top = Math.max(...loud) || 1; out[key(s)] = [Math.round(n / 400) / 10, loud.map((v) => DIGITS[Math.min(61, Math.round((v / top) ** 1.3 * 61))]).join('')]; save(); console.log(key(s), out[key(s)][0], 's');
}
save(); console.log(Object.keys(out).length, 'of', want.length, `${Math.round(fs.statSync(FILE).size / 1024)} KB`);
