// A face and a colour for every wallet, worked out from the address alone.
// Same address, same face, always. Two wallets can come out alike, so the address is always shown too.
const COLOURS = ['#ff6b4a', '#ffc928', '#ff9fcb', '#7cc8ff', '#57d6a0', '#b9a1ff', '#ff9838', '#d9e021'];
const K = '#141414', W = '#ffffff';

// Mixes the whole address into a stream of numbers, so every character of it counts.
function dice(address) {
  let h = 2166136261;
  for (const c of address.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return (n) => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

const HEADS = [
  '<circle cx="50" cy="58" r="34"/>',
  '<rect x="17" y="25" width="66" height="66" rx="22"/>',
  '<rect x="22" y="23" width="56" height="70" rx="28"/>',
  '<rect x="13" y="29" width="74" height="60" rx="30"/>',
  '<path d="M50 24C70 24 78 40 84 62C90 84 74 92 50 92C26 92 10 84 16 62C22 40 30 24 50 24Z"/>',
  '<path d="M20 26H80Q86 26 85 33L78 74Q75 92 50 92Q25 92 22 74L15 33Q14 26 20 26Z"/>',
];
const EYES = [
  `<circle cx="37" cy="54" r="5" fill="${K}"/><circle cx="63" cy="54" r="5" fill="${K}"/>`,
  `<g fill="${W}"><circle cx="37" cy="53" r="9.5"/><circle cx="63" cy="53" r="9.5"/></g><circle cx="40" cy="54" r="4" fill="${K}"/><circle cx="66" cy="54" r="4" fill="${K}"/>`,
  '<path d="M29 56Q37 46 45 56M55 56Q63 46 71 56" fill="none"/>',
  `<path d="M24 47H76L73 59Q71 64 64 64Q56 64 54 55L50 52L46 55Q44 64 36 64Q29 64 27 59Z" fill="${K}"/><path d="M33 52L38 58M60 52L65 58" stroke="${W}" stroke-width="3" fill="none"/>`,
  `<circle cx="50" cy="51" r="13" fill="${W}"/><circle cx="52" cy="53" r="5.5" fill="${K}"/>`,
  `<circle cx="37" cy="54" r="5" fill="${K}"/><path d="M55 55H71" fill="none"/>`,
  `<g fill="${W}"><path d="M27 52H47A10 10 0 0 1 27 52Z"/><path d="M53 52H73A10 10 0 0 1 53 52Z"/></g>`,
];
const MOUTHS = [
  '<path d="M37 72Q50 84 63 72" fill="none"/>',
  `<ellipse cx="50" cy="76" rx="8" ry="9" fill="${K}"/>`,
  `<path d="M34 70H66Q64 85 50 85Q36 85 34 70Z" fill="${W}"/>`,
  '<path d="M40 76H60" fill="none"/>',
  `<path d="M35 70H65Q63 86 50 86Q37 86 35 70Z" fill="${K}"/><path d="M43 82Q50 76 57 82" stroke="#ff6b4a" stroke-width="5" fill="none"/>`,
  '<path d="M36 76Q41 70 46 76T56 76T65 74" fill="none"/>',
];
// c is the second colour of this face
const TOPS = [
  () => '',
  (c) => `<path d="M14 58V46Q14 12 50 12Q86 12 86 46V58" fill="none" stroke-width="7"/><rect x="5" y="48" width="15" height="26" rx="7" fill="${c}"/><rect x="80" y="48" width="15" height="26" rx="7" fill="${c}"/>`,
  (c) => `<path d="M20 38Q20 11 50 11Q80 11 80 38Z" fill="${c}"/><path d="M50 38H93" stroke-width="8"/>`,
  (c) => `<path d="M18 40Q18 13 50 13Q82 13 82 40Z" fill="${c}"/><rect x="14" y="33" width="72" height="11" rx="5.5" fill="${W}"/><circle cx="50" cy="10" r="6" fill="${W}"/>`,
  (c) => `<path d="M34 32L31 11L42 20L50 5L58 20L69 11L66 32Z" fill="${c}"/>`,
  () => `<g fill="${K}"><circle cx="24" cy="33" r="10"/><circle cx="37" cy="23" r="11"/><circle cx="54" cy="20" r="11"/><circle cx="69" cy="26" r="10"/><circle cx="78" cy="37" r="8"/></g>`,
  (c) => `<path d="M50 26V13" fill="none"/><circle cx="50" cy="9" r="6" fill="${c}"/>`,
  (c) => `<path d="M28 34L33 11H67L72 34Z" fill="${c}"/><path d="M12 36H88" stroke-width="8"/>`,
];

/** 0 to 7. Use it as the class c0 to c7 on the post. */
export const colourOf = (address) => dice(address)(8);

/** The face as SVG text. Only fixed shapes go in, never anything from the address itself. */
export function faceOf(address) {
  const roll = dice(address), ground = roll(8);
  const skin = (ground + 1 + roll(7)) % 8;
  let second = roll(8);
  while (second === ground || second === skin) second = (second + 1) % 8;
  const head = HEADS[roll(6)], eyes = EYES[roll(7)], mouth = MOUTHS[roll(6)], top = TOPS[roll(8)];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><g stroke="${K}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><g fill="${COLOURS[skin]}">${head}</g>${eyes}${mouth}${top(COLOURS[second])}</g></svg>`;
}

/** How loud a post is set: short words big, long words calm. */
export function sizeOf(text) {
  const n = [...text].length;
  return n <= 34 ? 'loud' : n <= 110 ? 'said' : 'long';
}
