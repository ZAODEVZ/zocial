// A song over a post. The post performs it: the words move with the sound, the photo breathes with the bass, and going from post to post mixes the songs.
import * as decks from './decks.js';
import { beat, from as cover, shine } from './light.js';
import * as player from './player.js';
import * as songs from './songs.js';
import { btn, el, icon, sheet } from './ui.js';
const calm = matchMedia('(prefers-reduced-motion: reduce)'); let loud = false; // on after someone starts one, and off when they stop one

const parts = (t) => t.split(/(\s+)/).filter(Boolean);
/** Puts every word in its own box so it can move. The words themselves stay the same text. */
function loosen(node) {
  const out = [], w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), all = []; while (w.nextNode()) all.push(w.currentNode);
  for (const t of all) { if (t.parentElement.closest('a')) continue; t.replaceWith(...parts(t.data).map((x) => { if (!x.trim()) return x; const s = el('span', { class: 'mv', textContent: x }); out.push(s); return s; })); }
  return out.slice(0, 80);
}
/** "Title by Artist" at the end of the words says what the song line says already. */
function cutName(node, s) { const t = node.lastChild, name = `${s.title} by ${s.artist}`; if (t?.nodeType === 3 && s.artist && t.data.trimEnd().endsWith(name)) { t.data = t.data.trimEnd().slice(0, -name.length).trimEnd(); if (!node.textContent.trim()) node.hidden = true; } }

/** url: the link with its start. words and pic: what the song plays over. still: it never starts by itself, as when writing. */
export function drop(url, { words = null, pic = null, still = false } = {}) {
  const start = songs.startOf(url) ?? 0, s = player.songAt({ url: songs.bare(url), site: 'SONGCHAINN' }), short = !pic && words && words.textContent.length <= 170;
  const disc = el('span', { class: 'disc' }), key = el('button', { type: 'button', class: 'dkey' }, disc, el('span', { class: 'dico' })), name = el('b', { dir: 'auto' }), by = el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', dir: 'auto' }), say = el('span', { class: 'sr', role: 'status' });
  const bg = el('div', { class: 'dbg', 'aria-hidden': 'true' }), line = el('div', { class: 'dline' }, key, el('div', { class: 'dname' }, name, by), say);
  const box = el('div', { class: `drop ${pic ? 'on-pic' : short ? 'on-words' : words ? 'by-words' : 'alone'}`, 'data-s': 'idle' }, (short || !words) && !pic && bg, pic ? el('div', { class: 'dpic' }, pic, line) : null, words, !pic && line);
  let moving = [], letters = [], lit = null;
  const paint = (st) => { box.dataset.s = st; const go = st === 'playing' || st === 'getting'; key.lastChild.replaceChildren(st === 'getting' ? el('span', { class: 'spin' }) : icon(go ? 'halt' : 'go', true)); key.setAttribute('aria-label', `${go ? 'Stop' : st === 'failed' ? 'Try again:' : 'Play'} ${s.title}${s.artist ? ` by ${s.artist}` : ''}`); say.textContent = st === 'failed' ? 'It would not play' : ''; if (st === 'failed') by.textContent = 'It would not play. Tap to try again.'; else if (s.artist) by.textContent = `${s.artist}, SONGCHAINN`; };
  const still2 = () => { for (const n of [...moving, ...letters]) n.style.transform = ''; box.style.removeProperty('--low'); beat(0); };
  box.state = (st) => { if (st === 'blocked') { loud = false; st = 'idle'; } paint(st); if (st !== 'playing') still2(); else if (lit) shine(lit); };
  box.dance = calm.matches ? null : (b, low) => {
    moving.forEach((n, i) => { const v = b[(i * 5 + 2) % decks.BANDS]; n.style.transform = v > .02 ? `translateY(${(-v * .34).toFixed(3)}em) rotate(${((i % 2 ? 1 : -1) * v * 3).toFixed(2)}deg) scale(${(1 + v * .03).toFixed(3)})` : ''; });
    letters.forEach((n, i) => { const v = b[i % decks.BANDS]; n.style.transform = v > .02 ? `translateY(${(-v * .4).toFixed(3)}em)` : ''; });
    box.style.setProperty('--low', low.toFixed(3)); beat(low);
  };
  box.start = async () => { player.tune.rest(); paint('getting'); box.wanted = true; try { if (!(await player.fill(s))) throw new Error('gone'); } catch { return paint('failed'); } if (box.wanted && box.isConnected) decks.play(s, { from: start }, box); else paint('idle'); };
  box.halt = () => { box.wanted = false; if (decks.now() === box) decks.stop(); else paint('idle'); };
  key.onclick = () => { if (['playing', 'getting'].includes(box.dataset.s)) { loud = false; box.halt(); } else { decks.stop(); loud = !still; box.start(); } };
  paint('idle'); name.textContent = 'A song'; by.textContent = 'SONGCHAINN';
  player.fill(s).then((ok) => {
    if (!ok) return paint('failed');
    if (words) { cutName(words, s); moving = loosen(words); }
    name.replaceChildren(el('span', { class: 'sr', textContent: s.title }), el('span', { 'aria-hidden': 'true' }, letters = [...s.title].map((c) => el('span', { class: 'mv', textContent: c === ' ' ? '\u00a0' : c })))); // read once, as a name
    if (s.cover) { const art = cover(s.cover, { wide: 240 }); disc.replaceChildren(art); art.lastChild.addEventListener('load', () => { lit = art.lamp(); }); if (bg.parentNode) bg.replaceChildren(cover(s.cover, { wide: 480 })); }
    if (box.dataset.s === 'idle') paint('idle');
  }, () => paint('failed'));
  if (!still) box.dataset.live = ''; return box;
}

