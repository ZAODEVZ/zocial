// Photos: made smaller on the writer's own device, then sent after the post is on Base. Every photo shown is checked against its fingerprint.
import { cfg, read } from './base.js';
export const canPhoto = () => Boolean(cfg.api && cfg.photos);
export const hashOf = async (blob) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('');
const LIMIT = 500_000, shown = new Map(); // hash -> promise of { url, width, height }

/** Shrinks to at most 1600 wide or tall. Drawing it again also drops the place, date and camera hidden in the file. */
export async function prepare(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('This browser cannot open that file. Try a JPG or PNG photo.'); }
  let scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  for (const quality of [0.86, 0.76, 0.66, 0.56, 0.5, 0.5, 0.5, 0.5]) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    if (blob && blob.size <= LIMIT) { const hash = await hashOf(blob); keep(hash, blob, c.width, c.height); return { blob, hash }; }
    if (quality <= 0.56) scale *= 0.75;
  }
  throw new Error('That photo is too big. Try another one.');
}
function keep(hash, blob, width, height) { const v = Promise.resolve({ url: URL.createObjectURL(blob), blob, width, height }); shown.set(hash, v); return v; }

/** The photo with this fingerprint. Throws { down: true } when The ZAO took it down. */
export function load(hash) {
  if (!shown.has(hash)) {
    const p = (async () => {
      const r = await fetch(`${cfg.photos}/${hash}.jpg`);
      if (!r.ok) {
        const s = await fetch(`${cfg.api}/photo?hash=${hash}`).then((x) => x.json()).catch(() => null);
        throw Object.assign(new Error('photo'), { down: s?.state === 'down' });
      }
      const blob = new Blob([await r.arrayBuffer()], { type: 'image/jpeg' });
      if ((await hashOf(blob)) !== hash) throw new Error('not the photo that was posted');
      const b = await createImageBitmap(blob);
      return { url: URL.createObjectURL(blob), blob, width: b.width, height: b.height };
    })();
    shown.set(hash, p); p.catch(() => shown.delete(hash));
  }
  return shown.get(hash);
}

// A photo waits on this device until our storage has it, so closing the page does not lose it.
const db = () => new Promise((ok, no) => { const q = indexedDB.open('zocial', 1); q.onupgradeneeded = () => q.result.createObjectStore('waiting', { keyPath: 'hash' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
const store = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const q = f(d.transaction('waiting', mode).objectStore('waiting')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } finally { d.close(); } };
export const hold = (hash, blob, author) => store('readwrite', (s) => s.put({ hash, blob, author, at: Date.now() })).catch(() => {});
export const drop = (hash) => store('readwrite', (s) => s.delete(hash)).catch(() => {});

export async function send(hash, blob, post, tries = 5) {
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500 * i));
    let r; try { r = await fetch(`${cfg.api}/photo?post=${post}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob }); } catch { continue; }
    if (r.ok || r.status === 410) { await drop(hash); return r.ok; }
    if (![404, 429, 502, 503, 504].includes(r.status)) return false; // 404: that server has not seen the new post yet
  }
  return false;
}
/** Photos left over from last time: find the post each one belongs to and send it again. */
export async function finishWaiting() {
  if (!canPhoto()) return;
  for (const w of await store('readonly', (s) => s.getAll()).catch(() => [])) {
    const mine = await read('byAuthor', [w.author, 0n, 50n]).catch(() => null);
    const p = mine?.find((x) => x.photo === '0x' + w.hash);
    if (p) await send(w.hash, w.blob, p.id, 2);
    else if (mine && Date.now() - w.at > 86_400_000) await drop(w.hash); // it was never posted
  }
}
