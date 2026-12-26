// The big song card of the home feed: the whole cover, the song's own shape running past, and one gold button.
import * as player from './player.js';
import { whole } from './light.js';
import { el, icon } from './ui.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)'), DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
// Ten loudness readings a second, measured once from the real song by scripts/shapes.mjs. A song without them draws its line while it plays.
let shapes; const load = () => (shapes ??= fetch('shapes.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
const keyOf = (url) => url.replace(/^https:\/\/(www\.)?songchainn\.com\//, '');
const seen = new Set(), eye = new IntersectionObserver((l) => { for (const e of l) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); if (!e.target.isConnected) { eye.unobserve(e.target); seen.delete(e.target); } } tick(); });

function draw(box) {
  const c = box.line, w = c.clientWidth, h = c.clientHeight; if (!w) return;
  const v = player.tune.view(box.song), d = Math.min(2, devicePixelRatio || 1), on = v.now > 0, long = v.long || box.sec || 0;
  if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = 'round'; g.lineWidth = 4;
  const bar = (x, size, gold, dim) => { g.strokeStyle = gold ? '#fec107' : '#fff'; g.globalAlpha = dim; const t = Math.max(2, size * (h - 12)); g.beginPath(); g.moveTo(x, h / 2 - t / 2); g.lineTo(x, h / 2 + t / 2); g.stroke(); };
  if (box.shape) { // the song runs past: gold is what you have heard
    const p = box.shape, at = on ? v.now * 10 : box.drift, step = 7, mid = w * .32, back = Math.floor(mid / step), f = at % 1;
    for (let i = 0; i < Math.ceil(w / step) + 2; i++) { const k = Math.floor(at) + i - back, x = mid + (i - back - f) * step; if (k < 0 || k >= p.length) continue; const near = Math.max(0, 1 - Math.abs(x - mid) / 70); bar(x, p[k] * (.62 + near * .38 * (1 + (on ? v.level * .5 : 0))), x <= mid, x <= mid ? 1 : .82); }
  } else { const n = v.marks.length, step = w / n, p = long ? v.now / long : 0; g.lineWidth = Math.max(2, step * .5); v.marks.forEach((m, i) => bar((i + .5) * step, m ? Math.max(.05, m) : 0, (i + 1) / n <= p, m ? 1 : .45)); }
  g.globalAlpha = 1;
}
let going = false, last = 0;
function tick() {
  if (going) return; going = true;
  const step = (t) => {
    if (!seen.size) { going = false; return; } requestAnimationFrame(step);
    if (document.hidden || t - last < 33) return; const dt = Math.min(.1, (t - last) / 1000); last = t;
    for (const b of seen) { if (!b.isConnected) { seen.delete(b); continue; } const v = player.tune.view(b.song); if (v.now > 0 && v.state !== 'playing' && b.still) continue; b.still = v.state !== 'playing'; if (b.shape && !v.now && !calm.matches) { b.still = false; b.drift = (b.drift + dt * 10) % Math.max(1, b.shape.length - 60); } else if (!v.now && b.still && b.once) continue; b.once = true; draw(b); }
  }; requestAnimationFrame(step);
}
const again = (b) => { b.once = b.still = false; tick(); };

/** s: { title, artist, url, cover, audio, plays, site }. foot: what goes under it. */
export function songCard(s, { foot = '', tag = 'article' } = {}) {
  const it = player.songAt({ url: s.url, title: s.title, site: s.site }); for (const k of ['title', 'artist', 'cover', 'audio', 'long']) it[k] ||= s[k];
  const line = el('canvas', { 'aria-hidden': 'true' }), key = el('button', { type: 'button', class: 'play2', onclick: () => player.tune.press(it) }), note = el('small', { role: 'status' }), time = el('time');
  const at = el('input', { type: 'range', min: 0, max: 1000, value: 0, step: 5, 'aria-label': `Place in ${s.title}` }), img = el('img', { alt: '', decoding: 'async', src: s.cover });
  const box = el('div', { class: 'sp zs' }, el('div', { class: 'art' }, whole(img)), el('span', { class: 'tag song2', textContent: s.site }), el('h2', { dir: 'auto', textContent: s.title }), el('div', { class: 'wave' }, line, at), el('div', { class: 'deck' }, key, el('p', {}, el('b', { dir: 'auto', textContent: s.artist }), note), time));
  const long = s.title.length; box.classList.add(long > 26 ? 'xl' : long > 14 ? 'l' : 's');
  Object.assign(box, { song: it, line, drift: 0, dress() { key.is = ''; box.paint(); } });
  box.paint = () => {
    const v = player.tune.view(it), sec = v.long || box.sec || 0, go = v.state === 'playing' || v.state === 'getting'; box.dataset.s = v.state;
    if (key.is !== v.state) {
      key.is = v.state; key.replaceChildren(v.state === 'getting' ? el('span', { class: 'spin' }) : icon(go ? 'halt' : 'go', true)); key.setAttribute('aria-label', `${v.state === 'getting' ? 'Stop getting' : go ? 'Pause' : v.state === 'failed' ? 'Try again:' : 'Play'} ${s.title} by ${s.artist}`);
      note.textContent = v.state === 'failed' ? 'It would not play. Tap to try again.' : s.plays ? `${s.plays > 999 ? `${(s.plays / 1000).toFixed(1).replace('.0', '')}K` : s.plays} ${s.plays === 1 ? 'stream' : 'streams'}` : ''; again(box);
    }
    const t = sec ? `${player.clock(v.now)} / ${player.clock(sec)}` : ''; if (time.textContent !== t) time.textContent = t;
    at.disabled = !sec || !['playing', 'paused', 'ended'].includes(v.state); if (!at.held) at.value = sec ? v.now / sec * 1000 : 0; at.setAttribute('aria-valuetext', t);
  };
  at.onpointerdown = () => { at.held = true; }; at.onpointerup = at.onpointercancel = () => { at.held = false; }; at.oninput = () => { player.tune.seek(at.value / 1000); again(box); };
  load().then((all) => { const got = all[keyOf(s.url)]; if (!got) return; box.sec = got[0]; box.shape = [...got[1]].map((c) => DIGITS.indexOf(c) / 61); box.drift = box.shape.length * .18; box.paint(); again(box); });
  player.watch(box); eye.observe(box); box.paint();
  const n = el(tag, { class: 'post2 song3', 'aria-label': `${s.title} by ${s.artist}` }, box, foot); n.light = () => (img.naturalWidth ? img : null); n.box = box; n.kind = 'song'; return n;
}

/** The player at the side on a computer: one song big, and what comes next. */
export function stage(songs) {
  const node = el('div', { class: 'stage' }); let now;
  const set = (s) => { if (now === s) return; now = s; const at = songs.indexOf(s), next = [0, 1, 2, 3].map((i) => songs[(Math.floor(at / 4) * 4 + i) % songs.length]).filter((x, i, l) => x && l.indexOf(x) === i);
    node.replaceChildren(songCard(s, { tag: 'section' }), el('div', { class: 'next4' }, next.map((x) => el('button', { type: 'button', 'aria-label': `${x.title} by ${x.artist}`, 'aria-current': x === s ? 'true' : null, onclick: () => { set(x); player.tune.press(player.songAt(x)); } }, whole(el('img', { alt: '', decoding: 'async', src: x.cover })))))); };
  set(songs[0]);
  node.follow = (it) => { const s = songs.find((x) => x.url === it?.url); if (s) set(s); }; return node;
}
