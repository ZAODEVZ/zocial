// The home feed: posts on Base, posts from ZAO channels on Farcaster, songs you can play and WaveWarZ battles, in one list.
// Everything here is public and only read. Liking or answering a Farcaster post opens it on Farcaster.
import * as base from './base.js';
import { attached } from './attach.js';
import { all, has, note, toggle } from './device.js';
import { beat, room, sealLight, shine, whole } from './light.js';
import { forToday, mix, takeTurns } from './mix.js';
import * as player from './player.js';
import * as snap from './snap.js';
import { songCard, stage } from './songcard.js';
import { ago, clean, pieces, songOf } from './text.js';
import { named } from './names.js';
import { $, btn, el, icon, option, round, seal, sheet, toast } from './ui.js';
const CHANNELS = ['zao', 'wavewarz'], calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 1240px)');
export const KINDS = [['latest', 'Everything', '#/'], ['music', 'Music', '#/music'], ['people', 'People', '#/people'], ['battles', 'Battles', '#/battles'], ['base', 'On Base', '#/base'], ['following', 'Following', '#/following']];
const when = (t) => ago(t).replace(' ago', ''), later = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
const near = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { near.unobserve(e.target); e.target.start(); } }, { rootMargin: '700px' });

/** app: { main, go, me, card, ready, share, none, broken, tabs, bones, isGone, hidden } from app.js */
export function make(app) {
  const { main } = app; let songs = [], battles = [], got = null, gotAt = 0, side = null; room();
  const face = (p, c = '') => { const n = el('span', { class: `face ${c}` }, el('b', { 'aria-hidden': 'true', textContent: [...(p?.name || '?')][0] })); if (p?.face) { const i = el('img', { alt: '', decoding: 'async', loading: 'lazy', src: p.face }); i.onerror = () => i.remove(); n.append(i); } return n; };
  const hiddenOne = (c) => app.hidden.people.has(`fid:${c.fid}`) || app.hidden.posts.has(c.key) || has('muted', `fid:${c.fid}`);

  // ---------- one thing in the list ----------
  function frame(src, name) {
    const img = el('img', { alt: `Picture from ${name}`, decoding: 'async' }), box = el('a', { class: 'pic2 coming', href: src, target: '_blank', rel: 'noopener noreferrer nofollow', 'aria-label': 'Open the picture' }, whole(img));
    img.onload = () => { box.style.setProperty('--r', (img.naturalWidth / img.naturalHeight).toFixed(4)); box.classList.remove('coming'); };
    img.onerror = () => box.remove(); box.start = () => { img.src = src; }; near.observe(box); box.img = img; return box;
  }
  const tag = (t, c) => el('span', { class: `tag ${c}`, textContent: t });
  const by = (pic, name, sub, right) => el('header', { class: 'by' }, pic, el('div', {}, el('b', { dir: 'auto', textContent: name }), el('small', { textContent: sub })), right);
  /** Big words when there are few of them. Each word comes in by itself. */
  function says(text, big) {
    const n = el('p', { class: 'says2', dir: 'auto' }); let i = 0;
    for (const x of pieces(text)) { if (x.url) n.append(el('a', { class: 'out', href: x.url, target: '_blank', rel: 'noopener noreferrer nofollow ugc', textContent: x.text })); else if (!big) n.append(x.text); else for (const w of x.text.split(/(\s+)/)) { if (!w.trim()) n.append(w); else { const s = el('span', { textContent: w }); s.style.setProperty('--i', i++); n.append(s); } } }
    if (big) n.style.setProperty('--z', `${text.length < 28 ? 62 : text.length < 70 ? 46 : 34}px`); return n;
  }
  function castActs(c) {
    const page = snap.pageOf(c), open = (k, label) => el('a', { href: page, target: '_blank', rel: 'noopener noreferrer', 'aria-label': label }, icon(k)), key = `c:${c.key}`;
    const love = open('love', 'Like it on Farcaster'), talk = open('talk', 'Answer on Farcaster'), crowd = el('div', { class: 'crowd', role: 'img', hidden: true });
    const keep = el('button', { type: 'button', 'aria-label': 'Save', 'aria-pressed': String(has('saved', key)), onclick: () => { const on = toggle('saved', key); keep.setAttribute('aria-pressed', String(on)); toast(on ? 'Saved on this device' : 'Not saved any more'); } }, icon('keep'));
    const n = el('div', { class: 'acts' }, love, talk, el('button', { type: 'button', 'aria-label': 'Share', onclick: () => app.share({ words: c.words ?? c.text, url: page, more: (close) => option('hide', 'Hide this person', 'Only for you, on this device', () => { close(); toggle('muted', `fid:${c.fid}`); app.show(); }) }) }, icon('send')), keep, crowd);
    n.start = async () => {
      try {
        const t = await snap.talk(c); if (t.answers) { talk.append(String(t.answers)); talk.setAttribute('aria-label', `Answer on Farcaster. ${t.answers} so far`); }
        if (!t.likes.length) return; const first = await Promise.all(t.likes.slice(0, 4).map((f) => snap.person(f).catch(() => null)));
        crowd.append(...first.filter(Boolean).map((p, i) => { const f = face(p); f.style.setProperty('--i', i); return f; }), el('b', { textContent: String(t.likes.length) })); crowd.setAttribute('aria-label', t.likes.length === 1 ? '1 like' : `${t.likes.length} likes`); crowd.hidden = false;
      } catch { /* the post still reads fine without them */ }
    };
    near.observe(n); return n;
  }
  /** A post from Farcaster. who: { name, handle, face } */
  function castCard(c, who) {
    const pic = snap.pictureOf(c), links = [...new Set(c.links.filter((l) => !snap.isPicture(l)))], bare = (u) => u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');
    const inside = attached([...links, ...pieces(c.words).filter((x) => x.url).map((x) => x.url)].join(' ')); // a song or a post from another app shows as itself
    let text = c.words; for (const l of links) text = text.replace(l, ''); if (inside) text = text.replace(inside.text, ''); text = clean(text.replace(/[ \t]+/g, ' '));
    const big = !pic && !inside && text.length < 130, link = !inside && links.find((l) => !text.includes(bare(l)) && !/^https:\/\/(farcaster\.xyz|warpcast\.com)\//.test(l));
    const f = face(who), n = el('article', { class: `post2 cast ${big && text ? 'loud2' : pic || inside ? '' : 'talk2'}`, 'data-cast': c.key }, by(f, who.name, `${who.handle ? `@${who.handle}, ` : ''}${when(c.at)}`, tag('Farcaster', 'far')),
      pic && frame(pic, who.name), inside?.node, text && says(text, big), link && el('a', { class: 'lnk', href: link, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, icon('up'), el('span', { textContent: bare(link) })), castActs(c));
    n.light = () => { const i = $('.pic2 img, .zs img, .sp-art img', n) || $('.face img', n); return i?.naturalWidth ? i : null; }; n.kind = 'cast'; n.fid = c.fid; return n;
  }
  function battleCard(b) {
    const [x, y] = b.sides, all2 = x.sol + y.sol, half = (s, c) => { const i = el('img', { alt: '', decoding: 'async', src: s.cover }); i.onerror = () => i.remove(); return el('div', { class: `half ${c}` }, i); };
    const name = (s, i) => el('div', { class: b.won === i ? 'won' : '' }, el('b', { dir: 'auto', textContent: s.artist }), b.won === i && el('strong', { textContent: b.votes ? `Won, fans ${b.votes[i - 1]} to ${b.votes[2 - i]}` : 'Won' }), el('small', { textContent: `${s.sol.toFixed(3)} SOL traded` }));
    const ring = el('div', { class: 'ring' }, half(x, 'a'), half(y, 'b'), el('div', { class: 'names' }, name(x, 1), name(y, 2))); ring.style.setProperty('--to', all2 ? Math.round(44 + x.sol / all2 * 12) : 50);
    const n = el('article', { class: 'post2 fight' }, by('', `${x.song} against ${y.song}`, b.live ? 'Battle, live now' : `Battle, ${when(b.at)}`, tag('WaveWarZ', 'ww')), ring,
      el('div', { class: 'acts' }, el('a', { class: 'lnk', href: b.url, target: '_blank', rel: 'noopener noreferrer' }, icon('up'), el('span', { textContent: b.live ? 'Watch the battle' : 'See the battle' })), el('button', { type: 'button', 'aria-label': 'Share', onclick: () => app.share({ words: `${x.song} by ${x.artist} against ${y.song} by ${y.artist} on WaveWarZ`, url: b.url }) }, icon('send'))));
    n.light = () => { const i = $(b.won === 2 ? '.b img' : '.a img', n); return i?.naturalWidth ? i : null; }; n.kind = 'battle'; return n;
  }
  const songPost = (s) => songCard(s, { foot: el('div', { class: 'acts' }, el('button', { type: 'button', 'aria-label': 'Say something about it', onclick: () => { note('draft', `${s.title} by ${s.artist} ${s.url}`.slice(0, 270)); app.go('#/write'); } }, icon('talk')), el('button', { type: 'button', 'aria-label': 'Share', onclick: () => app.share({ words: `${s.title} by ${s.artist}`, url: s.url }) }, icon('send'))) });
  function baseCard(p) { const n = app.card(p); n.kind = 'base'; n.light = () => $('.shot img', n) || sealLight(p.author); return n; }
  const put = (it) => (it.cast ? castCard(it.cast, it.who) : it.post ? baseCard(it.post) : it.song ? songPost(it.song) : battleCard(it.battle));

  // ---------- where it comes from ----------
  const quiet = () => base.chain.practice && !base.cfg.real; // practice asks nobody outside this computer
  async function lists() { if (!base.cfg.api) return; const r = await fetch(`${base.cfg.api}/feed`, { signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error('feed'); const x = await r.json(); songs = forToday(x.songs); battles = x.battles; }
  async function dressed(casts) { return (await Promise.all(casts.map(async (c) => { const who = await snap.person(c.fid).catch(() => null); return who && { at: c.at, cast: { ...c, words: await snap.withNames(c) }, who }; }))).filter(Boolean); }
  /** Everything for one visit, kept for two minutes. Any part may fail: the others still show. */
  function gather() {
    if (got && Date.now() - gotAt < 120_000) return got; gotAt = Date.now();
    const parts = { base: base.cfg.address ? base.read('latest', [0n, 20n]).then(app.ready) : Promise.resolve([]), casts: quiet() ? Promise.resolve([]) : snap.newest(CHANNELS), lists: lists() };
    got = Promise.allSettled(Object.values(parts)).then(([b, c, l]) => { const down = [b, c, l].filter((x) => x.status === 'rejected'); for (const d of down) console.warn(d.reason); if (down.length === 3) throw b.reason; if (down.length) gotAt = 0; return { posts: b.value ?? [], casts: c.value ?? [], down: { base: b.status === 'rejected', casts: c.status === 'rejected', lists: l.status === 'rejected' } }; });
    got.catch(() => { got = null; }); return got;
  }

  // ---------- the list on the page ----------
  let cur = null, due = false, y0 = 0;
  function look() {
    due = false; const l = $('.list2'); if (!l) return; const mid = innerHeight * .46; let best = null, far = 1e9;
    for (const n of l.children) { if (!n.light) continue; const r = n.getBoundingClientRect(); if (r.bottom < -600) continue; if (r.top > innerHeight + 200) break; if (r.top < innerHeight * .82 && r.bottom > 60) n.classList.add('go'); const d = r.top > mid ? r.top - mid : r.bottom < mid ? mid - r.bottom : 0; if (d < far) { far = d; best = n; } }
    if (best !== cur) { cur?.classList.remove('here'); cur = best; cur?.classList.add('here'); } if (cur) shine(cur.light());
  }
  const soon = () => { if (!due) { due = true; requestAnimationFrame(look); } };
  addEventListener('scroll', () => { soon(); const y = scrollY; if (Math.abs(y - y0) > 8) { $('.top')?.classList.toggle('away', y > y0 && y > 120 && Boolean($('.kinds'))); y0 = y; } }, { passive: true }); addEventListener('resize', soon);
  setInterval(() => { if (!document.hidden) look(); }, 900); // a picture that has just arrived can light the room too
  let glow = 0; setInterval(() => { if (document.hidden) return; const v = calm.matches ? 0 : player.tune.level || 0; if (v || glow > .01) beat(glow = glow * .6 + v * .4); }, 50);
  player.onEnd((s) => { const i = songs.findIndex((x) => x.url === s.url); if (i >= 0) player.tune.press(asSong(songs[(i + 1) % songs.length])); });
  player.onChange((s) => side?.follow(s));
  const asSong = (s) => { const it = player.songAt(s); for (const k of ['title', 'artist', 'cover', 'audio']) it[k] ||= s[k]; return it; };

  function fill(box, items, stale, end) {
    let at = 0; const more = el('div', { class: 'more2' });
    const step = () => { if (stale()) return; const next = items.slice(at, at += 7).map(put); more.before(...next); if (at >= items.length) { more.replaceWith(end); watch.disconnect(); } else later(() => { watch.unobserve(more); watch.observe(more); }); look(); };
    const watch = new IntersectionObserver((l) => { if (l.some((e) => e.isIntersecting)) step(); }, { rootMargin: '1200px' });
    box.replaceChildren(more); step(); return { all: () => { while (at < items.length) step(); } };
  }
  function people(posts, jump) {
    const l = [], had = new Set(), me = app.me(); for (const p of posts) { const k = p.cast ? `f${p.cast.fid}` : p.post.author.toLowerCase(); if (!had.has(k) && k !== me?.toLowerCase()) { had.add(k); l.push(p); } }
    const row = el('div', { class: 'faces2', role: 'group', 'aria-label': 'People here' }, l.slice(0, 16).map((p) => el('button', { type: 'button', onclick: () => jump(p) }, el('span', { class: `f ${Date.now() / 1000 - p.at < 172_800 ? 'new' : ''}` }, p.cast ? face(p.who) : seal(p.post.author)), el('b', { textContent: p.cast ? p.who.name.split(/[ |]/)[0] : named(p.post.author) }))));
    let by1 = !calm.matches, x = 0, d = 1; for (const e of ['pointerdown', 'wheel', 'focusin']) row.addEventListener(e, () => { by1 = false; }, { passive: true });
    const t = setInterval(() => { if (!row.isConnected && x) return clearInterval(t); if (!by1 || document.hidden || scrollY > 140) return; const m = row.scrollWidth - row.clientWidth; if (m < 4) return; x += d * .6; if (x > m || x < 0) d *= -1; row.scrollLeft = x; }, 33);
    return el('div', { class: 'people2' }, el('a', { class: 'mine2', href: '#/write' }, el('span', { class: 'f' }, me ? seal(me) : face({ name: 'Z', face: 'icon-192.png' }), el('i', {}, icon('plus'))), el('b', { textContent: 'Write' })), row);
  }
  async function page(r, stale) {
    const kind = r.page, box = el('section', { class: 'list2', 'aria-label': 'Posts' }), top = el('div'); cur = null;
    main.replaceChildren(app.tabs(kind, top), box); box.replaceChildren(...app.bones());
    let g; try { g = await gather(); } catch (e) { if (!stale()) box.replaceChildren(app.broken(e, () => app.show())); return; } if (stale()) return;
    const casts = kind === 'music' ? g.casts.filter((c) => c.links.some((l) => songOf(l))) : kind === 'battles' ? [] : g.casts, mineOnly = kind === 'music' ? g.posts.filter((p) => songOf(p.text)) : kind === 'battles' ? [] : g.posts;
    const posts = takeTurns([...(await dressed(casts.filter((c) => !hiddenOne(c)))), ...mineOnly.filter((p) => !app.isGone(p)).map((p) => ({ at: Number(p.time), post: p }))].sort((a, b) => b.at - a.at), (p) => (p.cast ? p.cast.fid : p.post.author)); if (stale()) return;
    const S = songs.map((song) => ({ song })), B = battles.map((battle) => ({ battle })), items = kind === 'music' ? mix(posts, S, [], { song: true }) : kind === 'people' ? posts : kind === 'battles' ? B : mix(posts, S.slice(wide.matches ? 1 : 0), B, { song: !wide.matches });
    if (!items.length) return box.replaceChildren(Object.values(g.down).some(Boolean) ? app.broken(new Error('nothing came'), () => app.show()) : app.none(kind === 'battles' ? 'No battles right now.' : 'Nothing here yet.', kind === 'battles' ? 'When artists go head to head on WaveWarZ, it shows here.' : 'The first posts will show here.', btn('Write something', () => app.go('#/write'), 'gold')));
    const l = fill(box, items, stale, el('p', { class: 'end2', textContent: 'That is everything for now.' }));
    const jump = (p) => { const find = () => (p.cast ? $(`[data-cast="${p.cast.key}"]`, box) : $(`[data-post="${p.post.id}"]`, box)); if (!find()) l.all(); find()?.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' }); };
    if (['latest', 'people'].includes(kind) && posts.length) top.replaceChildren(people(posts, jump));
    if (kind === 'latest' || kind === 'people') listen(box, posts, stale);
  }
  /** Someone posted while you were reading: a small face comes down. Nothing moves until you tap it. */
  function listen(box, posts, stale) {
    if (quiet()) return; let newest = posts.find((p) => p.cast)?.at ?? 0, wait = [];
    const pill = el('button', { type: 'button', class: 'fresh2', onclick: () => { pill.classList.remove('in'); for (const p of wait.splice(0).reverse()) { const n = put(p); n.classList.add('born', 'go'); box.prepend(n); } scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); look(); } }); main.append(pill);
    const t = setInterval(async () => {
      if (stale()) return clearInterval(t); if (document.hidden) return;
      try { const l = (await snap.newest(CHANNELS, 5)).filter((c) => c.at > newest && !hiddenOne(c)); if (!l.length || stale()) return; newest = l[0].at; wait = [...(await dressed(l)), ...wait]; if (!wait.length || stale()) return; pill.replaceChildren(face(wait[0].who), el('span', { textContent: wait.length === 1 ? `${wait[0].who.name} just posted` : `${wait.length} new posts` })); pill.classList.add('in'); gotAt = 0; } catch { /* next time */ }
    }, 60_000);
  }
  /** The big player at the side, on a wide screen. */
  async function aside(node) { await gather().catch(() => {}); if (!songs.length) return false; side = stage(songs); if (player.tune.song) side.follow(player.tune.song); node.replaceChildren(side); return true; }
  /** Farcaster posts saved on this device. */
  async function saved(stale) {
    const keys = all('saved').filter((k) => k.startsWith('c:')).map((k) => k.slice(2)); if (!keys.length || quiet()) return [];
    const l = (await Promise.all(keys.slice(0, 40).map((k) => snap.one(k).catch(() => null)))).filter(Boolean), d = await dressed(l); return stale() ? [] : d.map(put);
  }
  return { page, aside, saved, look };
}
