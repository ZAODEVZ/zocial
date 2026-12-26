// The Hearths a tip can go to: only ones whose treasury was seen on Base (contract/tips/simulate-base.mjs, 26 Dec 2026). The address is the
// one Empire Builder gives. DJ ZAO has no treasury there yet, so it is not here: the contract would refuse it.
export const HEARTHS = [
  ['WaveWarZ Africa', '0xf6a3b4db5b0a637c8bbd2267a2ba18c09714530a', 'wavewarz-africa'],
  ['IMan Afrikah', '0xdaf568fc363154b1f1a2b514af3334c6eb94053a', 'iman-afrikah'],
  ['Zoostr', '0x74dc182017d698e5d262b6a87a3e35ac9125bbed', 'zoostr'],
  ['ZABAL', '0xe0faa499d6711870211505bd9ae2105206af1462', 'zabal'],
  ['ZABAL GAMEZ', '0x96a33d5a348f5f46a7a807b04ac7f0cacd23269b', 'zabal-gamez'],
].map(([name, to, pic]) => ({ name, to, pic: `hearths/${pic}.webp` }));
export const hearthAt = (a) => HEARTHS.find((h) => h.to === String(a).toLowerCase());
