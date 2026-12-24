// A seal for every wallet: fine engraved lines, like on a banknote, worked out from the address alone.
// Same address, same seal. Two can come out alike, so the short address is always shown too.
export const METALS = [['#f7cf5a', '#3a2c06'], ['#e3e6ea', '#2a2d31'], ['#e8a27c', '#3a1f12'], ['#93b8e0', '#13263b'], ['#d9a3b4', '#381b25'], ['#a9c9a4', '#1b2f1a'], ['#c3b1e6', '#271d3b'], ['#8fcbc6', '#102f2d']];
function dice(address) {
  let h = 2166136261;
  for (const c of address.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return (n) => { h = (h + 0x6d2b79f5) >>> 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
}
export const metalOf = (address) => dice(address)(8);
function ring(r, depth, lobes, turn, wave, fine) {
  let d = '';
  const n = Math.max(120, lobes * (fine ? 44 : 16)), p = fine ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI, q = r * (1 - depth + depth * Math.cos(lobes * t + turn) + wave * Math.sin(lobes * 2 * t));
    d += (i ? 'L' : 'M') + (50 + q * Math.cos(t)).toFixed(p) + ' ' + (50 + q * Math.sin(t)).toFixed(p);
  }
  return d + 'Z';
}
/** Inner shapes of the seal, on a 100 by 100 box. fine = the large version with many more lines. gold = struck in gold with no ground, for the finished post. */
export function sealOf(address, fine = false, gold = false) {
  const roll = dice(address), own = METALS[roll(8)], [light, deep] = gold ? METALS[0] : own;
  const lobes = 3 + roll(7), inner = 4 + roll(8), depth = 0.12 + roll(5) * 0.045, wave = roll(3) * 0.03;
  const lines = fine ? 20 : 3, rings = fine ? 14 : 2; let d = '';
  for (let i = 0; i < lines; i++) d += ring(45, depth, lobes, (i / lines) * 2 * Math.PI, wave, fine);
  for (let i = 0; i < rings; i++) d += ring(23, 0.3, inner, (i / rings) * 2 * Math.PI, 0, fine);
  return `${gold ? '' : `<circle cx="50" cy="50" r="50" fill="${deep}"/>`}<path d="${d}" fill="none" stroke="${light}" stroke-width="${fine ? 0.17 : 1.5}" stroke-linejoin="round"/>`;
}
