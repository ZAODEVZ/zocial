// The home feed: posts on Base, posts from ZAO channels on Farcaster, songs you can play and WaveWarZ battles, in one list.
// Everything here is public and only read. Liking or answering a Farcaster post opens it on Farcaster.
import * as base from './base.js';
import { attached } from './attach.js';
import { all, has, note, toggle } from './device.js';
import { beat, from, room, sealLight, shine } from './light.js';
import * as music from './music.js';
import { forToday, mix, takeTurns } from './mix.js';
import * as player from './player.js';
import * as snap from './snap.js';
import { small } from './snap.js';
import { songCard, stage } from './songcard.js';
import { ago, clean, pieces, songOf } from './text.js';
import { tag as nameOf } from './profile.js';
import { $, btn, el, icon, option, round, seal, sheet, toast } from './ui.js';
const CHANNELS = ['zao', 'wavewarz'], calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 1240px)');
export const KINDS = [['latest', 'Everything', '#/'], ['music', 'Music', '#/music'], ['people', 'People', '#/people'], ['battles', 'Battles', '#/battles'], ['base', 'On Base', '#/base'], ['following', 'Following', '#/following']];
const when = (t) => ago(t).replace(' ago', ''), later = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
const near = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { near.unobserve(e.target); e.target.start(); } }, { rootMargin: '700px' });

