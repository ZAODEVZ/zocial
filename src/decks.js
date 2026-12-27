// Two decks, like a DJ has. A new song comes in while the old one goes under, so moving from post to post is one long mix.
import { count } from './streams.js';
export const BANDS = 14;
const MIX = 1.5, decks = []; let ctx, on = -1, going = 0;
function deck() {
  const a = new Audio(); a.crossOrigin = 'anonymous'; a.preload = 'auto';
  const d = { a, song: null, who: null, from: 0, avg: new Float32Array(BANDS), out: new Float32Array(BANDS) }; count(a, () => d.song?.url);
  a.onloadedmetadata = () => { if (!d.song) return; const s = d.at ? a.duration * d.at : d.from; if (s > 0 && s < a.duration - 5) a.currentTime = s; };
  a.onplaying = () => { if (decks[on] === d && d.song) { mixIn(d); d.who.state?.('playing'); run(); } };
  a.onwaiting = () => decks[on] === d && d.who?.state?.('getting');
  a.onended = () => { if (decks[on] === d && d.song) { a.currentTime = d.from < a.duration - 5 ? d.from : 0; a.play().catch(() => {}); } }; // round again, from the part they picked
  a.onerror = () => { if (decks[on] === d && d.song && a.hasAttribute('src')) { const w = d.who; clear(d); on = -1; w.state?.('failed'); } };
  return d;
}
/** Has to be called from a tap the first time: only then does a browser allow sound. */
function wake() {
  if (!decks.length) decks.push(deck(), deck());
  if (ctx === undefined) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      for (const d of decks) { d.tone = ctx.createBiquadFilter(); d.tone.type = 'lowpass'; d.tone.frequency.value = 20000; d.gain = ctx.createGain(); d.gain.gain.value = 0; d.ear = ctx.createAnalyser(); d.ear.fftSize = 1024; d.ear.smoothingTimeConstant = .55; d.bins = new Uint8Array(512); ctx.createMediaElementSource(d.a).connect(d.ear); d.ear.connect(d.tone); d.tone.connect(d.gain); d.gain.connect(ctx.destination); }
    } catch { ctx = null; }
  }
  if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
}
const slide = (p, v, s) => { const t = ctx.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(Math.max(p.value, .0001), t); p.exponentialRampToValueAtTime(Math.max(v, .0001), t + s); };
function mixIn(d) { if (d.in) return; d.in = true; if (ctx) { d.tone.frequency.cancelScheduledValues(0); d.tone.frequency.value = 20000; slide(d.gain.gain, 1, decks.some((x) => x !== d && x.song) ? MIX : .35); } for (const x of decks) if (x !== d && x.song) under(x, MIX); }
/** The old song goes under: the highs first, then all of it. */
function under(d, s) { if (d.bye) return; if (ctx) { slide(d.tone.frequency, 260, s); slide(d.gain.gain, .0001, s); } d.bye = setTimeout(() => clear(d), ctx ? s * 1000 + 60 : 0); }
function clear(d) { clearTimeout(d.bye); d.bye = 0; d.in = false; d.song = d.who = null; d.a.pause(); d.a.removeAttribute('src'); d.a.load(); if (d.gain) { d.gain.gain.cancelScheduledValues(0); d.gain.gain.value = 0; } }

export const now = () => decks[on]?.who ?? null;
export const time = () => { const a = decks[on]?.a; return a ? { now: a.currentTime, long: Number.isFinite(a.duration) ? a.duration : 0 } : { now: 0, long: 0 }; };
export const seek = (s) => { const a = decks[on]?.a; if (a && Number.isFinite(a.duration)) a.currentTime = Math.max(0, Math.min(a.duration - 1, s)); };
export const keepFrom = (s) => { if (decks[on]) decks[on].from = s; };
/** song: { url, audio }. from: the second it starts at, or at: how far in, 0 to 1. who.state(s) hears how it goes, who.dance(bands, low) is called as it plays. */
export function play(song, { from = 0, at = 0 } = {}, who) {
  wake(); const old = decks[on]; if (old?.who && old.who !== who) old.who.state?.('idle');
  const d = decks[on === 0 ? 1 : 0]; clear(d); // still going under from before: it goes now
  on = decks.indexOf(d); Object.assign(d, { song, who, from, at }); d.avg.fill(.3); who.state?.('getting'); d.a.src = song.audio;
  d.a.play().catch((e) => { if (e.name === 'AbortError' || d.who !== who) return; clear(d); if (decks[on] === d) on = -1; for (const x of decks) if (x.song) under(x, .4); who.state?.(e.name === 'NotAllowedError' ? 'blocked' : 'failed'); });
}
export function stop(s = .5) { const d = decks[on]; on = -1; if (d?.who) d.who.state?.('idle'); for (const x of decks) if (x.song) (x.in ? under(x, s) : clear(x)); }

/** Fourteen parts of the sound, low to high, each against its own usual loudness, so a quiet song dances too. */
export function bandsOf(bins, avg, out) {
  for (let i = 0; i < BANDS; i++) { const a = Math.floor(1.06 * 190 ** (i / BANDS)), b = Math.max(a + 1, Math.floor(1.06 * 190 ** ((i + 1) / BANDS))); let m = 0; for (let k = a; k < b; k++) m = Math.max(m, bins[k]); m /= 255; avg[i] += (m - avg[i]) * .025; const v = Math.max(0, Math.min(1, (m - avg[i]) * 3.4)); out[i] += (v - out[i]) * (v > out[i] ? .6 : .16); }
  return out;
}
function run() {
  if (going) return; const step = () => { const d = decks[on]; if (!d?.who || d.a.paused) { going = 0; return; } going = requestAnimationFrame(step); if (!d.ear || !d.who.dance) return; d.ear.getByteFrequencyData(d.bins); const b = bandsOf(d.bins, d.avg, d.out); d.who.dance(b, (b[0] + b[1] + b[2]) / 3); };
  going = requestAnimationFrame(step);
}