// ---------- the mix: whichever post is in the middle of the screen plays ----------
let settle, watching = false;
function choose() {
  if (!loud || document.hidden || document.querySelector('dialog[open]')) return;
  const mid = innerHeight * .46, on = decks.now(), inside = (b) => { const r = b.getBoundingClientRect(); return r.height && r.top < innerHeight * .72 && r.bottom > innerHeight * .24 ? Math.abs(Math.max(r.top, Math.min(mid, r.bottom)) - mid) + Math.abs((r.top + r.bottom) / 2 - mid) / 50 : Infinity; };
  let best = null, near = Infinity; for (const b of document.querySelectorAll('.drop[data-live]')) { const d = inside(b); if (d < near) { near = d; best = b; } }
  if (best === on || (best && best.dataset.s === 'getting' && best.wanted)) return;
  if (best && best.dataset.s !== 'failed') { document.querySelectorAll('.drop[data-s=getting]').forEach((b) => { b.wanted = false; }); best.start(); } else if (on?.dataset) decks.stop(.8);
}
export function watch() {
  if (watching) return; watching = true; const soon = (ms) => { clearTimeout(settle); settle = setTimeout(choose, ms); };
  addEventListener('scroll', () => soon(160), { capture: true, passive: true });
  addEventListener('hashchange', () => { if (decks.now()) decks.stop(); soon(700); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) decks.stop(.2); else soon(200); });
  player.onPlay(() => { loud = false; if (decks.now()) decks.stop(); }); // a whole song was started somewhere: that one goes on
}