/** app: { main, go, me, card, ready, share, none, broken, tabs, bones, isGone, hidden } from app.js */
export function make(app) {
  const { main } = app; let songs = [], battles = [], got = null, gotAt = 0, side = null, tell = () => {}; room();
  const face = (p, c = '') => { const n = el('span', { class: `face ${c}` }, el('b', { 'aria-hidden': 'true', textContent: [...(p?.name || '?')][0] })); if (p?.face) { const i = el('img', { alt: '', decoding: 'async', loading: 'lazy', src: p.face }); i.onerror = () => i.remove(); n.append(i); } return n; }; // a letter stands in when there is no picture
  const hiddenOne = (c) => app.hidden.people.has(`fid:${c.fid}`) || app.hidden.posts.has(c.key) || has('muted', `fid:${c.fid}`);

  // ---------- one thing in the list ----------
  function frame(src, name) {
    const pic = from(src, { wide: 1100, wait: true, stranger: true, alt: `Picture from ${name}`, gone: () => box.remove() }), img = pic.lastChild, box = el('a', { class: 'pic2 coming', href: src, target: '_blank', rel: 'noopener noreferrer nofollow', 'aria-label': 'Open the picture' }, pic);
    img.addEventListener('load', () => { box.style.setProperty('--r', (img.naturalWidth / img.naturalHeight).toFixed(4)); box.classList.remove('coming'); }); box.start = pic.start; box.lamp = pic.lamp; near.observe(box); return box;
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
    const far = c.net === 'Farcaster', page = snap.pageOf(c), key = `c:${c.key}`, s = app.snap(), m = s.mineOn(), flip = (k, label, on, f) => { const b = el('button', { type: 'button', 'aria-label': label, 'aria-pressed': String(Boolean(on)), onclick: () => f(c, b) }, icon(k)); return b; };
    const love = flip('love', 'Like', m?.like.has(c.key), s.like), again = flip('again', 'Repost', m?.repost.has(c.key), s.repost), talk = el('a', { href: `#/${far ? 'fcast' : 'cast'}/${c.key}`, 'aria-label': 'Answers' }, icon('talk')), crowd = el('div', { class: 'crowd', role: 'img', hidden: true });
    const keep = el('button', { type: 'button', 'aria-label': 'Save', 'aria-pressed': String(has('saved', key)), onclick: () => { const on = toggle('saved', key); keep.setAttribute('aria-pressed', String(on)); toast(on ? 'Saved on this device' : 'Not saved any more'); } }, icon('keep'));
    love.classList.toggle('loved', Boolean(m?.like.has(c.key))); again.classList.toggle('did', Boolean(m?.repost.has(c.key)));
    const n = el('div', { class: 'acts' }, !far && love, talk, !far && again, far && el('a', { href: page, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Like or answer on Farcaster' }, icon('out')), el('button', { type: 'button', 'aria-label': 'Share', onclick: () => app.share({ words: c.words ?? c.text, url: page, more: (close) => [option('out', 'Open on Farcaster', '', () => { close(); open(page, '_blank', 'noopener'); }), s.isMine(c) && !far ? option('shut', 'Delete it', 'Takes your post off Hypersnap', () => { close(); s.remove(c, () => n.closest('.cast')?.remove()); }) : option('hide', 'Hide this person', 'Only for you, on this device', () => { close(); toggle('muted', `fid:${c.fid}`); app.show(); })] }) }, icon('send')), keep, crowd);
    n.start = async () => {
      try {
        const t = await snap.talk(c); if (t.answers) { talk.append(String(t.answers)); talk.setAttribute('aria-label', `Answers. ${t.answers} so far`); }
        if (!t.likes.length) return; const first = await Promise.all(t.likes.filter((f) => !app.hidden.people.has(`fid:${f}`) && !has('muted', `fid:${f}`)).slice(0, 4).map((f) => snap.person(f).catch(() => null)));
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
    const f = face(who), n = el('article', { class: `post2 cast ${big && text ? 'loud2' : pic || inside ? '' : 'talk2'}`, 'data-cast': c.key }, by(el('button', { type: 'button', class: 'facebtn', 'aria-label': `About ${who.name}`, onclick: () => app.snap().person(c, who) }, f), who.name, `${who.handle ? `@${who.handle}, ` : ''}${when(c.at)}`, c.net === 'Hypersnap' ? tag('Hypersnap', 'hyper') : tag('Farcaster', 'far')),
      ...(inside?.over ? [inside.over({ words: text ? says(text, false) : null, pic: pic ? frame(pic, who.name) : null })] : [pic && frame(pic, who.name), inside?.node, text && says(text, big)]), link && el('a', { class: 'lnk', href: link, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, icon('up'), el('span', { textContent: bare(link) })), castActs(c));
    n.light = () => { const p = $('.pic2', n)?.lamp(); if (p) return p; const i = $('.sp-art img', n) || $('.face img', n); return i?.naturalWidth ? i : null; }; n.kind = 'cast'; n.fid = c.fid; return n;
  }
  function battleCard(b) {
    const [x, y] = b.sides, all2 = x.sol + y.sol, half = (s, c) => { const pic = from(s.cover, { wide: 480, more: [() => s.link && music.lookup(s.link).then((t) => small(t?.cover, 480)), () => small(s.face, 480)] }), h = el('div', { class: `half ${c}` }, pic); h.lamp = pic.lamp; return h; }; // Audius moves its covers about, so ask it again, then show the artist
    const name = (s, i) => el('div', { class: b.won === i ? 'won' : '' }, el('b', { dir: 'auto', textContent: s.artist }), b.won === i && el('strong', { textContent: b.votes ? `Won, fans ${b.votes[i - 1]} to ${b.votes[2 - i]}` : 'Won' }), el('small', { textContent: `${s.sol.toFixed(3)} SOL traded` }));
    const ring = el('div', { class: 'ring' }, half(x, 'a'), half(y, 'b'), el('div', { class: 'names' }, name(x, 1), name(y, 2))); ring.style.setProperty('--to', all2 ? Math.round(44 + x.sol / all2 * 12) : 50);
    const n = el('article', { class: 'post2 fight' }, by('', `${x.song} against ${y.song}`, b.live ? 'Battle, live now' : `Battle, ${when(b.at)}`, tag('WaveWarZ', 'ww')), ring,
      el('div', { class: 'acts' }, el('a', { class: 'lnk', href: b.url, target: '_blank', rel: 'noopener noreferrer' }, icon('up'), el('span', { textContent: b.live ? 'Watch the battle' : 'See the battle' })), el('button', { type: 'button', 'aria-label': 'Share', onclick: () => app.share({ words: `${x.song} by ${x.artist} against ${y.song} by ${y.artist} on WaveWarZ`, url: b.url }) }, icon('send'))));
    n.light = () => $(b.won === 2 ? '.half.b' : '.half.a', n).lamp(); n.kind = 'battle'; return n;
  }
  const songPost = (s) => songCard(s, { foot: el('div', { class: 'acts' }, el('button', { type: 'button', 'aria-label': 'Say something about it', onclick: () => { note('draft', [note('draft').trim(), `${`${s.title} by ${s.artist}`.slice(0, Math.max(20, 270 - s.url.length))} ${s.url}`].filter(Boolean).join('\n')); app.go('#/write'); } }, icon('talk')), el('button', { type: 'button', 'aria-label': 'Share', onclick: () => app.share({ words: `${s.title} by ${s.artist}`, url: s.url }) }, icon('send'))) });
  function baseCard(p) { const n = app.card(p); n.kind = 'base'; n.light = () => $('.shot img', n) || sealLight(p.author); return n; }
  /** A Farcaster post whose writer is still being asked for keeps its place with bones. */
  function castSoon(it) {
    if (it.who) return castCard(it.cast, it.who);
    const n = el('article', { class: 'post2 cast bone', 'data-cast': it.cast.key }, el('div', { class: 'by' }, el('span', { class: 'face' }), el('div', {}, el('i'))), el('i'), el('i')); n.light = () => null; n.kind = 'cast';
    dressed([it.cast]).then(([d]) => { if (!d) return n.remove(); Object.assign(it, d); const c = castCard(it.cast, it.who); c.className += ` ${n.classList.contains('go') ? 'go' : ''}`; n.now = c; n.replaceWith(c); soon(); }); return n;
  }
  const put = (it) => (it.cast ? castSoon(it) : it.post ? baseCard(it.post) : it.song ? songPost(it.song) : battleCard(it.battle));

  // ---------- where it comes from ----------
  const quiet = () => base.chain.practice && !base.cfg.real; // practice asks nobody outside this computer
  const kept = (() => { try { const k = JSON.parse(note('feed')); return Array.isArray(k?.songs) && Array.isArray(k?.battles) && Array.isArray(k?.casts) && Date.now() - k.at < 864e5 ? k : null; } catch { return null; } })(); // what was here in the last day, to open with at once
  async function lists() { if (!base.cfg.api) return null; const r = await fetch(`${base.cfg.api}/feed`, { signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error('feed'); return r.json(); }
  async function dressed(casts) { return (await Promise.all(casts.map(async (c) => { const who = await snap.person(c.fid).catch(() => null); return who && { at: c.at, cast: { ...c, words: await snap.withNames(c) }, who }; }))).filter(Boolean); }
  const setLists = (x) => { if (!x) return; songs = forToday(x.songs); battles = x.battles; };
  /** Everything for one visit, kept for two minutes. Each part shows as soon as it is here, and any part may fail. */
  function gather() {
    if (got && Date.now() - gotAt < 120_000) return got; gotAt = Date.now();
    const g = { posts: got?.posts ?? [], casts: got?.casts ?? (quiet() ? [] : kept?.casts ?? []), down: 0, left: 3 }; if (!songs.length && !quiet() && kept) setLists(kept);
    const part = (p, use) => p.then(use, (e) => { console.warn(e); g.down++; gotAt = 0; }).then(() => { g.left--; tell(g); });
    g.all = Promise.all([part(base.cfg.address ? base.read('latest', [0n, 20n]).then(app.ready) : Promise.resolve([]), (x) => { g.posts = x; }), part(quiet() ? Promise.resolve([]) : snap.newest(CHANNELS), (x) => { g.casts = x; }), part(lists(), setLists)])
      .then(() => { if (!quiet() && !g.down) try { note('feed', JSON.stringify({ at: Date.now(), casts: g.casts.slice(0, 40), songs, battles })); } catch { /* no room on this device */ } });
    return (got = g);
  }

  // ---------- the list on the page ----------
  let cur = null, due = false, y0 = 0; const ones = new Map(); // one object for each Farcaster post, so its writer is asked for once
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

  const keyOf = (it) => (it.cast ? it.cast.key : it.post ? `b${it.post.id}` : it.song ? it.song.url : it.battle.url);
  /** Puts things on the page a few at a time, as someone gets near the end. set() takes a newer list: at the top it takes over, further down only what comes next changes. */
  function filler(box, stale) {
    const made = new Map(), more = el('div', { class: 'more2' }); let items = [], at = 0, done = false, last = null;
    const node = (it) => { const k = keyOf(it); let n = made.get(k); if (n?.now) n = n.now; if (!n) n = put(it); made.set(k, n); return n; };
    const step = () => { if (stale()) return; const next = items.slice(at, at += 7).map(node); more.before(...next); if (at >= items.length && done) { last ??= el('p', { class: 'end2', textContent: 'That is everything for now.' }); more.after(last); more.hidden = true; } else later(() => { watch.unobserve(more); watch.observe(more); }); look(); };
    const watch = new IntersectionObserver((l) => { if (at < items.length && l.some((e) => e.isIntersecting)) step(); }, { rootMargin: '1200px' });
    const show = new Set(), current = () => [...box.children].filter((n) => n !== more && n !== last);
    return { all: () => { while (at < items.length) step(); }, set(list, finished) {
      done = finished; const first = !more.isConnected; if (first) box.replaceChildren(more);
      if (first || scrollY < 160) { const count = Math.max(7, at); items = list; const want = items.slice(0, count).map(node); for (const n of current()) if (!want.includes(n)) n.remove(); let spot = box.firstChild; for (const n of want) { if (n === spot) spot = spot.nextSibling; else box.insertBefore(n, spot); } at = want.length; }
      else { const here = new Set(current()), old = items.slice(0, at).filter((it) => here.has(node(it))); show.clear(); for (const it of old) show.add(keyOf(it)); items = [...old, ...list.filter((it) => !show.has(keyOf(it)))]; at = old.length; }
      more.hidden = false; last?.remove(); if (at >= items.length) step(); else later(() => { watch.unobserve(more); watch.observe(more); }); look();
    } };
  }
  function people(posts, jump) {
    const l = [], had = new Set(), me = app.me(); for (const p of posts) { const k = p.cast ? `f${p.cast.fid}` : p.post.author.toLowerCase(); if (!had.has(k) && k !== me?.toLowerCase()) { had.add(k); l.push(p); } }
    const row = el('div', { class: 'faces2', role: 'group', 'aria-label': 'People here' }, l.slice(0, 16).map((p) => {
      const f = el('span', { class: `f ${Date.now() / 1000 - p.at < 172_800 ? 'new' : ''}` }, p.cast ? face(p.who) : seal(p.post.author)), b = p.cast ? el('b', { textContent: p.who?.name.split(/[ |]/)[0] ?? '' }) : nameOf(p.post.author);
      if (p.cast && !p.who) snap.person(p.cast.fid).then((w) => { f.replaceChildren(face(w)); b.textContent = w.name.split(/[ |]/)[0]; }, () => {});
      return el('button', { type: 'button', onclick: () => jump(p) }, f, b);
    }));
    let by1 = !calm.matches, x = 0, d = 1; for (const e of ['pointerdown', 'wheel', 'focusin']) row.addEventListener(e, () => { by1 = false; }, { passive: true });
    const t = setInterval(() => { if (!row.isConnected && x) return clearInterval(t); if (!by1 || document.hidden || scrollY > 140) return; const m = row.scrollWidth - row.clientWidth; if (m < 4) return; x += d * .6; if (x > m || x < 0) d *= -1; row.scrollLeft = x; }, 33);
    return el('div', { class: 'people2' }, el('a', { class: 'mine2', href: '#/write' }, el('span', { class: 'f' }, me ? seal(me) : face({ name: 'Z', face: 'icon-192.png' }), el('i', {}, icon('plus'))), el('b', { textContent: 'Write' })), row);
  }
  async function page(r, stale) {
    const kind = r.page, box = el('section', { class: 'list2', 'aria-label': 'Posts' }), top = el('div'); cur = null;
    main.replaceChildren(app.tabs(kind, top), box); box.replaceChildren(...app.bones());
    centre();
    const l = filler(box, stale); let posts = [], listening = false, faces = '';
    const jump = (p) => { const find = () => (p.cast ? $(`[data-cast="${p.cast.key}"]`, box) : $(`[data-post="${p.post.id}"]`, box)); if (!find()) l.all(); find()?.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' }); };
    const paint = (g) => {
      if (stale()) return; const music1 = kind === 'music', none = kind === 'battles';
      const casts = none ? [] : g.casts.filter((c) => !hiddenOne(c) && (!music1 || c.links.some((x) => songOf(x)))), own = none ? [] : g.posts.filter((p) => !app.isGone(p) && (!music1 || songOf(p.text)));
      posts = takeTurns([...casts.map((c) => (ones.get(c.key) ?? ones.set(c.key, { at: c.at, cast: c }).get(c.key))), ...own.map((p) => ({ at: Number(p.time), post: p }))].sort((a, b) => b.at - a.at), (p) => (p.cast ? p.cast.fid : p.post.author));
      const S = songs.map((song) => ({ song })), B = battles.map((battle) => ({ battle })), items = music1 ? mix(posts, S, [], { song: true }) : kind === 'people' ? posts : none ? B : mix(posts, S.slice(wide.matches ? 1 : 0), B, { song: !wide.matches });
      if (!items.length) { if (g.left) return; return box.replaceChildren(g.down ? app.broken(new Error('nothing came'), () => app.show()) : app.none(none ? 'No battles right now.' : 'Nothing here yet.', none ? 'When artists go head to head on WaveWarZ, it shows here.' : 'The first posts will show here.', btn('Write something', () => app.go('#/write'), 'gold'))); }
      l.set(items, !g.left);
      const who = posts.map((p) => (p.cast ? p.cast.fid : p.post.author)).join(); if (['latest', 'people'].includes(kind) && posts.length && who !== faces && scrollY < 160) { faces = who; top.replaceChildren(people(posts, jump)); }
      if (!listening && !g.left && (kind === 'latest' || kind === 'people')) { listening = true; listen(box, posts, stale); }
    };
    tell = paint; const g = gather(); if (g.casts.length || g.posts.length || songs.length) paint(g);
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
  async function aside(node) { const g = gather(); if (!songs.length) { node.replaceChildren(el('div', { class: 'stage' }, el('div', { class: 'whole wait' }))); await g.all; } if (!songs.length) return false; side = stage(songs); if (player.tune.song) side.follow(player.tune.song); node.replaceChildren(side); return true; }
  /** Farcaster posts saved on this device. */
  async function saved(stale) {
    const keys = all('saved').filter((k) => k.startsWith('c:')).map((k) => k.slice(2)); if (!keys.length || quiet()) return [];
    const l = (await Promise.all(keys.slice(0, 40).map((k) => snap.one(k).catch(() => null)))).filter(Boolean), d = await dressed(l); return stale() ? [] : d.map(put);
  }
  /** Brings the chosen kind into sight on a phone. */
  const centre = () => { const row = $('.kinds'), on = $('.kinds .on'); if (row && on) row.scrollLeft += on.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - on.offsetWidth) / 2; };
  /** One Farcaster post by itself, for the Hypersnap and Farcaster pages. Each network has its own, as what you can do with it differs. */
  const cast = (c) => { const k = `${c.net ?? ''}${c.key}`; return castSoon(ones.get(k) ?? ones.set(k, { at: c.at, cast: c }).get(k)); };
  const few = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n); // 1.2K
  /** A post from Bluesky, from bsky.js. It is only read here, so likes are a number and the rest opens on Bluesky. */
  function sky(c) {
    const pic = c.pictures[0], inside = !pic && attached([c.link, c.text].filter(Boolean).join(' ')); // a song shows as itself
    const text = clean(inside ? c.text.replace(inside.text, '') : c.text), big = !pic && !inside && !c.link && text.length < 130, bare = (u) => u.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''), about = `#/bsky/u/${c.did}`;
    const shown = pic && frame(pic.src, c.name); if (shown) { if (c.video) { shown.href = c.page; shown.setAttribute('aria-label', 'Watch the video on Bluesky'); } if (pic.alt) shown.querySelectorAll('img').forEach((i) => { if (i.alt) i.alt = pic.alt; }); }
    const extra = [c.video && 'Video', c.pictures.length > 1 && !c.video && `${c.pictures.length} pictures`, c.quotes && 'Quotes another post'].filter(Boolean).join(', '), out = (t) => el('a', { class: 'lnk', href: c.page, target: '_blank', rel: 'noopener noreferrer' }, icon('up'), el('span', { textContent: t }));
    const n = el('article', { class: `post2 cast ${big && text ? 'loud2' : pic || inside ? '' : 'talk2'}`, 'data-sky': c.key }, by(el('a', { class: 'facebtn', href: about, 'aria-label': `Posts by ${c.name}` }, face(c)), c.name, `${c.handle ? `@${c.handle}, ` : ''}${when(c.at)}`, tag('Bluesky', 'sky')),
      shown, inside?.node, text && says(text, big), c.link && !inside && !text.includes(bare(c.link)) && el('a', { class: 'lnk', href: c.link, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, icon('up'), el('span', { textContent: bare(c.link).slice(0, 60) })), extra && out(`${extra}. See it on Bluesky`),
      el('div', { class: 'acts' }, el('a', { href: `#/bsky/p/${c.key}`, 'aria-label': c.answers ? `Answers. ${c.answers} so far` : 'Answers' }, icon('talk'), c.answers ? few(c.answers) : ''),
        el('button', { type: 'button', 'aria-label': 'Share', onclick: () => app.share({ words: c.text, url: c.page, more: (close) => [option('hide', 'Hide this person', 'Only for you, on this device', () => { close(); if (!has('muted', `bsky:${c.did}`)) toggle('muted', `bsky:${c.did}`); app.show(); })] }) }, icon('send')),
        el('a', { href: c.page, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open on Bluesky' }, icon('out')), c.likes > 0 && el('div', { class: 'crowd count', role: 'img', 'aria-label': c.likes === 1 ? '1 like' : `${c.likes} likes` }, icon('love'), el('b', { textContent: few(c.likes) }))));
    n.light = () => { const p = $('.pic2', n)?.lamp(); if (p) return p; const i = $('.sp-art img', n) || $('.face img', n); return i?.naturalWidth ? i : null; }; n.kind = 'cast'; return n;
  }
  const skyHidden = (did, key) => app.hidden.people.has(`bsky:${did}`) || app.hidden.posts.has(key) || has('muted', `bsky:${did}`);
  return { page, aside, saved, look, centre, cast, sky, skyHidden, face, hidden: hiddenOne };
}
