// Every play of a SONGCHAINN song counts as a stream for its artist, wherever it happens. Once per play, after 30 seconds really heard.
import { idOf, site } from './songs.js';
export const HEARD = 30;
let off = false;
export const quiet = (v) => { off = v; }; // practice counts nothing
export async function report(song, { wait = 5000, tries = 5 } = {}) {
  const at = Date.now();
  for (let i = 1; i <= tries; i++) {
    try { const r = await fetch(`${site()}/feed/play`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ song, at, player: 'zocial' }), keepalive: true }); if (r.status < 500) return r.ok; } catch { /* no connection: again */ }
    if (i < tries) await new Promise((r) => setTimeout(r, wait * i));
  }
  return false;
}
/** Adds up the time that really played. A jump moves further than the clock did, and adds nothing. */
export function meter(done) {
  let last = 0, clock = 0, heard = 0, over = false;
  return { reset() { last = clock = heard = 0; over = false; },
    at(seconds, now = performance.now() / 1000) { const moved = seconds - last, passed = clock ? now - clock : 0; last = seconds; clock = now; if (over || moved <= 0 || moved > passed + 1) return; heard += moved; if (heard >= HEARD) { over = true; done(); } } };
}
/** Listens to an audio element. url() gives the link of the song in it. A new song is a new play. again: so is the same one
 * played after its end, when only a person can start it. A song that goes round by itself is one play, however long it stays on. */
export function count(audio, url, { again = false } = {}) {
  const m = meter(async () => { const u = url(); if (off || !u) return; try { const id = await idOf(u); if (id) await report(id); } catch (e) { console.warn('That play was not counted.', e); } });
  audio.addEventListener('loadstart', () => m.reset()); if (again) audio.addEventListener('ended', () => m.reset()); audio.addEventListener('timeupdate', () => m.at(audio.currentTime));
}