// ---------- picking one ----------
const clock = player.clock;
/** The crate, then the moment. Gives { kind: 'Drop', title, artist, url, from }, or null. */
export function pick() {
  player.tune.rest(); decks.stop(.2);
  return sheet('Pick a song', (close) => {
    const step = el('div', { class: 'crated' }), head = el('h2', { textContent: 'Flip through the crate' });
    let list = [], shown = [], who = '', timer, middle = null, turn = 0;
    const inp = el('input', { type: 'search', 'aria-label': 'Song or artist', placeholder: 'Song or artist', autocomplete: 'off' }), chips = el('div', { class: 'picks arts', role: 'group', 'aria-label': 'Artists' }), crate = el('div', { class: 'crate', role: 'group', 'aria-label': 'Songs' }), say = el('p', { class: 'hush', role: 'status' });
    const use = el('button', { type: 'button', class: 'act', textContent: 'Use this one', disabled: true, onclick: () => middle && moment(middle.song) });
    const rec = (s) => { const b = el('button', { type: 'button', class: 'rec', 'aria-label': `${s.title} by ${s.artist}` }, el('span', { class: 'sleeve' }, cover(s.cover, { wide: 480 })), el('b', { dir: 'auto', textContent: s.title }), el('small', { dir: 'auto', textContent: s.artist })); b.song = s; b.state = (st) => { b.dataset.s = st; if (st === 'failed') say.textContent = 'That one would not play here. Flip to the next.'; }; b.dance = calm.matches ? null : (x, low) => b.style.setProperty('--low', low.toFixed(3)); b.onclick = () => { if (b === middle) { if (b.dataset.s === 'playing') decks.stop(); else hear(b); } else b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); }; return b; };
    const hear = (b) => { say.textContent = ''; decks.play(b.song, { at: .3 }, b); };
    const more = () => { const at = crate.children.length; crate.append(...shown.slice(at, at + 14).map(rec)); };
    const look = () => { // which one is in front
      const c = crate.getBoundingClientRect(), x = c.left + c.width / 2; let best = null, d = Infinity; for (const b of crate.children) { const r = b.getBoundingClientRect(), n = Math.abs(r.left + r.width / 2 - x); if (n < d) { d = n; best = b; } }
      if (best && [...crate.children].indexOf(best) > crate.children.length - 6) more();
      if (best === middle) return; middle?.classList.remove('front'); middle = best; best?.classList.add('front'); use.disabled = !best; clearTimeout(timer); if (best) timer = setTimeout(() => step.isConnected && middle === best && !step.dataset.moment && hear(best), 260);
    };
    crate.onscroll = look;
    crate.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = d > 0 ? middle?.nextElementSibling : middle?.previousElementSibling; n?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); n?.focus({ preventScroll: true }); };
    const fill = () => { shown = songs.match(who ? list.filter((s) => s.artist === who) : list, inp.value); crate.replaceChildren(); middle = null; more(); crate.scrollLeft = 0; say.textContent = shown.length ? '' : 'Nothing by that name. Try fewer words.'; use.disabled = !shown.length; if (!shown.length) decks.stop(.3); requestAnimationFrame(look); };
    const people = () => chips.replaceChildren(...['', ...songs.artists(list)].map((a) => el('button', { type: 'button', 'aria-pressed': String(a === who), textContent: a || 'Everyone', onclick: (e) => { who = a; for (const b of chips.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); fill(); } })));
    let typing; inp.oninput = () => { clearTimeout(typing); typing = setTimeout(() => { if (who) { who = ''; people(); } fill(); }, 300); };
    const crateView = () => { delete step.dataset.moment; head.textContent = 'Flip through the crate'; step.replaceChildren(el('label', { class: 'field' }, icon('find'), inp), chips, crate, say, use); };
    const load = async () => { const mine = ++turn; say.textContent = 'Getting the songs'; crate.replaceChildren(...Array.from({ length: 3 }, () => el('div', { class: 'rec bone', 'aria-hidden': 'true' }, el('span', { class: 'sleeve' }), el('i')))); try { const l = await songs.all(); if (mine !== turn || !step.isConnected) return; list = l; people(); fill(); } catch (e) { console.warn(e); crate.replaceChildren(btn('Try again', load, 'white')); say.textContent = 'The songs did not load. Check your connection.'; } };

    /** It plays, and they tap when it hits. */
    function moment(s) {
      step.dataset.moment = '1'; clearTimeout(timer); head.textContent = 'Tap when it hits'; let from = null, st = 'getting', raf;
      const big = el('button', { type: 'button', class: 'hits' }, el('span', { class: 'disc' }, cover(s.cover, { wide: 480 })), el('span', { class: 'hring' })), told = el('p', { class: 'told', role: 'status' }), at = el('input', { type: 'range', min: 0, max: 1000, value: 0, step: 1, 'aria-label': 'Place in the song' }), t = el('span', { class: 'left2' }), mark = el('i', { class: 'mark', hidden: true });
      const done = el('button', { type: 'button', class: 'act', textContent: 'Put it on my post', onclick: () => close({ kind: 'Drop', site: 'SONGCHAINN', title: s.title, artist: s.artist, url: s.url, from: from ?? 0 }) });
      const paint = () => { big.setAttribute('aria-label', st === 'failed' ? 'Try again' : 'Tap when it hits'); told.replaceChildren(...(st === 'failed' ? ['It would not play. Tap to try again.'] : from === null ? [el('b', { textContent: s.title }), 'Tap the record at the part you want. Or start it from the top.'] : [el('b', { textContent: `Starts at ${clock(from)}` }), 'Tap again if another part is better.'])); done.textContent = from === null ? 'Start from the top' : 'Put it on my post'; };
      const me = { state: (x) => { st = x; big.dataset.s = x; paint(); }, dance: calm.matches ? null : (b, low) => big.style.setProperty('--low', low.toFixed(3)) };
      const tick = () => { if (!big.isConnected) return cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); const v = decks.time(); if (!at.held && v.long) at.value = v.now / v.long * 1000; const w = v.long ? `${clock(v.now)} / ${clock(v.long)}` : ''; if (t.textContent !== w) t.textContent = w; if (from !== null && v.long) mark.style.left = `${from / v.long * 100}%`; };
      at.onpointerdown = () => { at.held = true; }; at.onpointerup = at.onpointercancel = () => { at.held = false; }; at.oninput = () => decks.seek(at.value / 1000 * decks.time().long);
      big.onclick = () => { if (st === 'failed' || decks.now() !== me) return decks.play(s, { from: from ?? 0 }, me); if (st !== 'playing') return; from = Math.max(0, Math.floor(decks.time().now - .25)); mark.hidden = false; decks.keepFrom(from); decks.seek(from); navigator.vibrate?.(25); big.classList.remove('hit1'); void big.offsetWidth; big.classList.add('hit1'); paint(); };
      step.replaceChildren(big, told, el('div', { class: 'track' }, el('div', { class: 'rail' }, mark, at), t), done, btn('Back to the crate', () => { decks.stop(.3); crateView(); fill(); }, 'plain'));
      decks.play(s, { from: 0 }, me); tick(); big.focus({ preventScroll: true });
    }
    crateView(); load(); return [head, step];
  }).then((v) => { decks.stop(.4); return v; });
}
