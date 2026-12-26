// The room lights up with whatever you are looking at. Two tiny drawings of the picture, blown up and cross faded, slowly turning.
// Nothing is blurred live, so an old phone can do it. The same trick fills the space beside a picture, so no picture has to be cut.
import { el, sealSvg } from './ui.js';
const SIZE = 28;
function paint(c, img, filter, lift) {
  c.width = c.height = SIZE; const x = c.getContext('2d'); if ('filter' in x) x.filter = filter;
  try { x.drawImage(img, -2, -2, SIZE + 4, SIZE + 4); if (lift) { x.globalCompositeOperation = 'screen'; x.drawImage(img, -2, -2, SIZE + 4, SIZE + 4); } return true; } catch { return false; } // a broken picture
}
export const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(new Error('picture')); i.src = src; });
/** The whole picture, never cut, with a soft copy of itself behind for any room left over. */
export function whole(img, c = '') {
  const glow = el('canvas', { class: 'glow', 'aria-hidden': 'true' }), box = el('span', { class: `whole ${c}` }, glow, img);
  const draw = () => { if (img.naturalWidth) { paint(glow, img, 'blur(1.5px) saturate(1.5) brightness(.7)'); box.classList.add('in'); } };
  img.addEventListener('load', draw); if (img.complete) draw();
  return box;
}
let two, at = 0, now = null, last = 0;
export function room() { two = [el('canvas'), el('canvas')]; document.body.prepend(el('div', { id: 'light', 'aria-hidden': 'true' }, two)); }
/** of: a picture that is loaded, or its address. The newest call wins. */
export async function shine(of) {
  if (!two || !of || of === now) return; now = of; const mine = ++last;
  try { const img = typeof of === 'string' ? await picture(of) : of; if (mine !== last) return; at ^= 1; if (!paint(two[at], img, 'blur(2px) saturate(2.1) brightness(1.2)', true)) return; two[at].classList.add('on'); two[at ^ 1].classList.remove('on'); } catch { if (mine === last) now = null; }
}
export const beat = (v) => two && two[0].parentElement.style.setProperty('--beat', v.toFixed(2));
const seals = new Map();
/** A wallet's own mark as a picture, for the light. */
export function sealLight(a) {
  if (!seals.has(a)) { const s = sealSvg(a, true); s.setAttribute('width', 64); s.setAttribute('height', 64); seals.set(a, URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(s)], { type: 'image/svg+xml' }))); }
  return seals.get(a);
}
