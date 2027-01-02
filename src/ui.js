// Small building blocks for the page. Words from posts always go in as text, never as HTML.
import { sealOf } from './seal.js';
export const $ = (q, from = document) => from.querySelector(q);
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; k === 'class' ? (n.className = v) : k in n && !k.includes('-') ? (n[k] = v) : n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== '' && x !== false));
  return n;
}
const PATHS = {
  love: 'M12 20.300S3.500 15.200 3.500 9.200A4.600 4.600 0 0 1 12 6.800a4.600 4.600 0 0 1 8.500 2.400c0 6-8.500 11.100-8.500 11.100z', go: 'M8 5v14a1 1 0 0 0 1.500.9l11-7a1 1 0 0 0 0-1.800l-11-7A1 1 0 0 0 8 5z', halt: 'M7 4.500h3.600v15H7zM13.400 4.500H17v15h-3.600z', up: 'M8 16L17 7M9 7h8v8',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16.500 16.500L21 21', plus: 'M12 5v14M5 12h14', keep: 'M6 4h12v17l-6-4.500L6 21z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', talk: 'M4 11.500a8 7.500 0 1 1 4.200 6.600L4 19.500l1.300-3.600A7 7 0 0 1 4 11.500', face: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8.500 14.500q3.500 3.500 7 0M9 9.500v.1M15 9.500v.1',
  send: 'M21 3.500L10.500 14M21 3.500l-6.500 17-4-6.500-6.500-4z', back: 'M15 5l-7 7 7 7', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', more: 'M5 12h.1M12 12h.1M19 12h.1', shut: 'M6 6l12 12M18 6L6 18',
  song: 'M9 18V6l11-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M20 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0', dice: 'M5 5h14v14H5zM9 9v.1M15 15v.1M15 9v.1M9 15v.1',
  get: 'M12 4v11M7.500 10.500L12 15l4.500-4.500M5 13v7h14v-7', photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9v.1', off: 'M4 5h16v14H4zM4 4l16 16', link: 'M10 14l4-4M8 11l-3 3a3.500 3.500 0 0 0 5 5l3-3M16 13l3-3a3.500 3.500 0 0 0-5-5l-3 3',
  spot: 'M12 21s6.500-6 6.500-11a6.500 6.500 0 1 0-13 0c0 5 6.500 11 6.500 11zM12 8v.1M12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4', pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  again: 'M5 9.500h11a3 3 0 0 1 3 3M8 6.500l-3 3 3 3M19 14.500H8a3 3 0 0 1-3-3M16 11.500l3 3-3 3',
  apps: 'M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM16.750 13.500v6.500M13.500 16.750H20', term: 'M4 5h16v14H4zM7.500 9.500l3 2.500-3 2.500M12.500 15H16', pair: 'M4 5h6.500v14H4zM13.500 5H20v14h-6.500z',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400', moon: 'M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z',
  check: 'M4 12.500l5 5L20 6.500', hide: 'M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6M4 4l16 16', flag: 'M6 21V4h12l-3 4 3 4H6', out: 'M14 4H5v16h9M10 12h11M17.500 8.500L21 12l-3.500 3.500',
};
// The only two places HTML is used: fixed icon shapes, and seals, which are fixed shapes worked out from an address.
const shape = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstChild; };
export const icon = (k, full) => shape(`<svg class="i${full ? ' full' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`);
export const sealSvg = (a, fine, gold) => shape(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true">${sealOf(a, fine, gold)}</svg>`);
/** Who shows for a wallet with no picture of its own: one of eight people against the light, always the same one for the same wallet. Made by AI, they show no real person. */
export const someone = (a) => el('img', { src: `person-${([...String(a).toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) >>> 9) % 8 + 1}.jpg`, alt: '', width: 224, height: 224, decoding: 'async' });
/** Every small round picture of a wallet. seals.dress puts the picture in that the person chose, when there is one. */
export const seals = { dress: () => {} };
export const seal = (a) => { const n = el('span', { class: 'seal', 'data-who': String(a).toLowerCase() }, someone(a)); seals.dress(n, a); return n; };
export const btn = (label, onclick, c = '') => el('button', { type: 'button', class: `btn ${c}`, textContent: label, onclick });
export const round = (k, label, onclick, c = '') => el('button', { type: 'button', class: `icon ${c}`, 'aria-label': label, onclick }, icon(k));

let bye;
let told = 0;
/** How long a notice stays: long enough to read it slowly. Two sentences get about 14 seconds. */
export const readingTime = (words) => Math.min(18_000, Math.max(8000, 4000 + words.length * 80));
export function toast(title, text = '', { busy = false, link } = {}) {
  clearTimeout(bye); $('.toast')?.remove(); told = busy ? 0 : Date.now();
  const box = el('div', { class: 'toast', role: 'status' }, busy && el('span', { class: 'spin' }), el('span', {}, el('b', { textContent: title }), text, link && el('a', { href: link.href, textContent: link.text })));
  document.body.append(box); if (busy) return;
  const go = (ms) => { clearTimeout(bye); bye = setTimeout(() => { if (box.isConnected) hush(); }, ms); }; go(readingTime(title + text));
  box.onpointerenter = () => clearTimeout(bye); box.onpointerleave = box.onpointercancel = () => box.isConnected && go(4000); // it waits under a finger or a mouse
  box.onclick = (e) => { if (!e.target.closest('a')) hush(); }; // a tap puts it away
}
/** When the page changes: a message made just now, like "Your profile is saved", stays for the page it leads to. */
export const hushOld = () => { if (Date.now() - told > 5000) hush(); };
export const hush = () => { clearTimeout(bye); $('.toast')?.remove(); };

/** Opens a sheet. fill(close) gives what goes in it. Resolves with whatever close was given. */
export function sheet(label, fill) {
  return new Promise((done) => {
    const d = el('dialog', { class: 'sheet', 'aria-label': label });
    const close = (v) => { d.close(); d.remove(); done(v ?? null); };
    d.append(...fill(close).filter(Boolean), btn('Close', () => close()));
    d.oncancel = (e) => { e.preventDefault(); close(); };
    d.onclick = (e) => { if (e.target === d) close(); };
    addEventListener('hashchange', () => d.isConnected && close(), { once: true });
    document.body.append(d); d.showModal();
  });
}
export const option = (k, title, small, onclick) => el('button', { type: 'button', class: 'opt', onclick }, icon(k), el('span', {}, title, small && el('small', { textContent: small })));
export async function copy(text, said) { try { await navigator.clipboard.writeText(text); toast(said); } catch { toast('Copy it from here', text); } }
